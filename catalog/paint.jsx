import { useEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useViewport, useExpand, useHaptic, useFrame, summary } from "@spiral/sdk";
import { fitCanvas, animate } from "@spiral/play";
import { Scene, Text, Button, Row, Stack, Square, Meta, Only, Avatar, Swatch } from "@spiral/ui";

// Paint, not the kit's accents: a drawing's colours are the drawing's, on a
// sheet of its own (§ 5.76). A stroke keeps the index, so an older picture
// stays a picture.
const PAINT = ["#111827", "#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7"];

// One, few, many — Ukrainian and Russian count in three forms.
const slavic = (n, one, few, many) => {
  const d = n % 10;
  const h = n % 100;
  if (h >= 11 && h <= 14) return many;
  if (d === 1) return one;
  if (d >= 2 && d <= 4) return few;
  return many;
};

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    title: "Малювалка",
    open: "Відкрий, щоб малювати",
    paints: ["Чорна", "Червона", "Жовта", "Зелена", "Синя", "Фіолетова"],
    strokes: (n) => `${n} ${slavic(n, "штрих", "штрихи", "штрихів")}`,
    line: (n) => `На полотні ${n} ${slavic(n, "штрих", "штрихи", "штрихів")}`,
    full: "Полотно заповнене — зітріть його",
    cleared: "Полотно стерто",
    clear: "Стерти",
    sure: "Стерти все?",
    last: (name) => `останнім — ${name}`,
  },
  ru: {
    title: "Рисовалка",
    open: "Открой, чтобы рисовать",
    paints: ["Чёрная", "Красная", "Жёлтая", "Зелёная", "Синяя", "Фиолетовая"],
    strokes: (n) => `${n} ${slavic(n, "штрих", "штриха", "штрихов")}`,
    line: (n) => `На холсте ${n} ${slavic(n, "штрих", "штриха", "штрихов")}`,
    full: "Холст заполнен — сотрите его",
    cleared: "Холст стёрт",
    clear: "Стереть",
    sure: "Стереть всё?",
    last: (name) => `последним — ${name}`,
  },
  en: {
    title: "Doodle together",
    open: "Open to draw",
    paints: ["Black", "Red", "Yellow", "Green", "Blue", "Purple"],
    strokes: (n) => `${n} ${n === 1 ? "stroke" : "strokes"}`,
    line: (n) => `${n} ${n === 1 ? "stroke" : "strokes"} on the canvas`,
    full: "The canvas is full — clear it",
    cleared: "Canvas cleared",
    clear: "Clear",
    sure: "Clear it all?",
    last: (name) => `last: ${name}`,
  },
};

// The viewer's language — or, from a runtime older than the host saying it,
// the frame's own, which is the phone's.
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
// The line an action writes to the card, once per language, so each reader's
// phone shows its own (§ 5.68).
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));

// A new last painter slides in, before it is first painted.
const settle = (el) => {
  if (el) animate(el, [{ transform: "translateY(6px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 380, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "none" });
};

// The sketchbook's wire binding along the top of the page.
const Binding = () => (
  <div aria-hidden="true" style={{ position: "absolute", top: -7, left: 14, right: 14, height: 14, display: "flex", justifyContent: "space-between", pointerEvents: "none", zIndex: 2 }}>
    {Array.from({ length: 11 }, (_, i) => (
      <span key={i} style={{ width: 6, height: 14, borderRadius: 3, background: "linear-gradient(90deg, #8b8f99, #e7e9ee 45%, #6e737e)", boxShadow: "0 1px 1px rgb(0 0 0 / 0.3)" }} />
    ))}
  </div>
);

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const view = useViewport();
  const expand = useExpand();
  const haptic = useHaptic();
  const canvas = useRef(null);
  const ghost = useRef(null);
  const count = useRef(null);
  const live = useRef(null);
  // A stroke that arrives from the room is drawn in, start to end, rather
  // than appearing whole: id → when its drawing began.
  const drawing = useRef(new Map());
  const seen = useRef(null);
  const [revealing, setRevealing] = useState(false);
  const [color, setColor] = useState(0);
  const [error, setError] = useState("");
  const [sure, setSure] = useState(false);
  const strokes = Array.isArray(state.strokes) ? state.strokes : [];
  // Who drew last (operator, 2026-11-13): each new stroke carries its
  // author as `u`; an older stroke without one names nobody.
  const members = useRoomMembers() ?? [];
  const lastBy = strokes.length ? strokes[strokes.length - 1].u : undefined;
  const lastMember = lastBy ? members.find((m) => m.userId === lastBy) : undefined;
  const lastName = lastMember?.displayName ?? (lastBy ? lastBy.replace(/^@/, "").split(":")[0] : undefined);

  const drawStroke = (ctx, w, h, s, upTo = 1) => {
    const p = s.p || [];
    if (p.length < 2) return;
    const n = Math.max(2, Math.ceil((p.length / 2) * upTo) * 2);
    ctx.strokeStyle = PAINT[(s.c ?? 0) % PAINT.length];
    ctx.lineWidth = Math.max(3, w / 90);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo((p[0] / 1000) * w, (p[1] / 1000) * h);
    if (p.length === 2) ctx.lineTo((p[0] / 1000) * w + 0.1, (p[1] / 1000) * h);
    for (let i = 2; i < n; i += 2) ctx.lineTo((p[i] / 1000) * w, (p[i + 1] / 1000) * h);
    ctx.stroke();
  };

  const redraw = () => {
    const el = canvas.current;
    if (!el) return false;
    const ctx = fitCanvas(el);
    if (!ctx) return false;
    const { width, height } = el.getBoundingClientRect();
    ctx.clearRect(0, 0, width, height);
    const now = performance.now();
    let moving = false;
    strokes.forEach((s) => {
      const began = drawing.current.get(s.id);
      const k = began === undefined ? 1 : Math.min(1, (now - began) / 380);
      if (k < 1) moving = true;
      else drawing.current.delete(s.id);
      drawStroke(ctx, width, height, s, k);
    });
    if (live.current) drawStroke(ctx, width, height, live.current);
    return moving;
  };

  // Strokes new since the last look are drawn in over a few frames — not on
  // the first look (a picture opened is a picture), and not my own, which
  // my finger already drew.
  useEffect(() => {
    const ids = strokes.map((s) => s.id);
    if (seen.current) {
      const fresh = ids.filter((id) => !seen.current.has(id) && !drawing.current.has(id));
      const now = performance.now();
      fresh.forEach((id) => drawing.current.set(id, now));
      if (fresh.length) setRevealing(true);
    }
    // Wiped for everyone: the old picture fades off the page.
    if (seen.current && seen.current.size > 0 && ids.length === 0 && ghost.current && canvas.current) {
      // A picture of the old drawing (an image, not a second canvas: a
      // post's canvas is the one a reader — or a test — finds).
      const g = ghost.current;
      try { g.src = canvas.current.toDataURL(); } catch { /* nothing to fade */ }
      animate(g, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-6%) scale(0.98)" }], { duration: 320, easing: "cubic-bezier(0.7, 0, 0.84, 0)", fill: "none" });
    }
    seen.current = new Set(ids);
  }, [strokes.length]);

  useEffect(() => {
    redraw();
    const el = canvas.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => redraw());
    ro.observe(el);
    return () => ro.disconnect();
  });
  // The draw-in runs on the post's frame loop only while a stroke is still
  // being drawn in, and stops itself when the last one is whole. Eager: a
  // phone nobody has touched yet still sees a friend's line arrive.
  useFrame(() => {
    if (!redraw()) setRevealing(false);
  }, { eager: true, running: revealing });

  useEffect(() => {
    animate(count.current, [{ transform: "scale(1.2)" }, { transform: "none" }], { easing: { stiffness: 520, damping: 18 }, fill: "none" });
  }, [strokes.length]);

  const point = (e) => {
    const r = canvas.current.getBoundingClientRect();
    const x = Math.round(((e.clientX - r.left) / r.width) * 1000);
    const y = Math.round(((e.clientY - r.top) / r.height) * 1000);
    return [Math.min(1000, Math.max(0, x)), Math.min(1000, Math.max(0, y))];
  };

  // In the chat the sheet is a picture: a tap opens the viewer to draw, and
  // a swipe over it scrolls the conversation — it used to open the viewer
  // on the touch, so a thumb scrolling past a drawing was taken away from
  // the chat (§ 5.80 had already stopped it leaving dots in the picture).
  const row = view.mode === "row";
  const from = useRef(null);
  const open = (e) => {
    const start = from.current;
    from.current = null;
    // A finger (or a mouse) that travelled was going somewhere else.
    if (!row || (start && Math.abs(e.clientX - start[0]) + Math.abs(e.clientY - start[1]) > 12)) return;
    expand().catch(() => {});
  };
  const down = (e) => {
    if (row) { from.current = [e.clientX, e.clientY]; return; }
    e.currentTarget.setPointerCapture?.(e.pointerId);
    live.current = { c: color, p: point(e) };
    redraw();
  };

  const move = (e) => {
    const s = live.current;
    if (!s) return;
    const [x, y] = point(e);
    const n = s.p.length;
    if (Math.abs(x - s.p[n - 2]) + Math.abs(y - s.p[n - 1]) < 8 || n >= 400) return;
    s.p.push(x, y);
    redraw();
  };

  const up = () => {
    const s = live.current;
    if (!s) return;
    const item = { id: Math.random().toString(36).slice(2, 8), c: s.c, p: s.p, ...(Spiral.viewer ? { u: Spiral.viewer } : {}) };
    const total = strokes.length + 1;
    Promise.resolve(
      apply({ listAppend: { path: "strokes", item } },
        summary({ line: every((w) => w.line(total)) }))
    ).catch((failure) => {
      // Only a full canvas is the canvas's fault; anything else passes.
      if (/too ?large|stateTooLarge/i.test(String(failure))) setError(w.full);
    });
    live.current = null;
    seen.current?.add(item.id);
    setError("");
    haptic("light");
  };

  // Everyone's drawing goes with one tap — so it takes two.
  useEffect(() => {
    if (!sure) return undefined;
    const t = setTimeout(() => setSure(false), 3000);
    return () => clearTimeout(t);
  }, [sure]);
  const clear = () => {
    if (!sure) { setSure(true); haptic("light"); return; }
    setSure(false);
    live.current = null;
    setError("");
    apply({ set: { path: "strokes", value: [] } }, summary({ line: every((w) => w.cleared) }));
    haptic("medium");
  };

  // A sketchbook (§ 5.76): a white page with its wire binding on a wooden
  // desk, six blobs of paint under it, drawn on full screen and shown in the
  // chat as it is. The sheet is SQUARE wherever it is shown: a stroke is
  // stored in the sheet's own 0…1000 in both directions, and a sheet that
  // was wide in the chat and tall full screen turned every circle into an
  // ellipse (§ 5.80).
  return (
    <Scene theme="paper" bg="linear-gradient(180deg, #f3e3c8 0%, #e8d2ad 100%)" style={{ padding: "10px 12px 10px" }}>
      <Stack gap={6}>
        <Text variant="title">{w.title}</Text>
        <Square>
          <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: 6, background: "#fffdf8", boxShadow: "0 1px 2px rgb(60 40 20 / 0.25), 0 8px 18px rgb(60 40 20 / 0.18), 3px 3px 0 #efe6d4, 6px 6px 0 #e3d6bd", overflow: "visible" }}>
            <Binding />
            <div style={{ position: "absolute", inset: 0, borderRadius: 6, overflow: "hidden", background: "repeating-linear-gradient(180deg, transparent 0 23px, rgb(120 160 200 / 0.12) 23px 24px)" }}>
              <canvas
                ref={canvas}
                onClick={open}
                onPointerDown={down}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={up}
                style={{ width: "100%", height: "100%", display: "block", touchAction: row ? "manipulation" : "none" }}
              />
              <img ref={ghost} alt="" aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", opacity: 0 }} />
            </div>
            {/* An empty page says how to start; a drawn one is left clear. */}
            {strokes.length === 0 && (
              <Only in="row">
                <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>
                  <span className="s-chip" style={{ background: "rgb(59 42 26 / 0.82)", color: "#fffdf8" }}>{w.open}</span>
                </div>
              </Only>
            )}
          </div>
        </Square>
        {/* The chat row shows the picture, not the tools (operator, 2026-11-13):
            the paints and Clear live where you draw, full screen. */}
        <Only in="expanded">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0 6px", borderRadius: 999, background: "linear-gradient(180deg, #c99a62, #a8763f)", boxShadow: "inset 0 2px 0 rgb(255 255 255 / 0.25), 0 2px 0 #7a5228" }}>
            {PAINT.map((c, i) => (
              <Swatch key={c} color={c} label={w.paints[i]} picked={color === i} onPick={() => setColor(i)} />
            ))}
          </div>
        </Only>
        <Row between>
          {/* Who drew last, with their face — and how much is on the page. */}
          {/* The line keeps a face's height whether or not there is one yet,
              so the page above does not shrink when the first author lands. */}
          <div key={lastBy ?? "nobody"} ref={settle} style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, minHeight: 26, flex: "1 1 auto" }}>
            {lastName && (
              <span style={{ flex: "none", borderRadius: "50%", boxShadow: "0 0 0 2px #fffdf8, 0 1px 3px rgb(60 40 20 / 0.35)", display: "inline-flex" }}>
                <Avatar name={lastName} userId={lastBy} src={lastMember?.avatarUrl} size={22} />
              </span>
            )}
            <Meta truncate>
              <span ref={count} style={{ display: "inline-block" }}>{error || w.strokes(strokes.length)}</span>
              {!error && lastName ? <> · {w.last("")}<b style={{ fontWeight: 700 }}>{lastName.split(" ")[0]}</b></> : ""}
            </Meta>
          </div>
          <Only in="expanded">
            <Button variant="secondary" onPress={clear} disabled={!strokes.length}>{sure ? w.sure : w.clear}</Button>
          </Only>
        </Row>
      </Stack>
    </Scene>
  );
}
