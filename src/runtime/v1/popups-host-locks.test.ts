// @vitest-environment happy-dom

/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

The popup guard under the host's own page-world guards. The host's link
guard (`android/assets/spiral-shell/host/guards/link-guard.js`, iOS's
`SpiralAppWebViewHost.linkGuardScript`, held equal by
`src/host/guards.test.ts`) runs before any page script and locks
`HTMLElement.prototype.click`, `EventTarget.prototype.dispatchEvent` and
`Element.prototype.attachShadow` for good. The first popup guard redefined
them, threw, and no post loaded on iPhone (1.0.4 lane AQ, the runtime tests in
iOS's gate). Here the real link guard runs first, as on the phone: the guard
must install, and a field must still become a text field, the host's locked
`click` and `dispatchEvent` coercing what the guard can no longer wrap. What
each does in a real engine, a picker included, is `src/host/guards.blink.ts`.
*/

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { guardPopups } from "./popups";

let installed: unknown = "not run";
const activated: unknown[] = [];
/**
 * Fields made before the popup guard, outside the document, so no part of it
 * has seen them (happy-dom's parser sets attributes through `setAttribute`,
 * which the guard wraps): what the host's locks alone must coerce.
 */
const early = { file: null as unknown as HTMLInputElement, date: null as unknown as HTMLInputElement, label: null as unknown as HTMLLabelElement };

beforeAll(() => {
  // happy-dom keeps `assignedSlot` off the prototypes the link guard reads
  // it from; no slot is used here, so none is assigned.
  for (const proto of [Element.prototype, Text.prototype]) {
    if (!Object.getOwnPropertyDescriptor(proto, "assignedSlot")) {
      Object.defineProperty(proto, "assignedSlot", { configurable: true, get: () => null });
    }
  }
  // A stand-in for WebKit's native click, which the link guard keeps as its
  // own and locks behind its checks: it records what it activated, where
  // WebKit would open the sheet, and calls no method a page can define
  // (happy-dom's own `click` calls `this.dispatchEvent`, which WebKit's doesn't).
  Object.defineProperty(HTMLElement.prototype, "click", {
    configurable: true,
    writable: true,
    value: function click(this: HTMLElement) {
      activated[activated.length] = this;
    },
  });
  const linkGuard = readFileSync(resolve(__dirname, "../../../android/assets/spiral-shell/host/guards/link-guard.js"), "utf8");
  new Function(linkGuard)();
  // Each in a tree of its own: an activation coerces its whole tree.
  const made = (markup: string): Element => {
    const box = document.createElement("div");
    box.innerHTML = markup;
    return box.firstElementChild as Element;
  };
  early.file = made('<input type="file">') as HTMLInputElement;
  early.date = made('<input type="date">') as HTMLInputElement;
  early.label = made('<label>x<input type="color"></label>') as HTMLLabelElement;
  try {
    guardPopups();
    installed = true;
  } catch (error) {
    installed = error;
  }
});

describe("guardPopups under the host's locks", () => {
  it("installs", () => {
    expect(installed).toBe(true);
  });

  it("still makes a field from data a text field", () => {
    const input = document.createElement("input");
    input.type = "date";
    expect(input.getAttribute("type")).toBe("text");
  });

  it("still coerces what a field or its label activates, through their own methods", () => {
    const box = document.createElement("div");
    box.innerHTML = '<input type="file"><label><input type="color"></label><input type="week">';
    const [file, , week] = [...box.querySelectorAll("input")];
    file?.click();
    (box.querySelector("label") as HTMLElement).click();
    week?.dispatchEvent(new Event("focus"));
    expect([...box.querySelectorAll("input")].map((input) => input.getAttribute("type"))).toEqual(["text", "text", "text"]);
  });

  it("makes a tapped field in a shadow root a text field before the tap lands", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = '<input type="time">';
    const field = root.querySelector("input") as HTMLInputElement;
    // Through the host's locked dispatch, as the engine delivers a real tap: no method of the field's runs.
    EventTarget.prototype.dispatchEvent.call(field, new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    expect(field.getAttribute("type")).toBe("text");
  });

  it("runs under the real link guard", () => {
    // Its mark, which the popup guard doesn't make: every shadow root is open.
    const host = document.createElement("div");
    host.attachShadow({ mode: "closed" });
    expect(host.shadowRoot).not.toBeNull();
  });

  // Was the known residual until the host's locked methods coerced: the guard
  // can't wrap them, and a call through them reaches no method of its own.
  it("coerces a field outside the document activated through the host's locked click and dispatch", () => {
    const { file, date } = early;
    expect([file.getAttribute("type"), date.getAttribute("type")]).toEqual(["file", "date"]);
    HTMLElement.prototype.click.call(file);
    EventTarget.prototype.dispatchEvent.call(date, new MouseEvent("click", { bubbles: true }));
    expect(activated).toContain(file);
    expect([file.getAttribute("type"), date.getAttribute("type")]).toEqual(["text", "text"]);
  });

  it("refuses a scripted click on a label, after coercing its control", () => {
    const { label } = early;
    const control = label.querySelector("input") as HTMLInputElement;
    expect(control.getAttribute("type")).toBe("color");
    HTMLElement.prototype.click.call(label);
    expect(activated).not.toContain(label);
    expect(control.getAttribute("type")).toBe("text");
  });
});
