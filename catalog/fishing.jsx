import { useEffect, useRef, useState } from "react";
import { Spiral, useFrame, useSound, useHaptic, useLeaderboard, useRoomMembers, useViewport } from "@spiral/sdk";
import { fitCanvas, animate, burst } from "@spiral/play";
import { Scene, Stack, Fill, Row, Text, Meta, Only, Leaderboard, List } from "@spiral/ui";

const CASTS = 5;

// What's in the lake: how often it bites, how heavy it can be, how it pulls,
// and its colours. Heavier fish take more reeling.
const FISH = [
  { odds: 6, min: 0, max: 0, pull: 0, back: "#57534e", belly: "#78716c", boot: true },
  { odds: 26, min: 120, max: 420, pull: 0.05, back: "#a16207", belly: "#fde68a" },
  { odds: 22, min: 150, max: 600, pull: 0.08, back: "#3f6212", belly: "#fca5a5" },
  { odds: 18, min: 100, max: 350, pull: 0.04, back: "#64748b", belly: "#e2e8f0" },
  { odds: 13, min: 500, max: 1800, pull: 0.14, back: "#475569", belly: "#cbd5e1" },
  { odds: 8, min: 900, max: 3800, pull: 0.22, back: "#365314", belly: "#d9f99d" },
  { odds: 5, min: 1200, max: 5200, pull: 0.26, back: "#854d0e", belly: "#fcd34d" },
  { odds: 2, min: 4000, max: 9000, pull: 0.34, back: "#1f2937", belly: "#9ca3af" },
];
const pickFish = () => {
  let roll = Math.random() * FISH.reduce((a, f) => a + f.odds, 0);
  for (let i = 0; i < FISH.length; i += 1) {
    roll -= FISH[i].odds;
    if (roll < 0) return i;
  }
  return 1;
};

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    title: "Рибалка", none: "рекорду ще немає", ready: "Торкніться — закинути", wait: "Чекаємо…", bite: "Клює! Торкніться!", reel: "Швидко торкайтеся!", soon: "Зарано — риба втекла", missed: "Проґавили", lost: "Зірвалась!", again: "Торкніться — ще раз", next: "Торкніться — ще закид",
    catch: "Улов", over: (s) => `Улов: ${s}`, kg: (g) => `${(g / 1000).toFixed(2)} кг`, got: (n, s) => `${n} · ${s}`, casts: (n) => `Закидів лишилось: ${n}`, lake: "Озеро", best: (b) => `ваш рекорд ${b}`, record: "Новий рекорд!", empty: "без улову", hint: "Чекайте, поки поплавок пірне",
    fish: ["Старий чобіт", "Карась", "Окунь", "Плітка", "Лящ", "Щука", "Короп", "Сом"],
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    title: "Рыбалка", none: "рекорда ещё нет", ready: "Коснитесь — забросить", wait: "Ждём…", bite: "Клюёт! Коснитесь!", reel: "Быстро касайтесь!", soon: "Рано — рыба ушла", missed: "Прозевали", lost: "Сорвалась!", again: "Коснитесь — ещё раз", next: "Коснитесь — ещё заброс",
    catch: "Улов", over: (s) => `Улов: ${s}`, kg: (g) => `${(g / 1000).toFixed(2)} кг`, got: (n, s) => `${n} · ${s}`, casts: (n) => `Забросов осталось: ${n}`, lake: "Озеро", best: (b) => `ваш рекорд ${b}`, record: "Новый рекорд!", empty: "без улова", hint: "Ждите, пока поплавок нырнёт",
    fish: ["Старый сапог", "Карась", "Окунь", "Плотва", "Лещ", "Щука", "Карп", "Сом"],
  },
  en: {
    failed: "Couldn't save that — try again",
    title: "Fishing", none: "no record yet", ready: "Tap to cast", wait: "Waiting…", bite: "A bite! Tap!", reel: "Tap fast!", soon: "Too soon, it swam off", missed: "You missed it", lost: "It got away!", again: "Tap to go again", next: "Tap to cast again",
    catch: "Catch", over: (s) => `Catch: ${s}`, kg: (g) => `${(g / 1000).toFixed(2)} kg`, got: (n, s) => `${n} · ${s}`, casts: (n) => `Casts left: ${n}`, lake: "The lake", best: (b) => `your best ${b}`, record: "New record!", empty: "nothing", hint: "Wait for the float to dip",
    fish: ["Old boot", "Crucian", "Perch", "Roach", "Bream", "Pike", "Carp", "Catfish"],
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);

const fresh = () => ({ mode: "ready", t: 0, bite: 0, until: 0, reel: 0, fish: 0, grams: 0, total: 0, cast: 0, log: [], shownAt: 0, leapAt: -9, ripple: 0, castAt: -9, drops: [] });
// How long a caught fish takes to leap out of the water onto the line: what it
// was and what it weighed are said when it lands, not as it leaves the water.
const LEAP = 0.55;

// A fish: a body lit from above, a stripe, fins, a forked tail, an eye. An
// old boot is a boot, laces and all.
const drawFish = (ctx, x, y, s, f, tilt = 0) => {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(1.2, s * 0.06);
  ctx.strokeStyle = "rgb(20 20 30 / 0.55)";
  if (f.boot) {
    ctx.fillStyle = "#6b5444";
    ctx.beginPath();
    ctx.moveTo(-s * 0.45, -s * 0.75);
    ctx.lineTo(s * 0.1, -s * 0.75);
    ctx.lineTo(s * 0.15, -s * 0.05);
    ctx.quadraticCurveTo(s * 0.85, s * 0.0, s * 0.85, s * 0.3);
    ctx.lineTo(s * 0.85, s * 0.45);
    ctx.lineTo(-s * 0.5, s * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#3d2f25";
    ctx.fillRect(-s * 0.5, s * 0.38, s * 1.35, s * 0.12);
    ctx.strokeStyle = "#e8dcc4";
    ctx.beginPath();
    for (let k = 0; k < 3; k += 1) { ctx.moveTo(-s * 0.05, -s * (0.55 - k * 0.18)); ctx.lineTo(s * 0.12, -s * (0.48 - k * 0.18)); }
    ctx.stroke();
    ctx.restore();
    return;
  }
  // Tail.
  ctx.fillStyle = f.back;
  ctx.beginPath();
  ctx.moveTo(-s * 0.85, 0);
  ctx.lineTo(-s * 1.45, -s * 0.45);
  ctx.quadraticCurveTo(-s * 1.25, 0, -s * 1.45, s * 0.45);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Fins.
  ctx.beginPath();
  ctx.moveTo(-s * 0.2, -s * 0.36);
  ctx.quadraticCurveTo(s * 0.05, -s * 0.72, s * 0.3, -s * 0.38);
  ctx.closePath();
  ctx.fill();
  // Body.
  const body = ctx.createLinearGradient(0, -s * 0.42, 0, s * 0.42);
  body.addColorStop(0, f.back);
  body.addColorStop(0.55, f.belly);
  body.addColorStop(1, "#ffffff");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, s, s * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "rgb(255 255 255 / 0.35)";
  ctx.beginPath();
  ctx.moveTo(-s * 0.6, s * 0.02);
  ctx.quadraticCurveTo(0, -s * 0.08, s * 0.6, s * 0.02);
  ctx.stroke();
  // Gill and eye.
  ctx.strokeStyle = "rgb(20 20 30 / 0.4)";
  ctx.beginPath();
  ctx.arc(s * 0.42, 0, s * 0.3, -0.9, 0.9);
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(s * 0.66, -s * 0.1, s * 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#111827";
  ctx.beginPath();
  ctx.arc(s * 0.69, -s * 0.1, s * 0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
};

// The still part — evening sky, low sun, far woods — once per size.
const backdrop = (W, H, shore, dpr) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(W * dpr));
  c.height = Math.max(1, Math.round(H * dpr));
  const ctx = c.getContext("2d");
  ctx.scale(dpr, dpr);
  const sky = ctx.createLinearGradient(0, 0, 0, shore);
  sky.addColorStop(0, "#433a7a");
  sky.addColorStop(0.55, "#d9739b");
  sky.addColorStop(1, "#ffc38a");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, shore + 1);
  const sx = W * 0.7, sr = Math.min(W, H) * 0.09;
  ctx.fillStyle = "#ffe7b0";
  ctx.beginPath();
  ctx.arc(sx, shore - sr * 0.3, sr, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = "#3b2c55";
  ctx.beginPath();
  ctx.moveTo(0, shore);
  for (let k = 0; k <= 24; k += 1) {
    const x = (k / 24) * W;
    ctx.lineTo(x, shore - H * (0.03 + ((k * 7) % 5) * 0.012) - (k % 2 ? 0 : H * 0.025));
  }
  ctx.lineTo(W, shore);
  ctx.fill();
  const water = ctx.createLinearGradient(0, shore, 0, H);
  water.addColorStop(0, "#5b5f9e");
  water.addColorStop(0.35, "#2f5b86");
  water.addColorStop(1, "#173550");
  ctx.fillStyle = water;
  ctx.fillRect(0, shore, W, H - shore);
  // The sun on the water: a column of short bright strokes.
  ctx.fillStyle = "rgb(255 220 160 / 0.5)";
  for (let k = 0; k < 9; k += 1) {
    const y = shore + 4 + k * (H - shore) * 0.05;
    const half = sr * (0.9 - k * 0.07);
    ctx.fillRect(sx - half, y, half * 2, 2);
  }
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
  const kilos = (g, l) => (WORDS[l] ?? WORDS.en).kg(g);
  const board = useLeaderboard({ format: kilos });
  const members = useRoomMembers();
  const sound = useSound();
  const haptic = useHaptic();
  const viewport = useViewport();
  const canvas = useRef(null);
  const stage = useRef(null);
  const status = useRef(null);
  const gauge = useRef(null);
  const bg = useRef(null);
  const game = useRef(fresh());
  const [view, setView] = useState({ mode: "ready", cast: 0, total: 0, say: "", log: [], record: false });
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };
  // A new game starts with a clean card.
  useEffect(() => { if (failed && view.mode !== "over") setFailed(false); }, [view.mode]);
  const [resting, setResting] = useState(false);
  const show = (g, say = "", record = false) => setView({ mode: g.mode, cast: g.cast, total: g.total, say, log: g.log, record });
  useEffect(() => {
    if (view.mode !== "over") { setResting(false); return undefined; }
    const t = setTimeout(() => setResting(true), 1500);
    return () => clearTimeout(t);
  }, [view.mode]);
  useEffect(() => {
    if (view.mode === "over" && view.record) burst(stage.current, { from: [0.5, 0.82], count: 34, up: true });
  }, [view.mode]);

  // One cast is over, whatever became of it.
  const landed = (g, say) => {
    g.cast += 1;
    g.shownAt = g.t;
    g.mode = g.cast >= CASTS ? "over" : "show";
    const mine = board.mine?.best;
    show(g, say, g.mode === "over" && g.total > 0 && (mine === undefined || g.total > mine));
    if (g.mode === "over" && g.total > 0) wrote(board.submit(g.total));
  };

  useFrame(({ dt }) => {
    const el = canvas.current;
    const ctx = el ? fitCanvas(el) : null;
    if (!ctx) return;
    const { width: W, height: H } = el.getBoundingClientRect();
    const g = game.current;
    const s = dt / 1000;
    g.t += s;

    if (g.mode === "wait" && g.t >= g.bite) {
      g.mode = "bite";
      g.until = g.t + 1.1;
      g.fish = pickFish();
      g.ripple = g.t;
      show(g);
      sound("tick");
      haptic("medium");
    } else if (g.mode === "bite" && g.t >= g.until) {
      sound("lose", 0.5);
      landed(g, w.missed);
    } else if (g.mode === "reel") {
      g.reel -= (0.18 + FISH[g.fish].pull) * s;
      if (g.reel <= 0) {
        sound("lose", 0.6);
        haptic("warning");
        landed(g, w.lost);
      } else if (g.reel >= 1) {
        const f = FISH[g.fish];
        g.grams = f.boot ? 0 : Math.round(f.min + Math.random() * (f.max - f.min));
        g.log = [...g.log, { n: g.cast, f: g.fish, g: g.grams }];
        sound(f.boot ? "tap" : "win", 0.7);
        haptic("success");
        for (let k = 0; k < 10; k += 1) g.drops.push({ x: W * 0.62, y: H * 0.66, vx: (Math.random() - 0.5) * 160, vy: -120 - Math.random() * 160, age: 0 });
        g.mode = "leap";
        g.leapAt = g.t;
        // Only the instruction goes; the weight, the list and the total wait.
        setView((v) => ({ ...v, mode: "leap" }));
      }
    } else if (g.mode === "leap" && g.t - g.leapAt >= LEAP) {
      g.total += g.grams;
      landed(g, "");
    }
    // The reel's gauge, straight to its element: a transform, not a render.
    if (gauge.current) gauge.current.style.transform = `scaleX(${Math.max(0.04, Math.min(1, g.reel))})`;
    for (const d of g.drops) { d.age += s; d.vy += 500 * s; d.x += d.vx * s; d.y += d.vy * s; }
    g.drops = g.drops.filter((d) => d.age < 0.8);

    // Evening on a lake of our own (the still part painted once per size),
    // the water moving, a jetty, a rod and a float.
    const shore = H * 0.44;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (!bg.current || bg.current.w !== W || bg.current.h !== H || bg.current.dpr !== dpr) bg.current = { w: W, h: H, dpr, img: backdrop(W, H, shore, dpr) };
    ctx.drawImage(bg.current.img, 0, 0, W, H);
    ctx.strokeStyle = "rgb(255 255 255 / 0.16)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 7; i += 1) {
      const y = shore + (H - shore) * (0.12 + i * 0.13);
      const x = ((g.t * (8 + i * 3) + i * 57) % (W + 60)) - 30;
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 14, y - 3, x + 28, y);
    }
    ctx.stroke();

    // The jetty: planks on posts, a bucket.
    const deck = H * 0.76;
    ctx.fillStyle = "#4a3020";
    ctx.fillRect(W * 0.04, deck, W * 0.03, H - deck);
    ctx.fillRect(W * 0.2, deck, W * 0.03, H - deck);
    ctx.fillStyle = "#8a5a36";
    ctx.beginPath();
    ctx.moveTo(0, deck - H * 0.02);
    ctx.lineTo(W * 0.3, deck - H * 0.02);
    ctx.lineTo(W * 0.27, deck + H * 0.035);
    ctx.lineTo(0, deck + H * 0.035);
    ctx.fill();
    ctx.strokeStyle = "rgb(40 20 10 / 0.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = 1; k < 5; k += 1) { ctx.moveTo(W * 0.06 * k, deck - H * 0.02); ctx.lineTo(W * 0.06 * k - 3, deck + H * 0.035); }
    ctx.stroke();
    const bucketX = W * 0.06, bucketW = Math.min(W, H) * 0.08;
    ctx.fillStyle = "#4f7fae";
    ctx.beginPath();
    ctx.moveTo(bucketX, deck - H * 0.02 - bucketW);
    ctx.lineTo(bucketX + bucketW, deck - H * 0.02 - bucketW);
    ctx.lineTo(bucketX + bucketW * 0.85, deck - H * 0.02);
    ctx.lineTo(bucketX + bucketW * 0.15, deck - H * 0.02);
    ctx.fill();
    ctx.fillStyle = "#79a6d1";
    ctx.fillRect(bucketX, deck - H * 0.02 - bucketW, bucketW, 3);

    // The rod: from a holder on the jetty, bent while a fish pulls.
    const baseX = W * 0.22, baseY = deck - H * 0.03;
    const tipX = W * 0.36, tipY = H * 0.36;
    const pull = g.mode === "reel" ? 0.12 : g.mode === "bite" ? 0.05 : 0;
    ctx.strokeStyle = "#2a1a10";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(baseX, baseY);
    ctx.quadraticCurveTo(W * 0.27, H * 0.42, tipX + W * pull * 0.6, tipY + H * pull);
    ctx.stroke();
    ctx.fillStyle = "#c9a26b";
    ctx.beginPath();
    ctx.arc(W * 0.245, deck - H * 0.1, 4, 0, Math.PI * 2);
    ctx.fill();
    const rodTipX = tipX + W * pull * 0.6, rodTipY = tipY + H * pull;

    const fx = W * 0.66, baseFloat = H * 0.66;
    const out = g.mode === "wait" || g.mode === "bite" || g.mode === "reel";
    if (out) {
      const flying = Math.min(1, (g.t - g.castAt) / 0.35);
      const dip = g.mode === "bite" ? 6 + Math.sin(g.t * 26) * 6 : g.mode === "reel" ? 9 : Math.sin(g.t * 2.4) * 2;
      const closer = g.mode === "reel" ? g.reel * 0.6 : 0;
      let x = fx + (rodTipX - fx) * closer, y = baseFloat + dip;
      if (flying < 1) {
        // The cast: the float flies out on an arc to the water.
        x = rodTipX + (fx - rodTipX) * flying;
        y = rodTipY + (baseFloat - rodTipY) * flying - Math.sin(flying * Math.PI) * H * 0.12;
      }
      ctx.strokeStyle = "rgb(255 255 255 / 0.7)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(rodTipX, rodTipY);
      if (g.mode === "reel") ctx.lineTo(x, y);
      else ctx.quadraticCurveTo((rodTipX + x) / 2, Math.max(rodTipY, y) + H * 0.04, x, y);
      ctx.stroke();
      if (g.mode === "bite" || g.mode === "reel") {
        // A shadow under the float, and rings on the water.
        ctx.fillStyle = "rgb(10 20 40 / 0.35)";
        ctx.beginPath();
        ctx.ellipse(x - 6, baseFloat + H * 0.06, H * 0.08, H * 0.025, 0, 0, Math.PI * 2);
        ctx.fill();
        const age = (g.t - g.ripple) % 0.6;
        ctx.strokeStyle = `rgb(255 255 255 / ${0.6 * (1 - age / 0.6)})`;
        ctx.beginPath();
        ctx.ellipse(x, baseFloat + 4, 8 + age * 50, 3 + age * 16, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      // The float: red cap, white belly, a little antenna.
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(x, y - 3, 6, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = "#ef3b3b";
      ctx.beginPath();
      ctx.arc(x, y - 3, 6, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#1c1917";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y - 9);
      ctx.lineTo(x, y - 15);
      ctx.stroke();
    }
    // The catch leaps out of the water and hangs on the line, swinging.
    if ((g.mode === "leap" || g.mode === "show" || g.mode === "over") && g.grams + (FISH[g.fish]?.boot ? 1 : 0) > 0 && g.log[g.log.length - 1]?.n === (g.mode === "leap" ? g.cast : g.cast - 1)) {
      const k = Math.min(1, (g.t - g.leapAt) / LEAP);
      const ease = 1 - Math.pow(1 - k, 3);
      const x = fx + (W * 0.5 - fx) * ease;
      const y = H * 0.66 + (H * 0.28 - H * 0.66) * ease - Math.sin(k * Math.PI) * H * 0.12;
      const swing = k < 1 ? (1 - k) * 2.5 : Math.sin((g.t - g.leapAt) * 3) * 0.12;
      ctx.strokeStyle = "rgb(255 255 255 / 0.7)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(rodTipX, rodTipY);
      ctx.lineTo(x, y - H * 0.06);
      ctx.stroke();
      drawFish(ctx, x, y, Math.min(W, H) * 0.13, FISH[g.fish], -Math.PI / 2 + 0.2 + swing);
    }
    for (const d of g.drops) {
      ctx.fillStyle = `rgb(200 230 255 / ${1 - d.age / 0.8})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }, { running: !resting });

  // A new instruction pops in, so a glance at the post catches it.
  const banner = view.mode === "ready" ? w.ready : view.mode === "wait" ? w.wait : view.mode === "bite" ? w.bite : view.mode === "reel" ? w.reel : view.mode === "leap" ? "" : view.mode === "over" ? w.again : w.next;
  useEffect(() => {
    animate(status.current, [{ transform: "translateY(6px) scale(0.92)", opacity: 0.2 }, { transform: "none", opacity: 1 }], { easing: { stiffness: 480, damping: 22 }, fill: "none" });
  }, [banner, view.cast]);

  const tap = () => {
    if (!members) return;
    const g = game.current;
    if (g.mode === "over") {
      if (g.t - g.shownAt < 0.6) return;
      Object.assign(g, fresh(), { t: g.t });
      g.mode = "ready";
      show(g);
    }
    // Fast reeling carries on past the landing: that must not cast the line.
    if (g.mode === "leap" || (g.mode === "show" && g.t - g.shownAt < 0.9)) return;
    if (g.mode === "ready" || g.mode === "show") {
      g.mode = "wait";
      g.grams = 0;
      g.bite = g.t + 1.1 + Math.random() * 2.2;
      g.castAt = g.t;
      show(g);
      sound("pop");
      haptic("light");
      return;
    }
    if (g.mode === "wait") {
      sound("tap");
      landed(g, w.soon);
      return;
    }
    if (g.mode === "bite") {
      g.mode = "reel";
      g.reel = 0.4;
      show(g);
      haptic("medium");
      return;
    }
    if (g.mode === "reel") {
      g.reel += 0.13;
      sound("tick", 0.4);
      haptic("light");
    }
  };

  const tapRef = useRef(tap);
  tapRef.current = tap;
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); tapRef.current(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const leader = board.leader;
  const mine = board.mine?.best;
  const last = view.log[view.log.length - 1];
  const caught = last && last.n === view.cast - 1 ? w.got(w.fish[last.f], last.g ? w.kg(last.g) : w.empty) : "";
  const said = view.mode === "show" ? (view.say || caught) : "";
  const under = view.mode === "wait" ? w.hint : view.mode === "ready" && view.cast === 0 ? w.casts(CASTS) : "";
  const touch = viewport.mode === "expanded" ? "none" : "manipulation";
  // A click, not a press: a thumb scrolling the chat must not cast a line.
  return (
    <Scene theme="night" bg="linear-gradient(180deg, #2b2a58 0%, #1b1b3c 100%)">
      <Stack>
        <Row between>
          <Text variant="title" style={{ flex: "none" }}>{w.title}</Text>
          <span className="s-chip" style={{ minWidth: 0, flex: "0 1 auto" }}><Cup /><span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{leader ? `${leader.name.split(" ")[0]} · ${w.kg(leader.best)}` : w.none}</span></span>
        </Row>
        <Fill>
          <div ref={stage} onClick={tap} style={{ position: "relative", height: "100%", borderRadius: 14, overflow: "hidden", touchAction: touch, boxShadow: "inset 0 0 0 2px rgb(255 255 255 / 0.1)" }}>
            <canvas ref={canvas} role="img" aria-label={w.lake} style={{ width: "100%", height: "100%", display: "block" }} />
            {said && (
              // Under the water line: the catch hangs from the rod above it.
              <div style={{ position: "absolute", bottom: 10, left: 8, right: 8, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
                <div ref={arrive} style={{ padding: "4px 12px", borderRadius: 999, background: "rgb(255 250 240 / 0.94)", color: "#1d1b3a", fontWeight: 800, fontSize: "clamp(13px, 4.8cqmin, 18px)", maxWidth: "100%", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", boxShadow: "0 4px 12px rgb(0 0 0 / 0.25)" }}>{said}</div>
              </div>
            )}
            <div style={{ position: "absolute", top: 10, left: "20%", right: "20%", height: 10, borderRadius: 6, background: "rgb(10 20 30 / 0.5)", boxShadow: "inset 0 0 0 1.5px rgb(255 255 255 / 0.35)", overflow: "hidden", pointerEvents: "none", opacity: view.mode === "reel" ? 1 : 0, transition: "opacity 0.2s var(--s-ease-out)" }}>
              <div ref={gauge} style={{ width: "100%", height: "100%", transformOrigin: "left center", background: "linear-gradient(90deg, #3ccf7a, #9ef0b2)" }} />
            </div>
            {view.mode === "over" && (
              // Low on the water, so the last catch stays in view above it.
              <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "end center", paddingBottom: 10, pointerEvents: "none" }}>
                <div ref={arrive} style={{ minWidth: "56%", maxWidth: "88%", padding: "12px 16px", borderRadius: 18, background: "rgb(255 250 240 / 0.96)", color: "#1d1b3a", textAlign: "center", boxShadow: "0 10px 26px rgb(10 10 40 / 0.4), 0 0 0 3px #ef3b3b" }}>
                  <div style={{ fontWeight: 900, fontSize: "clamp(17px, 7cqmin, 28px)", lineHeight: 1.15 }}>{w.over(w.kg(view.total))}</div>
                  {(failed || view.record || mine) && (
                    <div style={{ marginTop: 6, fontSize: "clamp(12px, 4.4cqmin, 16px)", fontWeight: 700, color: view.record && !failed ? "#c2410c" : "#4b4a7a" }}>
                      {failed ? unsaved(w) : view.record ? w.record : w.best(w.kg(mine))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </Fill>
        <Row between>
          <div ref={status} style={{ minWidth: 0, flex: "1 1 auto", fontWeight: 800, fontSize: 15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{banner}</div>
          <span className="s-chip" style={{ flex: "none" }}>{w.kg(view.total)} · {view.cast}/{CASTS}</span>
        </Row>
        <Meta align="center" style={{ minHeight: "1.4em" }}>{under}</Meta>
        <Only in="expanded">
          {view.log.length > 0 && (
            <List items={view.log} keyOf={(c) => c.n} separated expandedMax={CASTS}>
              {(c) => <Row between><Text variant="body">{w.fish[c.f]}</Text><Text variant="caption">{c.g ? w.kg(c.g) : "—"}</Text></Row>}
            </List>
          )}
          <Leaderboard entries={board.entries} me={Spiral.viewer} max={8} format={(g) => w.kg(g)} />
        </Only>
      </Stack>
    </Scene>
  );
}
