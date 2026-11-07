/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

Every catalogue item played through by a room of people (question 368): the
real shell, the real sandboxed frame, the packed template, WebKit. See
`eval/play/room.ts`. Apart from `pnpm test` because it needs `pnpm build`, the
packed catalogue and a browser.
*/

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["eval/play/*.play.ts"],
    environment: "node",
    testTimeout: 60_000,
    hookTimeout: 60_000,
    pool: "forks",
    poolOptions: { forks: { maxForks: 3 } },
    sequence: { concurrent: false },
  },
});
