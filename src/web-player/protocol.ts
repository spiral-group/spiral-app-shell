/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

What the web player's page and its phones say to each other.

Each phone is the REAL shell document (`dist/shell.html`, as the app ships
it) with one more script, `phone.ts`, standing where the native relay stands
on the device: it answers the shell's `spiral-host-request` events by asking
the player page, which holds the room. Both sides are frames with opaque
origins (the player is in a sandboxed iframe), so `postMessage` with "*" is
the only channel, and each side checks the message's `source` window instead.
*/

import type { RoomPush } from "../studio/room.ts";

/** The shell's mount request (`src/shell/main.ts`). */
export interface PhoneMount {
  readonly instanceId: string;
  readonly documentUrl: string;
  readonly capabilities: readonly string[];
  readonly runtimeVersion: string;
  readonly viewerId: string;
  readonly language: string;
}

export type ToPhone =
  | { readonly spiralPlayer: "mount"; readonly request: PhoneMount; readonly mode: "row" | "expanded" }
  | { readonly spiralPlayer: "reply"; readonly id: string; readonly payload: string }
  | { readonly spiralPlayer: "push"; readonly message: RoomPush }
  | { readonly spiralPlayer: "mode"; readonly mode: "row" | "expanded" };

export type FromPhone =
  | { readonly spiralPlayer: "phone-ready" }
  | { readonly spiralPlayer: "call"; readonly id: string; readonly method: string; readonly args: unknown }
  | { readonly spiralPlayer: "painted" }
  | { readonly spiralPlayer: "error"; readonly message: string }
  /** Esc pressed in the phone, or in its post (`keys.ts` relays it from there). */
  | { readonly spiralPlayer: "escape" };

export const isPlayerMessage = (data: unknown): data is { spiralPlayer: string } =>
  typeof data === "object" && data !== null && typeof (data as { spiralPlayer?: unknown }).spiralPlayer === "string";

/**
 * What the player tells the page that embeds it: the landing waits for
 * `ready`, and closes the dialog the player sits in on `escape`. A sandboxed
 * frame keeps its own keys, so Esc pressed anywhere inside the player, its
 * phones or their posts never reaches the page; the player reports it.
 */
export interface ToHostPage {
  readonly kind: "spiral-player";
  readonly event: "ready" | "failed" | "escape";
  readonly post: string;
}
