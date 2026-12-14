/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

Brief 0066 / ADR-0007. One running app: the iframe, its port, its quotas.

This IS a security boundary. Everything arriving on the port comes from
untrusted generated code, so every message is parsed structurally, checked
against the granted capability set, counted against quotas and timed out.
The native host re-authorises independently — this layer exists to keep
obvious abuse off the bridge, not to be the only gate.

Teardown is the other half of the design: `destroy()` must leave nothing of
this app behind, because the WKWebView it ran in is pooled and the next app
gets the same one (ADR-0007 § 4.5). Removing the iframe drops its whole
JavaScript realm — globals, timers, listeners, module registry. Spike item 9
exists to prove exactly that.
*/

import { checkArguments } from "./arguments";
import {
  LIMITS,
  PROTOCOL_VERSION,
  failure,
  parseRequest,
  isRuntimePainted,
  parseRuntimeError,
  parseRuntimeLog,
  type SpiralInit,
  type SpiralMethod,
  type SpiralPush,
  type SpiralReply,
  WRITES,
} from "./protocol";
import type { HostTransport } from "./transport";

/**
 * Why a mount stopped waiting without drawing.
 *
 * Named rather than anonymous because the host has to tell it apart from an
 * artifact that genuinely failed: a superseded mount is not an error anyone
 * can act on — the app that replaced it is the one that matters.
 */
export const ABANDONED = "spiral-mount-abandoned";

export interface AppRuntimeOptions {
  readonly instanceId: string;
  /** Path the scheme handler serves this artifact's synthesised document from. */
  readonly documentUrl: string;
  readonly capabilities: readonly SpiralMethod[];
  readonly runtimeVersion: string;
  readonly viewerId: string;
  /** The app's language, primary subtag; see `SpiralInit.language`. */
  readonly language?: string;
  /** The host's text scale, if it sends one; see `SpiralInit.textScale`. */
  readonly textScale?: number;
  readonly transport: HostTransport;
  /** Where the iframe is mounted. Owned by the caller. */
  readonly container: HTMLElement;
  readonly onError?: (message: string) => void;
}

/**
 * How long the host may be asked to hold a card over a post.
 *
 * Generous on purpose: it is the time a cold artifact needs to load, compile
 * and render on a slow device, and cutting it short reveals an empty frame —
 * which is the thing being avoided.
 */
const PAINT_TIMEOUT_MS = 5_000;

/**
 * How long the handshake waits for the post's state, counted from the mount.
 *
 * The read runs while the frame's document loads, so a host that already
 * has the state costs nothing. One still reading — a post nobody here has
 * opened, its history on its way — gets this long; after it the frame
 * starts without the state, as it always did, rather than stay blank. On a
 * phone the host's cover stays on the post until its own verdict anyway.
 * Short of the host's mount bound (8 s on iOS) together with the paint
 * timeout, which starts only once the frame has been handed its state.
 */
export const OPENING_STATE_BUDGET_MS = 2_500;

/**
 * The pushes kept for a frame that has no port yet. A kind the shell does not
 * know is dropped there rather than kept: it could only grow the buffer, and
 * after the handshake it reaches the post, which ignores it.
 */
const EARLY_PUSH_KINDS: readonly string[] = ["viewport.changed", "teardown"];

/**
 * How many pushes a frame that has no port yet keeps, the oldest dropped
 * first. A frame loads in well under a second, so a few viewport changes are
 * all a host has reason to send meanwhile; this only bounds one that sends
 * more.
 */
export const EARLY_PUSHES_MAX = 8;

/** What `spiral-init` carries of the post's state (see `SpiralInit`). */
type OpeningState = Pick<SpiralInit, "sharedState" | "privateState" | "members" | "time">;

export class AppRuntime {
  private iframe: HTMLIFrameElement | undefined;
  private port: MessagePort | undefined;
  /** The app's requests waiting for the host. */
  private inFlight = 0;
  /** Of `inFlight`, the writes: capped below it, so reads keep room. */
  private inFlightWrites = 0;
  private destroyed = false;
  private sawRuntimeBoot = false;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  /** The post's state as the host answered it, asked for at mount. */
  private opening: Promise<OpeningState> = Promise.resolve({});
  /**
   * What the host pushed before the frame had its port: delivered after
   * `spiral-init`, in order. Dropped, an expanded post laid itself out as a
   * row, because its `viewport.changed` came while the frame was loading.
   * Not a state or a roster: the handshake and the SDK's first read carry
   * newer ones, and an older push the SDK adopted would step the post back.
   * Only the kinds in `EARLY_PUSH_KINDS`, at most `EARLY_PUSHES_MAX` of
   * them, the oldest dropped first.
   */
  private early: SpiralPush[] = [];

  /**
   * Resolves when the app has drawn, or when waiting stops being reasonable.
   *
   * The host covers a post with a card until this settles, so it must ALWAYS
   * settle: an artifact that never reports is late, not invisible. That is the
   * whole reason the timeout is here rather than in Swift — the promise is the
   * contract, so the promise carries the escape hatch.
   */
  readonly painted: Promise<void>;
  private reportPainted: () => void = () => {};
  private abandonPainted: (reason: Error) => void = () => {};

  private constructor(private readonly options: AppRuntimeOptions) {
    this.painted = new Promise((resolve, reject) => {
      this.reportPainted = resolve;
      this.abandonPainted = reject;
    });

    // Marks the promise as handled so an app that is torn down before anyone
    // awaits it does not surface as an unhandled rejection — which the console
    // relay would report to the host as an error in an app that did nothing
    // wrong. Awaiters attached later still receive the rejection.
    this.painted.catch(() => {});
  }

  static start(options: AppRuntimeOptions): AppRuntime {
    const runtime = new AppRuntime(options);
    runtime.mount();
    return runtime;
  }

  private mount(): void {
    const iframe = document.createElement("iframe");

    // `allow-scripts` WITHOUT `allow-same-origin`: the frame gets an opaque
    // origin whatever its URL is, which is what actually removes
    // localStorage, IndexedDB, cookies and any reach into this document.
    // Adding `allow-same-origin` here would defeat the entire design.
    iframe.setAttribute("sandbox", "allow-scripts");
    iframe.setAttribute("referrerpolicy", "no-referrer");
    iframe.setAttribute("title", "Spiral app");
    iframe.style.cssText =
      "border:0;width:100%;height:100%;display:block;background:transparent";
    iframe.src = this.options.documentUrl;

    // Asked BEFORE the frame exists, so the host's read runs while the
    // document loads, and the handshake usually finds the answer waiting.
    this.opening = this.readOpeningState();

    iframe.addEventListener("load", () => void this.handshake(iframe), { once: true });
    iframe.addEventListener("error", () =>
      this.options.onError?.("the artifact frame failed to load"),
    );

    window.addEventListener("message", this.onBootMessage);

    this.options.container.appendChild(iframe);
    this.iframe = iframe;

    // The shell's console reaches the native log; the frame's does not, so
    // these three lines are the only visibility into whether an app started
    // at all. They cost nothing and have already paid for themselves once.
    console.info("[spiral-shell] frame appended for", this.options.instanceId);
  }

  /**
   * The frame says its runtime module evaluated — or that it died trying.
   *
   * Boot is distinct from the frame's `load`: a module that throws while
   * evaluating still lets `load` fire, so without this the shell cannot tell
   * a broken runtime from a missed handshake.
   *
   * Errors arrive here too, because the ones raised BEFORE the handshake have
   * no port to travel on and the window is their only way out.
   */
  private onBootMessage = (event: MessageEvent): void => {
    const data = event.data as { kind?: string } | undefined;

    const runtimeError = parseRuntimeError(data);
    if (runtimeError) {
      this.options.onError?.(`[${runtimeError.stage}] ${runtimeError.message}`);
      return;
    }

    if (isRuntimePainted(data)) {
      this.reportPainted();
      return;
    }

    if (data?.kind !== "runtime-boot") return;
    console.info("[spiral-shell] runtime booted in the frame");
    this.sawRuntimeBoot = true;
  };

  /**
   * The post's state, from the host, for the handshake to carry.
   *
   * The same reads the SDK makes, answered by the same host code, so the
   * host's rules hold unchanged: a state it cannot vouch for is refused and
   * not carried. Each read stands alone: one the host answered in time goes
   * even if the other did not. Nothing here throws; a read that fails or is
   * late is simply absent, and the post reads it itself as before.
   */
  private readOpeningState(): Promise<OpeningState> {
    let budget: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<undefined>((resolve) => {
      budget = setTimeout(() => {
        if (budget !== undefined) this.timers.delete(budget);
        resolve(undefined);
      }, OPENING_STATE_BUDGET_MS);
      this.timers.add(budget);
    });

    const ask = async (method: SpiralMethod): Promise<unknown> => {
      if (!this.options.capabilities.includes(method)) return undefined;
      try {
        const raw = await this.withTimeout(this.options.transport.call(method, null, false));
        const reply = this.decodeHostReply("opening", raw);
        return reply.ok && reply.data !== null ? reply.data : undefined;
      } catch {
        return undefined;
      }
    };
    const inTime = (asking: Promise<unknown>): Promise<unknown> => Promise.race([asking, late]);
    // The clock is stamped with this machine's clock the moment it answers,
    // not when the handshake goes: the frame turns the pair into an offset.
    const clock = ask("time.read").then((data) =>
      typeof data === "object" && data !== null && !Array.isArray(data) ? { ...data, at: Date.now() } : undefined,
    );
    // The roster never holds the handshake: it goes only if its answer is
    // already in when the state, the private corner and the clock are, and
    // otherwise the post reads it itself, as it always did. A host that has
    // to build or fetch it must not cost the state its first paint.
    let roster: unknown;
    void ask("members.basic.read").then((data) => {
      roster = data;
    });

    return Promise.all([
      inTime(ask("state.shared.read")),
      inTime(ask("state.private.read")),
      inTime(clock),
    ]).then(([shared, kept, time]) => {
      if (budget !== undefined) {
        clearTimeout(budget);
        this.timers.delete(budget);
      }
      return {
        ...(shared !== undefined ? { sharedState: shared } : {}),
        ...(kept !== undefined ? { privateState: kept } : {}),
        ...(roster !== undefined ? { members: roster } : {}),
        ...(time !== undefined ? { time } : {}),
      };
    });
  }

  private async handshake(iframe: HTMLIFrameElement): Promise<void> {
    if (this.destroyed) return;
    // Hands the frame its state with the port, so its first render has it.
    const opening = await this.opening;
    if (this.destroyed) return;
    console.info(
      "[spiral-shell] frame loaded, sending spiral-init",
      opening.sharedState === undefined ? "without the state" : "with the state",
    );

    const channel = new MessageChannel();
    this.port = channel.port1;
    this.port.onmessage = (event) => void this.onAppMessage(event.data);
    this.port.start();

    const init: SpiralInit = {
      kind: "spiral-init",
      protocol: PROTOCOL_VERSION,
      instanceId: this.options.instanceId,
      capabilities: this.options.capabilities,
      runtimeVersion: this.options.runtimeVersion,
      viewerId: this.options.viewerId,
      ...(this.options.language ? { language: this.options.language } : {}),
      ...(typeof this.options.textScale === "number" ? { textScale: this.options.textScale } : {}),
      ...opening,
    };

    // `"*"` is correct and unavoidable: the frame's origin is opaque, so
    // there is no specific origin to target. Handing over port2 is what
    // makes this the app's ONLY channel out.
    iframe.contentWindow?.postMessage(init, "*", [channel.port2]);
    // What came while the frame loaded, after the handshake and in order: it
    // waits in the port until the frame starts it.
    for (const message of this.early) this.port.postMessage(message);
    this.early = [];

    // Waiting for a paint cannot be waiting for ever: the host covers the post
    // until this settles, and an app that never reports should arrive late
    // rather than never arrive at all.
    const paintCheck = setTimeout(() => {
      this.timers.delete(paintCheck);
      this.reportPainted();
    }, PAINT_TIMEOUT_MS);
    this.timers.add(paintCheck);

    // If the module never evaluated, nothing will ever answer. Say so
    // rather than leaving the host to guess from a blank frame.
    const bootCheck = setTimeout(() => {
      this.timers.delete(bootCheck);
      if (!this.sawRuntimeBoot && !this.destroyed) {
        this.options.onError?.("the runtime module never evaluated in the frame");
      }
    }, 3_000);
    this.timers.add(bootCheck);
  }

  private async onAppMessage(raw: unknown): Promise<void> {
    if (this.destroyed || !this.port) return;

    // A fatal error from the bootstrap, not a request. Checked first
    // because the frame is opaque to us: this is the only way we learn that
    // an artifact failed to start.
    const runtimeError = parseRuntimeError(raw);
    if (runtimeError) {
      this.options.onError?.(`[${runtimeError.stage}] ${runtimeError.message}`);
      return;
    }

    const line = parseRuntimeLog(raw);
    if (line) {
      // The app's own words, on the shell's console so the host can see
      // them. Prefixed so a reader can tell the app from the shell.
      (line.level === "error" ? console.error : line.level === "warn" ? console.warn : console.info)(
        "[spiral-app]",
        line.message,
      );
      return;
    }

    if (isRuntimePainted(raw)) {
      this.reportPainted();
      return;
    }

    const parsed = parseRequest(raw);
    if ("error" in parsed) {
      // No id to correlate, so there is nobody to answer. Surface it for the
      // spike log and drop it.
      this.options.onError?.(`malformed request: ${parsed.error}`);
      return;
    }

    if (!this.options.capabilities.includes(parsed.method)) {
      this.reply(failure(parsed.id, "rejected", `capability not granted: ${parsed.method}`));
      return;
    }

    let encoded: string;
    try {
      encoded = JSON.stringify(parsed.args ?? null);
    } catch {
      this.reply(failure(parsed.id, "rejected", "arguments are not serialisable"));
      return;
    }
    if (encoded.length > LIMITS.maxRequestBytes) {
      this.reply(failure(parsed.id, "rejected", "request exceeds size limit"));
      return;
    }

    const write = WRITES.includes(parsed.method);
    if (write && this.inFlightWrites >= LIMITS.maxInFlightWrites) {
      // A write holds its slot up to `writeTimeoutMs`: slow sends must not
      // take the slots a post's reads need.
      this.reply(failure(parsed.id, "rejected", "too many writes in flight"));
      return;
    } else if (this.inFlight >= LIMITS.maxInFlight) {
      this.reply(failure(parsed.id, "rejected", "too many requests in flight"));
      return;
    }

    // Deliberately AFTER the limits. The cheap questions — is it too big, is
    // there room for it — must be answered first, both because inspecting a
    // huge message is itself the work we are refusing, and because a message
    // refused for its shape would otherwise mask whether the size limit works
    // at all.
    //
    // Before the round trip, though, not instead of the host's own check:
    // refusing here costs a message, refusing natively costs a process hop
    // into the code that writes to a room.
    const badArguments = checkArguments(parsed.method, parsed.args);
    if (badArguments) {
      this.reply(failure(parsed.id, "rejected", badArguments));
      return;
    }

    try {
      // Counted (`inFlight`, and `inFlightWrites` for a write) from here
      // until it is answered or given up on.
      const rawReply = await this.withTimeout(
        this.options.transport.call(parsed.method, parsed.args, parsed.userActivation),
        write,
        true,
      );
      this.reply(this.decodeHostReply(parsed.id, rawReply));
    } catch (error) {
      const message = error instanceof Error ? error.message : "host call failed";
      this.reply(failure(parsed.id, "unavailable", message));
    }
  }

  /**
   * The host's reply is a JSON string in the retired call bridge's envelope
   * shape. A reply we cannot parse is reported as `unavailable` rather than
   * passed through: the app must never see half-decoded host output.
   */
  private decodeHostReply(id: string, rawReply: string): SpiralReply {
    try {
      const parsed = JSON.parse(rawReply) as Record<string, unknown>;
      if (parsed["ok"] === true) {
        return { id, ok: true, data: parsed["data"] ?? null };
      }
      const code = parsed["code"];
      const message = parsed["message"];
      return failure(
        id,
        code === "conflict" || code === "gone" || code === "rejected" || code === "full" ? code : "unavailable",
        typeof message === "string" ? message : "host refused the request",
      );
    } catch {
      return failure(id, "unavailable", "host reply was not valid JSON");
    }
  }

  /**
   * The host's answer, or `unavailable` once it is late.
   *
   * Late is `LIMITS.requestTimeoutMs`, or `LIMITS.writeTimeoutMs` for a
   * write: the host answers a write only once the send returns, encryption
   * and key claims included. A write the host refuses (a security change in
   * the room among them) is answered `rejected` at once, like any refusal.
   *
   * `counted` is an app's request: it holds a slot, `inFlight` (and, for a
   * write, `inFlightWrites`), until it is answered or given up on.
   */
  private withTimeout<T>(promise: Promise<T>, write = false, counted = false): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      let finished = false;
      const count = (delta: number): void => {
        if (!counted) return;
        this.inFlight += delta;
        if (write) this.inFlightWrites += delta;
      };
      /** Answered or given up on, once: frees its slot. False if it already was. */
      const finish = (): boolean => {
        if (finished) return false;
        finished = true;
        clearTimeout(timer);
        this.timers.delete(timer);
        count(-1);
        return true;
      };

      count(1);
      const timer = setTimeout(
        () => {
          if (finish()) reject(new Error("host did not answer in time"));
        },
        write ? LIMITS.writeTimeoutMs : LIMITS.requestTimeoutMs,
      );
      this.timers.add(timer);

      promise.then(
        (value) => {
          if (finish()) resolve(value);
        },
        (error: unknown) => {
          if (finish()) reject(error instanceof Error ? error : new Error(String(error)));
        },
      );
    });
  }

  private reply(reply: SpiralReply): void {
    if (this.destroyed) return;
    this.port?.postMessage(reply);
  }

  /** Unsolicited shell -> app message (state changed, teardown warning). */
  push(message: SpiralPush): void {
    if (this.destroyed) return;
    if (this.port === undefined) {
      if (!EARLY_PUSH_KINDS.includes(message.kind)) return;
      this.early.push(message);
      if (this.early.length > EARLY_PUSHES_MAX) this.early.shift();
      return;
    }
    this.port.postMessage(message);
  }

  /**
   * Remove the app completely. Dropping the iframe discards its realm, which
   * is what makes the WKWebView safe to reuse for a different, equally
   * untrusted app.
   */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    window.removeEventListener("message", this.onBootMessage);

    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.early = [];

    // SETTLE THE PROMISE. The timers just cleared are the escape hatch that
    // `painted` promises to carry, so clearing them without settling leaves a
    // caller waiting for a paint that can no longer happen. Measured on a
    // simulator: 411 mounts, 356 painted, 20 failed — and 35 that returned
    // NOTHING, each one a suspended task on the native side and a post that
    // kept its card for ever, with no error anywhere to say so.
    //
    // Rejecting rather than resolving, because a destroyed app has not drawn:
    // resolving would tell the host to lift the card off an empty frame.
    this.abandonPainted(new Error(ABANDONED));

    if (this.port) {
      this.port.onmessage = null;
      this.port.close();
      this.port = undefined;
    }

    this.iframe?.remove();
    this.iframe = undefined;
  }

  get isDestroyed(): boolean {
    return this.destroyed;
  }
}
