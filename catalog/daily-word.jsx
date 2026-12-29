import { useEffect, useMemo, useRef, useState } from "react";
import { Spiral, useSharedState, useOwnState, useRoomMembers, useSpiralContext, useNow, useSealed, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Input, Avatar, Only } from "@spiral/ui";
import { animate, burst, EASE } from "@spiral/play";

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
    won: (n) => `Вгадано за ${n}!`, lost: (s) => `Слово було: ${s}`, tomorrow: "Завтра буде нове слово", elsewhere: "Сьогодні ви грали на іншому телефоні", got: (n, k) => `${n}: слово вгадано за ${k}`, solved: (k) => `слово вгадано за ${k}`, gaveOut: "спроби скінчилися", room: "Кімната сьогодні", none: "Сьогодні ще ніхто не вгадав", done: (k) => `вгадано за ${k}`, out: "не вгадано", playing: (k) => `спроб: ${k}`, streak: (n) => `Днів поспіль: ${n}`, elseIn: "Десь у слові", result: (p, a) => `${p} на місці, ${a} деінде`, rule: "Кожна спроба каже, скільки літер на місці та скільки деінде", failed: "Не вдалося записати — спробуйте ще раз", opening: "Шукаємо слово дня…",
  },
  ru: {
    title: "Слово комнаты", word: "Слово из 5 букв", send: "Попробовать", tries: (n) => `Попыток: ${n} из ${TRIES}`, five: "Нужно ровно 5 букв", again: "Это слово уже было", place: "на месте", away: "в другом месте", lantern: (i, l) => `Фонарь ${i}: ${l || "тёмный"}`,
    won: (n) => `Угадано за ${n}!`, lost: (s) => `Слово было: ${s}`, tomorrow: "Завтра будет новое слово", elsewhere: "Сегодня вы играли на другом телефоне", got: (n, k) => `${n}: слово угадано за ${k}`, solved: (k) => `слово угадано за ${k}`, gaveOut: "попытки закончились", room: "Комната сегодня", none: "Сегодня ещё никто не угадал", done: (k) => `угадано за ${k}`, out: "не угадано", playing: (k) => `попыток: ${k}`, streak: (n) => `Дней подряд: ${n}`, elseIn: "Где-то в слове", result: (p, a) => `${p} на месте, ${a} в другом месте`, rule: "Каждая попытка говорит, сколько букв на месте и сколько в другом месте", failed: "Не удалось записать — попробуйте ещё раз", opening: "Ищем слово дня…",
  },
  en: {
    title: "The room's word", word: "A 5-letter word", send: "Try", tries: (n) => `Tries: ${n} of ${TRIES}`, five: "It has to be 5 letters", again: "You tried that one", place: "in place", away: "elsewhere", lantern: (i, l) => `Lantern ${i}: ${l || "dark"}`,
    won: (n) => `Got it in ${n}!`, lost: (s) => `The word was: ${s}`, tomorrow: "A new word tomorrow", elsewhere: "You played on another phone today", got: (n, k) => `${n} got the word in ${k}`, solved: (k) => `got the word in ${k}`, gaveOut: "ran out of tries", room: "The room today", none: "Nobody has got it yet today", done: (k) => `got it in ${k}`, out: "not this time", playing: (k) => `tries: ${k}`, streak: (n) => `Days in a row: ${n}`, elseIn: "Somewhere in the word", result: (p, a) => `${p} in place, ${a} elsewhere`, rule: "Each try says how many letters are in place and how many elsewhere", failed: "Couldn't save that — try again", opening: "Finding today's word…",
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

// `animate`, keeping the last frame by hand. WebKit's `commitStyles` wrote the
// FIRST frame back for some delays (a 900 ms spring delayed 180 or 240 ms,
// measured 2026-11-13), and a tile stayed edge-on; so the motion holds its end
// and this writes it to the element, then lets the finished motion go.
const move = (el, frames, options = {}) => {
  if (!el) return Promise.resolve();
  const last = { ...frames[frames.length - 1] };
  delete last.offset;
  const done = () => {
    if (options.fill === "none") return;
    Object.assign(el.style, last);
    for (const a of el.getAnimations?.() ?? []) if (a.playState === "finished") a.cancel();
  };
  try {
    return animate(el, frames, { ...options, fill: options.fill === "none" ? "none" : "backwards" }).then(done, done);
  } catch {
    // A page with no Web Animations (a test's DOM): the end state, at once.
    done();
    return Promise.resolve();
  }
};

// Question 412: paper lanterns over the rooftops at dusk. Each letter is a
// lantern on a string that sways a little; a letter found in its place lights
// its lantern with a warm glow; the tries are paper slips below.
const DUSK = "radial-gradient(120% 60% at 50% 100%, rgb(251 146 60 / 0.55), transparent 60%), linear-gradient(180deg, #1e1b4b 0%, #4c1d95 55%, #9d174d 100%)";
const ROOFS = "M0 100V62h14V48l10-8 10 8v14h12V54h16v-8h6v8h8v46zM86 100V58l14-12 14 12v42zM120 100V66h18V50h4v16h10v34zM158 100V56h10l8-10 8 10h8v44zM198 100V64h20V52h12v48z";
const CSS = `
.dw { display: flex; flex-direction: column; gap: clamp(4px, 1.8cqi, 9px); height: 100%; min-width: 0; position: relative; }
.dw > * { flex: none; min-width: 0; }
.dw > .dw-tries { flex: 1 1 0; min-height: 0; }
.dw-roofs { position: absolute; left: -12px; bottom: -12px; width: calc(100% + 24px); height: 26%; pointer-events: none; opacity: 0.55; }
.dw > :not(.dw-roofs) { position: relative; }
.dw-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-right: 34px; min-width: 0; }
.dw-head > :first-child { min-width: 0; }
.dw-chip { flex: none; font-weight: 800; font-size: clamp(12px, 3.8cqi, 15px); padding: 2px 10px; border-radius: 999px; background: rgb(0 0 0 / 0.3); color: #fde68a; font-variant-numeric: tabular-nums; }
.dw-string { position: relative; display: flex; justify-content: space-around; padding-top: 10px; overflow-x: clip; }
.dw-string::before { content: ""; position: absolute; left: -6px; right: -6px; top: 2px; height: 14px; border-top: 2px solid rgb(254 243 199 / 0.55); border-radius: 50% / 100% 100% 0 0; transform: scaleY(-1); }
.dw-lantern { position: relative; width: 17%; aspect-ratio: 3 / 4; transform-origin: 50% -8px; animation: dw-sway 3.2s var(--s-ease-in-out) infinite alternate; animation-delay: calc(var(--i) * -0.6s); }
.dw-lantern::before { content: ""; position: absolute; top: -10px; left: 50%; width: 2px; height: 10px; background: rgb(254 243 199 / 0.55); }
@keyframes dw-sway { from { transform: rotate(-3deg); } to { transform: rotate(3deg); } }
.dw-lantern svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; overflow: visible; }
.dw-glow { position: absolute; inset: -30%; border-radius: 50%; background: radial-gradient(circle, rgb(251 191 36 / 0.7), transparent 65%); opacity: 0; pointer-events: none; }
.dw-lit .dw-glow { opacity: 1; }
.dw-letter { position: absolute; inset: 0; display: grid; place-items: center; font-weight: 800; font-size: clamp(16px, 8cqmin, 34px); text-transform: uppercase; color: rgb(254 243 199 / 0.85); }
.dw-lit .dw-letter { color: #431407; }
.dw-tries { display: flex; flex-direction: column; justify-content: center; gap: 4px; min-height: 0; overflow: hidden; }
.dw-try { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 3px 10px; border-radius: 8px; background: rgb(254 243 199 / 0.92); color: #431407; font-size: clamp(12px, 3.8cqi, 15px); line-height: 1.2; transform: rotate(var(--tilt, 0deg)); box-shadow: 0 2px 6px rgb(0 0 0 / 0.3); }
.dw-try b { letter-spacing: 0.12em; text-transform: uppercase; }
.dw-try span { font-variant-numeric: tabular-nums; white-space: nowrap; }
.dw-say { font-size: clamp(11px, 3.6cqi, 14px); line-height: 1.25; text-align: center; color: #fef3c7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-height: 1.25em; }
.dw-row { display: flex; gap: 6px; align-items: center; min-width: 0; }
.dw-row > :first-child { flex: 1; min-width: 0; }
.dw-row > .s-button { flex: none; }
.dw .s-button--primary { background: #fbbf24; color: #431407; font-weight: 800; }
.dw-room { display: flex; flex-direction: column; gap: 5px; }
.dw-who { display: flex; align-items: center; gap: 8px; padding: 5px 10px; border-radius: 12px; background: rgb(0 0 0 / 0.25); }
.dw-who b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 650; }
.dw-who em { font-style: normal; color: #fde68a; font-size: 13px; }
@media (prefers-reduced-motion: reduce) { .dw-lantern { animation: none; } }
`;

// A paper lantern: ribs, a cap and a tassel; warm when lit.
const Lantern = ({ i, shown, lit, label }) => (
  <div className={`dw-lantern${lit ? " dw-lit" : ""}`} style={{ "--i": i }} aria-label={label}>
    <div className="dw-glow" />
    <svg viewBox="0 0 60 80" aria-hidden="true">
      <defs>
        <radialGradient id={`dw-l${i}`} cx="50%" cy="45%" r="60%">
          <stop offset="0" stopColor={lit ? "#fff7c2" : "#9f1239"} />
          <stop offset="0.6" stopColor={lit ? "#fbbf24" : "#7f1d1d"} />
          <stop offset="1" stopColor={lit ? "#d97706" : "#4c0519"} />
        </radialGradient>
      </defs>
      <rect x="20" y="2" width="20" height="7" rx="2" fill="#1f2937" />
      <ellipse cx="30" cy="40" rx="27" ry="31" fill={`url(#dw-l${i})`} />
      <path d="M30 9v62M16 13q-10 27 0 54M44 13q10 27 0 54" stroke={lit ? "rgb(180 83 9 / 0.45)" : "rgb(0 0 0 / 0.3)"} strokeWidth="1.5" fill="none" />
      <rect x="20" y="70" width="20" height="6" rx="2" fill="#1f2937" />
      <path d="M30 76v4" stroke="#b91c1c" strokeWidth="3" />
    </svg>
    <span className="dw-letter">{shown}</span>
  </div>
);

// A write no finger made: once for its `key`, and refused, again later each time,
// since the app tells the reader of every refusal. In a full post, never again.
const useByItself = (key, write) => {
  const asked = useRef({});
  const latest = useRef(write);
  latest.current = write;
  const [again, redraw] = useState(0);
  useEffect(() => {
    if (!key) return undefined;
    if (asked.current.key !== key) asked.current = { key, tries: 0 };
    const mine = asked.current;
    if (mine.full) return undefined;
    const t = setTimeout(() => {
      mine.tries += 1;
      latest.current().catch((e) => { mine.full = e?.code === "full"; redraw((n) => n + 1); });
    }, mine.tries ? Math.min(600, 15 * 2 ** (mine.tries - 1)) * 1000 : 0);
    return () => clearTimeout(t);
  }, [key, again]);
};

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
  const turnPage = () => {
    const seals = Object.keys(isObject(by.sealed) ? by.sealed : {}).map((k) => ({ del: { path: Spiral.mine("sealed", k) } }));
    const page = { d: day, n: 0, end: false, ok: false, run: Number(yesterday.run) || 0, was: yesterday.ok ? yesterday.d : 0 };
    return apply({ batch: { ops: [...seals, { set: { path: Spiral.mine("day"), value: page } }] } });
  };
  useByItself(yesterday ? `${day}` : "", turnPage);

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
    const said = end ? summary({ line: every((w2) => (ok ? w2.solved(n) : w2.gaveOut)) }) : undefined;
    return apply({ batch: { ops: [{ del: { path: Spiral.mine("sealed", `g${n - 1}`) } }, { set: { path: Spiral.mine("day"), value: page } }] } }, said);
  };

  // One try at a time: a double tap must not seal the same slot twice.
  const busy = useRef(false);
  const alone = async (write) => {
    busy.current = true;
    try {
      await write();
      setNote("");
    } catch (e) {
      if (e?.code !== "full") setNote(w.failed);
      throw e;
    } finally {
      busy.current = false;
    }
  };
  const settle = () => alone(() => count(mine.length, mine[mine.length - 1]));
  useByItself(ready && !yesterday && uncounted ? `${day}:${mine.length}` : "", async () => { if (!busy.current) await settle(); });

  const latest = useRef(null);
  const tryIt = async (turned) => {
    const guess = plain(draft);
    if (!ready || finished || another || busy.current) return;
    // The page was refused and waits: a finger doesn't. It turns, and the try goes on.
    if (yesterday) {
      if (turned !== true) alone(turnPage).then(() => latest.current(true), () => {});
      return;
    }
    // Its slot is already sealed, and a seal is final: count that try first.
    if (uncounted) { settle().catch(() => {}); return; }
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
    } catch (e) {
      if (e?.code !== "full") setNote(w.failed);
    }
    busy.current = false;
  };
  latest.current = tryIt;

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

  // ---- motion ---------------------------------------------------------------
  const stringRef = useRef(null), triesRef = useRef(null), sayRef = useRef(null), rootRef = useRef(null);
  const litKey = Array.from({ length: LETTERS }, (_, i) => ((finished ? [...target][i] : lit[i]) && (won || lit[i]) ? "1" : "0")).join("");
  // A lantern catches: its glow blooms and its letter pops, one after another.
  useChanged(litKey, (now, before) => {
    [...now].forEach((c, i) => {
      if (c !== "1" || before[i] === "1") return;
      const el = stringRef.current?.children[i];
      move(el?.querySelector(".dw-glow"), [{ opacity: 0, transform: "scale(0.4)" }, { opacity: 1, transform: "none" }], { duration: 600, delay: i * 90, easing: EASE.out });
      move(el?.querySelector(".dw-letter"), [{ opacity: 0, transform: "scale(0.3)" }, { opacity: 1, transform: "none" }], { easing: { stiffness: 420, damping: 16 }, delay: i * 90 });
    });
  });
  // A new slip drops in; a refusal shakes the line.
  useChanged(results.length, (n, before) => {
    if (n <= before) return;
    const slips = triesRef.current?.querySelectorAll(".dw-try") ?? [];
    move(slips[slips.length - 1], [{ opacity: 0, transform: "translateY(-12px) rotate(-4deg)" }, { opacity: 1, transform: "rotate(var(--tilt, 0deg))" }], { easing: { stiffness: 320, damping: 20 } });
  });
  useChanged(note, (now) => {
    if (now) move(sayRef.current, [{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "translateX(0)" }], { duration: 300, easing: EASE.inOut, fill: "none" });
  });
  useChanged(finished && won ? "won" : "", (now) => { if (now) burst(rootRef.current, { from: [0.5, 0.3], colors: ["#fbbf24", "#fde68a", "#f97316", "#fef3c7"], count: 30 }); });

  const slip = (r, i, long) => (
    <div key={r.g} className="dw-try" style={{ "--tilt": `${(i % 2 ? 1 : -1) * 0.8}deg` }}><b>{r.g}</b><span>{long ? `🏮 ${r.place} ${w.place} · ✦ ${r.away} ${w.away}` : `🏮 ${r.place} · ✦ ${r.away}`}</span></div>
  );

  // Lanterns on a string at dusk (§ 5.76): one per letter. Only a letter found
  // in its place lights one; how close the rest are is a number, not a colour.
  return (
    <Scene theme="night" bg={DUSK}>
      <style>{CSS}</style>
      <div className="dw" ref={rootRef}>
        <svg className="dw-roofs" viewBox="0 0 230 100" preserveAspectRatio="none" aria-hidden="true"><path d={ROOFS} fill="#1e1b4b" /></svg>
        <div className="dw-head">
          <Text variant="title" truncate>{finished ? (won ? w.won(used) : w.lost(target)) : w.title}</Text>
          <span className="dw-chip">{`${used}/${TRIES}`}</span>
        </div>
        <div className="dw-string" ref={stringRef}>
          {Array.from({ length: LETTERS }, (_, i) => {
            const shown = finished ? [...target][i] : lit[i];
            return <Lantern key={i} i={i} shown={shown ?? ""} lit={Boolean(shown && (won || lit[i]))} label={w.lantern(i + 1, lit[i])} />;
          })}
        </div>
        <div className="dw-tries" ref={triesRef}>
          <Only in="row">{results.slice(-2).map((r, i) => slip(r, i, false))}</Only>
          <Only in="expanded">
            {results.map((r, i) => slip(r, i, true))}
            {near.length > 0 && !finished && <div className="dw-say">{w.elseIn}: {near.join(" ").toUpperCase()}</div>}
          </Only>
        </div>
        <div className="dw-say" ref={sayRef}>{line}</div>
        {!finished && !another ? (
          <div onKeyDown={(e) => { if (e.key === "Enter") tryIt(); }} className="dw-row">
            <div><Input value={draft} onChange={(v) => { setDraft(v.slice(0, LETTERS + 2)); setNote(""); }} placeholder={w.word} disabled={!ready} /></div>
            <Button onPress={tryIt} disabled={!draft.trim() || !ready}>{w.send}</Button>
          </div>
        ) : <div />}
        <Only in="expanded">
          <div className="dw-say">{w.room}</div>
          {board.length === 0 ? <div className="dw-say">{w.none}</div> : (
            <div className="dw-room">
              {board.slice(0, 8).map((b) => (
                <div key={b.id} className="dw-who"><Avatar name={b.m?.displayName ?? first(b.id)} userId={b.id} src={b.m?.avatarUrl} size={26} /><b>{first(b.id)}</b><em>{b.ok ? w.done(b.n) : b.end ? w.out : w.playing(b.n)}</em></div>
              ))}
            </div>
          )}
          {streak > 0 && <div className="dw-say">{w.streak(streak)}</div>}
        </Only>
      </div>
    </Scene>
  );
}
