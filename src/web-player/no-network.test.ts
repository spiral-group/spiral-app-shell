/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

The web player sends nothing (docs/WEB_PLAYER.md). Two halves of that
promise are checkable here, without a browser: the policy every player
document is served with forbids every request, and the player's own code
has no way to make one. (That the posts and the runtime make none is the
same `connect-src 'none'` the app relies on; the browser enforces it.)
*/

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// @ts-expect-error — a plain .mjs module shared with the build and serve scripts.
import { APP_POLICY, APP_POLICY_HEADER, POLICY, POLICY_HEADER } from "../../scripts/web-player-policy.mjs";

const directives = (policy: string): Map<string, string> =>
  new Map(policy.split(";").map((d) => d.trim().split(/\s+/)).map(([name, ...values]) => [name ?? "", values.join(" ")]));

describe("the web player's policy", () => {
  for (const [name, policy] of [["player", POLICY], ["app", APP_POLICY]] as const) {
    it(`${name}: no request leaves the page, and nothing comes from elsewhere`, () => {
      const d = directives(policy as string);
      expect(d.get("connect-src")).toBe("'none'");
      expect(d.get("default-src")).toBe("'self'");
      expect(d.get("form-action")).toBe("'none'");
      expect(d.get("worker-src")).toBe("'none'");
      expect(policy).not.toMatch(/https?:|\*|wss?:/);
    });
  }

  it("a post's own frame can frame nothing", () => {
    expect(directives(APP_POLICY as string).get("frame-src")).toBe("'none'");
  });

  it("the served headers sandbox the page, however it is reached, in an opaque origin", () => {
    for (const [plain, header] of [[POLICY, POLICY_HEADER], [APP_POLICY, APP_POLICY_HEADER]] as const) {
      expect(header).toBe(`${plain}; sandbox allow-scripts`);
      expect(directives(header as string).get("sandbox")).toBe("allow-scripts");
    }
  });
});

describe("the web player's code", () => {
  const dir = __dirname;
  const sources = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));

  it("has no network call in it", () => {
    expect(sources.length).toBeGreaterThan(3);
    for (const file of [...sources.map((f) => join(dir, f)), join(dir, "../studio/room.ts")]) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|RTCPeerConnection|navigator\.connection/);
    }
  });
});
