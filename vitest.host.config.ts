/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

W9 § 8.6. The guard files every frame gets, run in Blink, Android's engine
(`src/host/guards.blink.ts`). Apart from `pnpm test` because it needs a
browser, like the play suite.
*/

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/host/*.blink.ts"],
    environment: "node",
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
