// Copyright 2026 the Spiral authors. SPDX-License-Identifier: AGPL-3.0-or-later
// Takes the clipboard away from every frame for good (corpus F11). Every frame, at document start,
// page world.
// Verbatim from iOS's `SpiralAppWebViewHost.clipboardRemovalScript` (its comment says why each line is there);
// `src/host/guards.test.ts` (shell repo) holds the two equal. Shipped as is, never minified.
(function () {
  'use strict';
  var apply = Reflect.apply;
  var define = Object.defineProperty;
  var toString = String;
  var toLowerCase = String.prototype.toLowerCase;
  var trim = String.prototype.trim;
  var stopImmediatePropagation = Event.prototype.stopImmediatePropagation;
  var lock = function (owner, name, value) {
    define(owner, name, { value: value, writable: false, configurable: false, enumerable: true });
  };
  var remove = function (owner, name) {
    try { delete owner[name]; } catch (stays) {}
    try { define(owner, name, { value: undefined, writable: false, configurable: false, enumerable: false }); } catch (locked) {}
  };
  remove(Navigator.prototype, 'clipboard');
  remove(navigator, 'clipboard');
  remove(window, 'Clipboard');
  remove(window, 'ClipboardItem');

  var refused = Object.create(null);
  refused.copy = refused.cut = refused.paste = true;
  // One conversion to a primitive, so an object can't name one command
  // to the check and another to WebKit.
  var named = function (command) { return toString(command); };
  var startsWith = String.prototype.startsWith;
  // Every paste variant WebKit's editor knows (PasteAsPlainText,
  // PasteAndMatchStyle, PasteAsQuotation) is the same door as paste.
  var isRefused = function (name) {
    var folded = apply(trim, apply(toLowerCase, name, []), []);
    return refused[folded] === true || apply(startsWith, folded, ['paste']);
  };
  var nativeExecCommand = Document.prototype.execCommand;
  var nativeQuerySupported = Document.prototype.queryCommandSupported;
  var nativeQueryEnabled = Document.prototype.queryCommandEnabled;
  lock(Document.prototype, 'execCommand', function execCommand(command, showUI, value) {
    var name = named(command);
    if (isRefused(name)) return false;
    return apply(nativeExecCommand, this, arguments.length > 2 ? [name, showUI, value] : arguments.length > 1 ? [name, showUI] : [name]);
  });
  lock(Document.prototype, 'queryCommandSupported', function queryCommandSupported(command) {
    var name = named(command);
    return isRefused(name) ? false : apply(nativeQuerySupported, this, [name]);
  });
  lock(Document.prototype, 'queryCommandEnabled', function queryCommandEnabled(command) {
    var name = named(command);
    return isRefused(name) ? false : apply(nativeQueryEnabled, this, [name]);
  });

  // The window's capture phase comes first for every node in the
  // document, and this listener is the first one registered there.
  var stop = function (event) { apply(stopImmediatePropagation, event, []); };
  window.addEventListener('copy', stop, true);
  window.addEventListener('cut', stop, true);
  window.addEventListener('paste', stop, true);
  try {
    define(ClipboardEvent.prototype, 'clipboardData', { get: function () { return null; }, configurable: false, enumerable: true });
  } catch (noClipboardEvent) {}
})();
