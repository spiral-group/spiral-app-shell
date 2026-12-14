/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

W9 § 8.6 (Android lane I3a). The page-world guards every frame gets, as
files both hosts can load.

Two things are pinned. First, each file is iOS's script, character for
character: until iOS loads these files instead of its Swift strings, a guard
changed on one side only would leave the two platforms guarding different
doors, and nothing else would say so. When `agent-x-ios` isn't on this
machine the comparison is skipped with a word, as `check-capabilities` does;
when the Swift string has gone, iOS must name the file instead — never a
silent pass. What each guard DOES is checked in Blink, Android's engine,
by `guards.blink.ts` (`pnpm verify:host`); the real proof is the hostile
corpus on a device (I3b).
*/

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const GUARDS = {
  "link-guard": "linkGuardScript",
  "webrtc-removal": "webRTCRemovalScript",
  "clipboard-removal": "clipboardRemovalScript",
  "console-forward": "consoleForwardingScript",
} as const;

const IOS_HOST = resolve(
  __dirname,
  "../../../agent-x-ios/ElementX/Sources/Services/AgentPlatform/SpiralApp/SpiralAppWebViewHost.swift",
);

/** The file as the host injects it. */
const file = (name: string): string => readFileSync(resolve(__dirname, "../../android/assets/spiral-shell/host/guards", `${name}.js`), "utf8");

/** The file without its leading `//` header, which iOS's string doesn't carry. */
const script = (name: string): string => file(name).replace(/^(\/\/[^\n]*\n)+/, "");

/**
 * The body of a Swift multi-line string literal `static let <name> = """ … """`,
 * with the closing delimiter's indentation removed from every line (Swift's
 * own rule) and the one interpolation the console script carries written out.
 */
const swiftString = (swift: string, name: string): string | undefined => {
  const match = new RegExp(`static let ${name} = """\\n([\\s\\S]*?)\\n( *)"""`).exec(swift);
  if (!match) return undefined;
  const indent = match[2]!;
  const body = match[1]!
    .split("\n")
    .map((line) => (line.startsWith(indent) ? line.slice(indent.length) : line))
    .join("\n");
  return `${body.replaceAll("\\(SpiralAppContentWorld.requestEvent)", "spiral-host-request")}\n`;
};

/** Swift source without its comments: a file named in a comment is not a file loaded. */
const withoutComments = (swift: string): string =>
  swift
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((line) => {
      // A `//` outside a string literal starts a comment: an even number of
      // quotes before it. Good enough for this codebase's Swift.
      for (let at = line.indexOf("//"); at !== -1; at = line.indexOf("//", at + 2)) {
        if ((line.slice(0, at).match(/"/g) ?? []).length % 2 === 0) return line.slice(0, at);
      }
      return line;
    })
    .join("\n");

/**
 * Whether iOS's code (comments aside) loads `<name>.js` as a resource: a string
 * literal naming it, `"…/link-guard.js"` or `forResource: "link-guard"` with
 * `withExtension: "js"`, in a statement that reads a resource or a file.
 */
const loadsFile = (swiftCode: string, name: string): boolean => {
  const literal = new RegExp(`"(?:[^"\\n]*/)?${name}\\.js"|forResource:\\s*"(?:[^"\\n]*/)?${name}"[^\\n]{0,120}withExtension:\\s*"js"`, "g");
  for (const match of swiftCode.matchAll(literal)) {
    const around = swiftCode.slice(Math.max(0, match.index - 200), match.index + match[0].length + 200);
    if (/forResource|contentsOf|url\(|path\(/.test(around)) return true;
  }
  return false;
};

describe("the guard files are iOS's scripts", () => {
  const swift = existsSync(IOS_HOST) ? readFileSync(IOS_HOST, "utf8") : undefined;
  /** Every Swift file beside the host, comments removed: iOS may load the files from any of them. */
  const iosCode = (): string =>
    readdirSync(dirname(IOS_HOST))
      .filter((entry) => entry.endsWith(".swift"))
      .map((entry) => withoutComments(readFileSync(join(dirname(IOS_HOST), entry), "utf8")))
      .join("\n");

  it.skipIf(swift === undefined)("agent-x-ios is on this machine (else every comparison below is skipped)", () => {
    expect(swift).toContain("SpiralAppWebViewHost");
  });

  for (const [name, constant] of Object.entries(GUARDS)) {
    it.skipIf(swift === undefined)(`${name}.js equals ${constant}, or iOS loads the file`, () => {
      const theirs = swiftString(swift!, constant);
      if (theirs === undefined) {
        // iOS moved to the file: its code must load it, or the string moved
        // somewhere this test doesn't look and the comparison silently stopped.
        // A mention in a comment is not a load.
        expect(loadsFile(iosCode(), name), `${constant} is gone from SpiralAppWebViewHost.swift and no iOS code loads ${name}.js`).toBe(
          true,
        );
        return;
      }
      expect(script(name)).toBe(theirs);
    });
  }

  it("counts a load of the file, never a mention of it in a comment", () => {
    const comment = withoutComments('    // Loads link-guard.js now\n    /* see "link-guard.js" */\n    let a = 1');
    expect(loadsFile(comment, "link-guard")).toBe(false);
    expect(loadsFile(withoutComments('let s = "link-guard.js" // a name, read by nothing'), "link-guard")).toBe(false);
    expect(
      loadsFile(withoutComments('let url = Bundle.module.url(forResource: "link-guard", withExtension: "js", subdirectory: "host/guards")!'), "link-guard"),
    ).toBe(true);
    expect(
      loadsFile(withoutComments('let source = try String(contentsOf: dist.appending(path: "host/guards/link-guard.js"), encoding: .utf8) // https://x'), "link-guard"),
    ).toBe(true);
  });

  it("carries a licence header and nothing else before the script", () => {
    for (const name of Object.keys(GUARDS)) {
      expect(file(name)).toMatch(/^\/\/ Copyright 2026 the Spiral authors\. SPDX-License-Identifier: AGPL-3\.0-or-later\n/);
      expect(script(name).startsWith("(function () {")).toBe(true);
    }
  });

  it("finds a Swift string the way the comparison reads it", () => {
    // Without this, a reader that matched nothing would pass as "iOS loads the file".
    const sample = 'x\n    private static let fooScript = """\n    (function () {\n      a(\'\\(SpiralAppContentWorld.requestEvent)\');\n    })();\n    """\n';
    expect(swiftString(sample, "fooScript")).toBe("(function () {\n  a('spiral-host-request');\n})();\n");
  });
});

describe("android/assets", () => {
  const root = resolve(__dirname, "../../android/assets");
  const under = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? under(join(dir, entry.name)) : [relative(root, join(dir, entry.name))],
    );

  it("ships the four guards and the relay, and nothing else", () => {
    // Everything here goes into the APK as it is: a stray file ships too.
    expect(under(root).sort()).toEqual(
      [
        ...Object.keys(GUARDS).map((name) => `spiral-shell/host/guards/${name}.js`),
        "spiral-shell/host/relay.js",
      ].sort(),
    );
  });
});

