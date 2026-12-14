import { useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Only, accent } from "@spiral/ui";
import { animate, burst, EASE } from "@spiral/play";

const BURN_MS = 8 * 3600 * 1000; // a fire nobody feeds is embers in eight hours
const STAY_MS = 24 * 3600 * 1000; // who sat down today is still by the fire

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    title: "Вогнище", dying: "Вогнище догорає", sit: "Сісти біля вогню", stoke: "Підкинути дров",
    around: (names) => `Біля вогню: ${names}`, count: (n) => `Біля вогню: ${n}`, nobody: "Біля вогню поки нікого",
    sits: "біля вогнища", stokes: "ще дров у вогнище",
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    title: "Костёр", dying: "Костёр догорает", sit: "Сесть у костра", stoke: "Подбросить дров",
    around: (names) => `У костра: ${names}`, count: (n) => `У костра: ${n}`, nobody: "У костра пока никого",
    sits: "у костра", stokes: "ещё дров в костёр",
  },
  en: {
    failed: "Couldn't save that — try again",
    title: "Campfire", dying: "The fire is dying down", sit: "Sit by the fire", stoke: "Add a log",
    around: (names) => `By the fire: ${names}`, count: (n) => `By the fire: ${n}`, nobody: "Nobody by the fire yet",
    sits: "sat down by the fire", stokes: "added a log",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

// Places around the fire, nearest first, alternating sides.
const SEATS = [[60, 102], [140, 102], [38, 96], [162, 96], [72, 112], [128, 112]];

const CSS = `
.cf-a, .cf-b, .cf-c, .cf-glow, .cf-spark, .cf-flare { transform-box: fill-box; }
@keyframes cf-a { 0%, 100% { transform: scale(1, 1) skewX(0deg); } 30% { transform: scale(0.94, 1.07) skewX(2deg); } 65% { transform: scale(1.04, 0.95) skewX(-2deg); } }
@keyframes cf-b { 0%, 100% { transform: scale(1, 1); } 40% { transform: scale(1.06, 0.92) skewX(-3deg); } 70% { transform: scale(0.95, 1.08) skewX(3deg); } }
@keyframes cf-glow { 0%, 100% { opacity: 0.55; transform: scale(1); } 50% { opacity: 0.8; transform: scale(1.06); } }
@keyframes cf-spark { 0% { transform: translate(0, 0); opacity: 0; } 10% { opacity: 1; } 100% { transform: translate(var(--dx), -58px); opacity: 0; } }
@keyframes cf-flare { 0%, 100% { transform: scale(1); } 30% { transform: scale(1.35); } }
@keyframes cf-lit { 0%, 100% { opacity: 0.75; } 50% { opacity: 1; } }
.cf-a { transform-origin: 50% 100%; animation: cf-a 1.1s ease-in-out infinite; }
.cf-b { transform-origin: 50% 100%; animation: cf-b 0.8s ease-in-out infinite; }
.cf-c { transform-origin: 50% 100%; animation: cf-a 0.55s ease-in-out infinite reverse; }
.cf-glow { transform-origin: center; animation: cf-glow 2.6s ease-in-out infinite; }
.cf-spark { animation: cf-spark var(--d) ease-out var(--delay) infinite; }
.cf-flare { transform-origin: 50% 100%; animation: cf-flare 1.2s ease-out both; }
.cf-lit { animation: cf-lit 1.9s ease-in-out infinite; }
.cf { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; gap: clamp(5px, 2cqi, 10px); height: 100%; }
.cf-head { padding-right: 34px; min-width: 0; }
.cf-stage { position: relative; min-height: 0; }
.cf-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; min-height: 40px; }
.cf-say { min-width: 0; font-size: clamp(11px, 3.6cqi, 14px); line-height: 1.25; color: #fed7aa; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cf .s-button--primary { background: #fb923c; color: #1e1b4b; font-weight: 800; box-shadow: 0 3px 0 #9a3412; }
@media (prefers-reduced-motion: reduce) { .cf-a, .cf-b, .cf-c, .cf-glow, .cf-spark, .cf-lit { animation: none; } }
`;

// A face drawn in the picture, where the kit's Avatar cannot stand. By code
// point: `name[0]` is half a glyph when a name starts with an emoji.
const firstLetter = (name) => [...String(name).replace(/^@/, "").trim()][0]?.toUpperCase() ?? "?";

// `animate`, keeping the last frame by hand. WebKit's `commitStyles` wrote the
// FIRST frame back for some delays (a 900 ms spring delayed 180 or 240 ms,
// measured 2026-11-13), and a tile stayed edge-on; so the motion holds its end
// and this writes it to the element, then lets the finished motion go.
const move = (el, frames, options = {}) => {
  if (!el) return Promise.resolve();
  const last = { ...frames[frames.length - 1] };
  delete last.offset;
  const done = () => {
    if (options.fill === "none") return;
    Object.assign(el.style, last);
    for (const a of el.getAnimations?.() ?? []) if (a.playState === "finished") a.cancel();
  };
  try {
    return animate(el, frames, { ...options, fill: options.fill === "none" ? "none" : "backwards" }).then(done, done);
  } catch {
    // A page with no Web Animations (a test's DOM): the end state, at once.
    done();
    return Promise.resolve();
  }
};

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const members = useRoomMembers();
  const now = useNow(30000);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const nameOf = (id) => members?.find((m) => m.userId === id)?.displayName ?? id.replace(/^@/, "").split(":")[0];
  const photoOf = (id) => members?.find((m) => m.userId === id)?.avatarUrl;
  const by = isObject(state.by) ? state.by : {};
  const around = Object.entries(by)
    // Nobody sits until the host's clock has answered: before it, everyone
    // who ever sat was drawn round the fire for a moment (§ 5.80).
    .filter(([, own]) => isObject(own) && typeof own.sat === "number" && now !== undefined && now - own.sat < STAY_MS)
    .sort(([, a], [, b]) => a.sat - b.sat)
    .map(([id]) => id);
  const sitting = around.includes(me);
  const stokedAt = Number(state.stokedAt) || 0;
  // A new fire burns; a fed one burns down over eight hours to embers.
  const heat = stokedAt === 0 || now === undefined ? 0.85 : Math.max(0.25, 1 - (now - stokedAt) / BURN_MS);
  const dying = heat < 0.45;

  const [flare, setFlare] = useState(0);
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };
  const lastStoke = useRef(-Infinity);
  useChanged(stokedAt, (t) => { setFlare(t); lastStoke.current = performance.now(); });

  const sit = async () => {
    haptic("light");
    const at = await Spiral.time.now();
    wrote(apply({ set: { path: Spiral.mine("sat"), value: at } }, summary({ line: every((w) => w.sits) })));
  };
  // A log already catching needs no other: taps while it flares are not
  // actions, each of which wakes every phone in the room.
  const stoke = async () => {
    if (performance.now() - lastStoke.current < 3000) return;
    lastStoke.current = performance.now();
    sound("pop");
    haptic("medium");
    const at = await Spiral.time.now();
    wrote(apply({ set: { path: "stokedAt", value: at } }, summary({ line: every((w) => w.stokes) })));
  };

  // ---- motion ---------------------------------------------------------------
  // Someone sits: they pop up on their log. A log: thrown in on an arc, the
  // fire flares and a fountain of sparks goes up.
  const sceneRef = useRef(null), logRef = useRef(null);
  useChanged(around.length, (n, before) => {
    if (n <= before) return;
    const seat = sceneRef.current?.querySelector(`[data-seat="${n - 1}"]`);
    move(seat, [{ transform: "translateY(10px) scale(0.3)", opacity: 0 }, { transform: "none", opacity: 1 }], { easing: { stiffness: 380, damping: 16 } });
  });
  useChanged(stokedAt, (t) => {
    if (!t) return;
    move(logRef.current, [{ transform: "translate(60px, -46px) rotate(-120deg)", opacity: 1 }, { transform: "translate(30px, -60px) rotate(-60deg)", opacity: 1, offset: 0.45 }, { transform: "translate(0, 0) rotate(0deg)", opacity: 1, offset: 0.9 }, { transform: "translate(0, 0)", opacity: 0 }], { duration: 700, easing: EASE.inOut, fill: "none" });
    setTimeout(() => burst(sceneRef.current, { from: [0.5, 0.62], up: true, colors: ["#fde68a", "#fb923c", "#f97316", "#fef3c7"], count: 24, spread: 0.5 }), 560);
  });

  // A clearing at night (§ 5.76): the moon, two rows of pines, a ring of
  // stones round a fire in three tongues, and the chat's people on logs in
  // its light, warm on the side that faces it.
  const s = 0.55 + heat * 0.45;
  const SKY = "radial-gradient(circle at 82% 16%, #fef9c3 0 5%, rgb(254 249 195 / 0.25) 5.5% 9%, transparent 9.5%), radial-gradient(circle at 12% 12%, #ffffff 0 0.6%, transparent 0.9%), radial-gradient(circle at 34% 22%, #ffffff 0 0.5%, transparent 0.8%), radial-gradient(circle at 58% 8%, #ffffff 0 0.6%, transparent 0.9%), radial-gradient(circle at 70% 30%, #ffffff 0 0.4%, transparent 0.7%), radial-gradient(circle at 24% 34%, #ffffff 0 0.4%, transparent 0.7%), linear-gradient(180deg, #0b1026, #1e1b4b 55%, #2a1840 72%, #0d0a1c 84%)";
  return (
    <Scene theme="night" bg={SKY}>
      <style>{CSS}</style>
      <div className="cf">
        <div className="cf-head"><Text variant="title" truncate>{dying ? w.dying : w.title}</Text></div>
        <div className="cf-stage" ref={sceneRef}>
          <svg viewBox="22 24 156 96" preserveAspectRatio="xMidYMax meet" style={{ width: "100%", height: "100%", display: "block", overflow: "visible" }} aria-hidden="true">
            <defs>
              <radialGradient id="cf-glow">
                <stop offset="0" stopColor="#fb923c" stopOpacity="0.8" />
                <stop offset="0.45" stopColor="#f97316" stopOpacity="0.3" />
                <stop offset="1" stopColor="#f97316" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="cf-ground" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#1f1535" />
                <stop offset="1" stopColor="#0d0a1c" />
              </linearGradient>
            </defs>
            <path d="M-80 80 L-70 58 L-60 80 L-52 50 L-40 80 L-30 62 L-20 80 L-8 46 L4 80 L14 60 L24 80 L34 52 L46 80 L58 64 L68 80 L132 80 L142 60 L152 80 L162 50 L174 80 L184 58 L194 80 L206 46 L218 80 L228 62 L240 80 L252 54 L264 80 L280 80 L280 120 L-80 120 Z" fill="#1b1340" />
            <path d="M-80 90 L-66 64 L-54 90 L-44 70 L-30 90 L-20 58 L-6 90 L8 72 L20 90 L36 66 L50 90 L150 90 L162 64 L176 90 L188 70 L200 90 L212 56 L226 90 L240 68 L254 90 L280 90 L280 120 L-80 120 Z" fill="#0d0820" />
            <rect x="-80" y="88" width="360" height="32" fill="url(#cf-ground)" />
            <ellipse className="cf-glow" cx="100" cy="96" rx={56 * s} ry={30 * s} fill="url(#cf-glow)" />
            {around.slice(0, SEATS.length).map((id, i) => {
              const [x, y] = SEATS[i];
              const left = x < 100;
              return (
                <g key={id} data-seat={i} style={{ transformBox: "fill-box", transformOrigin: "50% 100%" }}>
                  <rect x={x - 11} y={y + 8} width="22" height="5" rx="2.5" fill="#78350f" stroke="#1c1917" strokeWidth="0.6" />
                  <path d={`M${x - 8} ${y + 9} Q${x - 9} ${y - 2} ${x} ${y - 3} Q${x + 9} ${y - 2} ${x + 8} ${y + 9} Z`} fill="#1e1b4b" />
                  <path d={`M${x - 8} ${y + 9} Q${x - 9} ${y - 2} ${x} ${y - 3} Q${x + 9} ${y - 2} ${x + 8} ${y + 9} Z`} fill={`url(#cf-lit-${left ? "r" : "l"})`} />
                  <circle className="cf-lit" cx={x} cy={y - 10} r="8.4" fill="none" stroke="#fdba74" strokeWidth="1.2" />
                  <circle cx={x} cy={y - 10} r="7.4" style={{ fill: accent(i) }} stroke="#1e1b4b" strokeWidth="1" />
                  {photoOf(id)
                    ? (
                      <>
                        <clipPath id={`cf-face-${i}`}><circle cx={x} cy={y - 10} r="7" /></clipPath>
                        <image href={photoOf(id)} x={x - 7} y={y - 17} width="14" height="14" preserveAspectRatio="xMidYMid slice" clipPath={`url(#cf-face-${i})`} />
                      </>
                    )
                    : (
                      <text x={x} y={y - 9.5} textAnchor="middle" dominantBaseline="central" fontSize="7.5" fontWeight="700" fill="#1e1b4b" className="s-avatar">
                        {firstLetter(nameOf(id))}
                      </text>
                    )}
                </g>
              );
            })}
            <defs>
              <linearGradient id="cf-lit-r" x1="0" y1="0" x2="1" y2="0"><stop offset="0.4" stopColor="#fb923c" stopOpacity="0" /><stop offset="1" stopColor="#fb923c" stopOpacity="0.75" /></linearGradient>
              <linearGradient id="cf-lit-l" x1="1" y1="0" x2="0" y2="0"><stop offset="0.4" stopColor="#fb923c" stopOpacity="0" /><stop offset="1" stopColor="#fb923c" stopOpacity="0.75" /></linearGradient>
            </defs>
            {[[82, 106], [93, 109], [107, 109], [118, 105], [77, 101], [123, 100]].map(([x, y], i) => (
              <ellipse key={i} cx={x} cy={y} rx="6" ry="3.6" fill={i % 2 ? "#57534e" : "#78716c"} stroke="#1c1917" strokeWidth="0.8" />
            ))}
            <rect x="84" y="97" width="34" height="6" rx="3" fill="#78350f" stroke="#1c1917" strokeWidth="0.8" transform="rotate(-14 101 100)" />
            <rect x="84" y="97" width="34" height="6" rx="3" fill="#92400e" stroke="#1c1917" strokeWidth="0.8" transform="rotate(14 101 100)" />
            <g ref={logRef} style={{ opacity: 0, transformBox: "fill-box", transformOrigin: "50% 50%" }}>
              <rect x="90" y="88" width="22" height="5" rx="2.5" fill="#a16207" stroke="#1c1917" strokeWidth="0.8" />
            </g>
            <g key={flare} className={flare ? "cf-flare" : undefined}>
              <g transform={`translate(100 101) scale(${s}) translate(-100 -101)`}>
                <path className="cf-a" d="M100 44 C113 60 122 74 116 90 C112 100 88 100 84 90 C78 74 87 60 100 44 Z" fill="#ef4444" />
                <path className="cf-b" d="M100 56 C110 68 115 78 111 91 C108 98 92 98 89 91 C85 78 90 68 100 56 Z" fill="#f97316" />
                <path className="cf-c" d="M100 68 C106 76 109 82 106 92 C104 96 96 96 94 92 C91 82 94 76 100 68 Z" fill="#fde047" />
                <ellipse cx="100" cy="94" rx="9" ry="3" fill="#fef3c7" opacity="0.8" />
              </g>
            </g>
            {Array.from({ length: 10 }, (_, i) => (
              <circle
                key={i} className="cf-spark" cx={95 + (i % 5) * 2.5} cy={74} r={i % 3 ? 1 : 1.4} fill="#fde68a"
                style={{ "--dx": `${((i * 7) % 15) - 7}px`, "--d": `${1.8 + (i % 3) * 0.5}s`, "--delay": `${-i * 0.33}s`, opacity: heat }}
              />
            ))}
          </svg>
        </div>
        <Only in="expanded">
          <div className="cf-say">{failed ? w.failed : around.length ? w.around(around.map((id) => nameOf(id).split(" ")[0]).join(", ")) : w.nobody}</div>
        </Only>
        <div className="cf-foot">
          <div className="cf-say" style={{ flex: 1, textAlign: "left" }}><Only in="row">{failed ? w.failed : around.length ? w.count(around.length) : w.nobody}</Only></div>
          {sitting ? <Button onPress={stoke}>{w.stoke}</Button> : <Button onPress={sit}>{w.sit}</Button>}
        </div>
      </div>
    </Scene>
  );
}
