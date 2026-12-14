// Copyright 2026 the Spiral authors. SPDX-License-Identifier: AGPL-3.0-or-later
// Removes WebRTC from every frame for good: CSP has no directive for it and its traffic doesn't
// go through the proxy. Every frame, at document start, page world.
// Verbatim from iOS's `SpiralAppWebViewHost.webRTCRemovalScript` (its comment says why each line is there);
// `src/host/guards.test.ts` (shell repo) holds the two equal. Shipped as is, never minified.
(function () {
  'use strict';
  var names = ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'RTCRtpSender', 'RTCRtpReceiver',
               'RTCRtpTransceiver', 'RTCIceCandidate', 'RTCSessionDescription', 'RTCCertificate', 'RTCDtlsTransport',
               'RTCIceTransport', 'RTCSctpTransport', 'RTCDTMFSender', 'RTCRtpScriptTransform', 'RTCEncodedAudioFrame',
               'RTCEncodedVideoFrame', 'RTCPeerConnectionIceEvent', 'RTCDataChannelEvent', 'RTCTrackEvent', 'RTCError'];
  Object.getOwnPropertyNames(window).forEach(function (name) {
    if (/^(webkit)?RTC/.test(name) && names.indexOf(name) < 0) names.push(name);
  });
  names.forEach(function (name) {
    try { delete window[name]; } catch (stays) {}
    try {
      Object.defineProperty(window, name, { value: undefined, writable: false, configurable: false, enumerable: false });
    } catch (locked) {}
  });
})();
