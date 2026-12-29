import { useRef, useState, useEffect } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useSeats, useSealed, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Fill, Row, Text, Meta, Button, Only } from "@spiral/ui";
import { animate, burst, EASE } from "@spiral/play";

const WIN = 3; // rounds to win the match

const IDLE_MS = 24 * 60 * 60_000; // a day without a move: see FreeSeat

const KEEP = 10; // rounds before this match a player's moves stay in the room: see `forget`

// The post's own words, in the language of whoever is looking at it. A move
// is «in the envelope» until it is opened — the seal, in words a person uses.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    giveUp: "Звільнити місце", freeSeat: (n) => `Звільнити місце: ${n}`, freed: (b) => `звільнено місце: ${b}`, sure: "Точно? Партія закінчиться", left: "місце звільнено", call: (n) => `Покликати: ${n}`, called: (b) => `запрошення до гри: ${b}`,
    title: "Камінь, ножиці, папір", move: { rock: "Камінь", scissors: "Ножиці", paper: "Папір" },
    round: (n, a, b) => `Раунд ${n} · ${a}:${b}`, won: (n, a, b) => `${n} перемагає · ${a}:${b}`, youWon: (a, b) => `Ви перемогли · ${a}:${b}`, win: (a, b) => `перемога · ${a}:${b}`, duel: (k, a, b, r) => `раунд ${k}: ${a} проти ${b} — ${r}`, roundWon: "перемога",
    pick: "Ваш хід — обирайте", theirs: (n) => `${n}: хід уже в конверті — обирайте`, sealed: (n) => `Ваш хід у конверті · ${n} ще обирає`,
    opens: (n) => `Чекаємо, поки ${n} відкриє свій хід`, alone: "Ваш хід у конверті · чекаємо на суперника", elsewhere: "Ваш хід зроблено на іншому телефоні — відкрийте пост там",
    watch: "Двоє грають, решта дивиться", take: "Оберіть — і ви в грі", draw: "нічия", roundOf: (n) => `раунд ${n}`,
    last: (k, a, b, w) => `Раунд ${k}: ${a} · ${b} — ${w}`, again: "Ще матч", fresh: "Новий матч", broken: (n) => `${n}: відкритий хід не той, що в конверті`,
    inEnvelope: "хід у конверті", plays: "у грі", history: "Раунди", you: "ви", bestOf: `До ${WIN} перемог`,
    You: "Ви", yourMove: "ваш хід", chosen: "обрано", thinking: "обирає…", open: "грайте!", waitChip: "чекаємо…", opening: "Відкриваємо…", roundYours: "Раунд ваш!", roundTo: (n) => `Раунд за: ${n}`, drawAgain: "Нічия — ще раз",
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    giveUp: "Освободить место", freeSeat: (n) => `Освободить место: ${n}`, freed: (b) => `освобождено место: ${b}`, sure: "Точно? Партия закончится", left: "место освобождено", call: (n) => `Позвать: ${n}`, called: (b) => `приглашение в игру: ${b}`,
    title: "Камень, ножницы, бумага", move: { rock: "Камень", scissors: "Ножницы", paper: "Бумага" },
    round: (n, a, b) => `Раунд ${n} · ${a}:${b}`, won: (n, a, b) => `${n} побеждает · ${a}:${b}`, youWon: (a, b) => `Вы победили · ${a}:${b}`, win: (a, b) => `победа · ${a}:${b}`, duel: (k, a, b, r) => `раунд ${k}: ${a} против ${b} — ${r}`, roundWon: "победа",
    pick: "Ваш ход — выбирайте", theirs: (n) => `${n}: ход уже в конверте — выбирайте`, sealed: (n) => `Ваш ход в конверте · ${n} ещё выбирает`,
    opens: (n) => `Ждём, пока ${n} откроет свой ход`, alone: "Ваш ход в конверте · ждём соперника", elsewhere: "Ваш ход сделан на другом телефоне — откройте пост там",
    watch: "Двое играют, остальные смотрят", take: "Выберите — и вы в игре", draw: "ничья", roundOf: (n) => `раунд ${n}`,
    last: (k, a, b, w) => `Раунд ${k}: ${a} · ${b} — ${w}`, again: "Ещё матч", fresh: "Новый матч", broken: (n) => `${n}: открытый ход не тот, что в конверте`,
    inEnvelope: "ход в конверте", plays: "в игре", history: "Раунды", you: "вы", bestOf: `До ${WIN} побед`,
    You: "Вы", yourMove: "ваш ход", chosen: "выбрано", thinking: "выбирает…", open: "играйте!", waitChip: "ждём…", opening: "Открываем…", roundYours: "Раунд ваш!", roundTo: (n) => `Раунд за: ${n}`, drawAgain: "Ничья — ещё раз",
  },
  en: {
    failed: "Couldn't save that — try again",
    giveUp: "Give up seat", freeSeat: (n) => `Free ${n}'s seat`, freed: (b) => `freed ${b}'s seat`, sure: "Sure? This ends the game", left: "gave up the seat", call: (n) => `Invite ${n}`, called: (b) => `invited ${b} to play`,
    title: "Rock, paper, scissors", move: { rock: "Rock", scissors: "Scissors", paper: "Paper" },
    round: (n, a, b) => `Round ${n} · ${a}:${b}`, won: (n, a, b) => `${n} wins · ${a}:${b}`, youWon: (a, b) => `You win · ${a}:${b}`, win: (a, b) => `won · ${a}:${b}`, duel: (k, a, b, r) => `round ${k}: ${a} vs ${b} — ${r}`, roundWon: "won",
    pick: "Your move — pick one", theirs: (n) => `${n}'s move is sealed — your pick`, sealed: (n) => `Your move is sealed · ${n} is picking`,
    opens: (n) => `Waiting for ${n} to open their move`, alone: "Your move is sealed · waiting for an opponent", elsewhere: "You moved on another phone — open the post there",
    watch: "Two play, the rest watch", take: "Pick one to play", draw: "a draw", roundOf: (n) => `round ${n}`,
    last: (k, a, b, w) => `Round ${k}: ${a} · ${b} — ${w}`, again: "Another match", fresh: "New match", broken: (n) => `${n} opened a move other than the sealed one`,
    inEnvelope: "sealed a move", plays: "joined", history: "Rounds", you: "you", bestOf: `First to ${WIN} wins`,
    You: "You", yourMove: "your move", chosen: "picked", thinking: "picking…", open: "join in", waitChip: "waiting…", opening: "Opening…", roundYours: "Your round!", roundTo: (n) => `${n} takes the round`, drawAgain: "Draw — go again",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

const MOVES = ["rock", "scissors", "paper"];
const HAND = { rock: "✊", scissors: "✌️", paper: "✋" };
const BEATS = { rock: "scissors", scissors: "paper", paper: "rock" };
const winnerOf = (a, b) => (a === b ? null : BEATS[a] === b ? "A" : "B");

const CSS = `
.rps-stage { container-type: size; position: relative; height: 100%; }
.rps-duel { --hw: min(38cqw, 57cqh); position: absolute; inset: 0; display: flex; justify-content: center; align-items: center; gap: 7cqw; }
.rps-side { display: flex; flex-direction: column; align-items: center; gap: 3cqh; min-width: 0; }
.rps-hop { transition: transform 0.4s var(--s-ease-out); }
.rps-card { position: relative; width: var(--hw); aspect-ratio: 3 / 4; }
.rps-face { position: absolute; inset: 0; border-radius: 16% / 12%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; transition: filter 0.4s var(--s-ease-out); box-shadow: 0 3cqmin 7cqmin rgb(0 0 0 / 0.35); }
.rps-front { color: #5b0f1f; gap: calc(var(--hw) * 0.07);
  background-color: #fdb4be;
  background-image: repeating-linear-gradient(45deg, rgb(91 15 31 / 0.07) 0 calc(var(--hw) * 0.05), transparent 0 calc(var(--hw) * 0.1)), repeating-linear-gradient(-45deg, rgb(91 15 31 / 0.07) 0 calc(var(--hw) * 0.05), transparent 0 calc(var(--hw) * 0.1)), linear-gradient(160deg, #ffe4e6, #fda4af);
  box-shadow: inset 0 0 0 calc(var(--hw) * 0.045) rgb(255 255 255 / 0.55), 0 3cqmin 7cqmin rgb(0 0 0 / 0.35); }
.rps-front small { font-size: calc(var(--hw) * 0.12); font-weight: 700; line-height: 1.2; background: rgb(255 255 255 / 0.72); padding: calc(var(--hw) * 0.02) calc(var(--hw) * 0.07); border-radius: 999px; max-width: 92%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rps-back { background: #ffffff; color: #5b0f1f; font-size: calc(var(--hw) * 0.48); line-height: 1; }
.rps-lost .rps-face { filter: saturate(0.25) brightness(0.72); }
.rps-badge { position: relative; width: calc(var(--hw) * 0.44); aspect-ratio: 1; border-radius: 50%; display: grid; place-items: center; font-weight: 800; font-size: calc(var(--hw) * 0.22); line-height: 1; background: #5b0f1f; color: #ffe4e6; box-shadow: 0 0 0 calc(var(--hw) * 0.03) #ffffff, 0 calc(var(--hw) * 0.03) calc(var(--hw) * 0.08) rgb(91 15 31 / 0.35); }
.rps-badge--them { background: #f9a8d4; color: #5b0f1f; }
.rps-badge--empty { background: rgb(91 15 31 / 0.18); color: #5b0f1f; box-shadow: 0 0 0 calc(var(--hw) * 0.03) rgb(255 255 255 / 0.7); }
.rps-badge--nudge { animation: rps-nudge 2.4s var(--s-ease-in-out) infinite; }
.rps-mark { position: relative; display: inline-grid; }
.rps-tick { position: absolute; right: -8%; bottom: -8%; width: calc(var(--hw) * 0.185); aspect-ratio: 1; border-radius: 50%; background: #15803d; color: #ffffff; font-style: normal; font-size: calc(var(--hw) * 0.12); display: grid; place-items: center; box-shadow: 0 0 0 calc(var(--hw) * 0.025) #ffffff; }
@keyframes rps-nudge { 0%, 70%, 100% { transform: scale(1); } 80% { transform: scale(1.08); } 90% { transform: scale(0.98); } }
.rps-name { display: flex; align-items: center; gap: 1.6cqw; max-width: calc(var(--hw) * 1.15); font-weight: 700; font-size: min(7.6cqh, 15px); line-height: 1; }
.rps-name b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; opacity: 0.92; }
.rps-name span { flex: none; min-width: 1.5em; padding: 0.18em 0.4em; border-radius: 999px; background: rgb(0 0 0 / 0.28); text-align: center; font-variant-numeric: tabular-nums; }
.rps-picks { display: flex; gap: 2.4cqi; }
.rps-picks .s-button.s-button--secondary { flex: 1 1 0; min-width: 0; border-radius: 999px; background: rgb(0 0 0 / 0.26); color: inherit; font-size: clamp(20px, 6.2cqi, 30px); line-height: 1.2; padding: 1.8cqi 0; transition: transform 0.18s var(--s-ease-out), opacity 0.2s; }
.rps-picks .s-button.s-button--secondary:active:not(:disabled) { transform: scale(0.95); background: rgb(0 0 0 / 0.36); }
.rps-picks .s-button:disabled { opacity: 0.45; }
.rps-status { font-size: clamp(12px, 3.9cqi, 16px); font-weight: 700; text-align: center; line-height: 1.25; min-height: 1.25em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rps-status--win { color: #fde68a; }
@media (prefers-reduced-motion: reduce) { .rps-badge--nudge { animation: none; } .rps-hop, .rps-face { transition: none; } }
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
  // When the game last moved: what `FreeSeat` counts from. A new match writes
  // it for the room; a move, in its player's own corner. Both often pick in the
  // same moment, and one of two such writes loses its place in the room: all in
  // its author's corner, it is sent again by itself, and nobody is told that
  // their move didn't count.
  const stamp = { set: { path: "at", value: now ?? 0 } };
  const myStamp = { set: { path: Spiral.mine("at"), value: now ?? 0 } };
  const seats = useSeats(["A", "B"]);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;
  const first = (id) => (members?.find((m) => m.userId === id)?.displayName ?? id?.replace(/^@/, "").split(":")[0] ?? "—").split(" ")[0];

  // The match so far, from what the room holds: a round is played when both
  // players have opened their move for it. The round being played is
  // checked against its seals by `useSealed`; played ones stay as opened.
  const from = Number(state.from) || 1;
  const by = isObject(state.by) ? state.by : {};
  const openedIn = (user, k) => {
    const o = user && isObject(by[user]) && isObject(by[user].opened) ? by[user].opened[`r${k}`] : undefined;
    return isObject(o) && MOVES.includes(o.v) ? o.v : undefined;
  };
  const movedAt = Math.max(...[state.at, by[seats.who.A]?.at, by[seats.who.B]?.at].map((at) => Number(at) || 0));
  const rounds = [];
  const score = { A: 0, B: 0 };
  for (let k = from; score.A < WIN && score.B < WIN; k += 1) {
    const a = openedIn(seats.who.A, k), b = openedIn(seats.who.B, k);
    if (!a || !b) break;
    const win = winnerOf(a, b);
    if (win) score[win] += 1;
    rounds.push({ k, a, b, win });
  }
  const over = score.A === WIN || score.B === WIN;
  const current = from + rounds.length;
  const matchWinner = over ? (score.A === WIN ? "A" : "B") : null;
  const last = rounds.at(-1);

  // An evening of matches must not fill the post: the room's state holds
  // 16 KB (about sixty rounds of seals and openings) and this phone's corner
  // 8 KB, and past either no move goes in. So this player's moves of matches
  // long over are taken out of the room, each by its own name: nothing newer
  // can go with them, in whatever order the room hears it. As many as go in one
  // action with the move; the rest go with the next moves.
  const forget = (below) => ["sealed", "opened"].flatMap((at) => {
    const kept = isObject(by[me]) && isObject(by[me][at]) ? by[me][at] : {};
    return Object.keys(kept).filter((key) => Number(key.slice(1)) < below).map((key) => ({ del: { path: Spiral.mine(at, key) } }));
  }).slice(0, 48);
  // The corner forgets them with the first move of a match. Within one it
  // keeps every move: an opening the host turned away has to go out again.
  // Nor while this phone's own new match is on its way: turned away, it
  // brings the match before it back.
  const [starting, setStarting] = useState(false);
  const newMatch = (ops, said) => {
    setStarting(true);
    const settled = () => setStarting(false);
    Promise.resolve(apply({ batch: { ops } }, said)).then(settled, settled);
  };

  const players = [seats.who.A, seats.who.B];
  const other = (side) => (side === "A" ? "B" : "A");
  const sealedRound = useSealed(`r${current}`, {
    latestOnly: rounds.length === 0 && !starting,
    // The first player's phone opens the moment the second has moved.
    openWhen: (sealed) => Boolean(seats.who.A && seats.who.B) && players.every((u) => sealed.includes(u)),
    said: () => {
      const side = seats.who.A === me ? "A" : "B";
      const mine = sealedRound.mine, theirs = sealedRound.opened[seats.who[other(side)]];
      if (!mine || !theirs) return undefined;
      const a = side === "A" ? mine : theirs, b = side === "A" ? theirs : mine;
      const win = winnerOf(a, b);
      const sa = score.A + (win === "A" ? 1 : 0), sb = score.B + (win === "B" ? 1 : 0);
      const done = sa === WIN || sb === WIN;
      const them = seats.who[other(side)];
      const high = Math.max(sa, sb), low = Math.min(sa, sb);
      const line = every((w) => done
        ? (sa === WIN ? "A" : "B") === side ? w.win(high, low) : w.won(first(them), high, low)
        : w.duel(current - from + 1, HAND[mine], HAND[theirs], !win ? w.draw : win === side ? w.roundWon : first(them)));
      return summary({ line, ...(done ? { result: them } : { turn: them }) });
    },
  });

  // «Rock, paper, scissors — shoot!» (the pilot, 2026-11-13): when a round is
  // played while the post is open, this phone's card shakes, both cards flip
  // over on a spring, the winner hops and the loser dims. Until the cards
  // land the title, the score and the verdict keep the round before: nothing
  // is told before it is seen. A round played while the post was closed is
  // simply there, face up.
  const mySide = seats.who.A === me ? "A" : seats.who.B === me ? "B" : null;
  const theirSide = mySide ? other(mySide) : null;
  const order = mySide === "B" ? ["B", "A"] : ["A", "B"];
  const refs = useRef({});
  const stageRef = useRef(null);
  const statusRef = useRef(null);
  // `hold`: the round being turned over — itself (`r`), since a state without
  // this phone's opening, still on its way to the room, takes it from `rounds`
  // for a while. Its cards are face down (`back` false) or turned (`back` true)
  // but not landed; once turned (`done`) it lands as soon as the room has it.
  // `closing`: the round before going face down as the next one starts.
  const [hold, setHold] = useState(null);
  const [closing, setClosing] = useState(null);
  useEffect(() => { if (hold?.done && current !== hold.r.k) setHold(null); });
  // The round this phone turned over last: once, however often the room takes
  // its opening back and brings it again.
  const turned = useRef("");
  // A few frames' wait, so a face swap is painted before the next half
  // turns — a timer, because a post off screen gets no frames at all.
  const frame = () => new Promise((r) => setTimeout(r, 60));
  const turn = (el, from, to, options) => animate(el, [{ transform: `perspective(900px) rotateY(${from}deg)` }, { transform: `perspective(900px) rotateY(${to}deg)` }], options);
  const flip = async (sides, middle) => {
    await Promise.all(sides.map((s, i) => turn(refs.current[s]?.flip, 0, 90, { duration: 170, delay: i * 50, easing: EASE.in })));
    middle();
    await frame();
    // The second card a beat later — by a timer: a spring with a `delay`
    // commits its first frame in WebKit.
    await Promise.all(sides.map((s, i) => new Promise((r) => setTimeout(r, i * 50)).then(() => turn(refs.current[s]?.flip, -90, 0, { easing: { stiffness: 190, damping: 19 } }))));
  };

  const showLast = Boolean(last) && sealedRound.sealed.length === 0;
  useChanged(rounds.length, (n, before) => {
    if (n <= before) return;
    const r = rounds.at(-1);
    const done = score.A === WIN || score.B === WIN;
    const key = `${r.k}${r.a}${r.b}`;
    if (turned.current === key) return;
    turned.current = key;
    setHold({ r, back: false });
    (async () => {
      await frame();
      const shake = [
        { transform: "translateY(0) rotate(0deg)" },
        { transform: "translateY(-6px) rotate(-8deg)", offset: 0.2 },
        { transform: "translateY(0) rotate(7deg)", offset: 0.4 },
        { transform: "translateY(-4px) rotate(-5deg)", offset: 0.6 },
        { transform: "translateY(0) rotate(3deg)", offset: 0.8 },
        { transform: "translateY(0) rotate(0deg)" },
      ];
      await Promise.all((mySide ? [mySide] : order).map((s) => animate(refs.current[s]?.hop, shake, { duration: 550, easing: EASE.inOut, fill: "none" })));
      await flip(order, () => setHold({ r, back: true }));
      setHold({ r, back: true, done: true });
      sound(!r.win ? "tick" : r.win === mySide ? "win" : mySide ? "lose" : "pop");
      if (r.win && r.win === mySide) haptic("success");
      if (r.win) {
        animate(refs.current[r.win]?.hop, [{ transform: "translateY(0) scale(1)" }, { transform: "translateY(-8px) scale(1.12)", offset: 0.45 }, { transform: "translateY(0) scale(1.06)" }], { duration: 550, easing: EASE.out, fill: "none" });
        animate(refs.current[other(r.win)]?.hop, [{ transform: "scale(1)" }, { transform: "scale(0.9)" }], { duration: 400, easing: EASE.out, fill: "none" });
      }
      animate(statusRef.current, [{ opacity: 0, transform: "scale(0.6)" }, { opacity: 1, transform: "scale(1)" }], { easing: { stiffness: 460, damping: 20 }, fill: "none" });
      if (done && r.win) {
        const left = order.indexOf(r.win) === 0;
        burst(stageRef.current, { from: [left ? 0.3 : 0.7, 0.45], up: true, count: 30 });
      }
    })();
  });
  // The next round begins (someone picks): the last one goes face down.
  useChanged(showLast ? `up${last?.k}` : "down", (now, before) => {
    if (now !== "down" || !String(before).startsWith("up") || hold) return;
    setClosing(Number(String(before).slice(2)));
    (async () => {
      await frame();
      await flip(order, () => setClosing(null));
    })();
  });

  // What the post shows: the round being turned over is not counted yet.
  const shownRounds = hold ? rounds.filter((r) => r.k < hold.r.k) : rounds;
  const shownScore = { A: 0, B: 0 };
  for (const r of shownRounds) if (r.win) shownScore[r.win] += 1;
  const shownOver = shownScore.A === WIN || shownScore.B === WIN;
  const shownWinner = shownOver ? (shownScore.A === WIN ? "A" : "B") : null;
  const faceUp = hold ? (hold.back ? hold.r : null) : closing !== null ? rounds.find((r) => r.k === closing) ?? last : showLast ? last : null;
  const landed = faceUp && !hold ? faceUp : null;

  const iSealed = sealedRound.sealed.includes(me);
  const theySealed = theirSide && seats.who[theirSide] ? sealedRound.sealed.includes(seats.who[theirSide]) : false;
  // Two people starting at once both ask for the first seat, and one gets it: the
  // other's move is sealed all the same, and final, so they are given the seat
  // left. Refused or lost, it is asked for again, later each time.
  const unseated = iSealed && !over && !mySide && !seats.full;
  const seated = useRef(0);
  useEffect(() => {
    if (!unseated) return undefined;
    const t = setTimeout(() => {
      seated.current += 1;
      seats.sit(seats.who.A ? "B" : "A").catch(() => {});
    }, 1000 * 4 ** seated.current);
    return () => clearTimeout(t);
  }, [unseated, seats.who.A]);
  const canPick = !over && !iSealed && (mySide !== null || !seats.full);

  const pick = async (move) => {
    if (!canPick || hold) return;
    haptic("medium");
    sound("tap");
    let side = mySide;
    // A refused seat or move is said in the head; the move stays to make.
    try {
      if (!side) {
        side = !seats.who.A ? "A" : "B";
        await wrote(seats.sit(side, summary({ line: every((w) => w.plays) })));
      }
      const them = seats.who[other(side)];
      const theyMoved = them ? sealedRound.sealed.includes(them) : false;
      // Whoever moves first tells the other it is their move; whoever moves
      // second tells the first to open theirs.
      const told = theyMoved ? { turn: them } : seats.ping(other(side));
      // A write beside the move's own only when it is needed: the day `FreeSeat`
      // counts from doesn't need every move's minute.
      const tidying = [...(mySide && now - movedAt < 60 * 60_000 ? [] : [myStamp]), ...forget(from - KEEP)];
      if (tidying.length) put({ batch: { ops: tidying } })?.catch?.(() => {});
      await wrote(sealedRound.seal(move, summary({ line: every((w) => w.inEnvelope), ...told })));
    } catch { /* said */ }
  };

  // A new match from the next round; the other player is called to it.
  const reset = () => {
    newMatch([{ set: { path: "from", value: current } }, stamp], summary({ line: every((w) => w.fresh), ...(mySide ? seats.ping(other(mySide)) : {}) }));
    sound("pop");
  };

  // Past the round being played: a move already sealed in it stays out of
  // the next player's match.
  const cleared = [{ set: { path: "from", value: current + 1 } }];
  // Whoever gets up takes their moves with them: nobody else can.
  const clear = () => newMatch([...cleared, stamp, ...forget(current + 1)]);
  // The seat and the game in one action: moves are their players'.
  const freeSeat = (seat, said) => newMatch([{ del: { path: ["seats", seat] } }, ...cleared, stamp], said);
  // Whom the round waits for: a seat that has not moved, or whose phone has not
  // opened its move once both are in.
  const holding = over ? undefined : ["A", "B"].find((s) => {
    const user = seats.who[s];
    return user && user !== me && (!sealedRound.sealed.includes(user) || (sealedRound.sealed.length === 2 && sealedRound.opened[user] === undefined));
  });

  // The score from where this phone sits: its own side first, as the cards are.
  const [s1, s2] = order.map((s) => shownScore[s]);
  const title = shownOver
    ? (seats.who[shownWinner] === me ? w.youWon(WIN, Math.min(shownScore.A, shownScore.B)) : w.won(first(seats.who[shownWinner]), WIN, Math.min(shownScore.A, shownScore.B)))
    : !seats.who.A && !seats.who.B && rounds.length === 0 ? w.title
    : w.round(shownRounds.length + 1, s1, s2);
  // The line stays while the head says what it said when the write was
  // turned away: a move, a turn or a result coming in takes it off.
  const failedAt = useRef(null);
  const refused = failed && (failedAt.current === null || failedAt.current === title);
  useEffect(() => {
    if (!failed) failedAt.current = null;
    else if (failedAt.current === null) failedAt.current = title;
    else if (failedAt.current !== title) setFailed(false);
  }, [failed, title]);

  const waiting = sealedRound.broken.length ? w.broken(first(sealedRound.broken[0]))
    : !mySide ? (seats.full ? w.watch : sealedRound.sealed.length ? w.theirs(first(sealedRound.sealed[0])) : w.take)
    : iSealed && sealedRound.mine === undefined && sealedRound.opened[me] === undefined ? w.elsewhere
    : iSealed && !theySealed ? (seats.who[theirSide] ? w.sealed(first(seats.who[theirSide])) : w.alone)
    : iSealed && theySealed && sealedRound.opened[seats.who[theirSide]] !== undefined ? ""
    : iSealed && theySealed ? w.opens(first(seats.who[theirSide]))
    : theySealed ? w.theirs(first(seats.who[theirSide]))
    : w.pick;
  const verdict = landed ? (!landed.win ? w.drawAgain : landed.win === mySide ? w.roundYours : w.roundTo(first(seats.who[landed.win]))) : "";
  const status = hold ? w.opening : shownOver ? w.bestOf : landed ? verdict : waiting;
  const happy = !hold && landed && landed.win && landed.win === mySide;

  // One player's card. Face down it says where that player is: «?» for
  // your move, their initial with a green tick once they have picked (the
  // move itself stays in the envelope). Face up: the hand they played.
  const name = (user) => (user ? (user === me ? w.You : first(user)) : "—");
  const initial = (user) => Array.from(name(user))[0]?.toUpperCase() ?? "?";
  const card = (side) => {
    const user = seats.who[side];
    const mine = side === mySide;
    const up = faceUp ? (side === "A" ? faceUp.a : faceUp.b) : null;
    const won = landed && landed.win === side;
    const lost = landed && landed.win && landed.win !== side;
    // Face down while the round is being turned over: both have picked.
    const picked = hold ? true : Boolean(user && sealedRound.sealed.includes(user));
    const myMove = hold ? (side === "A" ? hold.r.a : hold.r.b) : sealedRound.mine;
    let badge, label;
    if (mine && !picked) {
      badge = <span className={`rps-badge${canPick ? " rps-badge--nudge" : ""}`}>?</span>;
      label = w.yourMove;
    } else if (!user) {
      // An empty seat is an invitation — and, to the one already sitting,
      // the other player being waited for.
      badge = <span className="rps-badge rps-badge--empty">?</span>;
      label = mySide ? w.waitChip : w.open;
    } else {
      // The tick sits beside the initial, not in it: a person's letter and a
      // «picked» mark are two things, and the ruler reads them as two.
      badge = (
        <span className="rps-mark">
          <span className={`rps-badge${mine ? "" : " rps-badge--them"}`}>{initial(user)}</span>
          {picked && <i className="rps-tick">✓</i>}
        </span>
      );
      label = picked ? (mine && myMove ? `${HAND[myMove]} ${w.chosen}` : w.chosen) : w.thinking;
    }
    return (
      <div key={side} className="rps-side">
        <div
          ref={(el) => { refs.current[side] = { ...refs.current[side], hop: el }; }}
          className={`rps-hop${lost ? " rps-lost" : ""}`}
          style={{ transform: won ? "scale(1.06)" : lost ? "scale(0.9)" : "none" }}
        >
          <div ref={(el) => { refs.current[side] = { ...refs.current[side], flip: el }; }} className="rps-card">
            {up
              ? <div className="rps-face rps-back" role="img" aria-label={`${name(user)}: ${HAND[up]}`}>{HAND[up]}</div>
              : <div className="rps-face rps-front">{badge}<small>{label}</small></div>}
          </div>
        </div>
        <div className="rps-name"><b>{name(user)}</b><span>{shownScore[side]}</span></div>
      </div>
    );
  };

  // The pilot's red table: a head, two cards, the three hands and a line.
  return (
    <Scene theme="party" bg="radial-gradient(110% 85% at 50% 0%, #c0284a, #5b0f1f 76%)">
      <style>{CSS}</style>
      <Stack>
        <Titled line={refused ? w.failed : null}>{title}</Titled>
        <Fill>
          <div ref={stageRef} className="rps-stage">
            <div className="rps-duel">{order.map(card)}</div>
          </div>
        </Fill>
        {shownOver ? (
          <Button onPress={reset}>{w.again}</Button>
        ) : mySide || !seats.full ? (
          <div className="rps-picks">
            {MOVES.map((m) => (
              <Button key={m} variant="secondary" disabled={!canPick || Boolean(hold)} onPress={() => pick(m)}><span role="img" aria-label={w.move[m]}>{HAND[m]}</span></Button>
            ))}
          </div>
        ) : null}
        <div ref={statusRef} className={`rps-status${happy ? " rps-status--win" : ""}`} aria-live="polite">{status}</div>
        <Only in="expanded">
          <Meta>{w.history}: {rounds.length ? rounds.map((r) => `${HAND[r.a]}${HAND[r.b]}`).join("  ") : "—"}</Meta>
          {last && <Meta>{w.last(last.k - from + 1, `${first(seats.who.A)} ${HAND[last.a]}`, `${first(seats.who.B)} ${HAND[last.b]}`, last.win ? first(seats.who[last.win]) : w.draw)}</Meta>}
          <FreeSeat w={w} seats={seats} members={members} seat={holding} now={now} at={movedAt} onFree={freeSeat} />
          <SeatTools w={w} seats={seats} members={members} free={!seats.who.A ? "A" : !seats.who.B ? "B" : undefined} live={rounds.length > 0 && !over} onLeave={clear} wrote={wrote} />
        </Only>
      </Stack>
    </Scene>
  );
}
