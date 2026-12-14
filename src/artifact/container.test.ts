/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

The format exists so that three implementations agree on one digest forever.
These tests are therefore about BYTES, not about round-tripping: a packer and
an unpacker written together will agree with each other even when both are
wrong, so the layout is asserted directly and only then read back.
*/

import { describe, expect, it } from "vitest";

import { ArtifactRefusal, MAGIC, MAX_ARTIFACT_BYTES, pack, readManifestText, unpack, type ArtifactManifest } from "./container";

const manifest: ArtifactManifest = {
  app_id: "counter",
  runtime: "1",
  entry: "app.jsx",
  aspect: "4:3",
  state_channel: "matrix",
  capabilities: ["state.shared.read", "state.shared.write"],
  limits: { max_state_bytes: 16384 },
};

const text = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

describe("the bytes", () => {
  it("starts with the magic and a newline", () => {
    expect(text(pack(manifest, "x")).startsWith(`${MAGIC}\n`)).toBe(true);
  });

  it("writes the manifest first, then the entry the manifest names", () => {
    const packed = text(pack(manifest, "SOURCE"));
    expect(packed.indexOf("manifest.json")).toBeLessThan(packed.indexOf("app.jsx"));
  });

  it("counts UTF-8 BYTES, not string length", () => {
    // The difference appears the moment an app contains a non-ASCII
    // character, which for us is the common case rather than the exotic one.
    // Nine Cyrillic letters at two bytes each, a space and a question mark:
    // 11 characters, 20 bytes. Written out because the first version of this
    // test asserted 21 from a count done in someone's head, and the packer
    // was right.
    const source = "Куди їдемо?";
    expect(source.length).toBe(11);
    expect(new TextEncoder().encode(source).length).toBe(20);
    expect(text(pack(manifest, source))).toContain("app.jsx\n20\n");
  });
});

describe("the digest is a function of the contents alone", () => {
  const bytesOf = (m: ArtifactManifest, source: string) => text(pack(m, source));

  it("does not depend on the caller's key order", () => {
    // `JSON.stringify` preserves insertion order, so a manifest built with
    // its fields in a different order would otherwise pack differently and
    // hash differently — the same app, two identities.
    const reordered = {
      limits: { max_state_bytes: 16384 },
      capabilities: ["state.shared.read", "state.shared.write"],
      state_channel: "matrix",
      aspect: "4:3",
      entry: "app.jsx",
      runtime: "1",
      app_id: "counter",
    } as ArtifactManifest;

    expect(bytesOf(reordered, "x")).toBe(bytesOf(manifest, "x"));
  });

  it("changes when the source changes by one character", () => {
    expect(bytesOf(manifest, "a")).not.toBe(bytesOf(manifest, "b"));
  });

  it("is stable across repeated packs", () => {
    expect(bytesOf(manifest, "x")).toBe(bytesOf(manifest, "x"));
  });
});

describe("reading back", () => {
  it("returns what went in", () => {
    const source = "export default function App() { return null; }";
    const read = unpack(pack(manifest, source));
    expect(read.source).toBe(source);
    expect(read.manifest).toEqual(manifest);
  });

  it("survives a source containing the format's own syntax", () => {
    // A generated app can contain anything, including something that looks
    // like an entry header. Byte counts are what makes that safe — a parser
    // that scanned for names would be fooled by this.
    const source = `const trap = "app.jsx\\n999\\n";\nexport default () => trap;`;
    expect(unpack(pack(manifest, source)).source).toBe(source);
  });

  it("refuses a container that is not one", () => {
    expect(() => unpack(new TextEncoder().encode("PK\u0003\u0004"))).toThrow(/SPIRALv1/);
  });

  it("refuses a byte count longer than the container", () => {
    const lying = new TextEncoder().encode(`${MAGIC}\nmanifest.json\n999\n{}`);
    expect(() => unpack(lying)).toThrow(/shorter/);
  });

  it("refuses trailing bytes after the last entry", () => {
    // A digest cannot catch a writer that appends: both sides would agree on
    // the hash and disagree about the contents.
    const packed = pack(manifest, "x");
    const extra = new Uint8Array(packed.length + 1);
    extra.set(packed);
    expect(() => unpack(extra)).toThrow(/after the last entry/);
  });

  it("refuses a container whose entry is not the one the manifest names", () => {
    const wrong = new TextEncoder().encode(
      `${MAGIC}\nmanifest.json\n${JSON.stringify(manifest).length}\n${JSON.stringify(manifest)}other.jsx\n1\nx`,
    );
    expect(() => unpack(wrong)).toThrow(/manifest names app\.jsx/);
  });
});

const refusal = (run: () => unknown): string | undefined => {
  try {
    run();
    return undefined;
  } catch (error) {
    if (!(error instanceof ArtifactRefusal)) throw error;
    return error.refused;
  }
};

describe("the manifest's JSON, beyond the vectors", () => {
  // The SDK's reader (spiral-json) is the rule; the vectors pin most of it,
  // and these pin the rest of the grammar this reader writes by hand.
  const withMember = (member: string): string => `{"entry":"app.jsx",${member}}`;
  const rows: [string, string, "opens" | "refused"][] = [
    ["a number ending in a dot", withMember(`"n":1.`), "refused"],
    ["a number with a leading zero", withMember(`"n":01`), "refused"],
    ["an exponent without digits", withMember(`"n":1e`), "refused"],
    ["a number with a plus sign", withMember(`"n":+1`), "refused"],
    ["a fraction without its whole part", withMember(`"n":.5`), "refused"],
    ["a minus alone", withMember(`"n":-`), "refused"],
    ["a hexadecimal number", withMember(`"n":0x10`), "refused"],
    ["the escape \\a", withMember(`"s":"\\a"`), "refused"],
    ["the escape \\x41", withMember(`"s":"\\x41"`), "refused"],
    ["the escape \\u+123", withMember(`"s":"\\u+123"`), "refused"],
    ["the escape \\u12G4", withMember(`"s":"\\u12G4"`), "refused"],
    ["a no-break space between members", `{"entry":"app.jsx", "n":1}`, "refused"],
    ["a vertical tab between members", `{"entry":"app.jsx",\u000b"n":1}`, "refused"],
    ["a form feed between members", `{"entry":"app.jsx",\u000c"n":1}`, "refused"],
    ["one member spelled with an escape and written as is", withMember(`"\\u0061":1,"a":2`), "refused"],
    ["__proto__ as an ordinary member", withMember(`"__proto__":{"entry":"x"}`), "opens"],
    ["__proto__ named twice", withMember(`"__proto__":1,"__proto__":2`), "refused"],
    ["an entry only under __proto__", `{"__proto__":{"entry":"app.jsx"}}`, "refused"],
    ["a number that underflows to zero", withMember(`"n":1e-400`), "opens"],
    ["every number form there is", withMember(`"n":[0,-0,1.5,-2e+3,4E-2,10]`), "opens"],
  ];

  for (const [name, text, verdict] of rows) {
    it(`${name}: ${verdict}`, () => {
      expect(refusal(() => readManifestText(text))).toBe(verdict === "opens" ? undefined : "manifest_unreadable");
    });
  }

  it("keeps __proto__ a member, not the object's prototype", () => {
    const fields = readManifestText(withMember(`"__proto__":{"entry":"x"}`));
    expect(fields.entry).toBe("app.jsx");
    expect(Object.getPrototypeOf(fields)).toBe(Object.prototype);
  });
});

describe("the packer, beyond the vectors", () => {
  it("keeps a source's leading byte-order mark, byte for byte", () => {
    const source = "﻿export default 1;";
    const packed = pack(manifest, source);
    const body = packed.subarray(packed.length - 20);
    expect([...body.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(text(packed)).toContain("app.jsx\n20\n");
    const read = unpack(packed);
    expect(read.source).toBe(source);
    expect(pack(read.manifest as unknown as ArtifactManifest, read.source)).toEqual(packed);
  });

  it("refuses fields an untyped caller got wrong, as unreadable rather than a TypeError", () => {
    const { capabilities: _capabilities, ...noCapabilities } = manifest;
    const { limits: _limits, ...noLimits } = manifest;
    for (const [name, odd] of [
      ["no capabilities", noCapabilities],
      ["no limits", noLimits],
      ["max_state_bytes NaN", { ...manifest, limits: { max_state_bytes: Number.NaN } }],
      ["max_state_bytes negative", { ...manifest, limits: { max_state_bytes: -1 } }],
      ["max_state_bytes a fraction", { ...manifest, limits: { max_state_bytes: 1.5 } }],
      ["a capability that is a number", { ...manifest, capabilities: [7] }],
      ["no app_id", { ...manifest, app_id: undefined }],
      ["limits null", { ...manifest, limits: null }],
    ] as const) {
      expect(refusal(() => pack(odd as unknown as ArtifactManifest, "x")), name).toBe("manifest_unreadable");
    }
  });

  it("refuses a source too large from its length, before a surrogate in it", () => {
    // Two-byte characters: their UTF-16 length alone would say it fits.
    const empty = pack(manifest, "").length + 6;
    const fits = "ї".repeat(Math.floor((MAX_ARTIFACT_BYTES - empty) / 2));
    expect(pack(manifest, fits).length).toBeLessThanOrEqual(MAX_ARTIFACT_BYTES);
    const over = `${fits}її\ud800`;
    let caught: unknown;
    try {
      pack(manifest, over);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ArtifactRefusal);
    expect((caught as ArtifactRefusal).refused).toBe("too_large");
    expect((caught as ArtifactRefusal).byteCount).toBe(empty + new TextEncoder().encode(over).length);
  });
});
