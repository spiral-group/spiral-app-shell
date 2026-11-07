/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

Question 368. The states the ruler cannot see: it measures a post at rest, so
a pressed button that turned the app's blue under a scene's dark label, a
focused field with no sign of focus and a vivid card's dead buttons all got
through it. What is read here is `kit.css` itself — which rule outranks which,
and what a pressed colour does to its label on all eight scenes.
*/

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./kit.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The declarations of the rule whose selector list holds exactly `selector`. */
const rule = (selector: string): string | undefined => {
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = m[1]!.split(",").map((s) => s.trim());
    if (selectors.includes(selector)) return m[2];
  }
  return undefined;
};

const SCENES = ["arcade", "board", "paper", "party", "poster", "sky", "field", "night"];

type Rgb = readonly [number, number, number];
const hex = (value: string): Rgb => [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)) as unknown as Rgb;
const luminance = (rgb: Rgb): number => {
  const [r, g, b] = rgb.map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as unknown as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe("a pressed primary button in a scene", () => {
  const pressed = rule(".s-scene .s-button--primary:active:not(:disabled)");

  it("states its own background, or the app's blue outranks the scene's", () => {
    expect(pressed).toMatch(/background:[^;]*var\(--s-accent\)/);
  });

  const share = Number(/var\(--s-accent\) (\d+)%, var\(--s-on-accent\)/.exec(pressed ?? "")?.[1] ?? 100) / 100;

  it.each(SCENES)("shows on %s and keeps its label readable", (theme) => {
    const block = new RegExp(`\\.s-scene--${theme} \\{([^}]*--s-accent:[^}]*)\\}`).exec(css)?.[1] ?? "";
    const rest = hex(/--s-accent: (#[0-9a-f]{6})/.exec(block)?.[1] ?? "");
    const label = hex(/--s-on-accent: (#[0-9a-f]{6})/.exec(block)?.[1] ?? "");
    const down = rest.map((c, i) => c * share + label[i]! * (1 - share)) as unknown as Rgb;
    // A press that shows: a near-black or a white that moved by a shade of
    // brightness did not.
    expect(contrast(rest, down), "the press shows").toBeGreaterThan(1.08);
    expect(contrast(down, label), "the label stays readable").toBeGreaterThanOrEqual(4.5);
  });
});

describe("the same class of state", () => {
  it("shows a field's focus in a scene, where the scene's own rule comes later", () => {
    const focus = rule(".s-root .s-input__field:focus");
    expect(focus).toMatch(/border-color:[^;]*--s-focus/);
    expect(rule(".s-scene")).toMatch(/--s-focus: var\(--s-accent\)/);
  });

  it("rings every control in the scene's colour", () => {
    for (const control of [".s-button", ".s-choice", ".s-check", ".s-counter button", ".s-swatch"]) {
      expect(rule(`${control}:focus-visible`), control).toMatch(/outline:[^;]*--s-focus/);
    }
  });

  it("presses a Choice, a Check and a Counter, in and out of a scene", () => {
    for (const selector of [
      ".s-choice:active:not(:disabled)",
      ".s-scene .s-choice:active:not(:disabled)",
      ".s-check:active:not(:disabled) .s-check__box",
      ".s-scene .s-check:active:not(:disabled) .s-check__box",
      ".s-counter button:active:not(:disabled)",
      ".s-scene .s-counter button:active:not(:disabled)",
    ]) {
      expect(rule(selector), selector).toMatch(/background:/);
    }
  });

  it("dims a Choice and a Check that are off", () => {
    expect(rule(".s-choice:disabled")).toMatch(/opacity:/);
    expect(rule(".s-check:disabled")).toMatch(/opacity:/);
  });

  it("presses a vivid card's buttons, and names the Choice's real bar", () => {
    for (const selector of [
      ".s-card[data-tone-vivid] .s-button--primary:active:not(:disabled)",
      ".s-card[data-tone-vivid] .s-button--secondary:active:not(:disabled)",
      ".s-card[data-tone-vivid] .s-choice:active:not(:disabled)",
    ]) {
      expect(rule(selector), selector).toMatch(/background:/);
    }
    expect(css).not.toContain("s-choice__bar");
    expect(rule(".s-card[data-tone-vivid] .s-choice__fill")).toMatch(/background:/);
  });
});
