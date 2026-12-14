import { useEffect, useRef, useState } from "react";
import { Spiral, useFrame, useSound, useHaptic, useLeaderboard, useViewport } from "@spiral/sdk";
import { fitCanvas, animate, burst } from "@spiral/play";
import { Scene, Stack, Fill, Row, Text, Meta, Only, Leaderboard } from "@spiral/ui";

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: { title: "Пташка", none: "рекорду ще немає", ready: "Торкніться, щоб летіти", over: (s) => `Кінець · ${s}`, again: "Торкніться — ще раз", best: (b) => `ваш рекорд ${b}`, record: "Новий рекорд!", flying: "Тримайтеся між трубами", failed: "Не вдалося записати — спробуйте ще раз" },
  ru: { title: "Птичка", none: "рекорда ещё нет", ready: "Коснитесь, чтобы лететь", over: (s) => `Конец · ${s}`, again: "Коснитесь — ещё раз", best: (b) => `ваш рекорд ${b}`, record: "Новый рекорд!", flying: "Держитесь между трубами", failed: "Не удалось записать — попробуйте ещё раз" },
  en: { title: "Birdie", none: "no record yet", ready: "Tap to fly", over: (s) => `Game over · ${s}`, again: "Tap to go again", best: (b) => `your best ${b}`, record: "New record!", flying: "Stay between the pipes", failed: "Couldn't save that — try again" },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);

// Vertical things in shares of the canvas height; horizontal ones in U, the
// height but never more than the row's own shape allows (§ 5.80) — the full
// screen is tall, and pipes paced by its height reached the bird in 1.7 s
// there against 2.8 s in the chat, on the same leaderboard.
const GRAVITY = 3.1;
const FLAP = -0.92;
const SPEED = 0.36;
const GAP = 0.36;
const PIPE = 0.17;
const SPACING = 0.62;
const R = 0.045;

const fresh = () => ({ mode: "ready", y: 0.45, vy: 0, pipes: [], score: 0, t: 0, overAt: 0, ground: 0, far: 0, near: 0, flapAt: -1, puffs: [] });

// The still part of the picture — sky, sun — painted once per size into a
// canvas of its own, then copied: a gradient a frame is work the phone does
// sixty times a second for a picture that never changes.
const backdrop = (W, H, dpr) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(W * dpr));
  c.height = Math.max(1, Math.round(H * dpr));
  const ctx = c.getContext("2d");
  ctx.scale(dpr, dpr);
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#4cc3ec");
  sky.addColorStop(0.55, "#a9e4f5");
  sky.addColorStop(0.86, "#ffe2b8");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  const sx = W * 0.76, sy = H * 0.24, sr = Math.min(W, H) * 0.09;
  const glow = ctx.createRadialGradient(sx, sy, sr * 0.6, sx, sy, sr * 3.2);
  glow.addColorStop(0, "rgb(255 244 214 / 0.85)");
  glow.addColorStop(1, "rgb(255 244 214 / 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#fff6dc";
  ctx.beginPath();
  ctx.arc(sx, sy, sr, 0, Math.PI * 2);
  ctx.fill();
  return c;
};

// A cloud: three puffs and a flat bottom.
const cloud = (ctx, x, y, s) => {
  ctx.beginPath();
  ctx.arc(x, y, s * 0.5, Math.PI * 0.5, Math.PI * 1.5);
  ctx.arc(x + s * 0.55, y - s * 0.35, s * 0.62, Math.PI, Math.PI * 2);
  ctx.arc(x + s * 1.25, y - s * 0.05, s * 0.48, Math.PI * 1.3, Math.PI * 0.5);
  ctx.closePath();
  ctx.fill();
};

// A pipe: a round tube lit from the left, a lip at its mouth.
const pipe = (ctx, x, top, bottom, pw, mouthAtBottom) => {
  const tube = ctx.createLinearGradient(x, 0, x + pw, 0);
  tube.addColorStop(0, "#3fbf5f");
  tube.addColorStop(0.3, "#8ee88a");
  tube.addColorStop(0.62, "#34a853");
  tube.addColorStop(1, "#1d7a3a");
  ctx.fillStyle = tube;
  ctx.fillRect(x, top, pw, bottom - top);
  ctx.strokeStyle = "#145c2b";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, top);
  ctx.lineTo(x, bottom);
  ctx.moveTo(x + pw, top);
  ctx.lineTo(x + pw, bottom);
  ctx.stroke();
  const lip = pw * 0.24, over = pw * 0.1;
  const ly = mouthAtBottom ? bottom - lip : top;
  const cap = ctx.createLinearGradient(x - over, 0, x + pw + over, 0);
  cap.addColorStop(0, "#47c868");
  cap.addColorStop(0.3, "#a4f29b");
  cap.addColorStop(0.62, "#38ad57");
  cap.addColorStop(1, "#1a6e34");
  ctx.fillStyle = cap;
  ctx.beginPath();
  ctx.roundRect(x - over, ly, pw + over * 2, lip, 4);
  ctx.fill();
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
  // Whether this game beat the player's own best, decided at the crash —
  // the table updates a moment later and must not change what the card says.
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

  // A point: the number jumps and settles.
  useEffect(() => {
    if (score > 0) animate(hud.current, [{ transform: "scale(1.5)" }, { transform: "scale(1)" }], { easing: { stiffness: 520, damping: 16 } });
  }, [score]);

  // The end: a record throws confetti (the card brings itself, see `arrive`).
  useEffect(() => {
    if (mode !== "over") return;
    if (record) burst(stage.current, { from: [0.5, 0.45], count: 34 });
  }, [mode]);

  useFrame(({ dt }) => {
    const el = canvas.current;
    const ctx = el ? fitCanvas(el) : null;
    if (!ctx) return;
    const { width: W, height: H } = el.getBoundingClientRect();
    const g = game.current;
    const s = dt / 1000;
    const groundY = H * 0.86;
    const U = Math.min(H, W / 1.15);
    g.t += s;

    if (g.mode === "ready") g.y = 0.45 + Math.sin(g.t * 4) * 0.02;
    if (g.mode === "play") {
      g.vy += GRAVITY * s;
      g.y += g.vy * s;
      g.ground = (g.ground + SPEED * U * s) % 28;
      g.far += SPEED * U * s * 0.18;
      g.near += SPEED * U * s * 0.45;
      for (const p of g.pipes) p.x -= SPEED * U * s;
      if (g.pipes.length === 0 || g.pipes[g.pipes.length - 1].x < W - SPACING * U) {
        g.pipes.push({ x: W + PIPE * U, gap: 0.2 + Math.random() * (0.86 - GAP - 0.28), scored: false });
      }
      g.pipes = g.pipes.filter((p) => p.x > -PIPE * U * 1.3);
      const bx = W * 0.28, by = g.y * H, r = R * H;
      for (const p of g.pipes) {
        if (!p.scored && p.x + PIPE * U < bx) {
          p.scored = true;
          g.score += 1;
          setScore(g.score);
          sound("pick");
        }
        const inX = bx + r * 0.8 > p.x && bx - r * 0.8 < p.x + PIPE * U;
        if (inX && (by - r * 0.8 < p.gap * H || by + r * 0.8 > (p.gap + GAP) * H)) g.mode = "over";
      }
      if (by + r > groundY || by - r < 0) g.mode = "over";
      if (g.mode === "over") {
        g.overAt = g.t;
        const mine = board.mine?.best;
        setRecord(g.score > 0 && (mine === undefined || g.score > mine));
        setMode("over");
        sound("lose");
        haptic("warning");
      }
    } else {
      g.far += s * U * 0.02;
    }
    if (g.mode === "over" && g.y * H + R * H < groundY) {
      g.vy += GRAVITY * s;
      g.y = Math.min(g.y + g.vy * s, (groundY - R * H) / H);
    }
    for (const p of g.puffs) { p.age += s; p.x -= SPEED * U * s * 0.6; p.y += 20 * s; }
    g.puffs = g.puffs.filter((p) => p.age < 0.45);

    // The sky (painted once per size), the clouds and hills drifting at
    // their own depths, the pipes, the ground.
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (!bg.current || bg.current.w !== W || bg.current.h !== H || bg.current.dpr !== dpr) bg.current = { w: W, h: H, dpr, img: backdrop(W, H, dpr) };
    ctx.drawImage(bg.current.img, 0, 0, W, H);
    ctx.fillStyle = "rgb(255 255 255 / 0.92)";
    const span = W + U * 0.8;
    for (const [cx, cy, cs] of [[0.12, 0.2, 0.16], [0.58, 0.12, 0.2], [0.9, 0.34, 0.13]]) {
      const x = (((cx * span - g.far * 0.6) % span) + span) % span - U * 0.3;
      cloud(ctx, x, cy * H, cs * U);
    }
    // Far hills, then a near hedge: two silhouettes at two speeds.
    ctx.fillStyle = "#9fd8c9";
    const hw = U * 0.9;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    for (let x = -(g.far % hw) - hw; x < W + hw; x += hw) {
      ctx.lineTo(x, groundY);
      ctx.quadraticCurveTo(x + hw * 0.5, groundY - U * 0.62, x + hw, groundY);
    }
    ctx.lineTo(W, groundY);
    ctx.fill();
    ctx.fillStyle = "#6cc28f";
    const tw = U * 0.22;
    const first = Math.floor(g.near / tw);
    ctx.beginPath();
    for (let k = -1; k * tw - (g.near % tw) < W + tw; k += 1) {
      const x = k * tw - (g.near % tw);
      const lift = U * (0.03 + (((first + k) * 7) % 3) * 0.022);
      ctx.moveTo(x + tw * 1.1, groundY);
      ctx.arc(x + tw * 0.5, groundY - lift, tw * 0.6, 0, Math.PI, true);
      ctx.lineTo(x - tw * 0.1, groundY);
    }
    ctx.fill();

    for (const p of g.pipes) {
      const pw = PIPE * U, top = p.gap * H, bottom = (p.gap + GAP) * H;
      pipe(ctx, p.x, -4, top, pw, true);
      pipe(ctx, p.x, bottom, groundY, pw, false);
    }

    // The ground: a lip of grass over striped sand.
    ctx.fillStyle = "#e9cf8c";
    ctx.fillRect(0, groundY, W, H - groundY);
    ctx.fillStyle = "#d8b768";
    ctx.beginPath();
    for (let x = -g.ground; x < W + 28; x += 28) {
      ctx.moveTo(x, groundY + 9);
      ctx.lineTo(x + 14, groundY + 9);
      ctx.lineTo(x + 6, H);
      ctx.lineTo(x - 8, H);
    }
    ctx.fill();
    ctx.fillStyle = "#58b947";
    ctx.fillRect(0, groundY, W, 7);
    ctx.fillStyle = "#3f9a33";
    ctx.fillRect(0, groundY + 7, W, 2);

    // Puffs of feather where the bird flapped.
    for (const p of g.puffs) {
      ctx.fillStyle = `rgb(255 255 255 / ${0.7 * (1 - p.age / 0.45)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, R * H * (0.25 + p.age), 0, Math.PI * 2);
      ctx.fill();
    }

    // The bird: a round body lit from above, a wing that beats harder just
    // after a flap, a big eye, a two-part beak, tilted by its speed.
    const bx = W * 0.28, by = g.y * H, r = R * H;
    const since = g.t - g.flapAt;
    const beat = g.mode === "over" ? 0 : since < 0.25 ? Math.sin(since * 40) : Math.sin(g.t * 14) * 0.5;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(g.mode === "over" ? 1.2 : Math.max(-0.45, Math.min(1.1, g.vy * 0.9)));
    const squash = since < 0.12 ? 1 + (0.12 - since) * 1.2 : 1;
    ctx.scale(1 / squash, squash);
    ctx.lineWidth = Math.max(1.5, r * 0.11);
    ctx.strokeStyle = "#5a3410";
    ctx.lineJoin = "round";
    // Tail feathers, behind the body.
    ctx.fillStyle = "#f08a13";
    ctx.beginPath();
    ctx.moveTo(-r * 1.0, -r * 0.15);
    ctx.lineTo(-r * 1.6, -r * 0.45);
    ctx.lineTo(-r * 1.42, r * 0.05);
    ctx.lineTo(-r * 1.62, r * 0.38);
    ctx.lineTo(-r * 0.95, r * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    const body = ctx.createRadialGradient(-r * 0.3, -r * 0.45, r * 0.15, 0, 0, r * 1.25);
    body.addColorStop(0, "#fff3a3");
    body.addColorStop(0.5, "#ffc928");
    body.addColorStop(1, "#f08a13");
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.18, r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fff0c9";
    ctx.beginPath();
    ctx.ellipse(r * 0.15, r * 0.42, r * 0.66, r * 0.4, 0, 0.15, Math.PI - 0.15);
    ctx.fill();
    // Wing.
    ctx.save();
    ctx.translate(-r * 0.25, r * 0.05);
    ctx.rotate(-0.5 * beat);
    ctx.fillStyle = "#ffe27a";
    ctx.beginPath();
    ctx.ellipse(-r * 0.15, 0, r * 0.62, r * 0.36, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    // Eye: a white, a pupil looking ahead, a glint; crossed out at a crash.
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(r * 0.48, -r * 0.32, r * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (g.mode === "over") {
      ctx.beginPath();
      ctx.moveTo(r * 0.32, -r * 0.48); ctx.lineTo(r * 0.64, -r * 0.16);
      ctx.moveTo(r * 0.64, -r * 0.48); ctx.lineTo(r * 0.32, -r * 0.16);
      ctx.stroke();
    } else {
      ctx.fillStyle = "#1b1206";
      ctx.beginPath();
      ctx.arc(r * 0.6, -r * 0.3, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(r * 0.66, -r * 0.37, r * 0.06, 0, Math.PI * 2);
      ctx.fill();
    }
    // Beak: upper and lower.
    ctx.fillStyle = "#ff7a2f";
    ctx.beginPath();
    ctx.moveTo(r * 0.9, -r * 0.12);
    ctx.quadraticCurveTo(r * 1.7, -r * 0.05, r * 1.55, r * 0.14);
    ctx.lineTo(r * 0.92, r * 0.14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#e85d1a";
    ctx.beginPath();
    ctx.moveTo(r * 0.92, r * 0.14);
    ctx.lineTo(r * 1.42, r * 0.18);
    ctx.quadraticCurveTo(r * 1.2, r * 0.42, r * 0.9, r * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // The crash: a white flash that fades.
    if (g.mode === "over") {
      const k = 1 - (g.t - g.overAt) / 0.3;
      if (k > 0) {
        ctx.fillStyle = `rgb(255 255 255 / ${0.7 * k})`;
        ctx.fillRect(0, 0, W, H);
      }
    }
  }, { running: !resting });

  // A finished game goes to the chat's table once; a record beaten pings
  // whoever held it (useLeaderboard).
  useEffect(() => {
    if (mode === "over" && game.current.score > 0) wrote(board.submit(game.current.score));
  }, [mode]);

  const tap = () => {
    const g = game.current;
    if (g.mode === "over") {
      if (g.t - g.overAt < 0.6) return;
      Object.assign(g, fresh(), { t: g.t, far: g.far });
      setScore(0);
      setRecord(false);
    }
    if (g.mode === "ready") {
      g.mode = "play";
      setMode("play");
    }
    g.vy = FLAP;
    g.flapAt = g.t;
    const r = canvas.current?.getBoundingClientRect();
    if (r) g.puffs.push({ x: r.width * 0.28 - R * r.height, y: g.y * r.height + R * r.height * 0.4, age: 0 });
    sound("tap");
    haptic("light");
  };

  const leader = board.leader;
  const mine = board.mine?.best;
  // In the chat a vertical swipe is the conversation's; on full screen the
  // whole stage is the game's.
  const touch = view.mode === "expanded" ? "none" : "manipulation";
  const footer = mode === "ready" ? w.ready : mode === "play" ? (mine ? w.best(mine) : w.flying) : w.again;
  return (
    <Scene theme="arcade" bg="linear-gradient(180deg, #0d4f73 0%, #0a3550 100%)">
      <Stack>
        <Row between>
          <Text variant="title" style={{ flex: "none" }}>{w.title}</Text>
          <span className="s-chip" style={{ minWidth: 0, flex: "0 1 auto" }}><Cup /><span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{leader ? `${leader.name.split(" ")[0]} · ${leader.best}` : w.none}</span></span>
        </Row>
        <Fill>
          <div ref={stage} onPointerDown={tap} style={{ position: "relative", height: "100%", borderRadius: 14, overflow: "hidden", touchAction: touch, boxShadow: "inset 0 0 0 2px rgb(255 255 255 / 0.12)" }}>
            <canvas ref={canvas} style={{ width: "100%", height: "100%", display: "block" }} />
            <div style={{ position: "absolute", top: 8, left: 0, right: 0, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
              <div ref={hud} className="s-hud" style={{ fontSize: "clamp(28px, 13cqmin, 56px)", lineHeight: 1, fontVariantNumeric: "tabular-nums", visibility: mode === "ready" ? "hidden" : "visible" }}>
                {score}
              </div>
            </div>
            {mode === "over" && (
              <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>
                <div ref={arrive} style={{ minWidth: "58%", maxWidth: "86%", padding: "12px 16px", borderRadius: 18, background: "rgb(255 253 245 / 0.96)", color: "#3b2408", textAlign: "center", boxShadow: "0 10px 26px rgb(10 40 60 / 0.35), 0 0 0 3px #f5b52a" }}>
                  <div style={{ fontWeight: 900, fontSize: "clamp(17px, 7cqmin, 28px)", lineHeight: 1.15 }}>{w.over(game.current.score)}</div>
                  {(failed || record || mine) && (
                    <div style={{ marginTop: 6, fontSize: "clamp(12px, 4.4cqmin, 16px)", fontWeight: 700, color: record && !failed ? "#c2410c" : "#7a5a2e" }}>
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
