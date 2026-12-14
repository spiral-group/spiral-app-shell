import { useEffect, useRef, useState } from "react";
import { Spiral, useFrame, useSound, useHaptic, useLeaderboard, useViewport } from "@spiral/sdk";
import { fitCanvas, animate, burst } from "@spiral/play";
import { Scene, Stack, Fill, Row, Text, Meta, Only, Leaderboard } from "@spiral/ui";

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: { title: "Динозаврик", none: "рекорду ще немає", ready: "Торкніться — стрибок", over: (s) => `Бам! · ${s}`, again: "Торкніться — ще раз", best: (b) => `ваш рекорд ${b}`, record: "Новий рекорд!", running: "Стрибайте через кактуси", failed: "Не вдалося записати — спробуйте ще раз" },
  ru: { title: "Динозаврик", none: "рекорда ещё нет", ready: "Коснитесь — прыжок", over: (s) => `Бам! · ${s}`, again: "Коснитесь — ещё раз", best: (b) => `ваш рекорд ${b}`, record: "Новый рекорд!", running: "Прыгайте через кактусы", failed: "Не удалось записать — попробуйте ещё раз" },
  en: { title: "Dino run", none: "no record yet", ready: "Tap to jump", over: (s) => `Bonk! · ${s}`, again: "Tap to go again", best: (b) => `your best ${b}`, record: "New record!", running: "Jump the cacti", failed: "Couldn't save that — try again" },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);

// The run is measured in U — the canvas height, but never more than a
// square's worth of the width — so a tall full screen is the same run with
// more sky; the speed is in widths per second, so a cactus takes as long to
// arrive in the row as on the screen.
const GRAVITY = 4.4;
// -1.62 peaked just under a tall cactus's clearance: until ~6 s in there
// was not one 60 Hz frame to jump from, and nearly half of all runs met such
// a cactus there. -1.75 gives 117 ms at the start and more after (simulated
// with this file's own physics, § 5.80).
const JUMP = -1.75;
const START = 0.5;
const MAX = 1.25;

const fresh = () => ({ mode: "ready", y: 0, vy: 0, speed: START, cacti: [], next: 1.2, dist: 0, t: 0, overAt: 0, far: 0, mid: 0, near: 0, score: 0, dust: [], landed: true });

// The still part — the evening sky and its sun — painted once per size.
const backdrop = (W, H, base, U, dpr) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(W * dpr));
  c.height = Math.max(1, Math.round(H * dpr));
  const ctx = c.getContext("2d");
  ctx.scale(dpr, dpr);
  const sky = ctx.createLinearGradient(0, 0, 0, base);
  sky.addColorStop(0, "#5b3a8c");
  sky.addColorStop(0.45, "#e0628a");
  sky.addColorStop(0.8, "#ffa86b");
  sky.addColorStop(1, "#ffd892");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, base);
  const sx = W * 0.72, sy = base - U * 0.34, sr = U * 0.16;
  const sun = ctx.createLinearGradient(0, sy - sr, 0, sy + sr);
  sun.addColorStop(0, "#fff2b0");
  sun.addColorStop(1, "#ff9a4d");
  ctx.fillStyle = sun;
  ctx.beginPath();
  ctx.arc(sx, sy, sr, 0, Math.PI * 2);
  ctx.fill();
  // A sunset sun is cut by bands of haze.
  ctx.fillStyle = "#ffb27a";
  for (let k = 0; k < 3; k += 1) ctx.fillRect(sx - sr, sy + sr * (0.15 + k * 0.28), sr * 2, sr * (0.06 + k * 0.03));
  ctx.fillStyle = "rgb(255 255 255 / 0.7)";
  for (let k = 0; k < 18; k += 1) {
    const x = ((k * 97) % 100) / 100 * W, y = ((k * 53) % 40) / 100 * base;
    ctx.fillRect(x, y, 1.5, 1.5);
  }
  return c;
};

// A saguaro: a ribbed trunk lit on one side, arms that bend up.
const cactus = (ctx, x, base, h, w) => {
  const r = w * 0.5;
  const body = ctx.createLinearGradient(x, 0, x + w, 0);
  body.addColorStop(0, "#3fa34d");
  body.addColorStop(0.45, "#6dcb5a");
  body.addColorStop(1, "#22743a");
  ctx.fillStyle = body;
  ctx.strokeStyle = "#174f28";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x - w * 0.75, base - h * 0.7, w * 0.5, h * 0.32, r * 0.5);
  ctx.roundRect(x - w * 0.75, base - h * 0.48, w * 0.95, w * 0.42, r * 0.4);
  ctx.roundRect(x + w * 1.22, base - h * 0.86, w * 0.5, h * 0.36, r * 0.5);
  ctx.roundRect(x + w * 0.8, base - h * 0.56, w * 0.92, w * 0.42, r * 0.4);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(x, base - h, w, h + 2, [r, r, 2, 2]);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "rgb(23 79 40 / 0.45)";
  ctx.beginPath();
  ctx.moveTo(x + w * 0.33, base - h + r);
  ctx.lineTo(x + w * 0.33, base);
  ctx.moveTo(x + w * 0.66, base - h + r);
  ctx.lineTo(x + w * 0.66, base);
  ctx.stroke();
};

// The result card arrives on a spring the moment it mounts — a ref callback
// runs before the first paint, so the card is never seen standing still
// first. Only FROM is animated and the card's own style is its rest: nothing
// to commit at the end (a committed end once came back as the start in
// WebKit and left the card invisible).
const arrive = (el) => {
  if (el) animate(el, [{ transform: "translateY(26px) scale(0.86)", opacity: 0 }, { transform: "none", opacity: 1 }], { easing: { stiffness: 380, damping: 20 }, fill: "none" });
};

// A small cup for the chat's best — drawn, not an emoji.
const Cup = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: "none" }}>
    <path d="M6 3h12v5a6 6 0 0 1-12 0z" fill="#ffcf3f" />
    <path d="M6 5H3v2a4 4 0 0 0 4 4M18 5h3v2a4 4 0 0 1-4 4" fill="none" stroke="#ffcf3f" strokeWidth="2" />
    <path d="M10 14h4v3h-4z M7 19h10v2H7z" fill="#e8a91c" />
  </svg>
);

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
  const bg = useRef(null);
  const game = useRef(fresh());
  // The running number is written straight to its element: it changes ten
  // times a second, and a React render for each was a render a frame.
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

  // The end: a record throws confetti (the card brings itself, see `arrive`).
  useEffect(() => {
    if (mode !== "over") return;
    if (record) burst(stage.current, { from: [0.5, 0.42], count: 34 });
  }, [mode]);

  useFrame(({ dt }) => {
    const el = canvas.current;
    const ctx = el ? fitCanvas(el) : null;
    if (!ctx) return;
    const { width: W, height: H } = el.getBoundingClientRect();
    const g = game.current;
    const s = dt / 1000;
    const U = Math.min(H, W * 0.85);
    const base = H - U * 0.2;
    const size = 0.17 * U;
    const dx = W * 0.14;
    g.t += s;

    if (g.mode === "play") {
      g.speed = Math.min(MAX, g.speed + 0.018 * s);
      const step = g.speed * W * s;
      g.dist += step;
      g.far = g.far + step * 0.12;
      g.mid = g.mid + step * 0.35;
      g.near = (g.near + step) % 46;
      g.vy += GRAVITY * s;
      g.y = Math.min(0, g.y + g.vy * s);
      if (g.y === 0) {
        g.vy = 0;
        if (!g.landed) {
          g.landed = true;
          for (let k = 0; k < 4; k += 1) g.dust.push({ x: dx + size * (0.2 + k * 0.15), vx: -(20 + k * 25), age: 0 });
        }
      }
      g.next -= s;
      if (g.next <= 0) {
        const kind = Math.random();
        g.cacti.push({ x: W + 20, h: kind < 0.5 ? 0.16 : kind < 0.85 ? 0.22 : 0.28, w: kind < 0.5 ? 0.05 : 0.065 });
        g.next = (0.75 + Math.random() * 0.9) * (START / g.speed + 0.3);
      }
      for (const c of g.cacti) c.x -= step;
      g.cacti = g.cacti.filter((c) => c.x > -60);
      const top = base + g.y * U - size;
      for (const c of g.cacti) {
        const cw = c.w * U, ch = c.h * U;
        if (dx + size * 0.75 > c.x && dx + size * 0.15 < c.x + cw && top + size * 0.85 > base - ch) {
          g.mode = "over";
          g.overAt = g.t;
          const mine = board.mine?.best;
          setRecord(g.score > 0 && (mine === undefined || g.score > mine));
          setScore(g.score);
          setMode("over");
          sound("lose");
          haptic("warning");
        }
      }
      const shown = Math.floor((g.dist / W) * 10);
      if (shown !== g.score && g.mode === "play") {
        g.score = shown;
        if (hud.current) hud.current.textContent = String(shown).padStart(5, "0");
        // Every hundred, the number jumps.
        if (shown % 100 === 0) {
          animate(hud.current, [{ transform: "scale(1.35)", color: "#fff3b0" }, { transform: "scale(1)", color: "#ffffff" }], { easing: { stiffness: 500, damping: 16 } });
          sound("pick", 0.5);
        }
      }
    }
    for (const d of g.dust) { d.age += s; d.x += d.vx * s; }
    g.dust = g.dust.filter((d) => d.age < 0.4);

    // Sunset over the desert: the sky (painted once per size), far mesas,
    // near dunes, the sand and its pebbles — each at its own speed.
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (!bg.current || bg.current.w !== W || bg.current.h !== H || bg.current.dpr !== dpr) bg.current = { w: W, h: H, dpr, img: backdrop(W, H, base, U, dpr) };
    ctx.drawImage(bg.current.img, 0, 0, W, H);
    ctx.fillStyle = "#a8476f";
    const mw = U * 1.6;
    for (let k = -1; k * mw - (g.far % mw) < W; k += 1) {
      const x = k * mw - (g.far % mw);
      ctx.beginPath();
      ctx.moveTo(x, base);
      ctx.lineTo(x + mw * 0.08, base - U * 0.3);
      ctx.lineTo(x + mw * 0.32, base - U * 0.3);
      ctx.lineTo(x + mw * 0.38, base - U * 0.16);
      ctx.lineTo(x + mw * 0.5, base - U * 0.16);
      ctx.lineTo(x + mw * 0.56, base);
      ctx.fill();
    }
    ctx.fillStyle = "#d9785a";
    const dw = U * 1.1;
    ctx.beginPath();
    ctx.moveTo(0, base);
    for (let x = -(g.mid % dw) - dw; x < W + dw; x += dw) {
      ctx.lineTo(x, base);
      ctx.quadraticCurveTo(x + dw * 0.5, base - U * 0.22, x + dw, base);
    }
    ctx.lineTo(W, base);
    ctx.fill();
    const sand = ctx.createLinearGradient(0, base, 0, H);
    sand.addColorStop(0, "#f2b765");
    sand.addColorStop(1, "#d98a3d");
    ctx.fillStyle = sand;
    ctx.fillRect(0, base, W, H - base);
    ctx.fillStyle = "#b8662a";
    ctx.fillRect(0, base, W, 2);
    ctx.fillStyle = "rgb(140 70 20 / 0.45)";
    for (let x = -g.near; x < W; x += 46) {
      ctx.beginPath();
      ctx.ellipse(x, base + U * 0.06, 4, 2, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 25, base + U * 0.13, 3, 1.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const c of g.cacti) cactus(ctx, c.x, base, c.h * U, c.w * U);
    for (const d of g.dust) {
      ctx.fillStyle = `rgb(255 225 170 / ${0.8 * (1 - d.age / 0.4)})`;
      ctx.beginPath();
      ctx.arc(d.x, base - 3, size * (0.08 + d.age * 0.3), 0, Math.PI * 2);
      ctx.fill();
    }

    // The dinosaur: a round body lit from above, a pale belly, back plates,
    // a tail, a tiny arm, legs that run, an eye that goes wide at a bonk.
    const top = base + g.y * U - size;
    const run = g.mode === "play" && g.y === 0 ? Math.floor(g.t * 12) % 2 : 0;
    const k = size;
    ctx.save();
    ctx.translate(dx, top);
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(1.5, k * 0.05);
    ctx.strokeStyle = "#1f4d2a";
    // Legs, behind.
    ctx.fillStyle = "#2f8a45";
    ctx.beginPath();
    ctx.roundRect(k * (run ? 0.24 : 0.3), k * 0.72, k * 0.14, k * (run ? 0.22 : 0.28), k * 0.05);
    ctx.roundRect(k * (run ? 0.52 : 0.46), k * 0.72, k * 0.14, k * (run ? 0.28 : 0.22), k * 0.05);
    ctx.fill();
    ctx.stroke();
    const skin = ctx.createLinearGradient(0, 0, 0, k);
    skin.addColorStop(0, "#7ee36a");
    skin.addColorStop(1, "#3aa651");
    ctx.fillStyle = skin;
    // Tail and body as one shape.
    ctx.beginPath();
    ctx.moveTo(-k * 0.3, k * 0.5);
    ctx.quadraticCurveTo(k * 0.0, k * 0.36, k * 0.18, k * 0.34);
    ctx.lineTo(k * 0.18, k * 0.82);
    ctx.quadraticCurveTo(k * 0.0, k * 0.72, -k * 0.3, k * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(k * 0.12, k * 0.3, k * 0.58, k * 0.52, k * 0.22);
    ctx.fill();
    ctx.stroke();
    // Neck and head.
    ctx.beginPath();
    ctx.roundRect(k * 0.42, -k * 0.02, k * 0.56, k * 0.42, k * 0.17);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#d8f7b8";
    ctx.beginPath();
    ctx.ellipse(k * 0.44, k * 0.62, k * 0.2, k * 0.14, -0.3, 0, Math.PI * 2);
    ctx.fill();
    // Plates along the back.
    ctx.fillStyle = "#f2a64a";
    for (let p = 0; p < 3; p += 1) {
      ctx.beginPath();
      ctx.moveTo(k * (0.14 + p * 0.13), k * 0.33);
      ctx.lineTo(k * (0.2 + p * 0.13), k * 0.2);
      ctx.lineTo(k * (0.27 + p * 0.13), k * 0.32);
      ctx.fill();
    }
    // Arm.
    ctx.strokeStyle = "#2f8a45";
    ctx.lineWidth = k * 0.07;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(k * 0.62, k * 0.5);
    ctx.lineTo(k * 0.74, k * (run ? 0.58 : 0.54));
    ctx.stroke();
    // Eye, nostril, mouth.
    const bonk = g.mode === "over";
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(k * 0.74, k * 0.13, k * (bonk ? 0.1 : 0.085), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#132a18";
    ctx.beginPath();
    ctx.arc(k * (bonk ? 0.74 : 0.77), k * 0.13, k * (bonk ? 0.03 : 0.045), 0, Math.PI * 2);
    ctx.arc(k * 0.93, k * 0.12, k * 0.018, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#1f4d2a";
    ctx.lineWidth = Math.max(1.2, k * 0.035);
    ctx.beginPath();
    if (bonk) ctx.arc(k * 0.86, k * 0.3, k * 0.04, 0, Math.PI * 2);
    else { ctx.moveTo(k * 0.7, k * 0.3); ctx.quadraticCurveTo(k * 0.84, k * 0.34, k * 0.94, k * 0.28); }
    ctx.stroke();
    ctx.restore();

    // A bonk shakes nothing but the light: a quick flash.
    if (g.mode === "over") {
      const f = 1 - (g.t - g.overAt) / 0.3;
      if (f > 0) {
        ctx.fillStyle = `rgb(255 255 255 / ${0.6 * f})`;
        ctx.fillRect(0, 0, W, H);
      }
    }
  }, { running: !resting });

  useEffect(() => {
    if (mode === "over" && score > 0) wrote(board.submit(score));
  }, [mode]);

  const tap = () => {
    const g = game.current;
    if (g.mode === "over") {
      if (g.t - g.overAt < 0.6) return;
      Object.assign(g, fresh(), { t: g.t, far: g.far, mid: g.mid });
      if (hud.current) hud.current.textContent = "00000";
      setScore(0);
      setRecord(false);
    }
    if (g.mode === "ready") {
      g.mode = "play";
      setMode("play");
    }
    if (g.y === 0) {
      g.vy = JUMP;
      g.landed = false;
      sound("tap");
      haptic("light");
    }
  };

  const leader = board.leader;
  const mine = board.mine?.best;
  const touch = view.mode === "expanded" ? "none" : "manipulation";
  const footer = mode === "ready" ? w.ready : mode === "play" ? (mine ? w.best(mine) : w.running) : w.again;
  return (
    <Scene theme="night" bg="linear-gradient(180deg, #3a2257 0%, #26163b 100%)">
      <Stack>
        <Row between>
          <Text variant="title" style={{ flex: "none" }}>{w.title}</Text>
          <span className="s-chip" style={{ minWidth: 0, flex: "0 1 auto" }}><Cup /><span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{leader ? `${leader.name.split(" ")[0]} · ${leader.best}` : w.none}</span></span>
        </Row>
        <Fill>
          <div ref={stage} onPointerDown={tap} style={{ position: "relative", height: "100%", borderRadius: 14, overflow: "hidden", touchAction: touch, boxShadow: "inset 0 0 0 2px rgb(255 255 255 / 0.1)" }}>
            <canvas ref={canvas} style={{ width: "100%", height: "100%", display: "block" }} />
            <div ref={hud} className="s-hud" style={{ position: "absolute", top: 8, right: 10, fontSize: "clamp(16px, 6.5cqmin, 28px)", fontFamily: "ui-monospace, Menlo, monospace", letterSpacing: "0.04em", pointerEvents: "none", transformOrigin: "right center" }}>
              00000
            </div>
            {mode === "over" && (
              <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>
                <div ref={arrive} style={{ minWidth: "56%", maxWidth: "86%", padding: "12px 16px", borderRadius: 18, background: "rgb(255 248 236 / 0.96)", color: "#3a1d33", textAlign: "center", boxShadow: "0 10px 26px rgb(40 10 40 / 0.4), 0 0 0 3px #f2a64a" }}>
                  <div style={{ fontWeight: 900, fontSize: "clamp(17px, 7cqmin, 28px)", lineHeight: 1.15 }}>{w.over(score)}</div>
                  {(failed || record || mine) && (
                    <div style={{ marginTop: 6, fontSize: "clamp(12px, 4.4cqmin, 16px)", fontWeight: 700, color: record && !failed ? "#c2410c" : "#7a4a5e" }}>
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
