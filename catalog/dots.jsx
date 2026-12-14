import { useMemo, useRef, useState, useEffect } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useSeats, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Row, Stack, Square, Meta, Only } from "@spiral/ui";
import { animate, burst, EASE } from "@spiral/play";

const N = 3; // boxes per side: a 4 × 4 field of dots, a game of 24 lines

const IDLE_MS = 24 * 60 * 60_000; // a day without a move: see FreeSeat

// The post's own words, in the language of whoever is looking at it. The
// lines on the card are in the present tense — «Василина закриває квадрат» —
// which has no gender to get wrong.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    giveUp: "Звільнити місце", freeSeat: (n) => `Звільнити місце: ${n}`, freed: (b) => `звільнено місце: ${b}`, sure: "Точно? Партія закінчиться", left: "місце звільнено", call: (n) => `Покликати: ${n}`, called: (b) => `запрошення до гри: ${b}`,
    waiting: "Чекаємо суперника…", waitChip: "Чекаємо…", yourMove: "Ваш хід", movesN: (n) => `Ходить ${n}`, movesAs: (n, s) => `Ходить ${n} (${s})`, plays: (n, s) => `${n} грає ${s}`, sat: (s) => `у грі · ${s}`, playAs: (s) => `Грати ${s}`, You: "Ви", side: { A: "сині", B: "рожеві" }, by: { A: "синім", B: "рожевим" },
    title: "Крапки й квадрати", yours: "Ваш хід", yoursAgain: "Квадрат! Ваш хід знову",
    turn: (n) => `Хід · ${n}`, again: (n) => `${n} ходить ще раз`, open: "Хід · місце вільне",
    won: (n, a, b) => `${n} перемагає · ${a}:${b}`, youWon: (a, b) => `Ви перемогли · ${a}:${b}`, win: (a, b) => `перемога · ${a}:${b}`, draw: "Нічия",
    drew: "проведено лінію", boxed: (k) => `закрито квадрат${k > 1 ? " ×" + k : ""}`,
    you: "ви", newGame: "Нова гра", fresh: "Нова гра", take: "Проведіть лінію — і ви в грі", rule: "Хто закриє квадрат, ходить ще раз",
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    giveUp: "Освободить место", freeSeat: (n) => `Освободить место: ${n}`, freed: (b) => `освобождено место: ${b}`, sure: "Точно? Партия закончится", left: "место освобождено", call: (n) => `Позвать: ${n}`, called: (b) => `приглашение в игру: ${b}`,
    waiting: "Ждём соперника…", waitChip: "Ждём…", yourMove: "Ваш ход", movesN: (n) => `Ходит ${n}`, movesAs: (n, s) => `Ходит ${n} (${s})`, plays: (n, s) => `${n} играет ${s}`, sat: (s) => `в игре · ${s}`, playAs: (s) => `Играть ${s}`, You: "Вы", side: { A: "синие", B: "розовые" }, by: { A: "синим", B: "розовым" },
    title: "Точки и квадраты", yours: "Ваш ход", yoursAgain: "Квадрат! Снова ваш ход",
    turn: (n) => `Ход · ${n}`, again: (n) => `${n} ходит ещё раз`, open: "Ход · место свободно",
    won: (n, a, b) => `${n} побеждает · ${a}:${b}`, youWon: (a, b) => `Вы победили · ${a}:${b}`, win: (a, b) => `победа · ${a}:${b}`, draw: "Ничья",
    drew: "проведена линия", boxed: (k) => `закрыт квадрат${k > 1 ? " ×" + k : ""}`,
    you: "вы", newGame: "Новая игра", fresh: "Новая игра", take: "Проведите линию — и вы в игре", rule: "Кто закроет квадрат, ходит ещё раз",
  },
  en: {
    failed: "Couldn't save that — try again",
    giveUp: "Give up seat", freeSeat: (n) => `Free ${n}'s seat`, freed: (b) => `freed ${b}'s seat`, sure: "Sure? This ends the game", left: "gave up the seat", call: (n) => `Invite ${n}`, called: (b) => `invited ${b} to play`,
    waiting: "Waiting for an opponent…", waitChip: "Waiting…", yourMove: "Your move", movesN: (n) => `${n} to move`, movesAs: (n, s) => `${n} to move (${s})`, plays: (n, s) => `${n} plays ${s}`, sat: (s) => `joined as ${s}`, playAs: (s) => `Play ${s}`, You: "You", side: { A: "Blue", B: "Pink" }, by: { A: "Blue", B: "Pink" },
    title: "Dots and boxes", yours: "Your move", yoursAgain: "Box! Your move again",
    turn: (n) => `${n} to move`, again: (n) => `${n} goes again`, open: "Next move · seat open",
    won: (n, a, b) => `${n} wins · ${a}:${b}`, youWon: (a, b) => `You win · ${a}:${b}`, win: (a, b) => `won · ${a}:${b}`, draw: "Draw",
    drew: "drew a line", boxed: (k) => `closed a box${k > 1 ? " ×" + k : ""}`,
    you: "you", newGame: "New game", fresh: "New game", take: "Draw a line to play", rule: "Close a box and you go again",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
// A side's name as a button says it: «Світлі», not «світлі».
const up = (x) => (x ? x.charAt(0).toUpperCase() + x.slice(1) : x);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));

// A line is "h-r-c" (r 0…N, c 0…N-1) or "v-r-c" (r 0…N-1, c 0…N); a box is
// "r-c", closed when all four of its sides are drawn.
const LINES = [];
for (let r = 0; r <= N; r += 1) for (let c = 0; c < N; c += 1) LINES.push(`h-${r}-${c}`);
for (let r = 0; r < N; r += 1) for (let c = 0; c <= N; c += 1) LINES.push(`v-${r}-${c}`);
const sidesOf = (id) => {
  const [k, r, c] = id.split("-");
  const R = Number(r), C = Number(c);
  return k === "h" ? [[R - 1, C], [R, C]] : [[R, C - 1], [R, C]];
};
const isClosed = (drawn, r, c) =>
  r >= 0 && r < N && c >= 0 && c < N &&
  drawn.has(`h-${r}-${c}`) && drawn.has(`h-${r + 1}-${c}`) && drawn.has(`v-${r}-${c}`) && drawn.has(`v-${r}-${c + 1}`);
const closes = (drawn, id) => sidesOf(id).filter(([r, c]) => isClosed(drawn, r, c)).map(([r, c]) => `${r}-${c}`);

// The game from its lines, A first. A line that closes a box keeps the turn.
// A line counts only from the player whose turn it is (§ 5.80): two people
// taking one side at once could both have drawn, and a tap in the moment
// before the post's state arrived could draw for whoever was to move.
const replay = (moves, who) => {
  const drawn = new Set();
  const by = {};
  const owner = {};
  let turn = "A", last, fresh = [];
  for (const m of moves) {
    const id = m?.l;
    if (!LINES.includes(id) || drawn.has(id) || m.by !== who[turn]) continue;
    drawn.add(id);
    by[id] = turn;
    last = id;
    fresh = closes(drawn, id);
    for (const box of fresh) owner[box] = turn;
    if (fresh.length === 0) turn = turn === "A" ? "B" : "A";
  }
  return { drawn, by, owner, turn, last, fresh };
};

// A box's letter, in the picture. By code point: `name[0]` is half a glyph
// when a name starts with an emoji.
// The look: chalk on a slate. Pegs with a shine and a shadow, each line in
// the chalk of whoever drew it, a closed box filled in that colour with the
// owner's initial; a line is drawn from its first peg to its second.
const CHALK = { A: "#7dd3fc", B: "#fda4af" };
const CSS = `
.dt-line { transform-box: fill-box; }
.dt-box { transform-box: fill-box; transform-origin: 50% 50%; }
.dt-foot { display: flex; align-items: center; gap: 8px; min-height: 40px; }
.dt-chip { flex: 0 1 auto; min-width: 0; max-width: 38%; overflow: hidden; display: inline-flex; align-items: center; gap: 6px; padding: 4px 4px 4px 10px; border-radius: 999px; background: rgb(255 255 255 / 0.07); font-size: clamp(12px, 4cqmin, 15px); font-weight: 700; color: var(--s-fg); opacity: 0.66; transition: opacity 0.3s var(--s-ease-out), background 0.3s var(--s-ease-out), box-shadow 0.3s var(--s-ease-out); }
.dt-chip b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dt-chip i { font-style: normal; flex: none; min-width: 1.7em; height: 1.7em; padding: 0 0.35em; border-radius: 999px; display: grid; place-items: center; background: var(--ink); color: #1c2b28; font-weight: 900; font-variant-numeric: tabular-nums; }
.dt-chip--on { opacity: 1; background: rgb(255 255 255 / 0.14); box-shadow: 0 0 0 1.5px var(--ink); }
.dt-chip--won { opacity: 1; background: rgb(253 230 138 / 0.18); box-shadow: 0 0 0 2px #fde68a; }
.dt-mid { flex: 1 1 0; min-width: 0; display: flex; justify-content: center; text-align: center; }
.dt-foot .dt-mid .s-button { white-space: nowrap; flex: none; max-width: none; }
.dt-mid .s-meta { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; text-align: center; line-height: 1.2; font-size: clamp(11px, 3.7cqmin, 14px); }
.dt-chip--wait { opacity: 0.8; background: transparent; outline: 1.5px dashed rgb(255 255 255 / 0.4); outline-offset: -1.5px; padding: 4px 12px; animation: dt-wait 1.8s var(--s-ease-in-out) infinite alternate; }
@keyframes dt-wait { from { opacity: 0.45; } to { opacity: 0.9; } }
.dt-foot .s-button { flex: 1 1 0; min-width: 0; max-width: 62%; padding: 0 7px; font-size: clamp(12px, 4cqmin, 15px); }
.dt-mid:empty { display: none; }
.dt-chip + .dt-mid:empty + .s-button { flex: 0 1 auto; }
.dt-btn { display: inline-flex; align-items: center; gap: 6px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dt-btn span { flex: none; width: 0.9em; height: 0.9em; border-radius: 50%; }
@media (prefers-reduced-motion: reduce) { .dt-chip { transition: none; } .dt-chip--wait { animation: none; } }
.dt-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;

const firstLetter = (name) => [...String(name).replace(/^@/, "").trim()][0]?.toUpperCase() ?? "?";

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
  const seats = useSeats(["A", "B"]);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const moves = Array.isArray(state.moves) ? state.moves : [];
  const key = JSON.stringify([moves, seats.who]);
  const { drawn, by, owner, turn, last, fresh } = useMemo(() => replay(moves, seats.who), [key]);

  const count = (side) => Object.values(owner).filter((o) => o === side).length;
  const score = { A: count("A"), B: count("B") };
  const over = score.A + score.B === N * N;
  const first = (side) => seats.name(side)?.split(" ")[0];
  const winner = over && score.A !== score.B ? (score.A > score.B ? "A" : "B") : null;

  // A line drawn while the post is open: chalked in from one peg to the
  // other, and a box it closes fills in on a spring (never on opening a
  // finished game); whoever did not draw it hears it; the end is heard on
  // both phones, the loser's too, and the winner's chalk flies.
  const svgRef = useRef(null);
  useChanged(drawn.size, (n, before) => {
    if (n <= before) return;
    const el = svgRef.current?.querySelector(`[data-drawn="${last}"]`);
    const h = last.startsWith("h");
    animate(el, [{ transform: h ? "scaleX(0)" : "scaleY(0)" }, { transform: "none" }], { duration: 260, easing: EASE.out, fill: "none" });
    // Held hidden, then popped: a spring with a `delay` commits its FIRST
    // frame in WebKit, so the wait is a timer and the spring starts at once.
    fresh.forEach((box, k) => {
      const el = svgRef.current?.querySelector(`[data-box="${box}"]`);
      if (!el) return;
      el.style.opacity = "0";
      setTimeout(() => animate(el, [{ transform: "scale(0.3)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { easing: { stiffness: 360, damping: 16 } }), 200 + k * 80);
    });
    if (seats.mine && by[last] !== seats.mine) { sound(fresh.length ? "pop" : "tap"); haptic("light"); }
  });
  useChanged(over ? winner ?? "draw" : "", (now) => {
    if (!now) return;
    if (winner) setTimeout(() => burst(document.querySelector(".s-scene"), { from: [0.5, 0.45], colors: [CHALK[winner], "#ffffff", "#fde68a"], count: 30 }), 450);
    if (!seats.mine) return;
    sound(now === seats.mine ? "win" : now === "draw" ? "pop" : "lose");
    haptic(now === seats.mine ? "success" : "light");
  });
  const high = Math.max(score.A, score.B), low = Math.min(score.A, score.B);
  const again = !over && fresh.length > 0;

  // The head: the game's name before anyone sits; «waiting» to the one who
  // sat, who plays which chalk to the rest; then whose move — a name.
  const alone = Boolean(seats.who.A) !== Boolean(seats.who.B);
  const sat = seats.who.A ? "A" : "B";
  const title = over
    ? winner === null ? w.draw : seats.who[winner] === me ? w.youWon(high, low) : w.won(first(winner) ?? "—", high, low)
    : moves.length === 0 && !seats.who.A && !seats.who.B ? w.title
    : !seats.who.A && !seats.who.B ? w.title
    : seats.who[turn] === me ? (again ? w.yoursAgain : w.yours)
    : alone ? (seats.mine ? w.waiting : w.plays(first(sat), w.by[sat]))
    : seats.who[turn] ? (again ? w.again(first(turn)) : seats.mine ? w.turn(first(turn)) : w.movesAs(first(turn), w.side[turn]))
    : w.open;
  // The line stays while the head says what it said when the write was
  // turned away: a move, a turn or a result coming in takes it off.
  const failedAt = useRef(null);
  const refused = failed && (failedAt.current === null || failedAt.current === title);
  useEffect(() => {
    if (!failed) failedAt.current = null;
    else if (failedAt.current === null) failedAt.current = title;
    else if (failedAt.current !== title) setFailed(false);
  }, [failed, title]);

  const draw = (id) => {
    if (over || drawn.has(id)) return;
    // The first to touch the field takes the side to move — in the same
    // action as the line, so the line cannot arrive without its player — and
    // the rest watch.
    const ops = [];
    if (!seats.mine) {
      if (seats.who[turn]) return;
      ops.push({ setIfAbsent: { path: ["seats", turn], value: me } });
    } else if (seats.who[turn] !== me) {
      return;
    }
    const next = new Set(drawn);
    next.add(id);
    const won = closes(next, id).length;
    const mine = { A: score.A, B: score.B };
    mine[turn] += won;
    const ended = mine.A + mine.B === N * N;
    const other = turn === "A" ? "B" : "A";
    const top = mine.A === mine.B ? null : mine.A > mine.B ? "A" : "B";
    const high = Math.max(mine.A, mine.B), low = Math.min(mine.A, mine.B);
    const line = every((w) => ended
      ? !top ? w.draw : top === turn || seats.who[top] === me ? w.win(high, low) : w.won(seats.name(top) ?? "", high, low)
      : won ? w.boxed(won) : w.drew);
    // A closed box keeps the turn, so nobody is told; the last box tells the
    // other player how it ended — never «your move» on a finished game.
    const told = ended ? { result: seats.who[other] !== me ? seats.who[other] : undefined } : won ? {} : seats.ping(other);
    ops.push({ listAppend: { path: "moves", item: { id: Math.random().toString(36).slice(2, 8), l: id, by: me } } });
    apply({ batch: { ops: [stamp, ...ops] } }, summary({ line, ...told }));
    sound(won ? "pop" : "tap");
    haptic(won ? "success" : "light");
  };

  const cleared = [{ set: { path: "moves", value: [] } }];
  const reset = () => {
    apply({ batch: { ops: [...cleared, stamp] } }, summary({ line: every((w) => w.fresh), ...seats.ping("A") }));
    sound("pop");
  };

  const clear = () => apply({ batch: { ops: [...cleared, stamp] } });
  // The seat and the game in one action: moves are their players'.
  const freeSeat = (seat, said) => apply({ batch: { ops: [{ del: { path: ["seats", seat] } }, ...cleared, stamp] } }, said);

  // The slate: four by four pegs; a line owns the diamond between its two
  // pegs and the centres of the boxes on either side, so the diamonds tile
  // the field and a finger always lands on the nearest line.
  const cell = 100 / (N + 0.6);
  const at = (k) => cell * 0.3 + k * cell;
  const ends = (id) => {
    const [k, r, c] = id.split("-");
    const R = Number(r), C = Number(c);
    return k === "h" ? [at(C), at(R), at(C + 1), at(R)] : [at(C), at(R), at(C), at(R + 1)];
  };
  const diamond = (id) => {
    const [x1, y1, x2, y2] = ends(id);
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, h = cell / 2;
    return x1 === x2
      ? `${x1},${y1} ${mx + h},${my} ${x2},${y2} ${mx - h},${my}`
      : `${x1},${y1} ${mx},${my - h} ${x2},${y2} ${mx},${my + h}`;
  };
  const chip = (side) => {
    const on = !over && !alone && turn === side;
    const who = seats.who[side] === me ? w.You : first(side) ?? "—";
    return (
      <span key={side} className={`dt-chip${winner === side ? " dt-chip--won" : on ? " dt-chip--on" : ""}`} style={{ "--ink": CHALK[side] }}>
        <b>{who}</b><i>{score[side]}</i>
      </span>
    );
  };
  // An empty seat is an invitation: a button to take it, or — on the phone
  // of the one already sitting — a quiet «waiting».
  const sit = (side) => {
    const other = seats.who[side === "A" ? "B" : "A"];
    wrote(seats.sit(side, summary({ line: every((w) => w.sat(w.side[side])), ...(other && other !== me ? { mention: [other] } : {}) })));
    sound("tap");
    haptic("light");
  };
  const seat = (side) => (seats.who[side] ? chip(side)
    : seats.mine || !me ? <span key={side} className="dt-chip dt-chip--wait"><b>{w.waitChip}</b></span>
    : <Button key={side} variant="secondary" onPress={() => sit(side)}><span className="dt-btn" aria-hidden="true"><span style={{ background: CHALK[side] }} />{up(w.side[side])}</span><span className="dt-sr">{w.playAs(w.by[side])}</span></Button>);
  const inviting = !over && !seats.full && !seats.mine;

  const hint = inviting ? null : seats.full && !seats.mine ? w.watch : w.rule;
  return (
    <Scene theme="night" bg="radial-gradient(130% 100% at 30% 0%, #3d5a53, #1f302c 70%, #182522)">
      <style>{CSS}</style>
      <Stack>
        <Titled line={refused ? w.failed : null}>{title}</Titled>
        <Square>
          <svg ref={svgRef} viewBox="0 0 100 100" style={{ width: "100%", height: "100%", display: "block", overflow: "visible" }}>
            <defs>
              <radialGradient id="dt-peg" cx="35%" cy="30%" r="75%">
                <stop offset="0" stopColor="#ffffff" />
                <stop offset="0.55" stopColor="#e2e8f0" />
                <stop offset="1" stopColor="#94a3b8" />
              </radialGradient>
            </defs>
            {Object.entries(owner).map(([box, side]) => {
              const [r, c] = box.split("-").map(Number);
              return (
                <g key={box} data-box={box} className="dt-box">
                  <rect x={at(c) + 1.6} y={at(r) + 1.6} width={cell - 3.2} height={cell - 3.2} rx="2.4" style={{ fill: CHALK[side], opacity: 0.26 }} />
                  <text
                    x={at(c) + cell / 2} y={at(r) + cell / 2 + 0.5} textAnchor="middle" dominantBaseline="central" fontSize={cell * 0.5} fontWeight="800"
                    style={{ fill: CHALK[side], fontFamily: "ui-rounded, system-ui, sans-serif" }}
                  >
                    {firstLetter(seats.name(side) ?? side)}
                  </text>
                </g>
              );
            })}
            {LINES.map((id) => {
              const [x1, y1, x2, y2] = ends(id);
              if (!drawn.has(id)) return <line key={id} x1={x1} y1={y1} x2={x2} y2={y2} strokeLinecap="round" style={{ stroke: "rgb(255 255 255 / 0.22)", strokeWidth: 0.8, strokeDasharray: "0.6 2.4" }} />;
              const ink = CHALK[by[id]] ?? "#ffffff";
              return (
                <g key={id} data-drawn={id} className="dt-line" style={{ transformOrigin: id.startsWith("h") ? "0% 50%" : "50% 0%" }}>
                  {id === last && <line x1={x1} y1={y1} x2={x2} y2={y2} strokeLinecap="round" style={{ stroke: ink, strokeWidth: 5.2, opacity: 0.28 }} />}
                  <line x1={x1} y1={y1} x2={x2} y2={y2} strokeLinecap="round" style={{ stroke: ink, strokeWidth: 2.6 }} />
                </g>
              );
            })}
            {Array.from({ length: (N + 1) * (N + 1) }, (_, i) => (
              <g key={i}>
                <circle cx={at(i % (N + 1))} cy={at(Math.floor(i / (N + 1))) + 0.8} r="2.7" fill="rgb(0 0 0 / 0.35)" />
                <circle cx={at(i % (N + 1))} cy={at(Math.floor(i / (N + 1)))} r="2.5" fill="url(#dt-peg)" />
              </g>
            ))}
            {LINES.filter((id) => !drawn.has(id)).map((id) => (
              <polygon key={id} data-line={id} points={diamond(id)} fill="transparent" onClick={() => draw(id)} style={{ cursor: "pointer" }} />
            ))}
          </svg>
        </Square>
        <div className="dt-foot">
          {seat("A")}
          <div className="dt-mid">
            {over ? <Button onPress={reset}>{w.newGame}</Button> : hint ? <Meta>{hint}</Meta> : null}
          </div>
          {seat("B")}
        </div>
        <Only in="expanded">
          <FreeSeat w={w} seats={seats} members={members} seat={over ? undefined : turn} now={now} at={Number(state.at) || 0} onFree={freeSeat} />
          <SeatTools w={w} seats={seats} members={members} free={!seats.who.A ? "A" : !seats.who.B ? "B" : undefined} live={moves.length > 0 && !over} onLeave={clear} wrote={wrote} />
        </Only>
      </Stack>
    </Scene>
  );
}
