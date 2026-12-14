// @vitest-environment happy-dom

/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

AD68 (3), the run-time half (1.0.4 hardening). The static check refuses a
popup written literally; these are the forms it cannot read — a type from
data, from a spread, by hand, from markup — rendered through the runtime's
own React, the way a post renders them.
*/

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it } from "vitest";

import { guardPopups, isPopupType, POPUP_INPUT_TYPES } from "./popups";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  // happy-dom has no picker: one that says it opened stands in for the engine's.
  for (const proto of [HTMLInputElement.prototype, HTMLSelectElement.prototype]) {
    Object.defineProperty(proto, "showPicker", {
      configurable: true,
      writable: true,
      value: () => {
        throw new Error("a picker opened");
      },
    });
  }
  guardPopups();
});

const render = async (element: ReturnType<typeof createElement>): Promise<HTMLElement> => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(element));
  return host;
};

/** What the observer does is a microtask away, as it is in the frame. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("guardPopups", () => {
  it("names the popup types of the contract, matched whole in any case", () => {
    expect([...POPUP_INPUT_TYPES].sort()).toEqual(["color", "date", "datetime-local", "file", "month", "time", "week"]);
    expect(isPopupType("DATE")).toBe(true);
    expect(isPopupType("Datetime-Local")).toBe(true);
    // The browser matches the attribute whole: " date" is no type, a text field already.
    expect(isPopupType(" date")).toBe(false);
    expect(isPopupType("number")).toBe(false);
  });

  it("makes a popup type that comes from data a text field", async () => {
    const fields = [...POPUP_INPUT_TYPES].map((type) => ({ type }));
    const host = await render(
      createElement("div", null, ...fields.map((field) => createElement("input", { key: field.type, type: field.type }))),
    );
    const types = [...host.querySelectorAll("input")].map((input) => input.type);
    expect(types).toEqual(fields.map(() => "text"));
  });

  it("makes one that comes from a spread a text field, and leaves other types alone", async () => {
    const props = { type: "Color", name: "c" };
    const host = await render(
      createElement("div", null, createElement("input", { ...props }), createElement("input", { type: "number" }), createElement("input", { type: "checkbox" })),
    );
    expect([...host.querySelectorAll("input")].map((input) => input.getAttribute("type"))).toEqual(["text", "number", "checkbox"]);
  });

  it("follows a type changed by a later render", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement("input", { type: "number" })));
    await act(async () => root.render(createElement("input", { type: "time" })));
    expect(host.querySelector("input")?.type).toBe("text");
  });

  it("makes a type set by hand a text field", () => {
    const input = document.createElement("input");
    input.type = "file";
    expect(input.getAttribute("type")).toBe("text");
    input.setAttribute("TYPE", "week");
    expect(input.getAttribute("type")).toBe("text");
    input.setAttributeNS(null, "type", "month");
    expect(input.getAttribute("type")).toBe("text");
    input.setAttribute("type", "range");
    expect(input.type).toBe("range");
  });

  it("makes one from markup a text field, in the document and in a shadow root", async () => {
    const box = document.createElement("div");
    document.body.appendChild(box);
    box.innerHTML = '<input type="date"><p><input type="datetime-local"></p>';
    const shadowHost = document.createElement("div");
    document.body.appendChild(shadowHost);
    const shadow = shadowHost.attachShadow({ mode: "open" });
    shadow.innerHTML = '<input type="color">';
    await settle();
    expect([...box.querySelectorAll("input")].map((input) => input.getAttribute("type"))).toEqual(["text", "text"]);
    expect(shadow.querySelector("input")?.getAttribute("type")).toBe("text");
  });

  it("makes one from markup outside the document a text field before code clicks or focuses it", () => {
    const detached = document.createElement("div");
    detached.innerHTML = '<input type="file"><input type="date">';
    const [file, date] = [...detached.querySelectorAll("input")];
    file?.click();
    date?.focus();
    expect(file?.getAttribute("type")).toBe("text");
    expect(date?.getAttribute("type")).toBe("text");
  });

  it("opens nothing on showPicker, for a field or a select, and a post can't put it back", () => {
    const input = document.createElement("input");
    input.setAttribute("type", "text");
    const select = document.createElement("select");
    expect(() => input.showPicker()).not.toThrow();
    expect(() => select.showPicker()).not.toThrow();
    expect(() => {
      HTMLSelectElement.prototype.showPicker = () => {
        throw new Error("a picker opened");
      };
    }).toThrow();
  });

  it("can't be taken off by a post", () => {
    expect(() => Object.defineProperty(HTMLInputElement.prototype, "type", { value: "date" })).toThrow();
    expect(() => {
      Element.prototype.setAttribute = () => undefined;
    }).toThrow();
    expect(() => {
      HTMLInputElement.prototype.click = () => undefined;
    }).toThrow();
  });

  it("isn't switched off by a post that patches the built-ins it calls", () => {
    // One at a time, around the call alone: the test DOM itself needs them.
    const patched = (proto: object, name: string, value: unknown, run: () => void): void => {
      const saved = Object.getOwnPropertyDescriptor(proto, name);
      Object.defineProperty(proto, name, { configurable: true, writable: true, value });
      try {
        run();
      } finally {
        if (saved) Object.defineProperty(proto, name, saved);
        else delete (proto as Record<string, unknown>)[name];
      }
    };
    const fields = [document.createElement("input"), document.createElement("input"), document.createElement("input")];
    patched(Set.prototype, "has", () => false, () => {
      if (fields[0]) fields[0].type = "date";
    });
    patched(String.prototype, "toLowerCase", function (this: string) { return "text"; }, () => {
      fields[1]?.setAttribute("type", "FILE");
    });
    patched(Function.prototype, "call", function () { return undefined; }, () => {
      if (fields[2]) fields[2].type = "week";
    });
    expect(fields.map((field) => field.getAttribute("type"))).toEqual(["text", "text", "text"]);
  });

  it("isn't switched off by a field that shadows getAttribute", async () => {
    const box = document.createElement("div");
    box.innerHTML = '<input type="date">';
    const field = box.querySelector("input") as HTMLInputElement & { getAttribute: (name: string) => string | null };
    field.getAttribute = () => null;
    document.body.appendChild(box);
    await settle();
    expect(Element.prototype.getAttribute.call(field, "type")).toBe("text");
  });

  it("takes a value as it converts once, not as its toString says the second time", () => {
    let calls = 0;
    const shifty = { toString: () => (calls++ === 0 ? "text" : "date") };
    const input = document.createElement("input");
    input.type = shifty as unknown as string;
    input.setAttribute("type", shifty as unknown as string);
    expect(input.getAttribute("type")).toBe("text");
  });

  it("makes a field outside the document a text field however code activates it", () => {
    const detached = document.createElement("div");
    detached.innerHTML = '<input type="file"><input type="color"><input type="time">';
    const [file, color, time] = [...detached.querySelectorAll("input")];
    HTMLElement.prototype.click.call(file);
    color?.dispatchEvent(new MouseEvent("click"));
    HTMLElement.prototype.focus.call(time);
    expect([file, color, time].map((input) => input?.getAttribute("type"))).toEqual(["text", "text", "text"]);
  });

  it("makes a field in the document given its type through an attribute node a text field", async () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    const type = document.createAttribute("type");
    type.value = "month";
    input.setAttributeNode(type);
    await settle();
    expect(input.getAttribute("type")).toBe("text");
  });

  it("knows a field moved onto another prototype, in and out of the document", async () => {
    const inDocument = document.createElement("input");
    document.body.appendChild(inDocument);
    Object.setPrototypeOf(inDocument, HTMLElement.prototype);
    inDocument.setAttribute("type", "date");
    const box = document.createElement("div");
    box.innerHTML = '<input type="file">';
    const outside = box.querySelector("input") as HTMLElement;
    Object.setPrototypeOf(outside, HTMLElement.prototype);
    outside.click();
    await settle();
    expect(Element.prototype.getAttribute.call(inDocument, "type")).toBe("text");
    expect(Element.prototype.getAttribute.call(outside, "type")).toBe("text");
  });

  it("makes a field a label activates a text field, before the click reaches it", () => {
    const clicked = document.createElement("div");
    clicked.innerHTML = '<label><input type="file"></label>';
    (clicked.firstChild as HTMLElement).click();
    const sent = document.createElement("div");
    sent.innerHTML = '<label><input type="color"></label>';
    sent.firstChild?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    // In the document, in the task that made it: before the observer's turn.
    const box = document.createElement("div");
    document.body.appendChild(box);
    box.innerHTML = '<label><input type="date"></label>';
    (box.firstChild as HTMLElement).click();
    expect([clicked, sent, box].map((root) => root.querySelector("input")?.getAttribute("type"))).toEqual(["text", "text", "text"]);
  });
});
