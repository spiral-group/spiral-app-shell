// Copyright 2026 the Spiral authors. SPDX-License-Identifier: AGPL-3.0-or-later
// Refuses every activation of a link (`a`, `area`, SVG `a`) in every frame: no post follows a link,
// by a tap or by its script (corpus F1); what its locked `click` and `dispatchEvent` can reach opens no
// picker either (the runtime's popups.ts). Every frame, at document start, page world.
// Verbatim from iOS's `SpiralAppWebViewHost.linkGuardScript` (its comment says why each line is there);
// `src/host/guards.test.ts` (shell repo) holds the two equal. Shipped as is, never minified.
(function () {
  'use strict';
  var apply = Reflect.apply;
  var describe = Object.getOwnPropertyDescriptor;
  var lock = function (owner, name, value) {
    Object.defineProperty(owner, name, { value: value, writable: false, configurable: false, enumerable: true });
  };
  var get = function (owner, name) { return describe(owner, name).get; };
  var nodeType = get(Node.prototype, 'nodeType');
  var parentNode = get(Node.prototype, 'parentNode');
  var localName = get(Element.prototype, 'localName');
  var shadowHost = get(ShadowRoot.prototype, 'host');
  var elementSlot = get(Element.prototype, 'assignedSlot');
  var textSlot = get(Text.prototype, 'assignedSlot');
  var querySelector = Element.prototype.querySelector;
  var composedPath = Event.prototype.composedPath;
  var preventDefault = Event.prototype.preventDefault;
  var nativeDispatch = EventTarget.prototype.dispatchEvent;
  var nativeClick = HTMLElement.prototype.click;
  var nativeAttachShadow = Element.prototype.attachShadow;
  var assign = Object.assign;
  var refuse = function () { throw new TypeError('not available in a post'); };
  var prototypeOf = Object.getPrototypeOf;
  var typeErrorPrototype = TypeError.prototype;
  // The engine refuses a `this` or an argument of the wrong kind with a
  // TypeError: that is the one throw a check below may take as an answer.
  // Any other, such as a stack the post ran nearly dry first, goes on up and
  // the activation doesn't happen.
  var wrongKind = function (error) { return prototypeOf(error) === typeErrorPrototype; };
  var onlyWrongKind = function (error) { if (!wrongKind(error)) throw error; };
  var isLink = function (node) {
    var name = apply(localName, node, []);
    return name === 'a' || name === 'area';
  };
  var labelControl = get(HTMLLabelElement.prototype, 'control');
  // A label forwards its click to its control, wherever that is: inside
  // the label or named by `for`, inside a link either way.
  var labelReachesLink = function (label) {
    if (apply(querySelector, label, ['a, area'])) return true;
    var control = null;
    try { control = apply(labelControl, label, []); } catch (notALabel) { onlyWrongKind(notALabel); return false; }
    return !!control && touchesLink(control, true);
  };
  // Whether `target` is a node; anything else the native method refuses
  // itself, with the TypeError this check takes as its answer.
  var isNode = function (target) {
    try { apply(nodeType, target, []); } catch (notANode) { onlyWrongKind(notANode); return false; }
    return true;
  };
  // The event path's own walk: a slot before a parent, a shadow root's host.
  // Any throw on the way counts as a link: the activation doesn't happen.
  var touchesLink = function (target, fromLabel) {
    if (!isNode(target)) return false;
    var node = target;
    try {
      for (var depth = 0; node; depth++) {
        if (depth > 4096) return true;
        var type = apply(nodeType, node, []);
        if (type === 1 && isLink(node)) return true;
        if (type === 1 && !fromLabel && apply(localName, node, []) === 'label' && labelReachesLink(node)) return true;
        var next = type === 1 ? apply(elementSlot, node, []) : type === 3 ? apply(textSlot, node, []) : null;
        if (!next) next = apply(parentNode, node, []);
        if (!next && type === 11) {
          try { next = apply(shadowHost, node, []); } catch (notShadow) { onlyWrongKind(notShadow); next = null; }
        }
        node = next;
      }
    } catch (failed) {
      return true;
    }
    return false;
  };
  // The runtime's popup guard (popups.ts) can't wrap the `click` and
  // `dispatchEvent` locked below, so they coerce by its rule: whatever the
  // activation can reach whose type opens a picker becomes a text field.
  // Without this a field outside the document, which no observer sees,
  // raised its picker through `HTMLElement.prototype.click.call(field)`.
  var namespace = get(Element.prototype, 'namespaceURI');
  var queries = [Element.prototype.querySelectorAll, Document.prototype.querySelectorAll, DocumentFragment.prototype.querySelectorAll];
  var listLength = get(NodeList.prototype, 'length');
  var listItem = NodeList.prototype.item;
  var getAttribute = Element.prototype.getAttribute;
  var setAttribute = Element.prototype.setAttribute;
  var charCode = String.prototype.charCodeAt;
  var pickerTypes = ['date', 'time', 'datetime-local', 'month', 'week', 'color', 'file'];
  // ASCII case-insensitive, as the browser matches the attribute.
  var opensPicker = function (value) {
    for (var t = 0; t < pickerTypes.length; t++) {
      var type = pickerTypes[t];
      if (value.length !== type.length) continue;
      for (var i = 0; i < type.length; i++) {
        var code = apply(charCode, value, [i]);
        if (code >= 65 && code <= 90) code += 32;
        if (code !== apply(charCode, type, [i])) break;
      }
      if (i === type.length) return true;
    }
    return false;
  };
  var isField = function (node) {
    return apply(nodeType, node, []) === 1 && apply(localName, node, []) === 'input' &&
      apply(namespace, node, []) === 'http://www.w3.org/1999/xhtml';
  };
  // 1 when the field had to be turned, else 0.
  var coerce = function (field) {
    var type = apply(getAttribute, field, ['type']);
    if (type === null || !opensPicker(type)) return 0;
    apply(setAttribute, field, ['type', 'text']);
    return 1;
  };
  // Every field in one tree; a query doesn't enter the shadow roots in it.
  var coerceTree = function (root) {
    var turned = isField(root) ? coerce(root) : 0;
    var found = null;
    for (var q = 0; q < queries.length && !found; q++) {
      try { found = apply(queries[q], root, ['input[type]']); } catch (notThisKind) { onlyWrongKind(notThisKind); }
    }
    if (!found) return turned;
    for (var f = 0, count = apply(listLength, found, []); f < count; f++) turned += coerce(apply(listItem, found, [f]));
    return turned;
  };
  var create = Object.create;
  // The walk `touchesLink` takes, the event path's: a slot before a parent,
  // a shadow root's host. It turns every field on it, every label's control
  // on it, and every field in each tree it passes through whose root it
  // reaches (the document's are the runtime's observer's and listeners').
  // It records the nodes it went through in `path` (no prototype, so no
  // setter of the post's runs) and returns how many fields it turned.
  // Anything deeper than its 4096 steps `touchesLink` refuses.
  var walk = function (target, path) {
    var node = target;
    var turned = 0;
    var count = 0;
    path.label = false;
    for (var depth = 0; node && depth <= 4096; depth++) {
      path[count++] = node;
      var type = apply(nodeType, node, []);
      if (isField(node)) turned += coerce(node);
      else if (type === 1 && apply(localName, node, []) === 'label') {
        path.label = true;
        var control = null;
        try { control = apply(labelControl, node, []); } catch (notALabel) { onlyWrongKind(notALabel); }
        if (control && isField(control)) turned += coerce(control);
      }
      var next = type === 1 ? apply(elementSlot, node, []) : type === 3 ? apply(textSlot, node, []) : null;
      if (!next) next = apply(parentNode, node, []);
      if (!next) {
        if (type !== 9) turned += coerceTree(node);
        if (type === 11) {
          try { next = apply(shadowHost, node, []); } catch (notShadow) { onlyWrongKind(notShadow); next = null; }
        }
      }
      node = next;
    }
    path.count = count;
    return turned;
  };
  var REFUSE = 0;
  var CLEAR = 1;
  var LABEL = 2;
  // Turning a field runs the post's code where it can hook an attribute
  // change (a customised built-in's callback, a mutation event): it could
  // move the target, or hand the walk a new field. So after a walk that
  // turned anything, a second walk must find the same path and nothing to
  // turn; no post code runs after that one. REFUSE otherwise, or on any
  // throw. LABEL when the path meets a label: a label picks its control as
  // its click lands, after the listeners ran, which may have moved it out
  // of the document and handed it a picker field made meanwhile, so no
  // scripted click on a label or anything inside one lands (a tap on one is
  // the engine's, not these). CLEAR else, and for a `this` that is no node,
  // which the native method refuses itself.
  var defusePickers = function (target) {
    if (!isNode(target)) return CLEAR;
    try {
      var path = create(null);
      if (walk(target, path)) {
        var again = create(null);
        if (walk(target, again) || again.count !== path.count) return REFUSE;
        for (var i = 0; i < path.count; i++) if (again[i] !== path[i]) return REFUSE;
        path = again;
      }
      return path.label ? LABEL : CLEAR;
    } catch (failed) {
      return REFUSE;
    }
  };
  var eventType = get(Event.prototype, 'type');
  // Only a click activates a label (DOMActivate, its old name, too); any
  // other event reaches a label's subtree as before.
  var isClick = function (event) {
    try {
      var name = apply(eventType, event, []);
      return name === 'click' || name === 'DOMActivate';
    } catch (notAnEvent) {
      onlyWrongKind(notAnEvent);
      return false;
    }
  };
  // A customised built-in (`<input is=…>`) runs the post's callback when
  // the walk turns its type, inside the checks above. No post needs one,
  // and WebKit has none: `define` refuses `extends`, read once and never
  // passed on.
  var registry = window.CustomElementRegistry && CustomElementRegistry.prototype;
  if (registry && registry.define) {
    var nativeDefine = registry.define;
    lock(registry, 'define', function define(name, constructor, options) {
      if (options !== undefined && options !== null && options.extends !== undefined) refuse();
      return apply(nativeDefine, this, [name, constructor]);
    });
  }
  // A closed shadow root hides its slots from the walk below and its
  // links from a tap's path, so every root is open. The parser's ways to
  // a closed one, declarative shadow DOM, are not available.
  lock(Element.prototype, 'attachShadow', function attachShadow(init) {
    return apply(nativeAttachShadow, this, [assign({}, init, { mode: 'open' })]);
  });
  [[Element.prototype, 'setHTMLUnsafe'], [ShadowRoot.prototype, 'setHTMLUnsafe'], [Document, 'parseHTMLUnsafe'],
   [Document.prototype, 'write'], [Document.prototype, 'writeln'], [Document.prototype, 'open']].forEach(function (entry) {
    if (entry[1] in entry[0]) lock(entry[0], entry[1], refuse);
  });
  // The pickers first, since turning a field may run post code; the event's
  // type and the link check last, on the final walk, with no post code
  // between them and the native call.
  lock(HTMLElement.prototype, 'click', function click() {
    if (defusePickers(this) !== CLEAR || touchesLink(this)) return;
    return apply(nativeClick, this, arguments);
  });
  lock(EventTarget.prototype, 'dispatchEvent', function dispatchEvent(event) {
    var pickers = defusePickers(this);
    if (pickers === REFUSE || (pickers === LABEL && isClick(event)) || touchesLink(this)) return false;
    return apply(nativeDispatch, this, arguments);
  });
  window.addEventListener('click', function (event) {
    var path = apply(composedPath, event, []);
    for (var i = 0; i < path.length; i++) {
      try { if (apply(nodeType, path[i], []) === 1 && isLink(path[i])) { apply(preventDefault, event, []); return; } } catch (notANode) {}
    }
  }, true);
})();
