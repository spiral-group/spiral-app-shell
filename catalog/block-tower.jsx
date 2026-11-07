import { useEffect, useRef, useState } from "react";
import { Spiral, useFrame, useSound, useHaptic, useLeaderboard, useRoomMembers } from "@spiral/sdk";
import { fitCanvas } from "@spiral/play";
import { Scene, Stack, Fill, Row, Text, Only, Leaderboard } from "@spiral/ui";

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: { title: "Вежа", none: "рекорду ще немає", ready: "Торкніться, щоб будувати", over: (s) => `Упала · ${s}`, again: "Торкніться — ще раз", best: (b) => `ваш рекорд ${b}`, level: "Рівно!", tower: (n) => `Вежа, поверхів: ${n}` },
  ru: { title: "Башня", none: "рекорда ещё нет", ready: "Коснитесь, чтобы строить", over: (s) => `Упала · ${s}`, again: "Коснитесь — ещё раз", best: (b) => `ваш рекорд ${b}`, level: "Ровно!", tower: (n) => `Башня, этажей: ${n}` },
  en: { title: "Block tower", none: "no record yet", ready: "Tap to build", over: (s) => `It fell · ${s}`, again: "Tap to go again", best: (b) => `your best ${b}`, level: "Dead level!", tower: (n) => `Tower, floors: ${n}` },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);

// Across, in shares of the box's width; up, in shares of its height. Each floor
// is a toy block: what overhangs the one below falls off, and the next is that
// much narrower.
const FIRST = 0.52;
const FLOOR = 0.09;
const SPEED = 0.55;
const FASTER = 0.018;
const LEVEL = 0.012;
const PAINT = ["#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7", "#ec4899"];

const fresh = () => ({ mode: "ready", floors: [{ x: (1 - FIRST) / 2, w: FIRST, c: 0 }], block: null, bits: [], cam: 0, t: 0, overAt: 0, flash: 0 });
const nextBlock = (g) => {
  const top = g.floors[g.floors.length - 1];
  const fromLeft = g.floors.length % 2 === 1;
  return { x: fromLeft ? -top.w : 1, w: top.w, dir: fromLeft ? 1 : -1, c: g.floors.length % PAINT.length };
};

const brick = (ctx, x, y, w, h, colour) => {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(5, h / 4));
  ctx.fill();
  ctx.fillStyle = "rgb(255 255 255 / 0.28)";
  ctx.fillRect(x + 3, y + 2, Math.max(0, w - 6), Math.max(2, h * 0.14));
  ctx.fillStyle = "rgb(0 0 0 / 0.16)";
  ctx.fillRect(x + 3, y + h - Math.max(2, h * 0.14) - 1, Math.max(0, w - 6), Math.max(2, h * 0.14));
};

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const board = useLeaderboard();
  const members = useRoomMembers();
  const sound = useSound();
  const haptic = useHaptic();
  const canvas = useRef(null);
  const game = useRef(fresh());
  const [score, setScore] = useState(0);
  const [mode, setMode] = useState("ready");
  const [level, setLevel] = useState(0);
  const [resting, setResting] = useState(false);
  useEffect(() => {
    if (mode !== "over") { setResting(false); return undefined; }
    const t = setTimeout(() => setResting(true), 1800);
    return () => clearTimeout(t);
  }, [mode]);

  useFrame(({ dt }) => {
    const el = canvas.current;
    const ctx = el ? fitCanvas(el) : null;
    if (!ctx) return;
    const { width: W, height: H } = el.getBoundingClientRect();
    const g = game.current;
    const s = dt / 1000;
    const h = H * FLOOR;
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
    for (const bit of g.bits) { bit.vy += H * 2.4 * s; bit.y += bit.vy * s; }
    g.bits = g.bits.filter((bit) => bit.y < H + g.cam + 60);

    // The evening goes dark as the tower climbs out of the room.
    const high = Math.min(1, g.floors.length / 30);
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, `rgb(${Math.round(125 - 95 * high)} ${Math.round(190 - 150 * high)} ${Math.round(235 - 150 * high)})`);
    sky.addColorStop(1, `rgb(${Math.round(254 - 120 * high)} ${Math.round(226 - 130 * high)} ${Math.round(190 - 60 * high)})`);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    const y0 = ground + g.cam;
    ctx.fillStyle = "#a16207";
    ctx.fillRect(0, y0, W, H);
    ctx.fillStyle = "#854d0e";
    ctx.fillRect(0, y0, W, 4);

    g.floors.forEach((f, i) => brick(ctx, f.x * W, y0 - (i + 1) * h, f.w * W, h - 1, PAINT[f.c]));
    for (const bit of g.bits) brick(ctx, bit.x * W, bit.y, bit.w * W, h - 1, PAINT[bit.c]);
    if (g.block) {
      const b = g.block;
      brick(ctx, b.x * W, y0 - (g.floors.length + 1) * h - h * 0.5, b.w * W, h - 1, PAINT[b.c]);
    }
    if (g.flash > g.t) {
      const top = g.floors[g.floors.length - 1];
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      ctx.strokeRect(top.x * W - 1, y0 - g.floors.length * h - 1, top.w * W + 2, h + 1);
    }
  }, { running: !resting });

  useEffect(() => {
    if (mode === "over" && score > 0) board.submit(score);
  }, [mode]);

  const tap = () => {
    if (!members) return;
    const g = game.current;
    if (g.mode === "over") {
      if (g.t - g.overAt < 0.6) return;
      Object.assign(g, fresh(), { t: g.t });
      setScore(0);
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
    const H = el?.getBoundingClientRect().height ?? 0;
    const y = (H * 0.9) + g.cam - (g.floors.length + 1) * H * FLOOR;
    const from = Math.max(b.x, top.x), to = Math.min(b.x + b.w, top.x + top.w);
    if (to - from <= 0) {
      g.bits.push({ x: b.x, w: b.w, c: b.c, y, vy: 0 });
      g.block = null;
      g.mode = "over";
      g.overAt = g.t;
      setMode("over");
      sound("lose");
      haptic("warning");
      return;
    }
    if (Math.abs(b.x - top.x) < LEVEL) {
      g.floors.push({ x: top.x, w: top.w, c: b.c });
      g.flash = g.t + 0.25;
      setLevel((n) => n + 1);
      sound("win", 0.5);
      haptic("medium");
    } else {
      g.floors.push({ x: from, w: to - from, c: b.c });
      if (b.x < from) g.bits.push({ x: b.x, w: from - b.x, c: b.c, y, vy: 0 });
      if (b.x + b.w > to) g.bits.push({ x: to, w: b.x + b.w - to, c: b.c, y, vy: 0 });
      sound("pop");
      haptic("light");
    }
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
  // A click, not a press: a thumb that lands here to scroll the chat is the
  // chat's, and must not drop a block.
  return (
    <Scene theme="sky">
      <Stack>
        <Row between>
          <Text variant="title" truncate>{w.title}</Text>
          <Text variant="caption" style={{ marginRight: 34 }}>🏆 {leader ? `${leader.name.split(" ")[0]} · ${leader.best}` : w.none}</Text>
        </Row>
        <Fill>
          <div onClick={tap} style={{ position: "relative", height: "100%", borderRadius: 12, overflow: "hidden", touchAction: "manipulation" }}>
            <canvas ref={canvas} role="img" aria-label={w.tower(score)} style={{ width: "100%", height: "100%", display: "block" }} />
            <div className="s-hud" style={{ position: "absolute", top: 6, left: 0, right: 0, textAlign: "center", fontSize: "clamp(28px, 13cqmin, 56px)", fontFamily: "ui-rounded, system-ui", pointerEvents: "none" }}>
              {mode === "ready" ? "" : score}
            </div>
            {mode !== "play" && (
              <div style={{ position: "absolute", left: 0, right: 0, bottom: "20%", textAlign: "center", pointerEvents: "none" }}>
                <div className="s-hud" style={{ fontSize: "clamp(15px, 6cqmin, 24px)" }}>{mode === "over" ? w.over(score) : w.ready}</div>
                {mode === "over" && (
                  <div className="s-hud" style={{ fontSize: "clamp(12px, 4.5cqmin, 17px)", marginTop: 4 }}>
                    {mine ? `${w.best(mine)} · ` : ""}{w.again}
                  </div>
                )}
              </div>
            )}
            {mode === "play" && level > 0 && (
              <div key={level} className="s-hud s-pop" style={{ position: "absolute", left: 0, right: 0, bottom: "8%", textAlign: "center", fontSize: "clamp(13px, 5cqmin, 20px)", pointerEvents: "none" }}>{w.level}</div>
            )}
          </div>
        </Fill>
        <Only in="expanded">
          <Leaderboard entries={board.entries} me={Spiral.viewer} max={8} />
        </Only>
      </Stack>
    </Scene>
  );
}
