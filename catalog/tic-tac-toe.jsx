import { useState, useEffect, useRef } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useSeats, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Row, Stack, Board, Meta, Only } from "@spiral/ui";
import { animate, burst, EASE } from "@spiral/play";

const IDLE_MS = 24 * 60 * 60_000; // a day without a move: see FreeSeat

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    cell: (n, m) => `Клітинка ${n}${m ? `: ${m}` : ""}`,
    giveUp: "Звільнити місце", freeSeat: (n) => `Звільнити місце: ${n}`, freed: (b) => `звільнено місце: ${b}`, sure: "Точно? Партія закінчиться", left: "місце звільнено", call: (n) => `Покликати: ${n}`, called: (b) => `запрошення до гри: ${b}`,
    waiting: "Чекаємо суперника…", waitChip: "Чекаємо…", yourMove: "Ваш хід", movesN: (n) => `Ходить ${n}`, movesAs: (n, m) => `Ходить ${n} (${m})`, plays: (n, m) => `${n} грає за ${m}`, sat: (m) => `у грі · ${m}`, You: "Ви",
    title: "Хрестики-нулики",
    turn: (m) => `Хід ${m}`,
    seat: "місце вільне",
    won: (m) => `${m} перемагає`,
    chip: (n, m, won) => `${n} · ${m}${won ? " · перемога" : ""}`,
    draw: "Нічия",
    moved: (m) => `поставлено ${m}`,
    newGame: "Нова гра",
    fresh: "Нова гра · хід X",
    take: (m) => `Грати за ${m}`,
    watch: "Двоє грають, решта дивиться",
    mine: (m) => `Ви граєте за ${m}`,
    round: (n) => `Партія ${n}`,
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    cell: (n, m) => `Клетка ${n}${m ? `: ${m}` : ""}`,
    giveUp: "Освободить место", freeSeat: (n) => `Освободить место: ${n}`, freed: (b) => `освобождено место: ${b}`, sure: "Точно? Партия закончится", left: "место освобождено", call: (n) => `Позвать: ${n}`, called: (b) => `приглашение в игру: ${b}`,
    waiting: "Ждём соперника…", waitChip: "Ждём…", yourMove: "Ваш ход", movesN: (n) => `Ходит ${n}`, movesAs: (n, m) => `Ходит ${n} (${m})`, plays: (n, m) => `${n} играет за ${m}`, sat: (m) => `в игре · ${m}`, You: "Вы",
    title: "Крестики-нолики",
    turn: (m) => `Ход ${m}`,
    seat: "место свободно",
    won: (m) => `${m} побеждает`,
    chip: (n, m, won) => `${n} · ${m}${won ? " · победа" : ""}`,
    draw: "Ничья",
    moved: (m) => `поставлен ${m}`,
    newGame: "Новая игра",
    fresh: "Новая игра · ход X",
    take: (m) => `Играть за ${m}`,
    watch: "Двое играют, остальные смотрят",
    mine: (m) => `Вы играете за ${m}`,
    round: (n) => `Партия ${n}`,
  },
  en: {
    failed: "Couldn't save that — try again",
    cell: (n, m) => `Square ${n}${m ? `: ${m}` : ""}`,
    giveUp: "Give up seat", freeSeat: (n) => `Free ${n}'s seat`, freed: (b) => `freed ${b}'s seat`, sure: "Sure? This ends the game", left: "gave up the seat", call: (n) => `Invite ${n}`, called: (b) => `invited ${b} to play`,
    waiting: "Waiting for an opponent…", waitChip: "Waiting…", yourMove: "Your move", movesN: (n) => `${n} to move`, movesAs: (n, m) => `${n} to move (${m})`, plays: (n, m) => `${n} plays ${m}`, sat: (m) => `joined as ${m}`, You: "You",
    title: "Tic-tac-toe",
    turn: (m) => `${m} to move`,
    seat: "seat open",
    won: (m) => `${m} wins`,
    chip: (n, m, won) => `${n} · ${m}${won ? " · wins" : ""}`,
    draw: "Draw",
    moved: (m) => `placed ${m}`,
    newGame: "New game",
    fresh: "New game · X to move",
    take: (m) => `Play as ${m}`,
    watch: "Two play, the rest watch",
    mine: (m) => `You play ${m}`,
    round: (n) => `Game ${n}`,
  },
};

// The viewer's language — or, from a runtime older than the host saying it,
// the frame's own, which is the phone's.
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
// The line an action writes to the card, once per language, so each reader's
// phone shows its own (§ 5.68).
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));

const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const winnerOf = (cells) => {
  for (const [a, b, c] of LINES) {
    if (cells[a] && cells[a] === cells[b] && cells[a] === cells[c]) return { mark: cells[a], line: [a, b, c] };
  }
  return null;
};


// The look: a page of a squared school notebook — a light grid, a red
// margin, a little grain and a soft shadow at its edges. The # is drawn in
// ink, four slightly uneven strokes that draw themselves once; an X is two
// strokes of blue ballpoint, an O one red loop left a little open; the
// winner is struck through with the pen.
const X_INK = "#1d4ed8";
const O_INK = "#c81e1e";
const PAPER = [
  "radial-gradient(120% 90% at 50% 40%, transparent 60%, rgb(120 96 50 / 0.12))",
  "linear-gradient(90deg, transparent 22px, rgb(239 68 68 / 0.55) 22px 23.5px, transparent 23.5px)",
  "repeating-linear-gradient(0deg, rgb(59 130 246 / 0.14) 0 1px, transparent 1px 17px)",
  "repeating-linear-gradient(90deg, rgb(59 130 246 / 0.14) 0 1px, transparent 1px 17px)",
  "radial-gradient(circle at 20% 30%, rgb(120 96 50 / 0.035) 0 1px, transparent 1.5px) 0 0 / 7px 9px",
  "#fffdf5",
].join(", ");
// The # in ink: four strokes on a 300 × 300 page, none quite straight.
const GRID = [
  "M101 8 C 98 70, 104 150, 99 214 S 102 276, 100 292",
  "M199 10 C 203 80, 196 150, 201 220 S 197 278, 200 290",
  "M8 99 C 70 103, 150 96, 220 101 S 280 98, 292 102",
  "M10 201 C 80 197, 150 204, 222 199 S 279 203, 290 200",
];
const X_STROKES = ["M24 22 C 40 40, 58 60, 78 80", "M77 21 C 60 40, 42 60, 22 79"];
const O_LOOP = "M53 19 C 74 19, 83 35, 82 51 C 81 70, 66 82, 49 81 C 30 80, 18 67, 19 49 C 20 31, 33 20, 47 21";
const BOARD = { position: "relative", overflow: "visible", margin: 4 };
const CSS = `
.ttt-cell { position: relative; cursor: pointer; overflow: visible !important; }
.ttt-cell--idle { cursor: default; }
.ttt-ink { position: absolute; left: 0; top: 0; width: calc(3 * 100%); height: calc(3 * 100%); overflow: visible; pointer-events: none; z-index: 2; }
.ttt-cell:first-child { z-index: 2; }
.ttt-ink path { fill: none; stroke-linecap: round; stroke-linejoin: round; }
.ttt-grid path { stroke: #1f2a44; stroke-width: 3.2; opacity: 0.88; animation: ttt-draw 0.32s var(--s-ease-out) both; }
.ttt-grid path:nth-child(2) { animation-delay: 0.11s; }
.ttt-grid path:nth-child(3) { animation-delay: 0.22s; }
.ttt-grid path:nth-child(4) { animation-delay: 0.33s; }
@keyframes ttt-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
.ttt-mark { width: 82%; height: 82%; overflow: visible; }
.ttt-mark path { fill: none; stroke-width: 9; stroke-linecap: round; stroke-linejoin: round; }
.ttt-strike { stroke: #1f2a44; stroke-width: 5; opacity: 0.85; }
.ttt-foot { display: flex; align-items: center; gap: 8px; min-height: 40px; }
.ttt-chip { flex: 0 1 auto; min-width: 0; max-width: 38%; overflow: hidden; display: inline-flex; align-items: baseline; gap: 6px; padding: 2px 8px; font-family: var(--s-font-display); font-size: clamp(15px, 5cqmin, 19px); color: #1e293b; opacity: 0.6; transition: opacity 0.3s var(--s-ease-out); }
.ttt-chip b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 400; }
.ttt-chip strong { flex: none; font-weight: 700; color: var(--ink); font-size: 1.2em; }
.ttt-chip--on { opacity: 1; background: linear-gradient(transparent 55%, rgb(250 204 21 / 0.5) 55% 90%, transparent 90%); }
.ttt-chip--won { opacity: 1; background: linear-gradient(transparent 50%, rgb(74 222 128 / 0.55) 50% 92%, transparent 92%); }
.ttt-chip--wait { opacity: 0.75; border: 1.5px dashed rgb(30 41 59 / 0.35); border-radius: 999px; padding: 2px 12px; animation: ttt-wait 1.8s var(--s-ease-in-out) infinite alternate; }
@keyframes ttt-wait { from { opacity: 0.4; } to { opacity: 0.85; } }
.ttt-foot .s-button { flex: 1 1 0; min-width: 0; max-width: 62%; padding: 0 7px; font-size: clamp(12px, 4cqmin, 15px); }
.ttt-mid:empty { display: none; }
.ttt-chip + .ttt-mid:empty + .s-button { flex: 0 1 auto; }
.ttt-mid { flex: 1 1 0; min-width: 0; display: flex; justify-content: center; text-align: center; }
.ttt-foot .ttt-mid .s-button { white-space: nowrap; flex: none; max-width: none; }
/* «New game» written in pen: blue ink underlined by hand, not a blue pill. */
.ttt-mid .s-button.s-button--primary { background: transparent; color: ${X_INK}; font-family: var(--s-font-display); font-size: clamp(16px, 5.4cqmin, 20px); font-weight: 400; padding: 0 6px; text-decoration: underline wavy rgb(29 78 216 / 0.55); text-decoration-thickness: 1.5px; text-underline-offset: 5px; }
.ttt-mid .s-button.s-button--primary:active { background: rgb(29 78 216 / 0.08); }
.ttt-mid .s-meta { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; text-align: center; line-height: 1.2; font-size: clamp(11px, 3.7cqmin, 14px); }
@media (prefers-reduced-motion: reduce) { .ttt-chip { transition: none; } .ttt-chip--wait, .ttt-grid path { animation: none; } }
`;
// A stroke of ink, written: from nothing to its end along its own length.
const write = (path, duration, delay = 0) => animate(path, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration, delay, easing: EASE.out });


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
  const now = useNow(60_000);
  // When the game last moved: what `FreeSeat` counts from.
  const stamp = { set: { path: "at", value: now ?? 0 } };
  const sound = useSound();
  const haptic = useHaptic();

  const me = Spiral.viewer;
  // Who plays which mark, and whom a move tells (§ 5.75): the other seat's
  // player as «your move»; a free seat's only possible player — the other
  // person in a two-person chat — as «you are challenged».
  const seats = useSeats(["X", "O"]);
  const players = seats.who;
  const game = Number(state.game) || 0;

  // The board, REPLAYED from the moves — each a cell, a game and who made
  // it — and a move counts only when it is its seat's player's turn and the
  // cell is free. It used to be the whole board, written whole: a tap in the
  // moment before a post's state arrives wrote an empty board with one mark
  // over a game in progress, for everyone; and two people taking one seat at
  // once could both have played (§ 5.80).
  const cells = Array(9).fill("");
  let last = -1;
  let turn = "X";
  for (const m of Array.isArray(state.moves) ? state.moves : []) {
    if (!isObject(m) || m.g !== game || !Number.isInteger(m.i) || m.i < 0 || m.i > 8) continue;
    if (winnerOf(cells) || cells.every(Boolean)) break;
    if (cells[m.i] || m.by !== players[turn]) continue;
    cells[m.i] = turn;
    last = m.i;
    turn = turn === "X" ? "O" : "X";
  }
  const filled = cells.filter(Boolean).length;
  const win = winnerOf(cells);
  const draw = !win && filled === 9;
  const over = Boolean(win || draw);

  const nameOf = (id) => {
    if (!id) return null;
    return members?.find((m) => m.userId === id)?.displayName ?? id.split(":")[0].replace("@", "");
  };
  const myMark = players.X === me ? "X" : players.O === me ? "O" : null;
  const seatOpen = !players.X || !players.O;
  const mine = !over && myMark === turn;

  // A move that lands while the post is open: the mark is drawn in, and
  // whoever did not make it hears it; a win strikes the line through and
  // throws confetti, on every phone that watched it happen.
  const boardRef = { get current() { return document.querySelector(".s-board"); } };
  // A mark placed while the post is open is written in: an X stroke by
  // stroke, an O in one loop; whoever did not make it hears it. A win is
  // struck through with the pen, then a little confetti.
  useChanged(filled, (n, before) => {
    if (n <= before) return;
    const strokes = boardRef.current?.querySelectorAll(".ttt-cell")[last]?.querySelectorAll(".ttt-mark path") ?? [];
    strokes.forEach((p, k) => write(p, strokes.length > 1 ? 250 : 380, k * 250));
    if (cells[last] !== myMark && myMark) { sound("tap"); haptic("light"); }
  });
  useChanged(win ? win.mark : draw ? "draw" : "", (now) => {
    if (!now) return;
    if (win) {
      write(boardRef.current?.querySelector(".ttt-strike"), 420, 520);
      setTimeout(() => burst(document.querySelector(".s-scene"), { from: [0.5, 0.5], count: 16, colors: [X_INK, O_INK, "#facc15", "#22c55e"] }), 950);
    }
    if (!myMark) return;
    sound(now === myMark ? "win" : now === "draw" ? "pop" : "lose");
    haptic(now === myMark ? "success" : "light");
  });

  // The head: the game's name before anyone sits; «waiting» to the one who
  // sat, who plays which mark to the rest; then whose move — a name.
  const firstOf = (id) => (id === me ? w.You : nameOf(id)?.split(" ")[0]);
  const alone = Boolean(players.X) !== Boolean(players.O);
  // A win names the mark only: the winner's chip below is marked with the
  // name, and a mark plus a long name cut the head at row width (as four in a
  // row's did, dev walk 2026-11-13).
  const title = win ? w.won(win.mark)
    : draw ? w.draw
    : !players.X && !players.O ? w.title
    : players[turn] === me ? w.yourMove
    : alone ? (myMark ? w.waiting : w.plays(firstOf(players.X ?? players.O), players.X ? "X" : "O"))
    : myMark ? w.movesN(firstOf(players[turn]))
    : w.movesAs(firstOf(players[turn]), turn);
  // The line stays while the head says what it said when the write was
  // turned away: a move, a turn or a result coming in takes it off.
  const failedAt = useRef(null);
  const refused = failed && (failedAt.current === null || failedAt.current === title);
  useEffect(() => {
    if (!failed) failedAt.current = null;
    else if (failedAt.current === null) failedAt.current = title;
    else if (failedAt.current !== title) setFailed(false);
  }, [failed, title]);

  const place = (i) => {
    if (over || cells[i]) return;
    const ops = [];
    // The first two to touch the board take the seats — in the same action
    // as their move, so the move cannot arrive without its player — and the
    // rest watch.
    if (!myMark) {
      if (!seatOpen || players[turn]) return;
      ops.push({ setIfAbsent: { path: ["seats", turn], value: me } });
    } else if (!mine) {
      return;
    }
    ops.push({ listAppend: { path: "moves", item: { g: game, i, by: me } } });
    const next = cells.slice();
    next[i] = turn;
    const result = winnerOf(next);
    const nextMark = turn === "X" ? "O" : "X";
    const ended = Boolean(result) || next.every(Boolean);
    const line = every((w) => (result ? w.won(turn) : next.every(Boolean) ? w.draw : w.moved(turn)));
    // A move tells the other player it is theirs; the last one tells them
    // how it ended — never «your move» on a finished board (§ 5.74).
    const other = players[nextMark];
    const told = ended ? { result: other !== me ? other : undefined } : seats.ping(nextMark);
    apply({ batch: { ops: [stamp, ...ops] } }, summary({ line, ...told }));
    sound("tap");
    haptic("light");
  };

  // The next game by number — the same from both phones pressing at once —
  // and the board cleared; X opens it, and is told.
  const cleared = [{ set: { path: "moves", value: [] } }, { set: { path: "game", value: game + 1 } }];
  const reset = () => {
    apply({ batch: { ops: [...cleared, stamp] } }, summary({ line: every((w) => w.fresh), ...seats.ping("X") }));
    sound("pop");
    haptic("medium");
  };

  // The next game and no words: whoever gets up says so.
  const clear = () => apply({ batch: { ops: [...cleared, stamp] } });
  // The seat and the game in one action: moves are their players'.
  const freeSeat = (seat, said) => apply({ batch: { ops: [{ del: { path: ["seats", seat] } }, ...cleared, stamp] } }, said);

  // The pen's strike through the winning three, on the 300 × 300 page.
  const strike = (() => {
    if (!win) return null;
    const [a, , c] = win.line;
    const at = (k) => [(k % 3) * 100 + 50, Math.floor(k / 3) * 100 + 50];
    const [ax, ay] = at(a), [cx, cy] = at(c);
    const dx = cx - ax, dy = cy - ay, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    const sx = ax - ux * 32, sy = ay - uy * 32, ex = cx + ux * 32, ey = cy + uy * 32;
    return `M${sx} ${sy} Q ${(sx + ex) / 2 - uy * 7} ${(sy + ey) / 2 + ux * 7}, ${ex} ${ey}`;
  })();
  const sit = (mark) => {
    const other = players[mark === "X" ? "O" : "X"];
    wrote(seats.sit(mark, summary({ line: every((w) => w.sat(mark)), ...(other && other !== me ? { mention: [other] } : {}) })));
    sound("tap");
    haptic("light");
  };
  // A player's name with their mark; an empty seat is an invitation — a
  // button to take it, or a quiet «waiting» to the one already sitting.
  const seat = (mark) => {
    if (!players[mark]) {
      return myMark || !me
        ? <span key={mark} className="ttt-chip ttt-chip--wait"><b>{w.waitChip}</b></span>
        : <Button key={mark} variant="secondary" onPress={() => sit(mark)}>{w.take(mark)}</Button>;
    }
    return (
      // The highlight says the win only to the eye; the label says the name,
      // the mark and the win aloud, since the win head names the mark alone.
      <span key={mark} role="img" aria-label={w.chip(firstOf(players[mark]), mark, win?.mark === mark)} className={`ttt-chip${win?.mark === mark ? " ttt-chip--won" : !over && !alone && turn === mark ? " ttt-chip--on" : ""}`} style={{ "--ink": mark === "X" ? X_INK : O_INK }}>
        <strong aria-hidden="true">{mark}</strong>
        <b aria-hidden="true">{firstOf(players[mark])}</b>
      </span>
    );
  };
  const inviting = !over && seatOpen && !myMark;
  return (
    <Scene theme="paper" bg={PAPER} style={{ boxShadow: "inset 0 0 22px rgb(120 96 50 / 0.18)" }}>
      <style>{CSS}</style>
      <Stack>
        <Row between>
          <div style={{ minWidth: 0, flex: "1 1 auto" }}>
            <Titled line={refused ? w.failed : null}>{title}</Titled>
          </div>
          {game > 0 && <Meta>{w.round(game + 1)}</Meta>}
        </Row>
        <Board cols={3} style={BOARD}>
          {cells.map((c, i) => (
            <div
              key={i}
              role="button"
              aria-label={w.cell(i + 1, c)}
              onClick={() => place(i)}
              className={`ttt-cell${c || over ? " ttt-cell--idle" : ""}`}
            >
              {c === "X" && (
                <svg viewBox="0 0 100 100" className="ttt-mark" aria-hidden="true">
                  {X_STROKES.map((d) => <path key={d} d={d} pathLength="1" strokeDasharray="1" style={{ stroke: X_INK }} />)}
                </svg>
              )}
              {c === "O" && (
                <svg viewBox="0 0 100 100" className="ttt-mark" aria-hidden="true">
                  <path d={O_LOOP} pathLength="1" strokeDasharray="1" style={{ stroke: O_INK }} />
                </svg>
              )}
              {/* The page's ink — the # and the strike — drawn from the first
                  square over all nine, so the board holds its nine cells only. */}
              {i === 0 && (
                <svg viewBox="0 0 300 300" className="ttt-ink" aria-hidden="true">
                  <g className="ttt-grid">{GRID.map((d) => <path key={d} d={d} pathLength="1" strokeDasharray="1" />)}</g>
                  {strike && <path className="ttt-strike" d={strike} pathLength="1" strokeDasharray="1" />}
                </svg>
              )}
            </div>
          ))}
        </Board>
        <div className="ttt-foot">
          {seat("X")}
          <div className="ttt-mid">
            {over ? <Button onPress={reset}>{w.newGame}</Button> : !inviting && seats.full && !myMark ? <Meta>{w.watch}</Meta> : null}
          </div>
          {seat("O")}
        </div>
        <Only in="expanded">
          <FreeSeat w={w} seats={seats} members={members} seat={over ? undefined : turn} now={now} at={Number(state.at) || 0} onFree={freeSeat} />
          <SeatTools w={w} seats={seats} members={members} free={!players.X ? "X" : !players.O ? "O" : undefined} live={filled > 0 && !over} onLeave={clear} wrote={wrote} />
        </Only>
      </Stack>
    </Scene>
  );
}
