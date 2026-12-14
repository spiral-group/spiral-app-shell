/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

The local room refuses a full post as the phone does: `full`, not `rejected`.
*/
import { describe, expect, it } from "vitest";

import { LocalRoom, MAX_ACTIONS } from "./room";

const write = (room: LocalRoom, n: number) =>
  room.call("Оля", "@a:spiral.md", "state.shared.write", JSON.stringify({ op: { set: { path: "n", value: n } } }));

describe("a full post in the local room", () => {
  it("takes writes up to the bound, refuses the next as `full`, and takes them again once reset", () => {
    const room = new LocalRoom({ id: "t", people: [], maxActions: 2 }, { push: () => undefined });

    expect(write(room, 1).ok).toBe(true);
    expect(write(room, 2).ok).toBe(true);
    expect(write(room, 3)).toEqual({ ok: false, code: "full", message: "the post holds 2 actions" });
    expect(room.state).toEqual({ n: 2 });

    room.reset();
    expect(room.maxActions).toBe(MAX_ACTIONS);
    expect(write(room, 4).ok).toBe(true);
  });
});
