// @vitest-environment happy-dom

/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

W9 § 8.8 (Android lane I3a). Where the kit's `--s-dt` comes from.

iOS's frame reads the phone's text size off `-apple-system-body`; Blink has
no such style and reads the document's 14 px, so an Android post's text came
out at 14/17 = 0.82. A host that knows better passes the scale, and from then
on it wins: a later `viewport.changed` without one (or with a bad one) must
not fall back to the probe's 0.82. Each test gets a fresh module, since the
host's scale is remembered for the frame's life.
*/

import { beforeEach, describe, expect, it, vi } from "vitest";

const dt = (): string => document.documentElement.style.getPropertyValue("--s-dt");

const fresh = async (): Promise<typeof import("./platform")> => {
  vi.resetModules();
  return import("./platform");
};

beforeEach(() => {
  document.documentElement.style.removeProperty("--s-dt");
});

describe("followTextSize", () => {
  it("probes as before when no host scale was ever given (iOS)", async () => {
    const { followTextSize } = await fresh();
    followTextSize();
    // happy-dom has no touch points, so the probe says 1, as the ruler's Mac does.
    expect(dt()).toBe("1");
  });

  it("takes the host's scale, and keeps it when a later call brings none or a bad one", async () => {
    const { followTextSize } = await fresh();
    followTextSize();
    followTextSize(1.3);
    expect(dt()).toBe("1.3");
    followTextSize();
    expect(dt()).toBe("1.3");
    followTextSize("2");
    expect(dt()).toBe("1.3");
    followTextSize(Number.NaN);
    expect(dt()).toBe("1.3");
  });

  it("follows a new scale from the host (the viewer opened after a change in Settings)", async () => {
    const { followTextSize } = await fresh();
    followTextSize(1.15);
    followTextSize(2);
    expect(dt()).toBe("2");
    followTextSize(40);
    expect(dt()).toBe("3.5");
  });
});
