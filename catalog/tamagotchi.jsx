import { useEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button } from "@spiral/ui";
import { animate, EASE } from "@spiral/play";

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const DROP = 3 * HOUR; // a heart of food or fun lasts three hours
const SHOW_MS = 2200; // eating, playing, hatching — as long as the animation

// The post's own words, in the language of whoever is looking at it.
const plural = (n, one, few, many) => {
  const d = n % 10, h = n % 100;
  return d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
};
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    name: "Пухнастик", egg: "Яйце", hatch: "Висидіти яйце", feed: "Погодувати", play: "Пограти", asleep: "спить",
    age: (d) => (d === 0 ? "перший день" : `${d} ${plural(d, "день", "дні", "днів")}`),
    food: "Ситість", fun: "Настрій", eggHint: "Хтось має його висидіти",
    hatched: "Вилупився Пухнастик!", feeds: "Пухнастик нагодований", plays: "гра з Пухнастиком",
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    name: "Пушистик", egg: "Яйцо", hatch: "Высидеть яйцо", feed: "Покормить", play: "Поиграть", asleep: "спит",
    age: (d) => (d === 0 ? "первый день" : `${d} ${plural(d, "день", "дня", "дней")}`),
    food: "Сытость", fun: "Настроение", eggHint: "Кто-то должен его высидеть",
    hatched: "Вылупился Пушистик!", feeds: "Пушистик накормлен", plays: "игра с Пушистиком",
  },
  en: {
    failed: "Couldn't save that — try again",
    name: "Fluffy", egg: "An egg", hatch: "Hatch the egg", feed: "Feed", play: "Play", asleep: "asleep",
    age: (d) => (d === 0 ? "day one" : `${d} ${d === 1 ? "day" : "days"}`),
    food: "Food", fun: "Fun", eggHint: "Somebody has to hatch it",
    hatched: "Fluffy hatched!", feeds: "fed Fluffy", plays: "played with Fluffy",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));

const INK = "#1f2a1a"; // the LCD's own black
const hearts = (n) => "♥".repeat(n) + "♡".repeat(4 - n);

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

const CSS = `
.tg { display: flex; flex-direction: column; gap: clamp(4px, 1.6cqi, 8px); height: 100%; min-width: 0; }
.tg > * { flex: none; min-width: 0; }
.tg > .tg-toy { flex: 1 1 0; min-height: 0; }
.tg-head { padding-right: 34px; min-width: 0; }
.tg-toy { position: relative; min-height: 0; }
.tg svg g, .tg svg path, .tg svg rect, .tg svg circle { transform-box: fill-box; }
@keyframes tg-walk { 0%, 100% { transform: translateX(-10px); } 50% { transform: translateX(10px); } }
@keyframes tg-hop { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-1px); } }
@keyframes tg-turn { 0%, 49.9% { transform: scaleX(1); } 50%, 100% { transform: scaleX(-1); } }
@keyframes tg-blink { 0%, 92%, 100% { transform: scaleY(1); } 96% { transform: scaleY(0.15); } }
@keyframes tg-egg { 0%, 60%, 100% { transform: rotate(0deg); } 70% { transform: rotate(-10deg); } 80% { transform: rotate(10deg); } 90% { transform: rotate(-6deg); } }
@keyframes tg-z { 0% { transform: translate(0, 0); opacity: 0; } 30% { opacity: 1; } 100% { transform: translate(2px, -5px); opacity: 0; } }
@keyframes tg-ball { 0%, 100% { transform: translate(0, 0); } 25% { transform: translate(1px, -6px); } 50% { transform: translate(2px, 0); } 75% { transform: translate(1px, -4px); } }
@keyframes tg-jump { 0%, 100% { transform: translateY(0); } 25%, 75% { transform: translateY(-3px); } 50% { transform: translateY(0); } }
@keyframes tg-bite { 0% { transform: scaleX(1); } 33% { transform: scaleX(0.66); } 66% { transform: scaleX(0.33); } 100% { transform: scaleX(0); } }
@keyframes tg-chew { 0%, 100% { transform: scaleY(1); } 50% { transform: scaleY(0.4); } }
@keyframes tg-shard { to { transform: translate(var(--dx), var(--dy)) rotate(var(--r)); opacity: 0; } }
.tg-walk { animation: tg-walk 8s steps(16) infinite; }
.tg-turn { transform-origin: 50% 50%; animation: tg-turn 8s steps(1) infinite; }
.tg-hop { animation: tg-hop 0.9s steps(2) infinite; }
.tg-face { transform-origin: 50% 40%; animation: tg-blink 4s steps(1) infinite; }
.tg-egg { transform-origin: 50% 100%; animation: tg-egg 1.6s steps(6) infinite; }
.tg-z { animation: tg-z 2.2s steps(5) infinite; }
.tg-ball { animation: tg-ball 1.1s steps(8) infinite; }
.tg-jump { animation: tg-jump 0.55s steps(4) infinite; }
.tg-bite { transform-origin: 0 50%; animation: tg-bite 2s steps(3) both; }
.tg-chew .tg-face { animation: tg-chew 0.3s steps(2) infinite; }
.tg-shard { animation: tg-shard 0.9s cubic-bezier(0.2, 0.7, 0.4, 1) both; }
.tg-btn { cursor: pointer; transition: transform 0.12s var(--s-ease-out); transform-origin: 50% 50%; }
.tg-btn:active { transform: translateY(2px) scale(0.92); }
.tg-say { text-align: center; font-size: clamp(11px, 3.6cqi, 14px); line-height: 1.25; color: #134e4a; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tg-btns { display: flex; gap: 6px; }
.tg-btns > div { flex: 1; display: grid; min-width: 0; }
.tg .s-button--primary { background: #0d9488; color: #ffffff; font-weight: 800; }
@media (prefers-reduced-motion: reduce) { .tg-walk, .tg-turn, .tg-hop, .tg-face, .tg-egg, .tg-z, .tg-ball, .tg-jump, .tg-chew .tg-face { animation: none; } }
`;

// Question 412: a real pixel pet. A mint egg-shaped toy on a keyring, a green
// LCD with a 16-pixel pet that walks in steps, blinks, munches, chases a ball
// and sleeps under its Zs, and three buttons that sink when pressed.
const BODY = [
  "......####......",
  "....##....##....",
  "...#........#...",
  "..#..........#..",
  "..#..........#..",
  ".#............#.",
  ".#............#.",
  ".#............#.",
  ".#............#.",
  "..#..........#..",
  "...##......##...",
  ".....######.....",
];
const EARS = ["...#........#...", "..##........##..", "..#.#......#.#.."]; // rows -3…-1 when grown
const FEET = ["....##....##....", "....##....##....", "..............##"]; // feet, and a tail on the last stage
const FACES = {
  plain: [[5, 5], [5, 6], [10, 5], [10, 6], [7, 8], [8, 8]],
  happy: [[4, 6], [5, 5], [6, 6], [9, 6], [10, 5], [11, 6], [6, 8], [7, 9], [8, 9], [9, 8]],
  sad: [[5, 5], [5, 6], [10, 5], [10, 6], [6, 9], [7, 8], [8, 8], [9, 9], [12, 7]],
  sleep: [[4, 6], [5, 6], [6, 6], [9, 6], [10, 6], [11, 6], [7, 8], [8, 8]],
};
const EGG = [
  "......####......",
  "....##....##....",
  "...#........#...",
  "..#...#..#...#..",
  "..#..#.##.#..#..",
  ".#............#.",
  ".#............#.",
  ".#............#.",
  "..#..........#..",
  "...##......##...",
  ".....######.....",
];
// Pixels as one path: a little square for every "#".
const pixels = (rows, dy = 0) => rows.flatMap((row, y) => [...row].map((c, x) => (c === "#" ? `M${x} ${y + dy}h1v1h-1z` : ""))).join("");
const dots = (list) => list.map(([x, y]) => `M${x} ${y}h1v1h-1z`).join("");

const Pet = ({ stage, face }) => (
  <g>
    {stage > 0 && <path d={pixels(EARS, -3).replace(/^/, "")} transform="translate(0 2)" fill={INK} />}
    <path d={`${pixels(BODY)}`} fill={INK} />
    <path d={pixels(BODY.map((row) => row.replace(/#(\.+)#/, (m, gap) => `#${"o".repeat(gap.length)}#`).replace(/[^o]/g, ".").replace(/o/g, "#")))} fill="#d9e4b4" opacity="0.6" />
    {stage > 0 && <path d={pixels(stage > 1 ? FEET : FEET.slice(0, 2), 12)} fill={INK} />}
    <g className="tg-face"><path d={dots(FACES[face] ?? FACES.plain)} fill={INK} /></g>
  </g>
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
  const now = useNow(60000);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const born = Number(state.born) || 0;
  const fedAt = Number(state.fedAt) || born;
  const playedAt = Number(state.playedAt) || born;
  const t = now ?? born;
  const level = (at) => Math.max(0, Math.min(4, 4 - Math.floor((t - at) / DROP)));
  const food = level(fedAt), fun = level(playedAt);
  const days = born ? Math.max(0, Math.floor((t - born) / DAY)) : 0;
  const stage = days < 1 ? 0 : days < 3 ? 1 : 2;
  const hour = new Date(t || 0).getHours();
  const night = born > 0 && now !== undefined && (hour >= 23 || hour < 7);

  // What the room just did to it, for everyone watching: eating, playing,
  // hatching — never replayed on opening the post.
  const [doing, setDoing] = useState(null);
  const timer = useRef(undefined);
  const show = (what) => {
    setDoing(what);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setDoing(null), SHOW_MS);
  };
  // Any change, not only a later one: a feeder whose clock runs behind
  // wrote an earlier time, and the pet did not eat (§ 5.80).
  useChanged(fedAt, (v, before) => { if (v !== before && state.fedAt) show("eat"); });
  useChanged(playedAt, (v, before) => { if (v !== before && state.playedAt) show("play"); });
  useChanged(born, (v, before) => { if (v && !before) show("hatch"); });
  useEffect(() => () => clearTimeout(timer.current), []);

  const face = doing === "eat" || doing === "play" ? "happy"
    : night ? "sleep"
    : food <= 1 || fun <= 1 ? "sad"
    : food >= 3 && fun >= 3 ? "happy" : "plain";
  const wants = born > 0 && !doing && !night && (food <= 1 ? "food" : fun <= 1 ? "fun" : null);

  const act = async (what) => {
    haptic(what === "hatch" ? "success" : "light");
    sound(what === "hatch" ? "win" : what === "feed" ? "pick" : "pop");
    const at = await Spiral.time.now();
    if (what === "hatch") apply({ setIfAbsent: { path: "born", value: at } }, summary({ line: every((w) => w.hatched) }));
    if (what === "feed") apply({ batch: { ops: [{ set: { path: "fedAt", value: at } }, { incr: { path: "meals", by: 1 } }] } }, summary({ line: every((w) => w.feeds) }));
    if (what === "play") apply({ batch: { ops: [{ set: { path: "playedAt", value: at } }, { incr: { path: "games", by: 1 } }] } }, summary({ line: every((w) => w.plays) }));
  };

  const title = born ? `${w.name} · ${night && !doing ? w.asleep : w.age(days)}` : w.egg;
  const btnRef = useRef(null);
  const tap = (what, i) => {
    move(btnRef.current?.children[i], [{ transform: "translateY(3px) scale(0.9)" }, { transform: "none" }], { duration: 260, easing: EASE.out, fill: "none" });
    act(what);
  };

  // A pastel desk (§ 5.76): the toy on its keyring, a green LCD, the pet in
  // the LCD's own black, drawn pixel by pixel.
  const DESK = "radial-gradient(circle, rgb(13 148 136 / 0.12) 1.5px, transparent 2px) 0 0 / 18px 18px, linear-gradient(180deg, #ecfeff, #fef3c7)";
  const P = 2.6; // one LCD pixel, in the drawing's units
  return (
    <Scene theme="sky" bg={DESK}>
      <style>{CSS}</style>
      <div className="tg">
        <div className="tg-head"><Text variant="title" truncate>{title}</Text></div>
        <div className="tg-toy">
          <svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid meet" style={{ width: "100%", height: "100%", display: "block", overflow: "visible" }} aria-hidden="true">
            <defs>
              <linearGradient id="tg-shell" x1="0" y1="0" x2="0.4" y2="1">
                <stop offset="0" stopColor="#99f6e4" />
                <stop offset="1" stopColor="#0d9488" />
              </linearGradient>
              <linearGradient id="tg-lcd" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#d4e2a8" />
                <stop offset="1" stopColor="#b5c78a" />
              </linearGradient>
              <pattern id="tg-px" width={P} height={P} patternUnits="userSpaceOnUse">
                <path d={`M0 0 H${P} M0 0 V${P}`} stroke={INK} strokeWidth="0.25" opacity="0.14" />
              </pattern>
            </defs>
            <circle cx="100" cy="6" r="9" fill="none" stroke="#a8a29e" strokeWidth="3" />
            <path d="M100 16 C150 16 184 70 184 118 C184 166 148 194 100 194 C52 194 16 166 16 118 C16 70 50 16 100 16 Z" fill="url(#tg-shell)" stroke="#115e59" strokeWidth="2.5" />
            <ellipse cx="62" cy="50" rx="20" ry="10" fill="#ffffff" opacity="0.4" transform="rotate(-32 62 50)" />
            <rect x="38" y="52" width="124" height="100" rx="20" fill="#f0fdfa" stroke="#115e59" strokeWidth="2" />
            <rect x="48" y="62" width="104" height="80" rx="8" fill="url(#tg-lcd)" stroke="#6b7a55" strokeWidth="1.5" />
            <g opacity={night && !doing ? 0.55 : 1}>
              {born > 0 && (
                <g transform="translate(54 67)" fill={INK}>
                  {Array.from({ length: 4 }, (_, i) => <path key={`f${i}`} transform={`translate(${i * 8} 0)`} d={i < food ? "M1 0h2v1h1v-1h2v1h1v2h-1v1h-1v1h-1v1h-1v-1h-1v-1h-1v-1h-1v-2h1z" : "M1 0h2v1h-2zM4 0h2v1h-2zM0 1h1v2h-1zM6 1h1v2h-1zM1 3h1v1h-1zM5 3h1v1h-1zM2 4h1v1h-1zM4 4h1v1h-1zM3 5h1v1h-1z"} />)}
                  {Array.from({ length: 4 }, (_, i) => <path key={`g${i}`} transform={`translate(${62 + i * 8} 0)`} d={i < fun ? "M3 0h1v2h2v1h-1v1h1v2h-1v-1h-2v-1h-1v1h-2v1h-1v-2h1v-1h-1v-1h2z" : "M3 0h1v1h-1zM0 2h2v1h-2zM5 2h2v1h-2zM1 4h1v1h-1zM5 4h1v1h-1z"} />)}
                </g>
              )}
              <g transform={`translate(${100 - 8 * P} ${84})`}>
                <g transform={`scale(${P})`}>
                  {!born ? (
                    <g className="tg-egg"><path d={pixels(EGG, 3)} fill={INK} /></g>
                  ) : (
                    <g className={doing || night || face === "sad" ? undefined : "tg-walk"}>
                      <g className={doing || night || face === "sad" ? undefined : "tg-turn"}>
                        <g className={doing === "play" ? "tg-jump" : night && !doing ? undefined : doing === "eat" ? "tg-chew" : "tg-hop"}>
                          <Pet stage={stage} face={face} />
                        </g>
                      </g>
                    </g>
                  )}
                  {doing === "eat" && <g transform="translate(17 7)"><g className="tg-bite"><path d="M1 0h3v1h1v1h1v2h-6v-2h1z M0 4h6v1h-6z" fill={INK} /></g></g>}
                  {doing === "play" && <g transform="translate(19 9)"><g className="tg-ball"><path d="M1 0h2v1h1v2h-1v1h-2v-1h-1v-2h1z" fill={INK} /></g></g>}
                  {doing === "hatch" && [[-6, -8, -90], [6, -9, 120], [-8, 2, -160], [8, 1, 140]].map(([dx, dy, r], i) => (
                    <path key={i} className="tg-shard" d={`M${4 + i * 2} ${3 + (i % 2) * 2}h3v1h-1v1h-2z`} fill={INK} style={{ "--dx": `${dx}px`, "--dy": `${dy}px`, "--r": `${r}deg` }} />
                  ))}
                  {night && !doing && born > 0 && (
                    <g fill={INK}>
                      <path className="tg-z" d="M14 -2h3v1h-1v1h-1v1h2v1h-3v-1h1v-1h1v-1h-2z" />
                      <path className="tg-z" d="M18 -6h3v1h-1v1h-1v1h2v1h-3v-1h1v-1h1v-1h-2z" style={{ animationDelay: "-1.1s" }} />
                    </g>
                  )}
                </g>
              </g>
              {wants && (
                <g transform="translate(130 82)">
                  <rect x="-10" y="-9" width="20" height="18" rx="4" fill="#ecf3cf" stroke={INK} strokeWidth="1.4" />
                  <g transform={`translate(-6 -5) scale(1.6)`} fill={INK}>
                    {wants === "food" ? <path d="M1 0h3v1h1v1h1v2h-6v-2h1z M0 4h6v1h-6z" /> : <path d="M1 0h2v1h1v2h-1v1h-2v-1h-1v-2h1z" />}
                  </g>
                </g>
              )}
            </g>
            <rect x="48" y="62" width="104" height="80" rx="8" fill="url(#tg-px)" />
            <g ref={btnRef}>
              {[["feed", 70, 170], ["hatch", 100, 176], ["play", 130, 170]].map(([what, x, y], i) => (
                <g key={what} className="tg-btn" onClick={() => tap(born ? (what === "hatch" ? "feed" : what) : "hatch", i)}>
                  <circle cx={x} cy={y + 2} r="9" fill="#115e59" />
                  <circle cx={x} cy={y} r="9" fill={["#fda4af", "#fde68a", "#a5b4fc"][i]} stroke="#115e59" strokeWidth="2" />
                  <circle cx={x - 3} cy={y - 3} r="2.5" fill="#ffffff" opacity="0.6" />
                </g>
              ))}
            </g>
          </svg>
        </div>
        <div className="tg-say">{failed ? w.failed : born ? `${w.food} ${hearts(food)} · ${w.fun} ${hearts(fun)}` : w.eggHint}</div>
        <div className="tg-btns">
          {born
            ? <><div><Button onPress={() => act("feed")}>{w.feed}</Button></div><div><Button variant="secondary" onPress={() => act("play")}>{w.play}</Button></div></>
            : <div><Button onPress={() => act("hatch")}>{w.hatch}</Button></div>}
        </div>
      </div>
    </Scene>
  );
}
