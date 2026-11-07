import { useEffect, useMemo, useRef, useState } from "react";
import { Spiral, useSharedState, useOwnState, useRoomMembers, useSpiralContext, useNow, useSealed, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Fill, Row, Text, Meta, Button, Input, List, Avatar, Only } from "@spiral/ui";

const TRIES = 7;
const LETTERS = 5;
const DAY = 86_400_000;

// Five letters, by language, for all ages. A day's word comes from the room
// and the date, so the whole room has one and another room has another.
const LISTS = {
  uk: "атлас аркуш балет банан берег білка блиск брама вечір вишня вітер вулик гілка глина голка горох гроза груша гусак дзиґа діжка дошка дощик жираф завод замок захід зебра зерно злива зошит казка калач канат карта кашка квіти кепка кисть книга кобза козак кожух колір комин котик кошик кубик лампа лимон лінія ложка мавпа маска масло місто мороз нитка обрій океан олень осінь палац парта пісня пиріг плече поїзд ранок рибка річка ручка садок салат свято скеля слива сонце спорт стіна сумка тісто трава труба туман учень фарба фініш хвиля хмара чашка шапка шафка шишка школа щітка ягода ялина".split(" "),
  ru: "акула атлас белка берег бочка буква букет вагон ветер вилка вишня ворон гараж горох груша дождь жираф завод закат замок зебра зерно игрок кепка кисть книга кошка кубик кукла лампа лимон лодка ложка масло мечта мороз мышка нитка носок океан окунь орган осень палец парус песня пирог птица пчела радио район ручка рыбка салют сахар север сетка скала слива смена собор сокол спина сумка танец тесто товар трава тропа туфля уголь улица успех фасад финик фрукт хобот холод цветы чашка шапка шишка школа шляпа щенок ягода якорь".split(" "),
  en: "apple beach bread brick cabin candy chair chalk clock cloud coast coral crane crown daisy dance dream eagle earth fable field flame flute fruit giant glass globe grape grass heart honey horse house jelly juice lemon light lunch magic maple melon money moose mouse music night ocean olive onion otter paint panda paper peach pearl piano pilot pizza plant plate queen quilt radio river robot salad scarf shark sheep shell smile snail spoon stone storm sugar table tiger toast tower train tulip whale wheat world zebra".split(" "),
};

// The post's own words, in the language of whoever is looking at it. The
// puzzle is an old one, «how many in place, how many elsewhere», told with
// lanterns on a string: a letter found in its place lights its lantern.
const WORDS = {
  uk: {
    title: "Слово кімнати", word: "Слово з 5 літер", send: "Спробувати", tries: (n) => `Спроб: ${n} з ${TRIES}`, five: "Потрібно рівно 5 літер", again: "Це слово вже було", place: "на місці", away: "деінде", lantern: (i, l) => `Ліхтар ${i}: ${l || "темний"}`,
    won: (n) => `Вгадано за ${n}!`, lost: (s) => `Слово було: ${s}`, tomorrow: "Завтра буде нове слово", elsewhere: "Сьогодні ви грали на іншому телефоні", got: (n, k) => `${n}: слово вгадано за ${k}`, gaveOut: (n) => `${n}: спроби скінчилися`, room: "Кімната сьогодні", none: "Сьогодні ще ніхто не вгадав", done: (k) => `вгадано за ${k}`, out: "не вгадано", playing: (k) => `спроб: ${k}`, streak: (n) => `Днів поспіль: ${n}`, elseIn: "Десь у слові", result: (p, a) => `${p} на місці, ${a} деінде`, rule: "Кожна спроба каже, скільки літер на місці та скільки деінде", failed: "Не вдалося записати — спробуйте ще раз", opening: "Шукаємо слово дня…",
  },
  ru: {
    title: "Слово комнаты", word: "Слово из 5 букв", send: "Попробовать", tries: (n) => `Попыток: ${n} из ${TRIES}`, five: "Нужно ровно 5 букв", again: "Это слово уже было", place: "на месте", away: "в другом месте", lantern: (i, l) => `Фонарь ${i}: ${l || "тёмный"}`,
    won: (n) => `Угадано за ${n}!`, lost: (s) => `Слово было: ${s}`, tomorrow: "Завтра будет новое слово", elsewhere: "Сегодня вы играли на другом телефоне", got: (n, k) => `${n}: слово угадано за ${k}`, gaveOut: (n) => `${n}: попытки закончились`, room: "Комната сегодня", none: "Сегодня ещё никто не угадал", done: (k) => `угадано за ${k}`, out: "не угадано", playing: (k) => `попыток: ${k}`, streak: (n) => `Дней подряд: ${n}`, elseIn: "Где-то в слове", result: (p, a) => `${p} на месте, ${a} в другом месте`, rule: "Каждая попытка говорит, сколько букв на месте и сколько в другом месте", failed: "Не удалось записать — попробуйте ещё раз", opening: "Ищем слово дня…",
  },
  en: {
    title: "The room's word", word: "A 5-letter word", send: "Try", tries: (n) => `Tries: ${n} of ${TRIES}`, five: "It has to be 5 letters", again: "You tried that one", place: "in place", away: "elsewhere", lantern: (i, l) => `Lantern ${i}: ${l || "dark"}`,
    won: (n) => `Got it in ${n}!`, lost: (s) => `The word was: ${s}`, tomorrow: "A new word tomorrow", elsewhere: "You played on another phone today", got: (n, k) => `${n} got the word in ${k}`, gaveOut: (n) => `${n} ran out of tries`, room: "The room today", none: "Nobody has got it yet today", done: (k) => `got it in ${k}`, out: "not this time", playing: (k) => `tries: ${k}`, streak: (n) => `Days in a row: ${n}`, elseIn: "Somewhere in the word", result: (p, a) => `${p} in place, ${a} elsewhere`, rule: "Each try says how many letters are in place and how many elsewhere", failed: "Couldn't save that — try again", opening: "Finding today's word…",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const plain = (text) => String(text).trim().toLowerCase().replace(/ё/g, "е");

const hash = (text) => {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
};
const wordFor = (room, day, l) => {
  const list = LISTS[l] ?? LISTS.en;
  return list[(hash(room) + day * 37) % list.length];
};

// How many letters are in their place, and how many of the rest are in the
// word somewhere else, each letter of the word counted once.
const compare = (guess, target) => {
  const g = [...guess], t = [...target];
  const left = [];
  let place = 0;
  t.forEach((c, i) => {
    if (g[i] === c) place += 1;
    else left.push(c);
  });
  let away = 0;
  g.forEach((c, i) => {
    if (t[i] === c) return;
    const at = left.indexOf(c);
    if (at >= 0) { left.splice(at, 1); away += 1; }
  });
  return { place, away };
};

const CSS = `
.dw-string { display: flex; justify-content: space-around; padding: 8px 4px 0; background: linear-gradient(rgb(254 243 199 / 0.5), rgb(254 243 199 / 0.5)) top / 100% 2px no-repeat; }
.dw-lantern { position: relative; width: 17%; aspect-ratio: 4 / 5; border-radius: 40% 40% 46% 46%; display: flex; align-items: center; justify-content: center; font-size: clamp(16px, 8cqmin, 34px); font-weight: 800; text-transform: uppercase; background: #27304f; color: #94a3b8; box-shadow: inset 0 0 0 2px #475569; }
.dw-lantern::before { content: ""; position: absolute; top: -8px; left: 50%; width: 2px; height: 8px; background: rgb(254 243 199 / 0.5); }
.dw-lit { background: radial-gradient(circle at 50% 45%, #fff7c2, #fbbf24 60%, #d97706); color: #431407; box-shadow: 0 0 12px 3px rgb(251 191 36 / 0.7); }
.dw-try { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 14px; line-height: 1.2; }
.dw-try b { letter-spacing: 0.08em; text-transform: uppercase; }
.dw-near { display: flex; flex-wrap: wrap; gap: 4px; }
`;

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const l = LISTS[language()] ? language() : "en";
  const [state, apply] = useSharedState();
  const [own] = useOwnState();
  const members = useRoomMembers();
  const context = useSpiralContext();
  const now = useNow(60_000);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;
  const first = (id) => (members?.find((m) => m.userId === id)?.displayName ?? id?.replace(/^@/, "").split(":")[0] ?? "—").split(" ")[0];

  // Nothing is decided before the clock, the room and the people have come.
  const ready = now !== undefined && context.roomId !== "" && members !== undefined;
  const day = now === undefined ? 0 : Math.floor(now / DAY);
  const target = useMemo(() => (ready ? wordFor(context.roomId, day, l) : ""), [ready, context.roomId, day, l]);

  // Guesses stay off the room: each is sealed on this phone, so nobody sees
  // the letters someone tried, and they reuse seven keys, because the phone's
  // corner holds 8 KB and a post cannot tidy it. The seal's hash has no use to
  // anyone here, and seven per player would fill a post's 16 KB at about thirty
  // people, so each is taken back in the write that counts the try.
  const slots = [useSealed("g0"), useSealed("g1"), useSealed("g2"), useSealed("g3"), useSealed("g4"), useSealed("g5"), useSealed("g6")];
  const mine = slots.map((s) => s.mine).filter((m) => isObject(m) && m.d === day).map((m) => m.w);
  const today = isObject(own.day) && own.day.d === day ? own.day : null;
  const used = today ? Number(today.n) || 0 : 0;
  const finished = Boolean(today?.end);
  const won = Boolean(today?.ok);
  const another = used > mine.length;
  // A try sealed here that never got counted, its write lost on the way.
  const uncounted = mine.length > used;

  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("");
  useChanged(day, () => { setDraft(""); setNote(""); });

  // A new day: this phone clears yesterday's seals, the only ones it may
  // touch, and turns its page in the same write, so a seal made today is
  // never taken for one of yesterday's.
  const by = isObject(state.by) && isObject(state.by[me]) ? state.by[me] : {};
  const yesterday = ready && isObject(own.day) && own.day.d !== day ? own.day : null;
  useEffect(() => {
    if (!yesterday) return;
    const seals = Object.keys(isObject(by.sealed) ? by.sealed : {}).map((k) => ({ del: { path: Spiral.mine("sealed", k) } }));
    const page = { d: day, n: 0, end: false, ok: false, run: Number(yesterday.run) || 0, was: yesterday.ok ? yesterday.d : 0 };
    apply({ batch: { ops: [...seals, { set: { path: Spiral.mine("day"), value: page } }] } })?.catch?.(() => {});
  }, [day, Boolean(yesterday)]);

  const results = mine.map((g) => ({ g, ...compare(g, target) }));
  const lit = [...target].map((c, i) => (results.some((r) => [...r.g][i] === c) ? c : ""));
  const near = [...new Set(mine.flatMap((g) => [...g].filter((c, i) => target.includes(c) && !lit.includes(c) && [...target][i] !== c)))];

  // The room hears of a try here: the count goes up and the hash comes down.
  const count = (n, guess) => {
    const ok = guess === target;
    const end = ok || n >= TRIES;
    const before = today ?? {};
    const run = ok ? (before.was === day - 1 ? (Number(before.run) || 0) + 1 : 1) : 0;
    const page = { d: day, n, end, ok, run: end ? run : Number(before.run) || 0, was: before.was ?? 0 };
    const said = end ? summary({ line: every((w2) => (ok ? w2.got(first(me), n) : w2.gaveOut(first(me)))) }) : undefined;
    return apply({ batch: { ops: [{ del: { path: Spiral.mine("sealed", `g${n - 1}`) } }, { set: { path: Spiral.mine("day"), value: page } }] } }, said);
  };

  // One try at a time: a double tap must not seal the same slot twice.
  const busy = useRef(false);
  const settle = async () => {
    busy.current = true;
    try {
      await count(mine.length, mine[mine.length - 1]);
      setNote("");
    } catch {
      setNote(w.failed);
    }
    busy.current = false;
  };
  useEffect(() => {
    if (ready && !yesterday && uncounted && !busy.current) settle();
  }, [ready, Boolean(yesterday), uncounted]);

  const tryIt = async () => {
    const guess = plain(draft);
    if (!ready || finished || another || yesterday || busy.current) return;
    // Its slot is already sealed, and a seal is final: count that try first.
    if (uncounted) { settle(); return; }
    if ([...guess].length !== LETTERS || !/^\p{L}+$/u.test(guess)) { setNote(w.five); haptic("warning"); return; }
    if (mine.includes(guess)) { setNote(w.again); haptic("warning"); return; }
    const { place } = compare(guess, target);
    const ok = place === LETTERS;
    const end = ok || used + 1 >= TRIES;
    setDraft("");
    setNote("");
    sound(ok ? "win" : end ? "lose" : place ? "pick" : "tap");
    haptic(ok ? "success" : "light");
    busy.current = true;
    try {
      await slots[used].seal({ d: day, w: guess });
      await count(used + 1, guess);
    } catch {
      setNote(w.failed);
    }
    busy.current = false;
  };

  const everyone = isObject(state.by) ? state.by : {};
  const board = Object.entries(everyone)
    .filter(([, o]) => isObject(o?.day) && o.day.d === day && o.day.n > 0)
    .map(([id, o]) => ({ id, n: Number(o.day.n) || 0, ok: Boolean(o.day.ok), end: Boolean(o.day.end), m: members?.find((x) => x.userId === id) }))
    .sort((a, b) => Number(b.ok) - Number(a.ok) || a.n - b.n);
  const solved = board.filter((b) => b.ok);
  const lastTry = results[results.length - 1];
  const streak = Number(today?.run) || 0;

  const line = note || (!ready ? w.opening
    : another ? w.elsewhere
    : finished ? w.tomorrow
    : lastTry ? `${lastTry.g.toUpperCase()}: ${w.result(lastTry.place, lastTry.away)}`
    : solved.length ? w.got(first(solved[0].id), solved[0].n)
    : w.rule);

  // Lanterns on a string at dusk (§ 5.76): one per letter. Only a letter found
  // in its place lights one; how close the rest are is a number, not a colour.
  return (
    <Scene theme="night">
      <style>{CSS}</style>
      <Stack>
        <Row between>
          <Text variant="title" truncate>{finished ? (won ? w.won(used) : w.lost(target)) : w.title}</Text>
          <span className="s-chip" style={{ marginRight: 34, flex: "none" }}>{`${used}/${TRIES}`}</span>
        </Row>
        <div className="dw-string">
          {Array.from({ length: LETTERS }, (_, i) => {
            const shown = finished ? [...target][i] : lit[i];
            return <div key={i} className={`dw-lantern${shown && (won || lit[i]) ? " dw-lit" : ""}`} aria-label={w.lantern(i + 1, lit[i])}>{shown ?? ""}</div>;
          })}
        </div>
        <Fill>
          <Stack gap={4}>
            <Only in="row">
              {results.slice(-2).map((r) => (
                <div key={r.g} className="dw-try"><b>{r.g}</b><span>{`🏮 ${r.place} · ✦ ${r.away}`}</span></div>
              ))}
            </Only>
            <Only in="expanded">
              {results.map((r) => (
                <div key={r.g} className="dw-try"><b>{r.g}</b><span>{`🏮 ${r.place} ${w.place} · ✦ ${r.away} ${w.away}`}</span></div>
              ))}
              {near.length > 0 && !finished && <Meta>{w.elseIn}: {near.join(" ").toUpperCase()}</Meta>}
            </Only>
          </Stack>
        </Fill>
        <Meta truncate>{line}</Meta>
        {!finished && !another && (
          <div onKeyDown={(e) => { if (e.key === "Enter") tryIt(); }}>
            <Row gap={6}>
              <div style={{ flex: 1, minWidth: 0 }}><Input value={draft} onChange={(v) => { setDraft(v.slice(0, LETTERS + 2)); setNote(""); }} placeholder={w.word} disabled={!ready} /></div>
              <Button onPress={tryIt} disabled={!draft.trim() || !ready}>{w.send}</Button>
            </Row>
          </div>
        )}
        <Only in="expanded">
          <Meta>{w.room}</Meta>
          {board.length === 0 ? <Meta>{w.none}</Meta> : (
            <List items={board} keyOf={(b) => b.id} separated expandedMax={8}>
              {(b) => (
                <Row between>
                  <Row style={{ flex: 1, minWidth: 0 }}>
                    <Avatar name={b.m?.displayName ?? first(b.id)} userId={b.id} src={b.m?.avatarUrl} size={28} />
                    <div style={{ flex: 1, minWidth: 0 }}><Text variant="body" truncate>{first(b.id)}</Text></div>
                  </Row>
                  <Meta>{b.ok ? w.done(b.n) : b.end ? w.out : w.playing(b.n)}</Meta>
                </Row>
              )}
            </List>
          )}
          {streak > 0 && <Meta>{w.streak(streak)}</Meta>}
        </Only>
      </Stack>
    </Scene>
  );
}
