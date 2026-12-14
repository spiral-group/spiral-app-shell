// @vitest-environment happy-dom

/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

The kit's own picker (AD68 (3), 2026-11-30). A native `<select>` opens a
window outside the post, which Android's posts process cannot show at all, so
the list is drawn inside the post: a field, then a modal sheet in the frame.
These pin what a person and a screen reader rely on: the value shown, the
list opening and closing, the pick reaching the post as a value, the keys.
*/

import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { Input, Picker, type PickerValue } from "./index";

let host: HTMLDivElement;
let root: Root;

const render = async (node: ReactNode): Promise<HTMLElement> => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root.render(node);
  });
  return host;
};

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const field = (el: HTMLElement): HTMLButtonElement => el.querySelector(".s-picker__field") as HTMLButtonElement;
const sheet = (el: HTMLElement): HTMLDialogElement => el.querySelector("dialog") as HTMLDialogElement;
const options = (el: HTMLElement): HTMLButtonElement[] => [...el.querySelectorAll<HTMLButtonElement>('[role="option"]')];
const click = async (target: Element): Promise<void> => {
  await act(async () => {
    (target as HTMLElement).click();
  });
};
const key = async (target: Element, name: string): Promise<void> => {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  });
};

const CITIES = ["Київ", "Львів", "Одеса", "Харків"];

describe("Picker", () => {
  it("shows the picked option's label, or the placeholder, and no list until opened", async () => {
    const el = await render(
      <Picker label="Місто" value={2} options={[{ value: 1, label: "Київ" }, { value: 2, label: "Львів", detail: "3" }]} onChange={() => {}} />,
    );
    expect(field(el).textContent).toContain("Львів");
    expect(field(el).getAttribute("aria-expanded")).toBe("false");
    expect(field(el).getAttribute("aria-haspopup")).toBe("dialog");
    // Its accessible name is the label and the value, both on screen.
    const names = field(el).getAttribute("aria-labelledby")!.split(" ").map((id) => document.getElementById(id)?.textContent);
    expect(names).toEqual(["Місто", "Львів"]);
    expect(sheet(el).open).toBe(false);
    expect(options(el)).toHaveLength(0);

    const empty = await render(<Picker value={undefined} options={CITIES} onChange={() => {}} placeholder="Куди?" />);
    expect(field(empty).textContent).toContain("Куди?");
    expect(field(empty).className).toContain("s-picker__field--empty");
  });

  it("opens its own list inside the post, with the picked option marked and focused", async () => {
    const el = await render(<Picker label="Місто" value="Одеса" options={CITIES} onChange={() => {}} />);
    await click(field(el));
    expect(sheet(el).open).toBe(true);
    expect(field(el).getAttribute("aria-expanded")).toBe("true");
    expect(el.querySelector('[role="listbox"]')).not.toBeNull();
    expect(options(el).map((o) => o.textContent?.replace("✓", ""))).toEqual(CITIES);
    expect(options(el).map((o) => o.getAttribute("aria-selected"))).toEqual(["false", "false", "true", "false"]);
    expect(document.activeElement).toBe(options(el)[2]);
    // One tab stop in the list: the active option.
    expect(options(el).map((o) => o.tabIndex)).toEqual([-1, -1, 0, -1]);
  });

  it("opened by a finger, focuses the list rather than an option, and the first arrow lands on the picked one", async () => {
    const el = await render(<Picker value="Одеса" options={CITIES} onChange={() => {}} />);
    await act(async () => {
      field(el).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
    });
    const list = el.querySelector('[role="listbox"]')!;
    expect(document.activeElement).toBe(list);
    await key(list, "ArrowDown");
    expect(document.activeElement).toBe(options(el)[2]);
  });

  it("hands the post the option's value, not its label or the event, and closes", async () => {
    const picked: PickerValue[] = [];
    const el = await render(
      <Picker value={1} options={[{ value: 1, label: "Одна" }, { value: 7, label: "Сім" }]} onChange={(v) => picked.push(v)} />,
    );
    await click(field(el));
    await click(options(el)[1]!);
    expect(picked).toEqual([7]);
    expect(sheet(el).open).toBe(false);
    expect(document.activeElement).toBe(field(el));
  });

  it("does not report the value it already has", async () => {
    const picked: PickerValue[] = [];
    const el = await render(<Picker value="Київ" options={CITIES} onChange={(v) => picked.push(v)} />);
    await click(field(el));
    await click(options(el)[0]!);
    expect(picked).toEqual([]);
    expect(sheet(el).open).toBe(false);
  });

  it("closes on Escape, on ✕ and on a tap outside the sheet, picking nothing", async () => {
    const picked: PickerValue[] = [];
    const el = await render(<Picker label="Місто" value="Київ" options={CITIES} onChange={(v) => picked.push(v)} />);
    await click(field(el));
    await key(options(el)[0]!, "Escape");
    expect(sheet(el).open).toBe(false);

    await click(field(el));
    await click(el.querySelector(".s-picker__close")!);
    expect(sheet(el).open).toBe(false);

    await click(field(el));
    await click(sheet(el));
    expect(sheet(el).open).toBe(false);
    expect(picked).toEqual([]);
  });

  it("walks the list with the arrow keys, Home and End", async () => {
    const el = await render(<Picker value="Київ" options={CITIES} onChange={() => {}} />);
    await click(field(el));
    const list = el.querySelector('[role="listbox"]')!;
    await key(list, "ArrowDown");
    expect(document.activeElement).toBe(options(el)[1]);
    await key(list, "End");
    expect(document.activeElement).toBe(options(el)[3]);
    await key(list, "ArrowDown");
    expect(document.activeElement).toBe(options(el)[3]);
    await key(list, "Home");
    expect(document.activeElement).toBe(options(el)[0]);
    await key(list, "ArrowUp");
    expect(document.activeElement).toBe(options(el)[0]);
  });

  it("walks past disabled options with the arrow keys, Home and End", async () => {
    const opts = [
      { value: "a", label: "A", disabled: true },
      { value: "b", label: "B" },
      { value: "c", label: "C", disabled: true },
      { value: "d", label: "D" },
      { value: "e", label: "E", disabled: true },
    ];
    const el = await render(<Picker value={undefined} options={opts} onChange={() => {}} />);
    await click(field(el));
    const list = el.querySelector('[role="listbox"]')!;
    // Nothing picked and the first is off: the first one that is on.
    expect(document.activeElement).toBe(options(el)[1]);
    await key(list, "ArrowDown");
    expect(document.activeElement).toBe(options(el)[3]);
    await key(list, "ArrowDown");
    expect(document.activeElement).toBe(options(el)[3]);
    await key(list, "ArrowUp");
    expect(document.activeElement).toBe(options(el)[1]);
    await key(list, "ArrowUp");
    expect(document.activeElement).toBe(options(el)[1]);
    await key(list, "End");
    expect(document.activeElement).toBe(options(el)[3]);
    await key(list, "Home");
    expect(document.activeElement).toBe(options(el)[1]);
  });

  it("never puts the list's one tab stop on a disabled option", async () => {
    const opts = [{ value: 1, label: "One", disabled: true }, { value: 2, label: "Two" }, { value: 3, label: "Three" }];
    const el = await render(<Picker value={undefined} options={opts} onChange={() => {}} />);
    await act(async () => {
      field(el).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
    });
    expect(options(el).map((o) => o.tabIndex)).toEqual([-1, 0, -1]);
    // From the list itself, the first arrow lands on the first option that is on.
    await key(el.querySelector('[role="listbox"]')!, "ArrowDown");
    expect(document.activeElement).toBe(options(el)[1]);
  });

  it("does not open when disabled", async () => {
    const el = await render(<Picker value="Київ" options={CITIES} onChange={() => {}} disabled />);
    expect(field(el).disabled).toBe(true);
    await click(field(el));
    expect(sheet(el).open).toBe(false);
  });

  it("is no native popup: no <select>, no <datalist>", async () => {
    const el = await render(<Picker value="Київ" options={CITIES} onChange={() => {}} />);
    await click(field(el));
    expect(el.querySelector("select, datalist, input")).toBeNull();
  });
});

describe("Input", () => {
  // `kind` reaches `type`: a model's `kind="date"` would be a native date
  // picker, which is a window outside the post.
  it("never becomes a native picker, whatever kind it is given", async () => {
    for (const kind of ["date", "time", "color", "file", "datetime-local"]) {
      const el = await render(<Input value="" onChange={() => {}} kind={kind as never} />);
      expect(el.querySelector("input")!.type).toBe("text");
      await act(async () => root.unmount());
      host.remove();
    }
    const number = await render(<Input value="" onChange={() => {}} kind="number" />);
    expect(number.querySelector("input")!.type).toBe("number");
  });
});
