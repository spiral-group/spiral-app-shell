/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

A template's showcase state (question 412): where its catalogue still
starts, `catalog/showcase/<id>.json`. The pack draws its stills from it and
measures it as strictly as the empty start; `ruler-check.mjs` measures it
too, so a lane sees what the pack will say. The file is a state, or
`{uk, ru, en}` states when the state holds words; `{}` is the empty start.
*/
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LANGUAGES = ["uk", "ru", "en"];

/**
 * The pack's clock for its stills: one fixed instant, not the moment it runs
 * (Phase 2b, 2026-11-14). A still's showcase state is read at it, and the
 * still's page stands still at it (`ruler.mjs`), so «5 min ago», a countdown
 * and a day's word read the same in every pack, and a repack redraws only
 * the stills of templates that changed. Relative times stay right because the
 * state and the page share it; a date a still shows is this day's. Moving it
 * redraws every still that shows a time, on purpose, in one pack.
 */
export const STILL_CLOCK = Date.parse("2026-11-20T12:00:00+02:00");

/**
 * Where a template's still starts (question 412), in `language`: the
 * showcase file's state, or that language's when the file is `{uk, ru, en}`,
 * with the clock read in (`clocked`). `undefined` for the empty start, which
 * is also what a template without a file gets.
 */
export const showcaseFor = (id, language, now) => {
  const file = join(root, "catalog/showcase", `${id}.json`);
  if (!existsSync(file)) return undefined;
  const raw = JSON.parse(readFileSync(file, "utf8"));
  const keys = Object.keys(raw);
  const byLanguage = keys.length > 0 && keys.every((k) => LANGUAGES.includes(k));
  // A per-language file names every language: a missing one would draw that
  // language's still from the empty start without a word (review, L6).
  if (byLanguage && !LANGUAGES.every((l) => l in raw)) {
    throw new Error(`catalog/showcase/${id}.json is per-language but lacks ${LANGUAGES.filter((l) => !(l in raw)).join(", ")}`);
  }
  const state = clocked(byLanguage ? raw[language] : raw, now);
  return state && Object.keys(state).length > 0 ? state : undefined;
};

/**
 * A showcase's times, relative to the pack's clock, so a still never shows a
 * stale moment: the whole string `"@now-<ms>"` is that instant in ms, `"@day"`
 * / `"@day-<n>"` the day number (`floor(ms / 86400000)`), and `@date+<n>`
 * inside a string the local `YYYY-MM-DD` that many days on.
 */
export const clocked = (v, now) => {
  if (typeof v === "string") {
    const ms = /^@now([+-]\d+)?$/.exec(v);
    if (ms) return now + Number(ms[1] ?? 0);
    const day = /^@day([+-]\d+)?$/.exec(v);
    if (day) return Math.floor(now / 86400000) + Number(day[1] ?? 0);
    return v.replace(/@date([+-]\d+)?/g, (_m, n) => {
      const d = new Date(now);
      d.setDate(d.getDate() + Number(n ?? 0));
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    });
  }
  if (Array.isArray(v)) return v.map((x) => clocked(x, now));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [clocked(k, now), clocked(x, now)]));
  return v;
};
