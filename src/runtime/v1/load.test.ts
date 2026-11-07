/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

`loadModule`: what the frame does with a module that claims to be compiled
(question 374). The claim spares the compiler and is trusted for nothing
else: a post an older app published from the catalogue says `app.js` and
carries JSX, and it must still run. The real frame is played in
`eval/play/older-publisher.play.ts`; this is the decision, case by case.
*/

import { describe, expect, it } from "vitest";

import { compileJsx } from "./compile";
import { LoadError, loadModule, type Imported } from "./load";

const JSX = `import { Button } from "@spiral/ui";\nexport default () => <Button>hi</Button>;`;
const COMPILED = compileJsx(JSX, "app.jsx");
const ORIGIN = "spiral-app://a-1";

/** A frame stand-in: counts compiler loads, records what is imported. */
const frame = (importModule?: (linked: string) => Promise<Imported>) => {
  const seen = { compilerLoads: 0, imported: [] as string[] };
  const deps = {
    origin: ORIGIN,
    compiler: async () => {
      seen.compilerLoads += 1;
      return { compileJsx };
    },
    importModule: async (linked: string) => {
      seen.imported.push(linked);
      return importModule ? importModule(linked) : { default: () => null };
    },
  };
  return { seen, deps };
};

describe("loadModule", () => {
  it("imports a compiled module without the compiler", async () => {
    const { seen, deps } = frame();
    await loadModule(COMPILED, true, deps);
    expect(seen.compilerLoads).toBe(0);
    expect(seen.imported).toHaveLength(1);
    expect(seen.imported[0]).toContain(`"${ORIGIN}/runtime/v1/ui.js"`);
  });

  it("compiles source, once", async () => {
    const { seen, deps } = frame();
    await loadModule(JSX, false, deps);
    expect(seen.compilerLoads).toBe(1);
    expect(seen.imported).toEqual([seen.imported[0]]);
    expect(seen.imported[0]).not.toContain("<Button>");
  });

  it("compiles JSX that claims to be compiled, from the same bytes", async () => {
    // What an older app publishes from the new catalogue: `entry: app.js`,
    // the template's source inside. The lexer cannot read it.
    const { seen, deps } = frame();
    const module = await loadModule(JSX, true, deps);
    expect(typeof module.default).toBe("function");
    expect(seen.compilerLoads).toBe(1);
    expect(seen.imported).toHaveLength(1);
    expect(seen.imported[0]).not.toContain("<Button>");
    expect(seen.imported[0]).toContain(`"${ORIGIN}/runtime/v1/react.js"`);
  });

  it("compiles a claimed module the lexer reads but the engine does not parse", async () => {
    // The lexer only looks for imports; a module can pass it and still not
    // be JavaScript. The engine says so on import, with a SyntaxError.
    const notJs = `import { useState } from "react";\nexport default () => { const x = <b />; return x; };`;
    const { seen, deps } = frame(async (linked) => {
      if (linked.includes("<b />")) throw new SyntaxError("Unexpected token '<'");
      return { default: () => null };
    });
    await loadModule(notJs, true, deps);
    expect(seen.compilerLoads).toBe(1);
    expect(seen.imported).toHaveLength(2);
    expect(seen.imported[1]).not.toContain("<b />");
  });

  it("holds the retried module to the allow-list", async () => {
    const { seen, deps } = frame();
    const refused = loadModule(`import x from "lodash";\nexport default () => <b>{x}</b>;`, true, deps);
    await expect(refused).rejects.toBeInstanceOf(LoadError);
    await expect(refused).rejects.toMatchObject({ stage: "compile", message: expect.stringContaining(`"lodash"`) });
    expect(seen.imported).toEqual([]);
  });

  it("refuses a compiled module's forbidden import whether or not it is retried", async () => {
    const { seen, deps } = frame();
    await expect(loadModule(`import x from "https://example.org/x.js"; export default x;`, true, deps)).rejects.toMatchObject({ stage: "compile" });
    expect(seen.imported).toEqual([]);
  });

  it("does not retry a module that parsed and then failed", async () => {
    const { seen, deps } = frame(async () => {
      throw new TypeError("x is not a function");
    });
    await expect(loadModule(COMPILED, true, deps)).rejects.toMatchObject({ stage: "import", message: expect.stringContaining("x is not a function") });
    expect(seen.compilerLoads).toBe(0);
    expect(seen.imported).toHaveLength(1);
  });

  it("tries once more, not twice", async () => {
    const { seen, deps } = frame(async () => {
      throw new SyntaxError("Unexpected end of script");
    });
    await expect(loadModule("export default () => <", true, deps)).rejects.toMatchObject({ stage: "compile" });
    expect(seen.compilerLoads).toBe(1);
    expect(seen.imported).toHaveLength(1);
  });
});
