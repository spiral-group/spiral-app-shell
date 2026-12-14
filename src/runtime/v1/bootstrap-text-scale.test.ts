// @vitest-environment happy-dom

/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

W9 § 8.8 (Android lane I3a, review M1). The frame's real bootstrap takes a
host's text scale from `spiral-init` and again from `viewport.changed`.

`text-scale.test.ts` pins `followTextSize` itself; this pins that the
bootstrap calls it with the host's value at both moments, so dropping either
call turns this red. The frame has no source here: the bootstrap reaches
"shipped without any source" after both are wired, which is all this needs.
*/

import { describe, expect, it } from "vitest";

const dt = (): string => document.documentElement.style.getPropertyValue("--s-dt");

const until = async (check: () => boolean): Promise<void> => {
  for (let i = 0; i < 100 && !check(); i++) await new Promise((resolve) => setTimeout(resolve, 5));
};

describe("the bootstrap and a host's text scale", () => {
  it("applies textScale from spiral-init, then from viewport.changed", async () => {
    document.body.innerHTML = '<div id="root"></div>';
    await import("./bootstrap");
    // happy-dom has no touch points, so the probe alone says 1.
    expect(dt()).toBe("1");

    const channel = new MessageChannel();
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { kind: "spiral-init", protocol: 1, instanceId: "$p", capabilities: [], runtimeVersion: "1.3", viewerId: "@a:x", textScale: 1.3 },
        ports: [channel.port2],
      }),
    );
    await until(() => dt() === "1.3");
    expect(dt()).toBe("1.3");

    channel.port1.postMessage({ kind: "viewport.changed", mode: "expanded", textScale: 1.6 });
    await until(() => dt() === "1.6");
    expect(dt()).toBe("1.6");
    expect(document.documentElement.dataset["spiralViewport"]).toBe("expanded");
    channel.port1.close();
  });
});
