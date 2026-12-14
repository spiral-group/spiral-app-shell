import { useEffect, useRef, useState } from "react";
import { Spiral, useFrame, useSound, useHaptic, useLeaderboard, useViewport } from "@spiral/sdk";
import { fitCanvas, animate, burst } from "@spiral/play";
import { Scene, Stack, Fill, Row, Text, Meta, Only, Leaderboard } from "@spiral/ui";

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: { title: "Лісоруб", none: "рекорду ще немає", ready: "Торкніться зліва чи справа", over: (s) => `Бац! · ${s}`, again: "Торкніться — ще раз", best: (b) => `ваш рекорд ${b}`, record: "Новий рекорд!", chopping: "Не стійте під гілкою", time: "Час вийшов", failed: "Не вдалося записати — спробуйте ще раз" },
  ru: { title: "Лесоруб", none: "рекорда ещё нет", ready: "Коснитесь слева или справа", over: (s) => `Бац! · ${s}`, again: "Коснитесь — ещё раз", best: (b) => `ваш рекорд ${b}`, record: "Новый рекорд!", chopping: "Не стойте под веткой", time: "Время вышло", failed: "Не удалось записать — попробуйте ещё раз" },
  en: { title: "Lumberjack", none: "no record yet", ready: "Tap left or right", over: (s) => `Thwack! · ${s}`, again: "Tap to go again", best: (b) => `your best ${b}`, record: "New record!", chopping: "Don't stand under a branch", time: "Out of time", failed: "Couldn't save that — try again" },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);

const SEGMENTS = 7;
// A branch on either side or none. Never a branch straight over one on the
// OTHER side: with L under R there is no side left to stand on — chop from
// the right and R drops onto you, move left and you walk into L.
const nextBranch = (prev) => {
  const r = Math.random();
  if (prev !== null) return r < 0.55 ? null : prev;
  return r < 0.3 ? null : r < 0.65 ? "L" : "R";
};
const tree = () => {
  const out = [null, null];
  while (out.length < SEGMENTS) out.push(nextBranch(out[out.length - 1]));
  return out;
};
const fresh = () => ({ mode: "ready", side: "L", branches: tree(), time: 1, score: 0, swing: 0, t: 0, overAt: 0, chips: [], logs: [], drop: 0, why: "" });

// The still part — a dawn sky and two rows of far pines — once per size.
const backdrop = (W, H, ground, dpr) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(W * dpr));
  c.height = Math.max(1, Math.round(H * dpr));
  const ctx = c.getContext("2d");
  ctx.scale(dpr, dpr);
  const sky = ctx.createLinearGradient(0, 0, 0, ground);
  sky.addColorStop(0, "#2b4a7d");
  sky.addColorStop(0.6, "#8fb7d6");
  sky.addColorStop(1, "#f6d9a8");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  const pines = (colour, base, tall, n, seed) => {
    ctx.fillStyle = colour;
    for (let k = 0; k <= n; k += 1) {
      const x = (k / n) * W + ((k * seed) % 11) - 5, h = tall * (0.7 + ((k * seed) % 7) / 14);
      ctx.beginPath();
      for (let i = 0; i < 3; i += 1) {
        const top = base - h + i * h * 0.27, half = h * (0.15 + i * 0.06);
        ctx.moveTo(x, top);
        ctx.lineTo(x + half, top + h * 0.42);
        ctx.lineTo(x - half, top + h * 0.42);
        ctx.closePath();
      }
      ctx.rect(x - h * 0.03, base - h * 0.2, h * 0.06, h * 0.2);
      ctx.fill();
    }
  };
  pines("#5d7fa0", ground - H * 0.04, H * 0.42, 11, 7);
  pines("#2f5a4f", ground, H * 0.36, 8, 5);
  ctx.fillStyle = "#4f8a3a";
  ctx.fillRect(0, ground, W, H - ground);
  ctx.fillStyle = "#3d7230";
  ctx.fillRect(0, ground, W, 3);
  return c;
};

// A log of the trunk: bark with grooves, lit from the left.
const log = (ctx, x, y, w, h, light) => {
  const bark = ctx.createLinearGradient(x, 0, x + w, 0);
  bark.addColorStop(0, light ? "#b07444" : "#9c6438");
  bark.addColorStop(0.4, light ? "#c98a55" : "#b5774a");
  bark.addColorStop(1, light ? "#7a4a26" : "#6c4020");
  ctx.fillStyle = bark;
  ctx.fillRect(x, y, w, h + 1);
  ctx.strokeStyle = "rgb(60 30 10 / 0.35)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.28, y + h * 0.15);
  ctx.quadraticCurveTo(x + w * 0.22, y + h * 0.5, x + w * 0.3, y + h * 0.85);
  ctx.moveTo(x + w * 0.62, y + h * 0.1);
  ctx.quadraticCurveTo(x + w * 0.7, y + h * 0.45, x + w * 0.6, y + h * 0.9);
  ctx.stroke();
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
  const sound = useSound();
  const haptic = useHaptic();
  const view = useViewport();
  const canvas = useRef(null);
  const stage = useRef(null);
  const hud = useRef(null);
  const bar = useRef(null);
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
  // The loop stops a moment after a game ends (§ 5.80): a finished game
  // was redrawn at the display's rate for as long as it stayed on screen.
  // `useFrame` keeps its still frame, and the next tap starts it again.
  const [resting, setResting] = useState(false);
  useEffect(() => {
    if (mode !== "over") { setResting(false); return undefined; }
    const t = setTimeout(() => setResting(true), 1500);
    return () => clearTimeout(t);
  }, [mode]);

  useEffect(() => {
    if (score > 0) animate(hud.current, [{ transform: "scale(1.45)" }, { transform: "scale(1)" }], { easing: { stiffness: 560, damping: 17 } });
  }, [score]);
  useEffect(() => {
    if (mode === "over" && record) burst(stage.current, { from: [0.5, 0.42], count: 34 });
  }, [mode]);

  const end = (g, why) => {
    g.mode = "over";
    g.overAt = g.t;
    g.why = why;
    const mine = board.mine?.best;
    setRecord(g.score > 0 && (mine === undefined || g.score > mine));
    setMode("over");
    sound("lose");
    haptic("warning");
  };

  useFrame(({ dt }) => {
    const el = canvas.current;
    const ctx = el ? fitCanvas(el) : null;
    if (!ctx) return;
    const { width: W, height: H } = el.getBoundingClientRect();
    const g = game.current;
    const s = dt / 1000;
    g.t += s;
    g.swing = Math.max(0, g.swing - s * 7);
    g.drop = Math.max(0, g.drop - s * 9);
    if (g.mode === "play") {
      g.time -= s * (0.22 + g.score * 0.003);
      if (g.time <= 0) end(g, "time");
    }
    // The time left, straight to the bar: a transform, not a render.
    if (bar.current) {
      const left = Math.max(0, Math.min(1, g.time));
      bar.current.style.transform = `scaleX(${left})`;
      const low = left <= 0.3 ? "1" : "";
      if (bar.current.dataset.low !== low) {
        bar.current.dataset.low = low;
        bar.current.style.background = low ? "linear-gradient(90deg, #e2412f, #ff7a5c)" : "linear-gradient(90deg, #f6c445, #ffe58a)";
      }
    }
    for (const c of g.chips) {
      c.vy += 900 * s;
      c.x += c.vx * s;
      c.y += c.vy * s;
      c.spin += c.vs * s;
    }
    g.chips = g.chips.filter((c) => c.y < H + 20);
    for (const l of g.logs) { l.age += s; }
    g.logs = g.logs.filter((l) => l.age < 0.5);

    const ground = H * 0.84;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (!bg.current || bg.current.w !== W || bg.current.h !== H || bg.current.dpr !== dpr) bg.current = { w: W, h: H, dpr, img: backdrop(W, H, ground, dpr) };
    ctx.drawImage(bg.current.img, 0, 0, W, H);

    // The tree: logs from the stump up, settling down one log after a chop,
    // and a branch on either side with a crown of needles.
    const trunk = Math.min(W * 0.2, H * 0.16);
    const cx = W / 2;
    const seg = ground / SEGMENTS;
    const lift = g.drop * seg;
    for (let i = 0; i < SEGMENTS + 1; i += 1) {
      const y = ground - (i + 1) * seg - lift;
      log(ctx, cx - trunk / 2, y, trunk, seg, i % 2 === 0);
      const b = g.branches[i];
      if (b) {
        const dir = b === "L" ? -1 : 1;
        const bx = cx + dir * trunk / 2;
        const len = Math.min(W * 0.3, H * 0.26);
        ctx.fillStyle = "#6c4020";
        ctx.beginPath();
        ctx.moveTo(bx, y + seg * 0.32);
        ctx.lineTo(bx + dir * len, y + seg * 0.4);
        ctx.lineTo(bx + dir * len, y + seg * 0.52);
        ctx.lineTo(bx, y + seg * 0.66);
        ctx.fill();
        for (const [f, r, c] of [[0.5, 0.36, "#2e7d4f"], [0.78, 0.42, "#2e7d4f"], [1, 0.34, "#2e7d4f"], [0.66, 0.28, "#46a067"], [0.92, 0.26, "#46a067"]]) {
          ctx.fillStyle = c;
          ctx.beginPath();
          ctx.arc(bx + dir * len * f, y + seg * 0.32, seg * r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // The stump and its rings.
    ctx.fillStyle = "#7a4a26";
    ctx.fillRect(cx - trunk * 0.62, ground - seg * 0.25, trunk * 1.24, seg * 0.25);
    ctx.fillStyle = "#e3b47a";
    ctx.beginPath();
    ctx.ellipse(cx, ground, trunk * 0.62, trunk * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    // Chopped logs flying out the far side, spinning.
    for (const l of g.logs) {
      const k = l.age / 0.5;
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.translate(cx + l.dir * (W * 0.55 * k), ground - seg * 0.5 - Math.sin(k * Math.PI) * seg * 0.6);
      ctx.rotate(l.dir * k * 2.4);
      log(ctx, -trunk / 2, -seg / 2, trunk, seg, true);
      ctx.restore();
    }

    // The lumberjack: boots, jeans, a checked flannel, a big beard, a beanie,
    // and an axe that swings.
    const dir = g.side === "L" ? -1 : 1;
    const px = cx + dir * (trunk / 2 + H * 0.11);
    const py = ground;
    const u = H * 0.035;
    const hit = g.mode === "over" && g.why !== "time";
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(-dir, 1);
    if (hit) ctx.rotate(-0.25);
    ctx.fillStyle = "#3b2a1e";
    ctx.beginPath();
    ctx.roundRect(-u * 1.3, -u * 0.6, u * 1.2, u * 0.6, u * 0.2);
    ctx.roundRect(u * 0.1, -u * 0.6, u * 1.2, u * 0.6, u * 0.2);
    ctx.fill();
    ctx.fillStyle = "#2b4f8c";
    ctx.fillRect(-u * 1.1, -u * 2.4, u * 0.95, u * 1.85);
    ctx.fillRect(u * 0.15, -u * 2.4, u * 0.95, u * 1.85);
    ctx.fillStyle = "#d63a2f";
    ctx.beginPath();
    ctx.roundRect(-u * 1.5, -u * 5.4, u * 3, u * 3.3, u * 0.8);
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = "rgb(60 10 10 / 0.45)";
    for (let k = -2; k < 3; k += 1) ctx.fillRect(k * u * 0.8 - u * 0.15, -u * 5.4, u * 0.3, u * 3.3);
    for (let k = 0; k < 4; k += 1) ctx.fillRect(-u * 1.5, -u * 5.2 + k * u * 0.85, u * 3, u * 0.3);
    ctx.restore();
    ctx.fillStyle = "#3b2a1e";
    ctx.fillRect(-u * 1.5, -u * 2.6, u * 3, u * 0.35);
    // Head, beard, beanie.
    ctx.fillStyle = "#f5c9a0";
    ctx.beginPath();
    ctx.arc(0, -u * 6.25, u * 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#8a4b22";
    ctx.beginPath();
    ctx.moveTo(-u * 1.0, -u * 5.95);
    ctx.quadraticCurveTo(-u * 0.9, -u * 4.6, 0, -u * 4.5);
    ctx.quadraticCurveTo(u * 0.9, -u * 4.6, u * 1.0, -u * 5.95);
    ctx.quadraticCurveTo(0, -u * 5.55, -u * 1.0, -u * 5.95);
    ctx.fill();
    ctx.fillStyle = "#1f6b54";
    ctx.beginPath();
    ctx.arc(0, -u * 6.7, u * 1.15, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = "#17513f";
    ctx.fillRect(-u * 1.2, -u * 6.85, u * 2.4, u * 0.45);
    ctx.fillStyle = "#f2efe6";
    ctx.beginPath();
    ctx.arc(0, -u * 7.95, u * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1c1410";
    if (hit) {
      ctx.lineWidth = u * 0.18;
      ctx.strokeStyle = "#1c1410";
      ctx.beginPath();
      ctx.moveTo(-u * 0.6, -u * 6.45); ctx.lineTo(-u * 0.25, -u * 6.1);
      ctx.moveTo(-u * 0.25, -u * 6.45); ctx.lineTo(-u * 0.6, -u * 6.1);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(-u * 0.42, -u * 6.25, u * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }
    // The axe: a handle and a steel head, swung by the last chop.
    ctx.save();
    ctx.translate(u * 1.3, -u * 4.3);
    ctx.rotate(-1.1 + g.swing * 1.7);
    ctx.fillStyle = "#a8743f";
    ctx.beginPath();
    ctx.roundRect(-u * 0.2, -u * 3.3, u * 0.4, u * 3.6, u * 0.15);
    ctx.fill();
    const steel = ctx.createLinearGradient(0, -u * 3.6, 0, -u * 2);
    steel.addColorStop(0, "#eef2f6");
    steel.addColorStop(1, "#8d99a8");
    ctx.fillStyle = steel;
    ctx.beginPath();
    ctx.moveTo(u * 0.15, -u * 3.3);
    ctx.lineTo(u * 1.45, -u * 3.75);
    ctx.quadraticCurveTo(u * 1.7, -u * 2.9, u * 1.45, -u * 2.0);
    ctx.lineTo(u * 0.15, -u * 2.45);
    ctx.fill();
    ctx.restore();
    // Fist over the handle.
    ctx.fillStyle = "#f5c9a0";
    ctx.beginPath();
    ctx.arc(u * 1.3, -u * 4.3, u * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Wood chips.
    for (const c of g.chips) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.spin);
      ctx.fillStyle = c.light ? "#f0c98f" : "#c98a55";
      ctx.fillRect(-3, -1.5, 6, 3);
      ctx.restore();
    }
    // A hit: a flash.
    if (g.mode === "over") {
      const f = 1 - (g.t - g.overAt) / 0.3;
      if (f > 0) {
        ctx.fillStyle = `rgb(255 255 255 / ${0.6 * f})`;
        ctx.fillRect(0, 0, W, H);
      }
    }
  }, { running: !resting });

  useEffect(() => {
    if (mode === "over" && game.current.score > 0) wrote(board.submit(game.current.score));
  }, [mode]);

  const tap = (e) => {
    const g = game.current;
    if (g.mode === "over") {
      if (g.t - g.overAt < 0.6) return;
      Object.assign(g, fresh(), { t: g.t });
      setScore(0);
      setRecord(false);
      setMode("ready");
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const side = e.clientX < r.left + r.width / 2 ? "L" : "R";
    if (g.mode === "ready") {
      g.mode = "play";
      setMode("play");
    }
    g.side = side;
    g.swing = 1;
    if (g.branches[0] === side) return end(g, "branch");
    g.branches.shift();
    g.branches.push(nextBranch(g.branches[g.branches.length - 1]));
    g.score += 1;
    g.time = Math.min(1, g.time + 0.07);
    g.drop = 1;
    g.logs.push({ dir: side === "L" ? 1 : -1, age: 0 });
    setScore(g.score);
    const x = r.width / 2 + (side === "L" ? -12 : 12);
    for (let k = 0; k < 7; k += 1) g.chips.push({ x, y: r.height * 0.78, vx: (side === "L" ? 1 : -1) * (60 + Math.random() * 140), vy: -160 - Math.random() * 170, spin: 0, vs: (Math.random() - 0.5) * 20, light: k % 2 === 0 });
    sound("tap");
    haptic("light");
    if (g.branches[0] === side) end(g, "branch");
  };

  const leader = board.leader;
  const mine = board.mine?.best;
  const touch = view.mode === "expanded" ? "none" : "manipulation";
  const why = game.current.why;
  const footer = mode === "ready" ? w.ready : mode === "play" ? (mine ? w.best(mine) : w.chopping) : w.again;
  return (
    <Scene theme="field" bg="linear-gradient(180deg, #1f3d33 0%, #152a23 100%)">
      <Stack>
        <Row between>
          <Text variant="title" style={{ flex: "none" }}>{w.title}</Text>
          <span className="s-chip" style={{ minWidth: 0, flex: "0 1 auto" }}><Cup /><span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{leader ? `${leader.name.split(" ")[0]} · ${leader.best}` : w.none}</span></span>
        </Row>
        <Fill>
          <div ref={stage} onPointerDown={tap} style={{ position: "relative", height: "100%", borderRadius: 14, overflow: "hidden", touchAction: touch, boxShadow: "inset 0 0 0 2px rgb(255 255 255 / 0.1)" }}>
            <canvas ref={canvas} style={{ width: "100%", height: "100%", display: "block" }} />
            <div style={{ position: "absolute", top: 8, left: "22%", right: "22%", height: 10, borderRadius: 6, background: "rgb(10 20 30 / 0.45)", boxShadow: "inset 0 0 0 1.5px rgb(255 255 255 / 0.35)", overflow: "hidden", pointerEvents: "none" }}>
              <div ref={bar} style={{ width: "100%", height: "100%", transformOrigin: "left center", background: "#f6c445" }} />
            </div>
            <div style={{ position: "absolute", top: 22, left: 0, right: 0, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
              <div ref={hud} className="s-hud" style={{ fontSize: "clamp(26px, 12cqmin, 52px)", lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{score}</div>
            </div>
            {mode === "over" && (
              <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>
                <div ref={arrive} style={{ minWidth: "56%", maxWidth: "86%", padding: "12px 16px", borderRadius: 18, background: "rgb(255 250 240 / 0.96)", color: "#2e1d12", textAlign: "center", boxShadow: "0 10px 26px rgb(10 30 20 / 0.4), 0 0 0 3px #d63a2f" }}>
                  <div style={{ fontWeight: 900, fontSize: "clamp(17px, 7cqmin, 28px)", lineHeight: 1.15 }}>{w.over(score)}</div>
                  <div style={{ marginTop: 6, fontSize: "clamp(12px, 4.4cqmin, 16px)", fontWeight: 700, color: record && !failed ? "#c2410c" : "#6b4a33" }}>
                    {failed ? unsaved(w) : record ? w.record : why === "time" ? w.time : mine ? w.best(mine) : ""}
                  </div>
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
