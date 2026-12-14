/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

THE SEED BUDGET (1.0.4, 2026-12-10). «Change» on a catalogue template opens a
thread with the assistant and sends it a seed: one `m.room.message` carrying
the template's whole source, JSON-escaped, beside its title, aspect and
`asks`. The apps ask Rust first (`spiral_post_seed_check`), and Rust refuses a
seed past `MAX_POST_CONTENT_BYTES`, the most that still fits Synapse's event
once Megolm-encrypted. A template over it can't be changed at all: the
person is told it's too large. So every catalogue item's seed must fit, and
the pack refuses one that doesn't, before a file is written.

The numbers are Rust's, not ours. They come from the SDK's post vectors
(`W9-post-artifact-vectors.json`, `limits`), copied here as the backend and
the apps copy them and pinned by SHA-256, so a new budget arrives with a new
copy of the file:
- `max_post_content_bytes`: the budget;
- `seed_check_overhead_bytes`: the seed with every field empty, measured as
  `seed_check` measures it (on the longest event ID, 255 bytes, for the
  thread's root and the event it replies to).

The seed `seed_check` measures is that overhead plus the escaped UTF-8 bytes
of `body`, `title`, `aspect` and `source`, and, when the item `asks`, 10 bytes
(`"asks":"",`) plus its escaped bytes. Escaped as Rust's JSON writes a string:
`"`, `\` and `/` take two bytes, a control character its short escape or six
(`\u00XX`), and everything else is as is (Cyrillic is two bytes, not six).
The vectors' own `seed_check` and `seed_content` cases hold this file to that
(`eval/catalog-seed.test.ts`).

What the app sends, per its language (the SDK's catalogue, `localized`):
- `title`: the item's title in the app's language, else en, else uk;
- `asks`: the item's ask the same way, or none;
- `body`: the app's line «Starting from «<title>»» in its own language; the
  words around the title are counted as SEED_LINE_BYTES.

To take a new version of the vectors, copy the SDK's
`crates/spiral-app-artifact/tests/data/W9-post-artifact-vectors.json` over
`scripts/data/W9-post-artifact-vectors.json` and put its SHA-256 in
VECTORS_SHA256.
*/
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** The copy of the SDK's post vectors, and the SHA-256 it is pinned to (SDK `c5a8bf86b`). */
export const VECTORS_PATH = fileURLToPath(new URL("./data/W9-post-artifact-vectors.json", import.meta.url));
export const VECTORS_SHA256 = "d081818e0de9e12f7a7ca90e6f887e9dfcb7e62c71b813a9dfdf2676ecca9618";

/**
 * The most bytes the app's seed line adds around a template's title, in any
 * language it ships (`screen_room_interactive_post_seed`; Rust's «📦 » is in
 * the overhead): the vectors' `limits.max_change_wording_bytes`, defined in
 * `format.seed_check` as the wording with its placeholder removed, in the
 * bytes a JSON string encoding writes (`eval/catalog-seed.test.ts` holds it
 * to them). The longest today is 33, Bulgarian «На основата на „…“», in both
 * apps (iOS `Untranslated.strings`, Android `spiral.xml`, 2026-12-10).
 */
export const SEED_LINE_BYTES = 64;

/** Closer than this to the budget, the pack warns: the next fix may cross it. */
export const WARN_BYTES = 1024;

/** The catalogue's base language and the fallback, as the SDK's catalogue reads them. */
const BASE_LANGUAGE = "uk";
const FALLBACK_LANGUAGE = "en";

/**
 * The vectors, checked against their pin.
 * @param {string} [path]
 */
export function readVectors(path = VECTORS_PATH) {
  const bytes = readFileSync(path);
  const sha = createHash("sha256").update(bytes).digest("hex");
  if (sha !== VECTORS_SHA256) {
    throw new Error(`${path} is not the pinned copy of the SDK's W9 vectors (its SHA-256 is ${sha}): copy the SDK's file and pin its SHA-256 in catalog-seed.mjs`);
  }
  return JSON.parse(bytes.toString("utf8"));
}

/**
 * Rust's numbers for a seed, from the vectors' `limits`.
 * @returns {{ budget: number, overhead: number }}
 */
export function seedLimits(vectors = readVectors()) {
  const { max_post_content_bytes: budget, seed_check_overhead_bytes: overhead } = vectors.limits ?? {};
  if (!Number.isInteger(budget) || !Number.isInteger(overhead)) throw new Error("the W9 vectors carry no seed limits");
  return { budget, overhead };
}

/**
 * The bytes `text` takes inside a JSON string as Rust writes it
 * (`spiral_json::write_string`), without its quotes.
 * @param {string} text
 */
export function escapedBytes(text) {
  let bytes = 0;
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    if (code === 0x22 || code === 0x5c || code === 0x2f) bytes += 2;
    else if (code === 0x08 || code === 0x09 || code === 0x0a || code === 0x0c || code === 0x0d) bytes += 2;
    else if (code < 0x20) bytes += 6;
    else if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code < 0x10000) bytes += 3;
    else bytes += 4;
  }
  return bytes;
}

/**
 * The size of the seed `spiral_post_seed_check` measures.
 * @param {{ body: string, title: string, aspect: string, source: string, asks?: string | null }} seed
 * @param {{ overhead: number }} limits
 */
export function seedBytes({ body, title, aspect, source, asks }, { overhead }) {
  const asked = asks === undefined || asks === null ? 0 : 10 + escapedBytes(asks);
  return overhead + escapedBytes(body) + escapedBytes(title) + escapedBytes(aspect) + escapedBytes(source) + asked;
}

/**
 * The white space Rust trims (`thread::trimmed`): Unicode White_Space and
 * U+200B; U+FEFF and U+001F are kept.
 */
const BLANK = /^[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200b\u2028\u2029\u202f\u205f\u3000]*$/u;

/**
 * `spiral_post_seed_check`'s verdict: `ok`, `no_code` for a blank source
 * (said first), or `too_large`.
 * @param {{ body: string, title: string, aspect: string, source: string, asks?: string | null }} seed
 * @param {{ budget: number, overhead: number }} limits
 */
export function seedCheck(seed, limits) {
  if (BLANK.test(seed.source)) return "no_code";
  return seedBytes(seed, limits) <= limits.budget ? "ok" : "too_large";
}

/** The SDK catalogue's `pick` for one language: it, else en, else uk, else the first. */
const pick = (language, texts) =>
  texts[language] ?? texts[FALLBACK_LANGUAGE] ?? texts[BASE_LANGUAGE] ?? texts[Object.keys(texts).sort()[0]];

/**
 * An item's seed for every title and ask the app can send together, with the
 * seed line's words at their most. The app picks the title and the ask apart,
 * each down the phone's whole language list (the SDK's `pick`), so a title in
 * one language can travel with an ask in another when their language sets
 * differ: every pair is measured, labelled by its language when both agree.
 * @param {{ title: string, titles?: Record<string, string>, aspect: string, asks?: Record<string, string> }} item
 * @param {string} source
 * @param {{ overhead: number }} limits
 * @returns {{ language: string, bytes: number }[]}
 */
export function itemSeeds(item, source, limits) {
  const titles = { [BASE_LANGUAGE]: item.title, ...(item.titles ?? {}) };
  const asks = item.asks ?? null;
  const languages = [...new Set([...Object.keys(titles), ...Object.keys(asks ?? {})])].sort();
  const seeds = [];
  for (const titleLanguage of languages) {
    for (const askLanguage of asks ? languages : [titleLanguage]) {
      const title = pick(titleLanguage, titles);
      const seed = { body: title, title, aspect: item.aspect, source, asks: asks && pick(askLanguage, asks) };
      const language = titleLanguage === askLanguage ? titleLanguage : `title ${titleLanguage}, ask ${askLanguage}`;
      seeds.push({ language, bytes: seedBytes(seed, limits) + SEED_LINE_BYTES });
    }
  }
  return seeds;
}

/**
 * The budget's verdict on a catalogue: a problem for an item whose seed is
 * past the budget in any language, a warning for one within WARN_BYTES of it.
 * @param {{ items: { id: string, source: string, title: string, titles?: Record<string, string>, aspect: string, asks?: Record<string, string> }[] }} index
 * @param {(item: { source: string }) => string} sourceOf
 * @param {{ budget: number, overhead: number }} [limits]
 */
export function checkSeedBudget(index, sourceOf, limits = seedLimits()) {
  const problems = [];
  const warnings = [];
  const largest = [];
  for (const item of index.items) {
    const seeds = itemSeeds(item, sourceOf(item), limits);
    const worst = seeds.reduce((a, b) => (b.bytes > a.bytes ? b : a));
    largest.push({ id: item.id, ...worst });
    const over = worst.bytes - limits.budget;
    if (over > 0) {
      problems.push(`${item.id}: its «Change» seed is ${worst.bytes} bytes in ${worst.language}, ${over} over the ${limits.budget} an encrypted event takes (the SDK's MAX_POST_CONTENT_BYTES); the app can't send it, so trim the template`);
    } else if (-over <= WARN_BYTES) {
      warnings.push(`${item.id}: its «Change» seed is ${worst.bytes} bytes in ${worst.language}, ${-over} under the ${limits.budget}-byte budget`);
    }
  }
  return { problems, warnings, largest };
}
