import { useMemo, useState, useEffect, useRef } from "react";
import { animate, burst, EASE } from "@spiral/play";
import { Spiral, useSharedState, useRoomMembers, useNow, useSeats, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Row, Stack, Board, Meta, Only } from "@spiral/ui";

const COLS = 7;
const ROWS = 6;

const IDLE_MS = 24 * 60 * 60_000; // a day without a move: see FreeSeat

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  // `by` is the side as what one plays WITH: «грає червоними», like «грати білими».
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    column: (n, s) => `Стовпець ${n}: ${s}`, hole: "порожньо",
    giveUp: "Звільнити місце", freeSeat: (n) => `Звільнити місце: ${n}`, freed: (b) => `звільнено місце: ${b}`, sure: "Точно? Партія закінчиться", left: "місце звільнено", call: (n) => `Покликати: ${n}`, called: (b) => `запрошення до гри: ${b}`,
    title: "Чотири в ряд", waiting: "Чекаємо суперника…", waitChip: "Чекаємо…", yourMove: "Ваш хід", movesN: (n) => `Ходить ${n}`, movesAs: (n, s) => `Ходить ${n} (${s})`, plays: (n, s) => `${n} грає ${s}`, sat: (s) => `у грі · ${s}`, playAs: (s) => `Грати ${s}`, You: "Ви",
    R: "червоні", Y: "жовті", by: { R: "червоними", Y: "жовтими" }, turn: (s) => `Хід: ${s}`, free: "місце вільне",
    won: (s) => `${s} перемагають`, draw: "Нічия",
    chip: (n, s, won) => `${n} · ${s}${won ? " · перемога" : ""}`,
    moved: (s, c) => `${s} — стовпчик ${c}`,
    newGame: "Нова гра", fresh: "Нова гра · хід червоних", mine: (s) => `Ви граєте ${s}`,
    take: (s) => `Торкніться стовпчика — граєте ${s}`, watch: "Двоє грають, решта дивиться",
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    column: (n, s) => `Столбец ${n}: ${s}`, hole: "пусто",
    giveUp: "Освободить место", freeSeat: (n) => `Освободить место: ${n}`, freed: (b) => `освобождено место: ${b}`, sure: "Точно? Партия закончится", left: "место освобождено", call: (n) => `Позвать: ${n}`, called: (b) => `приглашение в игру: ${b}`,
    title: "Четыре в ряд", waiting: "Ждём соперника…", waitChip: "Ждём…", yourMove: "Ваш ход", movesN: (n) => `Ходит ${n}`, movesAs: (n, s) => `Ходит ${n} (${s})`, plays: (n, s) => `${n} играет ${s}`, sat: (s) => `в игре · ${s}`, playAs: (s) => `Играть ${s}`, You: "Вы",
    R: "красные", Y: "жёлтые", by: { R: "красными", Y: "жёлтыми" }, turn: (s) => `Ход: ${s}`, free: "место свободно",
    won: (s) => `${s} побеждают`, draw: "Ничья",
    chip: (n, s, won) => `${n} · ${s}${won ? " · победа" : ""}`,
    moved: (s, c) => `${s} — столбец ${c}`,
    newGame: "Новая игра", fresh: "Новая игра · ход красных", mine: (s) => `Вы играете ${s}`,
    take: (s) => `Коснитесь столбца — играете ${s}`, watch: "Двое играют, остальные смотрят",
  },
  en: {
    failed: "Couldn't save that — try again",
    column: (n, s) => `Column ${n}: ${s}`, hole: "empty",
    giveUp: "Give up seat", freeSeat: (n) => `Free ${n}'s seat`, freed: (b) => `freed ${b}'s seat`, sure: "Sure? This ends the game", left: "gave up the seat", call: (n) => `Invite ${n}`, called: (b) => `invited ${b} to play`,
    title: "Four in a row", waiting: "Waiting for an opponent…", waitChip: "Waiting…", yourMove: "Your move", movesN: (n) => `${n} to move`, movesAs: (n, s) => `${n} to move (${s})`, plays: (n, s) => `${n} plays ${s}`, sat: (s) => `joined as ${s}`, playAs: (s) => `Play ${s}`, You: "You",
    R: "Red", Y: "Yellow", by: { R: "Red", Y: "Yellow" }, turn: (s) => `${s} to move`, free: "seat open",
    won: (s) => `${s} wins`, draw: "Draw",
    chip: (n, s, won) => `${n} · ${s}${won ? " · wins" : ""}`,
    moved: (s, c) => `${s} — column ${c}`,
    newGame: "New game", fresh: "New game · Red to move", mine: (s) => `You play ${s}`,
    take: (s) => `Tap a column to play ${s}`, watch: "Two play, the rest watch",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
// A side's name as a button says it: «Світлі», not «світлі».
const up = (x) => (x ? x.charAt(0).toUpperCase() + x.slice(1) : x);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));

// The board from the moves: a list of columns, red first. A move into a full
// column is not a move — nor one made by anyone but the player whose turn it
// is (§ 5.80): two people taking one side at once could both have dropped a
// disc, and a spectator's tap in the moment before the state arrived could
// play for whoever was to move.
const replay = (moves, who) => {
  const cells = Array(COLS * ROWS).fill("");
  let turn = "R", last = -1;
  for (const m of moves) {
    const c = m?.c;
    if (!Number.isInteger(c) || c < 0 || c >= COLS) continue;
    if (m.by !== who[turn]) continue;
    let r = ROWS - 1;
    while (r >= 0 && cells[r * COLS + c]) r -= 1;
    if (r < 0) continue;
    cells[r * COLS + c] = turn;
    last = r * COLS + c;
    turn = turn === "R" ? "Y" : "R";
  }
  return { cells, turn, last };
};

const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
const winnerOf = (cells) => {
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const s = cells[r * COLS + c];
      if (!s) continue;
      for (const [dr, dc] of DIRS) {
        const line = [0, 1, 2, 3].map((k) => [r + dr * k, c + dc * k]);
        if (line.every(([rr, cc]) => rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS && cells[rr * COLS + cc] === s)) {
          return { side: s, line: line.map(([rr, cc]) => rr * COLS + cc) };
        }
      }
    }
  }
  return null;
};

// The toy's checkers: glossy plastic, an embossed inner ring.
const DISC = { R: "radial-gradient(circle at 34% 28%, #fda4a4, #ef4444 34%, #c81e1e 66%, #991b1b)", Y: "radial-gradient(circle at 34% 28%, #fef3a0, #facc15 34%, #e0a90a 66%, #b7860b)" };
const INK = { R: "#ef4444", Y: "#facc15" };

// The look: the real toy on a wooden table in a warm room lit from a
// window. The blue frame is a CUT-OUT layer: its holes are masked away, so
// an empty hole shows the room behind the board, and a disc falls behind
// the frame into its hole and bounces once on the one below.
const ROOM = [
  "radial-gradient(70% 55% at 18% 8%, rgb(255 251 235 / 0.95), transparent 70%)",
  "linear-gradient(180deg, transparent 76%, #b9845a 76%, #a06b44 84%, #8a5a37)",
  "repeating-linear-gradient(90deg, transparent 0 36px, rgb(90 50 20 / 0.05) 36px 38px)",
  "linear-gradient(180deg, #f6e6cf, #ecd3b3 76%)",
].join(", ");
const HOLE = `radial-gradient(circle closest-side, transparent 78%, #000 80.5%) 0 0 / calc(100% / ${7}) calc(100% / ${6})`;
// A piece never takes a tap; the square under the finger does. A piece
// still sliding from the last move lies over another square for a moment.
const CSS = `
.fr-cell { position: relative; cursor: pointer; overflow: visible !important; z-index: 1; }
.fr-cell:first-child { z-index: 2; }
.fr-over { position: absolute; left: 0; top: 0; width: calc(7 * 100%); height: calc(6 * 100%); pointer-events: none; display: block; }
.fr-disc { pointer-events: none; position: relative; width: 80%; height: 80%; border-radius: 50%; box-shadow: inset 0 -0.07em 0.04em rgb(0 0 0 / 0.25), inset 0 0.05em 0.03em rgb(255 255 255 / 0.45), 0 0.04em 0.08em rgb(0 0 0 / 0.3); transition: filter 0.4s var(--s-ease-out); }
.fr-disc::after { content: ""; position: absolute; inset: 20%; border-radius: 50%; box-shadow: inset 0 0.05em 0.04em rgb(0 0 0 / 0.28), 0 0.04em 0.02em rgb(255 255 255 / 0.4); }
.fr-disc::before { content: ""; position: absolute; left: 18%; top: 12%; width: 36%; height: 20%; border-radius: 50%; background: rgb(255 255 255 / 0.55); filter: blur(0.04em); transform: rotate(-24deg); }
.fr-disc--last { box-shadow: 0 0 0 0.07em rgb(255 255 255 / 0.95), 0 0 0.45em 0.08em rgb(255 255 255 / 0.75), inset 0 -0.07em 0.04em rgb(0 0 0 / 0.25), inset 0 0.05em 0.03em rgb(255 255 255 / 0.45); }
.fr-won .fr-disc:not(.fr-disc--win) { filter: brightness(0.62) saturate(0.55); }
.fr-frame { position: absolute; inset: 0; z-index: 2; pointer-events: none;
  background: radial-gradient(120% 70% at 30% 0%, rgb(255 255 255 / 0.35), transparent 55%), linear-gradient(180deg, #3b82f6, #1d4ed8 70%, #1e40af);
  -webkit-mask: ${HOLE}; mask: ${HOLE}; }
.fr-rims { position: absolute; inset: 0; z-index: 2; pointer-events: none; background: radial-gradient(circle closest-side, transparent 76%, rgb(15 23 80 / 0.45) 78.5%, rgb(255 255 255 / 0.25) 81%, transparent 83%) 0 0 / calc(100% / ${7}) calc(100% / ${6}); }
.fr-rim { position: absolute; inset: -7px; z-index: 2; pointer-events: none; border-radius: 13px; border: 7px solid #2563eb; box-shadow: inset 0 0 0 1px rgb(30 64 175 / 0.6), 0 1px 0 1px rgb(255 255 255 / 0.25) inset, 0 4px 0 #1e40af, 0 10px 18px rgb(80 50 20 / 0.35); background: transparent; }
.fr-rim::before { content: ""; position: absolute; left: -7px; right: -7px; top: -7px; height: 3px; border-radius: 13px 13px 0 0; background: rgb(255 255 255 / 0.45); }
.fr-foot-l, .fr-foot-r { position: absolute; bottom: -17px; width: 18%; height: 12px; z-index: 1; background: linear-gradient(180deg, #2563eb, #1e3a8a); clip-path: polygon(18% 0, 82% 0, 100% 100%, 0 100%); border-radius: 2px; }
.fr-foot-l { left: 4%; } .fr-foot-r { right: 4%; }
.fr-aim { position: absolute; top: calc(-100% / 6 - 9px); width: calc(100% / 7); height: calc(100% / 6); display: flex; align-items: center; justify-content: center; z-index: 3; pointer-events: none; transition: transform 0.18s var(--s-ease-out); }
.fr-aim .fr-disc { animation: fr-hover 1.1s var(--s-ease-in-out) infinite alternate; }
@keyframes fr-hover { from { transform: translateY(-6%); } to { transform: translateY(6%); } }
.fr-line { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 4; pointer-events: none; overflow: visible; }
.fr-line line { stroke-linecap: round; }
.fr-foot { display: flex; align-items: center; gap: 8px; min-height: 40px; }
.fr-chip { flex: 0 1 auto; min-width: 0; max-width: 36%; overflow: hidden; display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px 4px 4px; border-radius: 999px; background: rgb(255 255 255 / 0.55); font-size: clamp(12px, 4cqmin, 15px); font-weight: 700; color: var(--s-fg); opacity: 0.66; transition: opacity 0.3s var(--s-ease-out), background 0.3s var(--s-ease-out), box-shadow 0.3s var(--s-ease-out); }
.fr-chip b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fr-chip--on { opacity: 1; background: #ffffff; box-shadow: 0 0 0 2px var(--ink), 0 4px 10px rgb(30 27 75 / 0.18); }
.fr-chip--won { opacity: 1; background: #ffffff; box-shadow: 0 0 0 2.5px #f59e0b, 0 0 14px rgb(245 158 11 / 0.6); }
.fr-dot { flex: none; width: 1.5em; height: 1.5em; border-radius: 50%; box-shadow: inset 0 0 0 0.16em rgb(0 0 0 / 0.14); }
.fr-mid { flex: 1 1 0; min-width: 0; display: flex; justify-content: center; text-align: center; }
.fr-foot .fr-mid .s-button { white-space: nowrap; flex: none; max-width: none; }
.fr-mid .s-meta { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; text-align: center; line-height: 1.2; font-size: clamp(11px, 3.7cqmin, 14px); }
.fr-chip--wait { opacity: 0.8; background: transparent; box-shadow: none; outline: 1.5px dashed rgb(30 27 75 / 0.35); outline-offset: -1.5px; padding: 4px 12px; animation: fr-wait 1.8s var(--s-ease-in-out) infinite alternate; }
@keyframes fr-wait { from { opacity: 0.45; } to { opacity: 0.9; } }
.fr-foot .s-button { flex: 1 1 0; min-width: 0; max-width: 62%; padding: 0 7px; font-size: clamp(12px, 4cqmin, 15px); }
.fr-mid:empty { display: none; }
.fr-chip + .fr-mid:empty + .s-button { flex: 0 1 auto; }
.fr-btn { display: inline-flex; align-items: center; gap: 6px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fr-btn .fr-dot { width: 1.2em; height: 1.2em; }
@media (prefers-reduced-motion: reduce) { .fr-chip, .fr-aim, .fr-disc { transition: none; } .fr-chip--wait, .fr-aim .fr-disc { animation: none; } }
.fr-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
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
  const now = useNow(60_000);
  // When the game last moved: what `FreeSeat` counts from.
  const stamp = { set: { path: "at", value: now ?? 0 } };
  const seats = useSeats(["R", "Y"]);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const moves = Array.isArray(state.moves) ? state.moves : [];
  const key = JSON.stringify([moves, seats.who]);
  const { cells, turn, last } = useMemo(() => replay(moves, seats.who), [key]);
  const win = winnerOf(cells);
  const full = cells.every(Boolean);
  const over = Boolean(win || full);
  const mine = seats.mine;
  // A disc that lands while the post is open falls into place (never again
  // on opening); whoever did not drop it hears it; the end is heard on both.
  const count = cells.filter(Boolean).length;
  const discAt = (i) => document.querySelectorAll(".fr-cell")[i]?.querySelector(".fr-disc");
  // The fall: gathering speed from above the frame to the hole, then one
  // small bounce. A hole is 1/0.8 of a disc, so a row is 125 % of the disc.
  const fall = (i) => {
    const row = Math.floor(i / COLS);
    const from = -(row + 1) * 125 - 45;
    return animate(discAt(i), [
      { transform: `translateY(${from}%)`, easing: "cubic-bezier(0.55, 0, 1, 0.45)" },
      { transform: "translateY(0)", offset: 0.74, easing: EASE.out },
      { transform: "translateY(-14%)", offset: 0.87, easing: "cubic-bezier(0.55, 0, 1, 0.45)" },
      { transform: "translateY(0)" },
    ], { duration: 360 + row * 55, easing: "linear", fill: "none" });
  };
  useChanged(count, (n, before) => {
    if (n <= before) return;
    fall(last);
    if (mine && cells[last] !== mine) { sound("pop"); haptic("light"); }
  });
  useChanged(win ? win.side : full ? "draw" : "", (now) => {
    if (win) {
      // After the disc that made it has landed: the four pulse in turn.
      const landed = 360 + Math.floor(last / COLS) * 55;
      win.line.forEach((i, k) => animate(discAt(i), [{ transform: "scale(1)" }, { transform: "scale(1.16)" }, { transform: "scale(1)" }], { duration: 420, delay: landed + k * 90, easing: EASE.out, fill: "none" }));
      document.querySelectorAll(".fr-line line").forEach((l) => animate(l, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 380, delay: landed + 120, easing: EASE.out }));
      const ink = win.side === "R" ? ["#ef4444", "#fca5a5", "#ffffff"] : ["#facc15", "#fde68a", "#ffffff"];
      setTimeout(() => burst(document.querySelector(".s-scene"), { from: [0.5, 0.45], count: 30, colors: ink }), landed + 380);
    }
    if (!now || !mine) return;
    sound(now === mine ? "win" : now === "draw" ? "pop" : "lose");
    haptic(now === mine ? "success" : "light");
  });

  // The head: the game's name before anyone sits; «waiting» to the one who
  // sat, who plays which colour to the rest; then whose move — a name.
  const firstOf = (side) => (seats.who[side] === me ? w.You : seats.name(side)?.split(" ")[0]);
  const alone = Boolean(seats.who.R) !== Boolean(seats.who.Y);
  const sat = seats.who.R ? "R" : "Y";
  // A win names the colour only: the winner's chip below glows with the name,
  // and colour plus a long name cut the head at row width (dev walk 2026-11-13).
  const title = win ? w.won(w[win.side])
    : full ? w.draw
    : !seats.who.R && !seats.who.Y ? w.title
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

  // AIMING: a disc in the mover's colour hovers over the column under the
  // finger or pointer, on the mover's phone only; it leaves on the drop.
  const canDrop = !over && (seats.who[turn] === me || (!mine && !seats.who[turn]));
  const [aim, setAim] = useState(3);
  const aimAt = (c) => { if (c !== aim) setAim(c); };

  const drop = (c) => {
    if (over) return;
    // The first to touch the board takes the side to move — in the same
    // action as the disc, so the disc cannot arrive without its player — and
    // the rest watch.
    const ops = [];
    if (!mine) {
      if (seats.who[turn]) return;
      ops.push({ setIfAbsent: { path: ["seats", turn], value: me } });
    } else if (seats.who[turn] !== me) {
      return;
    }
    let r = ROWS - 1;
    while (r >= 0 && cells[r * COLS + c]) r -= 1;
    if (r < 0) return;
    const next = cells.slice();
    next[r * COLS + c] = turn;
    const result = winnerOf(next);
    const ended = Boolean(result) || next.every(Boolean);
    const other = turn === "R" ? "Y" : "R";
    const line = every((w) => (result ? w.won(w[turn]) : ended ? w.draw : w.moved(w[turn], c + 1)));
    const told = ended ? { result: seats.who[other] !== me ? seats.who[other] : undefined } : seats.ping(other);
    ops.push({ listAppend: { path: "moves", item: { id: Math.random().toString(36).slice(2, 8), c, by: me } } });
    apply({ batch: { ops: [stamp, ...ops] } }, summary({ line, ...told }));
    sound("pop");
    haptic("light");
  };

  const cleared = [{ set: { path: "moves", value: [] } }];
  const reset = () => {
    apply({ batch: { ops: [...cleared, stamp] } }, summary({ line: every((w) => w.fresh), ...seats.ping("R") }));
    sound("pop");
  };

  const clear = () => apply({ batch: { ops: [...cleared, stamp] } });
  // The seat and the game in one action: moves are their players'.
  const freeSeat = (seat, said) => apply({ batch: { ops: [{ del: { path: ["seats", seat] } }, ...cleared, stamp] } }, said);

  const chip = (side) => {
    const on = !over && !alone && turn === side;
    const won = win?.side === side;
    return (
      // The disc and the glow say the colour and the win only to the eye; the
      // label says them aloud, since the win head names the colour alone.
      <span key={side} role="img" aria-label={w.chip(firstOf(side), w[side], won)} className={`fr-chip${won ? " fr-chip--won" : on ? " fr-chip--on" : ""}`} style={{ "--ink": INK[side] }}>
        <span className="fr-dot" style={{ background: DISC[side] }} />
        <b aria-hidden="true">{firstOf(side)}</b>
      </span>
    );
  };
  // An empty seat is an invitation: a button to take it, or — on the phone
  // of the one already sitting — a quiet «waiting».
  const sit = (side) => {
    const other = seats.who[side === "R" ? "Y" : "R"];
    wrote(seats.sit(side, summary({ line: every((w) => w.sat(w[side])), ...(other && other !== me ? { mention: [other] } : {}) })));
    sound("tap");
    haptic("light");
  };
  const seat = (side) => (seats.who[side] ? chip(side)
    : mine || !me ? <span key={side} className="fr-chip fr-chip--wait"><b>{w.waitChip}</b></span>
    : <Button key={side} variant="secondary" onPress={() => sit(side)}><span className="fr-btn" aria-hidden="true"><span className="fr-dot" style={{ background: DISC[side] }} />{up(w[side])}</span><span className="fr-sr">{w.playAs(w.by[side])}</span></Button>);
  const inviting = !over && !seats.full && !mine;
  return (
    <Scene theme="sky" bg={ROOM} className={win ? "fr-won" : undefined}>
      <style>{CSS}</style>
      <Stack>
        <Titled line={refused ? w.failed : null} style={{ paddingRight: 34 }}>{title.charAt(0).toUpperCase() + title.slice(1)}</Titled>
        <Board cols={COLS} rows={ROWS} style={{ position: "relative", overflow: "visible", background: "transparent", borderRadius: 6, margin: "clamp(26px, 9cqmin, 44px) 10px 20px" }}>
          {cells.map((s, i) => {
            const onLine = win?.line.includes(i);
            return (
              <div key={i} role="gridcell" className="fr-cell" aria-label={w.column((i % COLS) + 1, s ? w[s] : w.hole)} onClick={() => drop(i % COLS)} onPointerEnter={() => aimAt(i % COLS)} onPointerDown={() => aimAt(i % COLS)}>
                {s && <div className={`fr-disc${onLine ? " fr-disc--win" : i === last && !over ? " fr-disc--last" : ""}`} style={{ background: DISC[s] }} />}
                {/* The frame, its rims and feet, the aiming disc and the win
                    line: laid from the first hole over the whole board, so the
                    board holds its 42 holes only. */}
                {i === 0 && (
                  <div className="fr-over" aria-hidden="true">
                <div className="fr-rims" aria-hidden="true" />
                <div className="fr-frame" aria-hidden="true" />
                <div className="fr-rim" aria-hidden="true" />
                <div className="fr-foot-l" aria-hidden="true" />
                <div className="fr-foot-r" aria-hidden="true" />
                {canDrop && (
                  <div className="fr-aim" aria-hidden="true" style={{ left: `${(aim * 100) / COLS}%` }}>
                    <div className="fr-disc" style={{ background: DISC[turn] }} />
                  </div>
                )}
                {win && (
                  <svg className="fr-line" viewBox={`0 0 ${COLS} ${ROWS}`} preserveAspectRatio="none" aria-hidden="true">
                    {[["rgb(255 255 255 / 0.45)", 0.42], ["#ffffff", 0.16]].map(([color, width]) => (
                      <line key={color} x1={(win.line[0] % COLS) + 0.5} y1={Math.floor(win.line[0] / COLS) + 0.5} x2={(win.line[3] % COLS) + 0.5} y2={Math.floor(win.line[3] / COLS) + 0.5} pathLength="1" strokeDasharray="1" style={{ stroke: color, strokeWidth: width, filter: `drop-shadow(0 0 0.15px ${INK[win.side]})` }} />
                    ))}
                  </svg>
                )}
                  </div>
                )}
              </div>
            );
          })}
        </Board>
        <div className="fr-foot">
          {seat("R")}
          <div className="fr-mid">
            {over ? <Button onPress={reset}>{w.newGame}</Button> : !inviting && seats.full && !mine ? <Meta>{w.watch}</Meta> : null}
          </div>
          {seat("Y")}
        </div>
        <Only in="expanded">
          <FreeSeat w={w} seats={seats} members={members} seat={over ? undefined : turn} now={now} at={Number(state.at) || 0} onFree={freeSeat} />
          <SeatTools w={w} seats={seats} members={members} free={!seats.who.R ? "R" : !seats.who.Y ? "Y" : undefined} live={count > 0 && !over} onLeave={clear} wrote={wrote} />
        </Only>
      </Stack>
    </Scene>
  );
}
