// @vitest-environment happy-dom

/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

W9 § 8.6 (Android lane I3a). Android's relay, run against the shell's real
transport and host channel, with a fake `spiralHost` standing in for the
native object `addWebMessageListener` puts in the isolated world.

On a phone the relay runs in another world than the shell; here both share
one, which tests the protocol (who sends what, what is dropped) and not the
world boundary — that is I3b's instrumented test on a real WebView.
*/

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type DrivenShell, installHostChannel } from "../shell/host-channel";
import { createTransport } from "../shell/transport";

const RELAY = readFileSync(resolve(__dirname, "../../android/assets/spiral-shell/host/relay.js"), "utf8");

interface FakeHost {
  sent: Record<string, unknown>[];
  postMessage(text: string): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  deliver(data: unknown): void;
}

const fakeHost = (): FakeHost => {
  const host: FakeHost = {
    sent: [],
    postMessage(text: string) {
      expect(typeof text).toBe("string");
      host.sent.push(JSON.parse(text) as Record<string, unknown>);
    },
    onmessage: null,
    deliver(data: unknown) {
      host.onmessage?.({ data });
    },
  };
  return host;
};

const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

let host: FakeHost;
let stopChannel: () => void = () => {};

beforeEach(() => {
  host = fakeHost();
  (window as unknown as { spiralHost?: FakeHost }).spiralHost = host;
  new Function(RELAY)();
});

afterEach(() => {
  stopChannel();
  vi.useRealTimers();
});

describe("Android relay", () => {
  it("says hello once, and takes the native object off the window", () => {
    expect(host.sent).toEqual([{ t: "hello" }]);
    expect("spiralHost" in window).toBe(false);
  });

  it("carries a shell request out and its reply back to the transport", async () => {
    const transport = createTransport();
    const reply = transport.call("time.read", { a: 1 }, true);

    const request = host.sent[1]!;
    expect(request).toEqual({
      t: "req",
      id: request["id"],
      body: { method: "time.read", args: JSON.stringify({ a: 1 }), userActivation: true },
    });

    host.deliver(JSON.stringify({ t: "reply", id: request["id"], payload: '{"ok":true,"data":{"now":5}}' }));
    await expect(reply).resolves.toBe('{"ok":true,"data":{"now":5}}');
  });

  it("drives the shell through the host channel and posts the result back", async () => {
    const shell = { mount: vi.fn(async () => {}), unmount: vi.fn(), push: vi.fn(), status: vi.fn(() => ({ mounted: false, instanceId: null })) };
    stopChannel = installHostChannel(() => shell as unknown as DrivenShell);

    host.deliver(JSON.stringify({ t: "call", id: "k1", method: "status", args: "{}" }));
    host.deliver(JSON.stringify({ t: "call", id: "k2", method: "nope", args: "{}" }));
    host.deliver(JSON.stringify({ t: "call", id: "k3", method: "push", args: '{"kind":"state.changed","state":{},"seq":2,"catchUp":true}' }));
    await settle();

    // The refusal answers at once, the others after their promise: by id.
    const byId = (a: Record<string, unknown>, b: Record<string, unknown>): number => String(a["id"]).localeCompare(String(b["id"]));
    expect(host.sent.slice(1).sort(byId)).toEqual([
      { t: "result", id: "k1", ok: true, value: JSON.stringify({ mounted: false, instanceId: null }) },
      { t: "result", id: "k2", ok: false, error: "unknown method" },
      { t: "result", id: "k3", ok: true, value: "null" },
    ]);
    expect(shell.push).toHaveBeenCalledWith({ kind: "state.changed", state: {}, seq: 2, catchUp: true });
  });

  it("forwards a console line, cut to 2,000 characters", () => {
    document.dispatchEvent(
      new CustomEvent("spiral-host-request", {
        detail: { channel: "console", body: { level: "error", text: "x".repeat(5000) } },
      }),
    );
    const line = host.sent[1]!;
    expect(line["t"]).toBe("log");
    expect((line["body"] as { level: string; text: string }).level).toBe("error");
    expect((line["body"] as { text: string }).text).toHaveLength(2000);
  });

  it("drops what native sends that isn't its protocol", () => {
    const replies: unknown[] = [];
    const calls: unknown[] = [];
    document.addEventListener("spiral-host-reply", (event) => replies.push((event as CustomEvent).detail));
    document.addEventListener("spiral-host-call", (event) => calls.push((event as CustomEvent).detail));

    for (const data of [
      "not json",
      42,
      { t: "reply", id: "1", payload: "{}" }, // an object, not a string
      JSON.stringify(null),
      JSON.stringify({ t: "reply", id: 1, payload: "{}" }),
      JSON.stringify({ t: "reply", id: "1", payload: { ok: true } }),
      JSON.stringify({ t: "call", id: "1", method: "status", args: {} }),
      JSON.stringify({ t: "eval", id: "1", code: "alert(1)" }),
    ]) {
      expect(() => host.deliver(data)).not.toThrow();
    }
    expect(replies).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("drops shell events that aren't its protocol", () => {
    for (const detail of [
      null,
      { id: "1" },
      { id: 1, body: { method: "time.read", args: "null", userActivation: false } },
      { id: "1", body: { method: "time.read", args: null, userActivation: false } },
      { id: "1", body: { method: "time.read", args: "null", userActivation: "yes" } },
      { channel: "console", body: { level: "log", text: 5 } },
    ]) {
      document.dispatchEvent(new CustomEvent("spiral-host-request", { detail }));
    }
    for (const detail of [null, { id: "1", ok: "yes", value: "1" }, { id: "1", ok: true, value: 1 }, { id: 2, ok: false }]) {
      document.dispatchEvent(new CustomEvent("spiral-host-result", { detail }));
    }
    expect(host.sent).toEqual([{ t: "hello" }]);
  });

  it("does nothing in a frame that isn't the top one", () => {
    const other = fakeHost();
    const frame = { top: {}, spiralHost: other };
    new Function("window", "document", RELAY)(frame, document);
    expect(other.sent).toEqual([]);
    expect(frame.spiralHost).toBe(other);
  });

  it("answers a request the native object refuses as unavailable at once, as iOS's relay does", async () => {
    const transport = createTransport();
    host.postMessage = () => {
      throw new Error("host went away");
    };
    const started = Date.now();
    const reply = await transport.call("time.read", null, false);
    expect(JSON.parse(reply)).toEqual({ ok: false, code: "unavailable", message: "host unreachable" });
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
