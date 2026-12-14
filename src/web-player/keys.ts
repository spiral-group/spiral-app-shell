/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

THE WEB PLAYER'S KEYS, in a post's own frame.

A sandboxed frame keeps its keys: once the visitor has tapped into a post,
Esc reaches only the post's document, never the landing's dialog around the
player. This script, loaded into each post document the player builds (not
the app's: on the phone there is no dialog to close), tells the shell
document above it, where `phone.ts` passes it on to the player, which tells
the page. It reads nothing and sends nothing else.
*/

// Esc, and not the one that ends an IME composition: WebKit sends that one
// after compositionend, with isComposing false but keyCode 229.
const isEscape = (event: KeyboardEvent): boolean => event.key === "Escape" && !event.isComposing && event.keyCode !== 229;
addEventListener("keydown", (event) => {
  if (isEscape(event)) parent.postMessage({ spiralPlayer: "escape" }, "*");
});
