#!/usr/bin/env node
/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

The built web player, served the way the landing's nginx serves it on
spiral.md (spiral-site/nginx.conf), for a look in a browser before it ships
(docs/WEB_PLAYER.md).

  node scripts/serve-web-player.mjs [--dir <built player>] [--port 8793]
       [--site <spiral-site dist>]

  /play/*           the player folder         } `connect-src 'none'`: POLICY, and
  /runtime/v1/*     its runtime/v1/            } APP_POLICY for a/* and the runtime;
                                               } CORS open: the frames are opaque
  everything else   --site: the landing's dist, with its security-headers.conf CSP

Every request is printed, so «the player asked for nothing but its own files»
can be read off the log.
*/

import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { APP_POLICY_HEADER, POLICY_HEADER } from "./web-player-policy.mjs";

const root = resolve(fileURLToPath(import.meta.url), "../..");
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const at = argv.indexOf(name);
  return at >= 0 && argv[at + 1] ? argv[at + 1] : fallback;
};
const dir = resolve(arg("--dir", resolve(root, "../spiral-site/public/play")));
const site = arg("--site") && resolve(arg("--site"));
const port = Number(arg("--port", "8793"));

const sitePolicy = (() => {
  if (!site) return undefined;
  const conf = join(site, "..", "security-headers.conf");
  if (!existsSync(conf)) return undefined;
  return /Content-Security-Policy "([^"]+)"/.exec(readFileSync(conf, "utf8"))?.[1];
})();

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

const file = (base, rel) => {
  const path = normalize(join(base, rel));
  if (!path.startsWith(base)) return undefined;
  if (existsSync(path) && statSync(path).isDirectory()) return file(path, "index.html");
  return existsSync(path) ? path : undefined;
};

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = decodeURIComponent(url.pathname);
  let found;
  let headers = {};
  if (path.startsWith("/play/")) {
    found = file(dir, path.slice("/play/".length));
    const app = path.startsWith("/play/a/");
    headers = { "content-security-policy": app ? APP_POLICY_HEADER : POLICY_HEADER, "access-control-allow-origin": "*" };
  } else if (path.startsWith("/runtime/v1/")) {
    found = file(join(dir, "runtime/v1"), path.slice("/runtime/v1/".length));
    headers = { "content-security-policy": APP_POLICY_HEADER, "access-control-allow-origin": "*" };
  } else if (site) {
    found = file(site, path.slice(1));
    headers = sitePolicy ? { "content-security-policy": sitePolicy, "x-frame-options": "DENY" } : {};
  }
  console.log(`${found ? 200 : 404} ${req.method} ${path}${url.search} ${req.headers.origin ?? ""}`);
  if (!found) return res.writeHead(404, { "content-type": "text/plain" }).end("not found");
  res.writeHead(200, {
    "content-type": TYPES[extname(found)] ?? "application/octet-stream",
    "x-content-type-options": "nosniff",
    "cache-control": "no-store",
    ...headers,
  });
  res.end(readFileSync(found));
}).listen(port, "127.0.0.1", () => console.log(`web player: http://localhost:${port}/play/?post=tic-tac-toe&lang=en  (${dir})`));
