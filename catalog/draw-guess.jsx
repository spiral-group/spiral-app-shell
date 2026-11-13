import { useEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useViewport, useExpand, useNow, useSealed, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { fitCanvas, animate, burst } from "@spiral/play";
import { Scene, Stack, Fill, Row, Text, Meta, Button, Choice, Input, List, Square, Swatch, Only } from "@spiral/ui";

// Things to draw, kept by index: the artist seals a number, so a reader in
// another language guesses in their own and every phone opens one word.
const THINGS = [
  ["кіт", "кот", "cat"], ["собака", "собака", "dog"], ["риба", "рыба", "fish"], ["птах", "птица", "bird"], ["слон", "слон", "elephant"],
  ["жираф", "жираф", "giraffe"], ["равлик", "улитка", "snail"], ["метелик", "бабочка", "butterfly"], ["їжак", "ёж", "hedgehog"], ["кріт", "крот", "mole"],
  ["дім", "дом", "house"], ["замок", "замок", "castle"], ["міст", "мост", "bridge"], ["маяк", "маяк", "lighthouse"], ["намет", "палатка", "tent"],
  ["дерево", "дерево", "tree"], ["квітка", "цветок", "flower"], ["гриб", "гриб", "mushroom"], ["кактус", "кактус", "cactus"], ["яблуко", "яблоко", "apple"],
  ["банан", "банан", "banana"], ["кавун", "арбуз", "watermelon"], ["піца", "пицца", "pizza"], ["торт", "торт", "cake"], ["морозиво", "мороженое", "ice cream"],
  ["сонце", "солнце", "sun"], ["місяць", "луна", "moon"], ["хмара", "туча", "cloud"], ["веселка", "радуга", "rainbow"], ["блискавка", "молния", "lightning"],
  ["сніговик", "снеговик", "snowman"], ["парасолька", "зонт", "umbrella"], ["окуляри", "очки", "glasses"], ["капелюх", "шляпа", "hat"], ["черевик", "ботинок", "boot"],
  ["годинник", "часы", "clock"], ["ключ", "ключ", "key"], ["лампа", "лампа", "lamp"], ["ліжко", "кровать", "bed"], ["стілець", "стул", "chair"],
  ["велосипед", "велосипед", "bicycle"], ["автобус", "автобус", "bus"], ["потяг", "поезд", "train"], ["літак", "самолёт", "plane"], ["корабель", "корабль", "ship"],
  ["ракета", "ракета", "rocket"], ["робот", "робот", "robot"], ["гітара", "гитара", "guitar"], ["барабан", "барабан", "drum"], ["м'яч", "мяч", "ball"],
  ["повітряна куля", "воздушный шар", "balloon"], ["корона", "корона", "crown"], ["скриня", "сундук", "chest"], ["якір", "якорь", "anchor"], ["вулкан", "вулкан", "volcano"],
  ["острів", "остров", "island"], ["гора", "гора", "mountain"], ["хвиля", "волна", "wave"], ["зірка", "звезда", "star"], ["серце", "сердце", "heart"],
];
const LANGUAGES = ["uk", "ru", "en"];
const CHALK = ["#f8fafc", "#fde047", "#fda4af", "#7dd3fc", "#86efac"];
const MAX_GUESS = 30;
const MAX_GUESSES = 40;
const KEPT_ROUNDS = 30;
const WAIT_MS = 15 * 60_000; // how long the room waits for an artist to pick
// A post's state is 16 KB and the drawing shares it: forty guesses, the rounds
// kept and the word's opening need the rest, or the board fills and the right
// guess can no longer be said.
const MAX_INK = 7500;

// The post's own words, in the language of whoever is looking at it. The word
// is «sealed»: only the artist's phone has it until someone guesses.
const WORDS = {
  uk: {
    title: "Малюю — вгадуй", who: "Хто малює?", start: "Я малюю", pick: "Оберіть слово", onlyYou: "Його бачите лише ви", choosing: (n) => `${n} обирає слово`,
    drawing: (n) => `Малює: ${n}`, yourWord: (s) => `Ваше слово: ${s}`, open: "Відкрий, щоб малювати", guess: "Що це?", send: "Вгадати", waitDrawing: "Чекаємо на перші штрихи",
    last: (n, t) => `${n}: ${t}?`, starts: (n) => `${n} малює — вгадуйте!`, guessed: (a, s) => `${a} вгадує: ${s}!`, shown: (s) => `Слово було: ${s}`, line: (n, t) => `${n}: «${t}»?`,
    won: (s) => `Це ${s}!`, nobody: "Ніхто не вгадав", again: "Малювати далі", yes: "Так!", giveUp: "Показати слово", sure: "Точно показати?", restart: "Почати нове коло", restarted: "Нове коло — хто малює?",
    undo: "Назад", clear: "Стерти", full: "Дошка заповнена — зітріть щось", many: "Забагато спроб — художник підкаже", failed: "Не вдалося записати — спробуйте ще раз", tried: "Спроби", elsewhere: "Слово на іншому телефоні — відкрийте пост там",
    paints: ["Біла", "Жовта", "Рожева", "Блакитна", "Зелена"], score: "Рахунок", rule: "Один малює, решта вгадує. Вгадали — очко обом", sheet: "Малюнок",
  },
  ru: {
    title: "Рисую — угадывай", who: "Кто рисует?", start: "Я рисую", pick: "Выберите слово", onlyYou: "Его видите только вы", choosing: (n) => `${n} выбирает слово`,
    drawing: (n) => `Рисует: ${n}`, yourWord: (s) => `Ваше слово: ${s}`, open: "Открой, чтобы рисовать", guess: "Что это?", send: "Угадать", waitDrawing: "Ждём первые штрихи",
    last: (n, t) => `${n}: ${t}?`, starts: (n) => `${n} рисует — угадывайте!`, guessed: (a, s) => `${a} угадывает: ${s}!`, shown: (s) => `Слово было: ${s}`, line: (n, t) => `${n}: «${t}»?`,
    won: (s) => `Это ${s}!`, nobody: "Никто не угадал", again: "Рисовать дальше", yes: "Да!", giveUp: "Показать слово", sure: "Точно показать?", restart: "Начать новый круг", restarted: "Новый круг — кто рисует?",
    undo: "Назад", clear: "Стереть", full: "Доска заполнена — сотрите что-нибудь", many: "Слишком много попыток — художник подскажет", failed: "Не удалось записать — попробуйте ещё раз", tried: "Попытки", elsewhere: "Слово на другом телефоне — откройте пост там",
    paints: ["Белая", "Жёлтая", "Розовая", "Голубая", "Зелёная"], score: "Счёт", rule: "Один рисует, остальные угадывают. Угадали — очко обоим", sheet: "Рисунок",
  },
  en: {
    title: "I draw, you guess", who: "Who's drawing?", start: "I'll draw", pick: "Pick your word", onlyYou: "Only you can see it", choosing: (n) => `${n} is picking a word`,
    drawing: (n) => `${n} is drawing`, yourWord: (s) => `Your word: ${s}`, open: "Open to draw", guess: "What is it?", send: "Guess", waitDrawing: "Waiting for the first lines",
    last: (n, t) => `${n}: ${t}?`, starts: (n) => `${n} is drawing — guess!`, guessed: (a, s) => `${a} guessed it: ${s}!`, shown: (s) => `The word was: ${s}`, line: (n, t) => `${n}: “${t}”?`,
    won: (s) => `It's: ${s}!`, nobody: "Nobody guessed it", again: "Draw next", yes: "Yes!", giveUp: "Show the word", sure: "Really show it?", restart: "Start a new round", restarted: "New round — who's drawing?",
    undo: "Undo", clear: "Clear", full: "The board is full — wipe something", many: "Too many guesses — the artist will help", failed: "Couldn't save that — try again", tried: "Guesses", elsewhere: "The word is on another phone — open the post there",
    paints: ["White", "Yellow", "Pink", "Blue", "Green"], score: "Score", rule: "One draws, the rest guess. A right guess scores for both", sheet: "The drawing",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w, LANGUAGES.indexOf(l))]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const plain = (text) => String(text).toLowerCase().replace(/ё/g, "е").replace(/[^\p{L}]/gu, "");
const hits = (i, text) => THINGS[i]?.some((name) => plain(name) === plain(text)) ?? false;
const threeWords = () => {
  const picked = new Set();
  while (picked.size < 3) picked.add(Math.floor(Math.random() * THINGS.length));
  return [...picked];
};

// A used blackboard: a slate green with the ghosts of wiped lessons.
const BOARD = [
  "radial-gradient(40% 22% at 26% 30%, rgb(255 255 255 / 0.05), transparent)",
  "radial-gradient(34% 18% at 70% 66%, rgb(255 255 255 / 0.045), transparent)",
  "radial-gradient(28% 14% at 62% 18%, rgb(255 255 255 / 0.035), transparent)",
  "linear-gradient(160deg, #2a5246, #1d3d35 60%, #183329)",
].join(", ");

// Something new arrives: from below, on a spring, before it is first painted.
const pop = (el) => {
  if (el) animate(el, [{ transform: "translateY(8px) scale(0.92)", opacity: 0 }, { transform: "none", opacity: 1 }], { easing: { stiffness: 460, damping: 22 }, fill: "none" });
};
// Three words dealt one after another: each holds back a little longer.
const dealt = (i) => (el) => {
  if (!el) return;
  const hold = (i * 70) / (420 + i * 70);
  animate(el, [{ transform: "translateY(14px)", opacity: 0 }, { transform: "translateY(14px)", opacity: 0, offset: hold, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }, { transform: "none", opacity: 1 }], { duration: 420 + i * 70, easing: "linear", fill: "none" });
};
const DEAL = [dealt(0), dealt(1), dealt(2)];

// The chalkboard. A stroke is kept in the board's own 0…1000 and the board is
// square wherever it is shown, so a circle stays a circle.
function Chalkboard({ strokes, pen, colour, onStroke, onTouch, hint, label, host }) {
  const canvas = useRef(null);
  const live = useRef(null);
  // Chalk: the line itself, slightly see-through, then a fine broken line
  // of the board's own green through it — the grain a stick leaves.
  const line = (ctx, w, h, s) => {
    const p = s.p ?? [];
    if (p.length < 2) return;
    const width = Math.max(2.5, w / 80);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo((p[0] / 1000) * w, (p[1] / 1000) * h);
    if (p.length === 2) ctx.lineTo((p[0] / 1000) * w + 0.1, (p[1] / 1000) * h);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo((p[i] / 1000) * w, (p[i + 1] / 1000) * h);
    ctx.globalAlpha = 0.93;
    ctx.strokeStyle = CHALK[(s.c ?? 0) % CHALK.length];
    ctx.lineWidth = width;
    ctx.setLineDash([]);
    ctx.stroke();
    ctx.globalAlpha = 0.2;
    ctx.strokeStyle = "#1b3a33";
    ctx.lineWidth = width * 0.35;
    ctx.setLineDash([1, 4.5]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  };
  const redraw = () => {
    const el = canvas.current;
    const ctx = el ? fitCanvas(el) : null;
    if (!ctx) return;
    const { width, height } = el.getBoundingClientRect();
    ctx.clearRect(0, 0, width, height);
    strokes.forEach((s) => line(ctx, width, height, s));
    if (live.current) line(ctx, width, height, live.current);
  };
  useEffect(() => {
    redraw();
    const el = canvas.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => redraw());
    ro.observe(el);
    return () => ro.disconnect();
  });
  const point = (e) => {
    const r = canvas.current.getBoundingClientRect();
    return [Math.min(1000, Math.max(0, Math.round(((e.clientX - r.left) / r.width) * 1000))), Math.min(1000, Math.max(0, Math.round(((e.clientY - r.top) / r.height) * 1000)))];
  };
  const down = (e) => {
    if (!pen) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    live.current = { c: colour, p: point(e) };
    redraw();
  };
  const move = (e) => {
    const s = live.current;
    if (!s) return;
    const [x, y] = point(e);
    const n = s.p.length;
    if (Math.abs(x - s.p[n - 2]) + Math.abs(y - s.p[n - 1]) < 10 || n >= 240) return;
    s.p.push(x, y);
    redraw();
  };
  const up = () => {
    const s = live.current;
    if (!s) return;
    live.current = null;
    onStroke(s);
  };
  return (
    <Square>
      <div ref={host} style={{ position: "relative", width: "100%", height: "100%", borderRadius: 8, background: BOARD, boxShadow: "0 0 0 5px #a8713c, 0 0 0 6px #6e4520, 0 5px 0 6px #4f3016, inset 0 0 30px rgb(0 0 0 / 0.35)", overflow: "hidden" }}>
        <canvas ref={canvas} role="img" aria-label={label} onClick={onTouch} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ width: "100%", height: "100%", display: "block", touchAction: pen ? "none" : "auto" }} />
        {hint && <div style={{ position: "absolute", left: 6, right: 6, bottom: 8, textAlign: "center", pointerEvents: "none" }}><span ref={pop} className="s-chip" style={{ background: "rgb(10 25 20 / 0.7)", color: "#f8fafc" }}>{hint}</span></div>}
      </div>
    </Square>
  );
}

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const l = LANGUAGES.indexOf(WORDS[language()] ? language() : "en");
  const [state, apply] = useSharedState();
  const members = useRoomMembers();
  const { mode } = useViewport();
  const expand = useExpand();
  const now = useNow(30_000);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;
  const first = (id) => (members?.find((m) => m.userId === id)?.displayName ?? id?.replace(/^@/, "").split(":")[0] ?? "—").split(" ")[0];

  const round = Number(state.round) || 1;
  const artist = typeof state.artist === "string" ? state.artist : undefined;
  const strokes = Array.isArray(state.strokes) ? state.strokes : [];
  const guesses = Array.isArray(state.guesses) ? state.guesses : [];
  const done = isObject(state.done) ? state.done : undefined;
  // A round scores once, under its own key, whoever else presses at the time.
  const wins = isObject(state.wins) ? state.wins : {};
  const points = {};
  for (const pair of Object.values(wins)) for (const id of Array.isArray(pair) ? pair : []) points[id] = (points[id] ?? 0) + 1;
  const iDraw = artist === me;
  const ink = JSON.stringify(strokes).length;

  const slot = `w${round}`;
  const seal = useSealed(slot, { latestOnly: true });
  const sealed = artist !== undefined && seal.sealed.includes(artist);
  const word = iDraw && sealed ? seal.mine : undefined;
  const openedWord = artist !== undefined ? seal.opened[artist] : undefined;
  const nameOf = (i) => THINGS[Number(i)]?.[l] ?? "…";
  // An artist who took the chalk and went: after a while, on the host's clock,
  // anyone may start over. Once the word is in, the full view always can.
  const stuck = artist !== undefined && !iDraw && !sealed && !done && now !== undefined && now - (Number(state.at) || 0) >= WAIT_MS;

  const [options, setOptions] = useState(threeWords);
  const [draft, setDraft] = useState("");
  const [colour, setColour] = useState(0);
  const [note, setNote] = useState("");
  const [sure, setSure] = useState(false);

  useChanged(round, () => { setDraft(""); setNote(""); setSure(false); setOptions(threeWords()); });
  useChanged(guesses.length, (n, before) => { if (n > before && iDraw) { sound("tap", 0.6); haptic("light"); } });
  // A press meant for «Guess» that arrives just after the right answer lands
  // on the button in its place: that one waits a moment, or the next round
  // wipes the board before the room has seen the word.
  const [settling, setSettling] = useState(false);
  const slate = useRef(null);
  useChanged(done ? `${round}:${done.by ?? ""}` : "", (now) => {
    if (!now) return;
    sound(done?.by ? "win" : "lose");
    haptic(done?.by === me ? "success" : "medium");
    if (done?.by) burst(slate.current, { from: [0.5, 0.35], colors: [...CHALK, "#ffd84d"], count: 30 });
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
    apply({ batch: { ops: stale.slice(0, 40).map(([slot, k]) => ({ del: { path: Spiral.mine(slot, k) } })) } })?.catch?.(() => {});
  }, [round, stale.length]);

  // Only the artist's phone can say a guess is right. It looks at every guess
  // it has not seen, here and after a reload, and opens the word for the room.
  const judging = useRef("");
  const finish = async (by) => {
    const key = `${round}:${by ?? ""}`;
    if (judging.current === key || word === undefined || done) return;
    judging.current = key;
    try {
      await seal.open();
      const shown = (w2, i) => (by ? w2.guessed(first(by), THINGS[word][i]) : w2.shown(THINGS[word][i]));
      const ops = [{ setIfAbsent: { path: "done", value: by ? { by } : {} } }];
      if (by) ops.push({ setIfAbsent: { path: ["wins", String(round)], value: [by, me] } });
      await apply({ batch: { ops } }, summary({ line: every(shown), turn: by }));
    } catch {
      judging.current = "";
    }
  };
  useEffect(() => {
    if (!iDraw || word === undefined || done) return;
    const right = guesses.find((g) => hits(word, g.t));
    if (right) finish(right.by);
  }, [guesses.length, word, Boolean(done), iDraw]);

  const take = () => {
    if (!members) return;
    sound("pop");
    haptic("medium");
    setOptions(threeWords());
    apply({ batch: { ops: [{ setIfAbsent: { path: "artist", value: me } }, { set: { path: "at", value: now ?? 0 } }] } });
  };
  const choose = async (i) => {
    if (!members) return;
    sound("pick");
    haptic("medium");
    try {
      await seal.seal(i, summary({ line: every((w2) => w2.starts(first(me))) }));
      expand().catch(() => {});
    } catch {
      setNote(w.failed);
    }
  };
  const addStroke = (s) => {
    const item = { id: Math.random().toString(36).slice(2, 8), c: s.c, p: s.p };
    if (ink + JSON.stringify(item).length > MAX_INK) { setNote(w.full); haptic("warning"); return; }
    setNote("");
    haptic("light");
    Promise.resolve(apply({ listAppend: { path: "strokes", item } })).catch(() => setNote(w.full));
  };
  const undo = () => {
    const last = strokes[strokes.length - 1];
    if (last) apply({ listRemove: { path: "strokes", id: last.id } });
    setNote("");
    haptic("light");
  };
  const wipe = () => {
    apply({ set: { path: "strokes", value: [] } });
    setNote("");
    haptic("medium");
  };
  const guess = () => {
    const text = draft.trim().slice(0, MAX_GUESS);
    if (!text || done || iDraw || !members) return;
    if (guesses.length >= MAX_GUESSES) { setNote(w.many); return; }
    const firstOfMine = !guesses.some((g) => g.by === me);
    setDraft("");
    setNote("");
    sound("tap");
    haptic("light");
    apply({ listAppend: { path: "guesses", item: { id: Math.random().toString(36).slice(2, 8), t: text, by: me } } }, summary({ line: every((w2) => w2.line(first(me), text)), mention: firstOfMine ? artist : undefined }))?.catch?.(() => setNote(w.failed));
  };
  const showWord = () => {
    if (!sure) { setSure(true); haptic("warning"); return; }
    setSure(false);
    finish(null);
  };
  const next = (line) => {
    sound("pop");
    haptic("medium");
    const old = Object.keys(wins).filter((k) => Number(k) <= round - KEPT_ROUNDS).map((k) => ({ del: { path: ["wins", k] } }));
    apply({ batch: { ops: [{ set: { path: "round", value: round + 1 } }, { del: { path: "artist" } }, { del: { path: "done" } }, { set: { path: "strokes", value: [] } }, { set: { path: "guesses", value: [] } }, ...old] } }, line ? summary({ line }) : undefined);
  };
  const restart = () => {
    if (!sure) { setSure(true); haptic("warning"); return; }
    setSure(false);
    next(every((w2) => w2.restarted));
  };

  const standings = Object.entries(points).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, n]) => `${first(id)} ${n}`).join(" · ");
  const lastGuess = guesses[guesses.length - 1];

  // Lobby: an empty board and a piece of chalk.
  if (!artist) {
    return (
      <Scene theme="board" bg="linear-gradient(180deg, #3b2a1f 0%, #2a1d15 100%)">
        <Stack>
          <Text variant="title" truncate style={{ paddingRight: 34 }}>{w.title}</Text>
          <Chalkboard strokes={[]} label={w.sheet} hint={w.who} host={slate} />
          <Meta truncate>{standings || w.rule}</Meta>
          <Button onPress={take} disabled={!members}>{w.start}</Button>
        </Stack>
      </Scene>
    );
  }

  if (!sealed && !done) {
    return (
      <Scene theme="board" bg="linear-gradient(180deg, #3b2a1f 0%, #2a1d15 100%)">
        <Stack>
          <Text variant="title" truncate style={{ paddingRight: 34 }}>{iDraw ? w.pick : w.choosing(first(artist))}</Text>
          {iDraw ? (
            <>
              <Fill><Stack>{options.map((i, k) => <div key={i} ref={DEAL[k]}><Choice label={nameOf(i)} onPress={() => choose(i)} /></div>)}</Stack></Fill>
              <Meta truncate>{note || w.onlyYou}</Meta>
            </>
          ) : (
            <>
              <Chalkboard strokes={[]} label={w.sheet} host={slate} />
              {stuck && <Button variant="secondary" onPress={() => next(every((w2) => w2.restarted))}>{w.restart}</Button>}
            </>
          )}
        </Stack>
      </Scene>
    );
  }

  const title = done ? (openedWord !== undefined ? w.won(nameOf(openedWord)) : w.nobody) : w.drawing(iDraw ? first(me) : first(artist));
  const pen = iDraw && !done && mode === "expanded" && word !== undefined;
  const touch = iDraw && !done && mode === "row" ? () => expand().catch(() => {}) : undefined;
  const line = note || (done
    ? (done.by ? w.guessed(first(done.by), nameOf(openedWord)) : w.nobody)
    : iDraw
      ? (word === undefined ? w.elsewhere : w.yourWord(nameOf(word)))
      : lastGuess ? w.last(first(lastGuess.by), lastGuess.t) : w.waitDrawing);

  return (
    <Scene theme="board" bg="linear-gradient(180deg, #3b2a1f 0%, #2a1d15 100%)">
      <Stack>
        <Text variant="title" truncate style={{ paddingRight: 34 }}><span key={title} ref={pop} style={{ display: "inline-block", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", verticalAlign: "bottom" }}>{title}</span></Text>
        <Chalkboard strokes={strokes} pen={pen} colour={colour} onStroke={addStroke} onTouch={touch} label={w.sheet} hint={touch ? w.open : undefined} host={slate} />
        <div key={line} ref={pop} style={{ minWidth: 0 }}><Meta truncate>{line}</Meta></div>
        {done ? (
          <Button key="again" onPress={() => next()} disabled={settling}>{w.again}</Button>
        ) : !iDraw ? (
          <div onKeyDown={(e) => { if (e.key === "Enter") guess(); }}>
            <Row gap={6}>
              <div style={{ flex: 1, minWidth: 0 }}><Input value={draft} onChange={(v) => setDraft(v.slice(0, MAX_GUESS))} placeholder={w.guess} /></div>
              <Button onPress={guess} disabled={!draft.trim() || !members}>{w.send}</Button>
            </Row>
          </div>
        ) : null}
        <Only in="expanded">
          {iDraw && !done && (
            <>
              {/* The chalk tray under the board. */}
              <div style={{ display: "flex", justifyContent: "space-around", alignItems: "center", padding: "0 6px", borderRadius: 8, background: "linear-gradient(180deg, #8a5a2b, #6e4520)", boxShadow: "inset 0 2px 0 rgb(255 255 255 / 0.15), 0 2px 0 #4f3016" }}>
                {CHALK.map((c, i) => <Swatch key={c} color={c} label={w.paints[i]} picked={colour === i} onPick={() => setColour(i)} />)}
              </div>
              <Row gap={6}>
                <div style={{ flex: 1, display: "grid" }}><Button variant="secondary" disabled={!strokes.length} onPress={undo}>{w.undo}</Button></div>
                <div style={{ flex: 1, display: "grid" }}><Button variant="secondary" disabled={!strokes.length} onPress={wipe}>{w.clear}</Button></div>
                <div style={{ flex: 1, display: "grid" }}><Button variant="secondary" onPress={showWord}>{sure ? w.sure : w.giveUp}</Button></div>
              </Row>
            </>
          )}
          {!iDraw && !done && <Button variant="secondary" onPress={restart}>{sure ? w.sure : w.restart}</Button>}
          {guesses.length > 0 && (
            <Fill scroll>
              <Meta>{w.tried}</Meta>
              <List items={guesses.slice().reverse()} keyOf={(g) => g.id} separated expandedMax={12}>
                {(g) => (
                  <Row between>
                    <Text variant="body" truncate>{first(g.by)}: {g.t}</Text>
                    {iDraw && !done && word !== undefined && <Button variant="secondary" onPress={() => finish(g.by)}>{w.yes}</Button>}
                  </Row>
                )}
              </List>
            </Fill>
          )}
          {standings && <Meta truncate>{w.score}: {standings}</Meta>}
        </Only>
      </Stack>
    </Scene>
  );
}
