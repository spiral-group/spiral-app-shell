import { useMemo, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useSeats, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Row, Stack, Meta, Only } from "@spiral/ui";

const ROLLS = 3;
const BOXES = 13;
const BONUS_AT = 63;
const BONUS = 35;

const IDLE_MS = 24 * 60 * 60_000; // a day without a move: see FreeSeat

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    giveUp: "Звільнити місце", freeSeat: (n) => `Звільнити місце: ${n}`, freed: (a, b) => `${a} звільняє місце: ${b}`, sure: "Точно? Партія закінчиться", left: (n) => `${n} звільняє місце`, call: (n) => `Покликати: ${n}`, called: (a, b) => `${a} кличе до гри: ${b}`,
    title: "П'ять кубиків", yours: "Ваш кидок", turn: (n) => `Кидає: ${n}`, free: "місце вільне", you: "ви", roll: "Кинути", rollN: (n) => `Кинути (${n})`, pick: "Запишіть у клітинку", hold: "Торкніться кубика, щоб залишити",
    start: "Кидайте — і ви в грі", watch: "Двоє грають, решта дивиться", wrote: (n, c, p) => `${n}: ${c} · ${p}`, won: (n, a, b) => `${n} перемагає · ${a}:${b}`, draw: (a) => `Нічия · ${a}:${a}`, newGame: "Нова гра", fresh: "Нова гра",
    names: ["Одиниці", "Двійки", "Трійки", "Четвірки", "П'ятірки", "Шістки", "Три однакові", "Чотири однакові", "Три й два", "Мала низка", "Велика низка", "П'ять однакових", "Будь-що"],
    die: (i, v, kept) => `Кубик ${i}: ${v || "ще не кинуто"}${kept ? ", залишено" : ""}`, used: (p) => `записано ${p}`, could: (p) => `можна ${p}`, bonus: "Бонус", total: "Разом", rule: `Сума верхніх шести клітинок від ${BONUS_AT} дає ще ${BONUS}`,
  },
  ru: {
    giveUp: "Освободить место", freeSeat: (n) => `Освободить место: ${n}`, freed: (a, b) => `${a} освобождает место: ${b}`, sure: "Точно? Партия закончится", left: (n) => `${n} освобождает место`, call: (n) => `Позвать: ${n}`, called: (a, b) => `${a} зовёт в игру: ${b}`,
    title: "Пять кубиков", yours: "Ваш бросок", turn: (n) => `Бросает: ${n}`, free: "место свободно", you: "вы", roll: "Бросить", rollN: (n) => `Бросить (${n})`, pick: "Запишите в клетку", hold: "Коснитесь кубика, чтобы оставить",
    start: "Бросайте — и вы в игре", watch: "Двое играют, остальные смотрят", wrote: (n, c, p) => `${n}: ${c} · ${p}`, won: (n, a, b) => `${n} побеждает · ${a}:${b}`, draw: (a) => `Ничья · ${a}:${a}`, newGame: "Новая игра", fresh: "Новая игра",
    names: ["Единицы", "Двойки", "Тройки", "Четвёрки", "Пятёрки", "Шестёрки", "Три одинаковых", "Четыре одинаковых", "Три и два", "Малый ряд", "Большой ряд", "Пять одинаковых", "Что угодно"],
    die: (i, v, kept) => `Кубик ${i}: ${v || "ещё не брошен"}${kept ? ", оставлен" : ""}`, used: (p) => `записано ${p}`, could: (p) => `можно ${p}`, bonus: "Бонус", total: "Всего", rule: `Сумма верхних шести клеток от ${BONUS_AT} даёт ещё ${BONUS}`,
  },
  en: {
    giveUp: "Give up seat", freeSeat: (n) => `Free ${n}'s seat`, freed: (a, b) => `${a} freed ${b}'s seat`, sure: "Sure? This ends the game", left: (n) => `${n} gave up the seat`, call: (n) => `Invite ${n}`, called: (a, b) => `${a} invites ${b} to play`,
    title: "Five dice", yours: "Your roll", turn: (n) => `${n} to roll`, free: "seat open", you: "you", roll: "Roll", rollN: (n) => `Roll (${n})`, pick: "Write it in a box", hold: "Tap a die to keep it",
    start: "Roll to join the game", watch: "Two play, the rest watch", wrote: (n, c, p) => `${n}: ${c} · ${p}`, won: (n, a, b) => `${n} wins · ${a}:${b}`, draw: (a) => `Draw · ${a}:${a}`, newGame: "New game", fresh: "New game",
    names: ["Ones", "Twos", "Threes", "Fours", "Fives", "Sixes", "Three alike", "Four alike", "Three and two", "Short run", "Long run", "Five alike", "Anything"],
    die: (i, v, kept) => `Die ${i}: ${v || "not rolled"}${kept ? ", kept" : ""}`, used: (p) => `written ${p}`, could: (p) => `could score ${p}`, bonus: "Bonus", total: "Total", rule: `${BONUS_AT} or more in the top six boxes adds ${BONUS}`,
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

const MARKS = ["1", "2", "3", "4", "5", "6", "3×", "4×", "3+2", "1–4", "1–5", "5×", "Σ"];
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

const sum = (d) => d.reduce((a, b) => a + b, 0);
const counts = (d) => [1, 2, 3, 4, 5, 6].map((f) => d.filter((x) => x === f).length);
const longest = (d) => {
  let best = 0, run = 0;
  for (let f = 1; f <= 6; f += 1) { run = d.includes(f) ? run + 1 : 0; best = Math.max(best, run); }
  return best;
};
const value = (c, d) => {
  if (c < 6) return d.filter((x) => x === c + 1).length * (c + 1);
  const n = counts(d);
  if (c === 6) return Math.max(...n) >= 3 ? sum(d) : 0;
  if (c === 7) return Math.max(...n) >= 4 ? sum(d) : 0;
  if (c === 8) return n.includes(3) && n.includes(2) ? 25 : 0;
  if (c === 9) return longest(d) >= 4 ? 30 : 0;
  if (c === 10) return longest(d) >= 5 ? 40 : 0;
  if (c === 11) return Math.max(...n) === 5 ? 50 : 0;
  return sum(d);
};

// The cards from what was written. A box counts only if its player wrote it
// on their turn, and only once: two taps at once change nothing.
const replay = (moves, who) => {
  const card = { A: {}, B: {} };
  let t = 0;
  for (const m of moves) {
    const side = t % 2 === 0 ? "A" : "B";
    if (t >= BOXES * 2 || m?.by !== who[side] || !Number.isInteger(m.c) || m.c < 0 || m.c >= BOXES || card[side][m.c] !== undefined) continue;
    if (!Array.isArray(m.d) || m.d.length !== 5 || !m.d.every((x) => Number.isInteger(x) && x >= 1 && x <= 6)) continue;
    card[side][m.c] = value(m.c, m.d);
    t += 1;
  }
  return { card, t };
};
const upper = (box) => [0, 1, 2, 3, 4, 5].reduce((s, c) => s + (box[c] ?? 0), 0);
const totalOf = (box) => Object.values(box).reduce((a, b) => a + b, 0) + (upper(box) >= BONUS_AT ? BONUS : 0);

const CSS = `
.fd-dice { display: flex; gap: 6px; }
.fd-die { flex: 1; min-width: 0; height: 44px; border-radius: 10px; background: #fffdf5; display: grid; place-items: center; box-shadow: 0 2px 0 #a8a29e; cursor: default; }
.fd-pips { width: 30px; height: 30px; display: grid; grid-template: repeat(3, 1fr) / repeat(3, 1fr); place-items: center; }
.fd-pip { width: 7px; height: 7px; border-radius: 50%; background: #7f1d1d; }
.fd-kept { background: #fde68a; box-shadow: 0 0 0 2px #f59e0b; transform: translateY(2px); }
.fd-boxes { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; flex: 1; min-height: 0; grid-auto-rows: 1fr; }
.fd-box { border-radius: 8px; background: rgb(255 255 255 / 0.1); display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1.05; font-size: 12px; font-weight: 700; color: #fefce8; min-height: 0; }
.fd-mark { font-size: 15px; }
.fd-can { background: #fef3c7; color: #431407; box-shadow: 0 2px 0 #b45309; }
.fd-zero { background: rgb(255 255 255 / 0.22); }
.fd-used { background: rgb(0 0 0 / 0.28); color: #d6d3d1; }
.fd-row { display: flex; gap: 8px; font-size: 13px; }
.fd-row > :first-child { flex: 1; min-width: 0; }
.fd-row > :not(:first-child) { width: 68px; flex: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@keyframes fd-tumble { 0% { transform: rotate(-20deg) scale(0.8); } 100% { transform: none; } }
.fd-tumble { animation: fd-tumble 260ms ease-out both; }
@media (prefers-reduced-motion: reduce) { .fd-tumble { animation: none; } }
`;

const Die = ({ value: v, kept, label, onPress, tumble }) => (
  <div role="button" aria-label={label} aria-pressed={kept} className={`fd-die${kept ? " fd-kept" : ""}`} onClick={onPress}>
    <div key={tumble} className={`fd-pips${tumble && !kept ? " fd-tumble" : ""}`}>
      {Array.from({ length: 9 }, (_, i) => <span key={i} className={PIPS[v]?.includes(i) ? "fd-pip" : undefined} />)}
    </div>
  </div>
);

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
  const seats = useSeats(["A", "B"]);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const moves = Array.isArray(state.moves) ? state.moves : [];
  const key = JSON.stringify([moves, seats.who]);
  const { card, t } = useMemo(() => replay(moves, seats.who), [key]);
  const over = t >= BOXES * 2;
  const side = t % 2 === 0 ? "A" : "B";
  const nextSide = side === "A" ? "B" : "A";
  const mine = seats.mine;
  const first = (id) => (members?.find((m) => m.userId === id)?.displayName ?? "").split(" ")[0];
  const myGo = !over && Boolean(members) && (seats.who[side] === me || (!mine && !seats.who[side]));

  const stored = isObject(state.roll) && state.roll.t === t && state.roll.by === seats.who[side] ? state.roll : null;
  const dice = stored?.d ?? [0, 0, 0, 0, 0];
  const rolled = stored?.n ?? 0;
  const kept = stored?.k ?? [false, false, false, false, false];

  useChanged(t, (n, before) => { if (n > before && mine && seats.who[side] === me) { sound("pop"); haptic("light"); } });
  useChanged(rolled, (n, before) => { if (n > before && seats.who[side] !== me) sound("tick", 0.5); });
  const totals = { A: totalOf(card.A), B: totalOf(card.B) };
  const winner = !over ? "" : totals.A === totals.B ? "draw" : totals.A > totals.B ? "A" : "B";
  useChanged(winner, (now) => {
    if (!now || !mine) return;
    sound(now === mine ? "win" : now === "draw" ? "pop" : "lose");
    haptic(now === mine ? "success" : "light");
  });

  const roll = () => {
    if (!myGo || rolled >= ROLLS) return;
    const d = dice.map((v, i) => (kept[i] ? v : 1 + Math.floor(Math.random() * 6)));
    const thrown = { t, n: rolled + 1, d, k: kept, by: me };
    const ops = [stamp];
    if (!mine) ops.push({ setIfAbsent: { path: ["seats", side], value: me } });
    // The turn's first roll is `setIfAbsent`: of two people taking a free seat
    // in the same moment, the loser's dice must not land over the winner's. One
    // left by a seat lost in the same moment does not count.
    if (rolled > 0) ops.push({ set: { path: "roll", value: thrown } });
    else {
      if (isObject(state.roll)) ops.push({ del: { path: "roll" } });
      ops.push({ setIfAbsent: { path: "roll", value: thrown } });
    }
    apply({ batch: { ops } });
    sound("pop");
    haptic("medium");
  };
  const keep = (i) => {
    if (!myGo || rolled === 0 || rolled >= ROLLS) return;
    sound("tap", 0.5);
    haptic("light");
    apply({ set: { path: ["roll", "k"], value: kept.map((k, j) => (j === i ? !k : k)) } });
  };
  const write = (c) => {
    if (!myGo || rolled === 0 || card[side][c] !== undefined) return;
    const points = value(c, dice);
    const after = { ...card[side], [c]: points };
    const last = t + 1 >= BOXES * 2;
    const a = side === "A" ? totalOf(after) : totals.A, b = side === "B" ? totalOf(after) : totals.B;
    const winnerName = a === b ? "" : first(seats.who[a > b ? "A" : "B"]);
    const line = every((w) => (last ? (a === b ? w.draw(a) : w.won(winnerName, Math.max(a, b), Math.min(a, b))) : w.wrote(first(me), w.names[c], points)));
    const told = last ? { result: seats.who[nextSide] !== me ? seats.who[nextSide] : undefined } : seats.ping(nextSide);
    apply({ batch: { ops: [stamp, { listAppend: { path: "moves", item: { c, d: dice, by: me } } }, { del: { path: "roll" } }] } }, summary({ line, ...told }));
    sound(points ? "pick" : "tap");
    haptic("light");
  };
  const cleared = [{ set: { path: "moves", value: [] } }, { del: { path: "roll" } }];
  const again = () => {
    apply({ batch: { ops: [...cleared, stamp] } }, summary({ line: every((w) => w.fresh), ...seats.ping("A") }));
    sound("pop");
  };
  const clear = () => apply({ batch: { ops: [...cleared, stamp] } });
  // The seat and the game in one action: moves are their players'.
  const freeSeat = (seat, said) => apply({ batch: { ops: [{ del: { path: ["seats", seat] } }, ...cleared, stamp] } }, said);

  const shownSide = mine ?? side;
  const box = card[shownSide];
  const nameOf = (s) => (seats.who[s] === me ? w.you : first(seats.who[s]) || w.free);
  const title = over
    ? (winner === "draw" ? w.draw(totals.A) : w.won(first(seats.who[winner]), Math.max(totals.A, totals.B), Math.min(totals.A, totals.B)))
    : seats.who[side] === me ? w.yours
    : seats.who[side] ? w.turn(first(seats.who[side]))
    : w.title;

  // A card table (§ 5.76): ivory dice with oxblood pips, thirteen boxes marked
  // with the same signs in every language; yours are the ones you see.
  return (
    <Scene theme="board">
      <style>{CSS}</style>
      <Stack>
        <Row between>
          <Text variant="title" truncate>{title}</Text>
          <span className="s-chip" style={{ marginRight: 34, flex: "none" }}>{`${totals.A}:${totals.B}`}</span>
        </Row>
        <div className="fd-dice">
          {dice.map((v, i) => (
            <Die key={i} value={v} kept={Boolean(kept[i])} tumble={rolled} label={w.die(i + 1, v, kept[i])} onPress={() => keep(i)} />
          ))}
        </div>
        <div className="fd-boxes">
          {MARKS.map((mark, c) => {
            const written = box[c];
            const could = myGo && rolled > 0 && written === undefined ? value(c, dice) : undefined;
            return (
              <div
                key={c}
                role="gridcell"
                data-c={c}
                data-free={could !== undefined ? "" : undefined}
                aria-label={`${w.names[c]}: ${written !== undefined ? w.used(written) : could !== undefined ? w.could(could) : "—"}`}
                className={`fd-box${written !== undefined ? " fd-used" : could ? " fd-can" : could === 0 ? " fd-zero" : ""}`}
                onClick={() => write(c)}
              >
                <span className="fd-mark">{mark}</span>
                <span>{written ?? could ?? " "}</span>
              </div>
            );
          })}
        </div>
        {over ? (
          <Button onPress={again}>{w.newGame}</Button>
        ) : myGo && rolled < ROLLS ? (
          <Button onPress={roll} disabled={!members}>{rolled ? w.rollN(ROLLS - rolled) : w.roll}</Button>
        ) : (
          <Meta truncate>{myGo ? w.pick : mine ? w.turn(nameOf(side)) : !seats.full ? w.start : w.watch}</Meta>
        )}
        <Only in="expanded">
          <Meta truncate>{myGo && rolled > 0 && rolled < ROLLS ? w.hold : w.rule}</Meta>
          <div>
            <div className="fd-row"><span /><b>{nameOf("A")}</b><b>{nameOf("B")}</b></div>
            {w.names.map((name, c) => (
              <div key={c} className="fd-row"><span>{name}</span><span>{card.A[c] ?? "·"}</span><span>{card.B[c] ?? "·"}</span></div>
            ))}
            <div className="fd-row"><span>{w.bonus}</span><span>{upper(card.A) >= BONUS_AT ? BONUS : "·"}</span><span>{upper(card.B) >= BONUS_AT ? BONUS : "·"}</span></div>
            <div className="fd-row"><b>{w.total}</b><b>{totals.A}</b><b>{totals.B}</b></div>
          </div>
          <FreeSeat w={w} seats={seats} members={members} seat={over ? undefined : side} now={now} at={Number(state.at) || 0} onFree={freeSeat} />
          <SeatTools w={w} seats={seats} members={members} free={!seats.who.A ? "A" : !seats.who.B ? "B" : undefined} live={t > 0 && !over} onLeave={clear} />
        </Only>
      </Stack>
    </Scene>
  );
}
