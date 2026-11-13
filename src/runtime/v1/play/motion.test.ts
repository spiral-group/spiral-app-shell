/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.
*/
import { describe, expect, it } from "vitest";

import { animate, burst, crossings, spring } from "./motion";

describe("spring", () => {
  it("starts at rest, overshoots for a lively config and ends exactly on the mark", () => {
    const { easing, duration } = spring();
    const points = easing.slice("linear(".length, -1).split(",").map(Number);
    expect(points[0]).toBe(0);
    expect(points.at(-1)).toBe(1);
    expect(Math.max(...points)).toBeGreaterThan(1);
    expect(duration).toBeGreaterThan(200);
    expect(duration).toBeLessThan(1500);
  });

  it("a heavily damped spring never overshoots", () => {
    const points = spring({ stiffness: 200, damping: 40 }).easing.slice(7, -1).split(",").map(Number);
    expect(Math.max(...points)).toBeLessThanOrEqual(1);
  });

  it("is computed once per configuration", () => {
    expect(spring({ stiffness: 300, damping: 24 })).toBe(spring({ stiffness: 300, damping: 24 }));
  });
});

describe("crossings", () => {
  it("ticks once per step, in order, inside the duration", () => {
    const times = crossings(720, 60, 3000, [0.12, 0.6, 0.1, 1]);
    expect(times).toHaveLength(11); // 60…660: the turn stops on 720, it does not cross it
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(times.at(-1)!).toBeLessThanOrEqual(3000);
    // An eased-out turn ticks fast first, slowly last.
    expect(times[1]! - times[0]!).toBeLessThan(times[10]! - times[9]!);
  });
});

describe("bad input never hangs or throws", () => {
  it("crossings with no usable step gives no ticks, and a tiny step at most 720", () => {
    expect(crossings(720, 0, 3000, [0.12, 0.6, 0.1, 1])).toEqual([]);
    expect(crossings(720, -60, 3000, [0.12, 0.6, 0.1, 1])).toEqual([]);
    expect(crossings(720, 1e-9, 3000, [0.12, 0.6, 0.1, 1]).length).toBeLessThanOrEqual(720);
  });

  it("a wild spring is clamped into finite keyframes", () => {
    for (const o of [{ stiffness: 1e9 }, { mass: 0 }, { damping: Number.NaN }]) {
      const points = spring(o).easing.slice(7, -1).split(",").map(Number);
      expect(points.every(Number.isFinite)).toBe(true);
    }
  });

  it("animate accepts spring()'s own result and settles even when the engine refuses", async () => {
    const seen: unknown[] = [];
    const el = { animate: (_k: unknown, o: { easing: string }) => { seen.push(o.easing); throw new TypeError("bad easing"); } } as unknown as Element;
    const s = spring({ stiffness: 300 });
    await expect(animate(el, [{ opacity: 0 }, { opacity: 1 }], { easing: s })).resolves.toBeUndefined();
    expect(seen[0]).toBe(s.easing);
  });

  it("burst with no host does nothing", async () => {
    await expect(burst(null, { count: 1e6 })).resolves.toBeUndefined();
  });
});
