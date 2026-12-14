/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

AD68 (3), 2026-11-30: no native popups in a post. `check-source` and the
backend refuse every popup they can read in the module's syntax tree. What
neither can read is caught here, in the frame, before any post code runs
(1.0.4 hardening): a field whose type comes from data
(`<input type={field.type}>`), from a spread (`<input {...props}>`), from a
hand-made DOM call (`setAttribute("type", "date")`) or from markup set as
`innerHTML` becomes a text field, and `showPicker()` opens nothing. On
Android's posts process such a field took focus and opened nothing at all; on
iPhone a system sheet covered the chat.

React sets an input's type through the `type` property, so that setter is the
path that matters; `setAttribute(NS)` covers hand-made fields, and the `type`
attribute as a node of its own (its `value`, `setAttributeNode`) gets no popup
type either, so a click listener can't give one back before its click lands.
An observer of the document (and of every shadow root made with
`attachShadow`, where no host locked it first: under the link guard, which
locks it, a field in a shadow root is the tap listener's and the locked
methods') covers what the HTML parser makes before the next tap can reach it, `click`, `focus` and `dispatchEvent` coerce the whole tree of what they
activate (a field outside the document, or one a `<label>` reaches in the task
that made it), and a capturing listener turns a tapped field to text before the
tap lands, in a shadow root too. Every replacement is best-effort: the host's
page-world guards run first and lock some of the same methods (the link guard,
on both apps, locks `click` and `dispatchEvent` on HTMLElement and
EventTarget), and the frame must start whatever they locked. The locked two
coerce by this rule themselves, in the link guard: every field on the walk the
event takes (a slot before a parent, a shadow root's host), every label's
control on it and every tree it passes through; and they refuse any scripted
click on a label or anything inside one, since a label picks its control only
after the listeners ran, when they may have moved it out of the document and
handed it a new field. A throw inside those checks refuses the click too (a
post can run the stack nearly dry first), unless the engine refused the `this`
itself; so does a path that moved while a field was turned, and the link
guard refuses customised built-ins, whose callbacks would run there.

A post is someone else's code, so the guard keeps its own copies of the
built-ins it calls, taken before any post code runs, and tells a field by what
the engine made it rather than by its prototype. It closes the ways the 1.0.4
reviews found (patched built-ins, a moved prototype, a label); it is a guard,
not a sandbox — the frame's CSP and sandbox stay the boundary, and a post
determined to raise a picker on iPhone may find another way. What stays open
(docs/POST_DESIGN.md § Contract): a `<select>` or `<datalist>` made at run
time. A field in a shadow root the parser makes from markup needs
`setHTMLUnsafe` or `parseHTMLUnsafe`, which the host's link guard refuses.
*/

/** The `<input>` types that open a window of their own outside the post. */
export const POPUP_INPUT_TYPES: ReadonlySet<string> = new Set([
  "date",
  "time",
  "datetime-local",
  "month",
  "week",
  "color",
  "file",
]);

// Taken at module evaluation, before any post code: the guard's own copies.
const apply = Reflect.apply;
const defineProperty = Object.defineProperty;
const getOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
const getPrototypeOf = Object.getPrototypeOf;
const hasInstance = Function.prototype[Symbol.hasInstance];
const isArray = Array.isArray;
const POPUP_TYPES: readonly string[] = ["date", "time", "datetime-local", "month", "week", "color", "file"];
const UPPER: Readonly<Record<string, string>> = (() => {
  const upper: Record<string, string> = Object.create(null) as Record<string, string>;
  const lower = "abcdefghijklmnopqrstuvwxyz";
  const capital = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  for (let index = 0; index < lower.length; index += 1) upper[lower[index] as string] = capital[index] as string;
  return upper;
})();

/** `text` equals `type` in ASCII any case, as the browser matches an enumerated attribute. */
const matches = (text: string, type: string): boolean => {
  if (text.length !== type.length) return false;
  for (let index = 0; index < type.length; index += 1) {
    const wanted = type[index] as string;
    const seen = text[index];
    if (seen !== wanted && seen !== UPPER[wanted]) return false;
  }
  return true;
};

/** Whether `value`, as an input's type, opens a popup: the browser's match, ASCII case-insensitive. */
export const isPopupType = (value: unknown): boolean => {
  const text = `${value as string}`;
  for (let index = 0; index < POPUP_TYPES.length; index += 1) {
    if (matches(text, POPUP_TYPES[index] as string)) return true;
  }
  return false;
};

/** The value converted once, so a value whose `toString` changes between calls can't pass as one thing and land as another. */
const safeType = (value: unknown): string => {
  const text = `${value as string}`;
  return isPopupType(text) ? "text" : text;
};

type Method = (...args: never[]) => unknown;

/** The guard's own copy of a method or accessor, found where the engine defines it. */
const own = (proto: object | undefined, name: string): PropertyDescriptor | undefined => {
  for (let owner: object | null | undefined = proto; owner; owner = getPrototypeOf(owner) as object | null) {
    const descriptor = getOwnPropertyDescriptor(owner, name);
    if (descriptor) return descriptor;
  }
  return undefined;
};

const call = <T>(method: Method | undefined, target: unknown, ...args: unknown[]): T =>
  apply(method as Method, target, args) as T;

/** A getter's value through the guard's own copy, or the property where an engine keeps it on the instance. */
const read = <T>(getter: Method | undefined, target: unknown, name: string): T =>
  getter ? (apply(getter, target, []) as T) : ((target as Record<string, unknown>)[name] as T);

/** The nodes of a list, through the guard's own copies. */
const nodesOf = (list: NodeList): unknown[] => {
  // An engine may hand over a plain array (happy-dom's `addedNodes`).
  if (isArray(list)) return list as unknown as unknown[];
  if (!isA(NodeListType, list)) return [];
  const nodes: unknown[] = [];
  const count = read<number>(nodeListLength, list, "length");
  for (let index = 0; index < count; index += 1) {
    nodes[nodes.length] = nodeListItem ? call(nodeListItem, list, index) : (list as unknown as unknown[])[index];
  }
  return nodes;
};

const isA = (type: unknown, node: unknown): boolean =>
  typeof type === "function" && (apply(hasInstance, type, [node]) as boolean);

let localName: Method | undefined;
let namespaceURI: Method | undefined;
let getRootNode: Method | undefined;
let NodeListType: unknown;
let getAttribute: Method | undefined;
let setAttribute: Method | undefined;
let elementQuery: Method | undefined;
let documentQuery: Method | undefined;
let fragmentQuery: Method | undefined;
let nodeListLength: Method | undefined;
let nodeListItem: Method | undefined;

/**
 * Whether `node` is an HTML `<input>`, by what the engine made it, not by its
 * prototype: a post can move a field onto another prototype with
 * `Object.setPrototypeOf`, and then no `instanceof` sees it.
 */
const isInput = (node: unknown): node is HTMLInputElement => {
  try {
    return (
      read<string>(localName, node, "localName") === "input" &&
      read<string | null>(namespaceURI, node, "namespaceURI") === "http://www.w3.org/1999/xhtml"
    );
  } catch {
    return false; // Not an element: the engine's getter refuses it.
  }
};

/**
 * Every field in the tree `node` belongs to. A click reaches a field through
 * a `<label>` around it, too, and in the task that made it, before the
 * observer has seen it.
 */
const coerceTreeOf = (node: unknown): void => {
  let root: unknown;
  try {
    root = getRootNode ? call<Node>(getRootNode, node) : node;
  } catch {
    return; // Not a node: the engine's own check refuses it, whatever its prototype says.
  }
  coerceWithin(root);
};

/** A field made a popup is made a text field. */
const coerce = (input: HTMLInputElement): void => {
  const type = call<string | null>(getAttribute, input, "type");
  if (type !== null && isPopupType(type)) call(setAttribute, input, "type", "text");
};

const coerceWithin = (node: unknown): void => {
  if (isInput(node)) coerce(node);
  // The engine's own brand check picks the query: each refuses a node of another kind.
  let found: NodeList | undefined;
  const queries = [elementQuery, documentQuery, fragmentQuery];
  for (let index = 0; index < queries.length; index += 1) {
    const query = queries[index];
    if (found || !query) continue;
    try {
      found = call<NodeList>(query, node, "input[type]");
    } catch {
      // Not this kind of node.
    }
  }
  if (!found) return;
  const inputs = nodesOf(found);
  for (let index = 0; index < inputs.length; index += 1) coerce(inputs[index] as HTMLInputElement);
};

/** Replace `name` on `proto` for good: a post can't put the original back through it. */
const replace = (proto: object, name: string, value: unknown): boolean => {
  try {
    defineProperty(proto, name, { configurable: false, writable: false, value });
    return true;
  } catch {
    // Locked before us: the host's page-world guards run first and lock some
    // of these themselves (iOS's link guard: `click`, `dispatchEvent`,
    // `attachShadow`). Theirs stays, and the frame starts: a throw here once
    // stopped every post from loading on iPhone.
    return false;
  }
};

const guardTypeProperty = (): void => {
  const descriptor = own(HTMLInputElement.prototype, "type");
  const get = descriptor?.get;
  const set = descriptor?.set;
  if (!get || !set) return;
  try {
    defineProperty(HTMLInputElement.prototype, "type", {
      configurable: false,
      enumerable: descriptor.enumerable ?? true,
      get,
      set(this: HTMLInputElement, value: unknown) {
        apply(set, this, [safeType(value)]);
      },
    });
  } catch {
    // Locked before us; the observer still turns such a field to text.
  }
};

const guardSetAttribute = (): void => {
  const setAttributeNS = own(Element.prototype, "setAttributeNS")?.value as Method | undefined;
  // Each argument is converted once and the converted value passed on, so a
  // name whose `toString` changes between calls can't pass as one attribute
  // and land as another. No namespace is `null`, `undefined` or `""` to the
  // engine alike.
  replace(Element.prototype, "setAttribute", function (this: Element, ...args: unknown[]) {
    if (isInput(this) && args.length >= 2) {
      args[0] = `${args[0] as string}`;
      if (matches(args[0] as string, "type")) args[1] = safeType(args[1]);
    }
    return apply(setAttribute as Method, this, args);
  });
  if (!setAttributeNS) return;
  replace(Element.prototype, "setAttributeNS", function (this: Element, ...args: unknown[]) {
    if (isInput(this) && args.length >= 3) {
      args[0] = args[0] === null || args[0] === undefined ? null : `${args[0] as string}`;
      args[1] = `${args[1] as string}`;
      if ((args[0] === null || args[0] === "") && matches(args[1] as string, "type")) args[2] = safeType(args[2]);
    }
    return apply(setAttributeNS, this, args);
  });
};

/**
 * The `type` attribute as a node of its own: its `value`, `nodeValue` and
 * `textContent`, and `setAttributeNode(NS)` or `attributes.setNamedItem(NS)`
 * with one made by hand. A click listener on a field could otherwise give it
 * back a popup type between the coercion and the click landing
 * (`field.attributes.getNamedItem("type").value = "file"`), synchronously,
 * where no observer runs. No other element's `type` takes these words, so the
 * rule needs no owner: a `type` attribute, in no namespace, gets no popup type.
 */
const guardTypeAttribute = (): void => {
  if (typeof Attr === "undefined") return;
  const nodeType = own(Node.prototype, "nodeType")?.get as Method | undefined;
  const attrName = own(Attr.prototype, "localName")?.get as Method | undefined;
  const attrNamespace = own(Attr.prototype, "namespaceURI")?.get as Method | undefined;
  const attrValue = own(Attr.prototype, "value");
  const getValue = attrValue?.get as Method | undefined;
  const setValue = attrValue?.set as Method | undefined;
  if (!nodeType || !attrName || !getValue || !setValue) return;

  const isTypeAttribute = (node: unknown): boolean => {
    try {
      return (
        call<number>(nodeType, node) === 2 &&
        call<string | null>(attrNamespace, node) === null &&
        matches(call<string>(attrName, node), "type")
      );
    } catch {
      return false; // Not a node: the engine's getter refuses it.
    }
  };

  // Where the engine defines each setter an attribute reaches: `value` on
  // Attr, `nodeValue` and `textContent` on Node for every kind of node.
  for (const name of ["value", "nodeValue", "textContent"]) {
    let owner: object | null = Attr.prototype;
    while (owner && !getOwnPropertyDescriptor(owner, name)) owner = getPrototypeOf(owner) as object | null;
    const descriptor = owner ? getOwnPropertyDescriptor(owner, name) : undefined;
    const set = descriptor?.set;
    if (!owner || !descriptor?.get || !set) continue;
    try {
      defineProperty(owner, name, {
        configurable: false,
        enumerable: descriptor.enumerable ?? true,
        get: descriptor.get,
        set(this: unknown, value: unknown) {
          apply(set, this, [isTypeAttribute(this) ? safeType(value) : value]);
        },
      });
    } catch {
      // Locked before us; the observer still turns a field in the document to text.
    }
  }

  // A hand-made attribute is set before it is attached, so it lands safe:
  // after would be too late for a customised built-in's attribute callback.
  const defuse = (args: unknown[]): void => {
    const attribute = args[0];
    if (!isTypeAttribute(attribute)) return;
    const value = call<string>(getValue, attribute);
    if (isPopupType(value)) call(setValue, attribute, "text");
  };
  const owners: [object | undefined, string][] = [
    [Element.prototype, "setAttributeNode"],
    [Element.prototype, "setAttributeNodeNS"],
    [globalThis.NamedNodeMap?.prototype, "setNamedItem"],
    [globalThis.NamedNodeMap?.prototype, "setNamedItemNS"],
  ];
  for (const [proto, name] of owners) {
    const original = proto ? (own(proto, name)?.value as Method | undefined) : undefined;
    if (!proto || typeof original !== "function") continue;
    replace(proto, name, function (this: unknown, ...args: unknown[]) {
      defuse(args);
      return apply(original, this, args);
    });
  }
};

/**
 * A field the observer can't see (made outside the document) is no popup when
 * code clicks, focuses or sends it an event either. Where the engine defines
 * each, so the original is out of a post's reach.
 */
const guardActivation = (): void => {
  // Every definition on the field's chain, and an own one on the field and
  // the label themselves: where a host locked the inherited one first (iOS
  // locks `click` and `dispatchEvent` on HTMLElement and EventTarget), the
  // field's and the label's own still run before it.
  const protos: object[] = [];
  for (let proto: object | null = HTMLInputElement.prototype; proto; proto = getPrototypeOf(proto) as object | null) {
    protos[protos.length] = proto;
  }
  if (globalThis.HTMLLabelElement) protos[protos.length] = HTMLLabelElement.prototype;
  for (const name of ["click", "focus", "dispatchEvent"]) {
    for (let index = protos.length - 1; index >= 0; index -= 1) {
      const proto = protos[index] as object;
      const isOwnTarget = proto === HTMLInputElement.prototype || proto === globalThis.HTMLLabelElement?.prototype;
      if (!isOwnTarget && !getOwnPropertyDescriptor(proto, name)) continue;
      const original = own(proto, name)?.value as Method | undefined;
      if (typeof original !== "function") continue;
      replace(proto, name, function (this: unknown, ...args: unknown[]) {
        coerceTreeOf(this);
        return apply(original, this, args);
      });
    }
  }

  // A real tap reaches a field in any tree, a shadow root's too: its path is
  // read before the field takes focus or its click lands.
  const composedPath = own(Event.prototype, "composedPath")?.value as Method | undefined;
  const onTap = (event: Event): void => {
    const path = composedPath ? call<unknown[]>(composedPath, event) : [];
    for (let index = 0; index < path.length; index += 1) if (isInput(path[index])) coerce(path[index] as HTMLInputElement);
  };
  for (const type of ["pointerdown", "touchstart", "mousedown", "focusin", "click"]) {
    addEventListener(type, onTap, { capture: true, passive: true });
  }
};

/** `showPicker()` opens nothing, on a field or a select. */
const guardShowPicker = (): void => {
  for (const proto of [globalThis.HTMLInputElement?.prototype, globalThis.HTMLSelectElement?.prototype]) {
    if (!proto || !own(proto, "showPicker")) continue;
    replace(proto, "showPicker", () => undefined);
  }
};

const guardParsedMarkup = (): void => {
  const recordType = own(MutationRecord.prototype, "type")?.get as Method | undefined;
  const recordTarget = own(MutationRecord.prototype, "target")?.get as Method | undefined;
  const recordAdded = own(MutationRecord.prototype, "addedNodes")?.get as Method | undefined;
  const startObserving = own(MutationObserver.prototype, "observe")?.value as Method | undefined;

  const observer = new MutationObserver((records) => {
    for (let index = 0; index < records.length; index += 1) {
      const record = records[index];
      if (read<string>(recordType, record, "type") === "attributes") {
        const target = read<unknown>(recordTarget, record, "target");
        if (isInput(target)) coerce(target);
        continue;
      }
      const added = nodesOf(read<NodeList>(recordAdded, record, "addedNodes"));
      for (let node = 0; node < added.length; node += 1) coerceWithin(added[node]);
    }
  });
  const observe = (root: Node): void => {
    coerceWithin(root);
    call(startObserving, observer, root, { subtree: true, childList: true, attributes: true, attributeFilter: ["type"] });
  };
  observe(document);

  const attachShadow = own(Element.prototype, "attachShadow")?.value as Method | undefined;
  if (typeof attachShadow !== "function") return;
  replace(Element.prototype, "attachShadow", function (this: Element, ...args: unknown[]) {
    const root = apply(attachShadow, this, args) as ShadowRoot;
    observe(root);
    return root;
  });
};

let guarded = false;

/** Install the guard once, before any post code runs. */
export const guardPopups = (): void => {
  if (guarded || typeof HTMLInputElement === "undefined") return;
  guarded = true;
  localName = own(Element.prototype, "localName")?.get as Method | undefined;
  namespaceURI = own(Element.prototype, "namespaceURI")?.get as Method | undefined;
  getRootNode = own(Node.prototype, "getRootNode")?.value as Method | undefined;
  NodeListType = NodeList;
  getAttribute = own(Element.prototype, "getAttribute")?.value as Method | undefined;
  setAttribute = own(Element.prototype, "setAttribute")?.value as Method | undefined;
  elementQuery = own(Element.prototype, "querySelectorAll")?.value as Method | undefined;
  documentQuery = own(Document.prototype, "querySelectorAll")?.value as Method | undefined;
  fragmentQuery = own(DocumentFragment.prototype, "querySelectorAll")?.value as Method | undefined;
  nodeListLength = own(NodeList.prototype, "length")?.get as Method | undefined;
  nodeListItem = own(NodeList.prototype, "item")?.value as Method | undefined;
  guardTypeProperty();
  guardSetAttribute();
  guardTypeAttribute();
  guardActivation();
  guardShowPicker();
  guardParsedMarkup();
};
