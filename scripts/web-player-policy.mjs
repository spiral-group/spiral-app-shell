/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

The web player's Content-Security-Policy (docs/WEB_PLAYER.md). One copy:
`build-web-player.mjs` records both lines in BUILD.json and writes APP_POLICY
into every template's document, `serve-web-player.mjs` sends them, and the
backend's Caddyfile sets the same lines (a test there reads BUILD.json and
compares).

Nothing reaches any network: `connect-src 'none'`, no exceptions. `blob:`
scripts are how the runtime imports a module it has linked; inline styles
are how posts style themselves — both as on the phone
(`SpiralAppSchemeHandler.artifactPolicy`). No `frame-ancestors`: a phone is
framed by the player, whose origin is opaque inside a sandboxed iframe, and
an opaque origin matches no source.
*/

const common = [
  "default-src 'self'",
  "script-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "media-src 'self' blob:",
  "connect-src 'none'",
  "worker-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
];

/** The player page and its phones (the shell): they frame what they host. */
export const POLICY = [...common, "frame-src 'self'", "child-src 'self'"].join("; ");

/**
 * A template's document and the runtime it loads: the post's own frame, as
 * the app's `artifactPolicy`. It may frame nothing — a nested frame would be a
 * fresh realm where the runtime's hardening never ran.
 */
export const APP_POLICY = [...common, "frame-src 'none'", "child-src 'none'"].join("; ");

/**
 * What the server sends as a header: the same lines plus `sandbox
 * allow-scripts`, so a player or a post opened directly (a link, a page that
 * frames it without a sandbox) still runs in an opaque origin, never on the
 * homeserver's origin beside its auth and API routes. `sandbox` has no effect
 * in a `<meta>` policy, so documents keep the plain lines above.
 */
const SANDBOX = "sandbox allow-scripts";
export const POLICY_HEADER = `${POLICY}; ${SANDBOX}`;
export const APP_POLICY_HEADER = `${APP_POLICY}; ${SANDBOX}`;
