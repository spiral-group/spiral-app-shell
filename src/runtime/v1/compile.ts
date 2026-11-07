/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

JSX -> JS, and nothing else (question 374).

Its own runtime file, `/runtime/v1/compile.js`, because it is most of what a
frame used to load: sucrase is several times the rest of the bootstrap. A
catalogue template arrives compiled (`catalog:pack`), so its frame never
loads this; a post the agent wrote still arrives as source, and its frame
imports this once, on demand.

It only compiles. It does not decide what a module may import: `link.ts`
does that, in the bootstrap, for compiled and uncompiled code alike, since a
module compiled somewhere else is exactly as untrusted as one compiled here.
So this file imports nothing of ours — a module shared with the bootstrap
would become a chunk of its own, on a path the scheme handler does not serve.
*/

import { transform } from "sucrase";

/**
 * Compile a post's source to an ES module with bare specifiers.
 *
 * `jsx` and `typescript` transforms only — no type checking, no bundling.
 * The automatic JSX runtime means a post never has to import React just to
 * use JSX; it emits `react/jsx-runtime`, which the linker maps to the
 * shipped React. Throws sucrase's own error on a module that does not parse.
 */
export const compileJsx = (source: string, fileName: string): string =>
  transform(source, {
    transforms: ["jsx", "typescript"],
    jsxRuntime: "automatic",
    filePath: fileName,
    production: true,
  }).code;
