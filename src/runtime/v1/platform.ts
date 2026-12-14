/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

Brief 0066 § 5.57. Where WebKit on the phone draws differently from WebKit
anywhere else, the runtime evens it out — a post should not have to know.

Canvas text alignment. On iOS WebKit, `fillText` and `strokeText` IGNORE
`textAlign` when the string holds certain emoji sequences — a flag (a pair of
regional indicators, 🇺🇦) or a character with a variation selector (❤️) —
and draw it as if left-aligned from the anchor. A single-code-point emoji
(🎉), Cyrillic and CJK are drawn correctly. Found on a greeting card whose
owner asked for its banner centred: «ВІТАЄМО В УКРАЇНІ! 🇺🇦» started at the
middle and ran off the right edge, on the phone only — macOS WebKit, where
the ruler runs, centres it (probe in the device lab, 2026-09-25).

`measureText` is right even then (width 194, left 97, right 97 for that
string), so the fix is arithmetic: draw left-aligned from where the requested
alignment would have started the text. Always, not only when an emoji is
seen — which sequences trigger it is WebKit's business, and the arithmetic is
exact for every string.
*/

type TextDraw = (text: string, x: number, y: number, maxWidth?: number) => void;

/** The part of a 2D context the correction reads and writes. */
export interface TextContext {
  textAlign: CanvasTextAlign;
  direction: CanvasDirection;
  measureText(text: string): { readonly width: number };
}

/**
 * How far left of the anchor `x` the text starts under the context's
 * alignment: 0 for left, half its drawn width for center, all of it for
 * right. `maxWidth` squeezes a longer text to that width, so the drawn width
 * is the smaller of the two.
 */
export const anchorShift = (ctx: TextContext, text: string, maxWidth?: number): number => {
  const rtl = ctx.direction === "rtl";
  const align = ctx.textAlign;
  const fromRight = align === "right" || (align === "end" && !rtl) || (align === "start" && rtl);
  if (align !== "center" && !fromRight) return 0;
  let width = ctx.measureText(text).width;
  if (maxWidth !== undefined && maxWidth > 0 && width > maxWidth) width = maxWidth;
  return align === "center" ? width / 2 : width;
};

/** Replace `fillText` and `strokeText` on a 2D context prototype. */
export const correctTextDrawing = (proto: object): void => {
  for (const name of ["fillText", "strokeText"] as const) {
    const original = (proto as Record<string, unknown>)[name] as TextDraw | undefined;
    if (typeof original !== "function") continue;
    Object.defineProperty(proto, name, {
      configurable: true,
      writable: true,
      value: function (this: TextContext, text: string, x: number, y: number, maxWidth?: number): void {
        const draw = (atX: number): void => {
          if (maxWidth === undefined) original.call(this, text, atX, y);
          else original.call(this, text, atX, y, maxWidth);
        };
        const shift = anchorShift(this, String(text), maxWidth);
        if (shift === 0) {
          draw(x);
          return;
        }
        const align = this.textAlign;
        this.textAlign = "left";
        try {
          draw(x - shift);
        } finally {
          this.textAlign = align;
        }
      },
    });
  }
};

/** The size of the system's body style at the default text size on iOS. */
const IOS_BODY_PX = 17;

/**
 * The phone's text size as a factor: the body style's size over its default.
 *
 * Only a touch device says anything: macOS answers 13 px for the same style
 * and has no text size setting, and the ruler runs there.
 */
export const textScaleOf = (bodyPx: number, touch: boolean): number =>
  touch && Number.isFinite(bodyPx) && bodyPx > 0 ? Math.round((bodyPx / IOS_BODY_PX) * 100) / 100 : 1;

/** The range a host's scale is held to; the kit's own caps sit inside it. */
const HOST_SCALE_MIN = 0.5;
const HOST_SCALE_MAX = 3.5;

/**
 * A host's text scale (`SpiralInit.textScale`, `viewport.changed`), checked:
 * a finite number above zero, held to 0.5…3.5 and rounded to 0.01 as the
 * probe's is. Anything else is `undefined`, and the frame keeps what it had.
 */
export const hostTextScale = (value: unknown): number | undefined => {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return undefined;
  return Math.round(Math.min(HOST_SCALE_MAX, Math.max(HOST_SCALE_MIN, value)) * 100) / 100;
};

/** The host's scale once one was given; from then on it wins over the probe. */
let fromHost: number | undefined;

/**
 * Dynamic Type, for the kit's text (368). `-apple-system-body` is the one
 * thing in a document that follows the setting by itself, in a frame with no
 * bridge, so iOS's host doesn't pass it: its computed size is read off a
 * probe and written to `--s-dt`, which `kit.css` caps and applies.
 *
 * Blink doesn't know that style (the probe reads the document's 14 px), so a
 * host there passes the scale instead (W9 § 8.8): `hostScale`, from
 * `spiral-init` and again with `viewport.changed`. Once a host has given one,
 * the probe is not asked again; a later call without a value keeps it.
 */
export const followTextSize = (hostScale?: unknown): void => {
  const given = hostTextScale(hostScale);
  if (given !== undefined) fromHost = given;
  let scale = fromHost;
  if (scale === undefined) {
    const probe = document.createElement("span");
    probe.style.font = "-apple-system-body";
    probe.hidden = true;
    document.documentElement.append(probe);
    scale = textScaleOf(parseFloat(getComputedStyle(probe).fontSize), navigator.maxTouchPoints > 0);
    probe.remove();
  }
  document.documentElement.style.setProperty("--s-dt", String(scale));
};

let corrected = false;

/** Install the corrections in this realm, once, before any post code runs. */
export const correctPlatform = (): void => {
  if (corrected) return;
  corrected = true;
  const realm = globalThis as {
    CanvasRenderingContext2D?: { prototype: object };
    OffscreenCanvasRenderingContext2D?: { prototype: object };
  };
  if (realm.CanvasRenderingContext2D) correctTextDrawing(realm.CanvasRenderingContext2D.prototype);
  if (realm.OffscreenCanvasRenderingContext2D) correctTextDrawing(realm.OffscreenCanvasRenderingContext2D.prototype);
};
