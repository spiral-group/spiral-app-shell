/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

A post's write waits for the host's real answer.

A write's own timeout is 30 s, not the 5 s a read gets: the host answers a
write only after the homeserver send returns, and that includes encryption
and key claims. Seen on Android on 2026-12-09: about 16 s of key claims, the
post said «Couldn't save that», the move counted anyway, and a retry would
have sent it twice.

A write the host refuses, a security change in the room among the reasons,
is answered `rejected` at once and reaches the post as the final refusal it
is. The hosts no longer ask the person about a post's write
(DESIGNS/posts-moves-simplified.md, 2026-12-09), so the shell no longer
holds a write while they are asked: a stray `write.asking` or
`write.answered` from a host changes nothing.

@vitest-environment happy-dom
*/

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LIMITS, type SpiralInit, type SpiralMethod } from "./protocol";
import { HOST_CALL_EVENT } from "./host-channel";
import { FORGET_WRITE_WAITER_MS, HOST_REPLY_EVENT, HOST_REQUEST_EVENT, type HostTransport } from "./transport";

interface ShellUnderTest {
  mount(request: {
    instanceId: string;
    documentUrl: string;
    capabilities: readonly SpiralMethod[];
    runtimeVersion: string;
    viewerId: string;
  }): Promise<void>;
  unmount(): void;
  push(message: unknown): void;
}

const loadShell = async (): Promise<ShellUnderTest> => {
  document.body.innerHTML = "";
  vi.resetModules();
  await import("./main");
  return (window as unknown as { __spiralShell: ShellUnderTest }).__spiralShell;
};

/** Relay ids of the writes the host has not answered yet, in order. */
let waiting: string[] = [];

/** Reads are answered at once; a write waits for the test to answer it. */
const onHostRequest = (event: Event): void => {
  const { id, body } = (event as CustomEvent<{ id: string; body: { method: SpiralMethod } }>).detail;
  if (body.method === "state.shared.write" || body.method === "state.private.write") {
    waiting.push(id);
    return;
  }
  const payload = body.method === "state.shared.read" ? { ok: true, data: { state: {}, seq: 0 } } : { ok: true, data: null };
  queueMicrotask(() => {
    document.dispatchEvent(new CustomEvent(HOST_REPLY_EVENT, { detail: { id, payload: JSON.stringify(payload) } }));
  });
};

/** The host finally answers the oldest waiting write. */
const hostAnswers = (payload: unknown): void => {
  const id = waiting.shift();
  if (id === undefined) throw new Error("no write is waiting for the host");
  document.dispatchEvent(new CustomEvent(HOST_REPLY_EVENT, { detail: { id, payload: JSON.stringify(payload) } }));
};

beforeEach(() => {
  waiting = [];
  vi.useFakeTimers();
  document.addEventListener(HOST_REQUEST_EVENT, onHostRequest);
});

afterEach(() => {
  document.removeEventListener(HOST_REQUEST_EVENT, onHostRequest);
  vi.useRealTimers();
});

const seconds = (s: number) => vi.advanceTimersByTimeAsync(s * 1000);

/**
 * The runtime's own answers, by message, so a test cannot pass on the relay's
 * «host never answered» instead: the runtime must be the one that answers.
 */
const timedOut = expect.objectContaining({ ok: false, code: "unavailable", message: "host did not answer in time" });

/** Mount a post that may write, and return what the frame hears and a way to write. */
const mountPost = async (shell: ShellUnderTest, via: "shell" | "channel" = "shell") => {
  const request = {
    instanceId: "$post",
    documentUrl: "spiral-app://a-test/index.html",
    capabilities: ["state.shared.read", "state.shared.write", "state.private.write"] as SpiralMethod[],
    runtimeVersion: "1.1",
    viewerId: "@a:example.org",
  };
  if (via === "channel") {
    document.dispatchEvent(
      new CustomEvent(HOST_CALL_EVENT, { detail: { id: "mount", method: "mount", args: JSON.stringify(request) } }),
    );
  } else {
    void shell.mount(request).catch(() => undefined);
  }
  const frame = document.querySelector("iframe")!;
  let port: MessagePort | undefined;
  frame.contentWindow!.postMessage = ((_message: SpiralInit, _origin: string, transfer?: MessagePort[]) => {
    port = transfer?.[0];
  }) as typeof window.postMessage;
  frame.dispatchEvent(new Event("load"));
  await vi.advanceTimersByTimeAsync(20);
  if (!port) throw new Error("no port");

  const heard: unknown[] = [];
  port.onmessage = (event) => heard.push(event.data);
  let next = 0;
  const write = (): string => {
    const id = `w${next++}`;
    port!.postMessage({ id, method: "state.shared.write", args: { op: { set: { path: "n", value: 1 } } }, userActivation: true });
    return id;
  };
  const writePrivate = (): string => {
    const id = `p${next++}`;
    port!.postMessage({ id, method: "state.private.write", args: { state: { sealed: "x" } }, userActivation: true });
    return id;
  };
  const read = (): string => {
    const id = `r${next++}`;
    port!.postMessage({ id, method: "state.shared.read", args: null, userActivation: false });
    return id;
  };
  const repliesTo = (id: string) => heard.filter((m) => (m as { id?: string }).id === id);
  return { heard, write, writePrivate, read, repliesTo, close: () => port!.close() };
};
describe("a write's own timeout, past a slow send", () => {
  // The host answers a write only once the homeserver send returns, which
  // includes encryption and key claims: about 16 s of them on Android on
  // 2026-12-09. A write gets 30 s; a read keeps its 5 s.
  it("reaches the post as the host's success at 20 s, with no `unavailable` before it", async () => {
    const shell = await loadShell();
    const post = await mountPost(shell);

    const w = post.write();
    await seconds(20);
    expect(post.repliesTo(w)).toEqual([]);

    hostAnswers({ ok: true, data: null });
    await seconds(0.1);
    expect(post.repliesTo(w)).toEqual([{ id: w, ok: true, data: null }]);
    post.close();
    shell.unmount();
  });

  it("gives a private write the same 30 s", async () => {
    const shell = await loadShell();
    const post = await mountPost(shell);

    const p = post.writePrivate();
    await seconds(20);
    hostAnswers({ ok: true, data: null });
    await seconds(0.1);
    expect(post.repliesTo(p)).toEqual([{ id: p, ok: true, data: null }]);

    const late = post.writePrivate();
    await seconds(30.1);
    expect(post.repliesTo(late)).toEqual([timedOut]);
    post.close();
    shell.unmount();
  });

  it("is the same for a post mounted through the host channel, as Android mounts", async () => {
    const shell = await loadShell();
    const post = await mountPost(shell, "channel");

    const w = post.write();
    await seconds(20);
    hostAnswers({ ok: true, data: null });
    await seconds(0.1);
    expect(post.repliesTo(w)).toEqual([{ id: w, ok: true, data: null }]);

    const lost = post.write();
    await seconds(29.9);
    expect(post.repliesTo(lost)).toEqual([]);
    await seconds(0.2);
    expect(post.repliesTo(lost)).toEqual([timedOut]);
    post.close();
    shell.unmount();
  });

  it("still gives a read only 5 s", async () => {
    const shell = await loadShell();
    const post = await mountPost(shell);
    // From here the host never answers a read.
    document.removeEventListener(HOST_REQUEST_EVENT, onHostRequest);
    const silentOnReads = (event: Event): void => {
      const { body } = (event as CustomEvent<{ id: string; body: { method: SpiralMethod } }>).detail;
      if (body.method === "state.shared.read") return;
      onHostRequest(event);
    };
    document.addEventListener(HOST_REQUEST_EVENT, silentOnReads);
    try {
      const r = post.read();
      await vi.advanceTimersByTimeAsync(LIMITS.requestTimeoutMs - 100);
      expect(post.repliesTo(r)).toEqual([]);
      await seconds(0.2);
      expect(post.repliesTo(r)).toEqual([timedOut]);
    } finally {
      document.removeEventListener(HOST_REQUEST_EVENT, silentOnReads);
      post.close();
      shell.unmount();
    }
  });

  it("times out at a write's 30 s when the host never answers", async () => {
    const shell = await loadShell();
    const post = await mountPost(shell);

    const w = post.write();
    await seconds(29.9);
    expect(post.repliesTo(w)).toEqual([]);

    await seconds(0.2);
    expect(post.repliesTo(w)).toEqual([timedOut]);
    post.close();
    shell.unmount();
  });

  it("reaches the post as `rejected` at once when the host refuses the write", async () => {
    const shell = await loadShell();
    const post = await mountPost(shell);

    const w = post.write();
    await seconds(0.1);
    hostAnswers({ ok: false, code: "rejected", message: "moves are paused by a security change" });
    await seconds(0.1);

    expect(post.repliesTo(w)).toEqual([
      { id: w, ok: false, code: "rejected", message: "moves are paused by a security change" },
    ]);
    post.close();
    shell.unmount();
  });
});

describe("the in-flight caps", () => {
  // A write holds its slot up to 30 s now. A post that taps (a flush every
  // 300 ms) through 16 s of key claims would fill all 32 slots in about 10 s
  // and have its reads refused too, so writes have a cap of their own, 24,
  // and reads keep the other 8.
  it("keeps the write cap below the in-flight cap", () => {
    expect(LIMITS.maxInFlightWrites).toBe(24);
    expect(LIMITS.maxInFlightWrites).toBeLessThan(LIMITS.maxInFlight);
  });

  it("refuses a 25th slow write as `rejected`, «too many writes in flight», and a read still goes", async () => {
    const shell = await loadShell();
    const post = await mountPost(shell);

    const ids: string[] = [];
    for (let i = 0; i < 25; i += 1) ids.push(post.write());
    await seconds(0.1);
    expect(post.repliesTo(ids.at(-1)!)).toEqual([
      expect.objectContaining({ ok: false, code: "rejected", message: "too many writes in flight" }),
    ]);
    expect(ids.slice(0, -1).flatMap((id) => post.repliesTo(id))).toEqual([]);

    const r = post.read();
    await seconds(0.1);
    expect(post.repliesTo(r)).toEqual([{ id: r, ok: true, data: { state: {}, seq: 0 } }]);
    post.close();
    shell.unmount();
  });

  it("takes writes again once the host has answered the slow ones", async () => {
    const shell = await loadShell();
    const post = await mountPost(shell);

    for (let i = 0; i < 24; i += 1) post.write();
    await seconds(16);
    for (let i = 0; i < 24; i += 1) hostAnswers({ ok: true, data: null });
    await seconds(0.1);

    const w = post.write();
    await seconds(0.1);
    expect(post.repliesTo(w)).toEqual([]);
    hostAnswers({ ok: true, data: null });
    await seconds(0.1);
    expect(post.repliesTo(w)).toEqual([{ id: w, ok: true, data: null }]);
    post.close();
    shell.unmount();
  });

  it("frees a timed-out write's slot once, though the host answers it late", async () => {
    const shell = await loadShell();
    const post = await mountPost(shell);

    const lost = post.write();
    await seconds(30.1);
    expect(post.repliesTo(lost)).toEqual([timedOut]);
    hostAnswers({ ok: true, data: null });
    await seconds(0.1);

    // The write cap is still exactly the cap: write 25 is refused.
    const ids: string[] = [];
    for (let i = 0; i <= 24; i += 1) ids.push(post.write());
    await seconds(0.1);
    expect(post.repliesTo(ids.at(-1)!)).toEqual([expect.objectContaining({ ok: false, code: "rejected", message: "too many writes in flight" })]);
    expect(ids.slice(0, -1).flatMap((id) => post.repliesTo(id))).toEqual([]);
    post.close();
    shell.unmount();
  });
});

describe("the relay's waiter, and pushes the shell no longer reads", () => {
  /** The shell's one relay, caught as `main` builds it. */
  const loadShellAndRelay = async (): Promise<{ shell: ShellUnderTest; relay: HostTransport }> => {
    const created: HostTransport[] = [];
    vi.doMock("./transport", async (importOriginal) => {
      const actual = await importOriginal<typeof import("./transport")>();
      return {
        ...actual,
        createTransport: () => {
          const transport = actual.createTransport();
          created.push(transport);
          return transport;
        },
      };
    });
    try {
      const shell = await loadShell();
      return { shell, relay: created[0]! };
    } finally {
      vi.doUnmock("./transport");
    }
  };

  it("keeps a write's own wait on the relay across an unmount: not restarted, not kept for ever", async () => {
    const { shell, relay } = await loadShellAndRelay();
    let outcome = "pending";
    relay.call("state.shared.write", { op: {} }, true).then(
      () => (outcome = "answered"),
      () => (outcome = "forgotten"),
    );
    await seconds(20);
    const post = await mountPost(shell);
    post.close();
    shell.unmount();

    await vi.advanceTimersByTimeAsync(FORGET_WRITE_WAITER_MS - 20_000 - 20 - 100);
    expect(outcome).toBe("pending");
    await seconds(0.2);
    expect(outcome).toBe("forgotten");
  });

  it("still routes the host's late answer to a write sent before an unmount", async () => {
    const { shell, relay } = await loadShellAndRelay();
    const pending = relay.call("state.shared.write", { op: {} }, true);
    shell.unmount();
    await seconds(40);

    hostAnswers({ ok: true, data: null });
    expect(await pending).toBe('{"ok":true,"data":null}');
  });

  it("changes nothing for a stray `write.asking` or `write.answered`: a write keeps its 30 s, in the shell and the relay", async () => {
    const { shell, relay } = await loadShellAndRelay();
    const post = await mountPost(shell);

    const w = post.write();
    let relayOutcome = "pending";
    relay.call("state.shared.write", { op: {} }, true).then(
      () => (relayOutcome = "answered"),
      () => (relayOutcome = "forgotten"),
    );
    await seconds(3);
    shell.push({ kind: "write.asking" });
    await seconds(26.9);
    expect(post.repliesTo(w)).toEqual([]);
    await seconds(0.2);
    expect(post.repliesTo(w)).toEqual([timedOut]);

    shell.push({ kind: "write.answered" });
    await vi.advanceTimersByTimeAsync(FORGET_WRITE_WAITER_MS - 30_100 - 100);
    expect(relayOutcome).toBe("pending");
    await seconds(0.2);
    expect(relayOutcome).toBe("forgotten");
    post.close();
    shell.unmount();
  });

  it("takes a stray `write.asking` through the host channel or with no app mounted without throwing", async () => {
    const shell = await loadShell();
    expect(() => shell.push({ kind: "write.asking" })).not.toThrow();
    const post = await mountPost(shell);
    document.dispatchEvent(
      new CustomEvent(HOST_CALL_EVENT, { detail: { id: "stray", method: "push", args: JSON.stringify({ kind: "write.asking" }) } }),
    );

    const w = post.write();
    await seconds(30.1);
    expect(post.repliesTo(w)).toEqual([timedOut]);
    post.close();
    shell.unmount();
  });
});
