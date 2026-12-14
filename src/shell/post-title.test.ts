/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

A post's page root is named after the post (1.0.4 plan, Android's TalkBack
walk 2026-12-09). A screen reader reads the shell document's title as the
root of the web view, and it used to read the shell's own name for every post.

The host sends the post's title with the mount; the shell names its document
after it while the post is mounted, and names it nothing otherwise: before a
mount, after an unmount, and for a post that has no title. Never the shell's
own name. The title is capped at 200 code points: a screen reader reads a
root's name, not a page, and a surrogate pair is never split.

@vitest-environment happy-dom
*/

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RUNTIME_PAINTED } from "./protocol";

interface ShellUnderTest {
  mount(request: Record<string, unknown>): Promise<void>;
  unmount(): void;
}

const request = (instanceId: string, title?: unknown): Record<string, unknown> => ({
  instanceId,
  documentUrl: "spiral-app://a-test/index.html",
  capabilities: [],
  runtimeVersion: "1",
  viewerId: "@viewer:example.org",
  ...(title === undefined ? {} : { title }),
});

const loadShell = async (beforeMain?: (runtime: typeof import("./runtime")) => void): Promise<ShellUnderTest> => {
  document.body.innerHTML = "";
  vi.resetModules();
  // The shell imports this same fresh copy, so a spy set here is the one it calls.
  beforeMain?.(await import("./runtime"));
  await import("./main");
  return (window as unknown as { __spiralShell: ShellUnderTest }).__spiralShell;
};

const reportPainted = (): void => {
  window.dispatchEvent(new MessageEvent("message", { data: { kind: RUNTIME_PAINTED } }));
};

describe("the shell document's title", () => {
  beforeEach(() => {
    document.title = "Spiral App Shell";
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("is empty before anything is mounted", async () => {
    await loadShell();
    expect(document.title).toBe("");
  });

  it("is the post's title while it is mounted, and empty after unmount", async () => {
    const shell = await loadShell();
    const mounted = shell.mount(request("a", "Tic-tac-toe"));
    expect(document.title).toBe("Tic-tac-toe");
    reportPainted();
    await mounted;
    expect(document.title).toBe("Tic-tac-toe");

    shell.unmount();
    expect(document.title).toBe("");
  });

  it("follows the newer post when a mount replaces another", async () => {
    const shell = await loadShell();
    const first = shell.mount(request("first", "Chess"));
    const second = shell.mount(request("second", "Poll"));
    reportPainted();
    await expect(first).rejects.toThrow();
    await second;
    expect(document.title).toBe("Poll");
  });

  it("is empty, not the shell's name, for a post without a title", async () => {
    const shell = await loadShell();
    const titled = shell.mount(request("a", "Chess"));
    const untitled = shell.mount(request("b"));
    reportPainted();
    await expect(titled).rejects.toThrow();
    await untitled;
    expect(document.title).toBe("");

    const odd = shell.mount(request("c", 42));
    reportPainted();
    await odd;
    expect(document.title).toBe("");
  });

  it("is empty for an empty title", async () => {
    const shell = await loadShell();
    const titled = shell.mount(request("a", "Chess"));
    const empty = shell.mount(request("b", ""));
    reportPainted();
    await expect(titled).rejects.toThrow();
    await empty;
    expect(document.title).toBe("");
  });

  it("is cleared by an unmount while the mount is still starting", async () => {
    const shell = await loadShell();
    const mounted = shell.mount(request("a", "Chess"));
    expect(document.title).toBe("Chess");

    shell.unmount();
    expect(document.title).toBe("");
    await expect(mounted).rejects.toThrow();
    expect(document.title).toBe("");
  });

  it("keeps the post's title after a mount that failed on its own, until the host unmounts", async () => {
    // Not replaced, not unmounted: the frame could not be started. The host
    // shows the post's error card and unmounts; until then the document is
    // still named after the post it was given.
    const shell = await loadShell((runtime) => {
      vi.spyOn(runtime.AppRuntime, "start").mockImplementation(() => {
        throw new Error("the frame could not be started");
      });
    });
    await expect(shell.mount(request("a", "Chess"))).rejects.toThrow("the frame could not be started");
    expect(document.title).toBe("Chess");

    shell.unmount();
    expect(document.title).toBe("");
  });

  it("caps a long title at 200 code points", async () => {
    const shell = await loadShell();
    const long = shell.mount(request("a", "x".repeat(10_000)));
    expect(document.title).toBe("x".repeat(200));
    reportPainted();
    await long;
    expect(document.title).toBe("x".repeat(200));
  });

  it("counts the cap in code points, never splitting a surrogate pair", async () => {
    const shell = await loadShell();
    const emoji = shell.mount(request("a", "a" + "😀".repeat(300)));
    reportPainted();
    await emoji;
    expect(document.title).toBe("a" + "😀".repeat(199));
    expect(Array.from(document.title)).toHaveLength(200);
  });
});
