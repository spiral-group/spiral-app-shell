/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

THE MANIFEST A CATALOGUE TEMPLATE SHIPS. The pack writes it as TEXT
(`<id>/manifest.json`) and the app packs that text, byte for byte, with the
compiled module (`app.js`): the same manifest a generated draft carries,
named for the template. Key order is the wire order (container.rs).

The text is read here as every reader reads a container's manifest
(`readManifestText`: the 16 KiB cap, strict UTF-8 and JSON, the entry
rule), so a template whose manifest an app would refuse is refused by the
pack instead of shipping (`eval/catalog-manifest.test.ts`).
*/
import { readManifestText } from "../src/artifact/container.ts";

/**
 * The manifest text for a template, or an ArtifactRefusal saying why no app
 * would read it.
 * @param {{ id: string, runtime: string, aspect: string, capabilities: readonly string[] }} template
 * @returns {string}
 */
export function templateManifest({ id, runtime, aspect, capabilities }) {
  const text = JSON.stringify({
    app_id: `tpl-${id}`,
    runtime,
    // The module the client packs is the compiled one (`module` in the
    // index). An app built before it reads `source` and packs that under
    // this name, and its frame compiles whatever it gets, as it always has.
    entry: "app.js",
    aspect,
    state_channel: "matrix",
    capabilities: [...capabilities],
    limits: { max_state_bytes: 16384 },
  });
  readManifestText(text);
  return text;
}
