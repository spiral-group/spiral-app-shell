/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

A LOCAL ROOM: the native side of a post, stood in for in a browser.

One implementation for both places that play a post with no Matrix behind
it: the catalogue studio (`scripts/catalog-studio.mjs`, the room lives in its
Node server) and the web player (`src/web-player/`, the room lives in the
player page, on the visitor's own machine, and nothing leaves it). It does
what `SpiralAppPostSession` does for a post on the phone: one fold for the
room, in order, a sequence number, `state.changed` to everyone, `by.<someone
else>` refused, the state limit, a full post refused as `full` (the I2 bound),
a private corner per account.

It answers the shell's host calls (`spiral-host-request`), so a post runs on
the REAL shell document and the REAL runtime, unchanged.
*/

import { applyOperation, ownerOf, type SpiralOp, type SpiralState } from "../runtime/v1/sdk/operations.ts";

export interface RoomPerson {
  readonly userId: string;
  readonly displayName: string;
}

/** A host reply, as the shell's transport expects it once stringified. */
export type RoomReply =
  | { readonly ok: true; readonly data: unknown }
  | { readonly ok: false; readonly code: string; readonly message: string };

/** What the room tells the phones without being asked (protocol `SpiralPush`). */
export type RoomPush =
  | { readonly kind: "state.changed"; readonly state: SpiralState; readonly seq: number }
  | { readonly kind: "members.changed"; readonly data: { readonly members: readonly RoomPerson[] } };

export interface RoomHooks {
  /** Deliver a push to every phone, or only to `onlyUserId`'s. */
  push(message: RoomPush, onlyUserId?: string): void;
  /** A post asked for the whole screen on `userId`'s phone. */
  expand?(userId: string): void;
  /** The host's clock. */
  now?(): number;
}

export interface Heard {
  readonly by: string;
  readonly op: SpiralOp;
  readonly summary?: unknown;
}

export interface LocalRoomOptions {
  readonly id: string;
  readonly people: readonly RoomPerson[];
  readonly maxStateBytes?: number;
  /** The most actions a post takes, as every reader keeps (I2). */
  readonly maxActions?: number;
  readonly roomId?: string;
}

/** Every reader keeps a post's first 2,000 actions (`SpiralAppStateReader.maxKnownActions`). */
export const MAX_ACTIONS = 2000;

/** The private corner's limit, as the app's (`state.private.write`). */
const MAX_PRIVATE_BYTES = 8192;

export class LocalRoom {
  readonly id: string;
  state: SpiralState = {};
  seq = 0;
  readonly kept = new Map<string, unknown>();
  readonly heard: Heard[] = [];
  readonly refused: string[] = [];
  people: readonly RoomPerson[];
  maxStateBytes: number;
  /** Writes past this many are refused as `full`. The studio lowers it to show a full post. */
  maxActions: number;
  private readonly roomId: string;
  private readonly hooks: RoomHooks;

  constructor(options: LocalRoomOptions, hooks: RoomHooks) {
    this.id = options.id;
    this.people = options.people;
    this.maxStateBytes = options.maxStateBytes ?? 16384;
    this.maxActions = options.maxActions ?? MAX_ACTIONS;
    this.roomId = options.roomId ?? "!local:spiral.md";
    this.hooks = hooks;
  }

  /** Empty the shared and private state, as a fresh post. */
  reset(): void {
    this.state = {};
    this.seq = 0;
    this.maxActions = MAX_ACTIONS;
    this.kept.clear();
    this.heard.length = 0;
    this.refused.length = 0;
  }

  /** Who is in the room now; every phone hears it. */
  setPeople(people: readonly RoomPerson[]): void {
    this.people = people;
    this.hooks.push({ kind: "members.changed", data: { members: this.people } });
  }

  /**
   * Answer one host call from `userId`'s phone. `who` only names the caller
   * in the refusal log. `args` arrives as the shell sends it: a JSON string.
   */
  call(who: string, userId: string, method: string, rawArgs: unknown): RoomReply {
    const args = (typeof rawArgs === "string" ? safeParse(rawArgs) : rawArgs) as
      | { op?: SpiralOp; summary?: unknown; state?: unknown }
      | null
      | undefined;
    const refuse = (message: string): RoomReply => {
      this.refused.push(`${who}: ${message}`);
      return { ok: false, code: "rejected", message };
    };
    switch (method) {
      case "app.context.read":
        return { ok: true, data: { userId, roomId: this.roomId, postId: `$${this.id}` } };
      case "members.basic.read":
        return { ok: true, data: { members: this.people } };
      case "state.shared.read":
        return { ok: true, data: { state: this.state, seq: this.seq } };
      case "state.private.read":
        return { ok: true, data: { state: this.kept.get(userId) ?? {} } };
      case "state.private.write": {
        const kept = args?.state ?? {};
        if (JSON.stringify(kept).length > MAX_PRIVATE_BYTES) return refuse("privateTooLarge");
        this.kept.set(userId, kept);
        return { ok: true, data: null };
      }
      case "time.read":
        return { ok: true, data: { now: this.hooks.now?.() ?? Date.now(), floor: 0 } };
      case "ui.haptic":
        return { ok: true, data: null };
      case "ui.expand":
        this.hooks.expand?.(userId);
        return { ok: true, data: null };
      case "state.shared.write": {
        const op = args?.op;
        if (!op || typeof op !== "object") return refuse("no operation");
        // A post that holds as many actions as a reader keeps takes no more:
        // its own code, which the post's reader is told (`sdk/full.ts`).
        if (this.seq >= this.maxActions) {
          this.refused.push(`${who}: full`);
          return { ok: false, code: "full", message: `the post holds ${this.maxActions} actions` };
        }
        const owner = ownerOf(op);
        if (owner !== undefined && owner !== userId) return refuse(`by.${owner} belongs to ${owner}`);
        let next: SpiralState;
        try {
          next = applyOperation(this.state, op);
        } catch (error) {
          return refuse(String(error));
        }
        if (JSON.stringify(next).length > this.maxStateBytes) return refuse("stateTooLarge");
        this.state = next;
        this.seq += 1;
        this.heard.push({ by: who, op, summary: args?.summary });
        const state = this.state;
        const seq = this.seq;
        queueMicrotask(() => this.hooks.push({ kind: "state.changed", state, seq }));
        return { ok: true, data: null };
      }
      default:
        return { ok: false, code: "rejected", message: `${method} is not answered here` };
    }
  }
}

const safeParse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};
