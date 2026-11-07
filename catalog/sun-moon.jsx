import { useMemo, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useSeats, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Row, Stack, Board, Meta, Only } from "@spiral/ui";

const N = 8;

const IDLE_MS = 24 * 60 * 60_000; // a day without a move: see FreeSeat

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    giveUp: "Звільнити місце", freeSeat: (n) => `Звільнити місце: ${n}`, freed: (a, b) => `${a} звільняє місце: ${b}`, sure: "Точно? Партія закінчиться", left: (n) => `${n} звільняє місце`, call: (n) => `Покликати: ${n}`, called: (a, b) => `${a} кличе до гри: ${b}`,
    S: "сонце", M: "місяць", by: { S: "сонцем", M: "місяцем" }, turn: (s) => `Хід: ${s}`, free: "місце вільне", you: "ви", won: (s, n, a, b) => `Перемагає ${s}${n ? " · " + n : ""} · ${a}:${b}`, draw: (a, b) => `Нічия · ${a}:${b}`,
    moved: (n, s, c) => `${n} (${s}): ${c}`, newGame: "Нова гра", fresh: "Нова гра · хід сонця", mine: (s) => `Ви граєте ${s}`, take: (s) => `Торкніться крапки — граєте ${s}`, watch: "Двоє грають, решта дивиться",
    passed: (s) => `Ходів нема: ${s} пропускає`, sq: (c, s) => `${c}: ${s}`, can: "можна ходити", empty: "порожньо", rules: "Поставте диск так, щоб затиснути чужі між своїми: вони перевернуться. Більше дисків — перемога",
  },
  ru: {
    giveUp: "Освободить место", freeSeat: (n) => `Освободить место: ${n}`, freed: (a, b) => `${a} освобождает место: ${b}`, sure: "Точно? Партия закончится", left: (n) => `${n} освобождает место`, call: (n) => `Позвать: ${n}`, called: (a, b) => `${a} зовёт в игру: ${b}`,
    S: "солнце", M: "луна", by: { S: "солнцем", M: "луной" }, turn: (s) => `Ход: ${s}`, free: "место свободно", you: "вы", won: (s, n, a, b) => `Побеждает ${s}${n ? " · " + n : ""} · ${a}:${b}`, draw: (a, b) => `Ничья · ${a}:${b}`,
    moved: (n, s, c) => `${n} (${s}): ${c}`, newGame: "Новая игра", fresh: "Новая игра · ход солнца", mine: (s) => `Вы играете ${s}`, take: (s) => `Коснитесь точки — играете ${s}`, watch: "Двое играют, остальные смотрят",
    passed: (s) => `Ходов нет: ${s} пропускает`, sq: (c, s) => `${c}: ${s}`, can: "можно ходить", empty: "пусто", rules: "Поставьте диск так, чтобы зажать чужие между своими: они перевернутся. Больше дисков — победа",
  },
  en: {
    giveUp: "Give up seat", freeSeat: (n) => `Free ${n}'s seat`, freed: (a, b) => `${a} freed ${b}'s seat`, sure: "Sure? This ends the game", left: (n) => `${n} gave up the seat`, call: (n) => `Invite ${n}`, called: (a, b) => `${a} invites ${b} to play`,
    S: "Sun", M: "Moon", by: { S: "Sun", M: "Moon" }, turn: (s) => `${s} to move`, free: "seat open", you: "you", won: (s, n, a, b) => `${s} wins${n ? " · " + n : ""} · ${a}:${b}`, draw: (a, b) => `Draw · ${a}:${b}`,
    moved: (n, s, c) => `${n} (${s}): ${c}`, newGame: "New game", fresh: "New game · Sun to move", mine: (s) => `You play ${s}`, take: (s) => `Tap a dot to play ${s}`, watch: "Two play, the rest watch",
    passed: (s) => `No move: ${s} passes`, sq: (c, s) => `${c}: ${s}`, can: "can play here", empty: "empty", rules: "Place a disc so the other side is trapped between yours, and those turn over. Most discs wins",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));

const other = (s) => (s === "S" ? "M" : "S");
const square = (i) => `${"abcdefgh"[i % N]}${N - Math.floor(i / N)}`;
const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

const opening = () => {
  const cells = Array(N * N).fill("");
  cells[27] = "M"; cells[28] = "S"; cells[35] = "S"; cells[36] = "M";
  return cells;
};

// What a disc at `i` would turn over.
const turned = (cells, side, i) => {
  if (cells[i]) return [];
  const all = [];
  for (const [dr, dc] of DIRS) {
    const line = [];
    let r = Math.floor(i / N) + dr, c = (i % N) + dc;
    while (r >= 0 && r < N && c >= 0 && c < N && cells[r * N + c] === other(side)) {
      line.push(r * N + c);
      r += dr;
      c += dc;
    }
    if (line.length && r >= 0 && r < N && c >= 0 && c < N && cells[r * N + c] === side) all.push(...line);
  }
  return all;
};
const movesOf = (cells, side) => cells.map((_, i) => i).filter((i) => turned(cells, side, i).length > 0);

// A side with no move passes by itself; both with none, the game is over. A
// move stands only if its player made it where it turns something over.
const settle = (cells, turn) => {
  if (movesOf(cells, turn).length) return { turn, passed: null, over: false };
  if (movesOf(cells, other(turn)).length) return { turn: other(turn), passed: turn, over: false };
  return { turn, passed: null, over: true };
};
const replay = (moves, who) => {
  let cells = opening(), now = { turn: "S", passed: null, over: false }, last = -1, flipped = [];
  for (const m of moves) {
    if (now.over || m?.by !== who[now.turn]) continue;
    const flips = Number.isInteger(m.c) ? turned(cells, now.turn, m.c) : [];
    if (!flips.length) continue;
    cells = cells.slice();
    cells[m.c] = now.turn;
    for (const f of flips) cells[f] = now.turn;
    last = m.c;
    flipped = flips;
    now = settle(cells, other(now.turn));
  }
  return { cells, ...now, last, flipped };
};
const tally = (cells) => ({ S: cells.filter((c) => c === "S").length, M: cells.filter((c) => c === "M").length });
const winnerOf = ({ S, M }) => (S === M ? "" : S > M ? "S" : "M");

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

const CSS = `
.sm2-disc { width: 82%; height: 82%; border-radius: 50%; }
.sm2-S { background: radial-gradient(circle at 40% 35%, #fff7c2, #fbbf24 55%, #d97706); box-shadow: 0 0 6px 1px rgb(251 191 36 / 0.7); }
.sm2-M { background: radial-gradient(circle at 68% 34%, #1e1b4b 0 40%, transparent 41%), radial-gradient(circle at 40% 40%, #e0e7ff, #a5b4fc 70%); box-shadow: 0 0 5px rgb(165 180 252 / 0.5); }
.sm2-dot { width: 26%; height: 26%; border-radius: 50%; background: rgb(255 255 255 / 0.55); }
@keyframes sm2-turn { from { transform: rotateY(90deg); } to { transform: none; } }
.sm2-turn { animation: sm2-turn 260ms ease-out both; }
@media (prefers-reduced-motion: reduce) { .sm2-turn { animation: none; } }
`;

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
  const now = useNow(60_000);
  // When the game last moved: what `FreeSeat` counts from.
  const stamp = { set: { path: "at", value: now ?? 0 } };
  const seats = useSeats(["S", "M"]);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const moves = Array.isArray(state.moves) ? state.moves : [];
  const key = JSON.stringify([moves, seats.who]);
  const game = useMemo(() => replay(moves, seats.who), [key]);
  const { cells, turn, passed, over, last, flipped } = game;
  const legal = useMemo(() => new Set(over ? [] : movesOf(cells, turn)), [key]);
  const score = tally(cells);
  const winner = over ? winnerOf(score) : "";
  const mine = seats.mine;
  const canPlay = !over && Boolean(members) && (seats.who[turn] === me || (!mine && !seats.who[turn]));

  // Discs turn only when a move lands with the post on screen, never on opening.
  const [turning, setTurning] = useState(0);
  useChanged(moves.length, (n, before) => {
    if (n <= before) return;
    setTurning(n);
    if (mine && seats.who[turn] === me) { sound("pop"); haptic("light"); }
  });
  useChanged(over ? winner || "draw" : "", (now) => {
    if (!now || !mine) return;
    sound(now === mine ? "win" : now === "draw" ? "pop" : "lose");
    haptic(now === mine ? "success" : "light");
  });

  const place = (i) => {
    if (!canPlay || !legal.has(i)) return;
    const next = cells.slice();
    next[i] = turn;
    for (const f of turned(cells, turn, i)) next[f] = turn;
    const after = settle(next, other(turn));
    const myName = (members?.find((m) => m.userId === me)?.displayName ?? "").split(" ")[0];
    const count = tally(next);
    const win = after.over ? winnerOf(count) : "";
    const line = every((w) => (after.over ? (win ? w.won(w[win], win === turn ? myName : seats.who[win] ? (seats.name(win) ?? "").split(" ")[0] : "", Math.max(count.S, count.M), Math.min(count.S, count.M)) : w.draw(count.S, count.M)) : after.passed ? w.passed(w[after.passed]) : w.moved(myName, w[turn], square(i))));
    const next2 = other(turn);
    const told = after.over ? { result: seats.who[next2] !== me ? seats.who[next2] : undefined } : seats.ping(after.turn);
    const ops = [];
    if (!mine) ops.push({ setIfAbsent: { path: ["seats", turn], value: me } });
    ops.push({ listAppend: { path: "moves", item: { c: i, by: me } } });
    apply({ batch: { ops: [stamp, ...ops] } }, summary({ line, ...told }));
    sound("pick");
    haptic("light");
  };

  const cleared = [{ set: { path: "moves", value: [] } }];
  const again = () => {
    apply({ batch: { ops: [...cleared, stamp] } }, summary({ line: every((w) => w.fresh), ...seats.ping("S") }));
    sound("pop");
  };
  const clear = () => apply({ batch: { ops: [...cleared, stamp] } });
  // The seat and the game in one action: moves are their players'.
  const freeSeat = (seat, said) => apply({ batch: { ops: [{ del: { path: ["seats", seat] } }, ...cleared, stamp] } }, said);

  const title = over
    ? (winner ? w.won(w[winner], seats.who[winner] === me ? w.you : seats.name(winner), Math.max(score.S, score.M), Math.min(score.S, score.M)) : w.draw(score.S, score.M))
    : `${w.turn(w[turn])} · ${seats.who[turn] === me ? w.you : seats.name(turn) ?? w.free}`;

  // The sky from dusk to dawn (§ 5.76): suns and moons on a dark field, and a
  // disc that turns over turns from one to the other.
  return (
    <Scene theme="night">
      <style>{CSS}</style>
      <Stack>
        <Text variant="title" truncate style={{ paddingRight: 34 }}>{title}</Text>
        <Board cols={N} style={{ gap: 2, padding: 3, borderRadius: 10, background: "linear-gradient(135deg, #312e81, #0f172a 60%, #7c2d12)" }}>
          {cells.map((s, i) => {
            const fresh = turning === moves.length && (i === last || flipped.includes(i));
            return (
              <div key={i} role="gridcell" data-sq={square(i)} aria-label={w.sq(square(i), s ? w[s] : legal.has(i) ? w.can : w.empty)} onClick={() => place(i)} style={{ borderRadius: 4, background: i === last ? "rgb(255 255 255 / 0.2)" : "rgb(255 255 255 / 0.07)" }}>
                {s ? <div key={fresh ? `t${moves.length}` : "still"} className={`sm2-disc sm2-${s}${fresh ? " sm2-turn" : ""}`} /> : canPlay && legal.has(i) ? <div className="sm2-dot" /> : null}
              </div>
            );
          })}
        </Board>
        <Row between>
          <Meta truncate>{`☀ ${score.S} · 🌙 ${score.M}`} · {passed ? w.passed(w[passed]) : mine ? w.mine(w.by[mine]) : !seats.full ? w.take(w.by[turn]) : w.watch}</Meta>
          {over && <Button onPress={again}>{w.newGame}</Button>}
        </Row>
        <Only in="expanded">
          <Meta>{w.S} · {seats.name("S") ?? "—"} &nbsp; {w.M} · {seats.name("M") ?? "—"}</Meta>
          <Meta>{w.rules}</Meta>
          <FreeSeat w={w} seats={seats} members={members} seat={over ? undefined : turn} now={now} at={Number(state.at) || 0} onFree={freeSeat} />
          <SeatTools w={w} seats={seats} members={members} free={!seats.who.S ? "S" : !seats.who.M ? "M" : undefined} live={moves.length > 0 && !over} onLeave={clear} />
        </Only>
      </Stack>
    </Scene>
  );
}
