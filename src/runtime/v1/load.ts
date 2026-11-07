/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

From the module in the frame's document to an imported module (question 374).

A module arrives either as source, which is compiled here, or marked
compiled (`data-compiled`, the manifest's `entry` is `app.js`), which spares
the compiler. The mark is a claim, and a wrong one is expected: an app built
before compiled templates reads the catalogue's `source` and packs that JSX
under the new manifest, so its post says `app.js` and carries JSX. A module
that claims to be compiled and does not link, or does not parse when it is
imported, is compiled from the same bytes and tried once more. The import
allow-list (`link`) runs on whatever is imported, either way.

Bundled into the bootstrap. The compiler itself is handed in, so that it
stays its own file (`/runtime/v1/compile.js`), loaded only when needed.
*/

import { TranspileError, initLinker, link } from "./link";

/** What `/runtime/v1/compile.js` exports; see `compile.ts`. */
export type Compiler = { compileJsx: (source: string, fileName: string) => string };

export type Imported = { default?: unknown };

/** Why a module could not be loaded, and at which of the bootstrap's stages. */
export class LoadError extends Error {
  constructor(
    message: string,
    readonly stage: "compile" | "import",
  ) {
    super(message);
    this.name = "LoadError";
  }
}

/** A module that does not parse rejects its import with a SyntaxError. */
const isSyntaxError = (error: unknown): boolean =>
  error instanceof SyntaxError || (error instanceof Error && error.name === "SyntaxError");

/**
 * Load the module in `code`.
 *
 * `claimsCompiled` is the document's mark. `compiler` loads the compiler, and
 * is called at most once: for source, or for a module whose claim failed.
 * `importModule` imports linked code (a blob URL in the frame). `origin` is
 * what runtime paths are prefixed with, the frame's own by default.
 */
export const loadModule = async (
  code: string,
  claimsCompiled: boolean,
  deps: {
    compiler: () => Promise<Compiler>;
    importModule: (linked: string) => Promise<Imported>;
    origin?: string;
  },
): Promise<Imported> => {
  const linking = initLinker();

  if (claimsCompiled) {
    await linking;
    let linked: string | undefined;
    try {
      linked = link(code, deps.origin);
    } catch {
      // Not readable as a module, or an import the runtime refuses: compiled
      // from the same bytes below, and linked again, so a refusal stands.
    }
    if (linked !== undefined) {
      try {
        return await deps.importModule(linked);
      } catch (error) {
        // Anything but a parse error is the module's own failure, and
        // compiling it again would only run it twice.
        if (!isSyntaxError(error)) throw new LoadError(String(error), "import");
      }
    }
  }

  let linked: string;
  try {
    const { compileJsx } = await deps.compiler();
    let compiled: string;
    try {
      compiled = compileJsx(code, "app.jsx");
    } catch (error) {
      throw new TranspileError(error instanceof Error ? error.message : "could not compile app.jsx");
    }
    await linking;
    linked = link(compiled, deps.origin);
  } catch (error) {
    throw new LoadError(String(error), "compile");
  }
  try {
    return await deps.importModule(linked);
  } catch (error) {
    throw new LoadError(String(error), "import");
  }
};
