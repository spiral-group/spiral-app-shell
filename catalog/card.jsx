import { useRef, useState } from "react";
import { Spiral, useSharedState, useOwnState, useRoomMembers, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Stack, Meta, Row, Avatar, Only } from "@spiral/ui";
import { animate, burst, EASE } from "@spiral/play";

// THE OWNER'S WORDS. The agent writes them from the owner's answer — to
// whom, and the occasion — as plain strings in the owner's language: one
// language, as written, for every reader. Until then they are the
// catalogue's example, and an example speaks each viewer's language
// ({ uk, ru, en }, read through `said`, § 5.81).
const CARD = {
  emoji: "🎂",
  headline: { uk: "З днем народження!", ru: "С днём рождения!", en: "Happy birthday!" },
  line: {
    uk: "Щастя, натхнення і море радості — від усієї команди 💛",
    ru: "Счастья, вдохновения и моря радости — от всей команды 💛",
    en: "Joy, inspiration and a sea of happiness — from all of us 💛",
  },
  // The look: party for a birthday or a win, night for something tender,
  // sky for thanks, poster for an announcement (§ 5.76).
  theme: "party",
};

// Each look's own card: the paper behind it, the ink, and the paint for the
// bunting and the balloons.
const LOOKS = {
  party: { bg: "radial-gradient(120% 90% at 50% 0%, #C2185B, #6A0F3B 78%)", ink: "#FFFFFF", soft: "#FFE4EE", paint: ["#FDE047", "#5EEAD4", "#FFFFFF", "#F9A8D4", "#93C5FD"], button: "#FFFFFF", onButton: "#8A1340" },
  night: { bg: "radial-gradient(120% 90% at 50% 0%, #4338CA, #1E1B4B 78%)", ink: "#FFFFFF", soft: "#DDD6FE", paint: ["#FBBF24", "#C4B5FD", "#FFFFFF", "#F9A8D4", "#7DD3FC"], button: "#FBBF24", onButton: "#1E1B4B" },
  sky: { bg: "linear-gradient(180deg, #BFDBFE, #EFF6FF 80%)", ink: "#0B2F55", soft: "#1E4E86", paint: ["#F43F5E", "#F59E0B", "#10B981", "#3B82F6", "#A855F7"], button: "#1D4ED8", onButton: "#FFFFFF" },
  poster: { bg: "radial-gradient(circle, rgb(0 0 0 / .06) 1px, transparent 1.5px) 0 0 / 10px 10px, #FDE047", ink: "#111111", soft: "#3F3A12", paint: ["#111111", "#EF4444", "#2563EB", "#FFFFFF", "#16A34A"], button: "#111111", onButton: "#FDE047" },
};

// One, few, many — Ukrainian and Russian count in three forms.
const slavic = (n, one, few, many) => {
  const d = n % 10;
  const h = n % 100;
  if (h >= 11 && h <= 14) return many;
  if (d === 1) return one;
  if (d >= 2 && d <= 4) return few;
  return many;
};

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: { greet: "Привітати", done: "Ви привітали", greeted: "Вже привітали:", nobody: "Поки ніхто — будь першим!", count: (n) => `Привітали: ${n}`, line: (n) => `${CARD.emoji} Привітали вже ${n}!`, failed: "Не вдалося записати — спробуйте ще раз" },
  ru: { greet: "Поздравить", done: "Вы поздравили", greeted: "Уже поздравили:", nobody: "Пока никто — будь первым!", count: (n) => `Поздравили: ${n}`, line: (n) => `${CARD.emoji} Поздравили уже ${n}!`, failed: "Не удалось записать — попробуйте ещё раз" },
  en: { greet: "Send wishes", done: "You sent wishes", greeted: "Wished already:", nobody: "Nobody yet — be the first!", count: (n) => `${n} ${n === 1 ? "wish" : "wishes"} so far`, line: (n) => `${CARD.emoji} ${n} ${n === 1 ? "wish" : "wishes"} so far!`, failed: "Couldn't save that — try again" },
};

// The viewer's language — or, from a runtime older than the host saying it,
// the frame's own, which is the phone's.
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
// The owner's words are a string, the same for every reader; the example is
// { uk, ru, en } and follows the viewer.
const said = (words, l = language()) =>
  typeof words === "string" ? words : words?.[l] ?? words?.en ?? Object.values(words ?? {})[0] ?? "";
// The line an action writes to the card, once per language, so each reader's
// phone shows its own (§ 5.68).
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w, l)]));

const CSS = `
.gc{position:relative}
.gc-flags{position:absolute;left:0;right:0;top:0;height:26px;pointer-events:none}
.gc-flags svg{width:100%;height:100%;display:block}
.gc-body{position:relative;flex:1 1 0;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(2px,1.4cqh,8px);text-align:center;padding-top:16px;overflow:hidden}
.gc-hero{position:relative;font-size:clamp(40px,17cqmin,84px);line-height:1}
.gc-hero span{display:inline-block}
.gc-halo{position:absolute;left:50%;top:50%;width:1.7em;height:1.7em;margin:-.85em 0 0 -.85em;border-radius:50%;background:radial-gradient(circle,rgb(255 255 255 / .35),transparent 68%);animation:gc-breathe 3.6s var(--s-ease-in-out) infinite}
.gc-head{font-family:"Marker Felt",ui-rounded,-apple-system,system-ui,sans-serif;font-weight:700;font-size:clamp(20px,8.6cqmin,40px);line-height:1.08;color:var(--gc-ink);text-wrap:balance}
.gc-line{font-size:clamp(12px,4.2cqmin,17px);line-height:1.3;color:var(--gc-soft);max-width:30em;text-wrap:balance;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
.gc-balloon{position:absolute;bottom:-4px;width:clamp(22px,9cqmin,40px);pointer-events:none;animation:gc-sway 4.2s var(--s-ease-in-out) infinite;transform-origin:50% 100%}
.gc-balloon svg{width:100%;display:block;overflow:visible}
.gc-up{position:absolute;bottom:0;width:clamp(20px,8cqmin,34px);pointer-events:none;animation:gc-rise 2.4s cubic-bezier(.3,.1,.4,1) forwards}
.gc-up svg{width:100%;display:block;overflow:visible}
.gc-sign{display:flex;align-items:center;justify-content:center;gap:8px;min-height:24px}
.gc-faces{display:flex;padding-left:6px}
.gc-faces .s-avatar{margin-left:-6px;box-shadow:0 0 0 2px var(--gc-ring)}
.gc-faces > span{animation:gc-pop .5s var(--s-ease-pop) both}
.gc .s-meta{color:var(--gc-soft)!important}
.gc .s-button{width:100%;font-weight:800;transition:transform .15s var(--s-ease-out),background .3s}
.gc .s-button--primary{background:var(--gc-button);color:var(--gc-on-button);box-shadow:0 3px 0 rgb(0 0 0 / .22)}
.gc .s-button--secondary{background:rgb(255 255 255 / .16);color:var(--gc-ink);box-shadow:inset 0 0 0 1.5px var(--gc-soft)}
.gc .s-button:active:not(:disabled){transform:scale(.97)}
@keyframes gc-sway{0%,100%{transform:rotate(-4deg) translateY(0)}50%{transform:rotate(4deg) translateY(-5px)}}
@keyframes gc-rise{0%{transform:translateY(20%) scale(.6);opacity:0}15%{opacity:1}100%{transform:translateY(-130cqh) rotate(12deg);opacity:0}}
@keyframes gc-breathe{0%,100%{transform:scale(.92);opacity:.8}50%{transform:scale(1.06);opacity:1}}
@keyframes gc-pop{from{transform:scale(0)}to{transform:none}}
@media (prefers-reduced-motion: reduce){.gc-balloon,.gc-halo{animation:none}.gc-up{display:none}}
html[data-spiral-viewport="expanded"] .gc-body{flex:0 0 55%}
`;

// A balloon on a string.
const Balloon = ({ color }) => (
  <svg viewBox="0 0 30 52" aria-hidden="true">
    <path d="M15 33 q-3 6 1 10 q3 4 -1 9" fill="none" stroke="rgb(255 255 255 / .6)" strokeWidth="1" />
    <ellipse cx="15" cy="15" rx="13" ry="15" fill={color} />
    <path d="M12.5 29.5 h5 l-2.5 4 z" fill={color} />
    <ellipse cx="10" cy="9" rx="3.4" ry="5" fill="#fff" opacity=".35" transform="rotate(-20 10 9)" />
  </svg>
);

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const look = LOOKS[CARD.theme] ?? LOOKS.party;
  const [state] = useSharedState();
  const [mine, setMine] = useOwnState();
  const members = useRoomMembers();
  const sound = useSound();
  const haptic = useHaptic();
  const body = useRef(null);
  const hero = useRef(null);
  const [rising, setRising] = useState([]);

  // PEOPLE who wished, by user id — not taps: twenty taps from one person
  // made «wished 21 times» over a list of one name (§ 5.80).
  const greeters = Object.entries(state.by ?? {}).filter(([, own]) => own?.greeted).map(([id]) => id).sort();
  const count = greeters.length;
  const nameOf = (id) => members?.find((m) => m.userId === id)?.displayName ?? id.replace(/^@/, "").split(":")[0];

  // A wish: a balloon lets go, the confetti flies and the cake jumps.
  const celebrate = () => {
    const id = Math.random().toString(36).slice(2, 8);
    setRising((r) => [...r.slice(-4), { id, left: 18 + Math.random() * 64, color: look.paint[Math.floor(Math.random() * look.paint.length)] }]);
    setTimeout(() => setRising((r) => r.filter((x) => x.id !== id)), 2500);
    animate(hero.current, [{ transform: "scale(1)" }, { transform: "scale(1.25) rotate(-6deg)" }, { transform: "scale(1)" }], { duration: 550, easing: EASE.pop, fill: "none" });
    burst(body.current, { from: [0.5, 0.42], colors: look.paint, count: 26 });
  };

  // Anyone's wish celebrates on every phone that has the card open.
  useChanged(count, (n, before) => { if (n > before) celebrate(); });

  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };

  // A first wish is one action; after it a tap is a burst of your own.
  const greet = () => {
    sound("win");
    haptic("success");
    if (mine?.greeted) {
      celebrate();
      return;
    }
    const next = count + 1;
    wrote(setMine("greeted", true, summary({ line: every((w) => w.line(next)) })));
  };

  // A card for the whole room: bunting along the top, balloons swaying by
  // the edges, and everyone who wished signed along the bottom.
  return (
    <Scene
      theme={CARD.theme}
      bg={look.bg}
      className="gc"
      style={{ "--gc-ink": look.ink, "--gc-soft": look.soft, "--gc-button": look.button, "--gc-on-button": look.onButton, "--gc-ring": look.ink === "#FFFFFF" ? "rgb(255 255 255 / .9)" : "#fff" }}
    >
      <style>{CSS}</style>
      <div className="gc-flags" aria-hidden="true">
        <svg viewBox="0 0 300 26" preserveAspectRatio="none">
          <path d="M0 3 Q150 16 300 3" fill="none" stroke={look.soft} strokeWidth="1" opacity=".7" />
          {Array.from({ length: 11 }, (_, i) => {
            const x = 6 + i * 27;
            const y = 3 + 13 * (1 - Math.pow((x - 150) / 150, 2)) * 0.95;
            return <path key={i} d={`M${x} ${y} l14 0 l-7 12 z`} fill={look.paint[i % look.paint.length]} />;
          })}
        </svg>
      </div>
      <Stack gap={8}>
        <div className="gc-body" ref={body}>
          <span className="gc-balloon" style={{ left: "3%", animationDelay: "-1.2s" }} aria-hidden="true"><Balloon color={look.paint[0]} /></span>
          <span className="gc-balloon" style={{ right: "3%", animationDelay: "-2.6s" }} aria-hidden="true"><Balloon color={look.paint[1]} /></span>
          {rising.map((b) => (
            <span key={b.id} className="gc-up" style={{ left: `${b.left}%` }} aria-hidden="true"><Balloon color={b.color} /></span>
          ))}
          <div className="gc-hero">
            <i className="gc-halo" aria-hidden="true" />
            <span ref={hero}>{CARD.emoji}</span>
          </div>
          <Text variant="title" className="gc-head">{said(CARD.headline)}</Text>
          <p className="gc-line" style={{ margin: 0 }}>{said(CARD.line)}</p>
        </div>
        <div className="gc-sign">
          {count > 0 && (
            <span className="gc-faces">
              {greeters.slice(0, 5).map((id) => (
                <span key={id} style={{ display: "flex" }}><Avatar name={nameOf(id)} userId={id} src={members?.find((m) => m.userId === id)?.avatarUrl} size={22} /></span>
              ))}
            </span>
          )}
          <Meta>{failed ? w.failed : count > 0 ? w.count(count) : w.nobody}</Meta>
        </div>
        <Button onPress={greet} variant={mine?.greeted ? "secondary" : "primary"}>{mine?.greeted ? `${w.done} ✓` : `${w.greet} 🎉`}</Button>
        <Only in="expanded">
          <Stack center gap={6}>
            <Text variant="caption" style={{ color: look.soft }}>{w.greeted}</Text>
            {greeters.length > 0 && <Meta align="center">{greeters.map(nameOf).join(", ")}</Meta>}
          </Stack>
        </Only>
      </Stack>
    </Scene>
  );
}
