/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

The post's state goes into the handshake, so its first render already has it.

A post used to render first with `{}` and get its state a moment later, from
the read its first subscription sent. A post opened again showed its opening
screen for a frame and then jumped to where it was: «Привіт усіма мовами»
said «Hello!» before the viewer's own hello, a game showed an empty board
before its moves (plan item for 1.0.4, 2026-11-22).

So the shell asks the host for the state as the frame starts loading, and
`spiral-init` carries the answers: `sharedState` is what `state.shared.read`
answered, `privateState` what `state.private.read` answered. A host sends
nothing new; it answers the reads it answers anyway, by the same rules.

@vitest-environment happy-dom
*/

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EARLY_PUSHES_MAX, OPENING_STATE_BUDGET_MS } from "./runtime";
import { HOST_REPLY_EVENT, HOST_REQUEST_EVENT } from "./transport";
import type { SpiralInit, SpiralMethod } from "./protocol";

interface ShellUnderTest {
  mount(request: {
    instanceId: string;
    documentUrl: string;
    capabilities: readonly SpiralMethod[];
    runtimeVersion: string;
    viewerId: string;
  }): Promise<void>;
  unmount(): void;
}

const loadShell = async (): Promise<ShellUnderTest> => {
  document.body.innerHTML = "";
  vi.resetModules();
  await import("./main");
  return (window as unknown as { __spiralShell: ShellUnderTest }).__spiralShell;
};

/** What the native host answers, by method; `undefined` never answers. */
type Answers = Partial<Record<SpiralMethod, { ok: boolean; data?: unknown; code?: string } | undefined>>;

let asked: SpiralMethod[] = [];
let answers: Answers = {};

const onHostRequest = (event: Event): void => {
  const { id, body } = (event as CustomEvent<{ id: string; body: { method: SpiralMethod } }>).detail;
  asked.push(body.method);
  const answer = answers[body.method];
  if (answer === undefined) return;
  queueMicrotask(() => {
    document.dispatchEvent(new CustomEvent(HOST_REPLY_EVENT, { detail: { id, payload: JSON.stringify(answer) } }));
  });
};

beforeEach(() => {
  asked = [];
  answers = {};
  document.addEventListener(HOST_REQUEST_EVENT, onHostRequest);
});

afterEach(() => {
  document.removeEventListener(HOST_REQUEST_EVENT, onHostRequest);
  vi.useRealTimers();
});

const READS: readonly SpiralMethod[] = [
  "members.basic.read",
  "time.read",
  "state.shared.read",
  "state.shared.write",
  "state.private.read",
  "state.private.write",
];

/**
 * Mount, let the frame "load", and return the `spiral-init` it was sent.
 * The frame never loads under a test DOM, so its `load` is played by hand
 * and its window's `postMessage` is what is read.
 */
const handshake = async (
  shell: ShellUnderTest,
  capabilities: readonly SpiralMethod[],
  wait: () => Promise<void> = () => new Promise((resolve) => setTimeout(resolve, 20)),
): Promise<SpiralInit | undefined> => {
  void shell.mount({
    instanceId: "$post",
    documentUrl: "spiral-app://a-test/index.html",
    capabilities,
    runtimeVersion: "1.1",
    viewerId: "@a:example.org",
  }).catch(() => undefined);
  const frame = document.querySelector("iframe");
  if (!frame?.contentWindow) throw new Error("no frame");
  const sent: SpiralInit[] = [];
  frame.contentWindow.postMessage = ((message: SpiralInit) => {
    sent.push(message);
  }) as typeof frame.contentWindow.postMessage;
  frame.dispatchEvent(new Event("load"));
  await wait();
  return sent.find((message) => message.kind === "spiral-init");
};

describe("the handshake carries the post's state", () => {
  it("hands the frame what the host vouched for: shared, private and the roster", async () => {
    answers = {
      "state.shared.read": { ok: true, data: { state: { presses: 16 }, seq: 4 } },
      "state.private.read": { ok: true, data: { state: { sealed: { move: { s: "salt", v: "rock" } } } } },
      "members.basic.read": { ok: true, data: { members: [{ userId: "@a:example.org", displayName: "Оля" }] } },
      "time.read": { ok: true, data: { now: 1_900_000_000_000, floor: 1_800_000_000_000 } },
    };
    const shell = await loadShell();

    const before = Date.now();
    const init = await handshake(shell, READS);
    const after = Date.now();

    // The host's clock, and this machine's clock when it answered: the frame
    // runs on the same clock, so the two make its offset, however long the
    // frame then takes to start.
    const time = init?.time as { now: number; floor: number; at: number } | undefined;
    expect(time?.now).toBe(1_900_000_000_000);
    expect(time?.floor).toBe(1_800_000_000_000);
    expect(time!.at).toBeGreaterThanOrEqual(before);
    expect(time!.at).toBeLessThanOrEqual(after);
    expect(init?.sharedState).toEqual({ state: { presses: 16 }, seq: 4 });
    expect(init?.privateState).toEqual({ state: { sealed: { move: { s: "salt", v: "rock" } } } });
    expect(init?.members).toEqual({ members: [{ userId: "@a:example.org", displayName: "Оля" }] });
    shell.unmount();
  });

  it("asks the host as the frame starts loading, not after it has loaded", async () => {
    answers = { "state.shared.read": { ok: true, data: { state: {}, seq: 0 } } };
    const shell = await loadShell();

    void shell.mount({
      instanceId: "$post",
      documentUrl: "spiral-app://a-test/index.html",
      capabilities: ["state.shared.read"],
      runtimeVersion: "1.1",
      viewerId: "@a:example.org",
    }).catch(() => undefined);

    // The frame's `load` has not fired yet: the read and the document load
    // run side by side, so a host that has the state costs the post nothing.
    expect(asked).toEqual(["state.shared.read"]);
    shell.unmount();
  });

  it("hands a new post its empty state as vouched for, not as missing", async () => {
    answers = { "state.shared.read": { ok: true, data: { state: {}, seq: 0 } } };
    const shell = await loadShell();

    const init = await handshake(shell, ["state.shared.read"]);

    expect(init?.sharedState).toEqual({ state: {}, seq: 0 });
    shell.unmount();
  });

  it("carries nothing the host refused: a post whose state could not be read starts as before", async () => {
    answers = {
      "state.shared.read": { ok: false, code: "unavailable" },
      "state.private.read": { ok: true, data: { state: {} } },
      "members.basic.read": { ok: true, data: { members: [] } },
      "time.read": { ok: true, data: { now: 1, floor: 0 } },
    };
    const shell = await loadShell();

    const init = await handshake(shell, READS);

    expect(init).toBeDefined();
    expect(init && "sharedState" in init).toBe(false);
    expect(init?.privateState).toEqual({ state: {} });
    shell.unmount();
  });

  it("asks for nothing the post was not granted", async () => {
    const shell = await loadShell();

    const init = await handshake(shell, ["ui.haptic"]);

    expect(asked).toEqual([]);
    expect(init && ("sharedState" in init || "privateState" in init || "members" in init || "time" in init)).toBe(false);
    shell.unmount();
  });

  it("never holds the frame for the roster once the state is in", async () => {
    // A one-person room fetches its roster from the server; the post's state
    // is ready. The roster comes after, by its own read, not at the cost of
    // the state's first paint.
    answers = {
      "state.shared.read": { ok: true, data: { state: { presses: 16 }, seq: 4 } },
      "state.private.read": { ok: true, data: { state: {} } },
      "time.read": { ok: true, data: { now: 1, floor: 0 } },
    };
    const shell = await loadShell();

    const init = await handshake(shell, READS);

    expect(init?.sharedState).toEqual({ state: { presses: 16 }, seq: 4 });
    expect(init && "members" in init).toBe(false);
    shell.unmount();
  });

  it("delivers where the post is shown, pushed before the frame had its port, after spiral-init — and no state from then", async () => {
    answers = { "state.shared.read": { ok: true, data: { state: { n: 1 }, seq: 1 } } };
    const shell = await loadShell() as ShellUnderTest & { push(message: unknown): void };

    void shell.mount({
      instanceId: "$post",
      documentUrl: "spiral-app://a-test/index.html",
      capabilities: ["state.shared.read"],
      runtimeVersion: "1.1",
      viewerId: "@a:example.org",
    }).catch(() => undefined);
    // The host says where the post is shown before the frame has loaded: it
    // used to be dropped, and an expanded post laid itself out as a row. A
    // state or a roster pushed then is NOT kept: the handshake and the SDK's
    // first read carry newer ones, and a push the SDK adopts without a `seq`
    // check could step the post back.
    shell.push({ kind: "viewport.changed", mode: "expanded" });
    shell.push({ kind: "state.changed", state: { n: 0 }, seq: 0 });
    shell.push({ kind: "members.changed", data: { members: [] } });
    shell.push({ kind: "viewport.changed", mode: "row" });

    const frame = document.querySelector("iframe")!;
    const order: string[] = [];
    let port: MessagePort | undefined;
    frame.contentWindow!.postMessage = ((message: SpiralInit, _origin: string, transfer?: MessagePort[]) => {
      order.push(message.kind);
      port = transfer?.[0];
    }) as typeof window.postMessage;
    frame.dispatchEvent(new Event("load"));
    await new Promise((resolve) => setTimeout(resolve, 20));

    const delivered: unknown[] = [];
    port!.onmessage = (event) => delivered.push(event.data);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(order).toEqual(["spiral-init"]);
    expect(delivered).toEqual([
      { kind: "viewport.changed", mode: "expanded" },
      { kind: "viewport.changed", mode: "row" },
    ]);
    port!.close();
    shell.unmount();
  });

  it("does not hold the frame for a host still reading: after the budget it starts without the state", async () => {
    vi.useFakeTimers();
    // The verdict is still out: the host does not answer at all.
    answers = { "state.private.read": { ok: true, data: { state: { k: 1 } } } };
    const shell = await loadShell();

    const init = await handshake(shell, READS, async () => {
      await vi.advanceTimersByTimeAsync(OPENING_STATE_BUDGET_MS - 1);
    });
    // Still waiting, within the budget.
    expect(init).toBeUndefined();

    const frame = document.querySelector("iframe");
    const sent: SpiralInit[] = [];
    frame!.contentWindow!.postMessage = ((message: SpiralInit) => {
      sent.push(message);
    }) as typeof window.postMessage;
    await vi.advanceTimersByTimeAsync(2);

    const late = sent.find((message) => message.kind === "spiral-init");
    expect(late).toBeDefined();
    expect(late && "sharedState" in late).toBe(false);
    // What did answer in time still goes.
    expect(late?.privateState).toEqual({ state: { k: 1 } });
    shell.unmount();
  });
});

describe("what the host says reaches the post as it said it", () => {
  const mountWithPort = async (shell: ShellUnderTest, capabilities: readonly SpiralMethod[]): Promise<MessagePort> => {
    void shell.mount({
      instanceId: "$post",
      documentUrl: "spiral-app://a-test/index.html",
      capabilities,
      runtimeVersion: "1.1",
      viewerId: "@a:example.org",
    }).catch(() => undefined);
    const frame = document.querySelector("iframe")!;
    let port: MessagePort | undefined;
    frame.contentWindow!.postMessage = ((_message: SpiralInit, _origin: string, transfer?: MessagePort[]) => {
      port = transfer?.[0];
    }) as typeof window.postMessage;
    frame.dispatchEvent(new Event("load"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    return port!;
  };

  it("passes a write refused because the post is full on as `full`, not as `unavailable`", async () => {
    answers = {
      "state.shared.read": { ok: true, data: { state: {}, seq: 0 } },
      "state.shared.write": { ok: false, code: "full", message: "the post holds 2000 actions" } as never,
    };
    const shell = await loadShell();
    const port = await mountWithPort(shell, ["state.shared.read", "state.shared.write"]);

    const replies: unknown[] = [];
    port.onmessage = (event) => replies.push(event.data);
    port.postMessage({ id: "w1", method: "state.shared.write", args: { op: { set: { path: "n", value: 1 } } }, userActivation: true });
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(replies).toContainEqual({ id: "w1", ok: false, code: "full", message: "the post holds 2000 actions" });
    port.close();
    shell.unmount();
  });

  it("passes a push's catch-up mark on", async () => {
    answers = { "state.shared.read": { ok: true, data: { state: {}, seq: 0 } } };
    const shell = await loadShell() as ShellUnderTest & { push(message: unknown): void };
    const port = await mountWithPort(shell, ["state.shared.read"]);

    const delivered: unknown[] = [];
    port.onmessage = (event) => delivered.push(event.data);
    shell.push({ kind: "state.changed", state: { n: 3 }, seq: 3, catchUp: true });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(delivered).toContainEqual({ kind: "state.changed", state: { n: 3 }, seq: 3, catchUp: true });
    port.close();
    shell.unmount();
  });

  // Forward tolerance: a host newer than this shell may push a kind it does
  // not know (the retired `write.asking` among them). It goes on to the post
  // as it came, and the post's SDK ignores it (`state.test.ts`).
  it("passes a push of a kind it does not know on to the post, untouched", async () => {
    answers = { "state.shared.read": { ok: true, data: { state: {}, seq: 0 } } };
    const shell = await loadShell() as ShellUnderTest & { push(message: unknown): void };
    const port = await mountWithPort(shell, ["state.shared.read"]);

    const delivered: unknown[] = [];
    port.onmessage = (event) => delivered.push(event.data);
    shell.push({ kind: "something.newer", detail: { n: 1 } });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(delivered).toEqual([{ kind: "something.newer", detail: { n: 1 } }]);
    port.close();
    shell.unmount();
  });
});

describe("what the host pushes before the frame has its port", () => {
  /** Mount, push `before` while the frame is loading, and return what reached its port. */
  const pushedEarly = async (before: readonly unknown[]): Promise<unknown[]> => {
    answers = { "state.shared.read": { ok: true, data: { state: {}, seq: 0 } } };
    const shell = await loadShell() as ShellUnderTest & { push(message: unknown): void };
    void shell.mount({
      instanceId: "$post",
      documentUrl: "spiral-app://a-test/index.html",
      capabilities: ["state.shared.read"],
      runtimeVersion: "1.1",
      viewerId: "@a:example.org",
    }).catch(() => undefined);
    for (const message of before) shell.push(message);

    const frame = document.querySelector("iframe")!;
    let port: MessagePort | undefined;
    frame.contentWindow!.postMessage = ((_message: SpiralInit, _origin: string, transfer?: MessagePort[]) => {
      port = transfer?.[0];
    }) as typeof window.postMessage;
    frame.dispatchEvent(new Event("load"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    const delivered: unknown[] = [];
    port!.onmessage = (event) => delivered.push(event.data);
    await new Promise((resolve) => setTimeout(resolve, 20));
    port!.close();
    shell.unmount();
    return delivered;
  };

  it("drops a kind it does not know rather than keep it for the frame", async () => {
    const delivered = await pushedEarly([
      { kind: "write.asking" },
      { kind: "viewport.changed", mode: "expanded" },
      { kind: "something.newer" },
    ]);

    expect(delivered).toEqual([{ kind: "viewport.changed", mode: "expanded" }]);
  });

  it("keeps a teardown warning pushed while the frame loads", async () => {
    const delivered = await pushedEarly([{ kind: "teardown", reason: "memory" }]);

    expect(delivered).toEqual([{ kind: "teardown", reason: "memory" }]);
  });

  it(`keeps at most ${EARLY_PUSHES_MAX}, the newest, in order`, async () => {
    const modes = Array.from({ length: EARLY_PUSHES_MAX + 5 }, (_, i) => (i % 2 === 0 ? "row" : "expanded"));
    const pushes = modes.map((mode, i) => ({ kind: "viewport.changed", mode, n: i }));
    const delivered = await pushedEarly(pushes);

    expect(EARLY_PUSHES_MAX).toBe(8);
    expect(delivered).toEqual(pushes.slice(-EARLY_PUSHES_MAX));
  });
});
