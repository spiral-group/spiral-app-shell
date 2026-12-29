/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

EVERY BROWSER A SCRIPT OR A TEST STARTS IS SILENT: a run plays many posts,
and must make no sound on the machine it runs on.

`launchSilent(webkit | chromium, options)` is the one way to start one; no
other file may call `.launch(`. Chromium has
`--mute-audio`. WebKit, which plays the posts here, knows no such flag, so its
pages are silenced from inside: `silence` runs in every frame of every
context before the page's own scripts.

What a post calls stays as it is: it makes its context, its oscillators and
its gains, connects and starts them, and a test can watch it do so. They only
render to an OFFLINE context, which has no output device at all. A gain of
zero before the real one would be as quiet, but would hold the Mac's audio
output open (`pmset -g assertions`, «audio-out»).

A studio a person opens in their own browser (`pnpm studio`) doesn't come
through here and keeps its sound.
*/

/** Runs in the page, so it reads nothing from this file. */
export const silence = () => {
  if (window.OfflineAudioContext) {
    const began = performance.now();
    class AudioContext extends window.OfflineAudioContext {
      #state = "running";
      constructor() {
        super(2, 1, 44100);
      }
      get state() { return this.#state; }
      // Time passes, as it does for a post that paces itself by it.
      get currentTime() { return (performance.now() - began) / 1000; }
      get baseLatency() { return 0; }
      get outputLatency() { return 0; }
      async resume() { if (this.#state !== "closed") this.#state = "running"; }
      async suspend() { if (this.#state !== "closed") this.#state = "suspended"; }
      async close() { this.#state = "closed"; }
    }
    for (const name of ["AudioContext", "webkitAudioContext"]) {
      if (name in window) Object.defineProperty(window, name, { value: AudioContext, writable: true, configurable: true });
    }
  }
  // <audio> and <video>: muted before they play, and a post that unmutes one
  // reads back what it wrote.
  const media = window.HTMLMediaElement?.prototype;
  const muted = media && Object.getOwnPropertyDescriptor(media, "muted");
  if (muted?.set) {
    const asked = new WeakMap();
    Object.defineProperty(media, "muted", {
      configurable: true,
      enumerable: true,
      get() { return asked.get(this) ?? false; },
      set(value) { asked.set(this, Boolean(value)); muted.set.call(this, true); },
    });
    const play = media.play;
    media.play = function () { muted.set.call(this, true); return play.call(this); };
    // One that starts by itself (`autoplay`) never calls `play`.
    for (const type of ["loadstart", "play"]) document.addEventListener(type, (e) => { if (e.target instanceof window.HTMLMediaElement) muted.set.call(e.target, true); }, true);
  }
  const speech = window.SpeechSynthesis?.prototype;
  if (speech) speech.speak = () => undefined;
};

/** Start `engine` (Playwright's `webkit` or `chromium`), headless and silent. */
export const launchSilent = async (engine, { args = [], ...options } = {}) => {
  const browser = await engine.launch({ headless: true, ...options, args: engine.name() === "chromium" ? ["--mute-audio", ...args] : args });
  // `newPage` makes its context through `newContext`, so this is every page.
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (...given) => {
    const context = await newContext(...given);
    await context.addInitScript(silence);
    return context;
  };
  return browser;
};
