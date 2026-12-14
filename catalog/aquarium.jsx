import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Only } from "@spiral/ui";
import { animate, EASE } from "@spiral/play";

const HUNGRY_MS = 12 * 3600 * 1000; // unfed this long, the fish slow down and sink
const FEED_REST_MS = 3000; // a feed is one action, not one per tap

// The post's own words, in the language of whoever is looking at it.
const plural = (n, one, few, many) => {
  const d = n % 10, h = n % 100;
  return d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
};
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    title: "Акваріум", hungry: "Рибки голодні", add: "Запустити рибку", feed: "Погодувати", change: "Інша рибка",
    fish: (n) => `${n} ${plural(n, "рибка", "рибки", "рибок")}`, empty: "У кожного своя рибка",
    fed: (a) => `годували ${a}`, never: "ще не годували", whose: "Чиї рибки",
    ago: (m) => (m < 1 ? "щойно" : m < 60 ? `${m} хв тому` : m < 1440 ? `${Math.floor(m / 60)} год тому` : `${Math.floor(m / 1440)} дн тому`),
    adds: "нова рибка в акваріумі", feeds: "рибки нагодовані",
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    title: "Аквариум", hungry: "Рыбки голодные", add: "Запустить рыбку", feed: "Покормить", change: "Другая рыбка",
    fish: (n) => `${n} ${plural(n, "рыбка", "рыбки", "рыбок")}`, empty: "У каждого своя рыбка",
    fed: (a) => `кормили ${a}`, never: "ещё не кормили", whose: "Чьи рыбки",
    ago: (m) => (m < 1 ? "только что" : m < 60 ? `${m} мин назад` : m < 1440 ? `${Math.floor(m / 60)} ч назад` : `${Math.floor(m / 1440)} дн назад`),
    adds: "новая рыбка в аквариуме", feeds: "рыбки накормлены",
  },
  en: {
    failed: "Couldn't save that — try again",
    title: "Aquarium", hungry: "The fish are hungry", add: "Add a fish", feed: "Feed", change: "Another fish",
    fish: (n) => `${n} fish`, empty: "Everyone gets a fish",
    fed: (a) => `fed ${a}`, never: "not fed yet", whose: "Whose fish",
    ago: (m) => (m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} d ago`),
    adds: "added a fish", feeds: "fed the fish",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

// Eight fish that look nothing alike, each drawn facing right in a 64 × 40
// box: its own body, fins, tail and pattern. Whose is whose comes from the
// person's id (`looks`), so a fish is the same on every phone.
const SPECIES = 8;
const kindOf = (v) => ((Math.trunc(Number(v)) || 0) % SPECIES + SPECIES) % SPECIES;
const EYE = (x, y, r = 4) => (
  <>
    <circle cx={x} cy={y} r={r} fill="#ffffff" />
    <circle cx={x + r * 0.28} cy={y} r={r * 0.55} fill="#0f172a" />
    <circle cx={x + r * 0.45} cy={y - r * 0.25} r={r * 0.2} fill="#ffffff" />
  </>
);
const tail = (x, y, d, fill, extra) => <g className="aq-tail" style={{ transformOrigin: `${x}px ${y}px` }}><path d={d} fill={fill} {...extra} /></g>;
const DRAW = [
  // 0 clownfish: orange, three white bands edged in black
  () => (
    <>
      {tail(14, 20, "M15 20 L3 8 Q7 20 3 32 Z", "#f97316", { stroke: "#1c1917", strokeWidth: 1.5 })}
      <path d="M26 9 Q34 0 44 9 Z" fill="#f97316" stroke="#1c1917" strokeWidth="1.5" />
      <ellipse cx="34" cy="21" rx="21" ry="12.5" fill="#fb923c" stroke="#1c1917" strokeWidth="1.5" />
      <path d="M22 11 Q27 21 22 31 L26 32 Q31 21 26 10 Z M35 8.5 Q39 21 35 33.5 L39 33 Q43 21 39 9 Z M48 12 Q50 21 48 30 L51 28 Q53 21 51 14 Z" fill="#ffffff" stroke="#1c1917" strokeWidth="1" />
      {EYE(49, 17, 3.6)}
    </>
  ),
  // 1 angelfish: a tall silver diamond, black bars, long trailing fins
  () => (
    <>
      {tail(14, 20, "M16 20 L5 13 L6 27 Z", "#e5e7eb", { stroke: "#64748b", strokeWidth: 1 })}
      <path d="M20 20 L38 -2 L36 10 L46 20 L36 30 L38 42 Z" fill="#fde68a" stroke="#a16207" strokeWidth="1" />
      <path d="M18 20 Q32 4 50 20 Q32 36 18 20 Z" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1" />
      <path d="M27 11 V29 M35 8 V32 M43 13 V27" stroke="#1f2937" strokeWidth="3" />
      {EYE(45, 18, 3.4)}
    </>
  ),
  // 2 blue tang: royal blue, a black swoosh, a yellow tail
  () => (
    <>
      {tail(14, 20, "M15 20 L4 9 L8 20 L4 31 Z", "#facc15")}
      <path d="M24 10 Q36 2 48 11 Z M24 30 Q36 38 46 30 Z" fill="#1d4ed8" />
      <ellipse cx="34" cy="20" rx="21" ry="12" fill="#2563eb" />
      <path d="M20 16 Q30 10 42 14 Q46 18 40 20 Q30 15 26 22 Q22 26 20 22 Z" fill="#0f172a" />
      <path d="M17 20 h4" stroke="#facc15" strokeWidth="2.5" strokeLinecap="round" />
      {EYE(48, 16, 3.6)}
    </>
  ),
  // 3 puffer: a round sandy ball with brown spots and little spines
  () => (
    <>
      {tail(14, 21, "M16 21 L8 15 L9 27 Z", "#ca8a04")}
      <circle cx="34" cy="21" r="16" fill="#fde047" stroke="#a16207" strokeWidth="1.2" />
      <path d="M22 28 Q34 38 46 28 Q34 33 22 28 Z" fill="#fefce8" />
      <g fill="#92400e"><circle cx="28" cy="13" r="2" /><circle cx="36" cy="10" r="1.6" /><circle cx="24" cy="21" r="1.8" /><circle cx="33" cy="18" r="1.5" /><circle cx="41" cy="14" r="1.4" /></g>
      <path d="M22 9 l-2 -3 M30 5 l0 -3 M40 6 l2 -3 M18 18 l-3 -1" stroke="#a16207" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M48 24 q3 1 0 3" stroke="#0f172a" strokeWidth="1.4" fill="none" />
      {EYE(43, 17, 4.4)}
    </>
  ),
  // 4 goldfish: plump gold, a big flowing double tail
  () => (
    <>
      {tail(18, 20, "M19 20 C10 6 2 4 1 10 C6 14 8 18 10 20 C8 22 6 26 1 30 C2 36 10 34 19 20 Z", "#fdba74", { opacity: 0.9 })}
      <path d="M28 9 Q36 1 42 10 Z" fill="#fb923c" opacity="0.9" />
      <ellipse cx="35" cy="21" rx="18" ry="13" fill="#f59e0b" />
      <ellipse cx="38" cy="16" rx="10" ry="5" fill="#fde68a" opacity="0.6" />
      <path d="M33 31 Q36 39 41 32 Z" fill="#fb923c" />
      {EYE(46, 17, 3.8)}
    </>
  ),
  // 5 betta: deep crimson into violet, huge flowing fins
  () => (
    <>
      {tail(22, 20, "M23 20 C12 2 0 2 0 12 C2 18 4 20 0 28 C0 38 12 38 23 20 Z", "#7c3aed", { opacity: 0.85 })}
      <path d="M26 12 C30 0 42 -2 44 10 Z" fill="#a21caf" opacity="0.85" />
      <path d="M28 28 C30 40 44 42 44 30 Z" fill="#a21caf" opacity="0.85" />
      <ellipse cx="38" cy="20" rx="16" ry="8.5" fill="#be123c" />
      <path d="M28 18 Q38 14 50 18" stroke="#fda4af" strokeWidth="1.2" fill="none" opacity="0.7" />
      {EYE(48, 18, 3.2)}
    </>
  ),
  // 6 neon tetra: slim, an electric blue line over a red belly
  () => (
    <>
      {tail(14, 20, "M15 20 L4 12 L6 20 L4 28 Z", "#cbd5e1", { opacity: 0.9 })}
      <path d="M30 13 Q34 8 38 13 Z" fill="#cbd5e1" />
      <path d="M14 20 Q34 8 54 19 Q34 32 14 20 Z" fill="#e2e8f0" />
      <path d="M16 21 Q30 26 44 23 Q34 29 18 22 Z" fill="#ef4444" />
      <path d="M17 18 Q34 13 50 17" stroke="#22d3ee" strokeWidth="3.4" fill="none" strokeLinecap="round" />
      {EYE(49, 18, 3)}
    </>
  ),
  // 7 discus: a round turquoise disc with wavy orange lines
  () => (
    <>
      {tail(14, 20, "M15 20 L6 12 L7 28 Z", "#0d9488")}
      <circle cx="34" cy="20" r="17" fill="#2dd4bf" stroke="#0f766e" strokeWidth="1.5" />
      <path d="M20 12 q5 -3 10 0 t10 0 t8 1 M18 19 q5 -3 10 0 t10 0 t10 0 M19 26 q5 -3 10 0 t10 0 t9 0" stroke="#f97316" strokeWidth="2" fill="none" />
      {EYE(44, 17, 3.6)}
    </>
  ),
];
const Fish = ({ look }) => (
  <svg viewBox="0 0 64 40" style={{ width: "100%", height: "100%", display: "block", overflow: "visible", filter: look.tint ? `hue-rotate(${look.tint}deg)` : undefined }}>
    {DRAW[look.species]()}
  </svg>
);

// Whose fish looks like what: in the order they came, each takes the first
// species nobody has yet, starting from its own id's (plus the owner's own
// «another fish» presses). Only once all eight are taken do two share a
// shape, and then the newer one gets a different colour.
const looks = (list) => {
  const taken = new Set();
  const out = {};
  list.forEach((f, i) => {
    const start = Math.floor(hash(f.id) * SPECIES) + kindOf(f.kind);
    let species = start % SPECIES;
    if (taken.size < SPECIES) {
      for (let k = 0; k < SPECIES && taken.has(species); k += 1) species = (start + k + 1) % SPECIES;
    }
    taken.add(species);
    out[f.id] = { species, tint: i >= SPECIES ? 40 + ((Math.floor(i / SPECIES) * 97) % 280) : 0 };
  });
  return out;
};

// The floor: sand, a sunken castle, a starfish and pebbles.
const Floor = () => (
  <svg className="aq-floor" viewBox="0 0 300 60" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <path d="M0 34 Q40 22 90 30 T190 28 T300 30 V60 H0 Z" fill="#d6b98a" />
    <path d="M0 42 Q60 34 120 40 T240 38 T300 40 V60 H0 Z" fill="#c4a274" />
    <g transform="translate(206 2)">
      <path d="M4 32 V12 h6 v-6 h4 v6 h6 V0 h6 v6 h4 V0 h6 v12 h6 v-6 h4 v6 h6 v20 z" fill="#6b5b95" />
      <path d="M26 32 v-9 a5 5 0 0 1 10 0 v9 z" fill="#3b2f63" />
      <rect x="12" y="16" width="4" height="6" rx="2" fill="#3b2f63" />
      <rect x="46" y="16" width="4" height="6" rx="2" fill="#3b2f63" />
    </g>
    <path d="M58 40 l3 -7 l3 7 l7 1 l-5 4 l2 7 l-7 -4 l-6 4 l2 -7 l-5 -4 z" fill="#fb7185" />
    <ellipse cx="140" cy="44" rx="7" ry="4" fill="#9ca3af" /><ellipse cx="152" cy="47" rx="5" ry="3" fill="#6b7280" /><ellipse cx="30" cy="50" rx="6" ry="3.5" fill="#a8a29e" />
  </svg>
);

// The same number from the same id on every phone: a fish keeps its lane.
const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
};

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

// ---- feeding time -----------------------------------------------------------
// A feed is planned from the feed itself: its time seeds every random number,
// and every phone works out the same pinch of flakes, the same paths and the
// same bites, then plays them on the room's clock. Positions are in the
// tank's own units (cqw across, cqh down); nothing is decided by a frame loop.
const FEED_SPAN = 15; // seconds from the feed until the last flake has faded
const LAP_X = [3, 80]; // a lane's swim, as the CSS keyframes have it
const rng = (seed) => {
  let s = Math.floor(seed * 4294967296) >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
// CSS `ease-in-out` as a function, to know where a lane's fish is at a moment.
const easeInOut = (x) => {
  const bx = (t) => 3 * 0.42 * t * (1 - t) ** 2 + 3 * 0.58 * t * t * (1 - t) + t ** 3;
  const by = (t) => 3 * t * t * (1 - t) + t ** 3;
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i += 1) { const mid = (lo + hi) / 2; if (bx(mid) < x) lo = mid; else hi = mid; }
  return by((lo + hi) / 2);
};
// Where a swimming fish is on its lane at a host time, and which way it faces.
const onLane = (lap, phase, at) => {
  const p = (((at + phase * lap) % lap) + lap) % lap / lap;
  const out = p < 0.5;
  const u = out ? p / 0.5 : (p - 0.5) / 0.5;
  const k = easeInOut(u);
  return { x: out ? LAP_X[0] + (LAP_X[1] - LAP_X[0]) * k : LAP_X[1] - (LAP_X[1] - LAP_X[0]) * k, face: out ? 1 : -1 };
};

const makeFlakes = (seed, sandY) => {
  const r = rng(seed);
  const x0 = 30 + r() * 40; // the pinch goes in at one spot
  const flakes = Array.from({ length: 18 }, (_, j) => {
    const enter = 0.12 + j * 0.045 + r() * 0.05;
    const cx = (r() - 0.5) * 5;
    const spread = (r() - 0.5) * 2;
    const amp = 1 + r() * 2.2, period = 1.3 + r() * 1.4, phase = r() * Math.PI * 2;
    const vEnd = 5 + r() * 4, v0 = 34 + r() * 14, tau = 0.3 + r() * 0.15;
    const spin = (r() < 0.5 ? -1 : 1) * (50 + r() * 90), rot0 = r() * 360;
    const size = 0.75 + r() * 0.5;
    const color = ["#fcd34d", "#fbbf24", "#fb923c", "#f97316", "#fde68a"][Math.floor(r() * 5)];
    const at = (t) => {
      const s = Math.max(0, t - enter);
      const y = 2 + vEnd * s + (v0 - vEnd) * tau * (1 - Math.exp(-s / tau));
      return { x: x0 + cx + spread * 30 * (1 - Math.exp(-s / 2.8)) + amp * Math.sin(phase + (2 * Math.PI * s) / period) * Math.min(1, s * 1.5), y: Math.min(y, sandY), r: rot0 + spin * Math.min(s, 6) };
    };
    let land = FEED_SPAN;
    for (let t = enter; t < FEED_SPAN; t += 0.05) if (at(t).y >= sandY) { land = t; break; }
    return { j, enter, at, land, size, color, eaten: null };
  });
  return { x0, flakes };
};

// Fish take the nearest flake nobody has claimed, dart, glide, bite, and go on;
// in a fixed order (by when each is free, then by id), so it is one story.
const makeFeed = ({ seed, fish, sandY, fishW, fishH, at0 }) => {
  const { x0, flakes } = makeFlakes(seed, sandY);
  const mouth = (face) => ({ x: face > 0 ? fishW * 0.86 : fishW * 0.14, y: fishH * 0.55 });
  const ranks = [...fish].sort((a, b) => a.top - b.top).map((f) => f.id);
  const runs = fish.map((f) => {
    const start = onLane(f.lap, f.phase, at0);
    return { f, rank: ranks.indexOf(f.id), t: 0.3 + hash(`${f.id}#wake`) * 0.7, x: start.x, y: f.top, face: start.face, path: [{ t: 0, x: start.x, y: f.top, face: start.face }], bites: [] };
  });
  // Where a fish is at a moment, from its path so far (straight between stops).
  const posAt = (u, t) => {
    const path = u.path;
    if (t >= path[path.length - 1].t) return path[path.length - 1];
    for (let i = 1; i < path.length; i += 1) {
      if (path[i].t >= t) {
        const a = path[i - 1], b = path[i], k = (t - a.t) / Math.max(0.001, b.t - a.t);
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
      }
    }
    return path[0];
  };
  const bites = [];
  for (let guard = 0; guard < 120; guard += 1) {
    const free = runs.filter((u) => u.t < 10.5).sort((a, b) => a.t - b.t || hash(a.f.id) - hash(b.f.id))[0];
    if (!free) break;
    let best = null;
    for (const fl of flakes) {
      if (fl.eaten !== null) continue;
      const guess = Math.max(free.t + 0.6, fl.enter + 0.25);
      if (guess >= fl.land - 0.2) continue;
      const p = fl.at(guess);
      // Near a flake another fish is already after costs extra: the school
      // spreads over the pinch instead of piling onto one flake.
      const crowd = runs.filter((o) => {
        if (o === free) return false;
        const q = posAt(o, guess);
        return Math.abs(q.x - (p.x - fishW / 2)) < fishW * 0.95 && Math.abs(q.y - (p.y - fishH / 2)) < fishH * 1.05;
      }).length;
      // Each fish keeps to its own depth band as the flakes sink past, the
      // top lane's at the surface, the lowest's near the sand.
      const band = (sandY - 4) / runs.length;
      const lo = 4 + free.rank * band - fishH * 0.4, hi = 4 + (free.rank + 1) * band + fishH * 0.2;
      const d = Math.hypot(p.x - free.x, (p.y - free.y) * 0.8) + crowd * 140 + (p.y >= lo && p.y <= hi ? 0 : 45);
      if (!best || d < best.d - 0.001) best = { fl, d };
    }
    if (!best) { free.t = 11; break; }
    const fl = best.fl;
    // Where they meet: fly toward where the flake will be, twice refined.
    let tA = Math.max(free.t + 0.5, fl.enter + 0.25), p = fl.at(tA);
    for (let k = 0; k < 3; k += 1) {
      const d = Math.hypot(p.x - free.x, p.y - free.y);
      tA = Math.max(free.t + 0.45 + d / 48, fl.enter + 0.25);
      p = fl.at(tA);
    }
    if (tA >= fl.land || tA > 11) { fl.eaten = -1; continue; }
    const face = p.x >= free.x + fishW * 0.5 ? 1 : -1;
    const m = mouth(face);
    const to = { x: p.x - m.x, y: p.y - m.y };
    const burst = free.t + (tA - free.t) * 0.38;
    free.path.push({ t: free.t + 0.12, x: free.x, y: free.y, face, turn: true });
    free.path.push({ t: burst, x: free.x + (to.x - free.x) * 0.72, y: free.y + (to.y - free.y) * 0.72, face, ease: EASE.out });
    free.path.push({ t: tA, x: to.x, y: to.y, face, ease: EASE.out });
    fl.eaten = tA;
    free.goal = { x: p.x, y: p.y, t: tA };
    free.bites.push(tA);
    bites.push({ t: tA, x: p.x, y: p.y });
    free.x = to.x; free.y = to.y; free.face = face;
    free.t = tA + 0.45;
  }
  for (const fl of flakes) if (fl.eaten === -1) fl.eaten = null;
  const end = Math.min(11, Math.max(2.5, ...bites.map((b) => b.t + 0.7)));
  // Home again, all at one moment: to where each lane will be by then, so
  // the swimming fish takes over exactly where the feeding one stops.
  const ends = runs.map((u) => Math.max(end, u.path[u.path.length - 1].t + 0.3));
  const back = Math.max(...ends) + 1.6;
  runs.forEach((u, i) => {
    const home = onLane(u.f.lap, u.f.phase, at0 + back * 1000);
    u.path.push({ t: ends[i], x: u.x, y: u.y, face: u.face });
    u.path.push({ t: ends[i] + 0.15, x: u.x, y: u.y, face: home.face, turn: true });
    u.path.push({ t: back, x: home.x, y: u.f.top, face: home.face, ease: EASE.inOut });
  });
  return { x0, flakes, runs, bites, back };
};

// The plan as Web Animations, started where the room's clock says it is.
const playFeed = (root, plan, elapsed) => {
  if (!root) return () => {};
  const made = [];
  const run = (el, frames, ms) => {
    if (!el?.animate) return;
    made.push(el.animate(frames, { duration: ms, delay: -elapsed * 1000, fill: "both", easing: "linear" }));
  };
  const span = FEED_SPAN * 1000;
  const off = (t) => Math.min(1, Math.max(0, (t * 1000) / span));
  root.querySelectorAll(".aq-ripple").forEach((el, i) => run(el, [
    { offset: 0, transform: "translate(-50%, -50%) scale(0.2)", opacity: 0 },
    { offset: off(0.1 + i * 0.22), transform: "translate(-50%, -50%) scale(0.2)", opacity: 0.9 },
    { offset: off(1.2 + i * 0.22), transform: "translate(-50%, -50%) scale(1.6)", opacity: 0 },
    { offset: 1, transform: "translate(-50%, -50%) scale(1.6)", opacity: 0 },
  ], span));
  plan.flakes.forEach((fl) => {
    const el = root.querySelector(`[data-flake="${fl.j}"]`);
    const stop = fl.eaten ?? Math.min(FEED_SPAN - 0.1, fl.land + 3.4);
    const frames = [{ offset: 0, transform: `translate(${fl.at(0).x}cqw, 2cqh) rotate(0deg) scale(${fl.size})`, opacity: 0 }];
    frames.push({ offset: off(fl.enter), transform: `translate(${fl.at(fl.enter).x}cqw, 2cqh) rotate(${fl.at(fl.enter).r}deg) scale(${fl.size})`, opacity: 1 });
    for (let t = fl.enter + 0.1; t < Math.min(stop, fl.land); t += 0.1) {
      const p = fl.at(t);
      frames.push({ offset: off(t), transform: `translate(${p.x.toFixed(2)}cqw, ${p.y.toFixed(2)}cqh) rotate(${p.r.toFixed(0)}deg) scale(${fl.size})`, opacity: 1 });
    }
    const last = fl.at(Math.min(stop, fl.land));
    const pose = `translate(${last.x.toFixed(2)}cqw, ${last.y.toFixed(2)}cqh) rotate(${last.r.toFixed(0)}deg) scale(${fl.size})`;
    frames.push({ offset: off(Math.min(stop, fl.land)), transform: pose, opacity: 1 });
    if (fl.eaten === null) frames.push({ offset: off(stop - 1), transform: pose, opacity: 1 });
    frames.push({ offset: off(stop) + (fl.eaten === null ? 0 : 0.0005), transform: pose, opacity: 0 });
    frames.push({ offset: 1, transform: pose, opacity: 0 });
    run(el, frames.filter((f, i, all) => i === 0 || f.offset >= all[i - 1].offset), span);
  });
  plan.bites.forEach((b, i) => run(root.querySelector(`[data-bite="${i}"]`), [
    { offset: 0, transform: `translate(${b.x}cqw, ${b.y}cqh) scale(0.4)`, opacity: 0 },
    { offset: off(b.t), transform: `translate(${b.x}cqw, ${b.y}cqh) scale(0.4)`, opacity: 0 },
    { offset: off(b.t + 0.05), transform: `translate(${b.x}cqw, ${b.y - 1}cqh) scale(1)`, opacity: 0.9 },
    { offset: off(b.t + 0.9), transform: `translate(${b.x + 1}cqw, ${b.y - 12}cqh) scale(1.1)`, opacity: 0 },
    { offset: 1, transform: `translate(${b.x + 1}cqw, ${b.y - 12}cqh) scale(1.1)`, opacity: 0 },
  ], span));
  plan.runs.forEach((u) => {
    const el = root.querySelector(`[data-feeder="${u.f.id}"]`);
    const back = plan.back * 1000;
    const at = (t) => Math.min(1, Math.max(0, (t * 1000) / back));
    run(el, u.path.map((p, i) => ({ offset: at(p.t), transform: `translate(${p.x.toFixed(2)}cqw, ${p.y.toFixed(2)}cqh)`, easing: u.path[i + 1]?.ease ?? "linear" })).concat(u.path[u.path.length - 1].t < plan.back ? [{ offset: 1, transform: `translate(${u.path[u.path.length - 1].x.toFixed(2)}cqw, ${u.path[u.path.length - 1].y.toFixed(2)}cqh)` }] : []), back);
    // The pose: turning to the target, a snap of the jaw and a happy wiggle at each bite.
    const pose = [];
    let face = u.path[0].face;
    pose.push({ offset: 0, transform: `scaleX(${face}) rotate(0deg) scale(1, 1)` });
    for (const p of u.path) {
      if (p.turn && p.face !== face) {
        pose.push({ offset: at(p.t - 0.12), transform: `scaleX(${face}) rotate(0deg) scale(1, 1)` });
        pose.push({ offset: at(p.t), transform: `scaleX(${p.face}) rotate(0deg) scale(1, 1)` });
        face = p.face;
      }
      if (u.bites.includes(p.t)) {
        pose.push({ offset: at(p.t), transform: `scaleX(${face}) rotate(0deg) scale(0.86, 1.12)` });
        pose.push({ offset: at(p.t + 0.08), transform: `scaleX(${face}) rotate(-9deg) scale(1, 1)` });
        pose.push({ offset: at(p.t + 0.18), transform: `scaleX(${face}) rotate(8deg) scale(1, 1)` });
        pose.push({ offset: at(p.t + 0.3), transform: `scaleX(${face}) rotate(0deg) scale(1, 1)` });
      }
    }
    pose.push({ offset: 1, transform: `scaleX(${face}) rotate(0deg) scale(1, 1)` });
    pose.sort((a, b) => a.offset - b.offset);
    run(el?.querySelector(".aq-pose"), pose, back);
  });
  return () => made.forEach((a) => a.cancel());
};

const CSS = `
@keyframes aq-swim { 0% { transform: translateX(3%); } 50% { transform: translateX(80%); } 100% { transform: translateX(3%); } }
@keyframes aq-face { 0%, 49.9% { transform: scaleX(1); } 50%, 99.9% { transform: scaleX(-1); } 100% { transform: scaleX(1); } }
@keyframes aq-bob { 0%, 100% { transform: translateY(-3px); } 50% { transform: translateY(3px); } }
@keyframes aq-swish { 0%, 100% { transform: rotate(-12deg); } 50% { transform: rotate(12deg); } }
@keyframes aq-rise { from { transform: translateY(0); opacity: 0.85; } to { transform: translateY(-100%); opacity: 0; } }
@keyframes aq-wobble { 0%, 100% { transform: translateX(-2px); } 50% { transform: translateX(2px); } }
@keyframes aq-fall { from { transform: translateY(-4%); opacity: 1; } to { transform: translateY(100%); opacity: 0.2; } }
@keyframes aq-sway { 0%, 100% { transform: rotate(-6deg); } 50% { transform: rotate(6deg); } }
@keyframes aq-light { from { transform: translateX(-30%) skewX(-12deg); } to { transform: translateX(30%) skewX(-12deg); } }
.aq { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; gap: clamp(5px, 2cqi, 10px); height: 100%; }
.aq-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-right: 34px; min-width: 0; }
.aq-head > :first-child { min-width: 0; }
.aq-tank { position: relative; min-height: 0; overflow: hidden; border-radius: 16px; container-type: size; background: linear-gradient(180deg, rgb(255 255 255 / 0.10), transparent 30%); box-shadow: inset 0 0 0 2px rgb(255 255 255 / 0.22), inset 0 -10px 30px rgb(0 0 0 / 0.25); }
.aq-tank::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 6px; background: rgb(255 255 255 / 0.25); }
.aq-rays { position: absolute; inset: -10% -20%; background: repeating-linear-gradient(100deg, transparent 0 14%, rgb(255 255 255 / 0.07) 16% 20%, transparent 22% 34%); animation: aq-light 9s var(--s-ease-in-out) infinite alternate; pointer-events: none; }
.aq-floor { position: absolute; left: 0; right: 0; bottom: 0; width: 100%; height: min(26cqh, 21cqw); }
.aq-lane { position: absolute; left: 0; right: 0; top: 0; pointer-events: none; animation: aq-swim var(--d) ease-in-out var(--delay) infinite; }
.aq-depth { transition: transform 1.4s var(--s-ease-out); }
.aq-drop { position: relative; width: calc(clamp(44px, 25cqmin, 96px) * var(--k, 1)); pointer-events: auto; cursor: pointer; }
.aq-face { width: 100%; aspect-ratio: 8 / 5; animation: aq-face var(--d) linear var(--delay) infinite; }
.aq-mine::before { content: ""; position: absolute; inset: -18% -12%; border-radius: 50%; background: radial-gradient(closest-side, rgb(253 230 138 / 0.45), transparent); pointer-events: none; }
.aq-tag { position: absolute; left: 50%; bottom: 100%; translate: -50% 0; margin-bottom: 1px; max-width: 9em; padding: 1px 7px; border-radius: 999px; background: rgb(8 47 73 / 0.82); color: #ffffff; font-size: clamp(11px, 3.8cqi, 13px); font-weight: 700; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; }
.aq-mine .aq-tag { background: #fcd34d; color: #164e63; }
.aq .s-button:focus:not(:focus-visible) { outline: none; }
.aq-bob { width: 100%; height: 100%; animation: aq-bob 3.2s ease-in-out var(--delay) infinite; }
.aq-tail { transform-origin: 15px 20px; transform-box: view-box; animation: aq-swish 0.7s ease-in-out infinite; }
.aq-fin { transform-origin: 33px 28px; transform-box: view-box; animation: aq-swish 1.1s ease-in-out infinite; }
.aq-hungry .aq-tail { animation-duration: 1.6s; }
.aq-col { position: absolute; top: 0; bottom: 0; width: 12px; animation: aq-rise var(--d) linear var(--delay) infinite; }
.aq-bubble { position: absolute; bottom: 0; border-radius: 50%; border: 1.5px solid rgb(255 255 255 / 0.75); background: rgb(255 255 255 / 0.15); animation: aq-wobble 1.4s ease-in-out infinite; }
.aq-feed { position: absolute; inset: 0; pointer-events: none; }
.aq-away { opacity: 0; }
.aq-fl { position: absolute; left: 0; top: 0; width: clamp(4px, 1.8cqmin, 7px); height: clamp(3px, 1.4cqmin, 6px); margin: -2px 0 0 -2px; border-radius: 1.5px; opacity: 0; box-shadow: 0 0 2px rgb(0 0 0 / 0.25); }
.aq-ripple { position: absolute; top: 2cqh; width: 18cqmin; height: 4cqmin; border-radius: 50%; border: 1.5px solid rgb(255 255 255 / 0.75); opacity: 0; }
.aq-bub { position: absolute; left: 0; top: 0; width: 6px; height: 6px; margin: -3px 0 0 -3px; border-radius: 50%; border: 1.2px solid rgb(255 255 255 / 0.85); background: rgb(255 255 255 / 0.2); opacity: 0; }
.aq-feeder { position: absolute; left: 0; top: 0; width: calc(clamp(44px, 25cqmin, 96px) * var(--k, 1)); }
.aq-pose { width: 100%; aspect-ratio: 8 / 5; }
.aq-weed { position: absolute; bottom: 6cqh; transform-origin: 50% 100%; animation: aq-sway var(--d) ease-in-out infinite; }
.aq-ring { position: absolute; left: 50%; top: 2px; width: 30cqmin; height: 6cqmin; margin-left: -15cqmin; border-radius: 50%; border: 2px solid rgb(255 255 255 / 0.7); opacity: 0; pointer-events: none; }
.aq-chip { flex: none; font-size: clamp(11px, 3.4cqi, 13px); font-weight: 700; padding: 2px 9px; border-radius: 999px; background: rgb(0 0 0 / 0.25); color: #cffafe; white-space: nowrap; }
.aq-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; min-height: 40px; }
.aq-say { flex: 1; min-width: 0; font-size: clamp(11px, 3.5cqi, 14px); line-height: 1.25; color: #ecfeff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.aq-btns { display: flex; gap: 6px; flex: none; }
.aq .s-button--primary { background: #fcd34d; color: #164e63; font-weight: 800; }
.aq-whose { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
@media (prefers-reduced-motion: reduce) { .aq-lane, .aq-face, .aq-bob, .aq-col, .aq-bubble, .aq-weed, .aq-tail, .aq-fin, .aq-rays { animation: none; } .aq-depth { transition: none; } }
`;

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
  const now = useNow(1000);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const nameOf = (id) => members?.find((m) => m.userId === id)?.displayName ?? id.replace(/^@/, "").split(":")[0];
  const by = isObject(state.by) ? state.by : {};
  // Every fish counts; only fourteen are DRAWN, the viewer's among them. The
  // cut came before the count: the fifteenth owner's fish was nowhere, and
  // they were offered «add a fish» for ever (§ 5.80).
  const owned = Object.entries(by)
    .filter(([, own]) => isObject(own) && isObject(own.fish))
    .map(([id, own]) => ({ id, owner: id, kind: kindOf(own.fish.kind), at: Number(own.fish.at) || 0 }))
    .sort((a, b) => a.at - b.at);
  const myFish = owned.find((f) => f.owner === me);
  const drawn = [...owned.slice(0, 14).filter((f) => f !== myFish), ...(myFish ? [myFish] : [])].slice(-14);
  // Two house fish until someone brings their own, so the tank is never empty.
  const fish = drawn.length ? drawn : [{ id: "house-a", kind: 0, at: 0 }, { id: "house-b", kind: 0, at: 1 }];
  // A tank nobody has fed counts from its first fish: a new tank was hungry
  // the moment the first fish went in.
  const fedAt = Number(state.fedAt) || owned[0]?.at || 0;
  const hungry = now !== undefined && owned.length > 0 && now - fedAt > HUNGRY_MS;
  // Food falls for everyone watching when someone feeds — once, keyed to
  // that feed, and not on opening a tank fed a minute ago.
  const lastFeed = useRef(-Infinity);
  // A real feed, not the first fish: `fedAt` falls back to it, and adding a
  // fish rained food and then refused the next feed.
  useChanged(Number(state.fedAt) || 0, () => { lastFeed.current = performance.now(); });

  // The host's clock, not this phone's: a feed is «3 h ago» on every phone.
  // One tap, one action: the clock is asked first, and a second tap while
  // it answers wrote the fish twice.
  const busy = useRef(false);
  const once = (act) => async () => {
    if (busy.current) return;
    busy.current = true;
    // A refused write is said by the status line; nothing else to do.
    try { await act(); } catch { /* said */ } finally { busy.current = false; }
  };
  const add = once(async () => {
    sound("pop");
    haptic("medium");
    const at = await Spiral.time.now();
    await apply({ set: { path: Spiral.mine("fish"), value: { kind: 0, at } } }, summary({ line: every((w) => w.adds) }));
  });
  const change = () => {
    if (!myFish) return;
    apply({ set: { path: Spiral.mine("fish", "kind"), value: (myFish.kind + 1) % SPECIES } });
    sound("tap");
    haptic("light");
  };
  // Food already falling needs no more: every tap was an action that woke
  // every phone in the room.
  const feed = once(async () => {
    if (performance.now() - lastFeed.current < FEED_REST_MS) return;
    lastFeed.current = performance.now();
    sound("pick");
    haptic("light");
    const at = await Spiral.time.now();
    await apply({ set: { path: "fedAt", value: at } }, summary({ line: every((w) => w.feeds) }));
  });

  const minutes = now !== undefined && Number(state.fedAt) > 0 ? Math.max(0, Math.floor((now - fedAt) / 60000)) : null;
  const status = `${owned.length ? w.fish(owned.length) : w.empty}${owned.length ? ` · ${minutes === null ? w.never : w.fed(w.ago(minutes))}` : ""}`;

  // ---- the school -------------------------------------------------------------
  // Everything about a fish comes from its owner's id and the room's clock, so
  // every phone draws the same fish in the same place at the same moment:
  // its look, its lane (the water shared out by how many there are), its
  // speed and where along its lap it is.
  const school = [...fish].sort((a, b) => (a.at ?? 0) - (b.at ?? 0) || (a.id < b.id ? -1 : 1));
  const look = looks(school);
  const order = [...school].sort((a, b) => hash(`${a.id}#lane`) - hash(`${b.id}#lane`));
  const n = order.length;
  const laneOf = (id) => {
    const i = order.findIndex((f) => f.id === id);
    // The water from just under the surface (room for a name tag above the
    // top fish) to just over the sand, shared out evenly: up to three fish a
    // lane is a fish and its tag tall, so a tag never lies over a neighbour.
    // More fish get smaller and a little jitter instead.
    const lo = 9, hi = 62;
    const even = n === 1 ? 30 : lo + (i / (n - 1)) * (hi - lo);
    const jitter = n <= 4 ? 0 : (hash(`${id}#j`) - 0.5) * Math.min(6, 30 / n);
    const top = Math.min(hi + 2, even + jitter + (hungry ? 6 : 0));
    return { i, top, feed: 10 + (i / Math.max(1, n)) * 34 };
  };
  const lapOf = (id) => 16000 + Math.round(hash(`${id}#lap`) * 14000);
  // The room's clock, read where a lap starts: `now` is the host's time when
  // it ticks, and the page's own clock carries it between ticks.
  const sync = useRef(null);
  if (now !== undefined && sync.current?.at !== now) sync.current = { at: now, perf: performance.now() };
  const started = useRef({});
  const delayOf = (id) => {
    const lap = lapOf(id);
    const key = `${id}|${lap}`;
    if (started.current[key] === undefined && sync.current) {
      const host = sync.current.at + (performance.now() - sync.current.perf);
      started.current[key] = -(((host + hash(`${id}#phase`) * lap) % lap) / 1000);
    }
    return started.current[key];
  };
  const scale = n > 6 ? 0.66 : n > 4 ? 0.78 : n > 3 ? 0.88 : 1;

  // Whose fish is whose: yours wears your name; any fish shows its owner's
  // name for a moment when tapped.
  const [peek, setPeek] = useState(null);
  const peekTimer = useRef(undefined);
  const show = (id) => {
    if (!owned.some((f) => f.id === id)) return;
    setPeek(id);
    haptic("light");
    clearTimeout(peekTimer.current);
    peekTimer.current = setTimeout(() => setPeek(null), 2200);
  };

  // A new fish drops in from the surface into its own lane, with a splash
  // ring where it breaks the water.
  const tankRef = useRef(null);
  useChanged(owned.length, (count, before) => {
    if (count <= before || !tankRef.current) return;
    const newest = owned[owned.length - 1];
    const drop = tankRef.current.querySelector(`[data-fish="${newest?.id}"] .aq-drop`);
    const ring = tankRef.current.querySelector(".aq-ring");
    if (drop && ring) {
      const a = drop.getBoundingClientRect(), b = tankRef.current.getBoundingClientRect();
      ring.style.left = `${a.left + a.width / 2 - b.left}px`;
    }
    move(drop, [{ transform: "translateY(-70cqh) rotate(30deg)", opacity: 0.4 }, { transform: "none", opacity: 1 }], { easing: { stiffness: 150, damping: 12 } });
    move(ring, [{ transform: "scale(0.2)", opacity: 1 }, { transform: "scale(1.4)", opacity: 0 }], { duration: 800, easing: EASE.out, fill: "none" });
  });

  // Feeding time, the same on every phone: planned from the feed's own time,
  // played on the room's clock. A phone that opens the post during it joins in
  // where the others are; a person who asked for less motion sees the fish
  // stay on their lanes.
  const realFeed = Number(state.fedAt) || 0;
  const [meal, setMeal] = useState(null);
  const feedRef = useRef(null);
  const hostNow = () => (sync.current ? sync.current.at + (performance.now() - sync.current.perf) : undefined);
  useEffect(() => {
    const t0 = hostNow();
    if (!realFeed || t0 === undefined || !tankRef.current) return undefined;
    let still = false;
    try { still = matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { still = false; }
    const elapsed = (t0 - realFeed) / 1000;
    if (still || elapsed >= FEED_SPAN || elapsed < -2) { setMeal(null); return undefined; }
    const tank = tankRef.current.getBoundingClientRect();
    const floor = tankRef.current.querySelector(".aq-floor")?.getBoundingClientRect();
    const drop = tankRef.current.querySelector(".aq-drop")?.getBoundingClientRect();
    const fishW = drop ? (drop.width / tank.width) * 100 : 16;
    const fishH = drop ? ((drop.width * 5) / 8 / tank.height) * 100 : 14;
    const sandY = floor ? ((floor.top + floor.height * 0.5 - tank.top) / tank.height) * 100 - 1 : 84;
    const plan = makeFeed({
      seed: hash(`feed#${realFeed}`),
      fish: school.map((f) => ({ id: f.id, owner: f.owner, lap: lapOf(f.id), phase: hash(`${f.id}#phase`), top: laneOf(f.id).top })),
      sandY, fishW, fishH, at0: realFeed,
    });
    setMeal({ key: realFeed, plan, fish: elapsed < plan.back });
    const home = setTimeout(() => setMeal((f) => (f?.key === realFeed ? { ...f, fish: false } : f)), Math.max(0, (plan.back - elapsed) * 1000));
    const gone = setTimeout(() => setMeal((f) => (f?.key === realFeed ? null : f)), Math.max(0, (FEED_SPAN - elapsed) * 1000));
    return () => { clearTimeout(home); clearTimeout(gone); };
  }, [realFeed, now !== undefined, school.length]);
  useLayoutEffect(() => {
    if (!meal) return undefined;
    const t0 = hostNow();
    return playFeed(feedRef.current, meal.plan, t0 === undefined ? 0 : (t0 - meal.key) / 1000);
  }, [meal?.key]);

  // A tapped button keeps no ring: focus shows for the keyboard only.
  const letGo = (e) => { if (e.pointerType) e.target.closest?.("button")?.blur(); };

  // Water to the edge (§ 5.76): a teal that deepens toward the floor.
  const water = "radial-gradient(90% 50% at 50% -10%, rgb(165 243 252 / 0.45), transparent 70%), linear-gradient(180deg, #0e7490, #155e75 55%, #164e63)";
  return (
    <Scene theme="night" bg={water}>
      <style>{CSS}</style>
      <div className={`aq${hungry ? " aq-hungry" : ""}`}>
        <div className="aq-head">
          <Text variant="title" truncate>{hungry ? w.hungry : w.title}</Text>
          {owned.length > 0 && <span className="aq-chip">{w.fish(owned.length)}</span>}
        </div>
        <div className="aq-tank" ref={tankRef}>
          <div className="aq-rays" aria-hidden="true" />
          {[{ x: 6, h: 54, d: 5.5, c: "#15803d" }, { x: 13, h: 34, d: 4.2, c: "#22c55e" }, { x: 60, h: 40, d: 6.1, c: "#166534" }, { x: 66, h: 26, d: 4.8, c: "#4ade80" }].map((wd, i) => (
            <svg key={i} className="aq-weed" aria-hidden="true" viewBox="0 0 20 100" preserveAspectRatio="none" style={{ left: `${wd.x}%`, height: `${wd.h}%`, width: "clamp(14px, 6cqmin, 28px)", "--d": `${wd.d}s` }}>
              <path d="M10 100 C2 80 18 62 9 44 C2 30 16 16 10 0 C20 18 8 30 15 46 C22 64 6 80 14 100 Z" fill={wd.c} />
            </svg>
          ))}
          <Floor />
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="aq-col" aria-hidden="true" style={{ left: `${88 + (i % 2) * 3}%`, "--d": `${3.4 + i * 0.5}s`, "--delay": `${-i * 0.9}s` }}>
              <div className="aq-bubble" style={{ width: 6 + (i % 3) * 3, height: 6 + (i % 3) * 3 }} />
            </div>
          ))}
          <div className="aq-ring" aria-hidden="true" />
          {sync.current && school.map((f) => {
            const lane = laneOf(f.id);
            const mine = f.owner === me;
            const named = mine || peek === f.id;
            const name = f.owner ? nameOf(f.owner).split(" ")[0] : "";
            return (
              <div key={f.id} data-fish={f.id} className={`aq-lane${meal?.fish ? " aq-away" : ""}`} style={{ "--d": `${lapOf(f.id) / 1000}s`, "--delay": `${delayOf(f.id)}s`, zIndex: mine ? 3 : 2 }}>
                <div className="aq-depth" style={{ transform: `translateY(${lane.top}cqh)`, transitionDelay: `${hash(`${f.id}#d`) * 0.4}s` }}>
                  <div className={`aq-drop${mine ? " aq-mine" : ""}`} style={{ "--k": scale }} onClick={() => show(f.id)} role={f.owner ? "img" : undefined} aria-label={f.owner ? nameOf(f.owner) : undefined}>
                    {named && name && <span className="aq-tag">{name}</span>}
                    <div className="aq-face">
                      <div className="aq-bob"><Fish look={look[f.id]} /></div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
          {meal && (
            <div className="aq-feed" ref={feedRef} aria-hidden="true">
              {[0, 1, 2].map((i) => <i key={i} className="aq-ripple" style={{ left: `${meal.plan.x0}%` }} />)}
              {meal.plan.flakes.map((fl) => <i key={`${meal.key}-${fl.j}`} data-flake={fl.j} className="aq-fl" style={{ background: fl.color }} />)}
              {meal.plan.bites.map((b, i) => <i key={`${meal.key}-b${i}`} data-bite={i} className="aq-bub" />)}
              {meal.fish && meal.plan.runs.map((u) => (
                <div key={`${meal.key}-${u.f.id}`} data-feeder={u.f.id} className={`aq-feeder${u.f.owner === me ? " aq-mine" : ""}`} style={{ "--k": scale }}>
                  {u.f.owner === me && <span className="aq-tag">{nameOf(me).split(" ")[0]}</span>}
                  <div className="aq-pose"><Fish look={look[u.f.id]} /></div>
                </div>
              ))}
            </div>
          )}
        </div>
        <Only in="expanded">
          <div className="aq-whose">
            <div className="aq-say">{w.whose}: {owned.length ? owned.map((f) => nameOf(f.owner).split(" ")[0]).join(" · ") : "—"}</div>
            {myFish && <div onPointerUp={letGo}><Button variant="secondary" onPress={change}>{w.change}</Button></div>}
          </div>
        </Only>
        {/* Anyone feeds (the catalogue says so); someone without a fish may
            add one too. */}
        <div className="aq-foot">
          <div className="aq-say">{failed ? w.failed : status}</div>
          <div className="aq-btns" onPointerUp={letGo}>
            {!myFish && <Button variant={owned.length ? "secondary" : "primary"} onPress={add}>{w.add}</Button>}
            {owned.length > 0 && <Button onPress={feed}>{w.feed}</Button>}
          </div>
        </div>
      </div>
    </Scene>
  );
}
