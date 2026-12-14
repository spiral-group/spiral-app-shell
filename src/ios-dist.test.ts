/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

Brief 0083 L1b. What `ios/Sources/dist` carries into the app.

The iOS app copies this directory into its bundle as it is, so every file in
it ships, whether or not anything reads it. This reads the COMMITTED copy
rather than `dist/`: that is the one that ships, and it is there in a fresh
clone.

No source maps. The scheme handler serves exact paths and refuses the rest,
so a `.map` was never reachable from the app, not even by Web Inspector in a
debug build. Each one still put its sources in the bundle, comments and all.

Not Element's name (decision 302). A comment the build keeps ships with the
runtime, so a finding here is fixed by rewriting the source comment, never by
filtering the output. The tokens' `Source:` line names the npm package they
come from, which is an address, not the app.

No test artifacts (App Review 2.5.19, decision 252). The probe, the counter
and the lab pages live in the `SpiralAppTestArtifacts` product, which only
test targets link; a `dist/artifacts` here would put them back in the app.

A light frame (question 374). Every post's frame loads the bootstrap, so it
carries neither the JSX compiler (its own file, loaded only for a post that
arrives as source) nor the layout ruler (a tool for the gates, not for
readers), and the runtime is minified.
*/

import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

import { describe, expect, it } from "vitest";

const DIST = resolve(__dirname, "../ios/Sources/dist");

/** Every file under `dist`, relative to it. */
const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? filesUnder(join(dir, entry.name))
      : [relative(DIST, join(dir, entry.name))],
  );

const read = (file: string): string => readFileSync(join(DIST, file), "utf8");

/** Element's name in the forms this repository's comments have used. */
const BRAND = [/\belement[ -]?call\b/gi, /\belement[ -]?x\b/gi, /element-hq|element\.io|new vector/gi];

/**
 * A capitalised `Element` on its own is the DOM type or the app. Where it is
 * plainly the type (`Element.prototype`, `window.Element`, `instanceof
 * Element`) it is skipped; any other is a finding unless a person has read it
 * and listed it here.
 */
const NOT_THE_APP = [
  "Element initializers", // sucrase's Flow enums, bundled into the bootstrap
];

const isPlainlyTheType = (text: string, index: number): boolean =>
  /^Element[.<]/.test(text.slice(index, index + 8)) ||
  /(\.|\b(instanceof|new|typeof)\s+)$/.test(text.slice(Math.max(0, index - 12), index)) ||
  NOT_THE_APP.some((phrase) => text.startsWith(phrase, index));

/** Every place `text` names Element, with enough around it to read. */
const namesOfElement = (file: string, text: string): string[] => {
  const indices = new Set<number>();
  for (const pattern of BRAND) {
    for (const { index } of text.matchAll(pattern)) indices.add(index);
  }
  for (const { index } of text.matchAll(/(?<![\w$])Element(?![\w$])/g)) {
    if (!isPlainlyTheType(text, index)) indices.add(index);
  }
  return [...indices]
    .sort((a, b) => a - b)
    .map((index) => `${file}: …${text.slice(Math.max(0, index - 30), index + 40).replace(/\s+/g, " ")}…`);
};

describe("ios/Sources/dist", () => {
  const files = filesUnder(DIST);

  it("is there to check", () => {
    // A guard over an empty directory would pass for the wrong reason.
    expect(files).toContain("shell.js");
    expect(files).toContain("runtime-v1-ui.css");
  });

  it("ships no source maps, and no file points at one", () => {
    expect(files.filter((file) => file.endsWith(".map"))).toEqual([]);
    expect(files.filter((file) => /[#@] sourceMappingURL=/.test(read(file)))).toEqual([]);
  });

  it("knows Element's name when it sees it", () => {
    // Without this, a pattern that matched nothing would pass the next test.
    for (const named of [
      "in the Element Call envelope shape",
      "the first time\nElement changes a shade",
      "`agent-x-ios/ElementX/Sources/Services`",
      "Element X and Element's web client",
      "github.com/element-hq/compound",
    ]) {
      expect(namesOfElement("sample", named), named).not.toEqual([]);
    }
    for (const notNamed of [
      "Convert the current JSX element to a createElement call.",
      "if (node instanceof Element) return Element.prototype.matches;",
      "const T = window.Element;",
      "- Element initializers must be either always present or always absent.",
      "class Element$1 extends HTMLElement {}",
    ]) {
      expect(namesOfElement("sample", notNamed), notNamed).toEqual([]);
    }
  });

  it("carries no test artifacts", () => {
    expect(files.filter((file) => file.split(sep)[0] === "artifacts")).toEqual([]);
  });

  it("keeps the compiler and the ruler out of the bootstrap", () => {
    // Option names only sucrase spells; the ruler's own event.
    const bootstrap = read("runtime-v1-bootstrap.js");
    expect(bootstrap).not.toMatch(/disableESTransforms|jsxImportSource/);
    expect(bootstrap).not.toContain("spiral-measure");
    expect(read("runtime-v1-compile.js")).toMatch(/disableESTransforms/);
  });

  it("guards against popups before any post code runs (AD68 (3), 1.0.4 hardening)", () => {
    // The guard's own type list and the picker it closes; a dist built before it has neither.
    const bootstrap = read("runtime-v1-bootstrap.js");
    expect(bootstrap).toContain("datetime-local");
    expect(bootstrap).toContain("showPicker");
  });

  it("is minified", () => {
    for (const file of files.filter((f) => f.endsWith(".js"))) {
      const text = read(file);
      // Unminified, a line averaged under 40 characters; minified, the
      // smallest file is a few hundred on one or two.
      expect(text.length / text.split("\n").length, file).toBeGreaterThan(200);
    }
  });

  it("does not name Element", () => {
    expect(files.flatMap((file) => namesOfElement(file, read(file)))).toEqual([]);
  });
});
