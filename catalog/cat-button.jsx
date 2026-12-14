import { useEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text } from "@spiral/ui";

const PLAY_MS = 2600; // one chapter; the button waits for it to end

// The post's own words, in the language of whoever is looking at it.
const plural = (n, one, few, many) => {
  const d = n % 10, h = n % 100;
  return d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
};
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    title: "Кіт і кнопка", sign: "НЕ ТИСНИ!", meow: "Мяу!", dont: "Тільки не натискайте червону кнопку",
    count: (n) => `Натиснули ${n} ${plural(n, "раз", "рази", "разів")}`, last: (who) => `востаннє — ${who}`,
    pressed: (n) => `кнопку натиснуто · ${n}`,
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    title: "Кот и кнопка", sign: "НЕ ЖМИ!", meow: "Мяу!", dont: "Только не нажимайте красную кнопку",
    count: (n) => `Нажали ${n} ${plural(n, "раз", "раза", "раз")}`, last: (who) => `последний раз — ${who}`,
    pressed: (n) => `кнопка нажата · ${n}`,
  },
  en: {
    failed: "Couldn't save that — try again",
    title: "The cat and the button", sign: "DON'T PUSH", meow: "Meow!", dont: "Just don't press the red button",
    count: (n) => (n === 1 ? "Pressed once" : `Pressed ${n} times`), last: (who) => `last by ${who}`,
    pressed: (n) => `pressed the button · ${n}`,
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));

// The story, one chapter a press, the same chapter on every phone.
const CHAPTERS = ["fright", "confetti", "dark", "fish", "leap"];
const SOUND = { fright: "lose", confetti: "win", dark: "tick", fish: "pick", leap: "pop" };

const CSS = `
.cb { position: relative; height: 100%; display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; gap: clamp(4px, 1.6cqi, 8px); }
.cb-head { display: flex; align-items: center; padding-right: 34px; min-width: 0; }
.cb-head .s-text { padding: 2px 12px; border-radius: 999px; background: rgb(255 251 235 / 0.85); box-shadow: 0 2px 0 rgb(124 45 18 / 0.25); }
.cb-say { justify-self: center; max-width: 100%; padding: 4px 12px; border-radius: 999px; background: rgb(0 0 0 / 0.35); color: #fff7ed; font-size: clamp(11px, 3.6cqi, 14px); font-weight: 650; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
@keyframes cb-hum { 0%, 100% { opacity: 0.35; } 50% { opacity: 0.8; } }
.cb-hum { animation: cb-hum 1.8s ease-in-out infinite; }
.cb svg g, .cb svg path, .cb svg ellipse, .cb svg rect, .cb svg circle, .cb svg text { transform-box: fill-box; }
@keyframes cb-tail { 0%, 100% { transform: rotate(0deg); } 50% { transform: rotate(-14deg); } }
@keyframes cb-blink { 0%, 93%, 100% { transform: scaleY(1); } 96% { transform: scaleY(0.1); } }
@keyframes cb-jump { 0%, 100% { transform: translateY(0); } 18% { transform: translateY(-34px) scale(1.04, 0.96); } 40% { transform: translateY(-34px); } 62% { transform: translateY(0) scale(1.06, 0.92); } 74% { transform: translateY(0); } }
@keyframes cb-pop { 0% { transform: scale(0); opacity: 0; } 20%, 80% { transform: scale(1); opacity: 1; } 100% { transform: scale(1); opacity: 0; } }
@keyframes cb-conf { 0% { transform: translate(0, 0) rotate(0deg); opacity: 1; } 100% { transform: translate(var(--dx), var(--dy)) rotate(var(--r)); opacity: 0; } }
@keyframes cb-dark { 0%, 100% { opacity: 0; } 12%, 78% { opacity: 0.9; } }
@keyframes cb-drop { 0% { transform: translateY(-160px); } 45% { transform: translateY(0); } 55% { transform: translateY(-10px); } 65%, 100% { transform: translateY(0); } }
@keyframes cb-leap { 0%, 100% { transform: translate(0, 0); } 30% { transform: translate(40px, -70px); } 45%, 70% { transform: translate(78px, -46px); } 85% { transform: translate(30px, -40px); } }
@keyframes cb-squash { 0%, 38%, 76%, 100% { transform: scaleY(1); } 46%, 70% { transform: scaleY(0.55); } }
@keyframes cb-press { 0%, 100% { transform: scaleY(1); } 10%, 30% { transform: scaleY(0.7); } }
.cb-tail { transform-origin: 100% 100%; animation: cb-tail 2.4s ease-in-out infinite; }
.cb-blink { transform-origin: center; animation: cb-blink 4.2s linear infinite; }
.cb-jump { animation: cb-jump ${PLAY_MS}ms ease-in-out both; }
.cb-pop { transform-origin: 50% 100%; animation: cb-pop ${PLAY_MS}ms ease-out both; }
.cb-conf { animation: cb-conf 1.5s cubic-bezier(0.2, 0.7, 0.4, 1) both; }
.cb-dark { animation: cb-dark ${PLAY_MS}ms ease-in-out both; }
.cb-glow { animation: cb-dark ${PLAY_MS}ms ease-in-out both; }
.cb-drop { animation: cb-drop 1.6s cubic-bezier(0.5, 0, 0.6, 1) both; }
.cb-leap { animation: cb-leap ${PLAY_MS}ms ease-in-out both; }
.cb-squash { transform-origin: 50% 100%; animation: cb-squash ${PLAY_MS}ms ease-in-out both; }
.cb-press { transform-origin: 50% 100%; animation: cb-press 0.5s ease-out both; }
@media (prefers-reduced-motion: reduce) { .cb-tail, .cb-blink, .cb-hum { animation: none; } }
`;

const INK = "#1c1917";
const FUR = "#f59e0b";
const BELLY = "#fef3c7";
const STRIPE = "#b45309";

// Question 412: a living room at night. Dusky striped wallpaper (the ruler reads
// the sign's CSS colour against it, while its red is painted on a white plate), a window with the
// moon, a rug; a ginger tabby beside a glossy arcade button on a hazard-
// striped pedestal. Each press plays the next chapter on every phone.
const ROOM = "radial-gradient(70% 55% at 30% 20%, rgb(254 243 199 / 0.16), transparent 70%), linear-gradient(180deg, transparent 72%, #7c2d12 72%, #9a3412 100%), repeating-linear-gradient(90deg, #3f2e57 0 14px, #47345f 14px 28px)";

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, put] = useSharedState();
  const members = useRoomMembers();
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const presses = Number(state.presses) || 0;
  const lastBy = typeof state.lastBy === "string" ? state.lastBy : null;
  const nameOf = (id) => members?.find((m) => m.userId === id)?.displayName ?? id.replace(/^@/, "").split(":")[0];

  // A chapter plays when a press lands while the post is open — this
  // viewer's or anyone's — and not when an old post is opened.
  const [playing, setPlaying] = useState(null);
  const timer = useRef(undefined);
  useChanged(presses, (n, before) => {
    if (n <= before) return;
    const chapter = CHAPTERS[(n - 1) % CHAPTERS.length];
    setPlaying({ chapter, n });
    sound(SOUND[chapter]);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPlaying(null), PLAY_MS);
  });
  useEffect(() => () => clearTimeout(timer.current), []);
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };

  const press = () => {
    if (playing) return;
    const n = presses + 1;
    wrote(put({ batch: { ops: [{ incr: { path: "presses", by: 1 } }, { set: { path: "lastBy", value: me } }] } }, summary({ line: every((w) => w.pressed(n)) })));
    haptic("medium");
  };

  const chapter = playing?.chapter;
  const happy = chapter === "confetti" || chapter === "fish";
  const status = failed ? w.failed : presses === 0 ? w.dont : `${w.count(presses)}${lastBy ? ` · ${w.last(nameOf(lastBy).split(" ")[0])}` : ""}`;

  // A comic on a yellow poster (§ 5.76): a grey cat, a red button on a
  // pedestal, and a sign that asks for exactly what everyone will do.
  const eyes = happy ? (
    <g>
      <path d="M64 77 Q69 71 74 77" stroke={INK} strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path d="M82 77 Q87 71 92 77" stroke={INK} strokeWidth="2.4" fill="none" strokeLinecap="round" />
    </g>
  ) : (
    <g className="cb-blink">
      <ellipse cx="69" cy="76" rx="6" ry={chapter === "fright" ? 7.5 : 6.5} fill="#ffffff" stroke={INK} strokeWidth="1.2" />
      <ellipse cx="87" cy="76" rx="6" ry={chapter === "fright" ? 7.5 : 6.5} fill="#ffffff" stroke={INK} strokeWidth="1.2" />
      <circle cx={chapter === "fright" ? 69 : 71.5} cy="76.5" r={chapter === "fright" ? 2 : 3.2} fill={INK} />
      <circle cx={chapter === "fright" ? 87 : 89.5} cy="76.5" r={chapter === "fright" ? 2 : 3.2} fill={INK} />
    </g>
  );
  const cat = (
    <g className={chapter === "fright" ? "cb-jump" : chapter === "leap" ? "cb-leap" : undefined} key={playing?.n ?? "idle"}>
      <path className="cb-tail" d="M46 128 C22 130 12 104 24 92 C30 86 38 92 32 98 C24 106 28 120 48 119 Z" fill={FUR} stroke={INK} strokeWidth="1.5" />
      <ellipse cx="72" cy="116" rx="28" ry="25" fill={FUR} stroke={INK} strokeWidth="1.5" />
      <path d="M54 104 q8 3 9 12 M90 102 q-7 4 -8 13 M58 126 q6 1 8 8" stroke={STRIPE} strokeWidth="3" fill="none" strokeLinecap="round" />
      <ellipse cx="75" cy="122" rx="13" ry="16" fill={BELLY} />
      <ellipse cx="63" cy="139" rx="8" ry="4.5" fill={FUR} stroke={INK} strokeWidth="1.5" />
      <ellipse cx="85" cy="139" rx="8" ry="4.5" fill={FUR} stroke={INK} strokeWidth="1.5" />
      <path d="M56 66 L58 42 L74 57 Z" fill={FUR} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M100 66 L98 42 L82 57 Z" fill={FUR} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M60 59 L60 49 L68 56 Z" fill="#f9a8d4" />
      <path d="M96 59 L96 49 L88 56 Z" fill="#f9a8d4" />
      <circle cx="78" cy="75" r="24" fill={FUR} stroke={INK} strokeWidth="1.5" />
      <path d="M78 52 v8 M70 54 l2 7 M86 54 l-2 7" stroke={STRIPE} strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <path d="M55 72 h6 M56 79 h5 M101 72 h-6 M100 79 h-5" stroke={STRIPE} strokeWidth="2.2" strokeLinecap="round" />
      <ellipse cx="78" cy="88" rx="12" ry="8" fill={BELLY} />
      {eyes}
      <path d="M75 84 L81 84 L78 87.5 Z" fill="#f472b6" stroke={INK} strokeWidth="0.8" strokeLinejoin="round" />
      <path d={chapter === "fright" ? "M74 92 Q78 89 82 92" : "M74 90 Q76 92.5 78 90 Q80 92.5 82 90"} stroke={INK} strokeWidth="1.3" fill="none" strokeLinecap="round" />
      <g stroke={INK} strokeWidth="0.9" strokeLinecap="round">
        <line x1="66" y1="87" x2="50" y2="84" /><line x1="66" y1="90" x2="50" y2="92" />
        <line x1="90" y1="87" x2="106" y2="84" /><line x1="90" y1="90" x2="106" y2="92" />
      </g>
      {chapter === "fish" && (
        <g className="cb-drop">
          <path d="M68 131 L60 125 L60 137 Z" fill="#f97316" stroke={INK} strokeWidth="1" />
          <ellipse cx="78" cy="131" rx="12" ry="6.5" fill="#fb923c" stroke={INK} strokeWidth="1" />
          <circle cx="85" cy="129.5" r="1.4" fill={INK} />
        </g>
      )}
    </g>
  );

  return (
    <Scene theme="poster" bg={ROOM}>
      <style>{CSS}</style>
      <div className="cb">
        <div className="cb-head"><Text variant="title" truncate>{w.title}</Text></div>
        <div style={{ position: "relative", minHeight: 0 }}>
            <svg viewBox="0 0 200 150" preserveAspectRatio="xMidYMax meet" style={{ width: "100%", height: "100%", display: "block", overflow: "visible" }}>
              <g aria-hidden="true">
                <rect x="10" y="6" width="54" height="40" rx="3" fill="#1e1b4b" stroke="#7c2d12" strokeWidth="3" />
                <circle cx="50" cy="18" r="6" fill="#fef9c3" />
                <circle cx="22" cy="14" r="1" fill="#ffffff" /><circle cx="34" cy="30" r="0.8" fill="#ffffff" /><circle cx="18" cy="36" r="0.9" fill="#ffffff" />
                <path d="M37 6 v40 M10 26 h54" stroke="#7c2d12" strokeWidth="2" />
                <rect x="160" y="10" width="26" height="20" rx="2" fill="#fff7ed" stroke="#92400e" strokeWidth="2.5" />
                <path d="M164 26 l6 -8 l5 5 l4 -4 l4 7 z" fill="#16a34a" />
                <ellipse cx="96" cy="146" rx="96" ry="9" fill="#b91c1c" opacity="0.55" />
                <ellipse cx="96" cy="146" rx="80" ry="6" fill="none" stroke="#fde68a" strokeWidth="1.2" strokeDasharray="4 3" opacity="0.7" />
              </g>
              <rect x="128" y="98" width="44" height="45" rx="3" fill="#facc15" stroke={INK} strokeWidth="1.5" />
              <path d="M128 104 l8 -6 h8 l-16 12 z M128 120 l22 -22 h8 l-30 30 z M128 136 l38 -38 h6 v2 l-44 44 z M142 143 l30 -30 v8 l-22 22 z M158 143 l14 -14 v8 l-6 6 z" fill={INK} opacity="0.85" />
              <rect x="124" y="91" width="52" height="8" rx="2" fill="#57534e" stroke={INK} strokeWidth="1.5" />
              <ellipse className="cb-hum" cx="150" cy="84" rx="20" ry="12" fill="#f87171" opacity="0.5" style={{ filter: "blur(4px)" }} />
              <g key={`dome-${playing?.n ?? 0}`} className={chapter === "leap" ? "cb-squash" : playing ? "cb-press" : undefined}>
                <path d="M135 91 Q135 72 150 72 Q165 72 165 91 Z" fill="#dc2626" stroke={INK} strokeWidth="1.5" />
                <path d="M141 81 Q144 76 150 75.5" stroke="#fca5a5" strokeWidth="2.6" fill="none" strokeLinecap="round" />
              </g>
              <rect x="129" y="106" width="42" height="17" rx="2" fill="#ffffff" stroke={INK} strokeWidth="1.2" />
              <text x="150" y="118" textAnchor="middle" fontSize="9.5" fill="#b91c1c" style={{ fontFamily: "var(--s-font-display)", letterSpacing: "0.02em", color: "#ffffff" }}>{w.sign}</text>
              {cat}
              {chapter === "fright" && <text key={`bang-${playing.n}`} className="cb-pop" x="104" y="44" fontSize="22" fill="#dc2626" style={{ fontFamily: "var(--s-font-display)" }}>!</text>}
              {chapter === "confetti" && Array.from({ length: 16 }, (_, i) => {
                const a = (i / 16) * Math.PI * 2;
                return (
                  <rect
                    key={`c-${playing.n}-${i}`} className="cb-conf" x="148" y="74" width="4" height="6" rx="1"
                    fill={["#dc2626", "#2563eb", "#16a34a", "#9333ea", "#ea580c"][i % 5]}
                    style={{ "--dx": `${Math.cos(a) * (44 + (i % 3) * 14)}px`, "--dy": `${Math.sin(a) * 38 - 30}px`, "--r": `${i * 47}deg` }}
                  />
                );
              })}
              {chapter === "dark" && (
                <g key={`dark-${playing.n}`}>
                  <rect className="cb-dark" x="-200" y="-100" width="600" height="300" fill="#0c0a09" />
                  <g className="cb-glow">
                    <ellipse cx="69" cy="76" rx="6" ry="6.5" fill="#bef264" />
                    <ellipse cx="87" cy="76" rx="6" ry="6.5" fill="#bef264" />
                    <ellipse cx="70" cy="76.5" rx="1.4" ry="4.5" fill={INK} />
                    <ellipse cx="88" cy="76.5" rx="1.4" ry="4.5" fill={INK} />
                  </g>
                </g>
              )}
              {chapter === "leap" && (
                <g key={`meow-${playing.n}`} className="cb-pop">
                  <rect x="150" y="16" width="44" height="20" rx="10" fill="#ffffff" stroke={INK} strokeWidth="1.3" />
                  <path d="M160 35 L156 42 L166 35 Z" fill="#ffffff" stroke={INK} strokeWidth="1.3" strokeLinejoin="round" />
                  <text x="172" y="30" textAnchor="middle" fontSize="11" fill={INK} style={{ fontFamily: "var(--s-font-display)" }}>{w.meow}</text>
                </g>
              )}
              <rect x="118" y="62" width="66" height="84" fill="transparent" role="button" aria-label={w.sign} onClick={press} />
            </svg>
        </div>
        <div className="cb-say">{status}</div>
      </div>
    </Scene>
  );
}
