/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

Question 412 — THE CATALOGUE'S MOTION, as three small helpers on the browser's
own Web Animations (no library: see the note at the top of `index.ts`).

  animate(el, keyframes, { duration, easing, delay })  → a promise, settled
                                   at the end (or at once for reduced motion)
  spring({ stiffness, damping, mass })  → { easing: "linear(…)", duration }
  burst(host, { from, colors, count })   → confetti from a point, cleaned up

Rules the pilot (2026-11-13, operator-approved direction) settled on, and the
reason these exist instead of each template's own `setTimeout` ladder:

  · only `transform` and `opacity` move — the compositor runs them, so a
    spin stays smooth while React re-renders around it;
  · discrete events ease OUT (`EASE.out`), exits ease IN, a result POPS with a
    spring, a wheel or a bottle decelerates on `EASE.spin`;
  · `linear()` carries a real spring into CSS easing (WebKit 17.2+, iOS 18
    is the floor), so a spring is still one compositor animation;
  · a person who asked for less motion gets the end state at once — the
    promise still settles, so game logic waiting on it keeps working.
*/

/** The curves, by what the motion means. */
export const EASE = {
  /** Something arrives or settles: fast start, long soft landing. */
  out: "cubic-bezier(0.16, 1, 0.3, 1)",
  /** Something leaves: it gathers speed. */
  in: "cubic-bezier(0.7, 0, 0.84, 0)",
  /** Something moves and stays on screen. */
  inOut: "cubic-bezier(0.65, 0, 0.35, 1)",
  /** A result: a little past the mark and back. */
  pop: "cubic-bezier(0.34, 1.56, 0.64, 1)",
  /** A wheel, a bottle, a spinner: thrown hard, long deceleration. */
  spin: "cubic-bezier(0.12, 0.6, 0.1, 1)",
} as const;

export interface SpringOptions {
  readonly stiffness?: number;
  readonly damping?: number;
  readonly mass?: number;
}

const springCache = new Map<string, { easing: string; duration: number }>();

/**
 * A damped spring as a CSS `linear()` easing and the time it takes to settle.
 *
 * Simulated once per configuration (cached), sampled every ~16 ms until it
 * stays within 0.1 % of rest. Defaults are a lively pop: 420 / 22 / 1.
 */
export const spring = (options: SpringOptions = {}): { easing: string; duration: number } => {
  // Clamped to what the integrator below stays stable for (explicit Euler at
  // 1/240 s): a wild or NaN config gets a sane spring, never NaN keyframes.
  const finite = (v: number | undefined, d: number, lo: number, hi: number): number =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
  const stiffness = finite(options.stiffness, 420, 1, 5000);
  const damping = finite(options.damping, 22, 0, 400);
  const mass = finite(options.mass, 1, 0.1, 50);
  const key = `${stiffness}/${damping}/${mass}`;
  const cached = springCache.get(key);
  if (cached) return cached;
  const step = 1 / 240;
  let x = 0;
  let v = 0;
  const points: number[] = [0];
  let t = 0;
  let still = 0;
  // 4 s is far past any spring a post should use; it bounds a bad config.
  while (t < 4) {
    for (let i = 0; i < 4; i += 1) {
      const a = (-stiffness * (x - 1) - damping * v) / mass;
      v += a * step;
      x += v * step;
      t += step;
    }
    points.push(x);
    still = Math.abs(x - 1) < 0.001 && Math.abs(v) < 0.01 ? still + 1 : 0;
    if (still >= 3) break;
  }
  points[points.length - 1] = 1;
  const result = { easing: `linear(${points.map((p) => Math.round(p * 10000) / 10000).join(", ")})`, duration: Math.round(t * 1000) };
  if (springCache.size >= 64) springCache.clear(); // a post varying it per frame must not grow it forever
  springCache.set(key, result);
  return result;
};

export interface AnimateOptions {
  /** Milliseconds. Ignored when `easing` is a spring, which brings its own. */
  readonly duration?: number;
  readonly delay?: number;
  /** A CSS easing (`EASE.*`, `linear`, `steps()`…), a spring's options, or what `spring()` returned. */
  readonly easing?: string | SpringOptions | { readonly easing: string; readonly duration: number };
  /** Keep the end state (default) — the element stays where the motion left it. */
  readonly fill?: FillMode;
  readonly iterations?: number;
  readonly direction?: PlaybackDirection;
}

const reduced = (): boolean => {
  try {
    return matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
};

/**
 * Run one Web Animation and wait for it.
 *
 * With `fill: "forwards"` (the default) the last keyframe is then written to the
 * element's inline style and the animation cancelled, so a finished motion
 * holds no compositor layer and a later style change is not hidden under it.
 */
export const animate = (
  el: Element | null | undefined,
  keyframes: Keyframe[] | PropertyIndexedKeyframes,
  options: AnimateOptions = {},
): Promise<void> => {
  if (!el || typeof (el as HTMLElement).animate !== "function") return Promise.resolve();
  const { delay = 0, fill = "forwards", iterations = 1, direction = "normal" } = options;
  // Keyframes that carry their own easing are a choreographed sequence: an
  // overall ease-out on top squeezes them into a twitch (the backgammon dice
  // "did not spin", 2026-11-13). Such a sequence runs on linear time unless
  // the caller asks otherwise.
  const ownEasing = Array.isArray(keyframes) && keyframes.some((k) => typeof k.easing === "string");
  let easing = typeof options.easing === "string" ? options.easing : ownEasing ? "linear" : EASE.out;
  let duration = options.duration ?? 400;
  const given = options.easing;
  if (given && typeof given === "object") {
    // `spring()`'s own result passes through as it is; options make a spring.
    if ("easing" in given && typeof given.easing === "string") ({ easing, duration } = { easing: given.easing, duration: Number(given.duration) || duration });
    else ({ easing, duration } = spring(given as SpringOptions));
  }
  const quick = reduced() && iterations !== Infinity;
  let animation: Animation;
  try {
    animation = (el as HTMLElement).animate(keyframes, {
      duration: quick ? 1 : duration,
      delay: quick ? 0 : delay,
      easing,
      fill: fill === "none" ? "none" : "both",
      iterations: quick ? 1 : iterations,
      direction,
    });
  } catch {
    // A bad easing or keyframe: the promise still settles, so game logic waiting on it goes on.
    return Promise.resolve();
  }
  return animation.finished.then(
    () => {
      if (fill === "forwards" || fill === "both") {
        // Write the LAST keyframe ourselves rather than `commitStyles()`:
        // WebKit committed the FIRST keyframe after a delayed or `linear()`
        // spring animation, so a result card stayed at opacity 0 and a box
        // stayed hidden (dino, dots — 2026-11-13).
        const style = (el as HTMLElement).style;
        for (const [property, value] of Object.entries(lastFrame(keyframes))) {
          if (property === "offset" || property === "easing" || property === "composite" || value == null) continue;
          if (property === "translate" || property === "rotate" || property === "scale") style.setProperty(property, String(value));
          else (style as unknown as Record<string, string>)[property] = String(value);
        }
        animation.cancel();
      }
    },
    () => undefined,
  );
};

/** The values an animation ends on, from either keyframe form. */
const lastFrame = (keyframes: Keyframe[] | PropertyIndexedKeyframes): Record<string, unknown> => {
  if (Array.isArray(keyframes)) return { ...(keyframes[keyframes.length - 1] ?? {}) };
  const out: Record<string, unknown> = {};
  for (const [property, values] of Object.entries(keyframes)) out[property] = Array.isArray(values) ? values[values.length - 1] : values;
  return out;
};

export interface BurstOptions {
  /** Where it starts, as fractions of the host's box. Centre by default. */
  readonly from?: readonly [number, number];
  readonly colors?: readonly string[];
  readonly count?: number;
  /** How far the pieces fly, as a fraction of the host's shorter side. */
  readonly spread?: number;
  /** Upward only (a fountain from a point) or all around. */
  readonly up?: boolean;
}

const CONFETTI = ["#F8C23A", "#16B37E", "#F2405C", "#3A86FF", "#FFFFFF", "#F15BB5"];

/**
 * Confetti from a point in `host`, then gone. `host` should be positioned
 * (relative/absolute) and clip its overflow — every kit Scene does.
 */
export const burst = (host: HTMLElement | null | undefined, options: BurstOptions = {}): Promise<void> => {
  if (!host || reduced()) return Promise.resolve();
  const { from = [0.5, 0.5], colors = CONFETTI, spread = 0.42, up = false } = options;
  const count = Math.max(0, Math.min(80, Math.floor(Number(options.count ?? 26)) || 0));
  const palette = colors.length > 0 ? colors : CONFETTI;
  const box = host.getBoundingClientRect();
  const reach = Math.min(box.width, box.height) * spread;
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:50";
  host.appendChild(layer);
  const flights: Promise<void>[] = [];
  for (let i = 0; i < count; i += 1) {
    const piece = document.createElement("i");
    const w = 5 + Math.random() * 4;
    piece.style.cssText = `position:absolute;left:${from[0] * 100}%;top:${from[1] * 100}%;width:${w}px;height:${w * 1.4}px;border-radius:2px`;
    // Set as a property, never into cssText: a colour from shared state can't add declarations.
    piece.style.background = String(palette[i % palette.length]);
    layer.appendChild(piece);
    const angle = up ? -Math.PI * (0.08 + Math.random() * 0.84) : Math.random() * Math.PI * 2;
    const r = reach * (0.45 + Math.random() * 0.55);
    const dx = Math.cos(angle) * r;
    const dy = Math.sin(angle) * r;
    const fall = reach * (0.25 + Math.random() * 0.35);
    const spin = (Math.random() - 0.5) * 900;
    flights.push(
      animate(
        piece,
        [
          { transform: "translate(-50%, -50%) rotate(0deg)", opacity: 1 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${spin / 2}deg)`, opacity: 1, offset: 0.45 },
          { transform: `translate(calc(-50% + ${dx * 1.2}px), calc(-50% + ${dy + fall}px)) rotate(${spin}deg)`, opacity: 0 },
        ],
        { duration: 1100 + Math.random() * 400, delay: Math.random() * 90, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)", fill: "none" },
      ),
    );
  }
  return Promise.all(flights).then(() => layer.remove());
};

/**
 * When an eased turn crosses each step — the moments a wheel's pointer
 * should tick. `total` and `step` in degrees (or any unit), `duration` in
 * ms, `bezier` the four numbers of the cubic-bezier the turn uses.
 */
export const crossings = (total: number, step: number, duration: number, bezier: readonly [number, number, number, number], offset = step): number[] => {
  const [x1, y1, x2, y2] = bezier;
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const out: number[] = [];
  const span = Math.abs(total);
  // A step of 0, a negative one or a vanishing one would never advance: no ticks then, and never more than 720.
  if (!(step > 0) || !Number.isFinite(step) || !Number.isFinite(span) || !(duration > 0)) return out;
  let next = offset > 0 ? offset : step;
  for (let i = 1; i <= 900 && next < span; i += 1) {
    const t = i / 900;
    const progress = ((ay * t + by) * t + cy) * t * span;
    while (progress >= next && next < span) {
      out.push(((ax * t + bx) * t + cx) * t * duration);
      next += step;
      if (out.length >= 720) return out;
    }
  }
  return out;
};
