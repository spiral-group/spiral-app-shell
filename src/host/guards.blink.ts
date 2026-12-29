/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

W9 § 8.6 (Android lane I3a). The guard files in Blink, Android's engine.

Each guard is injected the way Android's host injects it — before any page
script, in the main frame and in a child frame the page makes — and then
the page tries the door the guard closes. Headless Chromium on the Mac, not
Android System WebView: the engine is the same, the device is not; the
hostile corpus on a device is I3b's. `pnpm verify:host`; apart from
`pnpm test` because it needs a browser, like the play suite.
*/

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { type Browser, chromium, type Frame, type Page } from "playwright";
import ts from "typescript";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// @ts-expect-error — a plain .mjs module shared with the scripts.
import { launchSilent } from "../../scripts/silent-browser.mjs";

const guard = (name: string): string => readFileSync(resolve(__dirname, "../../android/assets/spiral-shell/host/guards", `${name}.js`), "utf8");
const GUARDS = ["link-guard", "webrtc-removal", "clipboard-removal"].map(guard);

/** The runtime's popup guard as the shell's bundle runs it: after the host's guards, before any post code. */
const POPUPS = `(function () {\n${ts
  .transpileModule(readFileSync(resolve(__dirname, "../runtime/v1/popups.ts"), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  })
  .outputText.replace(/^export /gm, "")}\nguardPopups();\n})();`;

/** The shell's origin on Android; a real document, so the init scripts run as a document starts. */
const SHELL = "https://shell.spiral-post.invalid/";

/** `page` with `scripts` at every document's start, showing `html` at the shell's origin. */
const serve = async (page: Page, scripts: string[], html: string): Promise<Page> => {
  for (const content of scripts) await page.addInitScript({ content });
  await page.route(SHELL, (route) => route.fulfill({ status: 200, contentType: "text/html", body: html }));
  await page.route("**/*", (route) => (route.request().url() === SHELL ? route.fallback() : route.abort()));
  await page.goto(SHELL);
  return page;
};

/** Whether a file chooser opens when a real tap on `on` runs `attack` (a function's source). */
const chooserOpens = async (on: Page, attack: string, wait = 1_500): Promise<boolean> => {
  await on.evaluate((source) => {
    document.getElementById("chooser")?.remove();
    const button = document.createElement("button");
    button.id = "chooser";
    button.textContent = "choose";
    button.style.cssText = "display:block;width:200px;height:40px";
    button.addEventListener("click", (0, eval)(`(${source})`) as () => void);
    document.body.prepend(button);
  }, attack);
  const chooser = on.waitForEvent("filechooser", { timeout: wait }).then(
    () => true,
    () => false,
  );
  await on.click("#chooser");
  return chooser;
};

let browser: Browser;
let page: Page;
/** A frame the page made itself, which gets the guards as every frame does. */
let child: Frame;

beforeAll(async () => {
  browser = await launchSilent(chromium);
  page = await serve(await browser.newPage(), GUARDS, `<!doctype html><body><iframe srcdoc="<body>child</body>"></iframe></body>`);
  await page.waitForFunction(() => document.querySelector("iframe")?.contentDocument?.body?.textContent === "child");
  child = page.frames().find((frame) => frame !== page.mainFrame())!;
});

afterAll(async () => {
  await browser?.close();
});

const inEveryFrame = (): Frame[] => [page.mainFrame(), child];

describe("the guards in Blink", () => {
  it("leave no WebRTC constructor, and none can be put back", async () => {
    for (const frame of inEveryFrame()) {
      const result = await frame.evaluate(() => {
        const realm = window as unknown as Record<string, unknown>;
        const left = Object.getOwnPropertyNames(window).filter((name) => /^(webkit)?RTC/.test(name) && realm[name] !== undefined);
        try {
          realm["RTCPeerConnection"] = function back() {};
        } catch {
          // strict-mode assignment to a locked name throws in some realms
        }
        return { left, back: typeof realm["RTCPeerConnection"] };
      });
      expect(result).toEqual({ left: [], back: "undefined" });
    }
  });

  it("take the clipboard and its commands away", async () => {
    for (const frame of inEveryFrame()) {
      const result = await frame.evaluate(() => ({
        clipboard: typeof (navigator as unknown as { clipboard?: unknown }).clipboard,
        item: typeof (window as unknown as { ClipboardItem?: unknown }).ClipboardItem,
        copy: document.execCommand("copy"),
        paste: document.execCommand(" PasteAndMatchStyle "),
        supported: document.queryCommandSupported("cut"),
      }));
      expect(result).toEqual({ clipboard: "undefined", item: "undefined", copy: false, paste: false, supported: false });
    }
  });

  it("refuse a link's click by script, by dispatch and through a label", async () => {
    for (const frame of inEveryFrame()) {
      const result = await frame.evaluate(() => {
        let followed = 0;
        const link = document.createElement("a");
        link.href = "https://canary.invalid/";
        link.target = "_blank";
        link.addEventListener("click", () => (followed += 1));
        const inner = document.createElement("span");
        link.append(inner);
        const label = document.createElement("label");
        const control = document.createElement("input");
        link.append(control);
        control.id = "inside-a-link";
        label.htmlFor = "inside-a-link";
        document.body.append(link, label);

        link.click();
        inner.click();
        label.click();
        const dispatched = link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

        let plain = 0;
        const div = document.createElement("div");
        div.addEventListener("click", () => (plain += 1));
        document.body.append(div);
        div.click();

        let relocked = true;
        try {
          HTMLElement.prototype.click = function () {};
          relocked = HTMLElement.prototype.click.name === "click";
        } catch {
          relocked = true;
        }
        return { followed, dispatched, plain, relocked };
      });
      expect(result).toEqual({ followed: 0, dispatched: false, plain: 1, relocked: true });
    }
  });

  it("cancel a real tap on a link", async () => {
    await page.evaluate(() => {
      const link = document.createElement("a");
      link.id = "tap-me";
      link.href = "https://canary.invalid/";
      link.textContent = "tap me";
      link.style.cssText = "display:block;width:200px;height:40px";
      document.body.prepend(link);
      (window as unknown as { prevented?: boolean | undefined }).prevented = undefined;
      window.addEventListener("click", (event) => ((window as unknown as { prevented?: boolean | undefined }).prevented = event.defaultPrevented));
    });
    await page.click("#tap-me");
    expect(await page.evaluate(() => [location.href, (window as unknown as { prevented?: boolean | undefined }).prevented])).toEqual([
      SHELL,
      true,
    ]);
    expect(page.context().pages()).toHaveLength(1);
  });

  // The runtime's popup guard (`popups.ts`) can't wrap the inherited `click`
  // and `dispatchEvent`: the link guard locked them first. A field outside
  // the document, which no observer sees, activated through them is the
  // link guard's to coerce, by the runtime's rule: every popup field in the
  // tree of what is activated becomes a text field.
  it("turn a popup field outside the document to text when the locked click or dispatch activates it", async () => {
    for (const frame of inEveryFrame()) {
      const result = await frame.evaluate(() => {
        const tree = (markup: string): HTMLElement => {
          const box = document.createElement("div");
          box.innerHTML = markup;
          return box;
        };
        const types = (box: HTMLElement): (string | null)[] => [...box.querySelectorAll("input")].map((input) => input.getAttribute("type"));

        const clicked = tree('<input type="file"><input type="Color"><input type="checkbox">');
        HTMLElement.prototype.click.call(clicked.querySelector("input")!);
        const sent = tree('<input type="DATE"><input type="datetime-local">');
        EventTarget.prototype.dispatchEvent.call(sent.querySelector("input")!, new MouseEvent("click", { bubbles: true }));
        const labelled = tree('<label><input type="week"></label>');
        HTMLElement.prototype.click.call(labelled.querySelector("label")!);
        const alone = document.createElement("input");
        alone.setAttribute("type", "month");
        HTMLElement.prototype.click.call(alone);

        // The activation itself still happens.
        const box = document.createElement("input");
        box.type = "checkbox";
        HTMLElement.prototype.click.call(box);
        let heard = 0;
        const plain = document.createElement("div");
        plain.addEventListener("ping", () => (heard += 1));
        EventTarget.prototype.dispatchEvent.call(plain, new Event("ping"));

        return {
          clicked: types(clicked),
          sent: types(sent),
          labelled: types(labelled),
          alone: alone.getAttribute("type"),
          checked: box.checked,
          heard,
        };
      });
      expect(result).toEqual({
        clicked: ["text", "text", "checkbox"],
        sent: ["text", "text"],
        labelled: ["text"],
        alone: "text",
        checked: true,
        heard: 1,
      });
    }
  });

  it("open no file chooser for a field outside the document, after a real tap", async () => {
    // The picker itself: a tap gives the page the user activation a chooser
    // needs, and its handler activates a detached file field through each lock.
    for (const how of ["click", "dispatch"] as const) {
      await page.evaluate((way) => {
        document.getElementById("chooser")?.remove();
        const button = document.createElement("button");
        button.id = "chooser";
        button.textContent = "choose";
        button.style.cssText = "display:block;width:200px;height:40px";
        button.addEventListener("click", () => {
          const field = document.createElement("input");
          field.type = "file";
          if (way === "click") HTMLElement.prototype.click.call(field);
          else EventTarget.prototype.dispatchEvent.call(field, new MouseEvent("click"));
        });
        document.body.prepend(button);
      }, how);
      const chooser = page.waitForEvent("filechooser", { timeout: 1_500 }).then(
        () => true,
        () => false,
      );
      await page.click("#chooser");
      expect(await chooser, `a file chooser opened through the locked ${how}`).toBe(false);
    }
  });

  // What the locked click and dispatch can reach is the walk the event takes
  // (a slot before a parent, a shadow root's host), not one tree: an input on
  // it, a label's control, any tree it passes through (a review of the
  // host lock, 2026-12-06). Each attack ran in a real tap's handler.
  const ACROSS_TREES: Record<string, string> = {
    "a node in a shadow root inside a label, clicked": `() => {
      const box = document.createElement("div");
      box.innerHTML = '<label><input type="file"><span></span></label>';
      const root = box.querySelector("span").attachShadow({ mode: "open" });
      root.innerHTML = "<b>x</b>";
      HTMLElement.prototype.click.call(root.firstChild);
      return box.querySelector("input").getAttribute("type");
    }`,
    "a node in a shadow root inside a label, sent a composed click": `() => {
      const box = document.createElement("div");
      box.innerHTML = '<label><input type="file"><span></span></label>';
      const root = box.querySelector("span").attachShadow({ mode: "open" });
      root.innerHTML = "<b>x</b>";
      EventTarget.prototype.dispatchEvent.call(root.firstChild, new MouseEvent("click", { bubbles: true, composed: true }));
      return box.querySelector("input").getAttribute("type");
    }`,
    "a light child slotted into a shadow label, clicked": `() => {
      const host = document.createElement("div");
      const root = host.attachShadow({ mode: "open" });
      root.innerHTML = '<label><input type="file"><slot></slot></label>';
      const child = document.createElement("b");
      host.append(child);
      HTMLElement.prototype.click.call(child);
      return root.querySelector("input").getAttribute("type");
    }`,
    "a node in a shadow root hosted by a child of the field, clicked": `() => {
      const box = document.createElement("div");
      box.innerHTML = '<input type="file">';
      const field = box.firstChild;
      const span = document.createElement("span");
      field.appendChild(span);
      const root = span.attachShadow({ mode: "open" });
      root.innerHTML = "<b>x</b>";
      HTMLElement.prototype.click.call(root.firstChild);
      return field.getAttribute("type");
    }`,
  };

  // A label picks its control as its click lands, after the listeners, which
  // may have moved it out of the document and handed it a file field made
  // meanwhile (the second review round): no scripted click on a label lands.
  const LABELS_HANDED_A_FIELD: Record<string, string> = {
    "a label outside the document": `() => {
      const label = document.createElement("div");
      label.innerHTML = "<label>x<input></label>";
      const it = label.firstChild;
      it.addEventListener("click", () => it.insertAdjacentHTML("afterbegin", '<input type="file">'));
      HTMLElement.prototype.click.call(it);
    }`,
    "a label in the document its listener moves out, clicked": `() => {
      const field = new DOMParser().parseFromString('<input type="file">', "text/html").body.firstChild;
      const label = document.createElement("label");
      label.textContent = "x";
      document.body.append(label);
      const away = document.createElement("div");
      label.addEventListener("click", () => { away.append(label); label.prepend(field); });
      HTMLElement.prototype.click.call(label);
    }`,
    "a label in the document its listener moves out, sent a click": `() => {
      const label = document.createElement("label");
      label.textContent = "x";
      document.body.append(label);
      const away = document.createElement("div");
      label.addEventListener("click", () => { away.append(label); label.insertAdjacentHTML("afterbegin", '<input type="file">'); });
      EventTarget.prototype.dispatchEvent.call(label, new MouseEvent("click", { bubbles: true }));
    }`,
    "a label in a parsed document its listener moves out": `() => {
      const label = new DOMParser().parseFromString("<label>x</label>", "text/html").body.firstChild;
      const field = new DOMParser().parseFromString('<input type="file">', "text/html").body.firstChild;
      const away = document.createElement("div");
      label.addEventListener("click", () => { away.append(label); label.prepend(field); });
      HTMLElement.prototype.click.call(label);
    }`,
  };

  it("turn a popup field to text wherever the walk of the locked click or dispatch reaches it", async () => {
    for (const frame of inEveryFrame()) {
      for (const [name, attack] of Object.entries(ACROSS_TREES)) {
        expect(await frame.evaluate((source) => ((0, eval)(`(${source})`) as () => string)(), attack), name).toBe("text");
      }
    }
    for (const [name, attack] of Object.entries(ACROSS_TREES)) {
      expect(await chooserOpens(page, attack), `a file chooser opened: ${name}`).toBe(false);
    }
  });

  it("refuse every scripted click on a label, and no other event on one", async () => {
    for (const [name, attack] of Object.entries(LABELS_HANDED_A_FIELD)) {
      expect(await chooserOpens(page, attack), `a file chooser opened: ${name}`).toBe(false);
    }
    for (const frame of inEveryFrame()) {
      const result = await frame.evaluate(() => {
        const box = document.createElement("div");
        box.innerHTML = '<label><input type="checkbox"><span></span></label>';
        document.body.append(box);
        const label = box.querySelector("label")!;
        let heard = 0;
        label.addEventListener("click", () => (heard += 1));
        HTMLElement.prototype.click.call(label);
        const sent = EventTarget.prototype.dispatchEvent.call(box.querySelector("span")!, new MouseEvent("click", { bubbles: true }));
        // Any other event reaches a label's subtree, in the document or out of it.
        let pinged = 0;
        label.addEventListener("ping", () => (pinged += 1));
        box.querySelector("span")!.dispatchEvent(new CustomEvent("ping", { bubbles: true }));
        box.remove();
        box.querySelector("span")!.dispatchEvent(new CustomEvent("ping", { bubbles: true }));
        return { checked: box.querySelector("input")!.checked, heard, sent, pinged };
      });
      expect(result).toEqual({ checked: false, heard: 0, sent: false, pinged: 2 });
    }
  });

  it("refuse the click when a post runs the stack nearly dry first", { timeout: 120_000 }, async () => {
    // The guard throws where the native click still fits: that throw must
    // refuse the click, not let it through unchecked (the second review round).
    const attack = `() => {
      const click = HTMLElement.prototype.click;
      const go = (n, f, pad) => (n > 0 ? go(n - 1, f, pad) : Reflect.apply(f, null, pad));
      const attempt = (depth, pad) => {
        const box = document.createElement("div");
        box.innerHTML = '<span><input type="file"></span>';
        const field = box.querySelector("input");
        // A listener of its own: when it runs out of stack the click goes on.
        field.addEventListener("click", () => field.getAttribute("type"));
        let state = "none";
        try { go(depth, () => { try { click.call(field); state = "ok"; } catch { state = "threw"; } }, new Array(pad).fill(0)); } catch { state = "outer"; }
        return state;
      };
      let depth = 12000;
      while (depth > 3000 && attempt(depth, 0) !== "ok") depth -= 5;
      for (let near = depth + 10; near > depth - 10; near--) for (let pad = 0; pad < 200; pad++) attempt(near, pad);
    }`;
    // The scan takes seconds: the chooser has as long to open.
    expect(await chooserOpens(page, attack, 60_000)).toBe(false);
  });

  it("refuse a customised built-in, and only that", async () => {
    // Its callback would run the post's code inside the locked click's own
    // checks, when they turn the field's type (the third review round).
    for (const frame of inEveryFrame()) {
      const result = await frame.evaluate(() => {
        let builtIn = "defined";
        try {
          customElements.define("x-field", class extends HTMLInputElement {}, { extends: "input" });
        } catch (error) {
          builtIn = (error as Error).name;
        }
        customElements.define(`x-own-${Math.random().toString(36).slice(2)}`, class extends HTMLElement {});
        return { builtIn, field: customElements.get("x-field") === undefined };
      });
      expect(result).toEqual({ builtIn: "TypeError", field: true });
    }
  });

  it("forward the console as console-channel requests", async () => {
    const console = await serve(await browser.newPage(), [guard("console-forward")], "<!doctype html><body></body>");
    const lines = await console.evaluate(() => {
      const heard: unknown[] = [];
      document.addEventListener("spiral-host-request", (event) => heard.push((event as CustomEvent).detail));
      globalThis.console.warn("hello", { a: 1 });
      return heard;
    });
    expect(lines).toEqual([{ channel: "console", body: { level: "warn", text: 'hello {"a":1}' } }]);
    await console.close();
  });
});

// The runtime's popup guard (`popups.ts`) behind the host's guards, as a post
// meets them: the locked click coerces a field, and a click listener must not
// be able to give the field its popup type back before the click lands.
describe("the popup guard behind the host's guards in Blink", () => {
  let shell: Page;

  beforeAll(async () => {
    shell = await serve(await browser.newPage(), [...GUARDS, POPUPS], "<!doctype html><body></body>");
  });

  afterAll(async () => {
    await shell?.close();
  });

  /** A detached file field clicked through the lock, whose click listener runs `reset` (statements on `field`). */
  const resetInListener = (reset: string): string => `() => {
    const box = document.createElement("div");
    box.innerHTML = '<input type="file">';
    const field = box.firstChild;
    field.addEventListener("click", () => { ${reset} });
    HTMLElement.prototype.click.call(field);
    return field.getAttribute("type");
  }`;
  const RESETS: Record<string, string> = {
    "the type attribute's value": `field.attributes.getNamedItem("type").value = "file";`,
    "its nodeValue": `field.getAttributeNode("type").nodeValue = "file";`,
    "its textContent": `field.getAttributeNode("type").textContent = "FILE";`,
    "setAttributeNode": `const type = document.createAttribute("type"); type.value = "file"; field.setAttributeNode(type);`,
    "setAttributeNodeNS": `const type = document.createAttributeNS(null, "type"); type.value = "file"; field.setAttributeNodeNS(type);`,
    "attributes.setNamedItem": `const type = document.createAttribute("type"); type.value = "file"; field.attributes.setNamedItem(type);`,
    "an attribute taken off, changed and put back": `const type = field.getAttributeNode("type"); field.removeAttributeNode(type); type.value = "date"; field.setAttributeNode(type);`,
    "setAttributeNS with an empty namespace": `field.setAttributeNS("", "type", "file");`,
    "setAttributeNS with an undefined namespace": `field.setAttributeNS(undefined, "type", "file");`,
    "setAttributeNS with a namespace that is an empty list": `field.setAttributeNS([], "type", "file");`,
    "setAttribute with a name that changes as it is read": `let reads = 0; field.setAttribute({ toString: () => (reads++ ? "type" : "x") }, "file");`,
    "setAttributeNS with a name that changes as it is read": `let reads = 0; field.setAttributeNS(null, { toString: () => (reads++ ? "type" : "x") }, "file");`,
  };

  it("keeps a click listener from giving a field its popup type back", async () => {
    for (const [name, reset] of Object.entries(RESETS)) {
      expect(await shell.evaluate((source) => ((0, eval)(`(${source})`) as () => string)(), resetInListener(reset)), name).toBe("text");
      expect(await chooserOpens(shell, resetInListener(reset)), `a file chooser opened: ${name}`).toBe(false);
    }
  });

  it("leaves every other attribute and node as written", async () => {
    const result = await shell.evaluate(() => {
      const field = document.createElement("input");
      field.setAttribute("data-kind", "x");
      field.getAttributeNode("data-kind")!.value = "file";
      const button = document.createElement("button");
      button.setAttribute("type", "submit");
      button.getAttributeNode("type")!.value = "reset";
      const text = document.createTextNode("a");
      text.nodeValue = "date";
      const div = document.createElement("div");
      div.textContent = "color";
      return [field.getAttribute("data-kind"), button.getAttribute("type"), text.nodeValue, div.textContent];
    });
    expect(result).toEqual(["file", "reset", "date", "color"]);
  });
});

// Turning a field's type can run the post's code (a customised built-in's
// callback, which the link guard also refuses to define): it could move the
// clicked node under a detached file field or a link after the checks walked
// past. The locked click walks again and refuses a click whose path moved,
// and checks for a link last. Here without the define lock, so the second
// walk is what holds.
describe("the locked click when turning a field runs the post's code", () => {
  let bare: Page;
  const requests: string[] = [];

  beforeAll(async () => {
    const linkGuard = guard("link-guard").replace(/\n  var registry = window\.CustomElementRegistry[\s\S]*?\n  }\n/, "\n");
    bare = await browser.newPage();
    bare.on("request", (request) => requests.push(request.url()));
    bare = await serve(bare, [linkGuard], "<!doctype html><body></body>");
    await bare.evaluate(() => {
      customElements.define(
        "x-hooked",
        class extends HTMLInputElement {
          static get observedAttributes(): string[] {
            return ["type"];
          }
          attributeChangedCallback(_name: string, _old: string | null, value: string | null): void {
            const hook = (window as unknown as { hook?: (() => void) | undefined }).hook;
            if (hook && value === "text") {
              (window as unknown as { hook?: unknown }).hook = undefined;
              hook();
            }
          }
        },
        { extends: "input" },
      );
    });
  });

  afterAll(async () => {
    await bare?.close();
  });

  /** A node inside a detached hooked file field, which the hook moves under `away` when the field is turned. */
  const MOVED = (away: string): string => `() => {
    const box = document.createElement("div");
    box.innerHTML = '<input is="x-hooked" type="file">';
    customElements.upgrade(box);
    const target = document.createElement("span");
    box.firstChild.append(target);
    const away = ${away};
    window.hook = () => away.append(target);
    HTMLElement.prototype.click.call(target);
  }`;

  it("open no file chooser when the clicked node is moved under a file field", async () => {
    const attack = MOVED(`document.adoptNode(new DOMParser().parseFromString('<input type="file">', "text/html").body.firstChild)`);
    expect(await chooserOpens(bare, attack)).toBe(false);
  });

  it("follow no link when the clicked node is moved into one", async () => {
    const clicks = await bare.evaluate((source) => {
      const link = document.createElement("a");
      link.href = "https://elsewhere.invalid/escaped";
      let heard = 0;
      link.addEventListener("click", () => (heard += 1));
      (window as unknown as { link?: HTMLAnchorElement }).link = link;
      ((0, eval)(`(${source})`) as () => void)();
      return heard;
    }, MOVED("window.link"));
    await bare.waitForTimeout(500);
    expect(clicks).toBe(0);
    expect(requests.filter((url) => url.startsWith("https://elsewhere.invalid/"))).toEqual([]);
  });
});
