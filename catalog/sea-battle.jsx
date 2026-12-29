import { useEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useSeats, useSealed, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Row, Text, Meta, Button, Board, Only } from "@spiral/ui";
import { animate, burst, EASE } from "@spiral/play";

const N = 8;
const FLEET = [3, 2, 2, 1, 1];
const CELLS = FLEET.reduce((a, b) => a + b, 0);

const TAKES = 48; // entries of games over that one move takes out: see `forget`
const IDLE_MS = 24 * 60 * 60_000; // a day without a move: see FreeSeat

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    ship: "корабель", water: "вода",
    giveUp: "Звільнити місце", freeSeat: (n) => `Звільнити місце: ${n}`, freed: (b) => `звільнено місце: ${b}`, sure: "Точно? Партія закінчиться", left: "місце звільнено", call: (n) => `Покликати: ${n}`, called: (b) => `запрошення до гри: ${b}`,
    title: "Морський бій", waitsFor: (n) => `${n} чекає на суперника`, setup: "Розставте флот", shuffle: "Перемішати", ready: "До бою!", fleetReady: "Флот на позиціях",
    waitFleet: (n) => `${n} ще розставляє флот`, waitPlayer: "Чекаємо на суперника", yourShot: "Ваш постріл", theirShot: (n) => `Стріляє ${n}`,
    won: "Ви перемогли!", lost: (n) => `${n} перемагає`, wins: (n) => `${n} перемагає!`,
    score: (a, b) => `Влучань ${a}/${CELLS} · по вас ${b}/${CELLS}`, cols: "АБВГДЕЖЗ",
    fired: (n, c) => `${n} стріляє: ${c}`, fire: (c) => `постріл: ${c}`, shot: (n, c, r) => `${n} → ${c}: ${r}`, result: { miss: "мимо", hit: "влучання!", sunk: "потоплено!" },
    mineHit: (c, r) => `${c} — ${r} Стріляйте ще`, mineMiss: (c) => `${c} — мимо`, waitAnswer: (c, n) => `${c} — чекаємо на відповідь ${n}`,
    elsewhere: "Ваш флот на іншому телефоні — відкрийте пост там", cheat: (n) => `${n}: відповіді не збігаються з флотом`,
    newGame: "Нова гра", fresh: "Нова гра · розставляйте флот", onStation: "флот на позиціях", watch: "Двоє грають, решта дивиться",
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    ship: "корабль", water: "вода",
    giveUp: "Освободить место", freeSeat: (n) => `Освободить место: ${n}`, freed: (b) => `освобождено место: ${b}`, sure: "Точно? Партия закончится", left: "место освобождено", call: (n) => `Позвать: ${n}`, called: (b) => `приглашение в игру: ${b}`,
    title: "Морской бой", waitsFor: (n) => `${n} ждёт соперника`, setup: "Расставьте флот", shuffle: "Перемешать", ready: "В бой!", fleetReady: "Флот на позициях",
    waitFleet: (n) => `${n} ещё расставляет флот`, waitPlayer: "Ждём соперника", yourShot: "Ваш выстрел", theirShot: (n) => `Стреляет ${n}`,
    won: "Вы победили!", lost: (n) => `${n} побеждает`, wins: (n) => `${n} побеждает!`,
    score: (a, b) => `Попаданий ${a}/${CELLS} · по вам ${b}/${CELLS}`, cols: "АБВГДЕЖЗ",
    fired: (n, c) => `${n} стреляет: ${c}`, fire: (c) => `выстрел: ${c}`, shot: (n, c, r) => `${n} → ${c}: ${r}`, result: { miss: "мимо", hit: "попадание!", sunk: "потоплен!" },
    mineHit: (c, r) => `${c} — ${r} Стреляйте ещё`, mineMiss: (c) => `${c} — мимо`, waitAnswer: (c, n) => `${c} — ждём ответа ${n}`,
    elsewhere: "Ваш флот на другом телефоне — откройте пост там", cheat: (n) => `${n}: ответы не сходятся с флотом`,
    newGame: "Новая игра", fresh: "Новая игра · расставляйте флот", onStation: "флот на позициях", watch: "Двое играют, остальные смотрят",
  },
  en: {
    failed: "Couldn't save that — try again",
    ship: "ship", water: "water",
    giveUp: "Give up seat", freeSeat: (n) => `Free ${n}'s seat`, freed: (b) => `freed ${b}'s seat`, sure: "Sure? This ends the game", left: "gave up the seat", call: (n) => `Invite ${n}`, called: (b) => `invited ${b} to play`,
    title: "Sea battle", waitsFor: (n) => `${n} is waiting for an opponent`, setup: "Place your fleet", shuffle: "Shuffle", ready: "Battle!", fleetReady: "Fleet in position",
    waitFleet: (n) => `${n} is placing their fleet`, waitPlayer: "Waiting for an opponent", yourShot: "Your shot", theirShot: (n) => `${n} to fire`,
    won: "You won!", lost: (n) => `${n} wins`, wins: (n) => `${n} wins!`,
    score: (a, b) => `Hits ${a}/${CELLS} · on you ${b}/${CELLS}`, cols: "ABCDEFGH",
    fired: (n, c) => `${n} fires at ${c}`, fire: (c) => `fired at ${c}`, shot: (n, c, r) => `${n} → ${c}: ${r}`, result: { miss: "miss", hit: "hit!", sunk: "sunk!" },
    mineHit: (c, r) => `${c} — ${r} Fire again`, mineMiss: (c) => `${c} — miss`, waitAnswer: (c, n) => `${c} — waiting for ${n}`,
    elsewhere: "Your fleet is on another phone — open the post there", cheat: (n) => `${n}: answers do not match the fleet`,
    newGame: "New game", fresh: "New game · place your fleets", onStation: "fleet in position", watch: "Two play, the rest watch",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
// A cell as a reader of that language names it: «Д5», «D5».
const cellIn = (w, c) => `${w.cols[c % N]}${Math.floor(c / N) + 1}`;
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

// A fleet at random: longest first, no two ships touching, not even at a corner.
const place = () => {
  for (;;) {
    const taken = new Set();
    const ships = [];
    const clear = (x) => {
      const r = Math.floor(x / N), c = x % N;
      for (let dr = -1; dr <= 1; dr += 1) for (let dc = -1; dc <= 1; dc += 1) {
        const rr = r + dr, cc = c + dc;
        if (rr >= 0 && rr < N && cc >= 0 && cc < N && taken.has(rr * N + cc)) return false;
      }
      return true;
    };
    for (const len of FLEET) {
      for (let t = 0; t < 200; t += 1) {
        const across = Math.random() < 0.5;
        const r = Math.floor(Math.random() * (across ? N : N - len + 1));
        const c = Math.floor(Math.random() * (across ? N - len + 1 : N));
        const cells = Array.from({ length: len }, (_, i) => (across ? r * N + c + i : (r + i) * N + c));
        if (!cells.every(clear)) continue;
        ships.push(cells);
        cells.forEach((x) => taken.add(x));
        break;
      }
    }
    if (ships.length === FLEET.length) return ships;
  }
};

// What a defender answers to each shot, in order, from their fleet: the
// same rule the defender's phone answers by and every phone checks by.
const answersFor = (ships, shots) => {
  const hit = new Set();
  return shots.map((s) => {
    const ship = ships.find((cells) => cells.includes(s.c));
    if (!ship) return "miss";
    hit.add(s.c);
    return ship.every((x) => hit.has(x)) ? "sunk" : "hit";
  });
};
const isFleet = (v) => Array.isArray(v) && v.length === FLEET.length && v.every((s) => Array.isArray(s) && s.every((x) => Number.isInteger(x) && x >= 0 && x < N * N));

// The look: night water under a sweep of radar light. Ships are grey hulls
// drawn whole — a rounded bow and stern, a deck line, a turret on the long
// ones — a miss throws up a white splash ring, a hit an orange flash and
// sparks, a sunk ship goes dark with a red cross over every piece.
const CSS = `
.sb-cell { position: relative; box-shadow: inset 0 0 0 0.5px rgb(186 230 253 / 0.14); overflow: visible !important; }
.sb-cell--aim { cursor: crosshair; }
.sb-cell--aim:active { background: rgb(186 230 253 / 0.18); }
.sb-hull { position: absolute; inset: 14%; background: linear-gradient(180deg, #cbd5e1, #94a3b8 55%, #64748b); box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.6), 0 2px 3px rgb(2 6 23 / 0.5); }
.sb-hull--h.sb-mid, .sb-hull--h.sb-start, .sb-hull--h.sb-end { left: -1px; right: -1px; }
.sb-hull--v.sb-mid, .sb-hull--v.sb-start, .sb-hull--v.sb-end { top: -1px; bottom: -1px; }
.sb-hull--h.sb-start { left: 14%; border-radius: 50% 0 0 50%; }
.sb-hull--h.sb-end { right: 14%; border-radius: 0 40% 40% 0; }
.sb-hull--v.sb-start { top: 14%; border-radius: 50% 50% 0 0; }
.sb-hull--v.sb-end { bottom: 14%; border-radius: 0 0 40% 40%; }
.sb-hull.sb-single { border-radius: 50%; inset: 20%; }
.sb-hull::after { content: ""; position: absolute; left: 50%; top: 50%; width: 30%; height: 30%; margin: -15% 0 0 -15%; border-radius: 50%; background: #475569; box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.35); }
.sb-hull.sb-start::after, .sb-hull.sb-end::after { display: none; }
.sb-hull--sunk { background: linear-gradient(180deg, #334155, #1e293b); box-shadow: none; }
.sb-hull--sunk::after { background: #0f172a; }
.sb-miss { width: 26%; height: 26%; border-radius: 50%; background: #e0f2fe; box-shadow: 0 0 0 0.12em rgb(224 242 254 / 0.25); }
.sb-near { width: 16%; height: 16%; border-radius: 50%; background: rgb(224 242 254 / 0.35); }
.sb-hit { position: relative; width: 62%; height: 62%; border-radius: 50%; background: radial-gradient(circle, #fde68a 0 18%, #fb923c 40%, #dc2626 70%, transparent 72%); }
.sb-x { position: relative; width: 64%; height: 64%; }
.sb-x::before, .sb-x::after { content: ""; position: absolute; left: 0; right: 0; top: 50%; height: 18%; margin-top: -9%; border-radius: 999px; background: #ef4444; box-shadow: 0 0 6px rgb(239 68 68 / 0.6); transform: rotate(45deg); }
.sb-x::after { transform: rotate(-45deg); }
.sb-aim { position: relative; width: 70%; height: 70%; border-radius: 50%; box-shadow: inset 0 0 0 0.09em #fde68a; animation: sb-aim 0.9s var(--s-ease-in-out) infinite alternate; }
.sb-aim::before, .sb-aim::after { content: ""; position: absolute; background: #fde68a; }
.sb-aim::before { left: 50%; top: -12%; bottom: -12%; width: 0.07em; margin-left: -0.035em; }
.sb-aim::after { top: 50%; left: -12%; right: -12%; height: 0.07em; margin-top: -0.035em; }
@keyframes sb-aim { from { transform: scale(0.8) rotate(0deg); opacity: 0.7; } to { transform: scale(1.05) rotate(45deg); opacity: 1; } }
.sb-ring { position: absolute; left: 50%; top: 50%; width: 120%; height: 120%; margin: -60% 0 0 -60%; border-radius: 50%; box-shadow: inset 0 0 0 0.14em var(--ring, #e0f2fe); opacity: 0; pointer-events: none; z-index: 2; }
.sb-last { box-shadow: inset 0 0 0 1.5px #fde68a, inset 0 0 0 0.5px rgb(186 230 253 / 0.14); }
.sb-foot { display: flex; align-items: center; gap: 10px; min-height: 40px; }
.sb-mini { flex: none; display: grid; grid-template-columns: repeat(${8}, 5px); padding: 2px; border-radius: 4px; background: #082f49; box-shadow: 0 0 0 1px rgb(125 211 252 / 0.35); }
.sb-mini span { width: 5px; height: 5px; }
@media (prefers-reduced-motion: reduce) { .sb-aim { animation: none; } }
`;

// Each piece of a ship: where it sits in its hull, so the bow and the stern
// are drawn round and the middle flat.
const partsOf = (ships) => {
  const parts = {};
  for (const ship of ships) {
    const cells = [...ship].sort((a, b) => a - b);
    const dir = cells.length > 1 && cells[1] - cells[0] === 1 ? "h" : "v";
    cells.forEach((x, i) => { parts[x] = { dir, at: cells.length === 1 ? "single" : i === 0 ? "start" : i === cells.length - 1 ? "end" : "mid" }; });
  }
  return parts;
};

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
  // When the game last moved: what `FreeSeat` counts from. A shot and a new
  // game write it for the room; a fleet and an answer, in their player's own
  // corner. A write that is all in its author's corner means the same whenever
  // it lands: one that lost its place in the room is sent again by itself, and
  // nobody is told that their move didn't count.
  const stamp = { set: { path: "at", value: now ?? 0 } };
  const myStamp = { set: { path: Spiral.mine("at"), value: now ?? 0 } };
  const seats = useSeats(["A", "B"]);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;
  const first = (id) => (members?.find((m) => m.userId === id)?.displayName ?? id?.replace(/^@/, "").split(":")[0] ?? "—").split(" ")[0];

  const game = Number(state.game) || 1;
  const mySide = seats.who.A === me ? "A" : seats.who.B === me ? "B" : null;
  const other = (side) => (side === "A" ? "B" : "A");
  const sideOf = (user) => (user && seats.who.A === user ? "A" : user && seats.who.B === user ? "B" : null);
  const them = mySide ? seats.who[other(mySide)] : undefined;
  const by = isObject(state.by) ? state.by : {};
  const answersOf = (user) => (user && isObject(by[user]) && isObject(by[user].answers) ? by[user].answers : {});
  const movedAt = Math.max(...[state.at, ...["A", "B"].map((side) => by[seats.who[side]]?.at)].map((at) => Number(at) || 0));
  // This game's shots by the two players, in the room's order.
  const shots = (Array.isArray(state.shots) ? state.shots : [])
    .filter((s) => isObject(s) && s.g === game && Number.isInteger(s.c) && sideOf(s.by) !== null);
  const shotsBy = (user) => shots.filter((s) => s.by === user);
  const defenderOf = (s) => seats.who[other(sideOf(s.by))];
  const answerTo = (s) => answersOf(defenderOf(s))[s.id];

  // Both fleets are sealed at the start and opened at the end; in between
  // each phone answers the shots at it from its own. `over`: the game that is,
  // by number, so a fleet sealed for the next one is not opened with it.
  const [over, setOver] = useState(0);
  // This phone keeps the fleet of the game being played, and no older one:
  // its corner holds 8 KB. Not while its own new game is on its way: turned
  // away, it brings the game before it back.
  const [starting, setStarting] = useState(false);
  const newGame = (ops, said) => {
    setStarting(true);
    const settled = () => setStarting(false);
    Promise.resolve(apply({ batch: { ops } }, said)).then(settled, settled);
  };
  const fleet = useSealed(`fleet${game}`, { openWhen: () => over === game, latestOnly: !starting });
  const mine = isFleet(fleet.mine) ? fleet.mine : undefined;
  const battle = Boolean(seats.who.A && seats.who.B) && fleet.sealed.includes(seats.who.A) && fleet.sealed.includes(seats.who.B);

  // What games already over left in the room, out of it: the room's state
  // holds 16 KB, two or three games of shots, and past it no fleet and no
  // shot goes in. The shots are anyone's to take out; the answers and the
  // fleets are their player's. Each goes by its own name, so nothing of a
  // game being played can go with them, in whatever order the room hears it.
  // The game before goes only with the first shot of this one: a new game
  // that was turned away, or lost its place in the room, brings it back.
  // As many as go in one action beside the move, this player's own first, and
  // the rest with the next moves: past 64 operations the SDK sends a move in
  // parts, and a shot in two parts collided with the answer to it. A fleet takes
  // out its player's own alone: the shots are shared (see `stamp`).
  const forget = (before, others = true) => {
    const all = (Array.isArray(state.shots) ? state.shots : []).filter((s) => isObject(s) && typeof s.id === "string");
    const mineOf = (at) => Object.keys(isObject(by[me]) && isObject(by[me][at]) ? by[me][at] : {});
    return [
      ...mineOf("answers").filter((id) => !all.some((s) => s.id === id && s.g >= before)).map((id) => ({ del: { path: Spiral.mine("answers", id) } })),
      ...["sealed", "opened"].flatMap((at) => mineOf(at).filter((key) => Number(key.slice(5)) < before).map((key) => ({ del: { path: Spiral.mine(at, key) } }))),
      ...(others ? all : []).filter((s) => Number(s.g) < before).map((s) => ({ listRemove: { path: "shots", id: s.id } })),
    ].slice(0, TAKES);
  };

  // The score, from the answers each side gave the other.
  const hitsOn = (defender, shooter) => shotsBy(shooter).filter((s) => ["hit", "sunk"].includes(answersOf(defender)[s.id])).length;
  const hitsA = hitsOn(seats.who.B, seats.who.A), hitsB = hitsOn(seats.who.A, seats.who.B);
  const winner = hitsA === CELLS ? "A" : hitsB === CELLS ? "B" : null;
  useEffect(() => setOver(winner ? game : 0), [winner, game]);

  // CLASSIC RULES: a hit or a sunk ship keeps the turn, a miss passes it —
  // and a shot waiting for its answer holds everyone, since only the
  // defender's phone knows what it hit.
  const lastShot = shots.at(-1);
  const lastAnswer = lastShot ? answerTo(lastShot) : undefined;
  const pending = lastShot && lastAnswer === undefined ? lastShot : null;
  const turn = !lastShot ? "A" : pending ? null : lastAnswer === "miss" ? other(sideOf(lastShot.by)) : sideOf(lastShot.by);

  // THIS PHONE ANSWERS the shots at it, from the fleet only it holds — every
  // one not yet answered, in order, as soon as the post is open here. A hit
  // tells the shooter to fire again.
  const myAnswers = answersOf(me);
  const atMe = them ? shotsBy(them) : [];
  const unanswered = atMe.filter((s) => myAnswers[s.id] === undefined);
  const answering = useRef({});
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!battle || !mine || unanswered.length === 0) return;
    const waiting = unanswered.map((s) => s.id).join();
    if (answering.current.waiting !== waiting) answering.current = { waiting, tries: 0 };
    const asked = answering.current;
    if (asked.sent) return;
    asked.sent = true;
    const results = answersFor(mine, atMe);
    const ops = atMe.map((s, i) => [s, results[i]]).filter(([s]) => myAnswers[s.id] === undefined)
      .map(([s, r]) => ({ set: { path: Spiral.mine("answers", s.id), value: r } }));
    const [latest] = unanswered.slice(-1);
    const result = results[atMe.indexOf(latest)];
    const beaten = results.filter((r) => r !== "miss").length === CELLS;
    const line = every((w) => (beaten ? w.wins(first(them)) : w.shot(first(them), cellIn(w, latest.c), w.result[result])));
    const told = beaten ? { result: them } : result !== "miss" ? { turn: them } : {};
    // The phone's own answer, not a move, and the whole battle waits for it: a
    // refused one, or one the room lost twice, goes out again. The app says
    // each refusal to someone who did nothing, so each waits longer.
    const later = (e) => {
      if (e?.code === "full") return;
      const seconds = Math.min(600, (e ? 15 : 3) * 2 ** asked.tries);
      asked.tries += 1;
      setTimeout(() => { asked.sent = false; redraw((n) => n + 1); }, seconds * 1000);
    };
    put({ batch: { ops: [...ops, myStamp] } }, summary({ line, ...told })).then(later, later);
    if (asked.tries > 0) return;
    sound(result === "miss" ? "tick" : "lose");
    if (result !== "miss") haptic("warning");
  });

  // Where a shot landed stays on the board a moment before the turn moves
  // the view on: the shooter sees their miss on the enemy's waters, the
  // defender sees the hit on their own (§ 5.80). A result is shown, not
  // switched away from.
  const [hold, setHold] = useState(null);
  const answered = lastShot && lastAnswer !== undefined ? `${lastShot.id}:${lastAnswer}` : "";
  useChanged(answered, (now) => {
    if (!now || !lastShot) return;
    // Someone watching sees it land too, on the waters it was fired at.
    if (!mySide) {
      setHold({ side: sideOf(lastShot.by), id: lastShot.id });
      return;
    }
    const mineShot = lastShot.by === me;
    setHold({ view: mineShot ? "theirs" : "mine", id: lastShot.id });
    if (mineShot) {
      sound(lastAnswer === "miss" ? "tick" : "pop");
      haptic(lastAnswer === "miss" ? "light" : "success");
    }
  });
  useEffect(() => {
    if (!hold) return undefined;
    const t = setTimeout(() => setHold(null), 1800);
    return () => clearTimeout(t);
  }, [hold]);

  // The shot lands where it is being watched: a miss throws up a white
  // splash ring, a hit an orange flash with sparks and a jolt of the cell.
  useChanged(answered, (now) => {
    if (!now || !lastShot) return;
    setTimeout(() => {
      const board = document.querySelector(".s-board");
      const at = board?.children[lastShot.c];
      if (!at) return;
      const ring = at.querySelector(".sb-ring");
      const miss = lastAnswer === "miss";
      if (ring) {
        ring.style.setProperty("--ring", miss ? "#e0f2fe" : "#fb923c");
        animate(ring, [{ transform: "scale(0.2)", opacity: 1 }, { transform: "scale(1.5)", opacity: 0 }], { duration: miss ? 650 : 520, easing: EASE.out, fill: "none" });
      }
      const mark = at.querySelector(".sb-miss, .sb-hit, .sb-x");
      animate(mark, [{ transform: "scale(0)" }, { transform: "scale(1)" }], { easing: { stiffness: 420, damping: 16 }, fill: "none" });
      if (!miss) {
        animate(at, [{ transform: "translate(0, 0)" }, { transform: "translate(-2px, 1px)" }, { transform: "translate(2px, -1px)" }, { transform: "translate(-1px, 0)" }, { transform: "translate(0, 0)" }], { duration: 300, easing: EASE.out, fill: "none" });
        const b = board.getBoundingClientRect(), c = at.getBoundingClientRect();
        burst(board, { from: [(c.left + c.width / 2 - b.left) / b.width, (c.top + c.height / 2 - b.top) / b.height], colors: ["#fde68a", "#fb923c", "#ef4444", "#ffffff"], count: lastAnswer === "sunk" ? 26 : 14, spread: lastAnswer === "sunk" ? 0.32 : 0.18 });
      }
    }, 0);
  });
  // A battle won: the whole board flashes once and the confetti flies.
  useChanged(winner ?? "", (now) => {
    if (now) setTimeout(() => burst(document.querySelector(".s-scene"), { from: [0.5, 0.4], count: 30 }), 500);
  });

  // The fleet on the stocks: dealt on this phone, dealt again on «shuffle».
  const [draft, setDraft] = useState(place);
  const sealedHere = fleet.sealed.includes(me);
  // Two people starting at once both ask for the first seat, and one gets it: the
  // other's fleet is sealed all the same, and final, so they are given the seat
  // left. Refused or lost, it is asked for again, later each time.
  const unseated = sealedHere && !mySide && !seats.full;
  const seated = useRef(0);
  useEffect(() => {
    if (!unseated) return undefined;
    const t = setTimeout(() => {
      seated.current += 1;
      seats.sit(seats.who.A ? "B" : "A").catch(() => {});
    }, 1000 * 4 ** seated.current);
    return () => clearTimeout(t);
  }, [unseated, seats.who.A]);
  // Shuffled: the new fleet rises out of the water, a ship at a time.
  const shuffle = () => {
    const next = place();
    setDraft(next);
    haptic("light");
    setTimeout(() => {
      const board = document.querySelector(".s-board");
      next.forEach((ship, k) => ship.forEach((x) => animate(board?.children[x]?.querySelector(".sb-hull"), [{ transform: "translateY(30%) scale(0.7)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 380, delay: k * 60, easing: EASE.out })));
    }, 0);
  };
  const setup = !sealedHere && (mySide !== null || !seats.full) && !winner;

  const launch = async () => {
    // A write beside the fleet's own only when it is needed: the day `FreeSeat`
    // counts from doesn't need every move's minute.
    const tidying = [...(mySide && now - movedAt < 60 * 60_000 ? [] : [myStamp]), ...forget(game - 1, false)];
    haptic("medium");
    sound("pop");
    let side = mySide;
    // A refused seat or fleet is said in the head; the fleet stays to launch.
    try {
      if (!side) {
        side = !seats.who.A ? "A" : "B";
        await wrote(seats.sit(side));
      }
      if (tidying.length) put({ batch: { ops: tidying } })?.catch?.(() => {});
      await wrote(fleet.seal(draft, summary({ line: every((w) => w.onStation), ...seats.ping(other(side)) })));
    } catch { /* said */ }
  };

  const fire = (c) => {
    if (!battle || winner || !mySide || turn !== mySide || !them) return;
    if (shotsBy(me).some((s) => s.c === c)) return;
    apply({ batch: { ops: [{ listAppend: { path: "shots", item: { id: Math.random().toString(36).slice(2, 8), g: game, by: me, c } } }, stamp, ...forget(game)] } },
      summary({ line: every((w) => w.fire(cellIn(w, c))), turn: them }));
    setHold(null);
    sound("tap");
    haptic("light");
  };

  const cleared = [{ set: { path: "game", value: game + 1 } }];
  const reset = () => {
    // By number, not `incr`: the first game is 1 with nothing stored, and
    // adding 1 to nothing left the finished game on the board. Two people
    // pressing at once land on the same game.
    newGame([...cleared, stamp], summary({ line: every((w) => w.fresh) }));
    setDraft(place());
    sound("pop");
  };

  // Whoever gets up takes their game with them: nobody else can.
  const clear = () => {
    newGame([...cleared, stamp, ...forget(game + 1)]);
    setDraft(place());
  };
  // The seat and the game in one action: moves are their players'.
  const freeSeat = (seat, said) => {
    newGame([{ del: { path: ["seats", seat] } }, ...cleared, stamp, ...forget(game + 1)], said);
    setDraft(place());
  };
  // Whom the battle waits for: a fleet not yet out, a phone that has not
  // answered a shot, or whoever has the next shot.
  const holding = winner ? undefined
    : !battle ? ["A", "B"].find((s) => seats.who[s] && seats.who[s] !== me && !fleet.sealed.includes(seats.who[s]))
    : pending ? other(sideOf(pending.by))
    : turn;

  // Honest answers, checked once both fleets are open.
  const cheated = (defender, shooter) => {
    const ships = defender ? fleet.opened[defender] : undefined;
    if (!isFleet(ships)) return false;
    const theirs = shotsBy(shooter);
    const expected = answersFor(ships, theirs);
    return theirs.some((s, i) => answersOf(defender)[s.id] !== undefined && answersOf(defender)[s.id] !== expected[i]);
  };
  const liar = [seats.who.A, seats.who.B].find((u, i) => u && (fleet.broken.includes(u) || cheated(u, i === 0 ? seats.who.B : seats.who.A)));

  // Whose waters are on the board. A player sees the enemy's on their turn,
  // while their own shot waits for its answer and while its result is held;
  // their own while the other fires. Anyone else watches the waters being
  // fired at, the last shot's until its result has been seen.
  const firingSide = pending ? sideOf(pending.by) : turn ?? "A";
  const watchedSide = hold?.side && hold.id === lastShot?.id ? hold.side : firingSide;
  const viewing = !mySide ? null
    : winner ? "theirs"
    : hold ? hold.view
    : pending ? (pending.by === me ? "theirs" : "mine")
    : turn === mySide ? "theirs" : "mine";
  const target = mySide ? (viewing === "mine" ? me : them) : seats.who[other(watchedSide)];
  const attacker = mySide ? (viewing === "mine" ? them : me) : seats.who[watchedSide];
  const showingMine = battle && mySide !== null && target === me;

  const waters = (defender, shooter, withShips) => {
    const cells = Array.from({ length: N * N }, () => ({ ship: false, mark: "" }));
    const ships = withShips ? (defender === me ? (mine ?? (setup ? draft : [])) : fleet.opened[defender]) : undefined;
    if (isFleet(ships)) {
      const parts = partsOf(ships);
      ships.flat().forEach((x) => { cells[x].ship = true; cells[x].part = parts[x]; });
    }
    const answers = answersOf(defender);
    const theirShots = shooter ? shotsBy(shooter) : [];
    const sunkCells = new Set();
    for (const s of theirShots) {
      const a = answers[s.id];
      cells[s.c].mark = a === undefined ? "?" : a === "miss" ? "•" : "✕";
      if (s.id === lastShot?.id) cells[s.c].last = true;
      if (a === "sunk") {
        // The ship it finished: the hits joined to it in a line.
        const hit = new Set(theirShots.filter((t) => ["hit", "sunk"].includes(answers[t.id])).map((t) => t.c));
        const stack = [s.c];
        while (stack.length) {
          const x = stack.pop();
          if (sunkCells.has(x)) continue;
          sunkCells.add(x);
          for (const y of [x - N, x + N, x % N ? x - 1 : -1, x % N < N - 1 ? x + 1 : -1]) if (y >= 0 && y < N * N && hit.has(y)) stack.push(y);
        }
      }
    }
    // Around a sunk ship there is only water.
    for (const x of sunkCells) {
      cells[x].sunk = true;
      const r = Math.floor(x / N), c = x % N;
      for (let dr = -1; dr <= 1; dr += 1) for (let dc = -1; dc <= 1; dc += 1) {
        const rr = r + dr, cc = c + dc;
        if (rr >= 0 && rr < N && cc >= 0 && cc < N && !cells[rr * N + cc].mark) cells[rr * N + cc].mark = "·";
      }
    }
    return cells;
  };

  const shown = setup || (!battle && sealedHere)
    ? waters(me, undefined, true)
    : waters(target, attacker, showingMine || Boolean(winner));
  const miniShown = battle && mySide ? (showingMine ? waters(them, me, false) : waters(me, them, true)) : null;
  const myTurn = battle && !winner && mySide !== null && turn === mySide;

  // What the last shot did, as the one looking at it reads it.
  const lastLine = () => {
    if (!lastShot) return null;
    const cell = cellIn(w, lastShot.c);
    if (lastAnswer === undefined) return lastShot.by === me ? w.waitAnswer(cell, first(them)) : w.fired(first(lastShot.by), cell);
    if (lastShot.by !== me) return w.shot(first(lastShot.by), cell, w.result[lastAnswer]);
    return lastAnswer === "miss" ? w.mineMiss(cell) : w.mineHit(cell, w.result[lastAnswer]);
  };

  const title = winner ? (seats.who[winner] === me ? w.won : w.lost(first(seats.who[winner])))
    // Before the battle: «place your fleet» to a player, and to everyone
    // else who is already waiting for them.
    : setup ? (mySide || (!seats.who.A && !seats.who.B) ? w.setup : !seats.full ? w.waitsFor(first(seats.who.A ?? seats.who.B)) : w.title)
    : !battle ? w.fleetReady
    : myTurn || pending?.by === me ? w.yourShot : w.theirShot(first(seats.who[firingSide]));
  // The line stays while the head says what it said when the write was
  // turned away: a move, a turn or a result coming in takes it off.
  const failedAt = useRef(null);
  const refused = failed && (failedAt.current === null || failedAt.current === title);
  useEffect(() => {
    if (!failed) failedAt.current = null;
    else if (failedAt.current === null) failedAt.current = title;
    else if (failedAt.current !== title) setFailed(false);
  }, [failed, title]);
  const status = liar ? w.cheat(first(liar))
    : sealedHere && !mine && !winner && battle ? w.elsewhere
    : !battle && sealedHere ? (them ? w.waitFleet(first(them)) : w.waitPlayer)
    : battle && !winner && lastShot ? lastLine()
    : battle ? w.score(mySide ? hitsOn(them, me) : hitsA, mySide ? hitsOn(me, them) : hitsB)
    : seats.full && !mySide ? w.watch : "";

  const cell = (x, i, tap) => {
    const hit = x.mark === "✕";
    return (
      <div
        key={i}
        role="gridcell"
        aria-label={`${cellIn(w, i)}: ${hit ? w.result.hit : x.mark === "•" || x.mark === "·" ? w.result.miss : x.ship ? w.ship : w.water}`}
        onClick={tap ? () => fire(i) : undefined}
        className={`sb-cell${tap ? " sb-cell--aim" : ""}${x.last ? " sb-last" : ""}`}
      >
        {(x.ship || x.sunk) && <span className={`sb-hull sb-hull--${x.part?.dir ?? "h"} sb-${x.part?.at ?? "single"}${x.sunk ? " sb-hull--sunk" : ""}`} />}
        {x.mark === "•" && <span className="sb-miss" />}
        {x.mark === "·" && <span className="sb-near" />}
        {hit && (x.sunk || x.ship ? <span className="sb-x" /> : <span className="sb-hit" />)}
        {x.mark === "?" && <span className="sb-aim" />}
        {x.last && <span className="sb-ring" />}
      </div>
    );
  };
  const mini = (cells) => (
    <div aria-hidden="true" className="sb-mini">
      {cells.map((x, i) => (
        <span key={i} style={{ background: x.mark === "✕" ? "#ef4444" : x.ship ? "#94a3b8" : x.mark === "•" ? "rgb(224 242 254 / 0.45)" : "transparent", borderRadius: x.mark === "•" ? "50%" : 1 }} />
      ))}
    </div>
  );
  const BOARD = {
    borderRadius: 10,
    background: "radial-gradient(90% 70% at 30% 20%, rgb(56 189 248 / 0.22), transparent 70%), repeating-radial-gradient(circle at 70% 120%, rgb(186 230 253 / 0.05) 0 2px, transparent 2px 14px), linear-gradient(180deg, #075985, #0c4a6e 60%, #082f49)",
    boxShadow: "0 0 0 2px rgb(125 211 252 / 0.35), 0 10px 22px rgb(2 6 23 / 0.5)",
    position: "relative",
  };

  return (
    <Scene theme="arcade" bg="radial-gradient(120% 80% at 50% 0%, #0e3a5c, #071a2e 70%)">
      <style>{CSS}</style>
      <Stack>
        <Titled line={refused ? w.failed : null}>{title}</Titled>
        <Board cols={N} style={BOARD}>{shown.map((x, i) => cell(x, i, myTurn && !showingMine && !x.mark))}</Board>
        {setup ? (
          <Row between>
            <Button variant="secondary" onPress={shuffle}>{w.shuffle}</Button>
            <Button onPress={launch}>{w.ready}</Button>
          </Row>
        ) : winner ? (
          <Row between>
            <Meta>{status}</Meta>
            <Button onPress={reset}>{w.newGame}</Button>
          </Row>
        ) : (
          <div className="sb-foot">
            {miniShown && mini(miniShown)}
            <Meta truncate style={{ minWidth: 0 }}>{status}</Meta>
          </div>
        )}
        <Only in="expanded">
          <Meta>{seats.who.A ? first(seats.who.A) : "—"} {hitsA}/{CELLS} · {seats.who.B ? first(seats.who.B) : "—"} {hitsB}/{CELLS}</Meta>
          <FreeSeat w={w} seats={seats} members={members} seat={holding} now={now} at={movedAt} onFree={freeSeat} />
          <SeatTools w={w} seats={seats} members={members} free={!seats.who.A ? "A" : !seats.who.B ? "B" : undefined} live={battle && !winner} onLeave={clear} wrote={wrote} />
        </Only>
      </Stack>
    </Scene>
  );
}
