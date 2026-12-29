/**
 * One capability, five lists, no thread between them.
 *
 * A capability has to be written down in five places before an app can use
 * it: the backend's manifest array (every generated post asks for exactly
 * that), this repo's artifact list, this repo's protocol list, the set both
 * apps are willing to grant, and the methods Android's posts process lets
 * through. The apps' set is one list in Rust (`spiral-app-artifact`) since
 * 2026-12-07 on Android and 2026-12-19 on iOS; each had its own before. They
 * grant precisely what a manifest asks for, so a capability missing from the
 * BACKEND list is not a mismatch that shows up as an error — it is a feature
 * that silently does nothing.
 *
 * That is what happened to `ui.haptic` and `ui.expand`: shipped in the shell
 * and on iOS on 2026-09-19, absent from the backend array, and therefore
 * dead in every agent-made post until 2026-09-20 — including the drawing
 * posts the prompt tells to call `useExpand()`, because a timeline row eats
 * the swipe. It was found by decrypting a published artifact and reading its
 * manifest, which is not a thing anyone should have to do twice.
 *
 * So: read all five, compare, fail loudly. A sibling repo that is not on
 * this machine is skipped with a word, never assumed to agree. One that is
 * here without the file fails: the list has moved, and a check that skips it
 * then compares nothing (Android's did, from 2026-12-07).
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "..");
const siblings = resolve(repo, "..");

/** Where `name` is declared: the first place it stands outside a comment. */
const declared = (text, name) => {
  for (let at = text.indexOf(name); at !== -1; at = text.indexOf(name, at + 1)) {
    const line = text.slice(text.lastIndexOf("\n", at) + 1, at);
    if (!/^\s*\*|\/\/|\/\*/.test(line)) return at;
  }
  return -1;
};

/**
 * The quoted strings from `open`, a list's bracket, to its `close`. What a
 * comment in the list names is not in it: a capability commented out is one
 * nobody grants, and a bracket or a quote in a sentence means nothing.
 */
const quoted = (text, open, close) => {
  const token = /"((?:\\.|[^"\\])*)"|\/\/.*|\/\*[\s\S]*?\*\/|[\])]/g;
  token.lastIndex = open + 1;
  const found = [];
  for (let m = token.exec(text); m; m = token.exec(text)) {
    if (m[0] === close) return found;
    if (m[1] !== undefined) found.push(m[1]);
  }
  return undefined;
};

/**
 * The strings in the array ASSIGNED at `name`.
 *
 * Anchored on `= [` rather than the first bracket, because both the Rust and
 * the TypeScript declarations carry a bracket in their TYPE first —
 * `[&str; 7]`, `readonly SpiralMethod[]` — and reading that one finds an
 * empty list and calls it a disagreement.
 */
const assignedNames = (text, name) => {
  const start = declared(text, name);
  if (start === -1) return undefined;
  const assign = /=\s*&?\[/g;
  assign.lastIndex = start;
  const found = assign.exec(text);
  return found ? quoted(text, found.index + found[0].length - 1, "]") : undefined;
};

/** The same, of capabilities: dotted names. */
const assignedList = (text, name) => assignedNames(text, name)?.filter((value) => /^[a-z]+(?:\.[a-z]+)+$/.test(value));

const sources = [
  {
    name: "shell protocol",
    path: resolve(repo, "src/shell/protocol.ts"),
    read: (text) => assignedList(text, "export const V1_CAPABILITIES"),
  },
  {
    name: "shell artifact",
    path: resolve(repo, "src/artifact/container.ts"),
    read: (text) => assignedList(text, "export const V1_CAPABILITIES"),
  },
  {
    name: "backend manifest",
    path: resolve(siblings, "matrix-agent-platform/src/domain/spiral_app/container.rs"),
    read: (text) => assignedList(text, "pub const V1_CAPABILITIES"),
  },
  {
    name: "apps grant (Rust)",
    path: resolve(siblings, "matrix-rust-sdk/crates/spiral-app-artifact/src/capability.rs"),
    read: (text) => assignedList(text, "pub const CAPABILITY_NAMES"),
  },
  {
    name: "Android process",
    path: resolve(
      siblings,
      "agent-x-android/features/spiralpost/host/src/main/kotlin/io/element/android/features/spiralpost/host/ipc/SpiralPostWire.kt",
    ),
    // `:posts` loads no SDK, so it holds its own copy, `val methods = setOf(…)`,
    // and refuses a mount or a call that names anything else.
    read: (text) => {
      const list = "val methods = setOf(";
      const start = declared(text, list);
      return start === -1 ? undefined : quoted(text, start + list.length - 1, ")");
    },
  },
];

/** Whether the repository a sibling's file belongs to is on this machine. */
const isHere = (path) => existsSync(resolve(siblings, relative(siblings, path).split(sep)[0]));

let reference;
let failed = false;

for (const source of sources) {
  if (!existsSync(source.path)) {
    if (isHere(source.path)) {
      console.error(`FAIL  ${source.name.padEnd(17)} is not at ${relative(siblings, source.path)} — has the list moved?`);
      failed = true;
      continue;
    }
    console.log(`skip  ${source.name.padEnd(17)} not on this machine`);
    continue;
  }
  const found = source.read(readFileSync(source.path, "utf8"));
  if (!found || found.length === 0) {
    console.error(`FAIL  ${source.name.padEnd(17)} could not be read — has the list moved?`);
    failed = true;
    continue;
  }
  const sorted = [...found].sort();
  if (!reference) {
    reference = { name: source.name, list: sorted };
    console.log(`ok    ${source.name.padEnd(17)} ${found.length}: ${found.join(", ")}`);
    continue;
  }
  const same =
    sorted.length === reference.list.length && sorted.every((value, i) => value === reference.list[i]);
  if (same) {
    console.log(`ok    ${source.name.padEnd(17)} ${found.length}`);
  } else {
    const missing = reference.list.filter((value) => !sorted.includes(value));
    const extra = sorted.filter((value) => !reference.list.includes(value));
    console.error(
      `FAIL  ${source.name.padEnd(17)} disagrees with ${reference.name}` +
        (missing.length ? `\n        missing: ${missing.join(", ")}` : "") +
        (extra.length ? `\n        extra:   ${extra.join(", ")}` : ""),
    );
    failed = true;
  }
}

// The same for what `@spiral/ui` and `@spiral/sdk` export: the orchestrator
// refuses a module that imports a name not in ITS list, and the packer's
// mirror (check-source.mjs) must refuse the same — the mirror lagged the
// orchestrator by `Swatch` and `accent`, and refused a template the
// orchestrator would have passed (2026-09-25).
const exportLists = [
  ["@spiral/ui", "const UI = ", "const UI_EXPORTS"],
  ["@spiral/sdk", "const SDK = ", "const SDK_EXPORTS"],
  ["@spiral/play", "const PLAY = ", "const PLAY_EXPORTS"],
];
const mirror = resolve(repo, "scripts/check-source.mjs");
const generator = resolve(siblings, "matrix-agent-platform/src/domain/spiral_app/generator.rs");
if (existsSync(generator)) {
  const mirrorText = readFileSync(mirror, "utf8");
  const generatorText = readFileSync(generator, "utf8");
  for (const [name, mirrorList, generatorList] of exportLists) {
    const a = assignedNames(mirrorText, mirrorList)?.sort();
    const b = assignedNames(generatorText, generatorList)?.sort();
    if (!a || !b) {
      console.error(`FAIL  ${name.padEnd(17)} could not read the export lists`);
      failed = true;
      continue;
    }
    const same = a.length === b.length && a.every((v, i) => v === b[i]);
    if (same) {
      console.log(`ok    ${name.padEnd(17)} ${a.length} exports, mirror and orchestrator agree`);
    } else {
      console.error(`FAIL  ${name.padEnd(17)} check-source.mjs and generator.rs disagree: mirror ${a.join(", ")} · orchestrator ${b.join(", ")}`);
      failed = true;
    }
  }
  // The runtime levels (§ 5.75): which imports need which build. The
  // orchestrator names a generated post's runtime from them and the
  // catalogue a template's; two tables that differ would publish the same
  // source under two runtimes.
  const levels = (text) =>
    [...text.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, "").matchAll(/\(\s*"?(1\.\d+)"?,\s*&?\[([^\]]*)\],?\s*\)|\["(1\.\d+)",\s*\[([^\]]*)\]\]/g)]
      .map((m) => `${m[1] ?? m[3]}:${[...(m[2] ?? m[4]).matchAll(/"([^"]+)"/g)].map((n) => n[1]).sort().join(",")}`)
      .sort()
      .join(" ");
  const pack = readFileSync(resolve(repo, "scripts/catalog-pack.mjs"), "utf8");
  const ours = levels(pack.slice(declared(pack, "const RUNTIME_LEVELS")));
  const theirs = levels(generatorText.slice(declared(generatorText, "const RUNTIME_LEVELS")));
  if (ours.length > 0 && ours === theirs) {
    console.log(`ok    runtime levels    ${ours}`);
  } else {
    console.error(`FAIL  runtime levels    catalog-pack.mjs ${ours || "(none)"} · generator.rs ${theirs || "(none)"}`);
    failed = true;
  }
} else if (isHere(generator)) {
  console.error(`FAIL  export lists     are not at ${relative(siblings, generator)} — have they moved?`);
  failed = true;
} else {
  console.log("skip  export lists     the orchestrator is not on this machine");
}

if (failed) {
  console.error(
    "\nA capability must be in all five lists. The backend one is the one that\n" +
      "fails quietly: the apps grant exactly what a manifest asks for, so anything\n" +
      "missing there is simply dead in every generated post.",
  );
  process.exit(1);
}
