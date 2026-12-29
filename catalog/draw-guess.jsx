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
// The duster (operator, 2026-11-15): a stroke like any other, in the same
// list, marked `e: 1` and with no chalk. Played back in order it wipes what
// was drawn under it, wherever the artist's finger went. A stroke without
// the mark is chalk, as every older one is.
const wipes = (s) => s?.e === 1;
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
    last: (n, t) => `${n}: ${t}?`, starts: "малюнок почато — вгадуйте!", guessed: (a, s) => `${a} вгадує: ${s}!`, shown: (s) => `Слово було: ${s}`, line: (t) => `«${t}»?`,
    won: (s) => `Це ${s}!`, nobody: "Ніхто не вгадав", again: "Малювати далі", yes: "Так!", giveUp: "Показати слово", sure: "Точно показати?", restart: "Почати нове коло", restarted: "Нове коло — хто малює?",
    undo: "Назад", clear: "Стерти", full: "Дошка заповнена — «Назад» або «Стерти»", many: "Забагато спроб — художник підкаже", failed: "Не вдалося записати — спробуйте ще раз", tried: "Спроби", elsewhere: "Слово на іншому телефоні — відкрийте пост там",
    paints: ["Біла", "Жовта", "Рожева", "Блакитна", "Зелена"], duster: "Губка", score: "Рахунок", rule: "Один малює, решта вгадує. Вгадали — очко обом", sheet: "Малюнок",
  },
  ru: {
    title: "Рисую — угадывай", who: "Кто рисует?", start: "Я рисую", pick: "Выберите слово", onlyYou: "Его видите только вы", choosing: (n) => `${n} выбирает слово`,
    drawing: (n) => `Рисует: ${n}`, yourWord: (s) => `Ваше слово: ${s}`, open: "Открой, чтобы рисовать", guess: "Что это?", send: "Угадать", waitDrawing: "Ждём первые штрихи",
    last: (n, t) => `${n}: ${t}?`, starts: "рисунок начат — угадывайте!", guessed: (a, s) => `${a} угадывает: ${s}!`, shown: (s) => `Слово было: ${s}`, line: (t) => `«${t}»?`,
    won: (s) => `Это ${s}!`, nobody: "Никто не угадал", again: "Рисовать дальше", yes: "Да!", giveUp: "Показать слово", sure: "Точно показать?", restart: "Начать новый круг", restarted: "Новый круг — кто рисует?",
    undo: "Назад", clear: "Стереть", full: "Доска заполнена — «Назад» или «Стереть»", many: "Слишком много попыток — художник подскажет", failed: "Не удалось записать — попробуйте ещё раз", tried: "Попытки", elsewhere: "Слово на другом телефоне — откройте пост там",
    paints: ["Белая", "Жёлтая", "Розовая", "Голубая", "Зелёная"], duster: "Губка", score: "Счёт", rule: "Один рисует, остальные угадывают. Угадали — очко обоим", sheet: "Рисунок",
  },
  en: {
    title: "I draw, you guess", who: "Who's drawing?", start: "I'll draw", pick: "Pick your word", onlyYou: "Only you can see it", choosing: (n) => `${n} is picking a word`,
    drawing: (n) => `${n} is drawing`, yourWord: (s) => `Your word: ${s}`, open: "Open to draw", guess: "What is it?", send: "Guess", waitDrawing: "Waiting for the first lines",
    last: (n, t) => `${n}: ${t}?`, starts: "started drawing — guess!", guessed: (a, s) => `${a} guessed it: ${s}!`, shown: (s) => `The word was: ${s}`, line: (t) => `“${t}”?`,
    won: (s) => `It's: ${s}!`, nobody: "Nobody guessed it", again: "Draw next", yes: "Yes!", giveUp: "Show the word", sure: "Really show it?", restart: "Start a new round", restarted: "New round — who's drawing?",
    undo: "Undo", clear: "Clear", full: "The board is full — Undo or Clear", many: "Too many guesses — the artist will help", failed: "Couldn't save that — try again", tried: "Guesses", elsewhere: "The word is on another phone — open the post there",
    paints: ["White", "Yellow", "Pink", "Blue", "Green"], duster: "Board eraser", score: "Score", rule: "One draws, the rest guess. A right guess scores for both", sheet: "The drawing",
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

// The duster in the chalk tray: a swatch's target and its picked look (the
// kit's own classes), with a felt board duster on a dot of board.
const Duster = ({ label, picked, onPick }) => (
  <div
    role="button"
    tabIndex={0}
    aria-label={label}
    aria-pressed={picked}
    className={`s-swatch${picked ? " s-swatch--picked" : ""}`}
    style={{ "--s-swatch": "#2a5246" }}
    onClick={onPick}
    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(); } }}
  >
    <span className="s-swatch__dot" style={{ display: "grid", placeItems: "center" }}>
      <svg viewBox="0 0 24 24" width="80%" height="80%" aria-hidden="true">
        <g transform="rotate(-20 12 12)" strokeLinejoin="round">
          <rect x="3" y="7" width="18" height="6.5" rx="2.2" fill="#c08550" stroke="#5a3415" strokeWidth="1.2" />
          <rect x="3" y="13.5" width="18" height="4" rx="1" fill="#e9e6df" stroke="#5a3415" strokeWidth="1.2" />
          <path d="M5 15.5h14" stroke="#b9b4aa" strokeWidth="0.9" strokeDasharray="1 1.6" />
        </g>
      </svg>
    </span>
  </div>
);

// The chalkboard. A stroke is kept in the board's own 0…1000 and the board is
// square wherever it is shown, so a circle stays a circle.
function Chalkboard({ strokes, pen, colour, wiping, onStroke, onTouch, hint, label, host }) {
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
    if (wipes(s)) {
      // The board is not on this canvas (it is the slate behind it), so
      // taking the chalk away shows the board — then a breath of the dust a
      // duster leaves, like the ghosts of the lessons before. It is broad.
      ctx.lineWidth = Math.max(16, w / 13);
      ctx.globalCompositeOperation = "destination-out";
      ctx.strokeStyle = "#000";
      ctx.stroke();
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 0.05;
      ctx.strokeStyle = "#f8fafc";
      ctx.stroke();
      ctx.globalAlpha = 1;
      return;
    }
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
    live.current = wiping ? { e: 1, p: point(e) } : { c: colour, p: point(e) };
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
    // A stroke the board refused leaves nothing behind, not even dust. A
    // kept one stays drawn until the room's copy redraws it, so it never
    // blinks out on the way.
    if (onStroke(s) === false) redraw();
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
  // How a round ended is said by the artist's phone, in the artist's own corner:
  // a write that is all in its author's corner means the same whenever it lands,
  // so one that lost its place in the room is sent again, and nobody is told that
  // their move didn't count. `state.done` and `state.wins`: the version before.
  const by = isObject(state.by) ? state.by : {};
  const corner = (id, at) => (isObject(by[id]) && isObject(by[id][at]) ? by[id][at] : {});
  const verdict = corner(artist, "done")[round] ?? state.done;
  // A round scores once, under its own key, for whoever guessed and whoever drew.
  const wins = { ...state.wins };
  for (const id of Object.keys(by)) for (const [k, end] of Object.entries(corner(id, "done"))) if (end?.by) wins[k] = [end.by, id];
  const points = {};
  for (const [k, pair] of Object.entries(wins)) if (Number(k) >= round - KEPT_ROUNDS) for (const id of Array.isArray(pair) ? pair : []) points[id] = (points[id] ?? 0) + 1;
  const iDraw = artist === me;
  const ink = JSON.stringify(strokes).length;

  const slot = `w${round}`;
  const seal = useSealed(slot, { latestOnly: true });
  const sealed = artist !== undefined && seal.sealed.includes(artist);
  const word = iDraw && sealed ? seal.mine : undefined;
  const openedWord = artist !== undefined ? seal.opened[artist] : undefined;
  // Over once the word is open too: either of the two can arrive first.
  const done = verdict && (openedWord !== undefined || !sealed) ? verdict : undefined;
  const nameOf = (i) => THINGS[Number(i)]?.[l] ?? "…";
  // An artist who took the chalk and went: after a while, on the host's clock,
  // anyone may start over. Once the word is in, the full view always can.
  const stuck = artist !== undefined && !iDraw && !sealed && !done && now !== undefined && now - (Number(state.at) || 0) >= WAIT_MS;

  const [options, setOptions] = useState(threeWords);
  const [draft, setDraft] = useState("");
  const [colour, setColour] = useState(0);
  const [wiping, setWiping] = useState(false);
  const [note, setNote] = useState("");
  const [sure, setSure] = useState(false);

  // A new round only: one taken back by a refused write keeps what was said.
  useChanged(round, (now, before) => { if (now < before) return; setDraft(""); setNote(""); setSure(false); setWiping(false); setOptions(threeWords()); });
  useChanged(guesses.length, (n, before) => { if (n > before && iDraw) { sound("tap", 0.6); haptic("light"); } });
  // A press meant for «Guess» that arrives just after the right answer lands
  // on the button in its place: that one waits a moment, or the next round
  // wipes the board before the room has seen the word.
  const [settling, setSettling] = useState(false);
  const slate = useRef(null);
  const told = useRef("");
  useChanged(done ? `${round}:${done.by ?? ""}` : "", (now) => {
    // Once, however often a refused verdict is taken back.
    if (!now || told.current === now) return;
    told.current = now;
    sound(done?.by ? "win" : "lose");
    haptic(done?.by === me ? "success" : "medium");
    if (done?.by) burst(slate.current, { from: [0.5, 0.35], colors: [...CHALK, "#ffd84d"], count: 30 });
    setSettling(true);
    setTimeout(() => setSettling(false), 1200);
  });

  // A round's seal is only worth keeping while it is played: a post's state
  // is 16 KB. Each phone clears its own, the only ones it may touch.
  const stale = ["sealed", "opened"].flatMap((at) => Object.keys(corner(me, at)).map((k) => [at, k])).filter(([, k]) => k !== slot);
  // Once a round: one the room lost is sent again by itself, and one refused can
  // wait, since the app says so to someone who did nothing.
  const cleared = useRef(0);
  useEffect(() => {
    if (stale.length === 0 || cleared.current === round) return;
    cleared.current = round;
    apply({ batch: { ops: stale.slice(0, 40).map(([slot, k]) => ({ del: { path: Spiral.mine(slot, k) } })) } })?.catch?.(() => {});
  }, [round, stale.length]);

  // Only the artist's phone can say a guess is right. It looks at every guess
  // it has not seen, here and after a reload, and opens the word for the room.
  // Refused, or lost twice, the verdict goes out again: the app says each such
  // failure to someone who did nothing, so each waits longer.
  const judging = useRef({});
  const [asked, askAgain] = useState(0);
  const finish = async (winner, byHand) => {
    const key = `${round}:${winner ?? ""}`;
    if (judging.current.key !== key) judging.current = { key, winner, tries: 0 };
    const mine = judging.current;
    if (mine.busy || (mine.sent && !byHand) || word === undefined || done) return;
    mine.sent = mine.busy = true;
    let seconds = 3;
    try {
      if (openedWord === undefined) await seal.open();
      if (!verdict) {
        const shown = (w2, i) => (winner ? w2.guessed(first(winner), THINGS[word][i]) : w2.shown(THINGS[word][i]));
        const old = Object.keys(corner(me, "done")).filter((k) => Number(k) <= round - KEPT_ROUNDS).map((k) => ({ del: { path: Spiral.mine("done", k) } }));
        await apply({ batch: { ops: [{ setIfAbsent: { path: Spiral.mine("done", String(round)), value: winner ? { by: winner } : {} } }, ...old] } }, summary({ line: every(shown), turn: winner }));
      }
      setNote("");
    } catch (e) {
      mine.busy = false;
      if (e?.code === "full") return;
      setNote(w.failed);
      seconds = 15;
    }
    mine.busy = false;
    setTimeout(() => { mine.sent = false; askAgain((n) => n + 1); }, Math.min(600, seconds * 2 ** mine.tries) * 1000);
    mine.tries += 1;
  };
  useEffect(() => {
    if (!iDraw || word === undefined || done) return;
    const right = guesses.find((g) => hits(word, g.t));
    // Half of it is in, the word or the verdict, and the other half was lost.
    const half = verdict ? verdict.by ?? null : openedWord !== undefined ? judging.current.winner : undefined;
    if (right) finish(right.by);
    else if (half !== undefined) finish(half);
  }, [guesses.length, word, Boolean(done), iDraw, asked]);

  const take = () => {
    if (!members) return;
    sound("pop");
    haptic("medium");
    setOptions(threeWords());
    setNote("");
    apply({ batch: { ops: [{ setIfAbsent: { path: "artist", value: me } }, { set: { path: "at", value: now ?? 0 } }] } })?.catch?.((e) => { if (e?.code !== "full") setNote(w.failed); });
  };
  const choose = async (i) => {
    if (!members) return;
    sound("pick");
    haptic("medium");
    try {
      await seal.seal(i, summary({ line: every((w2) => w2.starts) }));
      expand().catch(() => {});
    } catch (e) {
      if (e?.code !== "full") setNote(w.failed);
    }
  };
  const addStroke = (s) => {
    // A wipe on a board with no chalk has nothing to take away: not kept.
    if (wipes(s) && !strokes.some((x) => !wipes(x))) return false;
    // A wipe counts towards the board's ink like a line does, so a full
    // board refuses it too: the note points at Undo and Clear instead.
    const item = { id: Math.random().toString(36).slice(2, 8), ...(wipes(s) ? { e: 1 } : { c: s.c }), p: s.p };
    if (ink + JSON.stringify(item).length > MAX_INK) { setNote(w.full); haptic("warning"); return false; }
    setNote("");
    haptic("light");
    // Only a full board is the board's fault; anything else (offline, say)
    // is a refused write.
    Promise.resolve(apply({ listAppend: { path: "strokes", item } })).catch((failure) => { if (failure?.code !== "full") setNote(/too ?large|stateTooLarge/i.test(String(failure)) ? w.full : w.failed); });
    return true;
  };
  const undo = () => {
    const last = strokes[strokes.length - 1];
    setNote("");
    if (last) apply({ listRemove: { path: "strokes", id: last.id } })?.catch?.((e) => { if (e?.code !== "full") setNote(w.failed); });
    haptic("light");
  };
  const wipe = () => {
    // A clean board is for drawing: the chalk comes back to the hand.
    setWiping(false);
    setNote("");
    apply({ set: { path: "strokes", value: [] } })?.catch?.((e) => { if (e?.code !== "full") setNote(w.failed); });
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
    apply({ listAppend: { path: "guesses", item: { id: Math.random().toString(36).slice(2, 8), t: text, by: me } } }, summary({ line: every((w2) => w2.line(text)), mention: firstOfMine ? artist : undefined }))?.catch?.((e) => {
      // Refused, the guess is given back to send again, unless a new one is
      // already being typed.
      setDraft((now) => now || text);
      if (e?.code !== "full") setNote(w.failed);
    });
  };
  const showWord = () => {
    if (!sure) { setSure(true); haptic("warning"); return; }
    setSure(false);
    finish(null, true);
  };
  const next = (line) => {
    sound("pop");
    haptic("medium");
    setNote("");
    apply({ batch: { ops: [{ set: { path: "round", value: round + 1 } }, { del: { path: "artist" } }, { del: { path: "done" } }, { set: { path: "strokes", value: [] } }, { set: { path: "guesses", value: [] } }] } }, line ? summary({ line }) : undefined)?.catch?.((e) => { if (e?.code !== "full") setNote(w.failed); });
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
        <Chalkboard strokes={strokes} pen={pen} colour={colour} wiping={wiping} onStroke={addStroke} onTouch={touch} label={w.sheet} hint={touch ? w.open : undefined} host={slate} />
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
                {CHALK.map((c, i) => <Swatch key={c} color={c} label={w.paints[i]} picked={!wiping && colour === i} onPick={() => { setColour(i); setWiping(false); }} />)}
                <Duster label={w.duster} picked={wiping} onPick={() => setWiping(true)} />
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
                    {iDraw && !done && word !== undefined && <Button variant="secondary" onPress={() => finish(g.by, true)}>{w.yes}</Button>}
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
