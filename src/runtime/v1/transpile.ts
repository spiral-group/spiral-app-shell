/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

Brief 0066 / ADR-0007 § 4.4. JSX -> a module the frame can import, in one
call: `compile.ts` then `link.ts`.

The frame no longer calls this: its bootstrap links every module and loads
the compiler only for one that arrives as source (question 374). This stays
for everything that runs a post OUTSIDE a frame — the ruler, the gates, the
tests — which want the source in and the runnable module out.
*/

import { compileJsx } from "./compile";
import { TranspileError, initLinker, link } from "./link";

export { TranspileError } from "./link";

/** Initialise the lexer the linker uses. */
export const initTranspiler = (): Promise<void> => initLinker();

/**
 * Compile artifact source and link it.
 *
 * `runtimeOrigin` is what the runtime paths are prefixed with: the frame's
 * origin by default; "" outside a frame.
 */
export const transpile = (source: string, fileName: string, runtimeOrigin?: string): string => {
  let compiled: string;
  try {
    compiled = compileJsx(source, fileName);
  } catch (error) {
    throw new TranspileError(error instanceof Error ? error.message : `could not compile ${fileName}`);
  }
  return link(compiled, runtimeOrigin);
};
