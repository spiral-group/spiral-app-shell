/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

Brief 0066 / ADR-0007 § 4.4, question 374. What a compiled module may
import, checked in the frame, every time, before the module runs.

The frame trusts no module, wherever it was compiled: in this frame by
`compile.ts`, or before it arrived (a catalogue template compiled at
`catalog:pack`). Both reach `link` and are refused the same way, so a module
that claims to be compiled gains nothing by the claim.

Bare specifiers are rewritten here rather than via an import map: the map
would need its own CSP nonce in the synthesised document, and doing it here
keeps the document's policy simple and the rewrite auditable.
*/

// The `/js` entry point is the asm.js build. The default export compiles a
// WebAssembly module, which needs `wasm-unsafe-eval` in `script-src` — and
// buying a faster lexer with a CSP relaxation is a bad trade when the
// artifact is a few KB. Keeping `script-src` free of every `*-eval` form
// makes the policy one line shorter to argue about.
import { init as initLexer, parse as parseModule } from "es-module-lexer/js";

/**
 * What an artifact may import, and which runtime file each specifier
 * resolves to. Anything outside this table is refused: artifacts carry no
 * dependencies, so a stray specifier is either a hallucinated package or an
 * attempt to reach outside the runtime.
 */
export const SPECIFIER_MAP: Readonly<Record<string, string>> = {
  react: "/runtime/v1/react.js",
  "react/jsx-runtime": "/runtime/v1/react.js",
  "react-dom": "/runtime/v1/react.js",
  "react-dom/client": "/runtime/v1/react.js",
  "@spiral/sdk": "/runtime/v1/sdk.js",
  "@spiral/ui": "/runtime/v1/ui.js",
  "@spiral/play": "/runtime/v1/play.js",
};

/**
 * Prefix that turns a runtime path into something a blob module can resolve.
 *
 * Compiled artifacts are executed via `import(blob:…)`, and a blob URL has an
 * opaque path — a root-relative specifier like `/runtime/v1/react.js` has no
 * base to resolve against and throws
 * "does not resolve to a valid URL". Absolute URLs do resolve, so the
 * rewrite emits `<origin>/runtime/v1/react.js`.
 *
 * Defaults to the document's own origin, which inside an artifact frame is
 * `spiral-app://a-<digest>`. That is also why a module is linked here and
 * never before it arrives: the origin names the digest, and the digest
 * covers the module.
 */
const defaultRuntimeOrigin = (): string =>
  typeof location === "undefined" ? "" : location.origin;

export class TranspileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TranspileError";
  }
}

/**
 * `es-module-lexer` needs its asm.js module initialised once before the
 * first parse. Awaited by the bootstrap before any module is linked.
 */
export const initLinker = (): Promise<void> => initLexer();

/**
 * Rewrite every module specifier to a runtime path, rejecting anything the
 * runtime does not provide.
 *
 * Parsed with `es-module-lexer` rather than matched with a regular
 * expression. A regex over JavaScript cannot tell an import from a string
 * that merely looks like one — the first version of this function threw on
 * `.join(", ")` inside the probe, because `from "…"` appeared inside a
 * literal. The lexer returns exact specifier offsets for both static and
 * dynamic imports, so the rewrite is positional and cannot misfire.
 *
 * Relative specifiers are rejected too: v1 is one module per artifact
 * (ADR-0007 D4), so a relative import is always a mistake, and quietly
 * allowing it would half-support multi-file apps.
 *
 * A module the lexer cannot read (JSX handed in as compiled, say) is refused
 * as a TranspileError rather than run.
 */
export const link = (code: string, runtimeOrigin: string = defaultRuntimeOrigin()): string => {
  let imports: ReturnType<typeof parseModule>[0];
  try {
    [imports] = parseModule(code);
  } catch (error) {
    throw new TranspileError(error instanceof Error ? error.message : "could not read the module's imports");
  }

  let result = "";
  let cursor = 0;

  for (const record of imports) {
    // `import.meta` carries no specifier and nothing to rewrite. It is also
    // harmless: an opaque-origin frame's `import.meta.url` is a blob URL.
    if (record.type === "import-meta") continue;

    const specifier = record.specifier;

    // A dynamic import the lexer could not resolve statically — `import(x)`
    // or a concatenated expression. There is nothing to rewrite and no way
    // to know where it points, so it cannot be allowed. A template glob
    // (`glob: true`) is equally unusable: one module per artifact.
    if (specifier === undefined || (record.type === "dynamic" && record.glob)) {
      throw new TranspileError(
        "dynamic import with a computed specifier is not allowed in a Spiral app",
      );
    }

    const mapped = SPECIFIER_MAP[specifier];
    if (mapped === undefined && !specifier.startsWith("/runtime/v1/")) {
      throw new TranspileError(
        `import of "${specifier}" is not allowed; Spiral apps may import only ` +
          `${Object.keys(SPECIFIER_MAP).join(", ")}`,
      );
    }

    if (mapped !== undefined) {
      // `start`/`end` bound the specifier text itself, inside its quotes.
      result += code.slice(cursor, record.start) + runtimeOrigin + mapped;
      cursor = record.end;
    }
  }

  return result + code.slice(cursor);
};
