import { useMemo, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useSeats, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Row, Stack, Board, Meta, Only } from "@spiral/ui";

const N = 8;
const DRAW_AFTER = 30; // moves in a row by kings alone, with nothing taken

const IDLE_MS = 24 * 60 * 60_000; // a day without a move: see FreeSeat

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    giveUp: "Звільнити місце", freeSeat: (n) => `Звільнити місце: ${n}`, freed: (a, b) => `${a} звільняє місце: ${b}`, sure: "Точно? Партія закінчиться", left: (n) => `${n} звільняє місце`, call: (n) => `Покликати: ${n}`, called: (a, b) => `${a} кличе до гри: ${b}`,
    w: "світлі", b: "темні", by: { w: "світлими", b: "темними" }, turn: (s) => `Хід: ${s}`, free: "місце вільне", you: "ви", won: (s, n) => `${s} перемагають${n ? " · " + n : ""}`, draw: "Нічия",
    moved: (n, s, m) => `${n} (${s}): ${m}`, newGame: "Нова гра", fresh: "Нова гра · хід світлих", mine: (s) => `Ви граєте ${s}`, take: (s) => `Торкніться шашки — граєте ${s}`, watch: "Двоє грають, решта дивиться",
    must: "Бити обов'язково", more: "Бийте далі", man: "шашка", king: "дамка", empty: "порожньо", rules: "Удари обов'язкові, дамки літають. 30 ходів дамками без удару — нічия", taken: (w, b) => `Побито: світлі ${w}, темні ${b}`,
  },
  ru: {
    giveUp: "Освободить место", freeSeat: (n) => `Освободить место: ${n}`, freed: (a, b) => `${a} освобождает место: ${b}`, sure: "Точно? Партия закончится", left: (n) => `${n} освобождает место`, call: (n) => `Позвать: ${n}`, called: (a, b) => `${a} зовёт в игру: ${b}`,
    w: "белые", b: "чёрные", by: { w: "белыми", b: "чёрными" }, turn: (s) => `Ход: ${s}`, free: "место свободно", you: "вы", won: (s, n) => `${s} побеждают${n ? " · " + n : ""}`, draw: "Ничья",
    moved: (n, s, m) => `${n} (${s}): ${m}`, newGame: "Новая игра", fresh: "Новая игра · ход белых", mine: (s) => `Вы играете ${s}`, take: (s) => `Коснитесь шашки — играете ${s}`, watch: "Двое играют, остальные смотрят",
    must: "Бить обязательно", more: "Бейте дальше", man: "шашка", king: "дамка", empty: "пусто", rules: "Бить обязательно, дамки летают. 30 ходов дамками без боя — ничья", taken: (w, b) => `Побито: белые ${w}, чёрные ${b}`,
  },
  en: {
    giveUp: "Give up seat", freeSeat: (n) => `Free ${n}'s seat`, freed: (a, b) => `${a} freed ${b}'s seat`, sure: "Sure? This ends the game", left: (n) => `${n} gave up the seat`, call: (n) => `Invite ${n}`, called: (a, b) => `${a} invites ${b} to play`,
    w: "Light", b: "Dark", by: { w: "Light", b: "Dark" }, turn: (s) => `${s} to move`, free: "seat open", you: "you", won: (s, n) => `${s} wins${n ? " · " + n : ""}`, draw: "Draw",
    moved: (n, s, m) => `${n} (${s}): ${m}`, newGame: "New game", fresh: "New game · Light to move", mine: (s) => `You play ${s}`, take: (s) => `Tap a piece to play ${s}`, watch: "Two play, the rest watch",
    must: "You must capture", more: "Keep capturing", man: "man", king: "king", empty: "empty", rules: "Captures are a must, kings fly. 30 king moves with nothing taken is a draw", taken: (w, b) => `Taken: Light ${w}, Dark ${b}`,
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));

const r_ = (i) => Math.floor(i / N), c_ = (i) => i % N;
const at = (r, c) => (r >= 0 && r < N && c >= 0 && c < N ? r * N + c : -1);
const square = (i) => `${"abcdefgh"[c_(i)]}${N - r_(i)}`;
const sideOf = (p) => (p ? p.toLowerCase() : "");
const isKing = (p) => p === "W" || p === "B";
const other = (s) => (s === "w" ? "b" : "w");
const crowned = (s, i) => (s === "w" ? r_(i) === 0 : r_(i) === N - 1);
const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

const opening = () => {
  const cells = Array(N * N).fill("");
  for (let i = 0; i < N * N; i += 1) {
    if ((r_(i) + c_(i)) % 2 === 0) continue;
    if (r_(i) < 3) cells[i] = "b";
    else if (r_(i) > 4) cells[i] = "w";
  }
  return cells;
};

// Every jump on from `pos`, with what it would take. Taken pieces stay on the
// board until the move ends: they block, and cannot be jumped twice.
const jumpsFrom = (cells, side, pos, king, taken) => {
  const out = [];
  for (const [dr, dc] of DIRS) {
    let r = r_(pos) + dr, c = c_(pos) + dc;
    if (king) while (at(r, c) >= 0 && !cells[at(r, c)]) { r += dr; c += dc; }
    const enemy = at(r, c);
    if (enemy < 0 || !cells[enemy] || sideOf(cells[enemy]) === side || taken.includes(enemy)) continue;
    r += dr;
    c += dc;
    while (at(r, c) >= 0 && !cells[at(r, c)]) {
      out.push({ to: at(r, c), enemy });
      if (!king) break;
      r += dr;
      c += dc;
    }
  }
  return out;
};

// The whole of a capture: on until nothing more can be taken. A man that
// reaches the far row goes on as a king; a king lands where it can go on,
// when there is such a square.
const captures = (cells, side, pos, king, taken, path, out) => {
  const jumps = jumpsFrom(cells, side, pos, king, taken);
  const further = jumps.filter((j) => jumpsFrom(cells, side, j.to, king || crowned(side, j.to), [...taken, j.enemy]).length > 0);
  const byEnemy = new Set(further.map((j) => j.enemy));
  const usable = jumps.filter((j) => !byEnemy.has(j.enemy) || further.includes(j));
  if (usable.length === 0) {
    if (path.length > 1) out.push(path);
    return;
  }
  for (const j of usable) captures(cells, side, j.to, king || crowned(side, j.to), [...taken, j.enemy], [...path, j.to], out);
};

const movesOf = (cells, side) => {
  const taking = [];
  const quiet = [];
  for (let i = 0; i < N * N; i += 1) {
    if (sideOf(cells[i]) !== side) continue;
    const king = isKing(cells[i]);
    const without = cells.slice();
    without[i] = "";
    captures(without, side, i, king, [], [i], taking);
    for (const [dr, dc] of DIRS) {
      if (!king && dr !== (side === "w" ? -1 : 1)) continue;
      let r = r_(i) + dr, c = c_(i) + dc;
      while (at(r, c) >= 0 && !cells[at(r, c)]) {
        quiet.push([i, at(r, c)]);
        if (!king) break;
        r += dr;
        c += dc;
      }
    }
  }
  return taking.length ? { moves: taking, must: true } : { moves: quiet, must: false };
};

const walk = (cells, path) => {
  const next = cells.slice();
  let piece = next[path[0]];
  const side = sideOf(piece);
  next[path[0]] = "";
  let took = 0;
  for (let k = 1; k < path.length; k += 1) {
    const from = path[k - 1], to = path[k];
    const dr = Math.sign(r_(to) - r_(from)), dc = Math.sign(c_(to) - c_(from));
    for (let r = r_(from) + dr, c = c_(from) + dc; at(r, c) !== to; r += dr, c += dc) {
      if (next[at(r, c)]) { next[at(r, c)] = ""; took += 1; }
    }
    if (crowned(side, to)) piece = side.toUpperCase();
  }
  next[path[path.length - 1]] = piece;
  return { cells: next, took };
};

// The game from the moves. A move stands only if the side to move could make
// it and its player made it: two taps at once, or a watcher's in the moment
// before the state arrived, change nothing.
const replay = (moves, who) => {
  let cells = opening(), turn = "w", quiet = 0, last = null;
  for (const m of moves) {
    if (!Array.isArray(m?.p) || m.by !== who[turn]) continue;
    const key = m.p.join();
    if (!movesOf(cells, turn).moves.some((p) => p.join() === key)) continue;
    const king = isKing(cells[m.p[0]]);
    const result = walk(cells, m.p);
    cells = result.cells;
    quiet = result.took === 0 && king ? quiet + 1 : 0;
    last = m.p;
    turn = other(turn);
  }
  return { cells, turn, quiet, last };
};
const judge = (cells, turn, quiet) => {
  if (movesOf(cells, turn).moves.length === 0) return { winner: other(turn) };
  return quiet >= DRAW_AFTER ? { draw: true } : null;
};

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
  const now = useNow(60_000);
  // When the game last moved: what `FreeSeat` counts from.
  const stamp = { set: { path: "at", value: now ?? 0 } };
  const seats = useSeats(["w", "b"]);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const moves = Array.isArray(state.moves) ? state.moves : [];
  const key = JSON.stringify([moves, seats.who]);
  const { cells, turn, quiet, last } = useMemo(() => replay(moves, seats.who), [key]);
  const legal = useMemo(() => movesOf(cells, turn), [key]);
  const end = judge(cells, turn, quiet);
  const mine = seats.mine;
  const canPlay = !end && Boolean(members) && (seats.who[turn] === me || (!mine && !seats.who[turn]));

  // The squares of the move being made: a capture of several jumps is tapped
  // jump by jump and goes to the room whole.
  const [path, setPath] = useState([]);
  useChanged(moves.length, (n, before) => {
    setPath([]);
    if (n > before && mine && seats.who[turn] === me) { sound("pop"); haptic("light"); }
  });
  useChanged(end ? end.winner ?? "draw" : "", (now) => {
    if (!now || !mine) return;
    sound(now === mine ? "win" : now === "draw" ? "pop" : "lose");
    haptic(now === mine ? "success" : "light");
  });

  const open = legal.moves.filter((m) => path.every((sq, i) => m[i] === sq));
  const nextSquares = new Set(path.length ? open.map((m) => m[path.length]) : []);
  const starts = new Set(canPlay ? legal.moves.map((m) => m[0]) : []);
  const shown = path.length > 1 ? walk(cells, path).cells : cells;

  const send = (full) => {
    const after = walk(cells, full);
    const king = isKing(cells[full[0]]);
    const nextTurn = other(turn);
    const result = judge(after.cells, nextTurn, after.took === 0 && king ? quiet + 1 : 0);
    const myName = (members?.find((m) => m.userId === me)?.displayName ?? "").split(" ")[0];
    const text = full.map(square).join(after.took ? ":" : "-");
    const line = every((w) => (result?.winner ? w.won(w[turn], myName) : result ? w.draw : w.moved(myName, w[turn], text)));
    const told = result ? { result: seats.who[nextTurn] !== me ? seats.who[nextTurn] : undefined } : seats.ping(nextTurn);
    const ops = [];
    if (!mine) ops.push({ setIfAbsent: { path: ["seats", turn], value: me } });
    ops.push({ listAppend: { path: "moves", item: { p: full, by: me } } });
    apply({ batch: { ops: [stamp, ...ops] } }, summary({ line, ...told }));
    setPath([]);
    sound(after.took ? "pick" : "pop");
    haptic(after.took ? "medium" : "light");
  };

  const touch = (i) => {
    if (!canPlay) return;
    if (nextSquares.has(i)) {
      const next = [...path, i];
      const full = open.find((m) => m.length === next.length && m.every((sq, k) => sq === next[k]));
      if (full && !open.some((m) => m.length > next.length && next.every((sq, k) => m[k] === sq))) send(full);
      else { setPath(next); sound("tick", 0.5); }
      return;
    }
    // Mid-capture the piece cannot be changed; before it, tap another.
    if (path.length > 1) return;
    if (starts.has(i)) {
      setPath(path[0] === i ? [] : [i]);
      sound("tap", 0.5);
      haptic("light");
    }
  };

  const cleared = [{ set: { path: "moves", value: [] } }];
  const again = () => {
    apply({ batch: { ops: [...cleared, stamp] } }, summary({ line: every((w) => w.fresh), ...seats.ping("w") }));
    sound("pop");
  };
  const clear = () => apply({ batch: { ops: [...cleared, stamp] } });
  // The seat and the game in one action: moves are their players'.
  const freeSeat = (seat, said) => apply({ batch: { ops: [{ del: { path: ["seats", seat] } }, ...cleared, stamp] } }, said);

  const title = end?.winner ? w.won(w[end.winner], seats.who[end.winner] === me ? w.you : seats.name(end.winner))
    : end ? w.draw
    : `${w.turn(w[turn])} · ${seats.who[turn] === me ? w.you : seats.name(turn) ?? w.free}`;
  const flip = mine === "b";
  const order = Array.from({ length: N * N }, (_, i) => (flip ? N * N - 1 - i : i));
  const left = (s) => cells.filter((p) => sideOf(p) === s).length;

  // A garden table (§ 5.76): sage and linen, ivory and oxblood men, a gold
  // star on a king; a thin ring keeps the last move for whoever comes back.
  return (
    <Scene theme="board">
      <style>{`.dr-man { width: 80%; height: 80%; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: clamp(11px, 5cqmin, 24px); line-height: 1; color: #b45309; }
.dr-w { background: radial-gradient(circle at 35% 30%, #fffdf5, #e7dcc0 70%); box-shadow: inset 0 0 0 3px #cbbd98, 0 2px 0 rgb(0 0 0 / 0.35); }
.dr-b { background: radial-gradient(circle at 35% 30%, #a14a4a, #5c1f24 70%); box-shadow: inset 0 0 0 3px #7e3236, 0 2px 0 rgb(0 0 0 / 0.35); color: #fde68a; }
.dr-to { width: 34%; height: 34%; border-radius: 50%; background: rgb(255 255 255 / 0.75); }`}</style>
      <Stack>
        <Text variant="title" truncate style={{ paddingRight: 34 }}>{title}</Text>
        <Board cols={N} style={{ borderRadius: 8, overflow: "hidden", gap: 0, boxShadow: "0 0 0 3px #3f2a18" }}>
          {order.map((i) => {
            const dark = (r_(i) + c_(i)) % 2 === 1;
            const p = shown[i];
            const held = path[path.length - 1] === i;
            const can = !path.length && starts.has(i);
            return (
              <div
                key={i}
                role="gridcell"
                data-sq={square(i)}
                data-can={can ? "" : undefined}
                aria-label={`${square(i)}: ${p ? `${w[sideOf(p)]}, ${isKing(p) ? w.king : w.man}` : w.empty}`}
                onClick={() => touch(i)}
                style={{ background: dark ? (last?.includes(i) ? "#4f8a76" : "#3d6f60") : "#efe6d0", boxShadow: held ? "inset 0 0 0 3px #fde047" : can && legal.must ? "inset 0 0 0 2px #fca5a5" : can ? "inset 0 0 0 2px rgb(255 255 255 / 0.35)" : "none" }}
              >
                {p ? <div className={`dr-man dr-${sideOf(p)}`}>{isKing(p) ? "★" : ""}</div> : nextSquares.has(i) ? <div className="dr-to" /> : null}
              </div>
            );
          })}
        </Board>
        <Row between>
          <Meta truncate>{path.length > 1 ? w.more : canPlay && legal.must && mine ? w.must : mine ? w.mine(w.by[mine]) : !seats.full ? w.take(w.by[turn]) : w.watch}</Meta>
          {end && <Button onPress={again}>{w.newGame}</Button>}
        </Row>
        <Only in="expanded">
          <Meta>{w.w} · {seats.name("w") ?? "—"} &nbsp; {w.b} · {seats.name("b") ?? "—"}</Meta>
          <Meta>{w.taken(12 - left("w"), 12 - left("b"))}</Meta>
          <Meta>{w.rules}</Meta>
          <FreeSeat w={w} seats={seats} members={members} seat={end ? undefined : turn} now={now} at={Number(state.at) || 0} onFree={freeSeat} />
          <SeatTools w={w} seats={seats} members={members} free={!seats.who.w ? "w" : !seats.who.b ? "b" : undefined} live={moves.length > 0 && !end} onLeave={clear} />
        </Only>
      </Stack>
    </Scene>
  );
}
