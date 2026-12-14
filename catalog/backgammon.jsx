import { useEffect, useMemo, useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useSeats, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Row, Stack, Meta, Only } from "@spiral/ui";
import { animate, burst, EASE } from "@spiral/play";

const BAR = 24;
const OFF = 25;

const IDLE_MS = 24 * 60 * 60_000; // a day without a move: see FreeSeat

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    giveUp: "Звільнити місце", freeSeat: (n) => `Звільнити місце: ${n}`, freed: (b) => `звільнено місце: ${b}`, sure: "Точно? Партія закінчиться", left: "місце звільнено", call: (n) => `Покликати: ${n}`, called: (b) => `запрошення до гри: ${b}`,
    title: "Нарди", waiting: "Чекаємо суперника…", yourMove: "Ваш хід", movesN: (n) => `Ходить ${n}`, movesAs: (n, s) => `Ходить ${n} (${s})`, plays: (n, s) => `${n} грає ${s}`, sat: (s) => `у грі · ${s}`, playAs: (s) => `Грати ${s}`, short: { W: "Світлі", B: "Темні" }, rolling: "Кидаємо…",
    W: "світлі", B: "темні", by: { W: "світлими", B: "темними" }, turn: (s) => `Хід: ${s}`, free: "місце вільне", you: "ви", won: (s, n) => `${s} перемагають${n ? " · " + n : ""}`, gammon: "подвійна перемога",
    roll: "Кинути кубики", done: "Готово", undo: "Назад", noMove: "Ходу немає", pick: "Оберіть шашку", to: "Куди ставимо?", finished: "Хід зроблено", newGame: "Нова гра", fresh: "Нова гра",
    mine: (s) => `Ви граєте ${s}`, take: (s) => `Киньте кубики — граєте ${s}`, watch: "Двоє грають, решта дивиться", moved: (s, d, m) => `${s} ${d}: ${m}`, stuck: "ходу немає", bar: "бар", off: "зняти",
    point: (n, c, s) => `Пункт ${n}: ${c ? `${c} ${s}` : "порожньо"}`, barLabel: (a, b) => `Бар: світлих ${a}, темних ${b}`, offLabel: (a, b) => `Знято: світлих ${a}, темних ${b}`, dice: (a, b) => `Кубики: ${a} і ${b}`, home: (a, b) => `Удома вже: світлі ${a}, темні ${b}`, rules: "Шашка на барі заходить першою. Удома всі — можна знімати",
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    giveUp: "Освободить место", freeSeat: (n) => `Освободить место: ${n}`, freed: (b) => `освобождено место: ${b}`, sure: "Точно? Партия закончится", left: "место освобождено", call: (n) => `Позвать: ${n}`, called: (b) => `приглашение в игру: ${b}`,
    title: "Нарды", waiting: "Ждём соперника…", yourMove: "Ваш ход", movesN: (n) => `Ходит ${n}`, movesAs: (n, s) => `Ходит ${n} (${s})`, plays: (n, s) => `${n} играет ${s}`, sat: (s) => `в игре · ${s}`, playAs: (s) => `Играть ${s}`, short: { W: "Белые", B: "Чёрные" }, rolling: "Бросаем…",
    W: "белые", B: "чёрные", by: { W: "белыми", B: "чёрными" }, turn: (s) => `Ход: ${s}`, free: "место свободно", you: "вы", won: (s, n) => `${s} побеждают${n ? " · " + n : ""}`, gammon: "двойная победа",
    roll: "Бросить кубики", done: "Готово", undo: "Назад", noMove: "Хода нет", pick: "Выберите шашку", to: "Куда ставим?", finished: "Ход сделан", newGame: "Новая игра", fresh: "Новая игра",
    mine: (s) => `Вы играете ${s}`, take: (s) => `Бросьте кубики — играете ${s}`, watch: "Двое играют, остальные смотрят", moved: (s, d, m) => `${s} ${d}: ${m}`, stuck: "хода нет", bar: "бар", off: "снять",
    point: (n, c, s) => `Пункт ${n}: ${c ? `${c} ${s}` : "пусто"}`, barLabel: (a, b) => `Бар: белых ${a}, чёрных ${b}`, offLabel: (a, b) => `Снято: белых ${a}, чёрных ${b}`, dice: (a, b) => `Кубики: ${a} и ${b}`, home: (a, b) => `Дома уже: белые ${a}, чёрные ${b}`, rules: "Шашка на баре заходит первой. Все дома — можно снимать",
  },
  en: {
    failed: "Couldn't save that — try again",
    giveUp: "Give up seat", freeSeat: (n) => `Free ${n}'s seat`, freed: (b) => `freed ${b}'s seat`, sure: "Sure? This ends the game", left: "gave up the seat", call: (n) => `Invite ${n}`, called: (b) => `invited ${b} to play`,
    title: "Backgammon", waiting: "Waiting for an opponent…", yourMove: "Your move", movesN: (n) => `${n} to move`, movesAs: (n, s) => `${n} to move (${s})`, plays: (n, s) => `${n} plays ${s}`, sat: (s) => `joined as ${s}`, playAs: (s) => `Play ${s}`, short: { W: "Light", B: "Dark" }, rolling: "Rolling…",
    W: "Light", B: "Dark", by: { W: "Light", B: "Dark" }, turn: (s) => `${s} to move`, free: "seat open", you: "you", won: (s, n) => `${s} wins${n ? " · " + n : ""}`, gammon: "a double win",
    roll: "Roll the dice", done: "Done", undo: "Undo", noMove: "No move", pick: "Pick a checker", to: "Where to?", finished: "Move made", newGame: "New game", fresh: "New game",
    mine: (s) => `You play ${s}`, take: (s) => `Roll to play ${s}`, watch: "Two play, the rest watch", moved: (s, d, m) => `${s} ${d}: ${m}`, stuck: "no move", bar: "bar", off: "off",
    point: (n, c, s) => `Point ${n}: ${c ? `${c} ${s}` : "empty"}`, barLabel: (a, b) => `Bar: Light ${a}, Dark ${b}`, offLabel: (a, b) => `Off: Light ${a}, Dark ${b}`, dice: (a, b) => `Dice: ${a} and ${b}`, home: (a, b) => `Home already: Light ${a}, Dark ${b}`, rules: "A checker on the bar comes in first. All home, you may bear off",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

const other = (s) => (s === "W" ? "B" : "W");
const other_ = other;
const sign = (s) => (s === "W" ? 1 : -1);
const opening = () => {
  const p = Array(24).fill(0);
  p[23] = 2; p[12] = 5; p[7] = 3; p[5] = 5;
  p[0] = -2; p[11] = -5; p[16] = -3; p[18] = -5;
  return { p, bar: { W: 0, B: 0 }, off: { W: 0, B: 0 } };
};

// Light runs 23 → 0, Dark 0 → 23. What one die can do, from where.
const stepsFor = (pos, s, die) => {
  const k = sign(s);
  const open = (i) => pos.p[i] * k >= -1;
  if (pos.bar[s] > 0) {
    const entry = s === "W" ? 24 - die : die - 1;
    return open(entry) ? [[BAR, entry]] : [];
  }
  const mine = (i) => pos.p[i] * k > 0;
  const allHome = pos.p.every((_, i) => !mine(i) || (s === "W" ? i <= 5 : i >= 18));
  const out = [];
  for (let i = 0; i < 24; i += 1) {
    if (!mine(i)) continue;
    const to = i - k * die;
    if (to >= 0 && to <= 23) {
      if (open(to)) out.push([i, to]);
    } else if (allHome) {
      const far = s === "W" ? i + 1 : 24 - i;
      const behind = pos.p.some((_, j) => mine(j) && (s === "W" ? j > i : j < i));
      if (far === die || (die > far && !behind)) out.push([i, OFF]);
    }
  }
  return out;
};
const stepped = (pos, s, [from, to]) => {
  const k = sign(s);
  const next = { p: pos.p.slice(), bar: { ...pos.bar }, off: { ...pos.off } };
  if (from === BAR) next.bar[s] -= 1;
  else next.p[from] -= k;
  if (to === OFF) next.off[s] += 1;
  else {
    if (next.p[to] * k === -1) {
      next.p[to] = 0;
      next.bar[other(s)] += 1;
    }
    next.p[to] += k;
  }
  return next;
};
const without = (dice, die) => {
  const i = dice.indexOf(die);
  return [...dice.slice(0, i), ...dice.slice(i + 1)];
};
const deepest = (pos, s, dice) => {
  let top = 0;
  for (const die of new Set(dice)) {
    for (const step of stepsFor(pos, s, die)) {
      top = Math.max(top, 1 + deepest(stepped(pos, s, step), s, without(dice, die)));
      if (top === dice.length) return top;
    }
  }
  return top;
};
// The rule that makes it a game: as many dice as can be played must be, and
// if only one of two can, the higher.
const allowed = (pos, s, dice) => {
  const most = deepest(pos, s, dice);
  if (most === 0) return [];
  let out = [];
  for (const die of new Set(dice)) {
    for (const step of stepsFor(pos, s, die)) {
      if (1 + deepest(stepped(pos, s, step), s, without(dice, die)) === most) out.push({ step, die });
    }
  }
  if (most === 1 && dice.length === 2 && dice[0] !== dice[1]) {
    const high = Math.max(...dice);
    if (out.some((m) => m.die === high)) out = out.filter((m) => m.die === high);
  }
  return out;
};
const diceOf = ([a, b]) => (a === b ? [a, a, a, a] : [a, b]);
const walk = (pos, s, dice, steps) => {
  let now = pos, left = dice;
  for (const [from, to] of steps) {
    const found = allowed(now, s, left).find((m) => m.step[0] === from && m.step[1] === to);
    if (!found) return null;
    now = stepped(now, s, found.step);
    left = without(left, found.die);
  }
  return { pos: now, left };
};

// The game from what was played. A turn stands whole or not at all: its
// player, the dice it was rolled with, and nothing left that could be played.
const replay = (log, who, first) => {
  let pos = opening(), turn = first, turns = 0;
  for (const m of log) {
    if (pos.off.W === 15 || pos.off.B === 15 || m?.by !== who[turn] || !Array.isArray(m.d) || !Array.isArray(m.m)) continue;
    const played = walk(pos, turn, diceOf(m.d), m.m);
    if (!played) continue;
    if (played.pos.off[turn] < 15 && allowed(played.pos, turn, played.left).length > 0) continue;
    pos = played.pos;
    turn = other(turn);
    turns += 1;
  }
  return { pos, turn, turns };
};

const roll2 = (first) => {
  const die = () => 1 + Math.floor(Math.random() * 6);
  const a = die();
  let b = die();
  // The very first roll of a game is never a double.
  if (first && a === b) b = (a % 6) + 1;
  return [a, b];
};

// The look: a travelling case — a rosewood frame and bar, green baize,
// long points in ivory and red, turned checkers in ivory and jet with a
// groove, and real dice with pips. A checker slides from its point to the
// next; the dice tumble when they are thrown.
// A checker never takes a tap: the point under the finger does. A checker
// still sliding from the last step lies over the next point for a moment,
// and its own point used to take the tap meant for the one beneath.
const CSS = `
.bk-board { flex: 1; min-height: 0; display: flex; gap: 0; padding: 5px; border-radius: 10px; background: radial-gradient(120% 90% at 50% 50%, #166534, #0b3d20); box-shadow: inset 0 0 0 5px #6b3a1f, inset 0 0 0 6px #3b1f0f, inset 0 0 14px 6px rgb(0 0 0 / 0.45), 0 8px 18px rgb(0 0 0 / 0.45); }
.bk-half { flex: 1; min-width: 0; display: grid; grid-template-columns: repeat(6, 1fr); grid-template-rows: repeat(2, 1fr); gap: 0 1px; padding: 2px 1px; }
.bk-pt { position: relative; min-width: 0; min-height: 0; display: flex; align-items: center; overflow: visible; cursor: default; }
.bk-pt::before { content: ""; position: absolute; inset: 0 6%; background: linear-gradient(180deg, var(--tone), var(--tone-2)); clip-path: polygon(50% 88%, 0 0, 100% 0); }
.bk-up { flex-direction: column-reverse; justify-content: flex-start; }
.bk-up::before { clip-path: polygon(50% 12%, 0 100%, 100% 100%); background: linear-gradient(0deg, var(--tone), var(--tone-2)); }
.bk-down { flex-direction: column; justify-content: flex-start; }
.bk-ch { position: relative; z-index: 1; flex: none; pointer-events: none; width: 90%; aspect-ratio: 1; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 10px; font-weight: 900; line-height: 1; margin-bottom: -1px; }
.bk-W { background: repeating-radial-gradient(circle, transparent 0 30%, rgb(120 90 40 / 0.2) 30% 36%, transparent 36% 100%), radial-gradient(circle at 36% 30%, #fffdf6, #e7dcc2 72%); box-shadow: 0 1px 1.5px rgb(0 0 0 / 0.55), inset 0 0 0 1px #b8a57d; color: #3b1f0f; }
.bk-B { background: repeating-radial-gradient(circle, transparent 0 30%, rgb(255 255 255 / 0.12) 30% 36%, transparent 36% 100%), radial-gradient(circle at 36% 30%, #4b5563, #111827 72%); box-shadow: 0 1px 1.5px rgb(0 0 0 / 0.55), inset 0 0 0 1px #000000; color: #fde68a; }
.bk-mid { flex: none; width: 16px; margin: -5px 2px; background: linear-gradient(90deg, #4a2a14, #7a4a24 50%, #4a2a14); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; box-shadow: 0 0 6px rgb(0 0 0 / 0.4); }
.bk-mid .bk-ch { width: 14px; }
.bk-tray { flex: none; width: 22px; margin: -2px -2px -2px 3px; background: linear-gradient(180deg, #3b1f0f, #5b3417 50%, #3b1f0f); border-radius: 4px; box-shadow: inset 0 0 6px rgb(0 0 0 / 0.6); display: flex; flex-direction: column; align-items: center; justify-content: space-between; padding: 6px 0; color: #fef3c7; font-size: 11px; font-weight: 800; }
.bk-tray i { font-style: normal; width: 19px; height: 19px; border-radius: 50%; display: grid; place-items: center; font-size: 11px; line-height: 1; }
.bk-can { cursor: pointer; }
.bk-can::after { content: ""; position: absolute; inset: 0; border-radius: 4px; box-shadow: inset 0 0 0 2px rgb(253 224 71 / 0.75); pointer-events: none; }
.bk-sel::after { content: ""; position: absolute; inset: 0; border-radius: 4px; box-shadow: inset 0 0 0 2px #fde047, inset 0 0 12px rgb(253 224 71 / 0.45); pointer-events: none; }
.bk-to { cursor: pointer; }
.bk-to::after { content: ""; position: absolute; inset: 0; border-radius: 4px; background: rgb(134 239 172 / 0.2); box-shadow: inset 0 0 0 2px #86efac; pointer-events: none; }
.bk-tray.bk-to { box-shadow: inset 0 0 0 2px #86efac, inset 0 0 6px rgb(0 0 0 / 0.6); }
.bk-dice { display: flex; gap: 4px; flex: none; }
.bk-die { position: relative; z-index: 6; width: 28px; height: 28px; border-radius: 22%; display: grid; grid-template: repeat(3, 1fr) / repeat(3, 1fr); padding: 4px; place-items: center; background: radial-gradient(circle at 30% 25%, #ffffff, #f5f0e1 60%, #e3dac2); box-shadow: inset 0 -2px 0 rgb(120 100 60 / 0.25), inset 0 1px 0 #ffffff, 0 3px 6px rgb(0 0 0 / 0.45); transition: opacity 0.3s var(--s-ease-out); }
.bk-die b { width: 5px; height: 5px; border-radius: 50%; background: radial-gradient(circle at 40% 35%, #dc2626, #7f1d1d); opacity: 0; }
.bk-die[data-face="1"] b:nth-child(5) { opacity: 1; }
.bk-die[data-face="2"] b:nth-child(1) { opacity: 1; }
.bk-die[data-face="2"] b:nth-child(9) { opacity: 1; }
.bk-die[data-face="3"] b:nth-child(1) { opacity: 1; }
.bk-die[data-face="3"] b:nth-child(5) { opacity: 1; }
.bk-die[data-face="3"] b:nth-child(9) { opacity: 1; }
.bk-die[data-face="4"] b:nth-child(1) { opacity: 1; }
.bk-die[data-face="4"] b:nth-child(3) { opacity: 1; }
.bk-die[data-face="4"] b:nth-child(7) { opacity: 1; }
.bk-die[data-face="4"] b:nth-child(9) { opacity: 1; }
.bk-die[data-face="5"] b:nth-child(1) { opacity: 1; }
.bk-die[data-face="5"] b:nth-child(3) { opacity: 1; }
.bk-die[data-face="5"] b:nth-child(5) { opacity: 1; }
.bk-die[data-face="5"] b:nth-child(7) { opacity: 1; }
.bk-die[data-face="5"] b:nth-child(9) { opacity: 1; }
.bk-die[data-face="6"] b:nth-child(1) { opacity: 1; }
.bk-die[data-face="6"] b:nth-child(3) { opacity: 1; }
.bk-die[data-face="6"] b:nth-child(4) { opacity: 1; }
.bk-die[data-face="6"] b:nth-child(6) { opacity: 1; }
.bk-die[data-face="6"] b:nth-child(7) { opacity: 1; }
.bk-die[data-face="6"] b:nth-child(9) { opacity: 1; }
.bk-spent { opacity: 0.35; }
.bk-foot { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-height: 40px; }
.bk-foot .s-button { white-space: nowrap; flex: none; padding: 0 12px; font-size: clamp(13px, 4.2cqmin, 16px); }
.bk-btn { display: inline-flex; align-items: center; gap: 6px; }
.bk-btn i { flex: none; width: 1.1em; height: 1.1em; border-radius: 50%; }
.bk-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) { .bk-die { transition: none; } }
`;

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
// keeps its height and nothing below it moves.
const Titled = ({ line, style, children }) => (
  <Text variant="title" truncate style={line ? { ...style, position: "relative", overflow: "visible" } : style}>
    {line ? (
      <>
        <span aria-hidden="true" style={{ display: "block", visibility: "hidden", overflow: "hidden", textOverflow: "ellipsis" }}>{children}</span>
        <span style={{ position: "absolute", left: 0, right: style?.paddingRight ?? 0, top: "50%", transform: "translateY(-50%)", display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden", whiteSpace: "normal", fontSize: "calc(clamp(11px, 4cqmin, 14px) * var(--s-type, 1))", lineHeight: 1.1, fontWeight: 650, letterSpacing: 0 }}>{line}</span>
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
  const clock = useNow(60_000);
  // When the game last moved: what `FreeSeat` counts from.
  const stamp = { set: { path: "at", value: clock ?? 0 } };
  const seats = useSeats(["W", "B"]);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const log = Array.isArray(state.log) ? state.log : [];
  const first = state.first === "B" ? "B" : "W";
  const key = JSON.stringify([log, seats.who, first]);
  const { pos, turn, turns } = useMemo(() => replay(log, seats.who, first), [key]);
  const winner = pos.off.W === 15 ? "W" : pos.off.B === 15 ? "B" : "";
  const over = Boolean(winner);
  const double = over && pos.off[other(winner)] === 0;
  const mine = seats.mine;
  const shortName = (id) => (members?.find((m) => m.userId === id)?.displayName ?? "").split(" ")[0];
  const myGo = !over && Boolean(members) && (seats.who[turn] === me || (!mine && !seats.who[turn]));

  // A roll is the turn's own: `setIfAbsent`, so two presses are one roll, and
  // one left by a seat that was lost in the same moment does not count.
  const roll = isObject(state.roll) && state.roll.t === turns && state.roll.by === seats.who[turn] && Array.isArray(state.roll.d) ? state.roll : null;
  const rolling = myGo && roll === null;
  const dice = roll ? diceOf(roll.d) : [];

  // The turn being played stays on this phone until it is done: it can be
  // taken back, and the room hears it whole.
  const [steps, setSteps] = useState([]);
  const [held, setHeld] = useState(null);
  const playing = useMemo(() => (roll ? walk(pos, turn, dice, steps) : null), [key, JSON.stringify(roll), JSON.stringify(steps)]);
  const now = playing?.pos ?? pos;
  const left = playing?.left ?? dice;
  // While the dice are in the air nothing can be moved and nothing is said:
  // the result counts when it lands, on every phone at once.
  const [throwing, setThrowing] = useState(false);
  const options = useMemo(() => (roll && myGo && playing && !throwing ? allowed(now, turn, left) : []), [key, JSON.stringify(roll), JSON.stringify(steps), myGo, throwing]);
  const sources = new Set(options.map((m) => m.step[0]));
  const targets = new Set(options.filter((m) => m.step[0] === held).map((m) => m.step[1]));
  const finished = Boolean(roll) && myGo && !throwing && options.length === 0;

  useChanged(turns, (n, before) => {
    setSteps([]);
    setHeld(null);
    if (n > before && mine && seats.who[turn] === me) { sound("pop"); haptic("light"); }
  });
  useChanged(log.length === 0 ? "fresh" : "game", () => { setSteps([]); setHeld(null); });
  useChanged(winner, (now2) => {
    if (now2) setTimeout(() => burst(document.querySelector(".s-scene"), { from: [0.5, 0.45], count: 30 }), 400);
    if (!now2 || !mine) return;
    sound(now2 === mine ? "win" : "lose");
    haptic(now2 === mine ? "success" : "light");
  });

  // MOTION. A checker you move slides from where it stood; a turn played on
  // another phone slides its checkers in turn; thrown dice tumble.
  const from = useRef(null);
  const topOf = (i) => {
    const el = document.querySelector(`[data-sq="${i === BAR ? "bar" : i === OFF ? "off" : i}"]`);
    const all = el?.querySelectorAll(".bk-ch");
    return all && all.length ? all[all.length - 1] : el;
  };
  const glide = (el, rect, delay = 0) => {
    if (!el || !rect) return;
    const to = el.getBoundingClientRect();
    const dx = rect.left + rect.width / 2 - (to.left + to.width / 2), dy = rect.top + rect.height / 2 - (to.top + to.height / 2);
    if (Math.abs(dx) + Math.abs(dy) < 2) return;
    el.style.zIndex = "5";
    animate(el, [{ transform: `translate(${dx}px, ${dy}px) scale(1.12)` }, { transform: "translate(0, 0) scale(1)" }], { duration: 300 + Math.min(220, Math.hypot(dx, dy)), delay, easing: EASE.inOut })
      .then(() => { el.style.zIndex = ""; });
  };
  // A tap is a discrete event, so React commits it and runs this effect in
  // the same task, before the frame is painted: the checker is not seen on
  // its new point first.
  useEffect(() => {
    const last = steps.at(-1);
    if (!last || !from.current) return;
    if (last[1] !== OFF) glide(topOf(last[1]), from.current);
    from.current = null;
  }, [steps.length]);
  useChanged(log.length, (n, before) => {
    const turn_ = log.at(-1);
    if (n <= before || !turn_ || turn_.by === me || !Array.isArray(turn_.m)) return;
    // Each step from where its checker stood (the point as it was drawn a
    // moment ago is gone, so its spot is measured on the point itself).
    turn_.m.forEach(([f, t], k) => {
      if (t === OFF) return;
      const source = document.querySelector(`[data-sq="${f === BAR ? "bar" : f}"]`);
      const box = source?.getBoundingClientRect();
      if (!box) return;
      const up = source.classList.contains("bk-up");
      const spot = { left: box.left, width: box.width, top: up ? box.bottom - box.width : box.top, height: box.width };
      const same = turn_.m.slice(k + 1).filter(([, t2]) => t2 === t).length;
      const target = document.querySelector(`[data-sq="${t}"]`)?.querySelectorAll(".bk-ch");
      glide(target?.[Math.max(0, target.length - 1 - same)], spot, k * 260);
    });
  });
  // A THROW: the dice come off the felt from the far side of the board,
  // turning twice over, land, bounce once and settle side by side — the
  // faces flicker as they turn and the last one is the result. Seen the same
  // on every phone that has the post open when the dice change.
  const THROW = 1300;
  useChanged(roll ? `${turns}:${roll.d.join()}` : "", (now2) => {
    if (!now2) return;
    setThrowing(true);
    const board = document.querySelector(".bk-board")?.getBoundingClientRect();
    document.querySelectorAll(".bk-die").forEach((die, i) => {
      const at = die.getBoundingClientRect();
      const dx = board ? board.left + board.width * (0.66 + i * 0.08) - at.left : 160;
      const dy = board ? board.top + board.height * (0.22 + (i % 2) * 0.18) - at.top : -150;
      const turn_ = (i % 2 ? -1 : 1) * 720;
      animate(die, [
        { transform: `translate(${dx}px, ${dy}px) rotate(0deg) scale(1.35)`, easing: "cubic-bezier(0.3, 0.15, 0.6, 1)" },
        { transform: `translate(${dx * 0.4}px, ${dy * 0.45}px) rotate(${turn_ * 0.55}deg) scale(1.2)`, offset: 0.45, easing: "cubic-bezier(0.55, 0, 1, 0.45)" },
        { transform: `translate(0, 0) rotate(${turn_ * 0.96}deg) scale(1)`, offset: 0.72, easing: EASE.out },
        { transform: `translate(0, -45%) rotate(${turn_ * 0.99}deg) scale(1.04)`, offset: 0.86, easing: "cubic-bezier(0.55, 0, 1, 0.45)" },
        { transform: `translate(0, 0) rotate(${turn_}deg) scale(1)` },
      ], { duration: THROW + i * 70, easing: "linear", fill: "none" });
      // The faces turning: a few others, then the one it lands on.
      const face = die.dataset.face;
      [0, 160, 320, 480, 640, 800].forEach((t) => setTimeout(() => { die.dataset.face = String(1 + Math.floor(Math.random() * 6)); }, t));
      setTimeout(() => { die.dataset.face = face; }, 920);
    });
    setTimeout(() => setThrowing(false), THROW + 150);
    if (seats.who[turn] !== me) sound("tick", 0.6);
  });

  const throwDice = () => {
    if (!rolling) return;
    // Locked from the press, not from the dice arriving: the render in which
    // the roll arrives would otherwise offer the checkers for one frame
    // before the throw starts. A roll that never arrives unlocks by itself.
    setThrowing(true);
    setTimeout(() => setThrowing((now) => (now && !document.querySelector(".bk-die") ? false : now)), 2500);
    const ops = [stamp];
    if (isObject(state.roll)) ops.push({ del: { path: "roll" } });
    if (!mine) ops.push({ setIfAbsent: { path: ["seats", turn], value: me } });
    ops.push({ setIfAbsent: { path: "roll", value: { t: turns, d: roll2(turns === 0), by: me } } });
    apply({ batch: { ops } });
    sound("pop");
    haptic("medium");
  };

  const touch = (i) => {
    if (!myGo || !roll) return;
    if (held !== null && targets.has(i)) {
      from.current = topOf(held)?.getBoundingClientRect() ?? null;
      setSteps([...steps, [held, i]]);
      setHeld(null);
      sound("tick");
      haptic("light");
      return;
    }
    if (sources.has(i)) {
      setHeld(held === i ? null : i);
      sound("tap", 0.5);
    }
  };
  const undo = () => {
    setSteps(steps.slice(0, -1));
    setHeld(null);
    sound("tap", 0.5);
  };

  const said = (w2) => {
    const from = (i) => (i === BAR ? w2.bar : turn === "W" ? i + 1 : 24 - i);
    const to = (i) => (i === OFF ? w2.off : turn === "W" ? i + 1 : 24 - i);
    return steps.map(([f, t]) => `${from(f)}/${to(t)}`).join(" ") || w2.stuck;
  };
  const commit = () => {
    if (!finished || !roll) return;
    const won = now.off[turn] === 15;
    const nextSide = other(turn);
    const dd = `${roll.d[0]}·${roll.d[1]}`;
    const line = every((w) => (won ? w.won(w[turn]) : w.moved(w[turn], dd, said(w))));
    const told = won ? { result: seats.who[nextSide] !== me ? seats.who[nextSide] : undefined } : seats.ping(nextSide);
    apply({ batch: { ops: [stamp, { listAppend: { path: "log", item: { by: me, d: roll.d, m: steps } } }, { del: { path: "roll" } }] } }, summary({ line, ...told }));
    sound("pick");
    haptic("light");
  };
  const cleared = [{ set: { path: "log", value: [] } }, { del: { path: "roll" } }];
  const again = () => {
    const nextFirst = other(first);
    apply({ batch: { ops: [...cleared, { set: { path: "first", value: nextFirst } }, stamp] } }, summary({ line: every((w) => w.fresh), ...seats.ping(nextFirst) }));
    sound("pop");
  };
  const clear = () => apply({ batch: { ops: [...cleared, stamp] } });
  // The seat and the game in one action: moves are their players'.
  const freeSeat = (seat, said) => apply({ batch: { ops: [{ del: { path: ["seats", seat] } }, ...cleared, stamp] } }, said);

  // Your home at the bottom right — and, before you sit, the home of the
  // side still open to you, from the moment someone takes the other. A
  // watcher in a full room keeps Light's view.
  const flip = mine === "B" || (!mine && Boolean(me) && Boolean(seats.who.W) && !seats.who.B);
  // The board changes sides once with a short cross-fade: the tray stays on
  // the right, so it is not a half turn.
  useChanged(flip ? "dark" : "light", () => {
    animate(document.querySelector(".bk-board"), [{ opacity: 0.15, transform: "scale(0.97)" }, { opacity: 1, transform: "scale(1)" }], { duration: 380, easing: EASE.out, fill: "none" });
  });
  const place = (i) => (flip ? 23 - i : i);
  const label = (i) => (flip ? 24 - i : i + 1);
  const top = [12, 13, 14, 15, 16, 17], topRight = [18, 19, 20, 21, 22, 23], low = [11, 10, 9, 8, 7, 6], lowRight = [5, 4, 3, 2, 1, 0];

  // A function, not a component: a component declared here would be a new
  // type on every render and every point would be thrown away and rebuilt,
  // with whatever was sliding on it.
  const point = (at, up) => {
    const i = place(at);
    const n = now.p[i];
    const side = n > 0 ? "W" : "B";
    const count = Math.abs(n);
    const look = held === i ? " bk-sel" : targets.has(i) ? " bk-to" : held === null && sources.has(i) ? " bk-can" : "";
    return (
      <div key={at} role="gridcell" data-sq={i} data-can={held === null && sources.has(i) ? "" : undefined} data-to={targets.has(i) ? "" : undefined} aria-label={w.point(label(i), count, w[side])} onClick={() => touch(i)} className={`bk-pt ${up ? "bk-up" : "bk-down"}${look}`} style={at % 2 === 0 ? { "--tone": "#b91c1c", "--tone-2": "#7f1d1d" } : { "--tone": "#f5e6c8", "--tone-2": "#d9c49b" }}>
        {Array.from({ length: Math.min(count, 5) }, (_, k) => (
          <div key={k} className={`bk-ch bk-${side}`}>{k === 4 && count > 5 ? count : ""}</div>
        ))}
      </div>
    );
  };
  const barSide = flip ? ["W", "B"] : ["B", "W"];

  // The head: the game's name before anyone sits; «waiting» to the one who
  // sat (their own turn is still «your move»), who plays which side to the
  // rest; then whose move it is — a name.
  const firstOf = (side) => seats.name(side)?.split(" ")[0];
  const alone = Boolean(seats.who.W) !== Boolean(seats.who.B);
  const sat = seats.who.W ? "W" : "B";
  const title = over ? w.won(w[winner], seats.who[winner] === me ? w.you : seats.name(winner))
    : !seats.who.W && !seats.who.B ? w.title
    : seats.who[turn] === me ? w.yourMove
    : alone ? (mine ? w.waiting : w.plays(firstOf(sat), w.by[sat]))
    : mine ? w.movesN(firstOf(turn))
    : w.movesAs(firstOf(turn), w[turn]);
  // The line stays while the head says what it said when the write was
  // turned away: a move, a turn or a result coming in takes it off.
  const failedAt = useRef(null);
  const refused = failed && (failedAt.current === null || failedAt.current === title);
  useEffect(() => {
    if (!failed) failedAt.current = null;
    else if (failedAt.current === null) failedAt.current = title;
    else if (failedAt.current !== title) setFailed(false);
  }, [failed, title]);
  // An empty seat is an invitation: the side that does not move first is
  // taken with a button (the one to move is taken by rolling).
  const openSide = !over && !mine && me && !seats.full ? (["W", "B"].find((side) => !seats.who[side] && side !== turn) ?? (seats.who[turn] ? undefined : null)) : undefined;
  const sit = (side) => {
    const other = seats.who[other_(side)];
    wrote(seats.sit(side, summary({ line: every((w) => w.sat(w[side])), ...(other && other !== me ? { mention: [other] } : {}) })));
    sound("tap");
    haptic("light");
  };
  const hint = over ? (double ? w.gammon : w.mine(w.by[mine ?? winner])) : throwing ? w.rolling : finished ? (steps.length ? w.finished : w.noMove) : roll && myGo ? (held !== null ? w.to : w.pick) : mine ? w.mine(w.by[mine]) : openSide ? "" : !seats.full ? w.take(w.by[turn]) : w.watch;
  // The dice used, by value: a turn may play the second one first, and a
  // double spends from the left.
  const spent = dice.map((d, i) => dice.slice(i).filter((x) => x === d).length > left.filter((x) => x === d).length);

  // A travelling set (§ 5.76): sand and walnut, rust and teal points; yours
  // always run to the bottom right, whichever side you play.
  return (
    <Scene theme="board" bg="radial-gradient(120% 90% at 50% 0%, #4a2a17, #1c0f07 75%)">
      <style>{CSS}</style>
      <Stack>
        <Titled line={refused ? w.failed : null} style={{ paddingRight: 34 }}>{title.charAt(0).toUpperCase() + title.slice(1)}</Titled>
        <div className="bk-board">
          <div className="bk-half">
            {top.map((at) => point(at))}
            {low.map((at) => point(at, true))}
          </div>
          <div role="gridcell" data-sq="bar" data-can={held === null && sources.has(BAR) ? "" : undefined} aria-label={w.barLabel(now.bar.W, now.bar.B)} onClick={() => touch(BAR)} className={`bk-mid${held === BAR ? " bk-sel" : held === null && sources.has(BAR) ? " bk-can" : ""}`}>
            {barSide.map((s) => now.bar[s] > 0 && <div key={s} className={`bk-ch bk-${s}`}>{now.bar[s]}</div>)}
          </div>
          <div className="bk-half">
            {topRight.map((at) => point(at))}
            {lowRight.map((at) => point(at, true))}
          </div>
          <div role="gridcell" data-sq="off" data-to={targets.has(OFF) ? "" : undefined} aria-label={w.offLabel(now.off.W, now.off.B)} onClick={() => touch(OFF)} className={`bk-tray${targets.has(OFF) ? " bk-to" : ""}`}>
            <i className={`bk-${flip ? "W" : "B"}-off`} style={{ background: flip ? "#efe5cc" : "#1f2937", color: flip ? "#3b1f0f" : "#fde68a" }}>{now.off[flip ? "W" : "B"]}</i>
            <i className={`bk-${flip ? "B" : "W"}-off`} style={{ background: flip ? "#1f2937" : "#efe5cc", color: flip ? "#fde68a" : "#3b1f0f" }}>{now.off[flip ? "B" : "W"]}</i>
          </div>
        </div>
        <div className="bk-foot">
          {roll ? (
            <div className="bk-dice" role="img" aria-label={w.dice(roll.d[0], roll.d[1])}>
              {dice.map((d, i) => (
                <span key={i} className={`bk-die${spent[i] && !throwing ? " bk-spent" : ""}`} data-face={d}>
                  {Array.from({ length: 9 }, (_, k) => <b key={k} />)}
                </span>
              ))}
            </div>
          ) : null}
          <div style={{ flex: 1, minWidth: 0 }}>{hint && <Meta truncate>{hint}</Meta>}</div>
          {openSide && (
            <Button variant="secondary" onPress={() => sit(openSide)}>
              <span className="bk-btn" aria-hidden="true"><i style={{ background: openSide === "W" ? "radial-gradient(circle at 36% 30%, #fffdf6, #e7dcc2 72%)" : "radial-gradient(circle at 36% 30%, #4b5563, #111827 72%)" }} />{w.short[openSide]}</span>
              <span className="bk-sr">{w.playAs(w.by[openSide])}</span>
            </Button>
          )}
          {rolling && <Button onPress={throwDice}>{w.roll}</Button>}
          {myGo && steps.length > 0 && <Button variant="secondary" onPress={undo}>{w.undo}</Button>}
          {finished && <Button onPress={commit}>{w.done}</Button>}
          {over && <Button onPress={again}>{w.newGame}</Button>}
        </div>
        <Only in="expanded">
          <Meta>{w.W} · {seats.name("W") ?? "—"} &nbsp; {w.B} · {seats.name("B") ?? "—"}</Meta>
          <Meta>{w.rules}</Meta>
          <FreeSeat w={w} seats={seats} members={members} seat={over ? undefined : turn} now={clock} at={Number(state.at) || 0} onFree={freeSeat} />
          <SeatTools w={w} seats={seats} members={members} free={!seats.who.W ? "W" : !seats.who.B ? "B" : undefined} live={turns > 0 && !over} onLeave={clear} wrote={wrote} />
        </Only>
      </Stack>
    </Scene>
  );
}
