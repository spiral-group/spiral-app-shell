import { useMemo, useState, useEffect, useRef } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useSeats, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Row, Stack, Board, Meta, Only } from "@spiral/ui";
import { animate, burst, EASE } from "@spiral/play";

const N = 8;

const IDLE_MS = 24 * 60 * 60_000; // a day without a move: see FreeSeat

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    giveUp: "Звільнити місце", freeSeat: (n) => `Звільнити місце: ${n}`, freed: (b) => `звільнено місце: ${b}`, sure: "Точно? Партія закінчиться", left: "місце звільнено", call: (n) => `Покликати: ${n}`, called: (b) => `запрошення до гри: ${b}`,
    title: "Сонце й місяць", waiting: "Чекаємо суперника…", waitChip: "Чекаємо…", yourMove: "Ваш хід", movesN: (n) => `Ходить ${n}`, movesAs: (n, s) => `Ходить ${n} (${s})`, plays: (n, s) => `${n} грає ${s}`, sat: (s) => `у грі · ${s}`, playAs: (s) => `Грати ${s}`, You: "Ви",
    S: "сонце", M: "місяць", by: { S: "сонцем", M: "місяцем" }, turn: (s) => `Хід: ${s}`, free: "місце вільне", you: "ви", won: (s, n, a, b) => `Перемагає ${s}${n ? " · " + n : ""} · ${a}:${b}`, draw: (a, b) => `Нічия · ${a}:${b}`,
    moved: (s, c) => `${s} · ${c}`, newGame: "Нова гра", fresh: "Нова гра · хід сонця", mine: (s) => `Ви граєте ${s}`, take: (s) => `Торкніться крапки — граєте ${s}`, watch: "Двоє грають, решта дивиться",
    passed: (s) => `Ходів нема: ${s} пропускає`, sq: (c, s) => `${c}: ${s}`, can: "можна ходити", empty: "порожньо", rules: "Поставте диск так, щоб затиснути чужі між своїми: вони перевернуться. Більше дисків — перемога",
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    giveUp: "Освободить место", freeSeat: (n) => `Освободить место: ${n}`, freed: (b) => `освобождено место: ${b}`, sure: "Точно? Партия закончится", left: "место освобождено", call: (n) => `Позвать: ${n}`, called: (b) => `приглашение в игру: ${b}`,
    title: "Солнце и луна", waiting: "Ждём соперника…", waitChip: "Ждём…", yourMove: "Ваш ход", movesN: (n) => `Ходит ${n}`, movesAs: (n, s) => `Ходит ${n} (${s})`, plays: (n, s) => `${n} играет ${s}`, sat: (s) => `в игре · ${s}`, playAs: (s) => `Играть ${s}`, You: "Вы",
    S: "солнце", M: "луна", by: { S: "солнцем", M: "луной" }, turn: (s) => `Ход: ${s}`, free: "место свободно", you: "вы", won: (s, n, a, b) => `Побеждает ${s}${n ? " · " + n : ""} · ${a}:${b}`, draw: (a, b) => `Ничья · ${a}:${b}`,
    moved: (s, c) => `${s} · ${c}`, newGame: "Новая игра", fresh: "Новая игра · ход солнца", mine: (s) => `Вы играете ${s}`, take: (s) => `Коснитесь точки — играете ${s}`, watch: "Двое играют, остальные смотрят",
    passed: (s) => `Ходов нет: ${s} пропускает`, sq: (c, s) => `${c}: ${s}`, can: "можно ходить", empty: "пусто", rules: "Поставьте диск так, чтобы зажать чужие между своими: они перевернутся. Больше дисков — победа",
  },
  en: {
    failed: "Couldn't save that — try again",
    giveUp: "Give up seat", freeSeat: (n) => `Free ${n}'s seat`, freed: (b) => `freed ${b}'s seat`, sure: "Sure? This ends the game", left: "gave up the seat", call: (n) => `Invite ${n}`, called: (b) => `invited ${b} to play`,
    title: "Sun and moon", waiting: "Waiting for an opponent…", waitChip: "Waiting…", yourMove: "Your move", movesN: (n) => `${n} to move`, movesAs: (n, s) => `${n} to move (${s})`, plays: (n, s) => `${n} plays ${s}`, sat: (s) => `joined as ${s}`, playAs: (s) => `Play ${s}`, You: "You",
    S: "Sun", M: "Moon", by: { S: "Sun", M: "Moon" }, turn: (s) => `${s} to move`, free: "seat open", you: "you", won: (s, n, a, b) => `${s} wins${n ? " · " + n : ""} · ${a}:${b}`, draw: (a, b) => `Draw · ${a}:${b}`,
    moved: (s, c) => `${s} · ${c}`, newGame: "New game", fresh: "New game · Sun to move", mine: (s) => `You play ${s}`, take: (s) => `Tap a dot to play ${s}`, watch: "Two play, the rest watch",
    passed: (s) => `No move: ${s} passes`, sq: (c, s) => `${c}: ${s}`, can: "can play here", empty: "empty", rules: "Place a disc so the other side is trapped between yours, and those turn over. Most discs wins",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
// A side's name as a button says it: «Світлі», not «світлі».
const up = (x) => (x ? x.charAt(0).toUpperCase() + x.slice(1) : x);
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

// The look: dusk over a dark glass board. A sun is a gold disc ringed with
// rays, a moon a pale disc with a crescent shadow and two craters; a disc
// that is turned over spins on its edge, one after another outwards from
// the disc just placed.
const SUN = "radial-gradient(circle at 42% 38%, #fffbe0 0 16%, #fde047 34%, #f59e0b 62%, #b45309 64%, transparent 66%), repeating-conic-gradient(from 0deg, #fbbf24 0 12deg, #f59e0b 12deg 30deg)";
const MOON = "radial-gradient(circle at 34% 64%, rgb(71 85 105 / 0.45) 0 7%, transparent 8%), radial-gradient(circle at 58% 30%, rgb(71 85 105 / 0.35) 0 5%, transparent 6%), radial-gradient(circle at 72% 36%, rgb(15 23 42 / 0.55) 0 44%, transparent 46%), radial-gradient(circle at 40% 40%, #f1f5f9, #c7d2fe 72%)";
// A piece never takes a tap; the square under the finger does. A piece
// still sliding from the last move lies over another square for a moment.
const CSS = `
.sm2-cell { position: relative; border-radius: 5px; background: linear-gradient(180deg, rgb(255 255 255 / 0.08), rgb(255 255 255 / 0.03)); box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.08); overflow: visible !important; }
.sm2-cell--last { background: linear-gradient(180deg, rgb(253 224 71 / 0.22), rgb(253 224 71 / 0.08)); }
.sm2-disc { pointer-events: none; position: relative; width: 80%; height: 80%; border-radius: 50%; }
.sm2-S { background: ${SUN}; box-shadow: 0 0 0.35em rgb(251 191 36 / 0.65), 0 0.1em 0.15em rgb(0 0 0 / 0.4); }
.sm2-M { background: ${MOON}; box-shadow: 0 0 0.3em rgb(199 210 254 / 0.45), 0 0.1em 0.15em rgb(0 0 0 / 0.4); }
.sm2-old { position: absolute; inset: 0; border-radius: 50%; }
.sm2-dot { width: 30%; height: 30%; border-radius: 50%; background: rgb(255 255 255 / 0.5); box-shadow: 0 0 0 0.12em rgb(255 255 255 / 0.15); cursor: pointer; animation: sm2-breathe 1.6s var(--s-ease-in-out) infinite alternate; }
@keyframes sm2-breathe { from { transform: scale(0.8); opacity: 0.6; } to { transform: scale(1.05); opacity: 1; } }
.sm2-foot { display: flex; align-items: center; gap: 8px; min-height: 40px; }
.sm2-chip { flex: 0 1 auto; min-width: 0; max-width: 38%; overflow: hidden; display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px 4px 4px; border-radius: 999px; background: rgb(255 255 255 / 0.07); font-size: clamp(12px, 4cqmin, 15px); font-weight: 700; opacity: 0.62; transition: opacity 0.3s var(--s-ease-out), background 0.3s var(--s-ease-out), box-shadow 0.3s var(--s-ease-out); }
.sm2-chip b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sm2-chip span { flex: none; width: 1.6em; height: 1.6em; border-radius: 50%; }
.sm2-chip strong { font-variant-numeric: tabular-nums; }
.sm2-chip--on { opacity: 1; background: rgb(255 255 255 / 0.15); box-shadow: 0 0 0 1.5px #fbbf24; }
.sm2-chip--won { opacity: 1; background: rgb(253 230 138 / 0.18); box-shadow: 0 0 0 2px #fde68a; }
.sm2-mid { flex: 1 1 0; min-width: 0; display: flex; justify-content: center; text-align: center; }
.sm2-foot .sm2-mid .s-button { white-space: nowrap; flex: none; max-width: none; }
.sm2-mid .s-meta { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; text-align: center; line-height: 1.2; font-size: clamp(11px, 3.7cqmin, 14px); }
.sm2-chip--wait { opacity: 0.8; background: transparent; outline: 1.5px dashed rgb(255 255 255 / 0.4); outline-offset: -1.5px; padding: 4px 12px; animation: sm2-wait 1.8s var(--s-ease-in-out) infinite alternate; }
@keyframes sm2-wait { from { opacity: 0.45; } to { opacity: 0.9; } }
.sm2-foot .s-button { flex: 1 1 0; min-width: 0; max-width: 62%; padding: 0 7px; font-size: clamp(12px, 4cqmin, 15px); }
.sm2-mid:empty { display: none; }
.sm2-chip + .sm2-mid:empty + .s-button { flex: 0 1 auto; }
.sm2-btn { display: inline-flex; align-items: center; gap: 6px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sm2-btn span { flex: none; width: 1.3em; height: 1.3em; border-radius: 50%; }
@media (prefers-reduced-motion: reduce) { .sm2-dot { animation: none; } .sm2-chip { transition: none; } .sm2-chip--wait { animation: none; } }
.sm2-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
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
  // A disc placed while the post is open lands with a little bounce; every
  // disc it traps turns over on its edge — showing its old face until the
  // edge, its new one after — outwards, one after another.
  useChanged(moves.length, (n, before) => {
    if (n <= before || last < 0) return;
    const discAt = (i) => document.querySelector(`[data-sq="${square(i)}"] .sm2-disc`);
    animate(discAt(last), [{ transform: "scale(1.5)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { easing: { stiffness: 420, damping: 20 } });
    const dist = (i) => Math.max(Math.abs((i % N) - (last % N)), Math.abs(Math.floor(i / N) - Math.floor(last / N)));
    for (const i of flipped) {
      const disc = discAt(i);
      if (!disc) continue;
      const old = document.createElement("i");
      old.className = "sm2-old";
      old.style.background = cells[i] === "S" ? MOON : SUN;
      disc.appendChild(old);
      const delay = 120 + dist(i) * 70;
      animate(disc, [{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], { duration: 130, delay, easing: EASE.in })
        .then(() => { old.remove(); return animate(disc, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: 170, easing: EASE.out }); });
    }
    if (mine && seats.who[turn] === me) { sound("pop"); haptic("light"); }
  });
  useChanged(over ? winner || "draw" : "", (now) => {
    if (now && now !== "draw") setTimeout(() => burst(document.querySelector(".s-scene"), { from: [0.5, 0.45], colors: now === "S" ? ["#fde047", "#f59e0b", "#ffffff"] : ["#c7d2fe", "#e0e7ff", "#ffffff"], count: 30 }), 700);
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
    const count = tally(next);
    const win = after.over ? winnerOf(count) : "";
    const line = every((w) => (after.over ? (win ? w.won(w[win], win === turn || seats.who[win] === me ? "" : seats.who[win] ? (seats.name(win) ?? "").split(" ")[0] : "", Math.max(count.S, count.M), Math.min(count.S, count.M)) : w.draw(count.S, count.M)) : after.passed ? w.passed(w[after.passed]) : w.moved(w[turn], square(i))));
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

  // The head: the game's name before anyone sits; «waiting» to the one who
  // sat, who plays which side to the rest; then whose move — a name.
  const firstOf = (side) => (seats.who[side] === me ? w.You : seats.name(side)?.split(" ")[0]);
  const alone = Boolean(seats.who.S) !== Boolean(seats.who.M);
  const sat = seats.who.S ? "S" : "M";
  const title = over
    ? (winner ? w.won(w[winner], seats.who[winner] === me ? w.you : seats.name(winner), Math.max(score.S, score.M), Math.min(score.S, score.M)) : w.draw(score.S, score.M))
    : !seats.who.S && !seats.who.M ? w.title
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

  // The sky from dusk to dawn (§ 5.76): suns and moons on a dark field, and a
  // disc that turns over turns from one to the other.
  const chip = (side) => (
    <span key={side} className={`sm2-chip${winner === side ? " sm2-chip--won" : !over && !alone && turn === side ? " sm2-chip--on" : ""}`}>
      <span style={{ background: side === "S" ? SUN : MOON }} />
      <b>{firstOf(side)}</b>
      <strong>{score[side]}</strong>
    </span>
  );
  // An empty seat is an invitation: a button to take it, or — on the phone
  // of the one already sitting — a quiet «waiting».
  const sit = (side) => {
    const other = seats.who[side === "S" ? "M" : "S"];
    wrote(seats.sit(side, summary({ line: every((w) => w.sat(w[side])), ...(other && other !== me ? { mention: [other] } : {}) })));
    sound("tap");
    haptic("light");
  };
  const seat = (side) => (seats.who[side] ? chip(side)
    : mine || !me ? <span key={side} className="sm2-chip sm2-chip--wait"><b>{w.waitChip}</b></span>
    : <Button key={side} variant="secondary" onPress={() => sit(side)}><span className="sm2-btn" aria-hidden="true"><span style={{ background: side === "S" ? SUN : MOON }} />{up(w[side])}</span><span className="sm2-sr">{w.playAs(w.by[side])}</span></Button>);
  const inviting = !over && !seats.full && !mine;
  return (
    <Scene theme="night" bg="linear-gradient(165deg, #1e1b4b, #312e81 50%, #7c2d12)">
      <style>{CSS}</style>
      <Stack>
        <Titled line={refused ? w.failed : null} style={{ paddingRight: 34 }}>{title}</Titled>
        <Board cols={N} style={{ gap: 2, padding: 4, borderRadius: 12, margin: 3, background: "radial-gradient(90% 60% at 80% 100%, rgb(251 146 60 / 0.25), transparent 70%), #0b1026", boxShadow: "0 0 0 1px rgb(255 255 255 / 0.12), 0 12px 24px rgb(0 0 0 / 0.45)" }}>
          {cells.map((s, i) => (
            <div key={i} role="gridcell" data-sq={square(i)} aria-label={w.sq(square(i), s ? w[s] : legal.has(i) ? w.can : w.empty)} onClick={() => place(i)} className={`sm2-cell${i === last ? " sm2-cell--last" : ""}`}>
              {s ? <div className={`sm2-disc sm2-${s}`} /> : canPlay && legal.has(i) ? <div className="sm2-dot" /> : null}
            </div>
          ))}
        </Board>
        <div className="sm2-foot" role="group" aria-label={`☀ ${score.S} · 🌙 ${score.M}`}>
          {seat("S")}
          <div className="sm2-mid">
            {over ? <Button onPress={again}>{w.newGame}</Button>
              : passed ? <Meta>{w.passed(w[passed])}</Meta>
              : !inviting && seats.full && !mine ? <Meta>{w.watch}</Meta> : null}
          </div>
          {seat("M")}
        </div>
        <Only in="expanded">
          <Meta>{w.rules}</Meta>
          <FreeSeat w={w} seats={seats} members={members} seat={over ? undefined : turn} now={now} at={Number(state.at) || 0} onFree={freeSeat} />
          <SeatTools w={w} seats={seats} members={members} free={!seats.who.S ? "S" : !seats.who.M ? "M" : undefined} live={moves.length > 0 && !over} onLeave={clear} wrote={wrote} />
        </Only>
      </Stack>
    </Scene>
  );
}
