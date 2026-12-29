/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

The ruler as a function: `measure(source, aspect) -> problems`.

WebKit, because the kit is written for the engine the post will run in —
`cqmin`, `:has()`, `justify-content: safe center` — and a pass in Chromium
is a pass in an engine no reader has (§ 5.45).

One browser, one page, reused across calls: launching WebKit per post
would cost more than the model. The page loads the SAME harness the gate
loads, so a number an agent optimises against is the number the gate
reports. A catalogue still is the exception: a picture, not a verdict, drawn
in Chromium because WebKit headless does not paint `preserve-3d` (`still`).

  import { openRuler } from "./ruler.mjs";
  const ruler = await openRuler();
  await ruler.measure(source, "4:3");   // [{code, message}, ...] both boxes
  await ruler.measure(source, "4:3", "en");   // as an English reader sees it
  await ruler.close();
*/

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium, webkit } from "playwright";

import { launchSilent } from "./silent-browser.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const outDir = resolve(root, ".ruler");

/** Build the page bundle unless it is already there and `rebuild` is false. */
const buildBundle = (rebuild) => {
  if (!rebuild && existsSync(resolve(outDir, "ruler.js"))) return;
  execFileSync("npx", ["vite", "build", "--config", "vite.ruler.config.ts"], {
    cwd: root,
    stdio: "inherit",
  });
};

const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="./spiral-app-shell.css">
</head><body><script type="module" src="./ruler.js"></script></body></html>`;

/** Where a still holds an endless animation (a fish, a flame): ms into its timeline. */
const LOOP_AT = 1800;

/**
 * Run in a still's page before anything else (`addInitScript`): the clock
 * stands at `now` (`Date`, `Date.now`, `performance.now`) and `Math.random`
 * is a seeded generator, so the same post in the same state paints the same
 * picture. The real `performance.now` stays reachable for the wait itself.
 */
const standStill = ({ now, seed }) => {
  const realNow = performance.now.bind(performance);
  Object.defineProperty(window, "__stillRealNow", { value: realNow });
  const RealDate = Date;
  class StillDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(now);
      else super(...args);
    }
    static now() {
      return now;
    }
  }
  window.Date = StillDate;
  // A fixed reading, not 0: code that subtracts two readings gets 0, code
  // that compares one with a start it took on this page agrees with it.
  const perfAt = 1000;
  performance.now = () => perfAt;
  // mulberry32, seeded with the seed's FNV-1a hash.
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  let a = h >>> 0;
  Math.random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const openRuler = async ({ rebuild = false } = {}) => {
  buildBundle(rebuild);
  writeFileSync(resolve(outDir, "ruler.html"), PAGE);

  // Served over HTTP, not `file://`: WebKit refuses a module script from a
  // null origin ("Origin null is not allowed by Access-Control-Allow-Origin"),
  // so the page would load and the ruler would never appear.
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm" };
  const server = createServer((req, res) => {
    const name = (req.url ?? "/").split("?")[0];
    const file = resolve(outDir, name === "/" ? "ruler.html" : name.slice(1));
    if (!existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    const ext = file.slice(file.lastIndexOf("."));
    res.writeHead(200, { "content-type": types[ext] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const browser = await launchSilent(webkit);
  /**
   * Stills are drawn in Chromium (question 412): headless WebKit does not
   * paint CSS `preserve-3d`, and the dice post's still was an empty felt.
   * The verdicts stay WebKit's; only the picture changes engine.
   */
  let stillBrowser;
  const errors = [];
  const openPage = async (options = {}, engine = browser) => {
    const opened = await engine.newPage(options);
    opened.on("pageerror", (e) => errors.push(String(e)));
    await opened.goto(`${origin}/ruler.html`);
    await opened.waitForFunction(() => Boolean(window.__spiralRuler));
    await opened.evaluate(() => window.__spiralRuler.ready);
    return opened;
  };
  const page = await openPage();

  /** One drawing of a still, on a page of its own (see `still`): its JPEG bytes. */
  async function drawStill(source, { side, scale, language, state, clock, seed }) {
    const context = await stillBrowser.newContext({ deviceScaleFactor: scale, colorScheme: "light", viewport: { width: side, height: side } });
    try {
      await context.addInitScript(standStill, { now: clock, seed });
      const stillPage = await openPage(undefined, context);
      await stillPage.evaluate((l) => window.__spiralRuler.stillNames(l), language);
      await stillPage.evaluate(([src, l, st]) => window.__spiralRuler.show(src, "1:1", "row", l, st ?? undefined), [source, language, state ?? null]);
      await stillPage.evaluate(async (loopAt) => {
        // The page's own clock stands still; the wait needs the real one.
        const realNow = window.__stillRealNow;
        await document.fonts.ready;
        const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const endless = (a) => a.effect?.getComputedTiming().iterations === Infinity;
        // Let what the post starts on arrival play out, as a reader sees it
        // land: a staggered list, a timer that throws confetti.
        const deadline = realNow() + 4000;
        while (realNow() < deadline) {
          const running = document.getAnimations().filter((a) => a.playState === "running" && !endless(a));
          if (running.length === 0) break;
          await Promise.race([Promise.allSettled(running.map((a) => a.finished)), new Promise((r) => setTimeout(r, 250))]);
        }
        // Then paint it afresh and give it the same end every time.
        // Afresh: a layer that moved keeps the raster scale it was drawn at
        // mid-motion, so the same resting frame came out a few pixels
        // different now and then (the snowman, 2 in 8). Taking the page off
        // screen and back drops every layer; it also restarts every CSS
        // animation, so the end comes after it, in the same task, before a
        // frame is drawn: whatever moves is run to its end or, if it never
        // ends, held at the same moment of its loop. A finished one may
        // start the next (a chain), so round again.
        document.documentElement.style.display = "none";
        void document.documentElement.offsetHeight;
        document.documentElement.style.display = "";
        void document.documentElement.offsetHeight;
        for (let round = 0; round < 5; round += 1) {
          const moving = document.getAnimations().filter((a) => a.playState !== "finished" && !(endless(a) && a.playState === "paused" && a.currentTime === loopAt));
          if (moving.length === 0) break;
          for (const a of moving) {
            try {
              if (endless(a)) {
                a.pause();
                a.currentTime = loopAt;
              } else {
                a.finish();
              }
            } catch {
              a.cancel();
            }
          }
          // A chain starts its next step from a promise: let it, unpainted.
          await Promise.resolve();
          await new Promise((r) => setTimeout(r, 0));
        }
        await frames();
      }, LOOP_AT);
      return await stillPage.screenshot({ clip: { x: 0, y: 0, width: side, height: side }, type: "jpeg", quality: 80 });
    } finally {
      await context.close();
    }
  }

  return {
    /**
     * Both boxes, as the gate measures them: a post is wrong if it is wrong
     * in either. Returns `[{ mode, code, message }]`.
     */
    measure: async (source, aspect = "4:3", language = "uk", state = undefined) => {
      const out = [];
      for (const mode of ["row", "expanded"]) {
        // The page IS the box: the ruler asks the document how far its
        // content scrolls, so the viewport has to be the box (§ 5.45).
        const [w, h] = await page.evaluate(
          ([a, m]) => {
            const ROW = { "4:3": [322, 242], "1:1": [322, 322], "3:2": [322, 215], "16:9": [322, 181], "3:4": [225, 300] };
            return m === "row" ? (ROW[a] ?? ROW["4:3"]) : [402, 724];
          },
          [aspect, mode],
        );
        await page.setViewportSize({ width: w, height: h });
        const problems = await page.evaluate(
          ([src, a, m, l, st]) => window.__spiralRuler.measure(src, a, m, l, st ?? undefined),
          [source, aspect, mode, language, state ?? null],
        );
        for (const p of problems) out.push({ mode, ...p });
      }
      return out;
    },
    /**
     * The phone's text size from here on, as `followTextSize` would write it
     * — a factor, 1 by default. For measuring what a large setting does.
     */
    textScale: (scale) => page.evaluate((s) => document.documentElement.style.setProperty("--s-dt", String(s)), scale),
    /**
     * A PNG of the post as the ruler mounted it, for an eye: the row by
     * default. The ruler reads rects; a screenshot is how a blind spot in
     * it gets found (§ 5.54, a name pushing «+1» out of a card it clipped).
     */
    shot: async (source, aspect = "4:3", path, mode = "row", language = "uk", state = undefined) => {
      const [w, h] = await page.evaluate(
        ([a, m]) => {
          const ROW = { "4:3": [322, 242], "1:1": [322, 322], "3:2": [322, 215], "16:9": [322, 181], "3:4": [225, 300] };
          return m === "row" ? (ROW[a] ?? ROW["4:3"]) : [402, 724];
        },
        [aspect, mode],
      );
      await page.setViewportSize({ width: w, height: h });
      await page.evaluate(([src, a, m, l, st]) => window.__spiralRuler.show(src, a, m, l, st ?? undefined), [source, aspect, mode, language, state ?? null]);
      await page.screenshot({ path, clip: { x: 0, y: 0, width: w, height: h } });
      await page.evaluate(() => window.__spiralRuler.unmount());
      return path;
    },
    /**
     * A catalogue card's still (question 376): the post as a card shows it
     * at rest, in the card's square box whatever the post's aspect, light,
     * with the ruler's sample room. JPEG: a post fills its box (every
     * template's still was opaque as PNG, at four times the bytes), and a
     * phone downloads the catalogue's worth. `side` is the box in points;
     * `scale` gives the pixels.
     *
     * Drawn in Chromium, in the reader's language, from the template's
     * showcase `state` (question 412), with that language's short, made-up
     * names (Оля, Андрій, Марко; Olivia, Andrew, Mark), not the gate's long
     * ones: the post at its most telling moment, not its empty start. Not
     * reduced motion: the aquarium's fish then stop in a pile at the tank's
     * edge.
     *
     * The same bytes every time (Phase 2b, 2026-11-14): a repack with one
     * template changed redrew 36 stills of 12 others, and every repack churned
     * the backend's catalogue. So a still is drawn
     * - on a page of its own, so nothing one template leaves behind (a timer,
     *   a confetti piece, a cache) reaches the next one's picture;
     * - at `clock`, the instant the showcase state was read at: the page's
     *   `Date` and `performance.now` stand still there, so a countdown, a
     *   «5 min ago» and a fish's phase read the same in every pack;
     * - with `Math.random` seeded by `seed`, so confetti and a scattered
     *   layout fall the same way;
     * - with every finite animation run to its end and every endless one
     *   (a fish, a flame) stopped at the same moment of its loop, `LOOP_AT`,
     *   instead of wherever it was when the shutter fell, after the page
     *   is painted afresh;
     * - until two drawings agree.
     */
    still: async (source, path, { side = 322, scale = 1.5, language = "en", state = undefined, clock = 0, seed = "" } = {}) => {
      stillBrowser ??= await launchSilent(chromium);
      // Drawn until two drawings agree, byte for byte: now and then (1 in
      // 13 for the shared list's ru still) Chromium set a line of
      // handwriting a pixel wider, a font's fallback not yet in place.
      const seen = new Map();
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const bytes = await drawStill(source, { side, scale, language, state, clock, seed });
        const key = createHash("sha256").update(bytes).digest("hex");
        if (seen.has(key) || attempt === 4) {
          writeFileSync(path, bytes);
          if (!seen.has(key)) console.warn(`still: ${path} never drew the same twice in 5 tries`);
          return path;
        }
        seen.set(key, bytes);
      }
      return path;
    },
    /**
     * What the post's canvases hold before anyone touches it: for each
     * visible canvas, its size and the share of sampled pixels with any ink.
     * The ruler reads the DOM and cannot see a canvas's pixels (§ 7 #28); a
     * canvas drawn only in a loop that waits for a touch was blank in every
     * chat and clean in every measurement (§ 5.58).
     */
    ink: async (source, aspect = "4:3", mode = "row", waitMs = 400) => {
      const [w, h] = await page.evaluate(
        ([a, m]) => {
          const ROW = { "4:3": [322, 242], "1:1": [322, 322], "3:2": [322, 215], "16:9": [322, 181], "3:4": [225, 300] };
          return m === "row" ? (ROW[a] ?? ROW["4:3"]) : [402, 724];
        },
        [aspect, mode],
      );
      await page.setViewportSize({ width: w, height: h });
      await page.evaluate(([src, a, m]) => window.__spiralRuler.show(src, a, m), [source, aspect, mode]);
      await page.waitForTimeout(waitMs);
      const found = await page.evaluate(() =>
        [...document.querySelectorAll("canvas")]
          .filter((c) => {
            const r = c.getBoundingClientRect();
            return r.width >= 40 && r.height >= 40;
          })
          .map((c) => {
            const r = c.getBoundingClientRect();
            const probe = document.createElement("canvas");
            probe.width = 24;
            probe.height = 24;
            const x = probe.getContext("2d");
            let inked = 0;
            try {
              x.drawImage(c, 0, 0, 24, 24);
              const px = x.getImageData(0, 0, 24, 24).data;
              for (let i = 3; i < px.length; i += 4) if (px[i] > 0) inked += 1;
            } catch {
              inked = -1;
            }
            return { w: Math.round(r.width), h: Math.round(r.height), ink: inked < 0 ? null : inked / 576 };
          }),
      );
      await page.evaluate(() => window.__spiralRuler.unmount());
      return found;
    },
    errors,
    close: async () => {
      await browser.close();
      await stillBrowser?.close();
      await new Promise((r) => server.close(r));
    },
  };
};

/** `node scripts/ruler.mjs <file.jsx> [aspect]` — one post, for a human. */
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const [, , file, aspect = "4:3"] = process.argv;
  if (!file) {
    console.error("usage: node scripts/ruler.mjs <file.jsx> [aspect]");
    process.exit(2);
  }
  const ruler = await openRuler();
  const problems = await ruler.measure(readFileSync(file, "utf8"), aspect);
  await ruler.close();
  if (problems.length === 0) console.log("clean");
  for (const p of problems) console.log(`[${p.mode}] [${p.code}] ${p.message}`);
}
