/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

THE WEB PLAYER: a catalogue post, tried in a browser, with nothing sent.

    /play/?post=<template-id>&lang=en|uk|ru[&spark=1][&theme=light][&chrome=lite]

The catalogue studio's local mode, made for visitors to the landing
(spiral.md, which serves it at /play/; the `/catalog/<id>` pages stay
script-free and do not frame it — decision 111). Every phone is the REAL shell document running the
REAL runtime the app ships (`ios/Sources/dist`) on the template the app
publishes (the packed `app.js`), so there is no second copy of any game. The
room is `src/studio/room.ts`, the studio's own, and it lives here, in this
page: the posts' state never leaves the visitor's browser. The player is
served with `connect-src 'none'`, so it couldn't send anything if it tried.

A post for one plays on one phone; a post for two or more on two, side by
side — or, in a narrow frame, one at a time behind a «You / Friend» switch.
With `spark=1`, a game Spark knows (`spark.ts`) puts Spark in the second
seat and shows one phone.

The page that embeds the player owns the call to action: inside a sandboxed
frame, a link could not leave anyway. Opened on its own, the player shows
one, to the template's catalogue page (`/catalog/<id>`).
*/

import { LocalRoom, type RoomPerson, type RoomPush } from "../studio/room.ts";
import { isPlayerMessage, type FromPhone, type ToHostPage, type ToPhone } from "./protocol.ts";
import { SPARK_DRIVERS } from "./spark.ts";
import { languageOf, WORDS } from "./words.ts";

interface CatalogEntry {
  readonly titles: Readonly<Record<string, string>>;
  readonly players: string;
  readonly aspect: string;
  readonly capabilities: readonly string[];
  readonly runtime: string;
  readonly maxStateBytes: number;
}

type Mode = "row" | "expanded";

/** The row's box per aspect, and the full-screen viewer: the app's sizes (POST_DESIGN.md). */
const BOX: Readonly<Record<string, readonly [number, number]>> = {
  "4:3": [322, 242],
  "1:1": [322, 322],
  "3:2": [322, 215],
  "16:9": [322, 181],
  "3:4": [225, 300],
};
const EXPANDED: readonly [number, number] = [402, 724];
/** The bubble around a post, as in the chat. */
const PAD = 5;
const GAP = 20;
const CAPTION = 26;
/** Larger than life on a wide screen, but not by much. */
const MAX_SCALE = 1.4;

const ID = { a: "@you:try.spiral.md", b: "@friend:try.spiral.md", spark: "@spark:try.spiral.md" } as const;

const query = new URLSearchParams(location.search);
const postId = query.get("post") ?? "";
const lang = languageOf(query.get("lang"));
const words = WORDS[lang];
const framed = window.parent !== window;
document.documentElement.lang = lang;
if (query.get("theme") === "light") document.documentElement.dataset["theme"] = "light";
// `chrome=lite`: the host page already says what this is and that nothing is
// sent, so the player drops its note and its player count (the landing).
if (query.get("chrome") === "lite") document.documentElement.dataset["chrome"] = "lite";

const catalog = JSON.parse(document.getElementById("spiral-player-catalog")?.textContent ?? "{}") as Record<string, CatalogEntry>;
const entry = Object.prototype.hasOwnProperty.call(catalog, postId) ? catalog[postId] : undefined;
const driver = query.get("spark") === "1" ? SPARK_DRIVERS[postId] : undefined;

const $ = <T extends HTMLElement>(selector: string): T => {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`missing ${selector}`);
  return found;
};

const tellHost = (event: ToHostPage["event"]): void => {
  if (!framed) return;
  const message: ToHostPage = { kind: "spiral-player", event, post: postId };
  window.parent.postMessage(message, "*");
};

const fail = (text: string): void => {
  $(".stage").replaceChildren(Object.assign(document.createElement("p"), { className: "failed", textContent: text }));
  tellHost("failed");
};

// ---------------------------------------------------------------- phones

interface Phone {
  readonly key: "a" | "b";
  readonly person: RoomPerson;
  readonly label: string;
  readonly figure: HTMLElement;
  readonly frame: HTMLIFrameElement;
  painted: boolean;
}

const phones: Phone[] = [];
let mode: Mode = "row";
let shown: "a" | "b" = "a";
let room: LocalRoom | undefined;

const send = (phone: Phone, message: ToPhone): void => phone.frame.contentWindow?.postMessage(message, "*");

const push = (message: RoomPush, onlyUserId?: string): void => {
  for (const phone of phones) if (!onlyUserId || phone.person.userId === onlyUserId) send(phone, { spiralPlayer: "push", message });
  if (message.kind === "state.changed") scheduleSpark();
};

const mountRequest = (phone: Phone) => ({
  instanceId: `$try-${postId}`,
  documentUrl: `a/${postId}.html`,
  capabilities: entry!.capabilities,
  runtimeVersion: entry!.runtime,
  viewerId: phone.person.userId,
  language: lang,
});

const onPhoneMessage = (phone: Phone, message: FromPhone): void => {
  switch (message.spiralPlayer) {
    case "phone-ready":
      send(phone, { spiralPlayer: "mount", request: mountRequest(phone), mode });
      return;
    case "call": {
      const reply = room!.call(phone.key, phone.person.userId, message.method, message.args);
      send(phone, { spiralPlayer: "reply", id: message.id, payload: JSON.stringify(reply) });
      return;
    }
    case "painted":
      phone.painted = true;
      phone.figure.classList.remove("loading");
      if (phones.every((p) => p.painted)) tellHost("ready");
      return;
    case "error":
      console.error(`[spiral-player] ${phone.key}: ${message.message}`);
      return;
    case "escape":
      tellHost("escape");
      return;
  }
};

// Esc on the player's own page (its buttons); the phones report theirs.
// Esc, and not the one that ends an IME composition: WebKit sends that one
// after compositionend, with isComposing false but keyCode 229.
const isEscape = (event: KeyboardEvent): boolean => event.key === "Escape" && !event.isComposing && event.keyCode !== 229;
document.addEventListener("keydown", (event) => {
  if (isEscape(event)) tellHost("escape");
});

window.addEventListener("message", (event) => {
  if (!isPlayerMessage(event.data)) return;
  const phone = phones.find((p) => p.frame.contentWindow === event.source);
  if (phone) onPhoneMessage(phone, event.data as FromPhone);
});

// ---------------------------------------------------------------- Spark

let sparkTimer: ReturnType<typeof setTimeout> | undefined;
/** Long enough to see the other mark drawn in; short enough not to wait. */
const SPARK_THINKS_MS = 700;

const scheduleSpark = (): void => {
  if (!driver || !room) return;
  clearTimeout(sparkTimer);
  if (!driver.decide(room.state, ID.spark, Date.now())) return;
  sparkTimer = setTimeout(() => {
    // Decided afresh on the state as it is now: the person may have moved on.
    const move = room && driver.decide(room.state, ID.spark, Date.now());
    if (move) room!.call("spark", ID.spark, "state.shared.write", JSON.stringify({ op: move.op }));
  }, SPARK_THINKS_MS);
};

// ---------------------------------------------------------------- layout

const box = (): readonly [number, number] => (mode === "expanded" ? EXPANDED : BOX[entry?.aspect ?? "1:1"] ?? BOX["1:1"]!);

/** Whether two phones do not fit side by side, so one shows at a time. */
let single = false;

const layout = (): void => {
  if (!entry) return;
  const stage = $(".stage");
  const [w, h] = box();
  const phoneW = w + 2 * PAD;
  const phoneH = h + 2 * PAD + CAPTION;
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  const both = phones.length * phoneW + (phones.length - 1) * GAP;
  // Two phones go one at a time when side by side they would shrink below
  // what one shows: the visitor sees more of a post, and taps hit.
  single = phones.length > 1 && width / both < Math.min(0.8, width / phoneW, height / phoneH);
  document.body.classList.toggle("single", single);
  // The other phone stays laid out at its size, out of sight, so its post
  // keeps measuring the box it will be shown in.
  for (const phone of phones) phone.figure.classList.toggle("away", single && phone.key !== shown);
  const across = single ? phoneW : both;
  const scale = Math.max(0.3, Math.min(MAX_SCALE, width / across, height / phoneH));
  const row = $(".phones");
  row.style.transform = `scale(${scale})`;
  row.style.width = `${across}px`;
  row.style.height = `${phoneH}px`;
  for (const phone of phones) {
    phone.frame.width = String(w);
    phone.frame.height = String(h);
  }
  // Keep the scaled row's footprint, so the stage centres it.
  const holder = $(".fit");
  holder.style.width = `${across * scale}px`;
  holder.style.height = `${phoneH * scale}px`;
};

const setMode = (next: Mode): void => {
  if (next === mode) return;
  mode = next;
  $<HTMLButtonElement>("#full").textContent = mode === "expanded" ? words.back : words.full;
  $<HTMLButtonElement>("#full").setAttribute("aria-pressed", String(mode === "expanded"));
  layout();
  for (const phone of phones) send(phone, { spiralPlayer: "mode", mode });
};

const show = (key: "a" | "b"): void => {
  shown = key;
  for (const tab of document.querySelectorAll<HTMLButtonElement>(".tabs button")) {
    tab.setAttribute("aria-selected", String(tab.dataset["key"] === key));
  }
  layout();
};

// ---------------------------------------------------------------- start

const start = (): void => {
  $("#note").textContent = words.note;
  if (!entry) {
    fail(words.missing);
    return;
  }
  document.title = `${entry.titles[lang] ?? entry.titles["en"] ?? postId} · Spiral`;
  const solo = entry.players === "1";
  const people: RoomPerson[] = [{ userId: ID.a, displayName: words.names[0] }];
  if (driver) people.push({ userId: ID.spark, displayName: "Spark" });
  else if (!solo) people.push({ userId: ID.b, displayName: words.names[1] });
  $("#count").textContent = driver ? words.withSpark : words.players(people.length);

  room = new LocalRoom(
    { id: postId, people, maxStateBytes: entry.maxStateBytes, roomId: "!try:spiral.md" },
    { push, expand: () => setMode("expanded") },
  );

  const onPhones = people.filter((p) => p.userId !== ID.spark);
  const row = $(".phones");
  onPhones.forEach((person, i) => {
    const key = i === 0 ? "a" : "b";
    // The visitor is just "You" (the post itself names them so); the other
    // phone carries its person's name.
    const label = i === 0 ? words.you : `${words.friend} · ${person.displayName}`;
    const figure = document.createElement("figure");
    figure.className = "phone loading";
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    const frame = document.createElement("iframe");
    frame.title = `${entry.titles[lang] ?? postId} — ${label}`;
    frame.src = "phone.html";
    bubble.append(frame);
    const caption = document.createElement("figcaption");
    caption.textContent = label;
    figure.append(bubble, caption);
    row.append(figure);
    phones.push({ key, person, label, figure, frame, painted: false });
  });

  if (phones.length === 1) document.body.classList.add("one-phone");
  if (phones.length > 1) {
    const tabs = $(".tabs");
    tabs.setAttribute("aria-label", words.phones);
    for (const phone of phones) {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.setAttribute("role", "tab");
      tab.dataset["key"] = phone.key;
      tab.textContent = phone.key === "a" ? words.you : words.friend;
      tab.addEventListener("click", () => show(phone.key));
      tabs.append(tab);
    }
    show("a");
  }

  const full = $<HTMLButtonElement>("#full");
  full.textContent = words.full;
  full.setAttribute("aria-pressed", "false");
  full.addEventListener("click", () => setMode(mode === "expanded" ? "row" : "expanded"));
  const again = $<HTMLButtonElement>("#again");
  again.textContent = words.again;
  again.addEventListener("click", () => {
    clearTimeout(sparkTimer);
    room!.reset();
    setMode("row");
    for (const phone of phones) {
      phone.painted = false;
      phone.figure.classList.add("loading");
      phone.frame.src = "phone.html";
    }
  });

  if (!framed) {
    const cta = $<HTMLAnchorElement>("#cta");
    cta.textContent = words.cta;
    cta.href = `/catalog/${encodeURIComponent(postId)}`;
    cta.hidden = false;
  }

  new ResizeObserver(layout).observe($(".stage"));
  layout();
};

start();
