/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

The pack's ruler for chosen templates, before packing: every language the app
ships, at the default and the largest text size, from the empty start and
from the template's showcase state (`catalog/showcase/<id>.json`), exactly as
`catalog-pack` measures them, and its «Change» seed against Rust's budget
(`catalog-seed.mjs`). A template the pack would refuse fails here first.

  node --experimental-strip-types scripts/ruler-check.mjs <id> [<id>…]
  node --experimental-strip-types scripts/ruler-check.mjs --rebuild <id>   # after a change under src/

Uses its own bundle in `.ruler/`, not `dist/`, so it is safe while studios run.
Build that bundle once (`--rebuild`) rather than from several agents at once.
Prints the problems grouped by rule and exits 1 if there are any.
*/
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { checkSeedBudget } from "./catalog-seed.mjs";
import { checkSource } from "./check-source.mjs";
import { openRuler } from "./ruler.mjs";
import { showcaseFor } from "./showcase.mjs";

const root = resolve(fileURLToPath(import.meta.url), "../..");
const LANGUAGES = ["uk", "ru", "en"];
const LARGEST_TEXT = 3; // the pack's
const args = process.argv.slice(2);
const rebuild = args.includes("--rebuild");
const ids = args.filter((a) => !a.startsWith("--"));
if (ids.length === 0) {
  console.error("usage: ruler-check.mjs [--rebuild] <id> [<id>…]");
  process.exit(2);
}
const index = JSON.parse(readFileSync(join(root, "catalog/index.json"), "utf8"));
const ruler = await openRuler({ rebuild });
let failed = 0;
for (const id of ids) {
  const item = index.items.find((i) => i.id === id);
  if (!item) {
    console.log(`${id}: not in catalog/index.json`);
    failed += 1;
    continue;
  }
  const source = readFileSync(join(root, "catalog", item.source), "utf8");
  const refused = checkSource(source);
  // The pack's seed budget: «Change» sends this source in one encrypted event.
  const seed = checkSeedBudget({ items: [item] }, () => source);
  for (const warning of seed.warnings) console.log(`${id}: warning: ${warning}`);
  const found = [];
  if (refused.length === 0) {
    for (const language of LANGUAGES) {
      for (const p of await ruler.measure(source, item.aspect, language)) found.push({ where: language, ...p });
      await ruler.textScale(LARGEST_TEXT);
      for (const p of await ruler.measure(source, item.aspect, language)) found.push({ where: `${language}, largest`, ...p });
      await ruler.textScale(1);
      // The showcase state its still is drawn from, as the pack measures it.
      const shown = showcaseFor(id, language, Date.now());
      if (shown) {
        for (const p of await ruler.measure(source, item.aspect, language, shown)) found.push({ where: `${language}, showcase`, ...p });
        await ruler.textScale(LARGEST_TEXT);
        for (const p of await ruler.measure(source, item.aspect, language, shown)) found.push({ where: `${language}, showcase, largest`, ...p });
        await ruler.textScale(1);
      }
    }
  }
  refused.push(...seed.problems);
  if (refused.length === 0 && found.length === 0) {
    console.log(`${id}: clean`);
    continue;
  }
  failed += 1;
  console.log(`${id}:`);
  for (const r of refused) console.log(`  source  ${r}`);
  // One line per distinct problem, with every place it shows up.
  const grouped = new Map();
  for (const p of found) {
    const key = `${p.code}  ${p.message}`;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(p.where);
  }
  for (const [key, where] of grouped) console.log(`  ${key}   [${where.join(" · ")}]`);
}
await ruler.close();
process.exit(failed ? 1 : 0);
