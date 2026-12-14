/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

This phone's corner of a post (§ 5.78), as the handshake hands it over.

A sealed move — a fleet, a hidden hand — lives here. Read only on the first
subscription, a post opened again drew without it for a moment: an empty sea
before the viewer's own fleet. The shell now asks the host as the frame loads
and `spiral-init` carries the answer (`privateState`).
*/
import { describe, expect, it } from "vitest";

import { PrivateStore } from "./private";
import type { SpiralMethod } from "../../../shell/protocol";

const recording = () => {
  const calls: SpiralMethod[] = [];
  const call = (method: SpiralMethod): Promise<unknown> => {
    calls.push(method);
    return Promise.resolve(method === "state.private.read" ? { state: { from: "read" } } : null);
  };
  return { calls, call };
};

describe("the private state the handshake carried", () => {
  it("is there from the first snapshot, and the first reader does not ask again", async () => {
    const { calls, call } = recording();
    const store = new PrivateStore(call, { state: { sealed: { fleet: { s: "salt", v: [1, 2] } } } });

    expect(store.snapshot()).toEqual({ sealed: { fleet: { s: "salt", v: [1, 2] } } });
    const stop = store.subscribe(() => undefined);
    await Promise.resolve();
    expect(calls).toEqual([]);
    stop();
  });

  it("is read as before when the handshake carried none, or one it cannot read", async () => {
    for (const opening of [undefined, null, { state: [1] }, "x"]) {
      const { calls, call } = recording();
      const store = new PrivateStore(call, opening);

      expect(store.snapshot()).toBeUndefined();
      const stop = store.subscribe(() => undefined);
      await Promise.resolve();
      await Promise.resolve();
      expect(calls).toEqual(["state.private.read"]);
      expect(store.snapshot()).toEqual({ from: "read" });
      stop();
    }
  });
});
