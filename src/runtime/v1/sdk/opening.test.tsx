// @vitest-environment happy-dom
/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

A post's FIRST render has its state (plan item for 1.0.4, 2026-11-22).

A post used to render first with `{}` and get its state a moment later, so a
post opened again showed its opening screen, then jumped to where it was. The
handshake now carries the state the host vouched for, and the mock hands it
over as the shell does. Its own file, because the SDK's store is one per
frame: this post must be the first thing in it to read the state.
*/
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, expect, it } from "vitest";

import { installMockHost, setMockState } from "../mock";
import { useChanged, useOwnState, useRoomMembers, useSealed, useSharedState } from "./index";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

const A = "@a:spiral.md";
const teardown = installMockHost({
  userId: A,
  members: [{ userId: A, displayName: "Оля" }],
  state: { presses: 16, by: { [A]: { hi: true } } },
  private: { sealed: { hand: { s: "salt", v: "rock" } } },
});
afterAll(() => teardown());

it("renders the state it opens with from the first frame, and hears no change in arriving", async () => {
  const seen: { presses: number; hi: unknown; hand: unknown; name: unknown }[] = [];
  const heard: [number, number][] = [];
  const Post = (): null => {
    const [state] = useSharedState();
    const [mine] = useOwnState();
    const hand = useSealed<string>("hand");
    const members = useRoomMembers();
    const presses = Number(state["presses"]) || 0;
    seen.push({ presses, hi: mine["hi"], hand: hand.mine, name: members?.[0]?.displayName });
    useChanged(presses, (n, before) => { heard.push([n, before]); });
    return null;
  };
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  await act(async () => { root.render(createElement(Post)); });

  // The very first render: the shared state, the viewer's own slice, the
  // move kept on this phone and the reader's name are all there. No frame
  // of `{}`, and no frame of «Привіт, a!» before «Привіт, Оля!».
  expect(seen[0]).toEqual({ presses: 16, hi: true, hand: "rock", name: "Оля" });
  await settle();
  expect(seen.every((frame) => frame.presses === 16 && frame.hi === true)).toBe(true);
  // Arriving is not happening: no fanfare for a game finished yesterday.
  expect(heard).toEqual([]);

  // A press that lands while the post is open is still heard.
  await act(async () => { setMockState({ presses: 17, by: { [A]: { hi: true } } }); });
  await settle();
  expect(heard).toEqual([[17, 16]]);
  root.unmount();
});
