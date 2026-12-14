/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

The container's rules are the SDK's (`spiral-app-artifact`), and its golden
vectors say them: `W9-post-artifact-vectors.json`, copied into
`scripts/data/` and pinned by SHA-256 (`scripts/catalog-seed.mjs`). This
runs every `container` case through the shell's reader, and every `pack`
case the shell's packer can be handed.

What this reader can't tell apart, said rather than faked:
- `digest_mismatch`. `unpack` is never handed a claimed digest, so the cases
  whose claim differs from the bytes' digest are left out, by name, and
  counted below. Cases with a claim that matches (an uppercase claim) or
  that are refused before the digest (too large) run without it.
- `is_compiled`. The reader returns the entry's name; `app.js` is the
  compiled one, and this checks the case's flag against that name.

The shell's packer takes a manifest as fields, not as text, and writes them
in one key order. So a `pack` case runs only when its manifest text is what
the packer writes for those fields, byte for byte; its other cases test a
packer that takes text, and are counted below. The refusals the shell's
packer can meet are tested at the end, with the vectors' entry names.
*/

import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

// @ts-expect-error — a plain .mjs module shared with the catalogue scripts.
import { readVectors } from "../../scripts/catalog-seed.mjs";
import {
  ArtifactRefusal,
  MAX_ARTIFACT_BYTES,
  MAX_MANIFEST_BYTES,
  pack,
  unpack,
  type ArtifactManifest,
  type UnpackedArtifact,
} from "./container";

type Part = { text: string } | { hex: string } | { base64: string } | { repeat: string; count: number };

type Opens = {
  opens: true;
  manifest: string;
  entry: string;
  is_compiled: boolean;
  source_bytes: number;
  source_sha256: string;
};
type Refused = { opens: false; refused: string; reason?: string; byte_count?: number };
type ContainerCase = { name: string; packed: Part[]; bytes: number; sha256: string; claim?: string; expect: Opens | Refused };

type Packs = { packs: true; bytes: number; sha256: string; packed?: Part[] };
type PackRefused = { packs: false; refused: string; byte_count?: number };
type PackCase =
  | { name: string; from: string }
  | { name: string; manifest: string; entry: string; source: Part[]; expect: Packs | PackRefused };

const vectors = readVectors() as { container: ContainerCase[]; pack: PackCase[] };

const encoder = new TextEncoder();

const bytesOf = (parts: Part[]): Uint8Array => {
  const chunks = parts.map((part): Uint8Array => {
    if ("text" in part) return encoder.encode(part.text);
    if ("hex" in part) return Uint8Array.from(Buffer.from(part.hex, "hex"));
    if ("base64" in part) return Uint8Array.from(Buffer.from(part.base64, "base64"));
    return encoder.encode(part.repeat.repeat(part.count));
  });
  return Uint8Array.from(Buffer.concat(chunks));
};

const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

/** Opened, or the refusal in the vectors' words. */
const open = (bytes: Uint8Array): UnpackedArtifact | Refused => {
  try {
    return unpack(bytes);
  } catch (error) {
    if (!(error instanceof ArtifactRefusal)) throw error;
    return {
      opens: false,
      refused: error.refused,
      ...(error.reason === undefined ? {} : { reason: error.reason }),
      ...(error.byteCount === undefined ? {} : { byte_count: error.byteCount }),
    };
  }
};

/** A claim this reader can't check: one that isn't the bytes' digest, whatever its case. */
const claimDiffers = (c: ContainerCase): boolean => c.claim !== undefined && c.claim.toLowerCase() !== c.sha256;

/** Left out: a claim that differs, on bytes not refused first for their size. */
const leftOut = (c: ContainerCase): boolean => claimDiffers(c) && !(!c.expect.opens && c.expect.refused === "too_large");

const expectOpens = (opened: UnpackedArtifact | Refused, want: Opens) => {
  expect(opened).not.toHaveProperty("refused");
  const read = opened as UnpackedArtifact;
  expect(read.manifestText).toBe(want.manifest);
  expect(read.manifest.entry).toBe(want.entry);
  expect(read.manifest.entry === "app.js").toBe(want.is_compiled);
  const source = encoder.encode(read.source);
  expect(source.length).toBe(want.source_bytes);
  expect(sha256(source)).toBe(want.source_sha256);
};

describe("the vectors' container cases", () => {
  const cases = vectors.container;

  it("are the pinned set", () => {
    expect(cases.length).toBe(170);
  });

  it("leave out only the digest mismatches, which this reader has no claim for", () => {
    const left = cases.filter(leftOut);
    expect(left.map((c) => c.expect)).toEqual(left.map(() => ({ opens: false, refused: "digest_mismatch" })));
    expect(left.length).toBe(8);
  });

  for (const c of cases.filter((c) => !leftOut(c))) {
    it(c.name, () => {
      const bytes = bytesOf(c.packed);
      expect(bytes.length).toBe(c.bytes);
      expect(sha256(bytes)).toBe(c.sha256);

      const opened = open(bytes);
      if (c.expect.opens) expectOpens(opened, c.expect);
      else expect(opened).toEqual(c.expect);
    });
  }
});

/** The text the shell's packer writes for a manifest's fields. */
const shellText = (manifest: ArtifactManifest): string => unpack(pack(manifest, "")).manifestText;

/** The manifest as fields, when the shell's packer writes exactly `text` for them. */
const asShellManifest = (text: string): ArtifactManifest | undefined => {
  try {
    const fields = JSON.parse(text) as ArtifactManifest;
    return shellText(fields) === text ? fields : undefined;
  } catch {
    return undefined;
  }
};

describe("the vectors' pack cases", () => {
  const byName = new Map(vectors.container.map((c) => [c.name, c]));
  const resolved = vectors.pack.map((p) => {
    if ("from" in p) {
      const from = byName.get(p.from);
      if (!from || !from.expect.opens) throw new Error(`${p.name}: ${p.from} is not a container case that opens`);
      const read = unpack(bytesOf(from.packed));
      return {
        name: p.name,
        manifest: from.expect.manifest,
        entry: from.expect.entry,
        source: encoder.encode(read.source),
        expect: { packs: true, bytes: from.bytes, sha256: from.sha256, packed: from.packed } as Packs,
      };
    }
    return { name: p.name, manifest: p.manifest, entry: p.entry, source: bytesOf(p.source), expect: p.expect };
  });
  const expressible = resolved.filter((p) => asShellManifest(p.manifest)?.entry === p.entry);

  it("the shell's packer can be handed those whose manifest it writes as given", () => {
    // Every fixture the shell packs, the backend's poll, the Ukrainian
    // counter. The rest hand a packer manifest TEXT the shell's never writes.
    expect(expressible.map((p) => p.name)).toEqual([
      "the fixture counter packs again to its own bytes",
      "the fixture conformance packs again to its own bytes",
      "the fixture probe packs again to its own bytes",
      "the fixture lab packs again to its own bytes",
      "the fixture motion packs again to its own bytes",
      "the backend's poll",
      "the shell's counter with a Ukrainian source counts its bytes",
    ]);
  });

  for (const p of expressible) {
    it(p.name, () => {
      const manifest = asShellManifest(p.manifest) as ArtifactManifest;
      const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(p.source);
      expect(p.expect.packs).toBe(true);
      const want = p.expect as Packs;
      const packed = pack(manifest, source);
      expect(packed.length).toBe(want.bytes);
      expect(sha256(packed)).toBe(want.sha256);
      if (want.packed) expect(Buffer.from(packed).equals(Buffer.from(bytesOf(want.packed)))).toBe(true);
      const read = unpack(packed);
      expect(read.manifestText).toBe(p.manifest);
      expect(read.source).toBe(source);
    });
  }
});

describe("every committed container the shell packs", () => {
  const dir = resolve(__dirname, "../../ios/Sources/SpiralAppTestArtifacts/artifacts");
  const containers = readdirSync(dir).filter((name) => name.endsWith(".spiralapp"));

  it("is among them", () => {
    expect(containers.sort()).toEqual(["conformance", "counter", "lab", "motion", "probe"].map((id) => `${id}.spiralapp`));
  });

  for (const name of containers) {
    it(`${name} opens, with the digest committed beside it`, () => {
      const bytes = Uint8Array.from(readFileSync(join(dir, name)));
      expect(readFileSync(join(dir, name.replace(/\.spiralapp$/, ".sha256")), "utf8").trim()).toBe(sha256(bytes));
      expect(open(bytes)).not.toHaveProperty("refused");
    });
  }
});

describe("what the shell's packer refuses", () => {
  const manifest: ArtifactManifest = {
    app_id: "counter",
    runtime: "1",
    entry: "app.jsx",
    aspect: "4:3",
    state_channel: "matrix",
    capabilities: ["state.shared.read"],
    limits: { max_state_bytes: 16384 },
  };
  const refusal = (run: () => unknown): string | undefined => {
    try {
      run();
      return undefined;
    } catch (error) {
      if (!(error instanceof ArtifactRefusal)) throw error;
      return error.refused;
    }
  };

  // The vectors' own entry names, each refused as manifest_unreadable there,
  // put in a whole manifest.
  const refusedEntries = vectors.pack.flatMap((p) => {
    if ("from" in p || p.expect.packs || p.expect.refused !== "manifest_unreadable") return [];
    try {
      const fields = JSON.parse(p.manifest) as { entry?: unknown };
      return Object.keys(fields).length === 1 && typeof fields.entry === "string" ? [fields.entry] : [];
    } catch {
      return [];
    }
  });

  it("an entry name the vectors refuse", () => {
    expect(refusedEntries.length).toBeGreaterThanOrEqual(8);
    for (const entry of refusedEntries) {
      expect(refusal(() => pack({ ...manifest, entry }, "x")), entry).toBe("manifest_unreadable");
    }
  });

  it("a manifest past 16 KiB, before it is read", () => {
    const base = encoder.encode(shellText({ ...manifest, app_id: "" })).length;
    const fits = { ...manifest, app_id: "a".repeat(MAX_MANIFEST_BYTES - base) };
    expect(encoder.encode(unpack(pack(fits, "x")).manifestText).length).toBe(MAX_MANIFEST_BYTES);
    expect(refusal(() => pack({ ...fits, app_id: `${fits.app_id}a` }, "x"))).toBe("manifest_too_large");
    expect(refusal(() => pack({ ...fits, entry: "../app.jsx" }, "x"))).toBe("manifest_too_large");
  });

  it("a container past 2 MiB, counted before the source is scanned", () => {
    const empty = pack(manifest, "").length;
    const fits = "a".repeat(MAX_ARTIFACT_BYTES - empty - 6);
    expect(pack(manifest, fits).length).toBe(MAX_ARTIFACT_BYTES);
    expect(refusal(() => pack(manifest, `${fits}a`))).toBe("too_large");
    expect(refusal(() => pack(manifest, `${fits}\ud800`))).toBe("too_large");
  });

  it("a source UTF-8 can't carry: a surrogate without its pair", () => {
    for (const source of ["\ud800", "x\udc00", "\ude00\ud83d"]) {
      expect(refusal(() => pack(manifest, source)), JSON.stringify(source)).toBe("source_not_utf8");
    }
    expect(unpack(pack(manifest, "😀")).source).toBe("😀");
  });
});
