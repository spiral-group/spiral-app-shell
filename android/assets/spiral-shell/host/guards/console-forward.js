// Copyright 2026 the Spiral authors. SPDX-License-Identifier: AGPL-3.0-or-later
// Forwards the shell's console, uncaught errors and CSP refusals to the host as `spiral-host-request`
// events on the console channel. The shell's main frame, at document start, page world.
// Verbatim from iOS's `SpiralAppWebViewHost.consoleForwardingScript` (its comment says why each line is there);
// `src/host/guards.test.ts` (shell repo) holds the two equal. Shipped as is, never minified.
(function () {
  var relay = function (level, args) {
    try {
      document.dispatchEvent(new CustomEvent('spiral-host-request', {
        detail: {
          channel: 'console',
          body: {
            level: level,
            text: Array.prototype.map.call(args, function (a) {
              if (typeof a === 'string') return a;
              try { return JSON.stringify(a); } catch (e) { return String(a); }
            }).join(' ')
          }
        }
      }));
    } catch (e) { /* no relay in this frame */ }
  };
  ['log', 'info', 'warn', 'error', 'debug'].forEach(function (level) {
    var original = console[level];
    console[level] = function () {
      relay(level, arguments);
      if (original) original.apply(console, arguments);
    };
  });
  window.addEventListener('error', function (event) {
    relay('error', ['uncaught: ' + event.message + ' @ ' + event.filename + ':' + event.lineno]);
  });
  window.addEventListener('unhandledrejection', function (event) {
    relay('error', ['unhandled rejection: ' + event.reason]);
  });
  window.addEventListener('securitypolicyviolation', function (event) {
    relay('error', ['CSP blocked ' + event.blockedURI +
                    ' (directive: ' + event.violatedDirective + ')']);
  });
})();
