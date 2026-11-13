import { useEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Row, Text, Meta, Avatar, Counter, Button, Leaderboard, Only } from "@spiral/ui";
import { burst } from "@spiral/play";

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

// The mountain: a main peak with a shoulder on each side, its summit at (150, 22).
const PEAK = "M20 160 L86 90 L102 100 L150 22 L194 90 L214 80 L280 160 Z";

const CSS = `
.gg-title{color:#fff!important;font-family:ui-rounded,-apple-system,system-ui,sans-serif!important;font-weight:800!important;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;line-height:1.15!important}
.gg-stage{position:relative;flex:1 1 0;min-height:0;overflow:hidden;border-radius:14px;container-type:size}
.gg-art{position:absolute;inset:0;width:100%;height:100%;display:block}
.gg-climbed{transform-box:fill-box;transform-origin:50% 100%;transition:transform .9s var(--s-ease-out)}
.gg-me{transition:transform .9s var(--s-ease-out)}
.gg-cloth{transform-box:fill-box;transform-origin:0 50%}
.gg.top .gg-cloth{animation:gg-wave 1.2s ease-in-out infinite}
.gg-score{position:absolute;left:10px;top:6px;display:flex;align-items:baseline;gap:5px;color:#fff;font-variant-numeric:tabular-nums;text-shadow:0 2px 6px rgb(0 0 0 / .35)}
.gg-score b{display:inline-block;font-size:clamp(26px,13cqh,44px);font-weight:800;line-height:1;animation:gg-in .45s var(--s-ease-pop)}
.gg-score span{font-size:clamp(12px,6cqh,16px);font-weight:700;color:#E0E7FF}
.gg-left{position:absolute;left:10px;top:calc(8px + clamp(28px,14cqh,46px));font-size:clamp(11px,6cqh,14px);font-weight:600;color:#E0E7FF;text-shadow:0 1px 4px rgb(0 0 0 / .4)}
.gg.top .gg-left{color:#FDE68A;font-weight:800}
.gg-team{display:flex;gap:6px;min-height:28px;overflow:hidden;align-items:center}
.gg-chip{display:flex;align-items:center;gap:6px;flex:none;padding:3px 10px 3px 3px;border-radius:999px;background:rgb(15 18 48 / .55);color:#fff;font-size:clamp(11px,3.6cqi,13px);animation:gg-in .4s var(--s-ease-out) both}
.gg-chip.me{box-shadow:inset 0 0 0 1.5px #FDE68A}
.gg-who{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.gg-chip b{flex:none;font-weight:800;color:#FDE68A}
.gg-more{color:#E0E7FF;font-size:12px;font-weight:700}
.gg .s-counter button{width:40px;height:40px;background:rgb(255 255 255 / .14);color:#fff}
.gg .s-counter__value{color:#fff!important;font-weight:800;min-width:3ch}
.gg .s-button--primary{flex:1 1 auto;margin-left:10px;background:#FDE68A;color:#1C2550;font-weight:800;box-shadow:0 3px 0 #C99A1E;transition:transform .15s var(--s-ease-out)}
.gg .s-button--primary:active:not(:disabled){transform:translateY(2px) scale(.98)}
.gg .s-button--secondary{background:rgb(255 255 255 / .14);color:#fff}
@keyframes gg-in{from{transform:translateY(6px) scale(.85);opacity:0}to{transform:none;opacity:1}}
@keyframes gg-wave{50%{transform:scaleX(.7) skewY(6deg)}}
html[data-spiral-viewport="expanded"] .gg-stage{flex:0 0 52%}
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
  const [failed, setFailed] = useState(false);
  // The summit reached while the post is open: confetti from the flag.
  const stage = useRef(null);
  useChanged(reached ? 1 : 0, (now) => {
    if (!now) return;
    sound("win");
    burst(stage.current, { from: [0.5, 0.12], count: 34 });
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

  // How high the room has climbed: 0 at the foot, 1 on the summit.
  const p = Math.max(0, Math.min(1, total / GOAL.target));
  // The room's marker walks the trail: placed where it stands on open, and
  // carried up the path when the number grows.
  const trail = useRef(null);
  const marker = useRef(null);
  const placed = useRef(false);
  useEffect(() => {
    const path = trail.current;
    const el = marker.current;
    if (!path || !el || typeof path.getPointAtLength !== "function") return;
    const at = path.getPointAtLength(path.getTotalLength() * p);
    el.style.transition = placed.current ? "" : "none";
    el.style.transform = `translate(${at.x}px, ${at.y}px)`;
    placed.current = true;
  }, [p]);

  // A mountain at dusk: the room climbs it together, the climbed slope
  // glows gold, and the flag on the summit waves when they get there.
  return (
    <Scene theme="night" bg="linear-gradient(180deg, #1C2550 0%, #3B3F7A 55%, #8C5A86 100%)" className={`gg${reached ? " top" : ""}`}>
      <style>{CSS}</style>
      <Stack gap={8}>
        <Text variant="title" className="gg-title">{said(GOAL.name)}</Text>
        <div className="gg-stage" ref={stage}>
          <svg className="gg-art" viewBox="0 0 300 160" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
            <defs>
              <clipPath id="gg-peak"><path d={PEAK} /></clipPath>
              <linearGradient id="gg-gold" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#F59E0B" /><stop offset="1" stopColor="#FDE68A" /></linearGradient>
            </defs>
            <circle cx="248" cy="34" r="13" fill="#FFE9B0" opacity=".9" />
            <path d="M-20 160 L40 104 L78 132 L118 96 L170 160 Z" fill="#2A2F5E" />
            <path d={PEAK} fill="#4A4F8C" />
            <g clipPath="url(#gg-peak)">
              <rect className="gg-climbed" x="0" y="22" width="300" height="138" fill="url(#gg-gold)" style={{ transform: `scaleY(${p})` }} />
              <path d="M150 22 L136 44 L146 40 L150 50 L156 40 L166 46 Z" fill="#fff" opacity=".92" />
            </g>
            <path ref={trail} d="M40 150 Q80 140 70 122 T110 96 T128 66 T150 26" fill="none" stroke="rgb(255 255 255 / .45)" strokeWidth="1.6" strokeDasharray="3 4" />
            <path d="M190 160 L232 118 L262 140 L300 108 L320 160 Z" fill="#2F3466" />
            <g className="gg-flag">
              <line x1="150" y1="22" x2="150" y2="4" stroke="#E5E7EB" strokeWidth="1.6" />
              <path className="gg-cloth" d="M150 4 L166 8 L150 13 Z" fill={reached ? "#F43F5E" : "#94A3B8"} />
            </g>
            <g className="gg-me" ref={marker}>
              <circle r="6.5" fill="#fff" />
              <circle r="4.2" fill="#F43F5E" />
            </g>
          </svg>
          <div className="gg-score">
            <b key={total}>{number(total)}</b>
            <span>/ {number(GOAL.target)} {unit}</span>
          </div>
          <div className="gg-left">{reached ? w.reached : total ? w.left(number(GOAL.target - total), unit) : w.first}</div>
        </div>
        <div className="gg-team">
          {shares.slice(0, 4).map((s) => (
            <span key={s.userId} className={`gg-chip${s.userId === me ? " me" : ""}`}>
              <Avatar name={s.name} userId={s.userId} src={s.avatarUrl} size={20} />
              <b>{number(s.best)} {unit}</b>
            </span>
          ))}
          {shares.length > 4 && <span className="gg-more">+{shares.length - 4}</span>}
        </div>
        <Row between align="center" className="gg-ctrl">
          <Counter label={w.amount} value={amount} min={GOAL.step} max={most} onChange={stepTo} />
          <Button onPress={add}>{w.add}</Button>
        </Row>
        {failed && <Meta truncate>{w.failed}</Meta>}
        <Only in="expanded">
          <Leaderboard entries={shares} me={me} max={2} expandedMax={20} format={(n) => `${number(n)} ${unit}`} />
          {mine > 0 && <Button variant="secondary" onPress={takeBack}>{w.take}</Button>}
        </Only>
      </Stack>
    </Scene>
  );
}
