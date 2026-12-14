// Copyright 2026 the Spiral authors. SPDX-License-Identifier: AGPL-3.0-or-later
// Android's relay between the shell and the native host (W9 § 8.6). Installed by the host with
// `WebViewCompat.addJavaScriptOnEvent(…, INJECTION_EVENT_DOCUMENT_START, setOf(<shell origin>), world)` in the
// isolated execution world `spiral-app-host`, where `addWebMessageListener` put the native object `spiralHost`.
// Worlds share the DOM, not globals: the shell (page world) and this relay speak in DOM events on the shell's
// document, and everything that crosses is a string or a plain object of strings.
//
//   shell -> native   `spiral-host-request` {id, body:{method, args, userActivation}}  -> {t:"req", id, body}
//                     `spiral-host-request` {channel:"console", body:{level, text}}    -> {t:"log", body}
//                     `spiral-host-result`  {id, ok, value | error}                   -> {t:"result", id, ok, …}
//   native -> shell   {t:"reply", id, payload}  -> `spiral-host-reply` {id, payload}   (src/shell/transport.ts)
//                     {t:"call", id, method, args} -> `spiral-host-call` {id, method, args} (src/shell/host-channel.ts)
//   at start          {t:"hello"}, which is how native gets the reply proxy it answers on.
//
// Main frame only: a post's frame has an opaque origin, which the listener's origin rule never matches, and this
// returns at once in any frame that isn't the top one. Anything malformed is dropped here; native checks every
// message again (`isMainFrame`, the source origin, the shape) and is the authority.
(function () {
  'use strict';
  if (window !== window.top) return;
  var host = window.spiralHost;
  if (!host || typeof host.postMessage !== 'function') return;
  // Never reachable from the page world when the host uses the isolated world; if it ever were, it goes.
  try { delete window.spiralHost; } catch (stays) {}

  var MAX_LOG = 2000;
  var stringify = JSON.stringify;
  var parse = JSON.parse;
  // True when the message left; false when the native object refused it (the host went away).
  var send = function (message) {
    try { host.postMessage(stringify(message)); return true; } catch (gone) { return false; }
  };
  // A request that can't leave is answered at once, as iOS's relay does, rather than waiting out the
  // transport's 30 s; the shell turns it into the app's `unavailable`.
  var unavailable = function (id, why) {
    document.dispatchEvent(new CustomEvent('spiral-host-reply', {
      detail: { id: id, payload: stringify({ ok: false, code: 'unavailable', message: why }) }
    }));
  };
  var isString = function (value) { return typeof value === 'string'; };
  var isObject = function (value) { return typeof value === 'object' && value !== null; };

  document.addEventListener('spiral-host-request', function (event) {
    var detail = event.detail;
    if (!isObject(detail) || !isObject(detail.body)) return;
    var body = detail.body;
    if (detail.channel === 'console') {
      if (!isString(body.text)) return;
      send({ t: 'log', body: { level: isString(body.level) ? body.level.slice(0, 16) : 'log', text: body.text.slice(0, MAX_LOG) } });
      return;
    }
    if (!isString(detail.id) || !isString(body.method) || !isString(body.args) || typeof body.userActivation !== 'boolean') return;
    if (!send({ t: 'req', id: detail.id, body: { method: body.method, args: body.args, userActivation: body.userActivation } })) {
      unavailable(detail.id, 'host unreachable');
    }
  });

  document.addEventListener('spiral-host-result', function (event) {
    var detail = event.detail;
    if (!isObject(detail) || !isString(detail.id) || typeof detail.ok !== 'boolean') return;
    if (detail.ok) {
      if (!isString(detail.value)) return;
      send({ t: 'result', id: detail.id, ok: true, value: detail.value });
    } else {
      send({ t: 'result', id: detail.id, ok: false, error: isString(detail.error) ? detail.error : 'failed' });
    }
  });

  host.onmessage = function (event) {
    var message;
    if (!isString(event.data)) return;
    try { message = parse(event.data); } catch (notJson) { return; }
    if (!isObject(message) || !isString(message.id)) return;
    if (message.t === 'reply') {
      if (!isString(message.payload)) return;
      document.dispatchEvent(new CustomEvent('spiral-host-reply', { detail: { id: message.id, payload: message.payload } }));
    } else if (message.t === 'call') {
      if (!isString(message.method) || !isString(message.args)) return;
      document.dispatchEvent(new CustomEvent('spiral-host-call', { detail: { id: message.id, method: message.method, args: message.args } }));
    }
  };

  send({ t: 'hello' });
})();
