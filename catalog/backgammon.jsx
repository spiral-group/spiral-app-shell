import { useMemo, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useSeats, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Row, Stack, Meta, Only } from "@spiral/ui";

const BAR = 24;
const OFF = 25;

const IDLE_MS = 24 * 60 * 60_000; // a day without a move: see FreeSeat

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    giveUp: "Звільнити місце", freeSeat: (n) => `Звільнити місце: ${n}`, freed: (a, b) => `${a} звільняє місце: ${b}`, sure: "Точно? Партія закінчиться", left: (n) => `${n} звільняє місце`, call: (n) => `Покликати: ${n}`, called: (a, b) => `${a} кличе до гри: ${b}`,
    W: "світлі", B: "темні", by: { W: "світлими", B: "темними" }, turn: (s) => `Хід: ${s}`, free: "місце вільне", you: "ви", won: (s, n) => `${s} перемагають${n ? " · " + n : ""}`, gammon: "подвійна перемога",
    roll: "Кинути кубики", done: "Готово", undo: "Назад", noMove: "Ходу немає", pick: "Оберіть шашку", to: "Куди ставимо?", finished: "Хід зроблено", newGame: "Нова гра", fresh: "Нова гра",
    mine: (s) => `Ви граєте ${s}`, take: (s) => `Киньте кубики — граєте ${s}`, watch: "Двоє грають, решта дивиться", moved: (n, s, d, m) => `${n} (${s}) ${d}: ${m}`, stuck: "ходу немає", bar: "бар", off: "зняти",
    point: (n, c, s) => `Пункт ${n}: ${c ? `${c} ${s}` : "порожньо"}`, barLabel: (a, b) => `Бар: світлих ${a}, темних ${b}`, offLabel: (a, b) => `Знято: світлих ${a}, темних ${b}`, dice: (a, b) => `Кубики: ${a} і ${b}`, home: (a, b) => `Удома вже: світлі ${a}, темні ${b}`, rules: "Шашка на барі заходить першою. Удома всі — можна знімати",
  },
  ru: {
    giveUp: "Освободить место", freeSeat: (n) => `Освободить место: ${n}`, freed: (a, b) => `${a} освобождает место: ${b}`, sure: "Точно? Партия закончится", left: (n) => `${n} освобождает место`, call: (n) => `Позвать: ${n}`, called: (a, b) => `${a} зовёт в игру: ${b}`,
    W: "белые", B: "чёрные", by: { W: "белыми", B: "чёрными" }, turn: (s) => `Ход: ${s}`, free: "место свободно", you: "вы", won: (s, n) => `${s} побеждают${n ? " · " + n : ""}`, gammon: "двойная победа",
    roll: "Бросить кубики", done: "Готово", undo: "Назад", noMove: "Хода нет", pick: "Выберите шашку", to: "Куда ставим?", finished: "Ход сделан", newGame: "Новая игра", fresh: "Новая игра",
    mine: (s) => `Вы играете ${s}`, take: (s) => `Бросьте кубики — играете ${s}`, watch: "Двое играют, остальные смотрят", moved: (n, s, d, m) => `${n} (${s}) ${d}: ${m}`, stuck: "хода нет", bar: "бар", off: "снять",
    point: (n, c, s) => `Пункт ${n}: ${c ? `${c} ${s}` : "пусто"}`, barLabel: (a, b) => `Бар: белых ${a}, чёрных ${b}`, offLabel: (a, b) => `Снято: белых ${a}, чёрных ${b}`, dice: (a, b) => `Кубики: ${a} и ${b}`, home: (a, b) => `Дома уже: белые ${a}, чёрные ${b}`, rules: "Шашка на баре заходит первой. Все дома — можно снимать",
  },
  en: {
    giveUp: "Give up seat", freeSeat: (n) => `Free ${n}'s seat`, freed: (a, b) => `${a} freed ${b}'s seat`, sure: "Sure? This ends the game", left: (n) => `${n} gave up the seat`, call: (n) => `Invite ${n}`, called: (a, b) => `${a} invites ${b} to play`,
    W: "Light", B: "Dark", by: { W: "Light", B: "Dark" }, turn: (s) => `${s} to move`, free: "seat open", you: "you", won: (s, n) => `${s} wins${n ? " · " + n : ""}`, gammon: "a double win",
    roll: "Roll the dice", done: "Done", undo: "Undo", noMove: "No move", pick: "Pick a checker", to: "Where to?", finished: "Move made", newGame: "New game", fresh: "New game",
    mine: (s) => `You play ${s}`, take: (s) => `Roll to play ${s}`, watch: "Two play, the rest watch", moved: (n, s, d, m) => `${n} (${s}) ${d}: ${m}`, stuck: "no move", bar: "bar", off: "off",
    point: (n, c, s) => `Point ${n}: ${c ? `${c} ${s}` : "empty"}`, barLabel: (a, b) => `Bar: Light ${a}, Dark ${b}`, offLabel: (a, b) => `Off: Light ${a}, Dark ${b}`, dice: (a, b) => `Dice: ${a} and ${b}`, home: (a, b) => `Home already: Light ${a}, Dark ${b}`, rules: "A checker on the bar comes in first. All home, you may bear off",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

const other = (s) => (s === "W" ? "B" : "W");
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

const CSS = `
.bk-board { flex: 1; min-height: 0; display: flex; gap: 1px; padding: 4px; border-radius: 10px; background: #e8d5ae; box-shadow: inset 0 0 0 3px #7a4a24; }
.bk-half { flex: 1; min-width: 0; display: grid; grid-template-columns: repeat(6, 1fr); grid-template-rows: repeat(2, 1fr); gap: 0 1px; }
.bk-pt { position: relative; min-width: 0; min-height: 0; display: flex; align-items: center; overflow: hidden; }
.bk-pt::before { content: ""; position: absolute; inset: 0; background: var(--tone); clip-path: polygon(50% 92%, 0 0, 100% 0); }
.bk-up { flex-direction: column-reverse; justify-content: flex-start; }
.bk-up::before { clip-path: polygon(50% 8%, 0 100%, 100% 100%); }
.bk-down { flex-direction: column; justify-content: flex-start; }
.bk-ch { position: relative; flex: none; width: 92%; aspect-ratio: 1; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 800; line-height: 1; margin-bottom: -2px; }
.bk-W { background: radial-gradient(circle at 35% 30%, #ffffff, #e7e5e4 70%); box-shadow: inset 0 0 0 1px #a8a29e; color: #1c1917; }
.bk-B { background: radial-gradient(circle at 35% 30%, #4b7f88, #134e4a 70%); box-shadow: inset 0 0 0 1px #042f2e; color: #f0fdfa; }
.bk-mid { flex: none; width: 16px; background: #7a4a24; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; }
.bk-tray { flex: none; width: 20px; margin-left: 2px; background: #5b3417; border-radius: 3px; display: flex; flex-direction: column; align-items: center; justify-content: center; color: #fef3c7; font-size: 11px; font-weight: 800; }
.bk-can { box-shadow: inset 0 0 0 2px #2563eb; border-radius: 3px; }
.bk-sel { box-shadow: inset 0 0 0 2px #dc2626; border-radius: 3px; }
.bk-to { box-shadow: inset 0 0 0 2px #16a34a; background: rgb(22 163 74 / 0.22); border-radius: 3px; }
.bk-dice { display: flex; gap: 3px; flex: none; }
.bk-die { width: 26px; height: 26px; border-radius: 6px; display: flex; align-items: center; justify-content: center; background: #fffdf5; color: #7f1d1d; font-size: 15px; font-weight: 800; box-shadow: 0 2px 0 #a8a29e; }
.bk-spent { opacity: 0.35; }
`;

// Getting up, and calling someone to the free seat, so a game never stays with
// its first two for ever. In the full view; the row is the game. A game under
// way ends with the seat, so the first tap only asks.
function SeatTools({ w, seats, members, free, live, onLeave }) {
  const [sure, setSure] = useState(false);
  const [called, setCalled] = useState([]);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;
  if (!seats.mine) return null;
  const shortName = (m) => (m?.displayName ?? "").split(" ")[0];
  const myName = shortName(members?.find((m) => m.userId === me));
  const others = (members ?? []).filter((m) => m.userId !== me && !Object.values(seats.who).includes(m.userId));
  const call = (m) => {
    seats.invite(free, m.userId, every((w) => w.called(myName, shortName(m))));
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
    seats.leave(summary({ line: every((w) => w.left(myName)), mention: Object.values(seats.who).filter((id) => id !== me) }));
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
    onFree(seat, summary({ line: every((w) => w.freed(shortName(me), shortName(who))), mention: Object.values(seats.who).filter((id) => id !== me) }));
    setSure(false);
    sound("tap");
    haptic("medium");
  };
  return <Button variant="secondary" onPress={free}>{sure ? w.sure : w.freeSeat(shortName(who))}</Button>;
}

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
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
  const options = useMemo(() => (roll && myGo && playing ? allowed(now, turn, left) : []), [key, JSON.stringify(roll), JSON.stringify(steps), myGo]);
  const sources = new Set(options.map((m) => m.step[0]));
  const targets = new Set(options.filter((m) => m.step[0] === held).map((m) => m.step[1]));
  const finished = Boolean(roll) && myGo && options.length === 0;

  useChanged(turns, (n, before) => {
    setSteps([]);
    setHeld(null);
    if (n > before && mine && seats.who[turn] === me) { sound("pop"); haptic("light"); }
  });
  useChanged(log.length === 0 ? "fresh" : "game", () => { setSteps([]); setHeld(null); });
  useChanged(roll ? `${turns}` : "", (now2) => { if (now2 && seats.who[turn] !== me) sound("tick", 0.6); });
  useChanged(winner, (now2) => {
    if (!now2 || !mine) return;
    sound(now2 === mine ? "win" : "lose");
    haptic(now2 === mine ? "success" : "light");
  });

  const throwDice = () => {
    if (!rolling) return;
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
    const myName = shortName(me);
    const dd = `${roll.d[0]}·${roll.d[1]}`;
    const line = every((w) => (won ? w.won(w[turn], myName) : w.moved(myName, w[turn], dd, said(w))));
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

  const flip = mine === "B";
  const place = (i) => (flip ? 23 - i : i);
  const label = (i) => (mine === "B" ? 24 - i : i + 1);
  const top = [12, 13, 14, 15, 16, 17], topRight = [18, 19, 20, 21, 22, 23], low = [11, 10, 9, 8, 7, 6], lowRight = [5, 4, 3, 2, 1, 0];

  const Point = ({ at, up }) => {
    const i = place(at);
    const n = now.p[i];
    const side = n > 0 ? "W" : "B";
    const count = Math.abs(n);
    const look = held === i ? " bk-sel" : targets.has(i) ? " bk-to" : held === null && sources.has(i) ? " bk-can" : "";
    return (
      <div role="gridcell" data-sq={i} data-can={held === null && sources.has(i) ? "" : undefined} data-to={targets.has(i) ? "" : undefined} aria-label={w.point(label(i), count, w[side])} onClick={() => touch(i)} className={`bk-pt ${up ? "bk-up" : "bk-down"}${look}`} style={{ "--tone": at % 2 === 0 ? "#9a3412" : "#115e59" }}>
        {Array.from({ length: Math.min(count, 5) }, (_, k) => (
          <div key={k} className={`bk-ch bk-${side}`}>{k === 4 && count > 5 ? count : ""}</div>
        ))}
      </div>
    );
  };
  const barSide = flip ? ["W", "B"] : ["B", "W"];

  const title = over ? w.won(w[winner], seats.who[winner] === me ? w.you : seats.name(winner)) : `${w.turn(w[turn])} · ${seats.who[turn] === me ? w.you : seats.name(turn) ?? w.free}`;
  const hint = over ? (double ? w.gammon : w.mine(w.by[mine ?? winner])) : finished ? (steps.length ? w.finished : w.noMove) : roll && myGo ? (held !== null ? w.to : w.pick) : mine ? w.mine(w.by[mine]) : !seats.full ? w.take(w.by[turn]) : w.watch;
  // The dice used, by value: a turn may play the second one first, and a
  // double spends from the left.
  const spent = dice.map((d, i) => dice.slice(i).filter((x) => x === d).length > left.filter((x) => x === d).length);

  // A travelling set (§ 5.76): sand and walnut, rust and teal points; yours
  // always run to the bottom right, whichever side you play.
  return (
    <Scene theme="board">
      <style>{CSS}</style>
      <Stack>
        <Text variant="title" truncate style={{ paddingRight: 34 }}>{title}</Text>
        <div className="bk-board">
          <div className="bk-half">
            {top.map((at) => <Point key={at} at={at} />)}
            {low.map((at) => <Point key={at} at={at} up />)}
          </div>
          <div role="gridcell" data-sq="bar" data-can={held === null && sources.has(BAR) ? "" : undefined} aria-label={w.barLabel(now.bar.W, now.bar.B)} onClick={() => touch(BAR)} className={`bk-mid${held === BAR ? " bk-sel" : held === null && sources.has(BAR) ? " bk-can" : ""}`}>
            {barSide.map((s) => now.bar[s] > 0 && <div key={s} className={`bk-ch bk-${s}`}>{now.bar[s]}</div>)}
          </div>
          <div className="bk-half">
            {topRight.map((at) => <Point key={at} at={at} />)}
            {lowRight.map((at) => <Point key={at} at={at} up />)}
          </div>
          <div role="gridcell" data-sq="off" data-to={targets.has(OFF) ? "" : undefined} aria-label={w.offLabel(now.off.W, now.off.B)} onClick={() => touch(OFF)} className={`bk-tray${targets.has(OFF) ? " bk-to" : ""}`}>
            <span>{now.off[flip ? "W" : "B"]}</span>
            <span aria-hidden="true">⇅</span>
            <span>{now.off[flip ? "B" : "W"]}</span>
          </div>
        </div>
        <Row between gap={6}>
          {roll ? (
            <div className="bk-dice" role="img" aria-label={w.dice(roll.d[0], roll.d[1])}>
              {dice.map((d, i) => <span key={i} className={`bk-die${spent[i] ? " bk-spent" : ""}`}>{d}</span>)}
            </div>
          ) : null}
          <div style={{ flex: 1, minWidth: 0 }}><Meta truncate>{hint}</Meta></div>
          {rolling && <Button onPress={throwDice}>{w.roll}</Button>}
          {myGo && steps.length > 0 && <Button variant="secondary" onPress={undo}>{w.undo}</Button>}
          {finished && <Button onPress={commit}>{w.done}</Button>}
          {over && <Button onPress={again}>{w.newGame}</Button>}
        </Row>
        <Only in="expanded">
          <Meta>{w.W} · {seats.name("W") ?? "—"} &nbsp; {w.B} · {seats.name("B") ?? "—"}</Meta>
          <Meta>{w.rules}</Meta>
          <FreeSeat w={w} seats={seats} members={members} seat={over ? undefined : turn} now={clock} at={Number(state.at) || 0} onFree={freeSeat} />
          <SeatTools w={w} seats={seats} members={members} free={!seats.who.W ? "W" : !seats.who.B ? "B" : undefined} live={turns > 0 && !over} onLeave={clear} />
        </Only>
      </Stack>
    </Scene>
  );
}
