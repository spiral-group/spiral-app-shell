#!/usr/bin/env node
/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

THE WEB PLAYER, BUILT: a static folder that plays any catalogue post in a
browser, with nothing sent (docs/WEB_PLAYER.md).

  pnpm build:web-player [--catalog <packed dir>] [--runtime <dir>] [--out <dir>]

It is assembled from what already ships, not from copies of it:

  --runtime  the shell and runtime the app ships: `ios/Sources/dist`
             (`pnpm build:ios` writes it). Copied byte for byte.
  --catalog  the PACKED catalogue the app downloads: by default
             ../matrix-agent-platform/deploy/config/catalog (`pnpm
             catalog:pack`). Each template's module goes into its document
             exactly as the app's scheme handler embeds it, and is checked
             against the index's sha256 first.
  --out      by default ../spiral-site/public/play: the landing serves the
             player at /play/ and its runtime at /runtime/v1/ (spiral-site's
             nginx.conf). The catalogue pages do not frame it (decision 111).

Only the player's own page (`src/web-player/`) is compiled here.

What it writes:

  index.html            the player: ?post=<id>&lang=en|uk|ru[&spark=1]
  player.js, player.css
  phone.html            the shell document, with `phone.js` (the relay) first
  phone.js, shell.js
  keys.js               Esc from inside a post, up to the player (keys.ts)
  a/<id>.html           each template's document, as SpiralAppSchemeHandler
                        synthesises it (module embedded, never fetched), plus
                        keys.js
  runtime/v1/*          the runtime; served at /runtime/v1/ (the frame asks for
                        `${location.origin}/runtime/v1/…`, as on the phone)
  BUILD.json            what went in: the runtime's and every module's sha256

Served with `connect-src 'none'` (`web-player-policy.mjs`; Caddy sets it in production,
`scripts/serve-web-player.mjs` locally).
*/

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "vite";

import { APP_POLICY, APP_POLICY_HEADER, POLICY_HEADER } from "./web-player-policy.mjs";

const root = resolve(fileURLToPath(import.meta.url), "../..");
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const at = argv.indexOf(name);
  return at >= 0 && argv[at + 1] ? resolve(argv[at + 1]) : fallback;
};
const runtimeDir = arg("--runtime", join(root, "ios/Sources/dist"));
const catalogDir = arg("--catalog", resolve(root, "../matrix-agent-platform/deploy/config/catalog"));
const out = arg("--out", resolve(root, "../spiral-site/public/play"));


const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const fail = (message) => {
  console.error(`build:web-player: ${message}`);
  process.exit(1);
};

// ---------------------------------------------------------------- inputs

const RUNTIME_FILES = ["bootstrap.js", "compile.js", "react.js", "sdk.js", "ui.js", "play.js", "ui.css"];
for (const name of [...RUNTIME_FILES.map((f) => `runtime-v1-${f}`), "shell.html", "shell.js"]) {
  if (!existsSync(join(runtimeDir, name))) fail(`${runtimeDir} has no ${name} — run \`pnpm build:ios\` or pass --runtime`);
}
if (!existsSync(join(catalogDir, "index.json"))) fail(`${catalogDir} has no index.json — run \`pnpm catalog:pack\` or pass --catalog`);

const index = JSON.parse(readFileSync(join(catalogDir, "index.json"), "utf8"));
const items = [];
for (const item of index.items) {
  const manifest = JSON.parse(readFileSync(join(catalogDir, item.id, "manifest.json"), "utf8"));
  const compiled = manifest.entry === "app.js";
  const module = readFileSync(join(catalogDir, item.id, compiled ? "app.js" : "app.jsx"), "utf8");
  if (compiled && item.sha256?.module && sha256(module) !== item.sha256.module) {
    fail(`${item.id}/app.js does not match index.json's sha256 — repack the catalogue`);
  }
  items.push({ item, manifest, compiled, module });
}

// ---------------------------------------------------------------- the page's own code

// A fresh folder per build: two builds at once (a test's and a sync's) never
// empty each other's.
const staging = mkdtempSync(join(tmpdir(), "spiral-web-player-"));
await build({
  configFile: false,
  logLevel: "warn",
  publicDir: false,
  build: {
    outDir: staging,
    emptyOutDir: true,
    target: "es2022",
    minify: true,
    sourcemap: false,
    modulePreload: false,
    rollupOptions: {
      input: { player: join(root, "src/web-player/player.ts"), phone: join(root, "src/web-player/phone.ts"), keys: join(root, "src/web-player/keys.ts") },
      output: { entryFileNames: "[name].js", chunkFileNames: "[name].js", format: "es" },
      preserveEntrySignatures: false,
    },
  },
});

// ---------------------------------------------------------------- the folder

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "a"), { recursive: true });
mkdirSync(join(out, "runtime/v1"), { recursive: true });

for (const name of readdirSync(staging)) writeFileSync(join(out, name), readFileSync(join(staging, name)));
rmSync(staging, { recursive: true, force: true });
writeFileSync(join(out, "player.css"), readFileSync(join(root, "src/web-player/player.css")));

const runtimeSums = {};
for (const name of RUNTIME_FILES) {
  const bytes = readFileSync(join(runtimeDir, `runtime-v1-${name}`));
  writeFileSync(join(out, "runtime/v1", name), bytes);
  runtimeSums[name] = sha256(bytes);
}
const shellJs = readFileSync(join(runtimeDir, "shell.js"));
writeFileSync(join(out, "shell.js"), shellJs);
runtimeSums["shell.js"] = sha256(shellJs);

// The shell document, as the app ships it, with the relay loaded first:
// module scripts run in document order, so the relay listens before the
// shell's first host call.
const shellHtml = readFileSync(join(runtimeDir, "shell.html"), "utf8");
const shellTag = /<script type="module" crossorigin src="\.\/shell\.js"><\/script>/;
if (!shellTag.test(shellHtml)) fail("shell.html no longer loads ./shell.js the way this build expects");
writeFileSync(
  join(out, "phone.html"),
  shellHtml.replace(shellTag, (tag) => `<script type="module" crossorigin src="./phone.js"></script>\n    ${tag}`),
);

/**
 * A template's document: `SpiralAppSchemeHandler.synthesisedDocument`, line
 * for line, plus its policy as a meta tag, so the document carries its own
 * `connect-src 'none'` wherever it is served. The module is embedded as JSON with `<` escaped, so nothing in it
 * can close the script element; the frame never fetches its own code. One
 * line more than the app's: `keys.js`, so Esc inside a post reaches the page
 * around the player (there is no such page on the phone).
 */
const appDocument = ({ compiled, module }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${APP_POLICY}">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>Spiral app</title>
<link rel="modulepreload" href="/runtime/v1/bootstrap.js">
<link rel="modulepreload" href="/runtime/v1/react.js">
<link rel="modulepreload" href="/runtime/v1/sdk.js">
<link rel="modulepreload" href="/runtime/v1/ui.js">
<link rel="stylesheet" href="/runtime/v1/ui.css">
<style>
  html,body{margin:0;padding:0;height:100%;background:transparent;overflow:hidden;
    font:14px/1.4 -apple-system,system-ui,sans-serif;-webkit-text-size-adjust:100%}
  #root{position:absolute;inset:0;overflow:hidden}
  html[data-spiral-viewport=expanded] #root{overflow:auto;-webkit-overflow-scrolling:touch}
</style>
</head>
<body>
<div id="root"></div>
<script type="application/json" id="spiral-artifact-source"${compiled ? " data-compiled" : ""}>${JSON.stringify(module).replace(/</g, "\\u003c")}</script>
<script type="module" src="/runtime/v1/bootstrap.js"></script>
<script type="module" src="../keys.js"></script>
</body>
</html>
`;

const catalog = {};
const modules = {};
for (const entry of items) {
  const { item, manifest, module } = entry;
  writeFileSync(join(out, "a", `${item.id}.html`), appDocument(entry));
  modules[item.id] = sha256(module);
  catalog[item.id] = {
    titles: { uk: item.title, ...(item.titles ?? {}) },
    players: String(item.players ?? "2+"),
    aspect: manifest.aspect ?? item.aspect ?? "1:1",
    capabilities: manifest.capabilities ?? [],
    runtime: manifest.runtime ?? "1",
    maxStateBytes: manifest.limits?.max_state_bytes ?? 16384,
  };
}

writeFileSync(
  join(out, "index.html"),
  `<!doctype html>
<!--
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.
The Spiral web player (spiral-app-shell, scripts/build-web-player.mjs). Generated; do not edit.
-->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="robots" content="noindex">
<title>Spiral</title>
<link rel="stylesheet" href="player.css">
<script type="module" crossorigin src="player.js"></script>
</head>
<body>
<header class="bar">
<span class="note" id="note"></span>
<span class="count" id="count"></span>
<div class="tabs" role="tablist"></div>
<div class="tools"><button type="button" id="full"></button><button type="button" id="again"></button></div>
</header>
<main class="stage"><div class="fit"><div class="phones"></div></div></main>
<a class="cta" id="cta" hidden></a>
<script type="application/json" id="spiral-player-catalog">${JSON.stringify(catalog).replace(/</g, "\\u003c")}</script>
</body>
</html>
`,
);

writeFileSync(
  join(out, "BUILD.json"),
  `${JSON.stringify(
    {
      generator: "spiral-app-shell scripts/build-web-player.mjs",
      policy: { player: POLICY_HEADER, app: APP_POLICY_HEADER },
      runtime: runtimeSums,
      catalogIndex: sha256(readFileSync(join(catalogDir, "index.json"))),
      modules,
    },
    null,
    1,
  )}\n`,
);

console.log(`web player: ${items.length} templates → ${out}`);
