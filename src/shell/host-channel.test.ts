// @vitest-environment happy-dom

/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

W9 § 8.6 (Android lane I3a). What the host channel does with a call, and
with every call it must not run.

The channel is how Android drives the shell: the host's relay turns a native
message into a `spiral-host-call` event and posts the `spiral-host-result`
back. A call that throws out of the listener would leave the host waiting
until its deadline and tell it nothing, so every refusal is an answer, and
an id nobody could match is the only thing dropped.
*/

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type DrivenShell, HOST_CALL_EVENT, HOST_RESULT_EVENT, type HostResult, installHostChannel } from "./host-channel";

const results: HostResult[] = [];
const onResult = (event: Event): void => {
  results.push((event as CustomEvent).detail as HostResult);
};

const call = (detail: unknown): void => {
  document.dispatchEvent(new CustomEvent(HOST_CALL_EVENT, { detail }));
};

/** Every pending promise and timer the channel started, settled. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

const fakeShell = () => {
  const shell = {
    mount: vi.fn(async (_request: unknown) => {}),
    unmount: vi.fn(),
    push: vi.fn((_message: unknown) => {}),
    status: vi.fn(() => ({ mounted: true, instanceId: "i-1" })),
  };
  return shell;
};

let stop: () => void = () => {};

beforeEach(() => {
  results.length = 0;
  document.addEventListener(HOST_RESULT_EVENT, onResult);
});

afterEach(() => {
  stop();
  document.removeEventListener(HOST_RESULT_EVENT, onResult);
  vi.useRealTimers();
});

describe("host channel", () => {
  it("mounts with the request the host sent, and answers once it resolves", async () => {
    const shell = fakeShell();
    stop = installHostChannel(() => shell as unknown as DrivenShell);
    const request = { instanceId: "i-1", documentUrl: "https://a1.b2.spiral-post.invalid/", capabilities: [], runtimeVersion: "1.3", viewerId: "@a:x", textScale: 1.3 };

    call({ id: "c1", method: "mount", args: JSON.stringify(request) });
    await settle();

    expect(shell.mount).toHaveBeenCalledWith(request);
    expect(results).toEqual([{ id: "c1", ok: true, value: "null" }]);
  });

  it("passes a replaced mount's word on, as an error", async () => {
    const shell = fakeShell();
    shell.mount.mockRejectedValueOnce(new Error("spiral-mount-abandoned"));
    stop = installHostChannel(() => shell as unknown as DrivenShell);

    call({ id: "c2", method: "mount", args: "{}" });
    await settle();

    expect(results).toEqual([{ id: "c2", ok: false, error: "spiral-mount-abandoned" }]);
  });

  it("unmounts, pushes and reports status", async () => {
    const shell = fakeShell();
    stop = installHostChannel(() => shell as unknown as DrivenShell);
    const push = { kind: "viewport.changed", mode: "expanded", textScale: 1.2 };

    call({ id: "u", method: "unmount", args: "{}" });
    call({ id: "p", method: "push", args: JSON.stringify(push) });
    call({ id: "s", method: "status", args: "[]" });
    await settle();

    expect(shell.unmount).toHaveBeenCalledOnce();
    expect(shell.push).toHaveBeenCalledWith(push);
    expect(results).toEqual([
      { id: "u", ok: true, value: "null" },
      { id: "p", ok: true, value: "null" },
      { id: "s", ok: true, value: JSON.stringify({ mounted: true, instanceId: "i-1" }) },
    ]);
  });

  it("refuses an unknown method with an answer, and runs nothing", async () => {
    const shell = fakeShell();
    stop = installHostChannel(() => shell as unknown as DrivenShell);

    for (const method of ["eval", "constructor", "__proto__", "toString", "", 7]) {
      call({ id: `m-${String(method)}`, method, args: "{}" });
    }
    await settle();

    expect(results.map((r) => r.ok)).toEqual([false, false, false, false, false, false]);
    expect(results.every((r) => !r.ok && r.error === "unknown method")).toBe(true);
    expect(shell.mount).not.toHaveBeenCalled();
    expect(shell.unmount).not.toHaveBeenCalled();
  });

  it("refuses arguments that aren't a JSON object or array", async () => {
    const shell = fakeShell();
    stop = installHostChannel(() => shell as unknown as DrivenShell);

    const bad: unknown[] = ["", "nope", "null", "1", '"text"', "true", { kind: "x" }, undefined, ["{}"]];
    bad.forEach((args, i) => call({ id: `a${i}`, method: "unmount", args }));
    await settle();

    expect(results).toHaveLength(bad.length);
    expect(results.every((r) => !r.ok && r.error === "args must be a JSON object or array")).toBe(true);
    expect(shell.unmount).not.toHaveBeenCalled();
  });

  it("refuses a push without a kind and a mount given an array", async () => {
    const shell = fakeShell();
    stop = installHostChannel(() => shell as unknown as DrivenShell);

    call({ id: "p", method: "push", args: "{}" });
    call({ id: "m", method: "mount", args: "[]" });
    await settle();

    expect(results.map((r) => r.ok)).toEqual([false, false]);
    expect(shell.push).not.toHaveBeenCalled();
    expect(shell.mount).not.toHaveBeenCalled();
  });

  it("drops a call nobody could match an answer to, without throwing", async () => {
    const shell = fakeShell();
    stop = installHostChannel(() => shell as unknown as DrivenShell);
    const thrown: unknown[] = [];
    const onError = (event: ErrorEvent): void => {
      thrown.push(event.error);
    };
    window.addEventListener("error", onError);

    for (const detail of [null, "text", 5, {}, { id: 3, method: "status", args: "{}" }, { id: "", method: "status", args: "{}" }, { id: "x".repeat(129), method: "status", args: "{}" }]) {
      expect(() => call(detail)).not.toThrow();
    }
    // A detail whose getter throws.
    const hostile = Object.defineProperty({}, "id", { get: () => { throw new Error("boom"); } });
    expect(() => call(hostile)).not.toThrow();
    await settle();

    window.removeEventListener("error", onError);
    expect(results).toEqual([]);
    expect(thrown).toEqual([]);
    expect(shell.status).not.toHaveBeenCalled();
  });

  it("answers a shell that throws synchronously with its message", async () => {
    const shell = fakeShell();
    shell.unmount.mockImplementation(() => {
      throw new Error("broken");
    });
    stop = installHostChannel(() => shell as unknown as DrivenShell);

    call({ id: "t", method: "unmount", args: "{}" });
    await settle();

    expect(results).toEqual([{ id: "t", ok: false, error: "broken" }]);
  });

  it("answers 'no shell' before the shell exists", async () => {
    stop = installHostChannel(() => undefined);
    call({ id: "n", method: "status", args: "{}" });
    await settle();
    expect(results).toEqual([{ id: "n", ok: false, error: "no shell" }]);
  });

  it("waits two frames for paint, and lays out like iOS's waitForLayout", async () => {
    const shell = fakeShell();
    stop = installHostChannel(() => shell as unknown as DrivenShell);
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));
    const flush = async (): Promise<void> => {
      for (let i = 0; i < 20 && frames.length > 0; i++) frames.splice(0).forEach((f) => f(0));
      await settle();
    };

    call({ id: "paint", method: "paint", args: "{}" });
    await settle();
    expect(results).toEqual([]);
    await flush();
    expect(results).toEqual([{ id: "paint", ok: true, value: "null" }]);

    call({ id: "lay", method: "layout", args: JSON.stringify({ width: innerWidth, height: innerHeight, budget: 1500 }) });
    await flush();
    expect(results[1]).toEqual({ id: "lay", ok: true, value: JSON.stringify(`${innerWidth}x${innerHeight} true 1`) });

    call({ id: "bad", method: "layout", args: JSON.stringify({ width: 1, height: "2", budget: 1 }) });
    call({ id: "big", method: "layout", args: JSON.stringify({ width: 1, height: 2, budget: 60_000 }) });
    await settle();
    expect(results.slice(2).map((r) => r.ok)).toEqual([false, false]);
    vi.unstubAllGlobals();
  });

  it("stops listening when told to", async () => {
    const shell = fakeShell();
    installHostChannel(() => shell as unknown as DrivenShell)();
    call({ id: "s", method: "status", args: "{}" });
    await settle();
    expect(results).toEqual([]);
  });
});
