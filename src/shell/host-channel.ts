/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

W9 § 8.6 (Android lane I3a). Driving the shell with DOM events.

iOS drives `window.__spiralShell` with `callAsyncJavaScript`, which binds
arguments and awaits the promise a call returns. Android's WebView has no such
call: `evaluateJavascript` neither binds arguments nor waits for a promise, and
building source text out of a host's arguments is exactly the interpolation
this design never does. So the Android host speaks to the shell the way the
shell speaks to it — through its relay in the isolated world, which turns a
native message into a `spiral-host-call` event on this document and the
`spiral-host-result` it answers into a native message.

Every payload is a string (JSON), so nothing depends on how a `CustomEvent`'s
`detail` crosses between worlds. Arguments are only ever `JSON.parse`d: no
method name or argument reaches anything that evaluates.

Inert on iOS. The app's frame is another document (opaque origin), so it can
reach neither this document nor its events; iOS's relay never dispatches a
call. Only the shell's own page world and the host's relay can.
*/

/** Host -> shell: `{ id, method, args }`, `args` a JSON object or array as a string. */
export const HOST_CALL_EVENT = "spiral-host-call";
/** Shell -> host: `{ id, ok, value }` (`value` JSON as a string) or `{ id, ok: false, error }`. */
export const HOST_RESULT_EVENT = "spiral-host-result";

/** What the channel needs of `window.__spiralShell`. */
export interface DrivenShell {
  mount(request: never): Promise<void>;
  unmount(): void;
  push(message: never): void;
  status(): unknown;
}

export type HostCallMethod = "mount" | "unmount" | "push" | "status" | "layout" | "paint";

const METHODS: readonly HostCallMethod[] = ["mount", "unmount", "push", "status", "layout", "paint"];

/** A host never needs a longer id; a longer one is not a host's. */
const MAX_ID_LENGTH = 128;

/** iOS's `layoutBudget` is 1.5 s; a host asking for more than this is wrong. */
const MAX_LAYOUT_BUDGET_MS = 10_000;

export type HostResult =
  | { readonly id: string; readonly ok: true; readonly value: string }
  | { readonly id: string; readonly ok: false; readonly error: string };

type Args = Record<string, unknown> | unknown[];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A host's arguments: a JSON object or array as a string, nothing else. */
const parseArgs = (raw: unknown): Args | undefined => {
  if (typeof raw !== "string") return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  return typeof parsed === "object" && parsed !== null ? (parsed as Args) : undefined;
};

const twoFrames = (): Promise<void> =>
  new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

/**
 * iOS's `waitForLayout`, the same steps: every frame until the shell's page
 * has the asked size, for at most `budget` ms by the clock, then two more
 * frames for the app inside it to draw. A page that never reaches the size
 * still answers; only a page that answers nothing is wedged (the host's own
 * deadline says so).
 */
const layout = (width: number, height: number, budget: number): Promise<string> =>
  new Promise((done) => {
    const start = performance.now();
    let frames = 0;
    const settled = (): boolean => Math.abs(innerWidth - width) <= 1 && Math.abs(innerHeight - height) <= 1;
    const tick = (): void => {
      frames += 1;
      if (settled() || performance.now() - start > budget) {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => done(`${innerWidth}x${innerHeight} ${settled()} ${frames}`)),
        );
      } else {
        requestAnimationFrame(tick);
      }
    };
    tick();
  });

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** Run one call. Throws or rejects with a message the result carries. */
const run = async (shell: DrivenShell, method: HostCallMethod, args: Args): Promise<unknown> => {
  switch (method) {
    case "mount":
      if (!isRecord(args)) throw new Error("mount takes an object");
      await shell.mount(args as never);
      return null;
    case "unmount":
      shell.unmount();
      return null;
    case "push":
      if (!isRecord(args) || typeof args["kind"] !== "string") throw new Error("push takes a message with a kind");
      shell.push(args as never);
      return null;
    case "status":
      return shell.status();
    case "layout": {
      if (!isRecord(args)) throw new Error("layout takes an object");
      const { width, height, budget } = args;
      if (!finite(width) || !finite(height) || !finite(budget) || budget < 0 || budget > MAX_LAYOUT_BUDGET_MS) {
        throw new Error("layout takes a finite width, height and budget");
      }
      return layout(width, height, budget);
    }
    case "paint":
      await twoFrames();
      return null;
  }
};

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * Listen for host calls on `target` (the shell's document). Returns the
 * function that stops listening. Never throws out of the listener: a call it
 * cannot run is answered with an error, and one without a usable id is
 * dropped, because nobody could match its answer.
 */
export const installHostChannel = (
  shell: () => DrivenShell | undefined,
  target: Document = document,
): (() => void) => {
  const answer = (result: HostResult): void => {
    try {
      target.dispatchEvent(new CustomEvent(HOST_RESULT_EVENT, { detail: result }));
    } catch {
      // Nothing left to tell; the host's own deadline ends its wait.
    }
  };

  const onCall = (event: Event): void => {
    try {
      const detail = (event as CustomEvent).detail as unknown;
      if (!isRecord(detail)) return;
      const id = detail["id"];
      if (typeof id !== "string" || id.length === 0 || id.length > MAX_ID_LENGTH) return;

      const method = detail["method"];
      if (typeof method !== "string" || !METHODS.includes(method as HostCallMethod)) {
        answer({ id, ok: false, error: "unknown method" });
        return;
      }
      const args = parseArgs(detail["args"]);
      if (args === undefined) {
        answer({ id, ok: false, error: "args must be a JSON object or array" });
        return;
      }
      const current = shell();
      if (!current) {
        answer({ id, ok: false, error: "no shell" });
        return;
      }
      run(current, method as HostCallMethod, args).then(
        (value) => {
          let encoded: string;
          try {
            encoded = JSON.stringify(value ?? null) ?? "null";
          } catch (error) {
            answer({ id, ok: false, error: messageOf(error) });
            return;
          }
          answer({ id, ok: true, value: encoded });
        },
        (error: unknown) => answer({ id, ok: false, error: messageOf(error) }),
      );
    } catch {
      // A detail whose getters throw, or anything else odd: nothing to answer.
    }
  };

  target.addEventListener(HOST_CALL_EVENT, onCall);
  return () => target.removeEventListener(HOST_CALL_EVENT, onCall);
};
