// @vitest-environment happy-dom

/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

W9 § 8.6, § 8.8 (Android lane I3a). The shell as Android drives it: through
the host channel only, never `__spiralShell` directly. A mount sent as a
`spiral-host-call` reaches the real shell, its `textScale` reaches the
frame's `spiral-init`, and a mount without one (iOS's) carries none. The
post's title names the shell document through the relay too.
*/

import { beforeAll, describe, expect, it } from "vitest";

import { HOST_CALL_EVENT, HOST_RESULT_EVENT, type HostResult } from "./host-channel";
import type { SpiralInit } from "./protocol";

const results: HostResult[] = [];

beforeAll(async () => {
  document.addEventListener(HOST_RESULT_EVENT, (event) => results.push((event as CustomEvent).detail as HostResult));
  await import("./main");
});

const call = (id: string, method: string, args: unknown): void => {
  document.dispatchEvent(new CustomEvent(HOST_CALL_EVENT, { detail: { id, method, args: JSON.stringify(args) } }));
};

/** Mount through the channel, play the frame's load, return its `spiral-init`. */
const mount = async (id: string, extra: Record<string, unknown>): Promise<SpiralInit | undefined> => {
  call(id, "mount", {
    instanceId: `$${id}`,
    documentUrl: "https://a1.b2.spiral-post.invalid/index.html",
    capabilities: [],
    runtimeVersion: "1.3",
    viewerId: "@a:example.org",
    language: "uk",
    ...extra,
  });
  const frame = document.querySelector("iframe");
  if (!frame?.contentWindow) throw new Error("no frame");
  const sent: SpiralInit[] = [];
  frame.contentWindow.postMessage = ((message: SpiralInit) => {
    sent.push(message);
  }) as typeof frame.contentWindow.postMessage;
  frame.dispatchEvent(new Event("load"));
  await new Promise((resolve) => setTimeout(resolve, 20));
  return sent.find((message) => message.kind === "spiral-init");
};

describe("the shell, driven by the host channel", () => {
  it("mounts, and hands the frame the host's text scale", async () => {
    const init = await mount("android", { textScale: 1.3 });
    expect(init?.textScale).toBe(1.3);
    expect(init?.language).toBe("uk");

    call("st", "status", {});
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(results.find((r) => r.id === "st")).toEqual({
      id: "st",
      ok: true,
      value: JSON.stringify({ mounted: true, instanceId: "$android" }),
    });
  });

  it("carries no text scale for a host that sends none", async () => {
    const init = await mount("ios", {});
    expect(init).toBeDefined();
    expect("textScale" in init!).toBe(false);
  });

  it("answers the replaced mount with the word a host checks for", async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    // "android" was replaced by "ios" while it waited for its paint.
    expect(results.find((r) => r.id === "android")).toEqual({ id: "android", ok: false, error: "spiral-mount-abandoned" });
    call("u", "unmount", {});
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(results.find((r) => r.id === "u")?.ok).toBe(true);
  });

  it("names the document after the post's title sent through the relay, and clears it on unmount", async () => {
    await mount("titled", { title: "Chess" });
    expect(document.title).toBe("Chess");

    call("u2", "unmount", {});
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(results.find((r) => r.id === "u2")?.ok).toBe(true);
    expect(document.title).toBe("");
  });
});
