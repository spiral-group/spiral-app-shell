import { useEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useSealed, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Fill, Row, Text, Meta, Button, Choice, Only } from "@spiral/ui";

const MISSES = 7;
const KEPT_ROUNDS = 30;
const WAIT_MS = 15 * 60_000; // how long the room waits for a setter who is not there

// Words to pick from, by language: a guess is letter by letter, so a word is
// the setter's, in the setter's alphabet. For all ages.
const LISTS = {
  uk: "абрикос акула ананас апельсин бабуся бджола білка блискавка будинок ведмідь велосипед веселка вишня вітрило водоспад ворона вулкан гітара глобус годинник голуб гора горобець гриб груша дельфін дерево дзеркало дорога жабка жираф журавель замок заєць зебра зірка зошит казка капуста карта каштан квітка кенгуру кішка книжка колесо комета корабель корова котик кульбаба лелека лимон лисиця літак ложка малина метелик млин море морозиво музика носоріг обрій олівець острів павук парасолька пінгвін пиріг подушка помідор пташка ракета ріка рибалка роза рукавичка садок сніжинка сова сонечко соняшник стіл тигр торт трактор троянда черепаха чайка човен шоколад штурвал яблуко ягода ялинка".split(" "),
  ru: "абрикос акула ананас апельсин бабочка белка береза ведро велосипед ветер вишня водопад ворона вулкан гитара глобус голубь гора гриб груша дельфин дерево дорога дракон дудка жираф журавль заяц замок звезда зебра зеркало игрушка капуста карта каштан кенгуру кисточка книга колесо комета конфета корабль корова котенок кошка кукла лампа лимон лиса лодка ложка малина матрешка медведь мельница море мороженое музыка облако одуванчик озеро олень остров палатка паук пингвин пирог подушка помидор птица радуга ракета река рыбак ромашка самолет сова солнце стакан тигр торт трактор тюльпан улитка утенок фонарик цветок чайка чашка черепаха шоколад штурвал яблоко ягода якорь".split(" "),
  en: "acorn anchor apple badger balloon banana basket beaver bicycle biscuit blanket bridge bucket butterfly button cactus camera candle carrot castle cherry cloud coconut comet compass cookie cotton crayon daisy dolphin dragon drum eagle feather fiddle flower forest fountain garden giraffe glove guitar hammer harbour hedgehog helmet honey island jacket jelly kangaroo kettle kitten ladder lantern lemon lighthouse lizard magnet mango meadow mitten monkey moon mountain mushroom napkin notebook ocean orange otter owl paddle panda parrot peach pebble pencil penguin pepper piano pillow pirate pumpkin puppy rabbit rainbow ribbon river rocket saddle sailor sandwich scarf shadow snowflake spider squirrel starfish sunflower teapot tiger tractor trumpet tulip turtle umbrella violin walnut whale window".split(" "),
};
const ALPHABET = { uk: "абвгґдеєжзиіїйклмнопрстуфхцчшщьюя", ru: "абвгдежзийклмнопрстуфхцчшщъыьэюя", en: "abcdefghijklmnopqrstuvwxyz" };

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    title: "Сніговик тане", set: "Загадати слово", pick: "Оберіть слово", onlyYou: "Його бачите лише ви", rule: "Один загадує, решта рятує сніговика літерами", choosing: (n) => `${n} обирає слово`,
    guess: "Рятуйте сніговика: оберіть літеру", yours: (s) => `Ваше слово: ${s}`, waiting: (n) => `Чекаємо, поки ${n} відкриє пост`, watching: "Вгадують інші, ви дивитесь", left: (n) => `Спроб лишилось: ${n}`, tried: (l, n) => `${n}: літера ${l}`, hit: (l) => `${l} — є!`, miss: (l) => `${l} — немає, сніговик тане`,
    saved: (s) => `Врятовано! Слово: ${s}`, melted: (s) => `Розтанув… Слово: ${s}`, again: "Загадати нове", starts: (n) => `${n} загадує слово — рятуйте сніговика`, score: (a, b) => `Врятовано ${a} · розтануло ${b}`, broken: (n) => `${n}: відповіді не збігаються зі словом`, inWord: { uk: "Слово українською", ru: "Слово російською", en: "Слово англійською" }, slot: (i, l) => `Літера ${i}: ${l || "ще не відома"}`, key: (l, s) => `Літера ${l}${s}`, used: ", уже була", man: (n) => `Сніговик, розтало частин: ${n} з ${MISSES}`, elsewhere: "Слово на іншому телефоні — відкрийте пост там", failed: "Не вдалося записати — спробуйте ще раз", over: "Почати спочатку", dropped: (n) => `${n} не відповідає: нове коло`,
  },
  ru: {
    title: "Снеговик тает", set: "Загадать слово", pick: "Выберите слово", onlyYou: "Его видите только вы", rule: "Один загадывает, остальные спасают снеговика буквами", choosing: (n) => `${n} выбирает слово`,
    guess: "Спасайте снеговика: выберите букву", yours: (s) => `Ваше слово: ${s}`, waiting: (n) => `Ждём, пока ${n} откроет пост`, watching: "Угадывают другие, вы смотрите", left: (n) => `Попыток осталось: ${n}`, tried: (l, n) => `${n}: буква ${l}`, hit: (l) => `${l} — есть!`, miss: (l) => `${l} — нет, снеговик тает`,
    saved: (s) => `Спасён! Слово: ${s}`, melted: (s) => `Растаял… Слово: ${s}`, again: "Загадать новое", starts: (n) => `${n} загадывает слово — спасайте снеговика`, score: (a, b) => `Спасено ${a} · растаяло ${b}`, broken: (n) => `${n}: ответы не совпадают со словом`, inWord: { uk: "Слово на украинском", ru: "Слово на русском", en: "Слово на английском" }, slot: (i, l) => `Буква ${i}: ${l || "ещё не известна"}`, key: (l, s) => `Буква ${l}${s}`, used: ", уже была", man: (n) => `Снеговик, растаяло частей: ${n} из ${MISSES}`, elsewhere: "Слово на другом телефоне — откройте пост там", failed: "Не удалось записать — попробуйте ещё раз", over: "Начать сначала", dropped: (n) => `${n} не отвечает: новый круг`,
  },
  en: {
    title: "Melting snowman", set: "Seal a word", pick: "Pick your word", onlyYou: "Only you can see it", rule: "One seals a word, the rest save the snowman letter by letter", choosing: (n) => `${n} is picking a word`,
    guess: "Save the snowman: pick a letter", yours: (s) => `Your word: ${s}`, waiting: (n) => `Waiting for ${n} to open the post`, watching: "The others guess, you watch", left: (n) => `Tries left: ${n}`, tried: (l, n) => `${n}: letter ${l}`, hit: (l) => `${l}: yes!`, miss: (l) => `${l}: no, the snowman melts`,
    saved: (s) => `Saved! The word: ${s}`, melted: (s) => `Melted… The word: ${s}`, again: "Seal a new one", starts: (n) => `${n} sealed a word — save the snowman`, score: (a, b) => `Saved ${a} · melted ${b}`, broken: (n) => `${n}: the answers do not match the word`, inWord: { uk: "The word is Ukrainian", ru: "The word is Russian", en: "The word is English" }, slot: (i, l) => `Letter ${i}: ${l || "not known yet"}`, key: (l, s) => `Letter ${l}${s}`, used: ", already tried", man: (n) => `Snowman, ${n} of ${MISSES} parts melted`, elsewhere: "The word is on another phone — open the post there", failed: "Couldn't save that — try again", over: "Start over", dropped: (n) => `${n} isn't answering: new round`,
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const threeWords = (l) => {
  const list = LISTS[l] ?? LISTS.en;
  const picked = new Set();
  while (picked.size < 3) picked.add(list[Math.floor(Math.random() * list.length)]);
  return [...picked];
};
const spots = (word, letter) => [...word].flatMap((c, i) => (c === letter ? [i] : []));

const CSS = `
.sn-word { display: flex; justify-content: center; gap: 3px; flex-wrap: wrap; }
.sn-slot { min-width: 20px; height: 28px; padding: 0 2px; display: flex; align-items: center; justify-content: center; border-bottom: 3px solid #0c4a6e; font-size: 20px; font-weight: 800; text-transform: uppercase; color: #082f49; }
.sn-keys { display: grid; gap: 2px; grid-template-rows: repeat(3, 1fr); }
.sn-key { display: flex; align-items: center; justify-content: center; height: 30px; border-radius: 6px; background: #ffffff; color: #0c4a6e; font-size: 14px; font-weight: 700; text-transform: uppercase; box-shadow: 0 1px 0 #7dd3fc; }
.sn-key:active { background: #bae6fd; }
.sn-hit { background: #0e7490; color: #ffffff; }
.sn-miss { background: #e2e8f0; color: #475569; box-shadow: none; text-decoration: line-through; }
.sn-part { transition: transform 700ms ease-in, opacity 700ms ease-in; transform-origin: 60px 138px; transform-box: view-box; }
@media (prefers-reduced-motion: reduce) { .sn-part { transition: none; } }
`;

// Seven things go, one by one: hat, scarf, arms, nose, head, middle, base. What
// is left of him sinks into a growing puddle as the sun climbs.
const Snowman = ({ melted, label }) => {
  const gone = (n) => melted >= n;
  const lower = 1 - melted * 0.06;
  return (
    <svg viewBox="0 0 120 150" role="img" aria-label={label} style={{ height: "100%", maxWidth: "100%", display: "block", margin: "0 auto" }}>
      <circle cx={100} cy={32 - melted * 2} r={10 + melted * 2.2} fill="#fbbf24" />
      <ellipse cx={60} cy={140} rx={24 + melted * 6} ry={5 + melted * 0.8} fill="#7dd3fc" />
      <g className="sn-part" style={{ transform: `scaleY(${lower})` }}>
        {!gone(7) && <circle cx={60} cy={112} r={26} fill="#ffffff" stroke="#bae6fd" strokeWidth={2} />}
        {!gone(6) && <circle cx={60} cy={74} r={20} fill="#ffffff" stroke="#bae6fd" strokeWidth={2} />}
        {!gone(5) && (
          <>
            <circle cx={60} cy={44} r={15} fill="#ffffff" stroke="#bae6fd" strokeWidth={2} />
            <circle cx={55} cy={41} r={1.8} fill="#0f172a" />
            <circle cx={65} cy={41} r={1.8} fill="#0f172a" />
            <path d={melted >= 3 ? "M54 51q6-4 12 0" : "M54 49q6 5 12 0"} fill="none" stroke="#0f172a" strokeWidth={1.6} strokeLinecap="round" />
          </>
        )}
        {!gone(4) && !gone(5) && <path d="M60 45l15 3-15 3z" fill="#f97316" />}
        {!gone(3) && <path d="M42 72L20 58M78 72l22-14" stroke="#78350f" strokeWidth={3} strokeLinecap="round" />}
        {!gone(2) && <path d="M44 60q16 8 32 0v6q-16 8-32 0zM66 64h9v18h-9z" fill="#dc2626" />}
      </g>
      {!gone(1) ? (
        <path d="M47 30h26v-16h-26zM40 30h40v4h-40z" fill="#1e293b" />
      ) : (
        <path d="M78 134h22v-10h-22zM73 134h32v3h-32z" fill="#1e293b" transform="rotate(-8 90 130)" />
      )}
    </svg>
  );
};

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const mineLanguage = LISTS[language()] ? language() : "en";
  const [state, apply] = useSharedState();
  const members = useRoomMembers();
  const now = useNow(30_000);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;
  const first = (id) => (members?.find((m) => m.userId === id)?.displayName ?? id?.replace(/^@/, "").split(":")[0] ?? "—").split(" ")[0];

  const round = Number(state.round) || 1;
  const setter = typeof state.setter === "string" ? state.setter : undefined;
  const len = Number(state.len) || 0;
  const lang = LISTS[state.lang] ? state.lang : "en";
  const tried = isObject(state.tried) ? state.tried : {};
  const answers = isObject(state.ans) ? state.ans : {};
  const outcomes = isObject(state.out) ? state.out : {};
  const iSet = setter === me;

  const slot = `s${round}`;
  const seal = useSealed(slot, { latestOnly: true });
  const sealed = setter !== undefined && seal.sealed.includes(setter) && len > 0;
  const word = iSet && sealed ? seal.mine : undefined;
  const opened = setter !== undefined ? seal.opened[setter] : undefined;

  // What the room knows, from what the setter's phone has answered.
  const found = Array(len).fill("");
  for (const [letter, at] of Object.entries(answers)) for (const i of Array.isArray(at) ? at : []) if (i < len) found[i] = letter;
  const misses = Object.values(answers).filter((at) => Array.isArray(at) && at.length === 0).length;
  const won = len > 0 && found.every(Boolean);
  const lost = misses >= MISSES;
  const over = won || lost;
  const pending = Object.keys(tried).filter((l) => !Array.isArray(answers[l]));
  // Only the setter's phone can go on: picking the word, or answering a letter.
  // A setter who has gone holds the room up, so after a while, on the host's
  // clock from when the waiting began, anyone may start over.
  const stuck = setter !== undefined && !iSet && !over && (!sealed || pending.length > 0)
    && now !== undefined && now - (Number(state.at) || 0) >= WAIT_MS;
  // At the end the word opens, and every phone holds the answers to it.
  const honest = opened === undefined || Object.entries(answers).every(([l, at]) => spots(opened, l).join() === (at ?? []).join());

  const [options, setOptions] = useState(() => threeWords(mineLanguage));
  const [note, setNote] = useState("");
  const [settling, setSettling] = useState(false);
  useChanged(round, () => { setNote(""); setOptions(threeWords(mineLanguage)); });
  useChanged(misses, (n, before) => { if (n > before) { sound("lose", 0.5); haptic("light"); } });
  useChanged(found.filter(Boolean).length, (n, before) => { if (n > before) { sound("pick"); haptic("light"); } });
  useChanged(over ? (won ? "won" : "lost") : "", (now) => {
    if (!now) return;
    sound(now === "won" ? "win" : "lose");
    haptic(now === "won" ? "success" : "warning");
    setSettling(true);
    setTimeout(() => setSettling(false), 1200);
  });

  // A round's seal is only worth keeping while it is played: a post's state
  // is 16 KB. Each phone clears its own, the only ones it may touch.
  const own = isObject(state.by) && isObject(state.by[me]) ? state.by[me] : {};
  const stale = [
    ...Object.keys(isObject(own.sealed) ? own.sealed : {}).map((k) => ["sealed", k]),
    ...Object.keys(isObject(own.opened) ? own.opened : {}).map((k) => ["opened", k]),
  ].filter(([, k]) => k !== slot);
  useEffect(() => {
    if (stale.length === 0) return;
    apply({ batch: { ops: stale.slice(0, 40).map(([s, k]) => ({ del: { path: Spiral.mine(s, k) } })) } })?.catch?.(() => {});
  }, [round, stale.length]);

  // Only the setter's phone knows the word, so it answers every letter it has
  // not answered, here and after a reload, and opens the word at the end.
  const answering = useRef("");
  useEffect(() => {
    if (!iSet || word === undefined || over || pending.length === 0) return;
    const key = `${round}:${pending.join("")}`;
    if (answering.current === key) return;
    answering.current = key;
    const letter = pending[0];
    const at = pending.length === 1 ? spots(word, letter) : null;
    const ops = pending.map((l) => ({ set: { path: ["ans", l], value: spots(word, l) } }));
    const said = at === null ? undefined : summary({ line: every((w2) => (at.length ? w2.hit(letter.toUpperCase()) : w2.miss(letter.toUpperCase()))) });
    Promise.resolve(apply({ batch: { ops } }, said)).catch(() => { answering.current = ""; });
  }, [pending.join(""), word, iSet, over]);

  const closing = useRef("");
  useEffect(() => {
    if (!iSet || word === undefined || !over || opened !== undefined || closing.current === `${round}`) return;
    closing.current = `${round}`;
    const done = async () => {
      await seal.open();
      await apply({ setIfAbsent: { path: ["out", String(round)], value: won ? 1 : 0 } }, summary({ line: every((w2) => (won ? w2.saved(word) : w2.melted(word))), result: Object.values(tried).filter((id) => id !== me) }));
    };
    done().catch(() => { closing.current = ""; });
  }, [over, word, iSet, opened]);

  const take = () => {
    if (!members) return;
    sound("pop");
    haptic("medium");
    setOptions(threeWords(mineLanguage));
    apply({ batch: { ops: [{ setIfAbsent: { path: "setter", value: me } }, { set: { path: "at", value: now ?? 0 } }] } });
  };
  const choose = async (text) => {
    if (!members) return;
    sound("pick");
    haptic("medium");
    try {
      await seal.seal(text);
      await apply({ batch: { ops: [{ set: { path: "len", value: [...text].length } }, { set: { path: "lang", value: mineLanguage } }] } }, summary({ line: every((w2) => w2.starts(first(me))) }));
    } catch {
      setNote(w.failed);
    }
  };
  const press = (letter) => {
    if (!members || iSet || !sealed || over || tried[letter]) return;
    sound("tap");
    haptic("light");
    // A letter is tried once, by whoever pressed first; the first one waiting
    // starts the clock.
    const ops = [{ setIfAbsent: { path: ["tried", letter], value: me } }, ...(pending.length === 0 ? [{ set: { path: "at", value: now ?? 0 } }] : [])];
    apply({ batch: { ops } }, summary({ line: every((w2) => w2.tried(letter.toUpperCase(), first(me))), turn: pending.length === 0 ? setter : undefined }));
  };
  const next = (line) => {
    sound("pop");
    haptic("medium");
    const old = Object.keys(outcomes).filter((k) => Number(k) <= round - KEPT_ROUNDS).map((k) => ({ del: { path: ["out", k] } }));
    apply({ batch: { ops: [{ set: { path: "round", value: round + 1 } }, ...["setter", "len", "lang", "tried", "ans"].map((path) => ({ del: { path } })), ...old] } }, line ? summary({ line }) : undefined);
  };

  const startOver = () => next(every((w2) => w2.dropped(first(setter))));

  const tally = Object.values(outcomes);
  const score = tally.length ? w.score(tally.filter(Boolean).length, tally.filter((v) => !v).length) : "";

  if (!setter || (!sealed && !over)) {
    return (
      <Scene theme="sky">
        <style>{CSS}</style>
        <Stack>
          <Text variant="title" truncate style={{ paddingRight: 34 }}>{iSet ? w.pick : setter ? w.choosing(first(setter)) : w.title}</Text>
          {iSet ? (
            <>
              <Fill><Stack>{options.map((o) => <Choice key={o} label={o} onPress={() => choose(o)} />)}</Stack></Fill>
              <Meta truncate>{note || w.onlyYou}</Meta>
            </>
          ) : (
            <>
              <Fill><Snowman melted={0} label={w.man(0)} /></Fill>
              <Meta truncate>{score || w.rule}</Meta>
              {!setter && <Button onPress={take} disabled={!members}>{w.set}</Button>}
              {stuck && <Button variant="secondary" onPress={startOver}>{w.over}</Button>}
            </>
          )}
        </Stack>
      </Scene>
    );
  }

  const shownWord = opened ?? word;
  const letters = [...ALPHABET[lang]];
  const cols = Math.ceil(letters.length / 3);
  const title = over ? (opened === undefined ? w.title : won ? w.saved(opened) : w.melted(opened)) : w.title;
  const hint = !honest ? w.broken(first(setter))
    : over ? score
    : iSet ? (word === undefined ? w.elsewhere : w.yours(word))
    : pending.length ? w.waiting(first(setter))
    : w.left(MISSES - misses);

  // A snowman in the sun (§ 5.76): he loses a part with every wrong letter.
  return (
    <Scene theme="sky">
      <style>{CSS}</style>
      <Stack gap={6}>
        <Text variant="title" truncate style={{ paddingRight: 34 }}>{title}</Text>
        <Fill><Snowman melted={Math.min(misses, MISSES)} label={w.man(Math.min(misses, MISSES))} /></Fill>
        <div className="sn-word">
          {Array.from({ length: len }, (_, i) => {
            const shown = found[i] || (over ? [...(shownWord ?? "")][i] ?? "" : "");
            return <span key={i} className="sn-slot" aria-label={w.slot(i + 1, found[i])}>{shown}</span>;
          })}
        </div>
        <Meta truncate>{hint}</Meta>
        {over ? (
          <Button key="next" onPress={() => next()} disabled={settling}>{w.again}</Button>
        ) : stuck ? (
          <Button key="over" variant="secondary" onPress={startOver}>{w.over}</Button>
        ) : !iSet ? (
          <div className="sn-keys" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
            {letters.map((l) => {
              const hit = Array.isArray(answers[l]) && answers[l].length > 0;
              const miss = Array.isArray(answers[l]) && answers[l].length === 0;
              return <div key={l} role="gridcell" data-k={l} aria-label={w.key(l.toUpperCase(), tried[l] ? w.used : "")} className={`sn-key${hit ? " sn-hit" : miss ? " sn-miss" : ""}`} onClick={() => press(l)}>{l}</div>;
            })}
          </div>
        ) : (
          <Meta truncate>{w.watching}</Meta>
        )}
        <Only in="expanded">
          <Meta>{w.inWord[lang]}</Meta>
          {score && <Meta>{score}</Meta>}
        </Only>
      </Stack>
    </Scene>
  );
}
