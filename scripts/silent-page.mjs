/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

The same silence for a browser vitest starts itself (`vitest.browser.config.ts`),
as its `setupFiles`: it runs in the page before the tests do.
*/
import { silence } from "./silent-browser.mjs";

silence();
