import { useMemo, useState, useEffect, useRef } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useSeats, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Row, Stack, Board, Meta, Only } from "@spiral/ui";
import { animate, burst, EASE } from "@spiral/play";

const N = 8;
const DRAW_AFTER = 30; // moves in a row by kings alone, with nothing taken

const IDLE_MS = 24 * 60 * 60_000; // a day without a move: see FreeSeat

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    giveUp: "Звільнити місце", freeSeat: (n) => `Звільнити місце: ${n}`, freed: (b) => `звільнено місце: ${b}`, sure: "Точно? Партія закінчиться", left: "місце звільнено", call: (n) => `Покликати: ${n}`, called: (b) => `запрошення до гри: ${b}`,
    title: "Шашки", waiting: "Чекаємо суперника…", waitChip: "Чекаємо…", yourMove: "Ваш хід", movesN: (n) => `Ходить ${n}`, movesAs: (n, s) => `Ходить ${n} (${s})`, plays: (n, s) => `${n} грає ${s}`, sat: (s) => `у грі · ${s}`, playAs: (s) => `Грати ${s}`, You: "Ви",
    w: "світлі", b: "темні", by: { w: "світлими", b: "темними" }, turn: (s) => `Хід: ${s}`, free: "місце вільне", won: (s) => `${s} перемагають`, draw: "Нічия", chip: (n, s, won) => `${n} · ${s}${won ? " · перемога" : ""}`,
    moved: (s, m) => `${s} · ${m}`, newGame: "Нова гра", fresh: "Нова гра · хід світлих", mine: (s) => `Ви граєте ${s}`, take: (s) => `Торкніться шашки — граєте ${s}`, watch: "Двоє грають, решта дивиться",
    must: "Бити обов'язково", more: "Бийте далі", man: "шашка", king: "дамка", empty: "порожньо", rules: "Удари обов'язкові, дамки літають. 30 ходів дамками без удару — нічия", taken: (w, b) => `Побито: світлі ${w}, темні ${b}`,
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    giveUp: "Освободить место", freeSeat: (n) => `Освободить место: ${n}`, freed: (b) => `освобождено место: ${b}`, sure: "Точно? Партия закончится", left: "место освобождено", call: (n) => `Позвать: ${n}`, called: (b) => `приглашение в игру: ${b}`,
    title: "Шашки", waiting: "Ждём соперника…", waitChip: "Ждём…", yourMove: "Ваш ход", movesN: (n) => `Ходит ${n}`, movesAs: (n, s) => `Ходит ${n} (${s})`, plays: (n, s) => `${n} играет ${s}`, sat: (s) => `в игре · ${s}`, playAs: (s) => `Играть ${s}`, You: "Вы",
    w: "белые", b: "чёрные", by: { w: "белыми", b: "чёрными" }, turn: (s) => `Ход: ${s}`, free: "место свободно", won: (s) => `${s} побеждают`, draw: "Ничья", chip: (n, s, won) => `${n} · ${s}${won ? " · победа" : ""}`,
    moved: (s, m) => `${s} · ${m}`, newGame: "Новая игра", fresh: "Новая игра · ход белых", mine: (s) => `Вы играете ${s}`, take: (s) => `Коснитесь шашки — играете ${s}`, watch: "Двое играют, остальные смотрят",
    must: "Бить обязательно", more: "Бейте дальше", man: "шашка", king: "дамка", empty: "пусто", rules: "Бить обязательно, дамки летают. 30 ходов дамками без боя — ничья", taken: (w, b) => `Побито: белые ${w}, чёрные ${b}`,
  },
  en: {
    failed: "Couldn't save that — try again",
    giveUp: "Give up seat", freeSeat: (n) => `Free ${n}'s seat`, freed: (b) => `freed ${b}'s seat`, sure: "Sure? This ends the game", left: "gave up the seat", call: (n) => `Invite ${n}`, called: (b) => `invited ${b} to play`,
    title: "Draughts", waiting: "Waiting for an opponent…", waitChip: "Waiting…", yourMove: "Your move", movesN: (n) => `${n} to move`, movesAs: (n, s) => `${n} to move (${s})`, plays: (n, s) => `${n} plays ${s}`, sat: (s) => `joined as ${s}`, playAs: (s) => `Play ${s}`, You: "You",
    w: "Light", b: "Dark", by: { w: "Light", b: "Dark" }, turn: (s) => `${s} to move`, free: "seat open", won: (s) => `${s} wins`, draw: "Draw", chip: (n, s, won) => `${n} · ${s}${won ? " · wins" : ""}`,
    moved: (s, m) => `${s} · ${m}`, newGame: "New game", fresh: "New game · Light to move", mine: (s) => `You play ${s}`, take: (s) => `Tap a piece to play ${s}`, watch: "Two play, the rest watch",
    must: "You must capture", more: "Keep capturing", man: "man", king: "king", empty: "empty", rules: "Captures are a must, kings fly. 30 king moves with nothing taken is a draw", taken: (w, b) => `Taken: Light ${w}, Dark ${b}`,
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
// A side's name as a button says it: «Світлі», not «світлі».
const up = (x) => (x ? x.charAt(0).toUpperCase() + x.slice(1) : x);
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

// The look: a café table — cream and chocolate squares in a rosewood frame;
// thick turned pieces, ivory and oxblood, with grooves and an edge you can
// see; a king wears a gold crown.
const LIGHT = "#f3e3c3", DARK = "#8b5a3c", DARK_LAST = "#a8744f";
// A piece never takes a tap; the square under the finger does. A piece
// still sliding from the last move lies over another square for a moment.
const CSS = `
.dr-sq { position: relative; overflow: visible !important; cursor: default; }
.dr-sq--tap { cursor: pointer; }
.dr-man { pointer-events: none; position: relative; width: 78%; height: 78%; border-radius: 50%; display: flex; align-items: center; justify-content: center; z-index: 1; }
.dr-w { background: repeating-radial-gradient(circle, transparent 0 18%, rgb(120 90 40 / 0.16) 18% 21%, transparent 21% 34%), radial-gradient(circle at 36% 30%, #fffdf6, #eadbb8 72%); box-shadow: 0 0.14em 0 #b39b6c, 0 0.22em 0.25em rgb(0 0 0 / 0.42), inset 0 1px 0 #ffffff; }
.dr-b { background: repeating-radial-gradient(circle, transparent 0 18%, rgb(0 0 0 / 0.22) 18% 21%, transparent 21% 34%), radial-gradient(circle at 36% 30%, #9b3a37, #4a1514 72%); box-shadow: 0 0.14em 0 #2a0b0a, 0 0.22em 0.25em rgb(0 0 0 / 0.5), inset 0 1px 0 rgb(255 255 255 / 0.25); }
.dr-crown { width: 58%; height: 58%; filter: drop-shadow(0 1px 0 rgb(0 0 0 / 0.35)); }
.dr-held { box-shadow: 0 0 0 0.12em #fde047, 0 0.3em 0.45em rgb(0 0 0 / 0.45) !important; transform: translateY(-6%); }
.dr-to { width: 30%; height: 30%; border-radius: 50%; background: rgb(255 248 220 / 0.82); box-shadow: 0 0 0 0.08em rgb(253 224 71 / 0.6); }
.dr-ghost { position: absolute; left: 11%; top: 11%; width: 78%; height: 78%; border-radius: 50%; pointer-events: none; z-index: 2; }
.dr-foot { display: flex; align-items: center; gap: 8px; min-height: 40px; }
.dr-chip { flex: 0 1 auto; min-width: 0; max-width: 36%; overflow: hidden; display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px 4px 4px; border-radius: 999px; background: rgb(255 255 255 / 0.07); font-size: clamp(12px, 4cqmin, 15px); font-weight: 700; opacity: 0.62; transition: opacity 0.3s var(--s-ease-out), background 0.3s var(--s-ease-out), box-shadow 0.3s var(--s-ease-out); }
.dr-chip b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dr-chip i { flex: none; width: 1.75em; height: 1.75em; border-radius: 50%; display: grid; place-items: center; font-style: normal; font-size: max(11px, 0.8em); font-weight: 900; font-variant-numeric: tabular-nums; }
.dr-chip--on { opacity: 1; background: rgb(255 255 255 / 0.15); box-shadow: 0 0 0 1.5px #e7b56a; }
.dr-chip--won { opacity: 1; background: rgb(253 230 138 / 0.18); box-shadow: 0 0 0 2px #fde68a; }
.dr-mid { flex: 1 1 0; min-width: 0; display: flex; justify-content: center; text-align: center; }
.dr-foot .dr-mid .s-button { white-space: nowrap; flex: none; max-width: none; }
.dr-mid .s-meta { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; text-align: center; line-height: 1.2; font-size: clamp(11px, 3.7cqmin, 14px); }
.dr-chip--wait { opacity: 0.8; background: transparent; outline: 1.5px dashed rgb(255 255 255 / 0.4); outline-offset: -1.5px; padding: 4px 12px; animation: dr-wait 1.8s var(--s-ease-in-out) infinite alternate; }
@keyframes dr-wait { from { opacity: 0.45; } to { opacity: 0.9; } }
.dr-foot .s-button { flex: 1 1 0; min-width: 0; max-width: 62%; padding: 0 7px; font-size: clamp(12px, 4cqmin, 15px); }
.dr-mid:empty { display: none; }
.dr-chip + .dr-mid:empty + .s-button { flex: 0 1 auto; }
.dr-btn { display: inline-flex; align-items: center; gap: 6px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dr-btn i { flex: none; width: 1.2em; height: 1.2em; border-radius: 50%; }
@media (prefers-reduced-motion: reduce) { .dr-chip { transition: none; } .dr-chip--wait { animation: none; } }
.dr-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;
const Crown = () => (
  <svg viewBox="0 0 24 24" className="dr-crown" aria-hidden="true">
    <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 10H5z" fill="#f5c451" stroke="#8a5a12" strokeWidth="1.2" strokeLinejoin="round" />
    <path d="M5.5 18h13" stroke="#8a5a12" strokeWidth="1.2" />
  </svg>
);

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
  // A move made while the post is open: the piece slides along its path,
  // hop by hop, and every piece it jumps fades out as it passes. The board
  // already shows where things are; the motion runs from where they were.
  // Your side at the bottom — and, before you sit, the side still open to
  // you, from the moment someone takes the other. A watcher in a full room
  // keeps Light's view.
  const flip = mine === "b" || (!mine && Boolean(me) && Boolean(seats.who.w) && !seats.who.b);
  const vis = (i) => (flip ? N * N - 1 - i : i);
  useChanged(moves.length, (n, before) => {
    setPath([]);
    if (n > before && last) {
      const stop = last[last.length - 1];
      const cell = document.querySelector(`[data-sq="${square(stop)}"]`);
      const man = cell?.querySelector(".dr-man");
      const hops = last.length - 1;
      const each = 230;
      if (man && hops > 0) {
        const offset = (i) => `translate(${((vis(i) % N) - (vis(stop) % N)) * 128.2}%, ${(Math.floor(vis(i) / N) - Math.floor(vis(stop) / N)) * 128.2}%)`;
        cell.style.zIndex = "3";
        animate(man, last.map((sq, k) => ({ transform: `${offset(sq)}${k > 0 && k < hops ? " scale(1.08)" : ""}`, offset: k / hops })), { duration: each * hops + 60, easing: EASE.inOut, fill: "none" })
          .then(() => { cell.style.zIndex = ""; });
        // What it jumped: the squares between each hop that held a piece.
        const previous = replay(moves.slice(0, -1), seats.who).cells;
        for (let k = 1; k <= hops; k += 1) {
          const from = last[k - 1], to = last[k];
          const dr = Math.sign(r_(to) - r_(from)), dc = Math.sign(c_(to) - c_(from));
          for (let r = r_(from) + dr, c = c_(from) + dc; at(r, c) !== to && at(r, c) >= 0; r += dr, c += dc) {
            const piece = previous[at(r, c)];
            if (!piece) continue;
            const host = document.querySelector(`[data-sq="${square(at(r, c))}"]`);
            if (!host) continue;
            const ghost = document.createElement("div");
            ghost.className = "dr-ghost";
            ghost.style.background = sideOf(piece) === "w" ? "radial-gradient(circle at 36% 30%, #fffdf6, #eadbb8 72%)" : "radial-gradient(circle at 36% 30%, #9b3a37, #4a1514 72%)";
            host.appendChild(ghost);
            animate(ghost, [{ transform: "scale(1)", opacity: 1 }, { transform: "scale(1)", opacity: 1, offset: 0.55 }, { transform: "scale(1.35)", opacity: 0 }], { duration: each * k + 200, easing: EASE.in, fill: "none" }).then(() => ghost.remove());
          }
        }
      }
    }
    if (n > before && mine && seats.who[turn] === me) { sound("pop"); haptic("light"); }
  });
  useChanged(end ? end.winner ?? "draw" : "", (now) => {
    if (now && now !== "draw") setTimeout(() => burst(document.querySelector(".s-scene"), { from: [0.5, 0.45], count: 30 }), 600);
    if (!now || !mine) return;
    sound(now === mine ? "win" : now === "draw" ? "pop" : "lose");
    haptic(now === mine ? "success" : "light");
  });

  // The board turns over once when this phone's side changes; the pieces
  // spin back as it turns, so the crowns stay upright.
  useChanged(flip ? "dark" : "light", () => {
    const board = document.querySelector(".s-board");
    const turn = { duration: 620, easing: EASE.inOut, fill: "none" };
    // Smaller while it turns, so its corners stay inside the post.
    animate(board, [{ transform: "rotate(-180deg) scale(1)" }, { transform: "rotate(-90deg) scale(0.7)" }, { transform: "rotate(0deg) scale(1)" }], turn);
    board?.querySelectorAll(".dr-man").forEach((el) => animate(el, [{ transform: "rotate(180deg)" }, { transform: "rotate(0deg)" }], turn));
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
    const text = full.map(square).join(after.took ? ":" : "-");
    const line = every((w) => (result?.winner ? w.won(w[turn]) : result ? w.draw : w.moved(w[turn], text)));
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

  // The head: the game's name before anyone sits, «waiting» to the one who
  // sat, who plays which side to the rest; then whose move — a name.
  const firstOf = (s) => seats.name(s)?.split(" ")[0];
  const alone = Boolean(seats.who.w) !== Boolean(seats.who.b);
  // A win names the side only: the winner's chip below glows with the name,
  // and a side plus a long name cut the head at row width (as four in a
  // row's did, dev walk 2026-11-13).
  const title = end?.winner ? w.won(w[end.winner])
    : end ? w.draw
    : !seats.who.w && !seats.who.b ? w.title
    : seats.who[turn] === me ? w.yourMove
    : alone ? (mine ? w.waiting : w.plays(firstOf(seats.who.w ? "w" : "b"), w.by[seats.who.w ? "w" : "b"]))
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
  const order = Array.from({ length: N * N }, (_, i) => (flip ? N * N - 1 - i : i));
  const left = (s) => cells.filter((p) => sideOf(p) === s).length;

  // A garden table (§ 5.76): sage and linen, ivory and oxblood men, a gold
  // star on a king; a thin ring keeps the last move for whoever comes back.
  const disc = (side) => (side === "w" ? "radial-gradient(circle at 36% 30%, #fffdf6, #eadbb8 72%)" : "radial-gradient(circle at 36% 30%, #9b3a37, #4a1514 72%)");
  const chip = (side) => (
    // The disc says the side; the chip holds the name, whole, and says the
    // side aloud — a name and a side word cut each other off — and, since the
    // win head names the side alone, the win.
    <span key={side} role="img" aria-label={w.chip(seats.who[side] === me ? w.You : firstOf(side), w[side], end?.winner === side)} className={`dr-chip${end?.winner === side ? " dr-chip--won" : !end && !alone && turn === side ? " dr-chip--on" : ""}`}>
      <i className={`dr-${side === "w" ? "w" : "b"}-mark`} style={{ background: disc(side), color: side === "w" ? "#4a1514" : "#fde68a" }}>{left(side)}</i>
      <b aria-hidden="true">{seats.who[side] === me ? w.You : firstOf(side)}</b>
    </span>
  );
  // An empty seat is an invitation: a button to take it, or — on the phone
  // of the one already sitting — a quiet «waiting».
  const sit = (side) => {
    const other = seats.who[side === "w" ? "b" : "w"];
    wrote(seats.sit(side, summary({ line: every((w) => w.sat(w[side])), ...(other && other !== me ? { mention: [other] } : {}) })));
    sound("tap");
    haptic("light");
  };
  const seat = (side) => (seats.who[side] ? chip(side)
    : mine || !me ? <span key={side} className="dr-chip dr-chip--wait"><b>{w.waitChip}</b></span>
    : <Button key={side} variant="secondary" onPress={() => sit(side)}><span className="dr-btn" aria-hidden="true"><i style={{ background: disc(side) }} />{up(w[side])}</span><span className="dr-sr">{w.playAs(w.by[side])}</span></Button>);
  const inviting = !end && !seats.full && !mine;
  const hint = path.length > 1 ? w.more : canPlay && legal.must && mine ? w.must : seats.full && !mine ? w.watch : "";
  return (
    <Scene theme="board" bg="radial-gradient(120% 90% at 50% 0%, #5a3624, #22140c 75%)">
      <style>{CSS}</style>
      <Stack>
        <Titled line={refused ? w.failed : null} style={{ paddingRight: 34 }}>{title.charAt(0).toUpperCase() + title.slice(1)}</Titled>
        <Board cols={N} style={{ borderRadius: 6, gap: 0, margin: 5, boxShadow: "0 0 0 4px #3b2416, 0 0 0 6px #6b4229, 0 12px 22px rgb(0 0 0 / 0.5)" }}>
          {order.map((i) => {
            const dark = (r_(i) + c_(i)) % 2 === 1;
            const p = shown[i];
            const held = path[path.length - 1] === i;
            const can = !path.length && starts.has(i);
            return (
              <div
                key={i}
                role="gridcell"
                className={`dr-sq${can || nextSquares.has(i) ? " dr-sq--tap" : ""}`}
                data-sq={square(i)}
                data-can={can ? "" : undefined}
                aria-label={`${square(i)}: ${p ? `${w[sideOf(p)]}, ${isKing(p) ? w.king : w.man}` : w.empty}`}
                onClick={() => touch(i)}
                style={{ background: dark ? (last?.includes(i) ? DARK_LAST : DARK) : LIGHT, boxShadow: can && legal.must ? "inset 0 0 0 2px #fca5a5" : can ? "inset 0 0 0 2px rgb(253 224 71 / 0.55)" : "none" }}
              >
                {p ? <div className={`dr-man dr-${sideOf(p)}${isKing(p) ? " dr-king" : ""}${held ? " dr-held" : ""}`}>{isKing(p) && <Crown />}</div> : nextSquares.has(i) ? <div className="dr-to" /> : null}
              </div>
            );
          })}
        </Board>
        <div className="dr-foot">
          {seat("w")}
          <div className="dr-mid">
            {end ? <Button onPress={again}>{w.newGame}</Button> : !inviting && hint ? <Meta>{hint}</Meta> : null}
          </div>
          {seat("b")}
        </div>
        <Only in="expanded">
          <Meta>{w.taken(12 - left("w"), 12 - left("b"))}</Meta>
          <Meta>{w.rules}</Meta>
          <FreeSeat w={w} seats={seats} members={members} seat={end ? undefined : turn} now={now} at={Number(state.at) || 0} onFree={freeSeat} />
          <SeatTools w={w} seats={seats} members={members} free={!seats.who.w ? "w" : !seats.who.b ? "b" : undefined} live={moves.length > 0 && !end} onLeave={clear} wrote={wrote} />
        </Only>
      </Stack>
    </Scene>
  );
}
