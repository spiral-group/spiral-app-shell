// @vitest-environment happy-dom
/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

A full post says so (plan item for 1.0.4): one notice from the runtime, on
every write refused with `full`, whatever the post does with the refusal.
*/
import { afterEach, describe, expect, it, vi } from "vitest";

import { fullNote } from "./full";
import { createSharedState } from "./state";
import type { SpiralRequest } from "../../../shell/protocol";

/** What a person sees. */
const pill = (): HTMLElement | null => document.getElementById("spiral-full-note");
/** What VoiceOver hears. */
const region = (): HTMLElement | null => document.getElementById("spiral-full-status");

let channel: MessageChannel | undefined;

/** A store whose host answers every write with `code`, the post's language `uk`. */
const refusingHost = async (code: string) => {
  (globalThis as { __spiralInit?: unknown }).__spiralInit = { language: "uk" };
  channel = new MessageChannel();
  const host = channel.port2;
  host.onmessage = (event: MessageEvent) => {
    const request = event.data as SpiralRequest;
    if (request.method === "state.shared.read") host.postMessage({ id: request.id, ok: true, data: { state: { n: 1 }, seq: 1 } });
    if (request.method === "state.shared.write") host.postMessage({ id: request.id, ok: false, code, message: "the post holds 2000 actions" });
  };
  const store = createSharedState(channel.port1, ["state.shared.read", "state.shared.write"], { coalesceMs: 0 });
  channel.port1.start();
  store.subscribe(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 10));
  return store;
};

afterEach(() => {
  pill()?.remove();
  region()?.remove();
  document.body.innerHTML = "";
  channel?.port1.close();
  channel?.port2.close();
  channel = undefined;
  delete (globalThis as { __spiralInit?: unknown }).__spiralInit;
  vi.useRealTimers();
});

/** Long enough for the notice's text, which is set a moment after the region changes. */
const announced = () => new Promise((resolve) => setTimeout(resolve, 200));

describe("a full post", () => {
  it("is said in the reader's language, a region after it included, and in English for a language the runtime does not know", () => {
    expect(fullNote("uk")).toBe("Цей пост заповнений");
    expect(fullNote("uk-UA")).toBe("Цей пост заповнений");
    expect(fullNote("RU-ru")).toBe("Этот пост заполнен");
    expect(fullNote("en")).toBe("This post is full");
    expect(fullNote("de")).toBe(fullNote("en"));
  });

  it("keeps an empty live region in the post from the start, so VoiceOver hears the notice when it comes", async () => {
    await refusingHost("full");

    expect(region()?.getAttribute("role")).toBe("status");
    expect(region()?.textContent).toBe("");
    expect(pill()).toBeNull();
  });

  it("shows the runtime's notice on a write refused with `full`, even when the post caught the refusal", async () => {
    const store = await refusingHost("full");

    const code = await store.apply({ incr: { path: "n", by: 1 } }).then(
      () => undefined,
      (error: { code?: unknown }) => error.code,
    );

    expect(code).toBe("full");
    expect(store.snapshot()).toEqual({ n: 1 });
    // Seen at once, whole: the pill is never drawn empty.
    expect(pill()?.textContent).toBe("Цей пост заповнений");
    expect(pill()?.getAttribute("aria-hidden")).toBe("true");
    // It takes no touch: the post under it still plays.
    expect(pill()?.style.pointerEvents).toBe("none");
    await announced();
    expect(region()?.textContent).toBe("Цей пост заповнений");
  });

  it("never empties the pill on a second refusal while it shows, and says it again to VoiceOver", async () => {
    const store = await refusingHost("full");
    await store.apply({ incr: { path: "n", by: 1 } }).catch(() => undefined);
    await announced();
    const first = pill();

    const seen: string[] = [];
    const watch = new MutationObserver(() => seen.push(pill()?.textContent ?? "<gone>"));
    watch.observe(document.body, { subtree: true, childList: true, characterData: true });
    await store.apply({ incr: { path: "n", by: 1 } }).catch(() => undefined);
    expect(region()?.textContent).toBe("");
    await announced();
    watch.disconnect();

    expect(pill()).toBe(first);
    expect(seen.every((text) => text === "Цей пост заповнений")).toBe(true);
    expect(region()?.textContent).toBe("Цей пост заповнений");
    expect(document.querySelectorAll("#spiral-full-note")).toHaveLength(1);
  });

  it("goes by itself, and leaves the empty region behind", async () => {
    const store = await refusingHost("full");
    vi.useFakeTimers();

    await store.apply({ incr: { path: "n", by: 1 } }).catch(() => undefined);
    vi.advanceTimersByTime(300);
    expect(region()?.textContent).toBe("Цей пост заповнений");

    vi.advanceTimersByTime(5000);
    expect(pill()).toBeNull();
    expect(region()?.textContent).toBe("");
    expect(region()?.getAttribute("role")).toBe("status");
  });

  it("says nothing for any other refusal", async () => {
    const store = await refusingHost("rejected");

    await store.apply({ incr: { path: "n", by: 1 } }).catch(() => undefined);
    await announced();

    expect(pill()).toBeNull();
    expect(region()?.textContent ?? "").toBe("");
  });

  it("is drawn in the scene's own colours: its accent, and the ink drawn on it", async () => {
    const scene = document.createElement("div");
    scene.className = "s-root s-scene";
    scene.style.setProperty("--s-accent", "#ffcc00");
    scene.style.setProperty("--s-on-accent", "#1a1400");
    document.body.append(scene);
    const store = await refusingHost("full");

    await store.apply({ incr: { path: "n", by: 1 } }).catch(() => undefined);
    await announced();

    expect(pill()?.style.background).toContain("#ffcc00");
    expect(pill()?.style.color).toContain("#1a1400");
  });
});
