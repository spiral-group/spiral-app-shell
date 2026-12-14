import { useEffect, useState, useMemo, useRef } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useSeats, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Row, Stack, Fill, Board, Only, Meta } from "@spiral/ui";
import { animate, burst, EASE } from "@spiral/play";

const START = "rnbqkbnrpppppppp" + ".".repeat(32) + "PPPPPPPPRNBQKBNR";
// U+FE0E asks for the TEXT form: iOS draws ♟ as the black-pawn emoji by
// default, so both sides' pawns came out black (§ 5.74).
const side = (c) => (!c || c === "." ? null : c === c.toUpperCase() ? "w" : "b");
const opp = (s) => (s === "w" ? "b" : "w");
const sq = (i) => "abcdefgh"[i & 7] + (8 - (i >> 3));
const KING = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const STEPS = { n: [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]], k: KING };
const RAYS = { r: KING.slice(0, 4), b: KING.slice(4), q: KING };

// squares the piece on i attacks (index 0 = a8)
function attacks(b, i) {
  const c = b[i], p = c.toLowerCase(), s = side(c), r = i >> 3, f = i & 7, out = [];
  const at = (rr, ff) => (rr >= 0 && rr < 8 && ff >= 0 && ff < 8 ? rr * 8 + ff : -1);
  if (p === "p") [-1, 1].forEach((df) => { const j = at(r + (s === "w" ? -1 : 1), f + df); if (j >= 0) out.push(j); });
  else if (STEPS[p]) STEPS[p].forEach(([dr, df]) => { const j = at(r + dr, f + df); if (j >= 0 && side(b[j]) !== s) out.push(j); });
  else RAYS[p].forEach(([dr, df]) => {
    for (let k = 1; ; k++) { const j = at(r + dr * k, f + df * k); if (j < 0) break; if (side(b[j]) !== s) out.push(j); if (b[j] !== ".") break; }
  });
  return out;
}
const attacked = (b, j, by) => b.some((c, i) => side(c) === by && attacks(b, i).includes(j));

function pseudo(pos, i) {
  const { b } = pos, c = b[i], s = side(c), p = c.toLowerCase();
  if (p === "p") {
    const d = s === "w" ? -8 : 8, out = [];
    if (b[i + d] === ".") { out.push(i + d); if ((i >> 3) === (s === "w" ? 6 : 1) && b[i + 2 * d] === ".") out.push(i + 2 * d); }
    attacks(b, i).forEach((j) => { if (side(b[j]) === opp(s) || j === pos.ep) out.push(j); });
    return out;
  }
  const out = attacks(b, i), e = s === "w" ? 60 : 4, o = opp(s);
  if (p === "k" && i === e && !attacked(b, e, o)) {
    if (pos.castle.includes(s === "w" ? "K" : "k") && b[e + 1] === "." && b[e + 2] === "." && !attacked(b, e + 1, o)) out.push(e + 2);
    if (pos.castle.includes(s === "w" ? "Q" : "q") && b[e - 1] === "." && b[e - 2] === "." && b[e - 3] === "." && !attacked(b, e - 1, o)) out.push(e - 2);
  }
  return out;
}

function step(pos, from, to) {
  const b = pos.b.slice(), c = b[from], p = c.toLowerCase(), s = side(c);
  const passant = p === "p" && to === pos.ep;
  const cap = b[to] !== "." || passant;
  if (passant) b[to + (s === "w" ? 8 : -8)] = ".";
  if (p === "k" && Math.abs(to - from) === 2) { const rf = to > from ? from + 3 : from - 4; b[(from + to) / 2] = b[rf]; b[rf] = "."; }
  b[to] = p === "p" && (to < 8 || to > 55) ? (s === "w" ? "Q" : "q") : c;
  b[from] = ".";
  let castle = pos.castle;
  [[60, "KQ"], [63, "K"], [56, "Q"], [4, "kq"], [7, "k"], [0, "q"]].forEach(([q, l]) => {
    if (from === q || to === q) for (const x of l) castle = castle.replace(x, "");
  });
  return { b, turn: opp(s), castle, ep: p === "p" && Math.abs(to - from) === 16 ? (from + to) / 2 : -1, cap };
}

const kingOf = (pos) => pos.b.indexOf(pos.turn === "w" ? "K" : "k");
const inCheck = (pos) => attacked(pos.b, kingOf(pos), opp(pos.turn));
const legal = (pos, i) => side(pos.b[i]) !== pos.turn ? [] :
  pseudo(pos, i).filter((t) => { const n = step(pos, i, t); return !attacked(n.b, n.b.indexOf(pos.turn === "w" ? "K" : "k"), n.turn); });
const hasMoves = (pos) => pos.b.some((_, i) => legal(pos, i).length > 0);

// Not enough left to mate with: kings alone, a king and one minor piece, or
// bishops on squares of one colour.
const deadPosition = (b) => {
  const rest = b.map((c, i) => [c, i]).filter(([c]) => c !== "." && c.toLowerCase() !== "k");
  if (rest.length === 0) return true;
  if (rest.every(([c]) => c.toLowerCase() === "b")) return new Set(rest.map(([, i]) => ((i >> 3) + (i & 7)) % 2)).size === 1;
  return rest.length === 1 && rest[0][0].toLowerCase() === "n";
};

// The game from its moves. A move counts only when it is legal AND made by
// the player whose turn it is (§ 5.80) — two people taking one colour at
// once could both have moved. A game also ends drawn: the same position a
// third time, fifty moves each without a capture or a pawn move, or too
// little left to mate with — it used to go on for ever with two kings.
function replay(moves, who) {
  let pos = { b: START.split(""), turn: "w", castle: "KQkq", ep: -1 }, last = null, quiet = 0, draw = null;
  const log = [];
  const seen = new Map();
  const at = (p) => `${p.b.join("")} ${p.turn} ${p.castle} ${p.ep}`;
  seen.set(at(pos), 1);
  for (const m of moves) {
    if (draw) break;
    if (!m || m.by !== who[pos.turn] || !legal(pos, m.f).includes(m.t)) continue;
    const p = pos.b[m.f].toLowerCase(), n = step(pos, m.f, m.t);
    let san = p === "k" && Math.abs(m.t - m.f) === 2 ? (m.t > m.f ? "O-O" : "O-O-O")
      : (p === "p" ? "" : p.toUpperCase()) + sq(m.f) + (n.cap ? "×" : "–") + sq(m.t);
    if (p === "p" && (m.t < 8 || m.t > 55)) san += "=Q";
    if (inCheck(n)) san += hasMoves(n) ? "+" : "#";
    log.push(san); pos = n; last = m;
    quiet = p === "p" || n.cap ? 0 : quiet + 1;
    const times = (seen.get(at(pos)) ?? 0) + 1;
    seen.set(at(pos), times);
    if (!hasMoves(pos)) continue;
    draw = times >= 3 ? "repetition" : quiet >= 100 ? "fifty" : deadPosition(pos.b) ? "material" : null;
  }
  return { pos, log, last, draw };
}


// THE PIECES, drawn: six silhouettes on a 40 × 40 grid, all standing on the
// same plinth, ivory or ebony with an outline — Staunton shapes simplified
// until they read at 28 px.
const PLINTH = "M9 33.5h22a2 2 0 0 1 2 2V37H7v-1.5a2 2 0 0 1 2-2z";
const SHAPE = {
  p: ["M20 6.5a5 5 0 0 1 3.2 8.8c2.2 1 3.3 2.6 3.3 4.2h-3c.5 4.5 3 8 4 14H12.5c1-6 3.5-9.5 4-14h-3c0-1.6 1.1-3.2 3.3-4.2A5 5 0 0 1 20 6.5z"],
  r: ["M11 7h4.2v3.4h2.6V7h4.4v3.4h2.6V7H29v7.2l-3.2 3V29l3.6 4.5H10.6L14.2 29V17.2L11 14.2z", "M14.2 17.2h11.6"],
  n: ["M13 33.5c0-5.5 2.2-8.8 6.2-12.4-2.6.2-5.4 1.4-7.2 3.2l-2.6-3.4c1.2-5.4 5.8-10.6 11.4-11.6l1-3.3 2.4 3.4c5.4 1.6 8.6 7.2 8.6 14v10.1z", "M17.5 13.6h.01"],
  b: ["M20 4.2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM20 8.6c5.4 3.6 7.6 8 6.2 12.4H13.8c-1.4-4.4.8-8.8 6.2-12.4zM14.6 21h10.8l2.4 12.5H12.2z", "M21.6 12.4l-3.4 4"],
  q: ["M9 12.5a2 2 0 1 1 .01 0zM15 9.5a2 2 0 1 1 .01 0zM20 8a2 2 0 1 1 .01 0zM25 9.5a2 2 0 1 1 .01 0zM31 12.5a2 2 0 1 1 .01 0zM9.5 14l5.4 4.2L15.6 11l4.4 6.6L24.4 11l.7 7.2 5.4-4.2-3.4 11.5H12.9zM13 25.5h14l1.8 8H11.2z"],
  k: ["M18.8 2.5h2.4v3h3v2.4h-3v3.3h-2.4V7.9h-3V5.5h3zM20 11.4c5.6 0 8.6 4.2 7 10.6H13c-1.6-6.4 1.4-10.6 7-10.6zM13.6 22h12.8l2.2 11.5H11.4z"],
};
function Piece({ c }) {
  const white = c === c.toUpperCase();
  const [body, detail] = SHAPE[c.toLowerCase()];
  return (
    <svg viewBox="0 0 40 40" className={`ch-piece ch-piece--${white ? "w" : "b"}`} aria-hidden="true">
      <path d={`${body}${PLINTH}`} className="ch-body" />
      {detail && <path d={detail} className="ch-line" />}
    </svg>
  );
}

// The look: an ivory and slate-blue board in a dark frame, file and rank
// written into the edge squares; the last move tinted gold, a king in check
// glowing red.
const LIGHT = "#eef1f6", DARK = "#7f97b8";
// A piece never takes a tap; the square under the finger does. A piece
// still sliding from the last move lies over another square for a moment.
const CSS = `
.ch-sq { position: relative; cursor: pointer; overflow: visible !important; }
.ch-hold { pointer-events: none; position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; z-index: 1; }
.ch-piece { width: 86%; height: 86%; filter: drop-shadow(0 1.5px 1px rgb(15 23 42 / 0.45)); }
.ch-piece--w .ch-body { fill: #fffdf7; stroke: #1f2937; stroke-width: 1.6; stroke-linejoin: round; }
.ch-piece--w .ch-line { fill: none; stroke: #1f2937; stroke-width: 1.4; stroke-linecap: round; }
.ch-piece--b .ch-body { fill: #1f2328; stroke: #05070a; stroke-width: 1.4; stroke-linejoin: round; }
.ch-piece--b .ch-line { fill: none; stroke: #9ca3af; stroke-width: 1.4; stroke-linecap: round; }
.ch-tint { position: absolute; inset: 0; pointer-events: none; }
.ch-dot { position: absolute; width: 30%; height: 30%; border-radius: 50%; background: rgb(15 23 42 / 0.32); pointer-events: none; }
.ch-ring { position: absolute; inset: 5%; border-radius: 50%; box-shadow: inset 0 0 0 0.16em rgb(15 23 42 / 0.35); pointer-events: none; }
.ch-coord { position: absolute; font: 700 11px/1 ui-rounded, system-ui, sans-serif; color: #cbd5e1; background: #1e293b; padding: 0 1px; border-radius: 2px; pointer-events: none; }
.ch-file { left: 50%; bottom: -13px; transform: translateX(-50%); }
.ch-rank { top: 50%; left: -12px; transform: translateY(-50%); }
.ch-foot { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-height: 30px; }
.ch-chip { min-width: 0; max-width: 48%; overflow: hidden; display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px 3px 4px; border-radius: 999px; background: rgb(255 255 255 / 0.06); font-size: clamp(12px, 4cqmin, 15px); font-weight: 700; opacity: 0.6; transition: opacity 0.3s var(--s-ease-out), background 0.3s var(--s-ease-out), box-shadow 0.3s var(--s-ease-out); }
.ch-chip b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ch-chip svg { flex: none; width: 1.6em; height: 1.6em; filter: none; }
.ch-chip--on { opacity: 1; background: rgb(255 255 255 / 0.14); box-shadow: 0 0 0 1.5px #e7b56a; }
.ch-chip--won { opacity: 1; background: rgb(253 230 138 / 0.18); box-shadow: 0 0 0 2px #fde68a; }
.ch-chip--wait { opacity: 0.8; background: transparent; box-shadow: none; outline: 1.5px dashed rgb(255 255 255 / 0.4); outline-offset: -1.5px; padding: 3px 12px; animation: ch-wait 1.8s var(--s-ease-in-out) infinite alternate; }
@keyframes ch-wait { from { opacity: 0.45; } to { opacity: 0.9; } }
.ch-foot .s-button { flex: 1 1 0; min-width: 0; max-width: 62%; padding: 0 6px; font-size: clamp(12px, 4cqmin, 15px); }
.ch-foot .ch-chip + .s-button, .ch-foot .s-button + .ch-chip { flex: 0 1 auto; }
.ch-btn { display: inline-flex; align-items: center; gap: 4px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ch-btn svg { flex: none; width: 1.35em; height: 1.35em; filter: none; }
.ch-btn .ch-piece--b .ch-body, .ch-chip .ch-piece--b .ch-body { stroke: #cbd5e1; stroke-width: 2; }
@media (prefers-reduced-motion: reduce) { .ch-chip { transition: none; } .ch-chip--wait { animation: none; } }
.ch-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;

const IDLE_MS = 24 * 60 * 60_000; // a day without a move: see FreeSeat

// The post's own words, in the language of whoever is looking at it. What
// one player's phone writes to the card (`summary.line`) is in that phone's
// language, and everyone sees it so (§ 7 #30).
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    piece: { k: "король", q: "ферзь", r: "тура", b: "слон", n: "кінь", p: "пішак" },
    giveUp: "Звільнити місце", freeSeat: (n) => `Звільнити місце: ${n}`, freed: (b) => `звільнено місце: ${b}`, sure: "Точно? Партія закінчиться", left: "місце звільнено", call: (n) => `Покликати: ${n}`, called: (b) => `запрошення до гри: ${b}`,
    white: "Білі", black: "Чорні", resigned: (c) => `${c === "w" ? "Білі" : "Чорні"} здалися`,
    mate: (c) => `Мат · перемогли ${c === "w" ? "чорні" : "білі"}`, stalemate: "Пат · нічия",
    drawn: { repetition: "Нічия · позиція втретє", fifty: "Нічия · 50 ходів без взяття", material: "Нічия · нема чим матувати" },
    turn: (c) => `Хід ${c === "w" ? "білих" : "чорних"}`, free: "колір вільний", check: "шах",
    plays: (n, c) => `${n} грає ${c === "w" ? "білими" : "чорними"}`, sat: (c) => `у грі · ${c === "w" ? "білі" : "чорні"}`,
    playWhite: "Грати білими", playBlack: "Грати чорними", noMoves: "Ходів ще немає", you: "ви",
    title: "Шахи", waiting: "Чекаємо суперника…", waitChip: "Чекаємо…", yourMove: "Ваш хід", movesN: (n) => `Ходить ${n}`, movesAs: (n, c) => `Ходить ${n} (${c === "w" ? "білі" : "чорні"})`, side: { w: "білі", b: "чорні" }, You: "Ви",
    moves: (n) => `Ходів: ${n}`, newGame: "Нова партія", resign: "Здатися", fresh: "Нова партія · хід білих",
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    piece: { k: "король", q: "ферзь", r: "ладья", b: "слон", n: "конь", p: "пешка" },
    giveUp: "Освободить место", freeSeat: (n) => `Освободить место: ${n}`, freed: (b) => `освобождено место: ${b}`, sure: "Точно? Партия закончится", left: "место освобождено", call: (n) => `Позвать: ${n}`, called: (b) => `приглашение в игру: ${b}`,
    white: "Белые", black: "Чёрные", resigned: (c) => `${c === "w" ? "Белые" : "Чёрные"} сдались`,
    mate: (c) => `Мат · победили ${c === "w" ? "чёрные" : "белые"}`, stalemate: "Пат · ничья",
    drawn: { repetition: "Ничья · позиция в третий раз", fifty: "Ничья · 50 ходов без взятия", material: "Ничья · нечем ставить мат" },
    turn: (c) => `Ход ${c === "w" ? "белых" : "чёрных"}`, free: "цвет свободен", check: "шах",
    plays: (n, c) => `${n} играет ${c === "w" ? "белыми" : "чёрными"}`, sat: (c) => `в игре · ${c === "w" ? "белые" : "чёрные"}`,
    playWhite: "Играть белыми", playBlack: "Играть чёрными", noMoves: "Ходов пока нет", you: "вы",
    title: "Шахматы", waiting: "Ждём соперника…", waitChip: "Ждём…", yourMove: "Ваш ход", movesN: (n) => `Ходит ${n}`, movesAs: (n, c) => `Ходит ${n} (${c === "w" ? "белые" : "чёрные"})`, side: { w: "белые", b: "чёрные" }, You: "Вы",
    moves: (n) => `Ходов: ${n}`, newGame: "Новая партия", resign: "Сдаться", fresh: "Новая партия · ход белых",
  },
  en: {
    failed: "Couldn't save that — try again",
    piece: { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" },
    giveUp: "Give up seat", freeSeat: (n) => `Free ${n}'s seat`, freed: (b) => `freed ${b}'s seat`, sure: "Sure? This ends the game", left: "gave up the seat", call: (n) => `Invite ${n}`, called: (b) => `invited ${b} to play`,
    white: "White", black: "Black", resigned: (c) => `${c === "w" ? "White" : "Black"} resigned`,
    mate: (c) => `Checkmate · ${c === "w" ? "Black" : "White"} wins`, stalemate: "Stalemate · draw",
    drawn: { repetition: "Draw · the same position three times", fifty: "Draw · fifty moves without a capture", material: "Draw · nothing left to mate with" },
    turn: (c) => `${c === "w" ? "White" : "Black"} to move`, free: "seat open", check: "check",
    plays: (n, c) => `${n} plays ${c === "w" ? "White" : "Black"}`, sat: (c) => `joined as ${c === "w" ? "White" : "Black"}`,
    playWhite: "Play White", playBlack: "Play Black", noMoves: "No moves yet", you: "you",
    title: "Chess", waiting: "Waiting for an opponent…", waitChip: "Waiting…", yourMove: "Your move", movesN: (n) => `${n} to move`, movesAs: (n, c) => `${n} to move (${c === "w" ? "White" : "Black"})`, side: { w: "White", b: "Black" }, You: "You",
    moves: (n) => `Moves: ${n}`, newGame: "New game", resign: "Resign", fresh: "New game · White to move",
  },
};

// The viewer's language — or, from a runtime older than the host saying it,
// the frame's own, which is the phone's.
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
// The line an action writes to the card, once per language, so each reader's
// phone shows its own (§ 5.68).
// A side's name as a button says it: «Світлі», not «світлі».
const up = (x) => (x ? x.charAt(0).toUpperCase() + x.slice(1) : x);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));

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
  const [sel, setSel] = useState(null);
  const me = Spiral.viewer;
  // Who plays which colour, and whom a move tells (§ 5.75).
  const seats = useSeats(["w", "b"]);
  const who = seats.who;
  const moves = Array.isArray(state.moves) ? state.moves : [];
  const key = JSON.stringify([moves, who]);
  const { pos, log, last, draw } = useMemo(() => replay(moves, who), [key]);

  const name = (id) => (id ? members?.find((m) => m.userId === id)?.displayName ?? id.split(":")[0].replace("@", "") : null);
  const myColour = who.w === me ? (who.b === me ? pos.turn : "w") : who.b === me ? "b" : null;
  const check = inCheck(pos), stuck = !hasMoves(pos);
  const over = state.resigned ? w.resigned(state.resigned)
    : stuck ? (check ? w.mate(pos.turn) : w.stalemate)
    : draw ? w.drawn[draw] : null;
  // The side to move is this viewer's — or free, and this viewer sits on
  // neither side: they may pick up a piece, and the move they make takes the
  // seat with it. Touching a piece used to take the seat for good (§ 5.80).
  const free = !who[pos.turn] && !myColour && !!me;
  const mine = !over && !!me && (who[pos.turn] === me || free);
  const targets = sel != null && mine ? legal(pos, sel) : [];
  // Black plays from the bottom of the board, as at a real table.
  // Your side at the bottom — and, before you sit, the side still open to
  // you: the moment someone takes White, everyone else sees the board from
  // Black. A watcher in a full room keeps White's view.
  const flip = (who.b === me && who.w !== me) || (!myColour && Boolean(me) && Boolean(who.w) && !who.b);

  // A selection belongs to the position it was made in.
  useEffect(() => setSel(null), [key, over]);
  // A move that lands while the post is open is heard by the player who did
  // not make it; the end, by both.
  // A move made while the post is open: the piece slides from its square to
  // the new one (the rook too, when the king castles); a capture lands with
  // a puff of dust. The piece is drawn on its new square at once and moved
  // back to where it came from for the slide, so nothing waits on the motion.
  const at = (i) => (flip ? 63 - i : i);
  const slide = (f, t, delay = 0) => {
    const cell = document.querySelector(`[data-sq="${t}"]`);
    const hold = cell?.querySelector(".ch-hold");
    if (!hold) return;
    const dc = (at(f) & 7) - (at(t) & 7), dr = (at(f) >> 3) - (at(t) >> 3);
    cell.style.zIndex = "3";
    const time = 220 + Math.min(260, Math.hypot(dc, dr) * 45);
    animate(hold, [{ transform: `translate(${dc * 100}%, ${dr * 100}%)` }, { transform: "translate(0, 0)" }], { duration: time, delay, easing: EASE.inOut, fill: "none" })
      .then(() => { cell.style.zIndex = ""; });
    return time + delay;
  };
  useChanged(log.length, (n, before) => {
    if (n <= before || !last) return;
    const landed = slide(last.f, last.t);
    const piece = pos.b[last.t]?.toLowerCase();
    if (piece === "k" && Math.abs(last.t - last.f) === 2) slide(last.t > last.f ? last.f + 3 : last.f - 4, (last.f + last.t) / 2, 60);
    const previous = replay(moves.slice(0, -1), who).pos;
    if (step(previous, last.f, last.t).cap && landed) {
      setTimeout(() => {
        const board = document.querySelector(".s-board"), cell = document.querySelector(`[data-sq="${last.t}"]`);
        if (!board || !cell) return;
        const b = board.getBoundingClientRect(), c = cell.getBoundingClientRect();
        burst(board, { from: [(c.left + c.width / 2 - b.left) / b.width, (c.top + c.height / 2 - b.top) / b.height], colors: ["#cbd5e1", "#94a3b8", "#f8fafc"], count: 10, spread: 0.1 });
      }, landed - 40);
    }
    if (myColour && last.by !== me) { sound("tap"); haptic("light"); }
  });
  const result = state.resigned ? (state.resigned === "w" ? "b" : "w") : stuck && check ? opp(pos.turn) : stuck || draw ? "draw" : "";
  useChanged(result, (now) => {
    if (now && now !== "draw") setTimeout(() => burst(document.querySelector(".s-scene"), { from: [0.5, 0.45], count: 30 }), 450);
    if (!now || !myColour) return;
    sound(now === myColour ? "win" : now === "draw" ? "pop" : "lose");
    haptic(now === myColour ? "success" : "light");
  });
  // The board turns over once when this phone's side changes: the board
  // spins half a turn while every piece spins back, so they stay upright.
  useChanged(flip ? "black" : "white", () => {
    const board = document.querySelector(".s-board");
    const turn = { duration: 620, easing: EASE.inOut, fill: "none" };
    // Smaller while it turns, so its corners stay inside the post.
    animate(board, [{ transform: "rotate(-180deg) scale(1)" }, { transform: "rotate(-90deg) scale(0.7)" }, { transform: "rotate(0deg) scale(1)" }], turn);
    board?.querySelectorAll(".ch-hold, .ch-coord").forEach((el) => {
      const base = el.classList.contains("ch-file") ? "translateX(-50%) " : el.classList.contains("ch-rank") ? "translateY(-50%) " : "";
      animate(el, [{ transform: `${base}rotate(180deg)` }, { transform: `${base}rotate(0deg)` }], turn);
    });
  });
  const kingSq = check ? kingOf(pos) : -1;
  // «Check» before the name: at the end of a long one it was cut off.
  // The head says what this phone should know: the game's name before
  // anyone sits, «waiting» to the one who sat, who plays which colour to the
  // rest; then whose move it is — a name, never «a colour is free».
  const firstName = (id) => name(id)?.split(" ")[0];
  const alone = Boolean(who.w) !== Boolean(who.b);
  const head = !who.w && !who.b ? w.title
    : who[pos.turn] === me ? w.yourMove
    : alone ? (myColour ? w.waiting : w.plays(firstName(who.w ?? who.b), who.w ? "w" : "b"))
    : myColour ? w.movesN(firstName(who[pos.turn]))
    : w.movesAs(firstName(who[pos.turn]), pos.turn);
  const title = over ?? `${head}${check ? " · " + w.check : ""}`;
  // The line stays while the head says what it said when the write was
  // turned away: a move, a turn or a result coming in takes it off.
  const failedAt = useRef(null);
  const refused = failed && (failedAt.current === null || failedAt.current === title);
  useEffect(() => {
    if (!failed) failedAt.current = null;
    else if (failedAt.current === null) failedAt.current = title;
    else if (failedAt.current !== title) setFailed(false);
  }, [failed, title]);

  // Taking a colour from its button; whoever already sits is told.
  const claim = (c) => {
    const other = who[opp(c)];
    apply({ batch: { ops: [{ setIfAbsent: { path: ["seats", c], value: me } }, stamp] } }, summary({ line: every((w) => w.sat(c)), ...(other && other !== me ? { mention: [other] } : {}) }));
    sound("tap");
    haptic("light");
  };
  const tap = (i) => {
    if (targets.includes(i)) {
      const item = { id: Math.random().toString(36).slice(2, 8), f: sel, t: i, by: me };
      const after = replay([...moves, item], { ...who, [pos.turn]: who[pos.turn] ?? me });
      const n = after.pos, stuck = !hasMoves(n), mate = stuck && inCheck(n);
      const line = every((w) => (stuck ? (mate ? w.mate(n.turn) : w.stalemate)
        : after.draw ? w.drawn[after.draw] : `${sq(sel)}–${sq(i)} · ${w.turn(n.turn)}`));
      // «Your move» to the side now to move — or, when this move ends the
      // game, how it ended; a free seat's only possible player is challenged.
      const other = who[n.turn];
      const told = stuck || after.draw ? { result: other !== me ? other : undefined } : seats.ping(n.turn);
      // The seat and the move in ONE action: the move cannot arrive without
      // its player, nor the seat without the move that took it.
      const ops = who[pos.turn] ? [] : [{ setIfAbsent: { path: ["seats", pos.turn], value: me } }];
      ops.push({ listAppend: { path: "moves", item } });
      apply({ batch: { ops: [stamp, ...ops] } }, summary({ line, ...told }));
      sound(step(pos, sel, i).cap ? "pop" : "tap"); haptic("light"); setSel(null);
      return;
    }
    setSel(mine && side(pos.b[i]) === pos.turn && i !== sel ? i : null);
  };
  const resign = () => {
    const other = who[opp(myColour)];
    apply({ setIfAbsent: { path: "resigned", value: myColour } },
      summary({ line: every((w) => w.resigned(myColour)), result: other !== me ? other : undefined }));
  };
  // A new game, from a player; White, who opens it, is called.
  const cleared = [{ set: { path: "moves", value: [] } }, { del: { path: "resigned" } }];
  const reset = () => apply({ batch: { ops: [...cleared, stamp] } },
    summary({ line: every((w) => w.fresh), ...seats.ping("w") }));

  const clear = () => apply({ batch: { ops: [...cleared, stamp] } });
  // The seat and the game in one action: moves are their players'.
  const freeSeat = (seat, said) => apply({ batch: { ops: [{ del: { path: ["seats", seat] } }, ...cleared, stamp] } }, said);

  const pairs = [];
  for (let k = 0; k < log.length; k += 2) pairs.push(`${k / 2 + 1}. ${log[k]}${log[k + 1] ? " " + log[k + 1] : ""}`);

  // A walnut table (§ 5.76): cream and brown squares, the last move in the
  // brass of the scene, filled pieces with an edge that reads on both colours
  // — drawn UNDER the fill: a 1 px stroke over it filled the fine inner lines
  // of the white king and rooks, and they read as black pieces (§ 5.80). A
  // square a piece may take is ringed; a dot on a piece was lost on black.
  const winner = result === "w" || result === "b" ? result : null;
  const chip = (c) => (
    // The king says the colour; the chip holds the name, whole, and says
    // the colour aloud — a name and a colour word cut each other off.
    <span role="img" aria-label={`${who[c] === me ? w.You : firstName(who[c])} · ${w.side[c]}`} className={`ch-chip${winner === c ? " ch-chip--won" : !over && !alone && pos.turn === c ? " ch-chip--on" : ""}`}>
      <Piece c={c === "w" ? "K" : "k"} />
      <b aria-hidden="true">{who[c] === me ? w.You : firstName(who[c])}</b>
    </span>
  );
  // An empty seat is an invitation: a button to take it, or — on the phone
  // of the one already sitting — a quiet «waiting».
  const seatButton = (c) => (
    <Button key={c} variant="secondary" onPress={() => claim(c)}>
      <span className="ch-btn" aria-hidden="true"><Piece c={c === "w" ? "P" : "p"} />{c === "w" ? w.white : w.black}</span><span className="ch-sr">{c === "w" ? w.playWhite : w.playBlack}</span>
    </Button>
  );
  const seat = (c) => (who[c] ? chip(c) : myColour || !me ? <span key={c} className="ch-chip ch-chip--wait"><b>{w.waitChip}</b></span> : seatButton(c));
  const order = flip ? [...pos.b.keys()].reverse() : [...pos.b.keys()];
  return (
    <Scene theme="board" bg="radial-gradient(120% 90% at 50% 0%, #334155, #0f172a 75%)">
      <style>{CSS}</style>
      <Stack>
        <div style={{ paddingRight: 34, minWidth: 0 }}>
          <Titled line={refused ? w.failed : null}>{title}</Titled>
        </div>
        <Board cols={8} style={{ borderRadius: 4, overflow: "visible", boxShadow: "0 0 0 14px #1e293b, 0 0 0 15px #475569, 0 14px 26px rgb(0 0 0 / 0.45)", margin: "16px" }}>
          {order.map((i, v) => {
            const c = pos.b[i];
            const dark = ((i >> 3) + (i & 7)) % 2 === 1, s = side(c);
            const lastSq = last && (i === last.f || i === last.t);
            const target = targets.includes(i);
            return (
              <div
                key={i}
                data-sq={i}
                role="gridcell"
                aria-label={s ? `${sq(i)}, ${w.piece[c.toLowerCase()]}, ${s === "w" ? w.white : w.black}` : sq(i)}
                onClick={() => tap(i)}
                className="ch-sq"
                style={{ background: dark ? DARK : LIGHT }}
              >
                {(lastSq || i === sel) && <span className="ch-tint" style={{ background: i === sel ? "rgb(231 181 106 / 0.75)" : "rgb(250 204 21 / 0.38)" }} />}
                {i === kingSq && <span className="ch-tint" style={{ background: "radial-gradient(circle, #ef4444 0 30%, rgb(239 68 68 / 0.5) 55%, transparent 75%)" }} />}
                {v >= 56 && <span className="ch-coord ch-file">{sq(i)[0]}</span>}
                {v % 8 === 0 && <span className="ch-coord ch-rank">{sq(i)[1]}</span>}
                {s && <span className="ch-hold"><Piece c={c} /></span>}
                {target && (s ? <span className="ch-ring" /> : <span className="ch-dot" />)}
              </div>
            );
          })}
        </Board>
        <div className="ch-foot">
          {seat("w")}
          {seat("b")}
        </div>
        <Only in="expanded">
          {/* The moves in a strip, not a share of the screen: as a Fill it
              took half the height and the board shrank to 266 of 402 px. */}
          <Fill scroll style={{ flex: "0 1 auto", maxHeight: 132 }}>
            <Text variant="body">
              {pairs.length ? pairs.map((pair) => <span key={pair} style={{ display: "inline-block", marginRight: 14 }}>{pair}</span>) : w.noMoves}
            </Text>
          </Fill>
          <Row between>
            <Meta>{w.moves(Math.ceil(log.length / 2))}</Meta>
            {over
              ? <Button variant="secondary" onPress={reset}>{w.newGame}</Button>
              : <Button variant="secondary" disabled={!myColour} onPress={resign}>{w.resign}</Button>}
          </Row>
          <FreeSeat w={w} seats={seats} members={members} seat={over ? undefined : pos.turn} now={now} at={Number(state.at) || 0} onFree={freeSeat} />
          <SeatTools w={w} seats={seats} members={members} free={!who.w ? "w" : !who.b ? "b" : undefined} live={log.length > 0 && !over} onLeave={clear} wrote={wrote} />
        </Only>
      </Stack>
    </Scene>
  );
}
