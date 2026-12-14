// @vitest-environment happy-dom
/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

`useNow` has the host's clock in a post's FIRST render (1.0.4).

It used to be `undefined` until the host answered `time.read`, so a
countdown or a «5 min left» painted without its time, or from a guess,
and then corrected itself: the same jump as a state that arrives late.
The handshake now carries the host's answer with the shell's clock at the
moment it came (`SpiralInit.time`), which makes the offset at once. Its
own file, because the SDK's store is one per frame.
*/
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, expect, it } from "vitest";

import { installMockHost } from "../mock";
import { useNow } from "./index";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The host's clock an hour ahead of this frame's, so the test can tell
// the two apart.
const HOUR = 3_600_000;
let ahead = HOUR;
const teardown = installMockHost({ userId: "@a:spiral.md", now: () => Date.now() + ahead });
afterAll(() => teardown());

it("draws the host's time from the first frame", async () => {
  const seen: (number | undefined)[] = [];
  const Post = (): null => {
    seen.push(useNow());
    return null;
  };
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  await act(async () => { root.render(createElement(Post)); });

  const first = seen[0];
  expect(first, "the first render had no time").toBeTypeOf("number");
  // The host's clock, not the frame's: an hour ahead, give or take the test.
  expect(Math.abs(first! - (Date.now() + HOUR))).toBeLessThan(2_000);
  root.unmount();
});

it("a useNow that mounts later still asks the host, and sees a clock that moved on", async () => {
  // The host's clock never runs earlier than the room's newest event: once
  // a later event raised that floor, a countdown mounted now must use it,
  // not the offset the frame was handed when it opened.
  ahead = 2 * HOUR;
  const seen: (number | undefined)[] = [];
  const Later = (): null => {
    seen.push(useNow());
    return null;
  };
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  await act(async () => { root.render(createElement(Later)); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

  const last = seen.at(-1);
  expect(Math.abs(last! - (Date.now() + 2 * HOUR))).toBeLessThan(2_000);
  root.unmount();
});
