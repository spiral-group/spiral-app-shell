/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

Brief 0066 / ADR-0007 § 5.12. What an Interactive Post's artifact IS, as
bytes.

An artifact is a manifest and one module. Its identity is the SHA-256 of the
packed bytes, so three independent implementations — this packer, the Rust
one the agent will use, and the Swift unpacker — must produce and read the
same bytes from the same contents, forever.

That is why it is not tar and not zip. Both carry timestamps, permissions and
compression choices; none of those may change an identity, and all of them
differ between writers. The format below has nothing in it that is not the
contents:

    SPIRALv1\n
    manifest.json\n<decimal byte count>\n<bytes>
    app.jsx\n<decimal byte count>\n<bytes>

Entry order is fixed by the specification rather than by the writer. Byte
counts are of the UTF-8 bytes, not of the JavaScript string's length — the
two differ the moment an app contains a non-ASCII character, which for us is
the common case rather than the exotic one.
*/

/**
 * Capabilities a v1 artifact may ask for. Mirrors `SpiralAppCapability` —
 * and the mirror is checked by `scripts/check-capabilities.mjs`, because it
 * stopped being one: step 6.12 added the hand and the full screen here in
 * the shell's protocol but left this list, and the backend's, behind.
 */
export const V1_CAPABILITIES = [
  "app.context.read",
  "members.basic.read",
  "state.shared.read",
  "state.shared.write",
  "state.private.read",
  "state.private.write",
  "time.read",
  "ui.haptic",
  "ui.expand",
] as const;

export type ArtifactCapability = (typeof V1_CAPABILITIES)[number];

/**
 * What an artifact declares about itself.
 *
 * `capabilities` is a REQUEST. The host grants what it grants and refuses the
 * mount if an artifact asks for more than the runtime offers — an app that
 * expects a capability it will not get is better not started than started
 * half-working.
 */
export interface ArtifactManifest {
  readonly app_id: string;
  /** Runtime major version this was written against. */
  readonly runtime: string;
  /** Always `app.jsx` in v1; named so the format can outlive that. */
  readonly entry: string;
  /** `w:h`, e.g. `4:3`. The host sizes the row from it before loading. */
  readonly aspect: string;
  readonly state_channel: "matrix" | "private";
  readonly capabilities: readonly ArtifactCapability[];
  readonly limits: { readonly max_state_bytes: number };
}

export const MAGIC = "SPIRALv1";

/**
 * The limits every reader and packer holds, from the SDK's posts crate
 * (`spiral-app-artifact`, `limits` in its W9 vectors). A container past
 * MAX_ARTIFACT_BYTES is refused before a byte of it is read; a manifest past
 * MAX_MANIFEST_BYTES on its byte count, before its body is read.
 */
export const MAX_ARTIFACT_BYTES = 2 * 1024 * 1024;
export const MAX_MANIFEST_BYTES = 16 * 1024;
/** Seven digits hold every count a container of MAX_ARTIFACT_BYTES can have. */
export const MAX_COUNT_DIGITS = 7;
export const MAX_ENTRY_BYTES = 64;
/** How deep a manifest's lists and objects may nest. */
export const MAX_MANIFEST_DEPTH = 127;

/** The first entry's name. */
export const MANIFEST_ENTRY = "manifest.json";

/** Why bytes are not a container (the vectors' `not_a_container` reasons). */
export type ContainerFault =
  | "wrong_magic"
  /** A name or a count without its newline, or a body past the end. */
  | "truncated"
  /** A count out of the grammar `0|[1-9][0-9]*`, at most seven digits. */
  | "byte_count"
  | "manifest_not_first"
  | "manifest_too_large"
  | "entry_not_named"
  | "trailing_bytes"
  | "source_not_utf8";

/**
 * Why bytes don't open, or a manifest and a module don't pack, named as the
 * vectors name it. Opening: `too_large`, `not_a_container` (with `reason`),
 * `manifest_unreadable`. Packing: `manifest_too_large`, `manifest_unreadable`,
 * `entry_not_named`, `too_large`, `source_not_utf8`. This reader is never
 * handed a claimed digest, so it never says `digest_mismatch`: whoever holds
 * the claim compares it, after the size and before the contents.
 */
export type RefusalKind =
  | "too_large"
  | "not_a_container"
  | "manifest_unreadable"
  | "manifest_too_large"
  | "entry_not_named"
  | "source_not_utf8";

// Plain fields, not parameter properties: the scripts load this file with
// Node's type stripping, which refuses those.
export class ArtifactRefusal extends Error {
  readonly refused: RefusalKind;
  readonly reason: ContainerFault | undefined;
  readonly byteCount: number | undefined;

  constructor(refused: RefusalKind, message: string, reason?: ContainerFault, byteCount?: number) {
    super(`artifact: ${message}`);
    this.name = "ArtifactRefusal";
    this.refused = refused;
    this.reason = reason;
    this.byteCount = byteCount;
  }
}

const fault = (reason: ContainerFault, message: string): ArtifactRefusal =>
  new ArtifactRefusal("not_a_container", message, reason);

const encoder = new TextEncoder();

/**
 * Strict UTF-8: no overlong form, no surrogate, no cut character, and a
 * leading byte-order mark kept as the character it is (a source may start
 * with one; a manifest that does is not JSON).
 */
const utf8 = (bytes: Uint8Array): string | undefined => {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return undefined;
  }
};

/** Under the `u` flag a surrogate class matches only a surrogate without its pair. */
const LONE_SURROGATE = /[\uD800-\uDFFF]/u;

const concat = (parts: readonly Uint8Array[]): Uint8Array => {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((byte, index) => byte === b[index]);

const entry = (name: string, body: Uint8Array): Uint8Array =>
  concat([encoder.encode(`${name}\n${body.length}\n`), body]);

/** How many bytes a container with bodies and an entry name of these lengths takes. */
const packedByteCount = (manifestBytes: number, entryBytes: number, sourceBytes: number): number => {
  const header = (name: number, body: number) => name + 1 + String(body).length + 1 + body;
  return MAGIC.length + 1 + header(MANIFEST_ENTRY.length, manifestBytes) + header(entryBytes, sourceBytes);
};

/**
 * A byte count as every packer writes one: `0`, or a digit 1 to 9 followed
 * by digits, at most MAX_COUNT_DIGITS of them. No sign, no space, no leading
 * zero, no other notation, no other script's digits.
 */
const byteCount = (line: Uint8Array): number | undefined => {
  if (line.length === 0 || line.length > MAX_COUNT_DIGITS) return undefined;
  if (line[0] === 0x30 && line.length > 1) return undefined;
  let count = 0;
  for (const byte of line) {
    if (byte < 0x30 || byte > 0x39) return undefined;
    count = count * 10 + (byte - 0x30);
  }
  return count;
};

const DEVICE_STEMS = new Set(["con", "prn", "aux", "nul"]);

/**
 * Whether `name` may name a container's entry: one lowercase file name with
 * one extension, never a path. 1 to MAX_ENTRY_BYTES bytes of the form
 * `[a-z0-9][a-z0-9_-]*` `.` `[a-z0-9]+`, whose stem is no Windows device
 * name, and not `manifest.json`.
 */
export const entryNameAllowed = (name: string): boolean => {
  const match = /^([a-z0-9][a-z0-9_-]*)\.[a-z0-9]+$/.exec(name);
  const stem = match?.[1];
  return (
    stem !== undefined &&
    name.length <= MAX_ENTRY_BYTES &&
    !DEVICE_STEMS.has(stem) &&
    !/^(com|lpt)[0-9]$/.test(stem) &&
    name !== MANIFEST_ENTRY
  );
};

/**
 * Whether `text` is one JSON document as the SDK's reader (`spiral-json`)
 * reads one: RFC 8259 with JSON's four spaces only, no member named twice in
 * an object (compared as decoded), no number a double can't hold, no escaped
 * surrogate without its pair, and at most MAX_MANIFEST_DEPTH lists and
 * objects open at once. Read without recursion, so a manifest of open
 * brackets costs no stack.
 */
const isStrictJson = (text: string): boolean => {
  const length = text.length;
  let at = 0;
  type Frame = { kind: "array" } | { kind: "object"; names: Set<string>; pending: string };
  const open: Frame[] = [];

  const space = () => {
    for (;;) {
      const code = text.charCodeAt(at);
      if (code !== 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) return;
      at += 1;
    }
  };
  const hex = (): number | undefined => {
    const digits = text.slice(at, at + 4);
    if (!/^[0-9a-fA-F]{4}$/.test(digits)) return undefined;
    at += 4;
    return Number.parseInt(digits, 16);
  };
  const string = (): string | undefined => {
    if (text[at] !== '"') return undefined;
    at += 1;
    let out = "";
    for (;;) {
      if (at >= length) return undefined;
      const code = text.charCodeAt(at);
      if (code === 0x22) {
        at += 1;
        return out;
      }
      if (code < 0x20) return undefined;
      if (code !== 0x5c) {
        out += text[at];
        at += 1;
        continue;
      }
      const escape = text[at + 1];
      at += 2;
      const simple: Record<string, string> = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
      if (escape !== undefined && escape in simple) {
        out += simple[escape];
        continue;
      }
      if (escape !== "u") return undefined;
      const first = hex();
      if (first === undefined) return undefined;
      if (first >= 0xd800 && first < 0xdc00) {
        if (text[at] !== "\\" || text[at + 1] !== "u") return undefined;
        at += 2;
        const second = hex();
        if (second === undefined || second < 0xdc00 || second >= 0xe000) return undefined;
        out += String.fromCharCode(first, second);
      } else if (first >= 0xdc00 && first < 0xe000) {
        return undefined;
      } else {
        out += String.fromCharCode(first);
      }
    }
  };
  const memberName = (): string | undefined => {
    const name = string();
    if (name === undefined) return undefined;
    space();
    if (text[at] !== ":") return undefined;
    at += 1;
    return name;
  };
  const NUMBER = /-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;
  const scalar = (): boolean => {
    for (const word of ["true", "false", "null"]) {
      if (text.startsWith(word, at)) {
        at += word.length;
        return true;
      }
    }
    if (text[at] === '"') return string() !== undefined;
    NUMBER.lastIndex = at;
    const number = NUMBER.exec(text);
    if (!number) return false;
    at += number[0].length;
    return Number.isFinite(Number(number[0]));
  };

  for (;;) {
    space();
    if (at >= length) return false;
    const opening = text[at];
    if (opening === "[" || opening === "{") {
      at += 1;
      space();
      // An empty list or object counts as a level like any other.
      if (open.length >= MAX_MANIFEST_DEPTH) return false;
      if (text[at] === (opening === "[" ? "]" : "}")) {
        at += 1;
      } else if (opening === "[") {
        open.push({ kind: "array" });
        continue;
      } else {
        const name = memberName();
        if (name === undefined) return false;
        open.push({ kind: "object", names: new Set(), pending: name });
        continue;
      }
    } else if (!scalar()) {
      return false;
    }

    // A value ended: put it in its container, and close what it ends.
    for (;;) {
      space();
      const frame = open[open.length - 1];
      if (frame === undefined) return at === length;
      if (frame.kind === "object") {
        if (frame.names.has(frame.pending)) return false;
        frame.names.add(frame.pending);
      }
      if (text[at] === ",") {
        at += 1;
        if (frame.kind === "object") {
          space();
          const name = memberName();
          if (name === undefined) return false;
          frame.pending = name;
        }
        break;
      }
      if (text[at] !== (frame.kind === "array" ? "]" : "}")) return false;
      at += 1;
      open.pop();
    }
  }
};

/**
 * What a reader takes from a manifest: its text as written, and its members.
 * Only `entry` is checked here; every other field is as written, and the
 * mount decides what it makes of them.
 */
export type ManifestFields = { readonly entry: string } & Readonly<Record<string, unknown>>;

/**
 * A manifest's bytes read as every reader reads them, or undefined: strict
 * UTF-8 without a byte-order mark, one strict JSON object, and an `entry`
 * that is a string naming an allowed entry.
 */
const readManifest = (bytes: Uint8Array): { text: string; fields: ManifestFields } | undefined => {
  const text = utf8(bytes);
  if (text === undefined || !isStrictJson(text)) return undefined;
  const value: unknown = JSON.parse(text);
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const entryName: unknown = (value as Record<string, unknown>)["entry"];
  if (typeof entryName !== "string" || !entryNameAllowed(entryName)) return undefined;
  return { text, fields: value as ManifestFields };
};

/**
 * A manifest's text read as a container's manifest is read, the SDK's
 * `Manifest::from_json`: no more than MAX_MANIFEST_BYTES of UTF-8, refused
 * on its size before it is read (`manifest_too_large`), then as `unpack`
 * reads it (`manifest_unreadable`, a surrogate without its pair included,
 * which UTF-8 can't carry). What `pack` and the catalogue's pack check the
 * manifest TEXT they write with, so no text reaches an app unread.
 */
export const readManifestText = (text: string): ManifestFields => {
  // A lone surrogate encodes as U+FFFD's three bytes, as many as it would
  // take itself, so the size holds before the text is read.
  const bytes = encoder.encode(text);
  if (bytes.length > MAX_MANIFEST_BYTES) {
    throw new ArtifactRefusal("manifest_too_large", `a manifest of ${bytes.length} bytes is past ${MAX_MANIFEST_BYTES}`);
  }
  const read = LONE_SURROGATE.test(text) ? undefined : readManifest(bytes);
  if (read === undefined) throw new ArtifactRefusal("manifest_unreadable", "the manifest can't be read");
  return read.fields;
};

/** How many bytes `text` takes as UTF-8, a lone surrogate as U+FFFD's three; counted, not encoded. */
const utf8Length = (text: string): number => {
  let bytes = 0;
  for (let at = 0; at < text.length; at += 1) {
    const code = text.charCodeAt(at);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code < 0xdc00 && (text.charCodeAt(at + 1) & 0xfc00) === 0xdc00) {
      bytes += 4;
      at += 1;
    } else bytes += 3;
  }
  return bytes;
};

/**
 * Whether `manifest` holds what its type says, for callers the compiler
 * doesn't check (the `.mjs` scripts): every field a string,
 * `capabilities` strings, `max_state_bytes` a whole number a double holds
 * exactly. Without this a missing field throws a TypeError, or vanishes
 * from the text, and a NaN is written as `null`.
 */
const wellFormed = (manifest: ArtifactManifest): boolean => {
  const fields = manifest as unknown as Record<string, unknown>;
  const limits = fields["limits"] as Record<string, unknown> | null | undefined;
  return (
    ["app_id", "runtime", "entry", "aspect", "state_channel"].every((key) => typeof fields[key] === "string") &&
    Array.isArray(fields["capabilities"]) &&
    (fields["capabilities"] as unknown[]).every((capability) => typeof capability === "string") &&
    typeof limits === "object" &&
    limits !== null &&
    Number.isSafeInteger(limits["max_state_bytes"]) &&
    (limits["max_state_bytes"] as number) >= 0
  );
};

/**
 * Pack a manifest and a module into artifact bytes.
 *
 * The manifest is serialised HERE rather than taken as text, so its key order
 * is this function's and not the caller's. Two callers writing the same
 * manifest must produce the same digest, and `JSON.stringify` over an object
 * literal preserves insertion order — which is the caller's, not ours.
 *
 * What a reader would refuse is refused here instead (ArtifactRefusal), in
 * the vectors' order: a manifest past MAX_MANIFEST_BYTES, one a reader can't
 * read (its entry name included), a container past MAX_ARTIFACT_BYTES, and a
 * source that is not text UTF-8 can carry (a surrogate without its pair). The
 * entry is always the one the manifest names, so `entry_not_named` can't
 * happen here. Fields that aren't what their type says (an untyped caller's)
 * are `manifest_unreadable` before there is any text to measure.
 *
 * The size is decided before the source is encoded or scanned for
 * surrogates. A source whose UTF-16 length times three fits (no unit takes
 * more than three bytes) fits; any other has its UTF-8 length counted,
 * without encoding it, so the refusal carries the exact count.
 */
export const pack = (manifest: ArtifactManifest, source: string): Uint8Array => {
  if (!wellFormed(manifest)) {
    throw new ArtifactRefusal("manifest_unreadable", "the manifest's fields are not what a manifest holds");
  }
  const manifestJSON = JSON.stringify({
    app_id: manifest.app_id,
    runtime: manifest.runtime,
    entry: manifest.entry,
    aspect: manifest.aspect,
    state_channel: manifest.state_channel,
    capabilities: [...manifest.capabilities],
    limits: { max_state_bytes: manifest.limits.max_state_bytes },
  });
  readManifestText(manifestJSON);
  const manifestBytes = encoder.encode(manifestJSON);
  const entryBytes = encoder.encode(manifest.entry).length;

  const atMost = packedByteCount(manifestBytes.length, entryBytes, source.length * 3);
  if (atMost > MAX_ARTIFACT_BYTES) {
    const total = packedByteCount(manifestBytes.length, entryBytes, utf8Length(source));
    if (total > MAX_ARTIFACT_BYTES) {
      throw new ArtifactRefusal("too_large", `the container would be ${total} bytes, past ${MAX_ARTIFACT_BYTES}`, undefined, total);
    }
  }
  if (LONE_SURROGATE.test(source)) {
    throw new ArtifactRefusal("source_not_utf8", "the source holds a surrogate without its pair, which UTF-8 can't carry");
  }

  return concat([encoder.encode(`${MAGIC}\n`), entry(MANIFEST_ENTRY, manifestBytes), entry(manifest.entry, encoder.encode(source))]);
};

export interface UnpackedArtifact {
  /** The manifest's members, as written; only `entry` is checked. */
  readonly manifest: ManifestFields;
  /** The manifest's text, exactly as packed. */
  readonly manifestText: string;
  readonly source: string;
}

/**
 * Read artifact bytes back, by the SDK's rules (its W9 vectors' `container`
 * section; `container.vectors.test.ts` runs every case). The first check that
 * fails names the refusal (ArtifactRefusal), in this order: size, the magic,
 * the first entry's name, its count, the count against MAX_MANIFEST_BYTES,
 * its body, the manifest, the second entry's name (the manifest's `entry`,
 * compared as bytes), its count, its body, trailing bytes, the source's
 * UTF-8. The digest comes between the size and the magic, and is compared by
 * whoever holds the claim.
 *
 * Exists so the packer can be tested against a reader rather than against a
 * golden blob — a golden blob agrees with whatever produced it, including a
 * bug. The apps read through the SDK; this one keeps the format honest on
 * this side of the wire.
 */
export const unpack = (bytes: Uint8Array): UnpackedArtifact => {
  if (bytes.length > MAX_ARTIFACT_BYTES) {
    throw new ArtifactRefusal("too_large", `${bytes.length} bytes is past ${MAX_ARTIFACT_BYTES}`, undefined, bytes.length);
  }

  // Checked before anything is parsed, so something that is not a container
  // at all says so — rather than failing later with whatever the first
  // mis-parse happens to be, which is a worse thing to read in a log.
  const magic = encoder.encode(`${MAGIC}\n`);
  if (!sameBytes(bytes.subarray(0, magic.length), magic)) throw fault("wrong_magic", "not a SPIRALv1 container");

  let offset = magic.length;

  const line = (): Uint8Array => {
    const newline = bytes.indexOf(0x0a, offset);
    if (newline === -1) throw fault("truncated", "truncated before a newline");
    const read = bytes.subarray(offset, newline);
    offset = newline + 1;
    return read;
  };

  /** An entry's `name\ncount\n`, whose name must be `expected`: its count. */
  const header = (expected: string, wrongName: ContainerFault): number => {
    if (!sameBytes(line(), encoder.encode(expected))) {
      throw fault(wrongName, wrongName === "manifest_not_first" ? "expected manifest.json first" : `the manifest names ${expected}, the container carries another entry`);
    }
    const count = byteCount(line());
    if (count === undefined) throw fault("byte_count", `${expected} has a byte count out of the grammar`);
    return count;
  };

  const body = (name: string, count: number): Uint8Array => {
    if (count > bytes.length - offset) throw fault("truncated", `${name} claims ${count} bytes and the container is shorter`);
    const read = bytes.subarray(offset, offset + count);
    offset += count;
    return read;
  };

  const manifestCount = header(MANIFEST_ENTRY, "manifest_not_first");
  if (manifestCount > MAX_MANIFEST_BYTES) {
    throw fault("manifest_too_large", `a manifest of ${manifestCount} bytes is past ${MAX_MANIFEST_BYTES}`);
  }
  const manifest = readManifest(body(MANIFEST_ENTRY, manifestCount));
  if (manifest === undefined) throw new ArtifactRefusal("manifest_unreadable", "the manifest can't be read");

  const sourceCount = header(manifest.fields.entry, "entry_not_named");
  const sourceBytes = body(manifest.fields.entry, sourceCount);

  // Trailing bytes mean the writer and this reader disagree about the format,
  // which is exactly the disagreement a digest cannot detect on its own.
  if (offset !== bytes.length) throw fault("trailing_bytes", `${bytes.length - offset} bytes after the last entry`);

  // After the structure, so a container that is not one says so first.
  const source = utf8(sourceBytes);
  if (source === undefined) throw fault("source_not_utf8", "the source is not UTF-8");

  return { manifest: manifest.fields, manifestText: manifest.text, source };
};
