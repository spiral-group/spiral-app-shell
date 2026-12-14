# android — what Android's posts host reads from this repository

Android plays interactive posts (ANDROID-PLAN I3; the design is Spiral's
W9 post host § 8, with posts in their own
process `:posts` whose sockets the kernel refuses, I1b). The isolation
question this file used to stop at was answered by measurement: a WebView in a
process with a seccomp filter on its sockets, the bridge in an isolated world
scoped to the shell's origin, a deny handler that never returns `null`, and a
dead proxy (I1, I1b).

## What Android reads, and from where

| In the APK, under `assets/` | From this repository | |
|---|---|---|
| `spiral-shell/shell.html`, `shell.js`, `runtime-v1-*.js`, `runtime-v1-ui.css` | `ios/Sources/dist` | the same files iOS ships, read where they are: no second copy (`pnpm build:ios` writes them) |
| `spiral-shell/host/guards/*.js` | `android/assets/spiral-shell/host/guards` | iOS's page-world scripts verbatim; `src/host/guards.test.ts` holds them equal to `SpiralAppWebViewHost.swift`, `pnpm verify:host` runs them in Blink |
| `spiral-shell/host/relay.js` | `android/assets/spiral-shell/host/relay.js` | Android's relay in the isolated world, between the shell's DOM events and `spiralHost` (`src/host/relay.test.ts`) |

`ios/Sources/SpiralAppTestArtifacts` is never read: no test artifact reaches an APK.

The files under `android/assets` are the source, not build output: edit them
here and run `pnpm test` and `pnpm verify:host`. They ship unminified.

## How the Android build takes them

The module that hosts the WebView (I3b) reads this checkout as a sibling of
its own, `../spiral-app-shell` from the Android checkout's root, as it reads
the SDK (AD67). A task copies both folders into a generated assets directory,
the dist under `spiral-shell/`, and registers it with
`variant.sources.assets.addGeneratedSourceDirectory`. Checked on 2026-12-03
(lane I3a, a throwaway branch in slot 2, `assembleDebug` of
`:features:spiralpost:impl`): the AAR held exactly the table above, and the
configuration cache was stored. The task, as it ran:

```kotlin
abstract class SpiralShellAssets : DefaultTask() {
    @get:InputDirectory abstract val dist: DirectoryProperty
    @get:InputDirectory abstract val host: DirectoryProperty
    @get:OutputDirectory abstract val output: DirectoryProperty
    @get:Inject abstract val fs: FileSystemOperations

    @TaskAction fun copy() {
        fs.sync {
            from(dist) { into("spiral-shell") }
            from(host)
            into(output)
        }
    }
}

val shellRoot = rootDir.resolve("../spiral-app-shell")
val spiralShellAssets = tasks.register<SpiralShellAssets>("spiralShellAssets") {
    dist.set(shellRoot.resolve("ios/Sources/dist"))
    host.set(shellRoot.resolve("android/assets"))
    output.set(layout.buildDirectory.dir("generated/spiralShellAssets"))
}
androidComponents {
    onVariants { variant ->
        variant.sources.assets?.addGeneratedSourceDirectory(spiralShellAssets, SpiralShellAssets::output)
    }
}
```

I3b adds a one-line error when the sibling is missing, as the SDK's does.

## Driving the shell

Android has no `callAsyncJavaScript`. The host posts `{t:"call", id, method,
args}` to the relay, which dispatches `spiral-host-call` on the shell's
document; `src/shell/host-channel.ts` runs `mount`, `unmount`, `push`,
`status`, `layout` or `paint` and answers `spiral-host-result`, which the relay
posts back. Every payload is a JSON string. The relay's protocol is written at
the top of `relay.js`.
