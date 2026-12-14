/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

A post that is full (plan item for 1.0.4, «A write refused because a post is
full says so»).

Every reader keeps a post's first 2,000 actions (the I2 rule), so a post cut
there refuses every write: the host answers `full`. The move appeared and
snapped back, and nothing said why.

ONE RULE IN THE RUNTIME (operator, 2026-12-03): on every write refused with
`full`, the runtime shows one notice inside the post — «This post is full»,
in the reader's language, at the same place and in the post's own scene
colours — and the move is taken back as before. Posts write no code for it,
and it is always shown: a post that catches the refusal (`error.code ===
"full"`) may say more, but cannot turn the notice off.
*/

/** «This post is full», in the reader's language. */
const FULL: Record<string, string> = {
  uk: "Цей пост заповнений",
  ru: "Этот пост заполнен",
  en: "This post is full",
};

/** By the primary subtag, so `uk-UA` reads as `uk`. */
export const fullNote = (language: string): string =>
  FULL[language.toLowerCase().split(/[-_]/)[0] ?? ""] ?? FULL["en"]!;

/** What a refused call rejects with: the host's code beside its message. */
export interface SpiralRefusal extends Error {
  readonly code: string;
}

export const refusal = (code: string, detail: string): SpiralRefusal =>
  Object.assign(new Error(`${code}: ${detail}`), { code });

/** The pill a person sees. `aria-hidden`: the region below speaks for it. */
const PILL_ID = "spiral-full-note";
/** The live region VoiceOver hears, visually hidden. */
const REGION_ID = "spiral-full-status";
/** How long the notice stays. Long enough to read twice, short enough not to linger over the post. */
const SHOWN_MS = 3200;

/** How long after the region empties its words go in: a change VoiceOver hears as new. */
const SPEAK_AFTER_MS = 100;

let hideTimer: ReturnType<typeof setTimeout> | undefined;
let removeTimer: ReturnType<typeof setTimeout> | undefined;
let speakTimer: ReturnType<typeof setTimeout> | undefined;

/** There, and read by nobody's eye. */
const HIDDEN = "position:fixed;left:0;bottom:0;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;pointer-events:none";

/**
 * The live region the notice speaks through, mounted EMPTY when the SDK binds
 * and kept for the life of the frame. A region created already holding its
 * text is not announced; one that exists and then fills is. It is never what
 * a person sees: emptying and refilling it for VoiceOver must not make the
 * visible pill jump (review, «stable UI, no jumps»).
 */
export const mountFullRegion = (): HTMLElement | undefined => {
  if (typeof document === "undefined" || document.body === null) return undefined;
  const existing = document.getElementById(REGION_ID);
  if (existing !== null) return existing;
  const region = document.createElement("div");
  region.id = REGION_ID;
  region.setAttribute("role", "status");
  region.setAttribute("aria-live", "polite");
  region.style.cssText = HIDDEN;
  document.body.appendChild(region);
  return region;
};

/**
 * The post's own colours: its scene's accent and the ink drawn on it (the
 * pair the primary button uses, which the ruler measures in every theme), and
 * its face. Read off the scene rather than inherited from it, so the notice
 * never goes inside the subtree React owns. A post without a scene gets a
 * dark pill.
 */
const sceneColours = (): { readonly background: string; readonly ink: string; readonly font: string } => {
  const scene = document.querySelector(".s-scene") ?? document.querySelector(".s-root");
  const read = (name: string): string =>
    scene === null || typeof getComputedStyle !== "function" ? "" : getComputedStyle(scene).getPropertyValue(name).trim();
  const background = read("--s-accent");
  const ink = read("--s-on-accent");
  return background !== "" && ink !== ""
    ? { background, ink, font: read("--s-font") || "-apple-system,system-ui,sans-serif" }
    : { background: "rgba(28,28,30,.94)", ink: "#fff", font: "-apple-system,system-ui,sans-serif" };
};

/**
 * Say «This post is full» at the bottom of the post, for a few seconds.
 *
 * Two elements with two jobs. The pill is what a person sees: a notice, not
 * a layer — it takes no touch (`pointer-events: none`), sits in the bottom
 * inset, gets its words at once and goes by itself; a second refusal while
 * it shows only keeps it up longer, its words untouched. The live region is
 * what VoiceOver hears: emptied, then filled a moment later, so a second
 * refusal is announced like the first.
 */
export const showFullNote = (language: string): void => {
  const region = mountFullRegion();
  if (region === undefined) return;
  const text = fullNote(language);

  // Heard.
  region.textContent = "";
  if (speakTimer !== undefined) clearTimeout(speakTimer);
  speakTimer = setTimeout(() => {
    speakTimer = undefined;
    region.textContent = text;
  }, SPEAK_AFTER_MS);

  // Seen.
  let pill = document.getElementById(PILL_ID);
  const arriving = pill === null;
  if (pill === null) {
    pill = document.createElement("div");
    pill.id = PILL_ID;
    pill.setAttribute("aria-hidden", "true");
    const colours = sceneColours();
    pill.style.cssText = [
      "position:fixed",
      "left:50%",
      "bottom:max(10px, env(safe-area-inset-bottom))",
      "transform:translateX(-50%)",
      "z-index:2147483647",
      "width:max-content",
      "max-width:calc(100% - 24px)",
      "box-sizing:border-box",
      "padding:8px 16px",
      "border-radius:999px",
      // The kit has no text scale to follow; 14 px is its body size.
      `font:700 14px/1.3 ${colours.font}`,
      "text-align:center",
      "pointer-events:none",
      "box-shadow:0 4px 16px rgba(0,0,0,.24)",
      `background:${colours.background}`,
      `color:${colours.ink}`,
    ].join(";");
    pill.textContent = text;
    document.body.appendChild(pill);
  } else if (removeTimer !== undefined) {
    // Caught on its way out: it stays, whole.
    clearTimeout(removeTimer);
    removeTimer = undefined;
    for (const running of pill.getAnimations?.() ?? []) running.cancel();
  }
  const shown = pill;

  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (arriving && !reduced && typeof shown.animate === "function") {
    // An arrival: eases out, from a little below (the kit's `--s-ease-out`).
    shown.animate(
      [
        { opacity: 0, transform: "translate(-50%, 8px)" },
        { opacity: 1, transform: "translate(-50%, 0)" },
      ],
      { duration: 320, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
    );
  }

  const gone = (): void => {
    shown.remove();
    if (speakTimer !== undefined) clearTimeout(speakTimer);
    speakTimer = undefined;
    region.textContent = "";
  };
  if (hideTimer !== undefined) clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    hideTimer = undefined;
    if (reduced || typeof shown.animate !== "function") {
      gone();
      return;
    }
    // An exit: eases in, quicker than it came (`--s-ease-in`).
    shown.animate(
      [
        { opacity: 1, transform: "translate(-50%, 0)" },
        { opacity: 0, transform: "translate(-50%, 6px)" },
      ],
      { duration: 220, easing: "cubic-bezier(0.7, 0, 0.84, 0)", fill: "forwards" },
    );
    // By the clock, not `onfinish`: a frame the phone paused mid-exit must
    // not keep the notice for good. The region stays, empty.
    removeTimer = setTimeout(() => {
      removeTimer = undefined;
      gone();
    }, 240);
  }, SHOWN_MS);
};
