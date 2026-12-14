/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

THE WEB PLAYER'S PHONE: the native relay, stood in for.

Loaded into the real shell document BEFORE the shell's own script (see
`scripts/build-web-player.mjs`), so its listener is in place before the
shell's first host call. On the device, a relay in an isolated content world
turns `spiral-host-request` events into native calls; here it turns them into
messages to the player page, which holds the room. Nothing goes to a network:
the page's policy is `connect-src 'none'`, and this file has no reason to try.
*/

import { isPlayerMessage, type FromPhone, type PhoneMount, type ToPhone } from "./protocol.ts";

interface Shell {
  mount(request: PhoneMount): Promise<void>;
  push(message: unknown): void;
}

const shell = (): Shell | undefined => (globalThis as { __spiralShell?: Shell }).__spiralShell;
const toPlayer = (message: FromPhone): void => parent.postMessage(message, "*");

document.addEventListener("spiral-host-request", (event) => {
  const detail = (event as CustomEvent<{ id: string; body: { method: string; args: unknown } }>).detail;
  toPlayer({ spiralPlayer: "call", id: detail.id, method: detail.body.method, args: detail.body.args });
});

const whenShell = async (): Promise<Shell> => {
  for (;;) {
    const found = shell();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
};

// Esc in the post's own frame (`keys.ts`) or in this document goes up to the
// player, which tells the page. Only from a frame this document holds: the
// shell's iframe for the post.
const isOwnFrame = (source: MessageEvent["source"]): boolean =>
  source !== null && [...document.querySelectorAll("iframe")].some((frame) => frame.contentWindow === source);
// Esc, and not the one that ends an IME composition: WebKit sends that one
// after compositionend, with isComposing false but keyCode 229.
const isEscape = (event: KeyboardEvent): boolean => event.key === "Escape" && !event.isComposing && event.keyCode !== 229;
document.addEventListener("keydown", (event) => {
  if (isEscape(event)) toPlayer({ spiralPlayer: "escape" });
});

window.addEventListener("message", (event) => {
  if (isOwnFrame(event.source) && isPlayerMessage(event.data) && event.data.spiralPlayer === "escape") {
    toPlayer({ spiralPlayer: "escape" });
    return;
  }
  if (event.source !== parent || !isPlayerMessage(event.data)) return;
  const message = event.data as ToPhone;
  switch (message.spiralPlayer) {
    case "reply":
      document.dispatchEvent(new CustomEvent("spiral-host-reply", { detail: { id: message.id, payload: message.payload } }));
      return;
    case "push":
      shell()?.push(message.message);
      return;
    case "mode":
      shell()?.push({ kind: "viewport.changed", mode: message.mode });
      return;
    case "mount":
      void (async () => {
        const s = await whenShell();
        try {
          await s.mount(message.request);
          s.push({ kind: "viewport.changed", mode: message.mode });
          toPlayer({ spiralPlayer: "painted" });
        } catch (error) {
          toPlayer({ spiralPlayer: "error", message: String(error) });
        }
      })();
      return;
  }
});

window.addEventListener("error", (event) => toPlayer({ spiralPlayer: "error", message: String(event.message) }));

toPlayer({ spiralPlayer: "phone-ready" });
