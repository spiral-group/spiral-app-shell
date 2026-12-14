// @vitest-environment happy-dom
/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

A read is never something heard. The post opened with the state the
handshake carried; its first read can come back newer — the host caught up
on history in between — and that is the post's state, not a move made while
the reader watched (README § Pushes). Its own file: the SDK binds once per
frame, and this post must be the one that binds it.
*/
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, expect, it } from "vitest";

import { installMockHost, setMockState } from "../mock";
import { Spiral, useChanged, useSharedState } from "./index";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

const A = "@a:spiral.md";
const teardown = installMockHost({ userId: A, members: [{ userId: A, displayName: "Alice" }], state: { presses: 5 } });
afterAll(() => teardown());

it("takes a first read newer than the opening state as the new base, and still hears what happens after", async () => {
  // Bound now, with the handshake's five.
  expect(Spiral.viewer).toBe(A);
  // The host caught up before the post's own read: nine, told to nobody.
  setMockState({ presses: 9 }, { silent: true });

  const heard: [number, number][] = [];
  const seen: number[] = [];
  const Post = (): null => {
    const [state] = useSharedState();
    const presses = Number(state["presses"]) || 0;
    seen.push(presses);
    useChanged(presses, (n, before) => { heard.push([n, before]); });
    return null;
  };
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  await act(async () => { root.render(createElement(Post)); });
  await settle();

  expect(seen[0]).toBe(5);
  expect(seen.at(-1)).toBe(9);
  expect(heard).toEqual([]);

  await act(async () => { setMockState({ presses: 10 }); });
  await settle();
  expect(heard).toEqual([[10, 9]]);
  root.unmount();
});
