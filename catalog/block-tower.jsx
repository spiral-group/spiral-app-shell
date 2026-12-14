import { useEffect, useRef, useState } from "react";
import { Spiral, useFrame, useSound, useHaptic, useLeaderboard, useRoomMembers, useViewport } from "@spiral/sdk";
import { fitCanvas, animate, burst } from "@spiral/play";
import { Scene, Stack, Fill, Row, Text, Meta, Only, Leaderboard } from "@spiral/ui";

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: { title: "Вежа", none: "рекорду ще немає", ready: "Торкніться, щоб будувати", over: (s) => `Упала · ${s}`, again: "Торкніться — ще раз", best: (b) => `ваш рекорд ${b}`, level: "Рівно!", tower: (n) => `Вежа, поверхів: ${n}`, record: "Новий рекорд!", building: "Опускайте поверх точно над вежею", failed: "Не вдалося записати — спробуйте ще раз" },
  ru: { title: "Башня", none: "рекорда ещё нет", ready: "Коснитесь, чтобы строить", over: (s) => `Упала · ${s}`, again: "Коснитесь — ещё раз", best: (b) => `ваш рекорд ${b}`, level: "Ровно!", tower: (n) => `Башня, этажей: ${n}`, record: "Новый рекорд!", building: "Опускайте этаж точно над башней", failed: "Не удалось записать — попробуйте ещё раз" },
  en: { title: "Block tower", none: "no record yet", ready: "Tap to build", over: (s) => `It fell · ${s}`, again: "Tap to go again", best: (b) => `your best ${b}`, level: "Dead level!", tower: (n) => `Tower, floors: ${n}`, record: "New record!", building: "Drop each floor right over the tower", failed: "Couldn't save that — try again" },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);

// Across, in shares of the box's width; up, in shares of its height. Each floor
// is a storey: what overhangs the one below falls off, and the next is that
// much narrower.
const FIRST = 0.52;
const FLOOR = 0.09;
const SPEED = 0.55;
const FASTER = 0.018;
const LEVEL = 0.012;
// Facades: a wall and its trim, in turn up the tower.
const PAINT = [["#f2a65a", "#c9743a"], ["#7cc6c0", "#3f8f8a"], ["#f28a8a", "#c25555"], ["#a7b8f2", "#6a7fc9"], ["#f5d26b", "#c9a238"], ["#b99ae6", "#7f5fb8"]];

const fresh = () => ({ mode: "ready", floors: [{ x: (1 - FIRST) / 2, w: FIRST, c: 0 }], block: null, bits: [], cam: 0, t: 0, overAt: 0, flash: 0, land: 0 });
const nextBlock = (g) => {
  const top = g.floors[g.floors.length - 1];
  const fromLeft = g.floors.length % 2 === 1;
  return { x: fromLeft ? -top.w : 1, w: top.w, dir: fromLeft ? 1 : -1, c: g.floors.length % PAINT.length };
};

// A storey: a wall, a cornice, and a row of windows, lit or not.
const storey = (ctx, x, y, w, h, c, n, night) => {
  const [wall, trim] = PAINT[c];
  ctx.fillStyle = wall;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = trim;
  ctx.fillRect(x, y, w, Math.max(2, h * 0.14));
  ctx.fillStyle = "rgb(0 0 0 / 0.12)";
  ctx.fillRect(x + w - Math.max(3, w * 0.06), y, Math.max(3, w * 0.06), h);
  const pane = h * 0.42, gap = pane * 0.9;
  const count = Math.max(0, Math.floor((w - gap) / (pane + gap)));
  const start = x + (w - (count * pane + (count - 1) * gap)) / 2;
  for (let k = 0; k < count; k += 1) {
    const lit = night && ((n * 7 + k * 3) % 5) < 3;
    ctx.fillStyle = lit ? "#ffe9a3" : "#3d4f6e";
    ctx.fillRect(start + k * (pane + gap), y + h * 0.34, pane, h * 0.44);
  }
};

// The still part — the sky and a skyline — once per size; the tower's
// height then darkens it with a veil.
const backdrop = (W, H, dpr) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(W * dpr));
  c.height = Math.max(1, Math.round(H * dpr));
  const ctx = c.getContext("2d");
  ctx.scale(dpr, dpr);
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#7ec3f0");
  sky.addColorStop(0.7, "#cfe9f7");
  sky.addColorStop(1, "#fde3c4");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  return c;
};

// A small cup for the chat's best — drawn, not an emoji.
const Cup = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: "none" }}>
    <path d="M6 3h12v5a6 6 0 0 1-12 0z" fill="#ffcf3f" />
    <path d="M6 5H3v2a4 4 0 0 0 4 4M18 5h3v2a4 4 0 0 1-4 4" fill="none" stroke="#ffcf3f" strokeWidth="2" />
    <path d="M10 14h4v3h-4z M7 19h10v2H7z" fill="#e8a91c" />
  </svg>
);

// The result card arrives on a spring the moment it mounts (a ref callback
// runs before the first paint). Only FROM is animated; the card's own style
// is its rest, so nothing has to be committed at the end.
const arrive = (el) => {
  if (el) animate(el, [{ transform: "translateY(26px) scale(0.86)", opacity: 0 }, { transform: "none", opacity: 1 }], { easing: { stiffness: 380, damping: 20 }, fill: "none" });
};

// On the game-over card «…try again» would read as «play again»: the card
// says only that the score was not saved.
const unsaved = (w) => w.failed.split(" — ")[0];

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const board = useLeaderboard();
  const members = useRoomMembers();
  const sound = useSound();
  const haptic = useHaptic();
  const view = useViewport();
  const canvas = useRef(null);
  const stage = useRef(null);
  const hud = useRef(null);
  const praise = useRef(null);
  const bg = useRef(null);
  const game = useRef(fresh());
  const [score, setScore] = useState(0);
  const [mode, setMode] = useState("ready");
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };
  // A new game starts with a clean card.
  useEffect(() => { if (failed && mode !== "over") setFailed(false); }, [mode]);
  const [record, setRecord] = useState(false);
  const [resting, setResting] = useState(false);
  useEffect(() => {
    if (mode !== "over") { setResting(false); return undefined; }
    const t = setTimeout(() => setResting(true), 1800);
    return () => clearTimeout(t);
  }, [mode]);
  useEffect(() => {
    if (score > 0) animate(hud.current, [{ transform: "scale(1.45)" }, { transform: "scale(1)" }], { easing: { stiffness: 540, damping: 17 } });
  }, [score]);
  useEffect(() => {
    if (mode === "over" && record) burst(stage.current, { from: [0.5, 0.42], count: 34 });
  }, [mode]);

  useFrame(({ dt }) => {
    const el = canvas.current;
    const ctx = el ? fitCanvas(el) : null;
    if (!ctx) return;
    const { width: W, height: H } = el.getBoundingClientRect();
    const g = game.current;
    const s = dt / 1000;
    // A storey is a share of the square the box allows, so the full screen
    // shows a taller street, not giant storeys.
    const h = Math.min(H, W) * FLOOR;
    const ground = H * 0.9;
    g.t += s;

    if (g.mode === "play" && g.block) {
      const b = g.block;
      b.x += b.dir * (SPEED + (g.floors.length - 1) * FASTER) * s;
      if (b.x > 1) b.dir = -1;
      if (b.x < -b.w) b.dir = 1;
    }
    const wanted = Math.max(0, (g.floors.length + 3) * h - (ground - H * 0.08));
    g.cam += (wanted - g.cam) * Math.min(1, s * 6);
    for (const bit of g.bits) { bit.vy += H * 2.4 * s; bit.y += bit.vy * s; bit.spin += bit.vs * s; }
    g.bits = g.bits.filter((bit) => bit.y < H + g.cam + 60);

    // Day turns to night as the tower climbs out of the street.
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (!bg.current || bg.current.w !== W || bg.current.h !== H || bg.current.dpr !== dpr) bg.current = { w: W, h: H, dpr, img: backdrop(W, H, dpr) };
    ctx.drawImage(bg.current.img, 0, 0, W, H);
    const high = Math.min(1, g.floors.length / 24);
    if (high > 0) {
      ctx.fillStyle = `rgb(24 22 70 / ${high * 0.82})`;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = `rgb(255 255 255 / ${high})`;
      for (let k = 0; k < 22; k += 1) ctx.fillRect(((k * 97) % 100) / 100 * W, ((k * 61) % 70) / 100 * H, 1.6, 1.6);
    }
    const y0 = ground + g.cam;
    const night = high > 0.35;
    // The skyline behind, then the street.
    ctx.fillStyle = night ? "#2b2d63" : "#9db7d6";
    for (let k = 0; k < 9; k += 1) {
      const bw = W * (0.08 + ((k * 13) % 5) * 0.015), bh = H * (0.12 + ((k * 7) % 6) * 0.035);
      ctx.fillRect((k / 9) * W + ((k * 11) % 7), y0 - bh, bw, bh);
    }
    ctx.fillStyle = "#4b4f5c";
    ctx.fillRect(0, y0, W, H);
    ctx.fillStyle = "#f5d26b";
    for (let x = 6; x < W; x += 30) ctx.fillRect(x, y0 + H * 0.05, 14, 2);
    ctx.fillStyle = "#8b909e";
    ctx.fillRect(0, y0, W, 4);

    g.floors.forEach((f, i) => storey(ctx, f.x * W, y0 - (i + 1) * h, f.w * W, h - 1, f.c, i, night));
    for (const bit of g.bits) {
      ctx.save();
      ctx.translate(bit.x * W + (bit.w * W) / 2, bit.y + h / 2);
      ctx.rotate(bit.spin);
      storey(ctx, -(bit.w * W) / 2, -h / 2, bit.w * W, h - 1, bit.c, 0, night);
      ctx.restore();
    }
    // The crane: a cable from above and a hook carrying the next storey.
    if (g.block) {
      const b = g.block;
      const by = y0 - (g.floors.length + 1) * h - h * 0.5;
      const cx = (b.x + b.w / 2) * W;
      ctx.strokeStyle = night ? "#c9cde0" : "#3d4f6e";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, by - h * 0.35);
      ctx.moveTo(cx, by - h * 0.35);
      ctx.lineTo(b.x * W + 4, by);
      ctx.moveTo(cx, by - h * 0.35);
      ctx.lineTo((b.x + b.w) * W - 4, by);
      ctx.stroke();
      ctx.fillStyle = "#f2b02e";
      ctx.beginPath();
      ctx.arc(cx, by - h * 0.35, 3.5, 0, Math.PI * 2);
      ctx.fill();
      storey(ctx, b.x * W, by, b.w * W, h - 1, b.c, g.floors.length, night);
    }
    // A storey set down: a puff of dust at its feet; dead level, a white line.
    const since = g.t - g.land;
    if (since < 0.35 && g.floors.length > 1) {
      const top = g.floors[g.floors.length - 1];
      const fy = y0 - (g.floors.length - 1) * h;
      ctx.fillStyle = `rgb(255 255 255 / ${0.6 * (1 - since / 0.35)})`;
      for (const side of [0, 1]) {
        ctx.beginPath();
        ctx.arc((top.x + side * top.w) * W + (side ? 1 : -1) * since * 40, fy - 2, 3 + since * 18, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (g.flash > g.t) {
      const top = g.floors[g.floors.length - 1];
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      ctx.strokeRect(top.x * W - 1, y0 - g.floors.length * h - 1, top.w * W + 2, h + 1);
    }
  }, { running: !resting });

  useEffect(() => {
    if (mode === "over" && score > 0) wrote(board.submit(score));
  }, [mode]);

  const tap = () => {
    if (!members) return;
    const g = game.current;
    if (g.mode === "over") {
      if (g.t - g.overAt < 0.6) return;
      Object.assign(g, fresh(), { t: g.t });
      setScore(0);
      setRecord(false);
      setMode("ready");
    }
    if (g.mode === "ready") {
      g.mode = "play";
      g.block = nextBlock(g);
      setMode("play");
      sound("tap");
      haptic("light");
      return;
    }
    const b = g.block, top = g.floors[g.floors.length - 1];
    const el = canvas.current;
    const box = el?.getBoundingClientRect();
    const H = box?.height ?? 0;
    const y = (H * 0.9) + g.cam - (g.floors.length + 1) * Math.min(H, box?.width ?? 0) * FLOOR;
    const from = Math.max(b.x, top.x), to = Math.min(b.x + b.w, top.x + top.w);
    if (to - from <= 0) {
      g.bits.push({ x: b.x, w: b.w, c: b.c, y, vy: 0, spin: 0, vs: b.dir * 2.5 });
      g.block = null;
      g.mode = "over";
      g.overAt = g.t;
      const mine = board.mine?.best;
      const floors = g.floors.length - 1;
      setRecord(floors > 0 && (mine === undefined || floors > mine));
      setMode("over");
      sound("lose");
      haptic("warning");
      return;
    }
    if (Math.abs(b.x - top.x) < LEVEL) {
      g.floors.push({ x: top.x, w: top.w, c: b.c });
      g.flash = g.t + 0.25;
      // The praise is written only while it shows, so it is never read out
      // as part of the post afterwards.
      if (praise.current) praise.current.textContent = w.level;
      animate(praise.current, [{ transform: "translateY(10px) scale(0.6)", opacity: 0 }, { transform: "none", opacity: 1, offset: 0.35 }, { transform: "translateY(-8px)", opacity: 0 }], { duration: 900, easing: "ease-out", fill: "none" }).then(() => {
        if (praise.current && game.current.flash <= game.current.t) praise.current.textContent = "";
      });
      sound("win", 0.5);
      haptic("medium");
    } else {
      g.floors.push({ x: from, w: to - from, c: b.c });
      if (b.x < from) g.bits.push({ x: b.x, w: from - b.x, c: b.c, y, vy: 0, spin: 0, vs: -2 });
      if (b.x + b.w > to) g.bits.push({ x: to, w: b.x + b.w - to, c: b.c, y, vy: 0, spin: 0, vs: 2 });
      sound("pop");
      haptic("light");
    }
    g.land = g.t;
    g.block = nextBlock(g);
    setScore(g.floors.length - 1);
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); tapRef.current(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const tapRef = useRef(tap);
  tapRef.current = tap;

  const leader = board.leader;
  const mine = board.mine?.best;
  const touch = view.mode === "expanded" ? "none" : "manipulation";
  const footer = mode === "ready" ? w.ready : mode === "play" ? (mine ? w.best(mine) : w.building) : w.again;
  // A click, not a press: a thumb that lands here to scroll the chat is the
  // chat's, and must not drop a storey.
  return (
    <Scene theme="night" bg="linear-gradient(180deg, #23305e 0%, #171f40 100%)">
      <Stack>
        <Row between>
          <Text variant="title" style={{ flex: "none" }}>{w.title}</Text>
          <span className="s-chip" style={{ minWidth: 0, flex: "0 1 auto" }}><Cup /><span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{leader ? `${leader.name.split(" ")[0]} · ${leader.best}` : w.none}</span></span>
        </Row>
        <Fill>
          <div ref={stage} onClick={tap} style={{ position: "relative", height: "100%", borderRadius: 14, overflow: "hidden", touchAction: touch, boxShadow: "inset 0 0 0 2px rgb(255 255 255 / 0.1)" }}>
            <canvas ref={canvas} role="img" aria-label={w.tower(score)} style={{ width: "100%", height: "100%", display: "block" }} />
            <div style={{ position: "absolute", top: 6, left: 0, right: 0, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
              <div ref={hud} className="s-hud" style={{ fontSize: "clamp(28px, 13cqmin, 56px)", lineHeight: 1, fontVariantNumeric: "tabular-nums", visibility: mode === "ready" ? "hidden" : "visible" }}>{score}</div>
            </div>
            <div style={{ position: "absolute", left: 0, right: 0, bottom: "14%", display: "flex", justifyContent: "center", pointerEvents: "none" }}>
              <div ref={praise} aria-hidden="true" className="s-hud" style={{ opacity: 0, fontSize: "clamp(14px, 5.5cqmin, 22px)", color: "#fff2a8" }} />
            </div>
            {mode === "over" && (
              <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>
                <div ref={arrive} style={{ minWidth: "56%", maxWidth: "86%", padding: "12px 16px", borderRadius: 18, background: "rgb(250 250 255 / 0.96)", color: "#1d2246", textAlign: "center", boxShadow: "0 10px 26px rgb(10 10 40 / 0.4), 0 0 0 3px #f2b02e" }}>
                  <div style={{ fontWeight: 900, fontSize: "clamp(17px, 7cqmin, 28px)", lineHeight: 1.15 }}>{w.over(score)}</div>
                  {(failed || record || mine) && (
                    <div style={{ marginTop: 6, fontSize: "clamp(12px, 4.4cqmin, 16px)", fontWeight: 700, color: record && !failed ? "#c2410c" : "#4b5280" }}>
                      {failed ? unsaved(w) : record ? w.record : w.best(mine)}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </Fill>
        <Meta align="center">{footer}</Meta>
        <Only in="expanded">
          <Leaderboard entries={board.entries} me={Spiral.viewer} max={8} />
        </Only>
      </Stack>
    </Scene>
  );
}
