import { useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Fill, Row, Text, Meta, Hero, Card, Progress, Counter, Button, Leaderboard, Only } from "@spiral/ui";

// THE OWNER'S WORDS. The agent writes them from the owner's answer — what the
// room is working towards, how much, and in what — as plain strings in the
// owner's language: one language, as written, for every reader. Until then
// they are the catalogue's example, and an example speaks each viewer's
// language ({ uk, ru, en }, read through `said`, § 5.81). `step` is what one
// tap on the counter adds.
const GOAL = {
  name: { uk: "Разом пройти 100 км", ru: "Вместе пройти 100 км", en: "Walk 100 km together" },
  target: 100,
  unit: { uk: "км", ru: "км", en: "km" },
  step: 1,
};

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    add: "Додати", take: "Забрати своє", amount: "Скільки додати", left: (n, u) => `Лишилось ${n} ${u}`, reached: "Ціль досягнуто! 🎉", first: "Додайте перший внесок",
    added: (who, n, u, total, target) => `${who}: +${n} ${u} · ${total} з ${target}`, won: (name) => `Є! ${name} 🎉`, failed: "Не вдалося записати — спробуйте ще раз",
  },
  ru: {
    add: "Добавить", take: "Забрать своё", amount: "Сколько добавить", left: (n, u) => `Осталось ${n} ${u}`, reached: "Цель достигнута! 🎉", first: "Добавьте первый вклад",
    added: (who, n, u, total, target) => `${who}: +${n} ${u} · ${total} из ${target}`, won: (name) => `Есть! ${name} 🎉`, failed: "Не удалось записать — попробуйте ещё раз",
  },
  en: {
    add: "Add", take: "Take mine back", amount: "How much to add", left: (n, u) => `${n} ${u} to go`, reached: "Goal reached! 🎉", first: "Add the first share",
    added: (who, n, u, total, target) => `${who}: +${n} ${u} · ${total} of ${target}`, won: (name) => `Done! ${name} 🎉`, failed: "Couldn't save that — try again",
  },
};

const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const said = (words, l = language()) =>
  typeof words === "string" ? words : words?.[l] ?? words?.en ?? Object.values(words ?? {})[0] ?? "";
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w, l)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

const CSS = `
@keyframes gg-rise { 0% { transform: translateY(0) scale(0.6); opacity: 0; } 20% { opacity: 1; } 100% { transform: translateY(-60cqh) rotate(40deg); opacity: 0; } }
.gg-bit { position: absolute; bottom: 0; animation: gg-rise 1.6s ease-out var(--delay) both; pointer-events: none; }
@media (prefers-reduced-motion: reduce) { .gg-bit { display: none; } }
`;

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const members = useRoomMembers();
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const member = (id) => members?.find((m) => m.userId === id);
  const nameOf = (id) => member(id)?.displayName ?? id.replace(/^@/, "").split(":")[0];
  const number = (n) => n.toLocaleString(WORDS[language()] ? language() : "en");

  // Each person's share is their own: nobody can add to anyone else's, and
  // two people adding at once both count.
  const shares = Object.entries(isObject(state.by) ? state.by : {})
    .map(([userId, slice]) => ({ userId, best: isObject(slice) ? Number(slice.added) || 0 : 0 }))
    .filter((s) => s.best > 0)
    .map((s) => ({ ...s, name: nameOf(s.userId), ...(member(s.userId)?.avatarUrl ? { avatarUrl: member(s.userId).avatarUrl } : {}) }))
    .sort((a, b) => b.best - a.best || (a.userId < b.userId ? -1 : 1));
  const total = shares.reduce((sum, s) => sum + s.best, 0);
  const mine = shares.find((s) => s.userId === me)?.best ?? 0;
  const reached = total >= GOAL.target;

  const [amount, setAmount] = useState(GOAL.step);
  const [party, setParty] = useState(0);
  const [failed, setFailed] = useState(false);
  useChanged(reached ? 1 : 0, (now) => {
    if (!now) return;
    setParty((n) => n + 1);
    sound("win");
  });

  const add = () => {
    sound("pick");
    haptic("medium");
    const next = total + amount;
    const crossed = !reached && next >= GOAL.target;
    if (crossed) haptic("success");
    const who = nameOf(me).split(" ")[0];
    setFailed(false);
    Promise.resolve(apply(
      { incr: { path: Spiral.mine("added"), by: amount } },
      summary({
        line: every((w, l) => (crossed ? w.won(said(GOAL.name, l)) : w.added(who, amount, said(GOAL.unit, l), next, GOAL.target))),
        result: crossed ? shares.map((s) => s.userId).filter((id) => id !== me) : undefined,
      }),
    )).catch(() => setFailed(true));
  };
  const takeBack = () => {
    sound("tap");
    haptic("light");
    Promise.resolve(apply({ incr: { path: Spiral.mine("added"), by: -Math.min(amount, mine) } })).catch(() => setFailed(true));
  };

  const unit = said(GOAL.unit);
  // The kit's counter moves by one: it says which way, and the step says how far.
  const most = Math.floor(GOAL.target / GOAL.step) * GOAL.step;
  const stepTo = (n) => setAmount(amount + Math.sign(n - amount) * GOAL.step);

  // A pitch under floodlights (§ 5.76) with the stadium's scoreboard on it:
  // a team's number, a bar, and everyone's part beneath.
  return (
    <Scene theme="field">
      <style>{CSS}</style>
      <Stack>
        <Text variant="title" truncate>{said(GOAL.name)}</Text>
        <Card tone="night" center motion="none" style={{ flex: "none" }}>
          <Hero style={{ fontVariantNumeric: "tabular-nums" }}>{number(total)}<span style={{ fontSize: "0.45em" }}> / {number(GOAL.target)} {unit}</span></Hero>
          <Progress value={total / GOAL.target} label={said(GOAL.name)} />
          <Text variant="caption">{reached ? w.reached : w.left(number(GOAL.target - total), unit)}</Text>
          {party > 0 && Array.from({ length: 10 }, (_, i) => (
            <span key={`${party}-${i}`} className="gg-bit" aria-hidden="true" style={{ left: `${5 + i * 9.5}%`, "--delay": `${(i % 5) * 0.12}s` }}>{i % 2 ? "🎉" : "⭐"}</span>
          ))}
        </Card>
        <Row between>
          <Counter label={w.amount} value={amount} min={GOAL.step} max={most} onChange={stepTo} />
          <Button onPress={add}>{w.add}</Button>
        </Row>
        <Fill scroll>
          {shares.length
            ? <Leaderboard entries={shares} me={me} max={2} expandedMax={20} format={(n) => `${number(n)} ${unit}`} />
            : <Meta>{w.first}</Meta>}
        </Fill>
        {failed && <Meta truncate>{w.failed}</Meta>}
        <Only in="expanded">
          {mine > 0 && <Button variant="secondary" onPress={takeBack}>{w.take}</Button>}
        </Only>
      </Stack>
    </Scene>
  );
}
