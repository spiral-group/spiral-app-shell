import { useEffect, useMemo, useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useSeats, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Row, Stack, Meta, Only } from "@spiral/ui";
import { animate, burst, EASE } from "@spiral/play";

const ROLLS = 3;
const BOXES = 13;
const BONUS_AT = 63;
const BONUS = 35;

const IDLE_MS = 24 * 60 * 60_000; // a day without a move: see FreeSeat

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    giveUp: "Звільнити місце", freeSeat: (n) => `Звільнити місце: ${n}`, freed: (b) => `звільнено місце: ${b}`, sure: "Точно? Партія закінчиться", left: "місце звільнено", call: (n) => `Покликати: ${n}`, called: (b) => `запрошення до гри: ${b}`,
    title: "П'ять кубиків", waiting: "Чекаємо суперника…", playing: (n) => `${n} уже грає`, yours: "Ваш кидок", turn: (n) => `Кидає: ${n}`, free: "місце вільне", you: "ви", roll: "Кинути", rollN: (n) => `Кинути (${n})`, pick: "Запишіть у клітинку", hold: "Торкніться кубика, щоб залишити",
    start: "Кидайте — і ви в грі", watch: "Двоє грають, решта дивиться", wrote: (c, p) => `${c} · ${p}`, won: (n, a, b) => `${n} перемагає · ${a}:${b}`, win: (a, b) => `перемога · ${a}:${b}`, draw: (a) => `Нічия · ${a}:${a}`, newGame: "Нова гра", fresh: "Нова гра",
    names: ["Одиниці", "Двійки", "Трійки", "Четвірки", "П'ятірки", "Шістки", "Три однакові", "Чотири однакові", "Три й два", "Мала низка", "Велика низка", "П'ять однакових", "Будь-що"],
    rolling: "котиться…", die: (i, v, kept) => `Кубик ${i}: ${v || "ще не кинуто"}${kept ? ", залишено" : ""}`, used: (p) => `записано ${p}`, could: (p) => `можна ${p}`, bonus: "Бонус", total: "Разом", rule: `Сума верхніх шести клітинок від ${BONUS_AT} дає ще ${BONUS}`,
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    giveUp: "Освободить место", freeSeat: (n) => `Освободить место: ${n}`, freed: (b) => `освобождено место: ${b}`, sure: "Точно? Партия закончится", left: "место освобождено", call: (n) => `Позвать: ${n}`, called: (b) => `приглашение в игру: ${b}`,
    title: "Пять кубиков", waiting: "Ждём соперника…", playing: (n) => `${n} уже играет`, yours: "Ваш бросок", turn: (n) => `Бросает: ${n}`, free: "место свободно", you: "вы", roll: "Бросить", rollN: (n) => `Бросить (${n})`, pick: "Запишите в клетку", hold: "Коснитесь кубика, чтобы оставить",
    start: "Бросайте — и вы в игре", watch: "Двое играют, остальные смотрят", wrote: (c, p) => `${c} · ${p}`, won: (n, a, b) => `${n} побеждает · ${a}:${b}`, win: (a, b) => `победа · ${a}:${b}`, draw: (a) => `Ничья · ${a}:${a}`, newGame: "Новая игра", fresh: "Новая игра",
    names: ["Единицы", "Двойки", "Тройки", "Четвёрки", "Пятёрки", "Шестёрки", "Три одинаковых", "Четыре одинаковых", "Три и два", "Малый ряд", "Большой ряд", "Пять одинаковых", "Что угодно"],
    rolling: "катится…", die: (i, v, kept) => `Кубик ${i}: ${v || "ещё не брошен"}${kept ? ", оставлен" : ""}`, used: (p) => `записано ${p}`, could: (p) => `можно ${p}`, bonus: "Бонус", total: "Всего", rule: `Сумма верхних шести клеток от ${BONUS_AT} даёт ещё ${BONUS}`,
  },
  en: {
    failed: "Couldn't save that — try again",
    giveUp: "Give up seat", freeSeat: (n) => `Free ${n}'s seat`, freed: (b) => `freed ${b}'s seat`, sure: "Sure? This ends the game", left: "gave up the seat", call: (n) => `Invite ${n}`, called: (b) => `invited ${b} to play`,
    title: "Five dice", waiting: "Waiting for an opponent…", playing: (n) => `${n} is playing`, yours: "Your roll", turn: (n) => `${n} to roll`, free: "seat open", you: "you", roll: "Roll", rollN: (n) => `Roll (${n})`, pick: "Write it in a box", hold: "Tap a die to keep it",
    start: "Roll to join the game", watch: "Two play, the rest watch", wrote: (c, p) => `${c} · ${p}`, won: (n, a, b) => `${n} wins · ${a}:${b}`, win: (a, b) => `won · ${a}:${b}`, draw: (a) => `Draw · ${a}:${a}`, newGame: "New game", fresh: "New game",
    names: ["Ones", "Twos", "Threes", "Fours", "Fives", "Sixes", "Three alike", "Four alike", "Three and two", "Short run", "Long run", "Five alike", "Anything"],
    rolling: "rolling…", die: (i, v, kept) => `Die ${i}: ${v || "not rolled"}${kept ? ", kept" : ""}`, used: (p) => `written ${p}`, could: (p) => `could score ${p}`, bonus: "Bonus", total: "Total", rule: `${BONUS_AT} or more in the top six boxes adds ${BONUS}`,
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

const MARKS = ["1", "2", "3", "4", "5", "6", "3×", "4×", "3+2", "1–4", "1–5", "5×", "Σ"];

const sum = (d) => d.reduce((a, b) => a + b, 0);
const counts = (d) => [1, 2, 3, 4, 5, 6].map((f) => d.filter((x) => x === f).length);
const longest = (d) => {
  let best = 0, run = 0;
  for (let f = 1; f <= 6; f += 1) { run = d.includes(f) ? run + 1 : 0; best = Math.max(best, run); }
  return best;
};
const value = (c, d) => {
  if (c < 6) return d.filter((x) => x === c + 1).length * (c + 1);
  const n = counts(d);
  if (c === 6) return Math.max(...n) >= 3 ? sum(d) : 0;
  if (c === 7) return Math.max(...n) >= 4 ? sum(d) : 0;
  if (c === 8) return n.includes(3) && n.includes(2) ? 25 : 0;
  if (c === 9) return longest(d) >= 4 ? 30 : 0;
  if (c === 10) return longest(d) >= 5 ? 40 : 0;
  if (c === 11) return Math.max(...n) === 5 ? 50 : 0;
  return sum(d);
};

// The cards from what was written. A box counts only if its player wrote it
// on their turn, and only once: two taps at once change nothing.
const replay = (moves, who) => {
  const card = { A: {}, B: {} };
  let t = 0;
  for (const m of moves) {
    const side = t % 2 === 0 ? "A" : "B";
    if (t >= BOXES * 2 || m?.by !== who[side] || !Number.isInteger(m.c) || m.c < 0 || m.c >= BOXES || card[side][m.c] !== undefined) continue;
    if (!Array.isArray(m.d) || m.d.length !== 5 || !m.d.every((x) => Number.isInteger(x) && x >= 1 && x <= 6)) continue;
    card[side][m.c] = value(m.c, m.d);
    t += 1;
  }
  return { card, t };
};
const upper = (box) => [0, 1, 2, 3, 4, 5].reduce((s, c) => s + (box[c] ?? 0), 0);
const totalOf = (box) => Object.values(box).reduce((a, b) => a + b, 0) + (upper(box) >= BONUS_AT ? BONUS : 0);

// The look: a green baize table. Five ivory dice with rounded edges and
// deep red pips, thrown across the felt; a die you keep lifts and wears a
// gold ring. Below, the score pad: thirteen cream tabs, the ones you could
// write glowing, the ones written gone dark.
const CSS = `
.fd-dice { display: flex; justify-content: space-between; gap: 2.4cqi; padding: 2px 2px 4px; }
.fd-die { position: relative; flex: 0 1 auto; width: min(17.5%, 15cqh); aspect-ratio: 1; border-radius: 22%; cursor: default; touch-action: manipulation; transition: transform 0.3s var(--s-ease-out); }
.fd-die[aria-pressed] { cursor: pointer; }
.fd-face { position: absolute; inset: 0; border-radius: 22%; background: radial-gradient(circle at 30% 25%, #ffffff, #f5f0e1 60%, #e3dac2); box-shadow: inset 0 -0.18em 0 rgb(120 100 60 / 0.25), inset 0 0.08em 0 #ffffff, 0 0.16em 0.25em rgb(0 0 0 / 0.45); display: grid; grid-template: repeat(3, 1fr) / repeat(3, 1fr); padding: 16%; place-items: center; }
.fd-face--blank { background: radial-gradient(circle at 30% 25%, rgb(255 255 255 / 0.22), rgb(255 255 255 / 0.08)); box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / 0.25); }
.fd-pip { visibility: hidden; width: 72%; aspect-ratio: 1; border-radius: 50%; background: radial-gradient(circle at 40% 35%, #dc2626, #7f1d1d); box-shadow: inset 0 0.04em 0.05em rgb(0 0 0 / 0.5); }
.fd-face[data-face="1"] .fd-pip:nth-child(5) { visibility: visible; }
.fd-face[data-face="2"] .fd-pip:nth-child(1) { visibility: visible; }
.fd-face[data-face="2"] .fd-pip:nth-child(9) { visibility: visible; }
.fd-face[data-face="3"] .fd-pip:nth-child(1) { visibility: visible; }
.fd-face[data-face="3"] .fd-pip:nth-child(5) { visibility: visible; }
.fd-face[data-face="3"] .fd-pip:nth-child(9) { visibility: visible; }
.fd-face[data-face="4"] .fd-pip:nth-child(1) { visibility: visible; }
.fd-face[data-face="4"] .fd-pip:nth-child(3) { visibility: visible; }
.fd-face[data-face="4"] .fd-pip:nth-child(7) { visibility: visible; }
.fd-face[data-face="4"] .fd-pip:nth-child(9) { visibility: visible; }
.fd-face[data-face="5"] .fd-pip:nth-child(1) { visibility: visible; }
.fd-face[data-face="5"] .fd-pip:nth-child(3) { visibility: visible; }
.fd-face[data-face="5"] .fd-pip:nth-child(5) { visibility: visible; }
.fd-face[data-face="5"] .fd-pip:nth-child(7) { visibility: visible; }
.fd-face[data-face="5"] .fd-pip:nth-child(9) { visibility: visible; }
.fd-face[data-face="6"] .fd-pip:nth-child(1) { visibility: visible; }
.fd-face[data-face="6"] .fd-pip:nth-child(3) { visibility: visible; }
.fd-face[data-face="6"] .fd-pip:nth-child(4) { visibility: visible; }
.fd-face[data-face="6"] .fd-pip:nth-child(6) { visibility: visible; }
.fd-face[data-face="6"] .fd-pip:nth-child(7) { visibility: visible; }
.fd-face[data-face="6"] .fd-pip:nth-child(9) { visibility: visible; }
.fd-kept { transform: translateY(-8%); }
.fd-kept .fd-face { box-shadow: 0 0 0 2.5px #fbbf24, 0 0 12px rgb(251 191 36 / 0.6), inset 0 -0.18em 0 rgb(120 100 60 / 0.25), 0 0.3em 0.35em rgb(0 0 0 / 0.45); }
.fd-boxes { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; flex: 1; min-height: 0; grid-auto-rows: 1fr; }
.fd-box { position: relative; border-radius: 8px; background: linear-gradient(180deg, #fffaf0, #f3e8cf); color: #3f2a14; display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1.05; font-size: 12px; font-weight: 800; min-height: 0; box-shadow: 0 2px 0 #b9a27a; opacity: 0.55; font-variant-numeric: tabular-nums; }
.fd-mark { font-size: 15px; font-weight: 800; }
.fd-box span:last-child { font-size: 11px; opacity: 0.85; }
.fd-can { opacity: 1; cursor: pointer; background: linear-gradient(180deg, #fef3c7, #fcd34d); box-shadow: 0 2px 0 #b45309, 0 0 0 2px rgb(253 224 71 / 0.55); }
.fd-can span:last-child { font-size: 13px; opacity: 1; }
.fd-zero { opacity: 0.9; cursor: pointer; }
.fd-used { opacity: 1; background: rgb(0 0 0 / 0.32); color: #ecfdf5; box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.4); }
.fd-used span:last-child { font-size: 13px; opacity: 1; color: #fde68a; }
.fd-row { display: flex; gap: 8px; font-size: 13px; }
.fd-row > :first-child { flex: 1; min-width: 0; }
.fd-row > :not(:first-child) { width: 68px; flex: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (prefers-reduced-motion: reduce) { .fd-die { transition: none; } }
`;

const Die = ({ value: v, kept, label, onPress, can }) => (
  <div role="button" aria-label={label} aria-pressed={can ? kept : undefined} className={`fd-die${kept ? " fd-kept" : ""}`} onClick={onPress}>
    <div className={`fd-face${v ? "" : " fd-face--blank"}`} data-face={v}>
      {Array.from({ length: 9 }, (_, i) => <span key={i} className="fd-pip" />)}
    </div>
  </div>
);

// Getting up, and calling someone to the free seat, so a game never stays with
// its first two for ever. In the full view; the row is the game. A game under
// way ends with the seat, so the first tap only asks.
function SeatTools({ w, seats, members, free, live, onLeave, wrote }) {
  const [sure, setSure] = useState(false);
  const [called, setCalled] = useState([]);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;
  if (!seats.mine) return null;
  const shortName = (m) => (m?.displayName ?? "").split(" ")[0];
  const others = (members ?? []).filter((m) => m.userId !== me && !Object.values(seats.who).includes(m.userId));
  const call = (m) => {
    // Refused, nobody was called: their button comes back.
    Promise.resolve(wrote(seats.invite(free, m.userId, every((w) => w.called(shortName(m)))))).catch(() => setCalled((ids) => ids.filter((id) => id !== m.userId)));
    setCalled((ids) => [...ids, m.userId]);
    sound("pick");
    haptic("light");
  };
  const leave = () => {
    if (live && !sure) {
      setSure(true);
      haptic("warning");
      return;
    }
    onLeave();
    wrote(seats.leave(summary({ line: every((w) => w.left), mention: Object.values(seats.who).filter((id) => id !== me) })));
    setSure(false);
    sound("tap");
    haptic("medium");
  };
  return (
    <Row style={{ flexWrap: "wrap" }}>
      {free && others.slice(0, 3).map((m) => (
        <Button key={m.userId} variant="secondary" disabled={called.includes(m.userId)} onPress={() => call(m)}>{w.call(shortName(m))}</Button>
      ))}
      <Button variant="secondary" onPress={leave}>{sure ? w.sure : w.giveUp}</Button>
    </Row>
  );
}

// A seat whose player has gone. Only a seated person can get up, so a seat
// nobody comes back to would hold the post for good, however long the room
// waited. A game in a chat is played over days, so the moment is a whole day
// without a move, on the host's clock; then anyone else may free it. Moves
// belong to their players, so the game ends with the seat: the first tap asks.
function FreeSeat({ w, seats, members, seat, now, at, onFree }) {
  const [sure, setSure] = useState(false);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;
  const who = seat ? seats.who[seat] : undefined;
  if (!who || who === me || now === undefined || now - at < IDLE_MS) return null;
  const shortName = (id) => (members?.find((m) => m.userId === id)?.displayName ?? id.replace(/^@/, "").split(":")[0]).split(" ")[0];
  const free = () => {
    if (!sure) {
      setSure(true);
      haptic("warning");
      return;
    }
    onFree(seat, summary({ line: every((w) => w.freed(shortName(who))), mention: Object.values(seats.who).filter((id) => id !== me) }));
    setSure(false);
    sound("tap");
    haptic("medium");
  };
  return <Button variant="secondary" onPress={free}>{sure ? w.sure : w.freeSeat(shortName(who))}</Button>;
}

// The head's title, or a refused write said in its place: two lines of the
// kit's small text over the title, which stays there unseen, so the head
// keeps its height and nothing below it moves. Here the line takes the
// score's place too (the head's row holds it, `position: relative`): beside
// the score, the Russian line needs three lines.
const Titled = ({ line, style, children }) => (
  <Text variant="title" truncate style={line ? { ...style, overflow: "visible" } : style}>
    {line ? (
      <>
        <span aria-hidden="true" style={{ display: "block", visibility: "hidden", overflow: "hidden", textOverflow: "ellipsis" }}>{children}</span>
        <span style={{ position: "absolute", left: 0, right: 34, top: "50%", transform: "translateY(-50%)", display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden", whiteSpace: "normal", fontSize: "calc(clamp(11px, 4cqmin, 14px) * var(--s-type, 1))", lineHeight: 1.1, fontWeight: 650, letterSpacing: 0 }}>{line}</span>
      </>
    ) : children}
  </Text>
);

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, put] = useSharedState();
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };
  const apply = (op, said) => wrote(put(op, said));
  const members = useRoomMembers();
  const now = useNow(60_000);
  // When the game last moved: what `FreeSeat` counts from.
  const stamp = { set: { path: "at", value: now ?? 0 } };
  const seats = useSeats(["A", "B"]);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const moves = Array.isArray(state.moves) ? state.moves : [];
  const key = JSON.stringify([moves, seats.who]);
  const { card, t } = useMemo(() => replay(moves, seats.who), [key]);
  const over = t >= BOXES * 2;
  const side = t % 2 === 0 ? "A" : "B";
  const nextSide = side === "A" ? "B" : "A";
  const mine = seats.mine;
  const first = (id) => (members?.find((m) => m.userId === id)?.displayName ?? "").split(" ")[0];
  const myGo = !over && Boolean(members) && (seats.who[side] === me || (!mine && !seats.who[side]));

  const stored = isObject(state.roll) && state.roll.t === t && state.roll.by === seats.who[side] ? state.roll : null;
  const dice = stored?.d ?? [0, 0, 0, 0, 0];
  const rolled = stored?.n ?? 0;
  const kept = stored?.k ?? [false, false, false, false, false];

  useChanged(t, (n, before) => { if (n > before && mine && seats.who[side] === me) { sound("pop"); haptic("light"); } });
  // A THROW, seen the same on every phone that has the post open: until the
  // dice land, they show the faces they had (flickering through others as
  // they tumble), the pad offers nothing and nothing can be kept, written or
  // thrown again — the result is not told before it is seen. A roll that
  // was already there when the post opened is simply there.
  const rollKey = `${t}:${rolled}`;
  const [throwing, setThrowing] = useState(false);
  // The roll whose faces may show: state, so settling it redraws the post.
  const [settled, setSettled] = useState({ key: rollKey, dice });
  const live = useRef(false);
  const THROW = 820;
  // The throw's timers belong to the roll they started for: a newer roll
  // (the turn passed, a seat freed) cancels them, and a landing for a roll
  // that is no longer current is ignored, or it would lock the next turn.
  const current = useRef(rollKey);
  current.current = rollKey;
  const timers = useRef([]);
  const stopTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => stopTimers, []);
  const land = (key, real) => {
    if (key !== current.current) return;
    setSettled({ key, dice: real });
    document.querySelectorAll(".fd-die .fd-face").forEach((face, i) => { face.dataset.face = String(real[i] ?? 0); });
    setThrowing(false);
  };
  useChanged(rollKey, (now, before) => {
    live.current = true;
    stopTimers();
    const [nt, nr] = now.split(":").map(Number), [bt, br] = String(before).split(":").map(Number);
    if (nt !== bt || nr <= br) { land(now, dice); return; }
    setThrowing(true);
    const real = dice;
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.querySelectorAll(".fd-die .fd-face").forEach((face, i) => {
      if (kept[i]) return;
      const spin = (i % 2 ? 1 : -1) * (220 + i * 40);
      animate(face, [
        { transform: `translate(${-40 + i * 12}%, 70%) rotate(${spin}deg) scale(0.6)`, opacity: 0.2, easing: EASE.out },
        { transform: `translate(0, -14%) rotate(${spin / 12}deg) scale(1.06)`, opacity: 1, offset: 0.7, easing: EASE.inOut },
        { transform: "none", opacity: 1 },
      ], { duration: 560 + i * 45, easing: "linear", fill: "none" });
      if (!still) [0, 120, 240, 360, 480].forEach((at) => timers.current.push(setTimeout(() => { face.dataset.face = String(1 + Math.floor(Math.random() * 6)); }, at)));
    });
    timers.current.push(setTimeout(() => land(now, real), THROW));
    if (seats.who[side] !== me) sound("tick", 0.5);
  });
  // A roll that arrived with the state (the post opening) is not a throw.
  useEffect(() => {
    if (!live.current && rollKey !== settled.key) setSettled({ key: rollKey, dice });
    live.current = false;
  }, [rollKey]);
  // Before the throw starts, and while it runs: the faces it had.
  const busy = throwing || rollKey !== settled.key;
  // (A first throw has no faces yet: a die in the air shows some face, not
  // an empty slot.)
  const faces = busy ? dice.map((v, i) => (kept[i] ? v : settled.dice[i] || ((i * 2) % 6) + 1)) : dice;

  // A box written: it pops into the pad.
  useChanged(moves.length, (n, before) => {
    if (n <= before) return;
    const c = moves.at(-1)?.c;
    const tab = document.querySelector(`[data-c="${c}"]`);
    if (tab && moves.at(-1)?.by === (seats.who[shownSideOf()] ?? me)) animate(tab, [{ transform: "scale(0.7)" }, { transform: "scale(1)" }], { easing: { stiffness: 420, damping: 15 }, fill: "none" });
  });
  const totals = { A: totalOf(card.A), B: totalOf(card.B) };
  const winner = !over ? "" : totals.A === totals.B ? "draw" : totals.A > totals.B ? "A" : "B";
  useChanged(winner, (now) => {
    if (now && now !== "draw") setTimeout(() => burst(document.querySelector(".s-scene"), { from: [0.5, 0.35], count: 30 }), 300);
    if (!now || !mine) return;
    sound(now === mine ? "win" : now === "draw" ? "pop" : "lose");
    haptic(now === mine ? "success" : "light");
  });

  // Whose pad is on the table: your own, or the side to move for anyone else.
  function shownSideOf() { return mine ?? side; }

  const roll = () => {
    if (!myGo || rolled >= ROLLS || busy) return;
    // Locked from the press; a throw that never arrives unlocks by itself.
    setThrowing(true);
    const pressed = rollKey;
    setTimeout(() => setThrowing((now) => (now && document.querySelector(".fd-dice")?.dataset.roll === pressed ? false : now)), 2500);
    const d = dice.map((v, i) => (kept[i] ? v : 1 + Math.floor(Math.random() * 6)));
    const thrown = { t, n: rolled + 1, d, k: kept, by: me };
    const ops = [stamp];
    if (!mine) ops.push({ setIfAbsent: { path: ["seats", side], value: me } });
    // The turn's first roll is `setIfAbsent`: of two people taking a free seat
    // in the same moment, the loser's dice must not land over the winner's. One
    // left by a seat lost in the same moment does not count.
    if (rolled > 0) ops.push({ set: { path: "roll", value: thrown } });
    else {
      if (isObject(state.roll)) ops.push({ del: { path: "roll" } });
      ops.push({ setIfAbsent: { path: "roll", value: thrown } });
    }
    apply({ batch: { ops } });
    sound("pop");
    haptic("medium");
  };
  const keep = (i) => {
    if (!myGo || rolled === 0 || rolled >= ROLLS || busy) return;
    sound("tap", 0.5);
    haptic("light");
    apply({ set: { path: ["roll", "k"], value: kept.map((k, j) => (j === i ? !k : k)) } });
  };
  const write = (c) => {
    if (!myGo || rolled === 0 || busy || card[side][c] !== undefined) return;
    const points = value(c, dice);
    const after = { ...card[side], [c]: points };
    const last = t + 1 >= BOXES * 2;
    const a = side === "A" ? totalOf(after) : totals.A, b = side === "B" ? totalOf(after) : totals.B;
    const winner = a === b ? undefined : a > b ? "A" : "B";
    const high = Math.max(a, b), low = Math.min(a, b);
    const line = every((w) => (!last ? w.wrote(w.names[c], points) : !winner ? w.draw(a) : winner === side ? w.win(high, low) : w.won(first(seats.who[winner]), high, low)));
    const told = last ? { result: seats.who[nextSide] !== me ? seats.who[nextSide] : undefined } : seats.ping(nextSide);
    apply({ batch: { ops: [stamp, { listAppend: { path: "moves", item: { c, d: dice, by: me } } }, { del: { path: "roll" } }] } }, summary({ line, ...told }));
    sound(points ? "pick" : "tap");
    haptic("light");
  };
  const cleared = [{ set: { path: "moves", value: [] } }, { del: { path: "roll" } }];
  const again = () => {
    apply({ batch: { ops: [...cleared, stamp] } }, summary({ line: every((w) => w.fresh), ...seats.ping("A") }));
    sound("pop");
  };
  const clear = () => apply({ batch: { ops: [...cleared, stamp] } });
  // The seat and the game in one action: moves are their players'.
  const freeSeat = (seat, said) => apply({ batch: { ops: [{ del: { path: ["seats", seat] } }, ...cleared, stamp] } }, said);

  const shownSide = shownSideOf();
  const box = card[shownSide];
  const nameOf = (s) => (seats.who[s] === me ? w.you : first(seats.who[s]) || w.free);
  const title = over
    ? (winner === "draw" ? w.draw(totals.A) : w.won(first(seats.who[winner]), Math.max(totals.A, totals.B), Math.min(totals.A, totals.B)))
    : seats.who[side] === me ? w.yours
    : seats.who[side] ? w.turn(first(seats.who[side]))
    // The seat to move is empty: «waiting» to the one who sits, an
    // invitation (who is already playing) to the rest.
    : mine ? w.waiting
    : seats.who.A || seats.who.B ? w.playing(first(seats.who.A ?? seats.who.B))
    : w.title;
  // The line stays while the head says what it said when the write was
  // turned away: a move, a turn or a result coming in takes it off.
  const failedAt = useRef(null);
  const refused = failed && (failedAt.current === null || failedAt.current === title);
  useEffect(() => {
    if (!failed) failedAt.current = null;
    else if (failedAt.current === null) failedAt.current = title;
    else if (failedAt.current !== title) setFailed(false);
  }, [failed, title]);

  // A card table (§ 5.76): ivory dice with oxblood pips, thirteen boxes marked
  // with the same signs in every language; yours are the ones you see.
  return (
    <Scene theme="board" bg="radial-gradient(120% 90% at 50% 15%, #15803d, #064e3b 60%, #022c22)">
      <style>{CSS}</style>
      <Stack>
        <Row between style={{ position: "relative" }}>
          <Titled line={refused ? w.failed : null}>{title}</Titled>
          <span className="s-chip" style={{ marginRight: 34, flex: "none", background: "rgb(0 0 0 / 0.35)", color: "#fde68a", fontVariantNumeric: "tabular-nums", visibility: refused ? "hidden" : undefined }}>{`${totals.A}:${totals.B}`}</span>
        </Row>
        <div className="fd-dice" data-roll={rollKey}>
          {faces.map((v, i) => (
            <Die key={i} value={v} kept={Boolean(kept[i])} can={myGo && rolled > 0 && rolled < ROLLS && !busy} label={busy && !kept[i] ? `${w.die(i + 1, 1, false).replace(/\d+$/, "")}${w.rolling}` : w.die(i + 1, v, kept[i])} onPress={() => keep(i)} />
          ))}
        </div>
        <div className="fd-boxes">
          {MARKS.map((mark, c) => {
            const written = box[c];
            const could = myGo && rolled > 0 && !busy && written === undefined ? value(c, dice) : undefined;
            return (
              <div
                key={c}
                role="gridcell"
                data-c={c}
                data-free={could !== undefined ? "" : undefined}
                aria-label={`${w.names[c]}: ${written !== undefined ? w.used(written) : could !== undefined ? w.could(could) : "—"}`}
                className={`fd-box${written !== undefined ? " fd-used" : could ? " fd-can" : could === 0 ? " fd-zero" : ""}`}
                onClick={() => write(c)}
              >
                <span className="fd-mark">{mark}</span>
                <span>{written ?? could ?? " "}</span>
              </div>
            );
          })}
        </div>
        {over ? (
          <Button onPress={again}>{w.newGame}</Button>
        ) : myGo && rolled < ROLLS ? (
          <Button onPress={roll} disabled={!members || busy}>{rolled ? w.rollN(ROLLS - rolled) : w.roll}</Button>
        ) : (
          <Meta truncate>{myGo ? w.pick : mine ? (seats.who[side] ? w.turn(nameOf(side)) : w.rule) : !seats.full ? w.start : w.watch}</Meta>
        )}
        <Only in="expanded">
          <Meta truncate>{myGo && rolled > 0 && rolled < ROLLS ? w.hold : w.rule}</Meta>
          <div>
            <div className="fd-row"><span /><b>{nameOf("A")}</b><b>{nameOf("B")}</b></div>
            {w.names.map((name, c) => (
              <div key={c} className="fd-row"><span>{name}</span><span>{card.A[c] ?? "·"}</span><span>{card.B[c] ?? "·"}</span></div>
            ))}
            <div className="fd-row"><span>{w.bonus}</span><span>{upper(card.A) >= BONUS_AT ? BONUS : "·"}</span><span>{upper(card.B) >= BONUS_AT ? BONUS : "·"}</span></div>
            <div className="fd-row"><b>{w.total}</b><b>{totals.A}</b><b>{totals.B}</b></div>
          </div>
          <FreeSeat w={w} seats={seats} members={members} seat={over ? undefined : side} now={now} at={Number(state.at) || 0} onFree={freeSeat} />
          <SeatTools w={w} seats={seats} members={members} free={!seats.who.A ? "A" : !seats.who.B ? "B" : undefined} live={t > 0 && !over} onLeave={clear} wrote={wrote} />
        </Only>
      </Stack>
    </Scene>
  );
}
