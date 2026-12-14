# spiral-app-shell

Trusted shell and runtime for **Spiral Interactive Posts** — Brief 0066,
ADR-0007.

An Interactive Post is a message whose content is a vibe-coded React
mini-app. The generated code is untrusted. This repository is everything that
stands between it and the device: the trusted document that owns the native
bridge, the sandboxed frame the app runs in, and the runtime (React, the SDK,
the UI Kit, the transpiler) that ships in the client release rather than in
every artifact.

Our own code, not a fork.

## Layout

```
src/shell/           the TRUSTED document: bridge, pool, quotas, teardown
src/runtime/v1/      what the SANDBOXED frame loads: harden, link (the import
                     allow-list), bootstrap, compile (JSX, loaded only for a
                     post that arrives as source), React entry, `platform` (viewport, language, haptics, sound),
                     `measure` (the layout ruler), `mock` (a host for tests)
src/runtime/v1/sdk/  `@spiral/sdk` — shared state, optimistic apply, summary,
                     hooks (useSeats, useLeaderboard, useChanged, useSealed …)
src/runtime/v1/ui-kit/  `@spiral/ui` — Scene, the controls, Board, Leaderboard, kit.css
src/runtime/v1/play/ `@spiral/play` — useFrame, fitCanvas, strokePath, sounds
src/artifact/        the module an artifact is compiled into
src/studio/          `LocalRoom`: the native side of a post, stood in for in a
                     browser — the studio's room and the web player's
src/web-player/      the web player ("Try it"): a catalogue
                     post in a browser, nothing sent; Spark, its rule-based
                     second player
src/conformance/     the SDK conformance harness
src/lab/, src/motion/  the device lab pages (layout, scenes)
src/probe/, src/counter/  the Brief 0066 spike's hostile artifact and the
                     step 5.1 counter — never shipped
catalog/             the 47 catalogue templates (`*.jsx`) + `index.json`
scripts/             catalog-pack (→ ../matrix-agent-platform/deploy/config/catalog),
                     check-capabilities, ruler, tokens
src/shell/host-channel.ts  a host drives the shell by DOM events (Android has no
                     `callAsyncJavaScript`); inert on iOS
src/host/            tests of the host scripts: equal to iOS's, in Blink, the relay
ios/                 SwiftPM package: `SpiralAppShell` carries dist/ without the
                     packed artifacts; `SpiralAppTestArtifacts` carries them for
                     test targets only, so no app bundle ships them
android/             what Android's host reads besides `ios/Sources/dist`: the
                     page-world guards and its relay (android/README.md)
```

## Commands

| Command | What it does |
|---|---|
| `pnpm build` | typecheck, build the runtime, build artifacts, pack them |
| `pnpm build:ios` | build, then refresh `ios/Sources/dist` and `ios/Sources/SpiralAppTestArtifacts/artifacts` (commit the result) |
| `pnpm test` | `check-capabilities` (the SDK's exports held equal to the orchestrator's) + every vitest suite — transpile, SDK, fold, pipeline, the catalogue test |
| `pnpm lint:types` | `tsc --noEmit` |
| `pnpm verify:layout` | the WebKit layout ruler over the corpus (108 cases) |
| `pnpm verify:host` | the page-world guards in `android/assets/spiral-shell/host/guards`, run in headless Chromium (Blink, Android's engine) |
| `pnpm verify:play` | build (with the ruler, `SPIRAL_RULER=1`), pack, and play every catalogue item through in a simulated room: each person a WebKit page with the real shell and frame, one table per item |
| `pnpm catalog:pack` | measure every template in three languages, at the default and the largest text size, compile it, draw its card's still, and pack the catalogue into the platform's `deploy/config/catalog` |
| `pnpm build:web-player` | the web player: the shipped shell and runtime (`ios/Sources/dist`) and the packed catalogue, into `../spiral-site/public/play`, which the landing serves at `/play/` |
| `pnpm web-player:serve` | serve a built player the way Caddy does, for a look in a browser |

The published repository leaves out Spiral's generator harness (`eval/`:
the layout corpus, the catalogue test and recorded model outputs) and the
scripts that drive Spiral's closed backend prompts. `pnpm build` and
`pnpm build:ios` need neither. `pnpm test`, `pnpm verify:layout`,
`pnpm verify:play` and `pnpm catalog:pack` read `eval/` or the closed
backend, so they do not run from the published tree.

`ios/Sources/dist` (and the test artifacts beside it) is generated **and
committed**, so an iOS build works from a fresh clone with no Node toolchain — the same arrangement
`compound-design-tokens` and the retired `element-call-swift` wrapper used.
Never hand-edit it: run `pnpm build:ios` and commit the result. The root
`dist/` is intermediate and ignored.

## How an app actually runs

```
WKURLSchemeHandler  spiral-app://
  /shell/index.html        → real file (ours)
  /runtime/v1/*.js         → real files (ours, shipped in the release)
  /a-<digest>/index.html   → SYNTHESISED by the host, with CSP; the module,
                             digest-verified, is embedded in it as JSON
  /a-<digest>/app.jsx      → the module's text, digest-verified
  anything else            → refused

shell (trusted)
  └── iframe sandbox="allow-scripts"   ← opaque origin, no same-origin
        └── bootstrap: harden → take MessagePort + the post's state → read the module
              → (source only: import /runtime/v1/compile.js → sucrase)
              → link: check and rewrite every import → import(blob:) → mount
```

A catalogue template arrives compiled (`catalog:pack`); a
post the agent wrote arrives as source. Either way the frame links it, and
the allow-list holds for both.

The app's only channel out is one `MessagePort` to the shell. It never sees
`window.webkit`, credentials, storage or the network.

### The handshake (`spiral-init`), and what a host must answer

The shell sends the frame one `spiral-init` with the port (`SpiralInit` in
`src/shell/protocol.ts`):

| Field | What it is |
|---|---|
| `protocol`, `instanceId`, `runtimeVersion` | from the mount request |
| `capabilities` | what the post was granted; the SDK refuses the rest locally |
| `viewerId`, `language` | from the mount request, so a post has them in its first render; `language` is a primary subtag (`uk`, `ru`, `en`), and the SDK also takes one with a region (`uk-UA`) |
| `textScale` | from the mount request when a host sends one (Android: its `fontScale`; Blink has no `-apple-system-body` to read it from). The frame uses it for the kit's `--s-dt` instead of its probe, and takes a new one from `viewport.changed`. iOS sends none |
| `sharedState` | what `state.shared.read` answered, `{ state, seq }` |
| `privateState` | what `state.private.read` answered, `{ state }` |
| `members` | what `members.basic.read` answered, `{ members: [...] }` |
| `time` | what `time.read` answered, `{ now, floor }`, plus `at`: the shell's `Date.now()` when it answered |

The last four make a post's FIRST render its own: before them a post rendered
`{}` first and its state a moment later, so a post opened again showed its
opening screen, then jumped to where it was; a post that greets its reader
showed their user ID before their name (still the case when the host does not
already have the roster in hand, below); a countdown painted without its time
and then with it (1.0.4). The shell asks the host for them at `mount`, through
the transport like any call, while the frame's document loads. It sends
`spiral-init` once the state, the private corner and the clock have answered,
or once `OPENING_STATE_BUDGET_MS` (2.5 s from the mount) has passed, without
what has not answered. The roster never holds it: `members` goes only if its
answer is already in by then, with no further wait, and otherwise the post
reads the roster itself, as before: the reader's name is in the first frame
only when the host already has the roster in hand, and otherwise arrives by
that read a moment later. The paint timeout starts after `spiral-init`. What
the host pushed while the frame was loading is delivered after `spiral-init`,
in order (`viewport.changed`), except a state or a roster
(`state.changed`, `members.changed`): the handshake and the post's first read
carry newer ones, and an older push would step the post back.

**A host sends nothing new for this.** The mount request is unchanged (bar
the optional `textScale` above). A host
(iOS, Android when it comes, the studio's and the web player's rooms) only
has to answer the four reads it answers anyway, by the same rules:
- `state.shared.read` answers only a state it vouches for. A post whose state
  is still loading is answered when the verdict is in; one whose state could
  not be read is refused (`unavailable`). A refused or late read is left out
  of `spiral-init`, and the post starts with `{}` and reads it itself, as
  before. A post nobody has acted on yet is vouched for as `{}` with `seq` 0.
- `state.private.read` answers what this phone keeps for the post.
- `members.basic.read` answers the room's people as it knows them now.
- `time.read` answers its clock, never earlier than the room's newest event.
  The frame runs on the same machine's clock as the shell, so `now - at` is
  its offset to the host's clock however long it takes to start.
- Answer them promptly: what is not back within the budget is not carried, and
  a roster not back with the others is not carried either.

The SDK takes `sharedState` as its first vouched state (`useSharedState`,
`useOwnState`, `useChanged`) and `privateState` as its private store's
(`useSealed`), `members` as `useRoomMembers`' first answer, and `time` as
`useNow`'s first answer. Each `useNow` still asks the host once when it
mounts, as it always did, so one mounted later sees a floor a newer event has
raised; `Spiral.time.now()` still asks the host, so the conformance clock
check still measures the host. Its own state and roster reads still run, for
a push sent before it listened and a roster that changed. `useChanged` does
not fire for the state a post opens with, carried or read.

### Pushes, and two things a host marks

`state.changed` carries `{ state, seq }`, the fold the host vouches for now.
A host pushes it after every change it folds, and the SDK adopts it as the
post's state. Two things a host owes a post beyond that (1.0.4); Android's
host sends both too:

- **`catchUp: true` on a push from a re-read of history.** Set it when the
  push comes from a read catching up on the post's past rather than from an
  action just heard: the retry after a first read came back partial (a
  hole, then the fuller fold), the actions that arrived while the post was
  off screen and are folded when it is seen again (a wake), and a gap a live
  action exposed being filled by a re-read. A re-read marks its push only
  when it RECOVERED history — an action the host did not hold before it, or
  a redaction that explains part of the hole. On a post with a hole that
  never closes (an action whose key never came) every live action sends the
  host back to the relations and the read finds nothing older: that push is
  live and stays unmarked, or the post would never animate a move again.
  Leave it out for a live action, this phone's own or someone else's, heard
  while the post is on screen. The SDK takes a marked state as its new base,
  like the opening state: `useChanged` does not fire for it, so a post
  neither animates nor plays a sound for moves made before its reader was
  looking. The field is absent, not `false`, on a live push.
- **No mark on a read.** `spiral-init`'s `sharedState` and the reply to
  `state.shared.read` carry `{ state, seq }` and nothing else. The SDK
  re-bases on both: a read's answer is never something heard, so a first read
  that comes back newer than the opening state does not play the difference.
- **`full` for a write past the bound.** A post holds as many actions as
  every reader keeps, 2,000 (I2). A write on a post at that bound, or on one
  cut there, is refused with the code `full`, not `rejected` — the one
  refusal a post must tell its reader about. A post that was cut stays `full`
  even after a redaction takes it below 2,000: a new action would be the
  newest, and every reader that holds them all cuts it (W9 § 6.8). On the
  wire the host answers the `state.shared.write` with
  `{ "ok": false, "code": "full", "message": "…" }`; the message is for logs. The runtime says it, one rule
  for every post: it takes the move back, as for any refusal, and shows one
  notice — «This post is full» in the reader's language — at the bottom of
  the post for a few seconds, in the scene's own colours (its accent and the
  ink on it). Posts write no code for it, and it always shows; the write's
  promise rejects with `code: "full"`, so a post may add its own words, but
  cannot turn the notice off (`src/runtime/v1/sdk/full.ts`). The notice
  speaks through a visually hidden `role="status"` region the SDK mounts empty
  when it binds, so VoiceOver reads it, and reads it again on a second
  refusal; the pill a person sees is `aria-hidden`, gets its words at once,
  and a second refusal only keeps it up longer.

### How long the shell waits for the host

The shell answers a post `unavailable` when the host has not answered in
time. The SDK then takes the move back, and a post may retry.

- **A write** (`state.shared.write`, `state.private.write`) gets
  `LIMITS.writeTimeoutMs`, 30 s. Both hosts answer a write only after the
  homeserver send returns, and the send includes encryption and key claims.
  A write that took about 16 s of Olm key claims on Android (2026-12-09) was
  answered `unavailable` at the old 5 s: the post said «Couldn't save that —
  try again» while the move counted, and a retry would have sent it twice.
- **A read** and every other call get `LIMITS.requestTimeoutMs`, 5 s.
- **Writes have their own cap, so reads keep room.** A write holds one of
  the 32 slots in flight (`LIMITS.maxInFlight`) until it is answered, up to
  30 s. A post that taps, one write every 300 ms, through 16 s of key claims
  would fill all 32 in about 10 s, and its reads (`time.read`,
  `members.basic.read`) would be refused too. So writes take at most
  `LIMITS.maxInFlightWrites`, 24, and reads keep the
  other 8. A write past it is refused `rejected`, «too many writes in
  flight»; the SDK takes the move back, and writes go through again as the
  host answers the slow ones.
- **A host's own late answer.** Both hosts stop a slow send themselves at
  the Rust SDK's `WRITE_SEND_BOUND`, 29 s, which they read through
  `spiral_write_send_bound_s`: 1 s under `writeTimeoutMs`. Their answer then
  reaches the shell before the shell's own timeout, so the post gets the
  host's code, not `unavailable`.
- **The relay keeps a write's waiter longer than the runtime does**,
  `writeTimeoutMs` + 30 s (60 s); a read's waiter, 30 s. The runtime is the
  one that answers the post. The relay only forgets a waiter nobody will
  answer, so it must never fire first: its timer starts a moment before the
  runtime's, so at an equal time it would win and the post would hear the
  relay's «host never answered» instead.

### A write the host refuses

A host answers a write it will not send with a refusal at once, never by
holding it. A post move refused for a security change in the room (someone's
device or identity changed) is answered `rejected` straight away; the host
shows its own line about the room, and the person taps again once it is
resolved (2026-12-09).
`rejected` is a final refusal: the SDK takes the move back and the post's
write promise rejects with `code: "rejected"`, so a post does not retry it.
`unavailable` means «try again».

The shell no longer pauses a write while a host asks the person (the
retired `write.asking` / `write.answered` pushes); a push of a kind the post
does not know is ignored.

## Two things that are easy to get wrong

**The iframe must not have `allow-same-origin`.** Without it the frame gets an
opaque origin whatever its URL is, which is what actually removes
`localStorage`, cookies and any reach into the shell. Adding it to "fix" a
storage error defeats the whole design.

**Artifacts import bare specifiers, never bundled React.** `link.ts`
rewrites `react` to `/runtime/v1/react.js` at load time. That is why
`vite.artifact.config.ts` marks React external — an artifact that carries its
own copy breaks the one-React-per-runtime rule and skips the rewrite path.

## Status

Brief 0066 v1, merged (2026-10-01; this repo's `main`). The runtime spike
ran on a physical iPhone on 2026-09-14 and every attack was `blocked` — the
evidence is `~/Projects/docs/walkthroughs/0066-runtime-spike.md`; the design
and every step since are in `~/Projects/docs/DESIGNS/spiral-app-runtime.md`
(§ 5.85 is the pre-merge audit). The runtime is `1` / `1.1`; every catalogue
template is `1.1`. Gates at the merge: 380 tests, types, layout 108/108,
catalogue 25/25 in three languages.

## Licence

AGPL-3.0-or-later. See `LICENSE`. `NOTICE` adds a section 7 permission to convey the code through app stores.
