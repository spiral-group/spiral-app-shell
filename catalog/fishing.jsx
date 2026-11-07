import { useEffect, useRef, useState } from "react";
import { Spiral, useFrame, useSound, useHaptic, useLeaderboard, useRoomMembers } from "@spiral/sdk";
import { fitCanvas } from "@spiral/play";
import { Scene, Stack, Fill, Row, Text, Only, Leaderboard, List } from "@spiral/ui";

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
    title: "Рибалка", none: "рекорду ще немає", ready: "Торкніться — закинути", wait: "Чекаємо…", bite: "Клює! Торкніться!", reel: "Швидко торкайтеся!", soon: "Зарано — риба втекла", missed: "Проґавили", lost: "Зірвалась!", again: "Торкніться — ще раз", next: "Торкніться — закинути знову",
    catch: "Улов", over: (s) => `Улов: ${s}`, kg: (g) => `${(g / 1000).toFixed(2)} кг`, got: (n, s) => `${n} · ${s}`, casts: (n) => `Закидів лишилось: ${n}`, lake: "Озеро", best: (b) => `ваш рекорд ${b}`,
    fish: ["Старий чобіт", "Карась", "Окунь", "Плітка", "Лящ", "Щука", "Короп", "Сом"],
  },
  ru: {
    title: "Рыбалка", none: "рекорда ещё нет", ready: "Коснитесь — забросить", wait: "Ждём…", bite: "Клюёт! Коснитесь!", reel: "Быстро касайтесь!", soon: "Рано — рыба ушла", missed: "Прозевали", lost: "Сорвалась!", again: "Коснитесь — ещё раз", next: "Коснитесь — забросить снова",
    catch: "Улов", over: (s) => `Улов: ${s}`, kg: (g) => `${(g / 1000).toFixed(2)} кг`, got: (n, s) => `${n} · ${s}`, casts: (n) => `Забросов осталось: ${n}`, lake: "Озеро", best: (b) => `ваш рекорд ${b}`,
    fish: ["Старый сапог", "Карась", "Окунь", "Плотва", "Лещ", "Щука", "Карп", "Сом"],
  },
  en: {
    title: "Fishing", none: "no record yet", ready: "Tap to cast", wait: "Waiting…", bite: "A bite! Tap!", reel: "Tap fast!", soon: "Too soon, it swam off", missed: "You missed it", lost: "It got away!", again: "Tap to go again", next: "Tap to cast again",
    catch: "Catch", over: (s) => `Catch: ${s}`, kg: (g) => `${(g / 1000).toFixed(2)} kg`, got: (n, s) => `${n} · ${s}`, casts: (n) => `Casts left: ${n}`, lake: "The lake", best: (b) => `your best ${b}`,
    fish: ["Old boot", "Crucian", "Perch", "Roach", "Bream", "Pike", "Carp", "Catfish"],
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);

const fresh = () => ({ mode: "ready", t: 0, bite: 0, until: 0, reel: 0, fish: 0, grams: 0, total: 0, cast: 0, log: [], shownAt: 0, ripple: 0 });

const drawFish = (ctx, x, y, s, f) => {
  if (f.boot) {
    ctx.fillStyle = f.back;
    ctx.beginPath();
    ctx.roundRect(x - s * 0.4, y - s * 0.6, s * 0.55, s * 0.9, 4);
    ctx.roundRect(x - s * 0.4, y + s * 0.05, s, s * 0.35, 6);
    ctx.fill();
    return;
  }
  ctx.fillStyle = f.belly;
  ctx.beginPath();
  ctx.ellipse(x, y, s, s * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = f.back;
  ctx.beginPath();
  ctx.ellipse(x, y - s * 0.12, s, s * 0.3, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - s * 0.9, y);
  ctx.lineTo(x - s * 1.45, y - s * 0.38);
  ctx.lineTo(x - s * 1.45, y + s * 0.38);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(x + s * 0.62, y - s * 0.1, s * 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#111827";
  ctx.beginPath();
  ctx.arc(x + s * 0.65, y - s * 0.1, s * 0.055, 0, Math.PI * 2);
  ctx.fill();
};

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const kilos = (g, l) => (WORDS[l] ?? WORDS.en).kg(g);
  const board = useLeaderboard({ format: kilos });
  const members = useRoomMembers();
  const sound = useSound();
  const haptic = useHaptic();
  const canvas = useRef(null);
  const game = useRef(fresh());
  const [view, setView] = useState({ mode: "ready", cast: 0, total: 0, say: "", log: [] });
  const [resting, setResting] = useState(false);
  const show = (g, say = "") => setView({ mode: g.mode, cast: g.cast, total: g.total, say, log: g.log });
  useEffect(() => {
    if (view.mode !== "over") { setResting(false); return undefined; }
    const t = setTimeout(() => setResting(true), 1500);
    return () => clearTimeout(t);
  }, [view.mode]);

  // One cast is over, whatever became of it.
  const landed = (g, say) => {
    g.cast += 1;
    g.shownAt = g.t;
    g.mode = g.cast >= CASTS ? "over" : "show";
    show(g, say);
    if (g.mode === "over" && g.total > 0) board.submit(g.total);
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
        g.total += g.grams;
        g.log = [...g.log, { n: g.cast, f: g.fish, g: g.grams }];
        sound(f.boot ? "tap" : "win", 0.7);
        haptic("success");
        landed(g, "");
      }
    }

    // Evening on a lake of our own: hills, a low sun, a jetty, a red float.
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.5);
    sky.addColorStop(0, "#fb923c");
    sky.addColorStop(1, "#fde68a");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H * 0.5);
    ctx.fillStyle = "#fff7ed";
    ctx.beginPath();
    ctx.arc(W * 0.74, H * 0.36, H * 0.09, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#7c2d12";
    ctx.beginPath();
    ctx.moveTo(0, H * 0.46);
    ctx.quadraticCurveTo(W * 0.25, H * 0.28, W * 0.5, H * 0.46);
    ctx.quadraticCurveTo(W * 0.75, H * 0.34, W, H * 0.46);
    ctx.lineTo(W, H * 0.5);
    ctx.lineTo(0, H * 0.5);
    ctx.fill();
    const water = ctx.createLinearGradient(0, H * 0.46, 0, H);
    water.addColorStop(0, "#0e7490");
    water.addColorStop(1, "#164e63");
    ctx.fillStyle = water;
    ctx.fillRect(0, H * 0.46, W, H);
    ctx.strokeStyle = "rgb(255 255 255 / 0.18)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i += 1) {
      const y = H * (0.54 + i * 0.075);
      const x = ((g.t * (8 + i * 3) + i * 57) % (W + 60)) - 30;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 14, y - 4, x + 28, y);
      ctx.stroke();
    }
    ctx.fillStyle = "#57340f";
    ctx.fillRect(0, H * 0.74, W * 0.24, H * 0.05);
    ctx.fillRect(W * 0.05, H * 0.78, W * 0.025, H * 0.22);
    ctx.fillRect(W * 0.17, H * 0.78, W * 0.025, H * 0.22);

    const tipX = W * 0.32, tipY = H * 0.5;
    ctx.strokeStyle = "#1c1917";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(W * 0.13, H * 0.74);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    const fx = W * 0.66, baseY = H * 0.66;
    const out = g.mode === "wait" || g.mode === "bite" || g.mode === "reel";
    if (out) {
      const dip = g.mode === "bite" ? 6 + Math.sin(g.t * 26) * 6 : g.mode === "reel" ? 9 : Math.sin(g.t * 2.4) * 2;
      const closer = g.mode === "reel" ? g.reel * 0.6 : 0;
      const x = fx + (tipX - fx) * closer, y = baseY + dip;
      ctx.strokeStyle = "rgb(255 255 255 / 0.75)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(x, y);
      ctx.stroke();
      if (g.mode === "bite") {
        const age = (g.t - g.ripple) % 0.6;
        ctx.strokeStyle = "rgb(255 255 255 / 0.6)";
        ctx.beginPath();
        ctx.ellipse(x, baseY + 4, 8 + age * 50, 3 + age * 16, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.arc(x, y - 3, 5, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(x, y - 3, 5, 0, Math.PI);
      ctx.fill();
    }
    if (g.mode === "reel") {
      const bw = W * 0.6, bx = W * 0.2, by = H * 0.08;
      ctx.fillStyle = "rgb(0 0 0 / 0.45)";
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, 12, 6);
      ctx.fill();
      ctx.fillStyle = "#4ade80";
      ctx.beginPath();
      ctx.roundRect(bx, by, Math.max(6, bw * Math.min(1, g.reel)), 12, 6);
      ctx.fill();
    }
    if ((g.mode === "show" || g.mode === "over") && g.grams + (FISH[g.fish]?.boot ? 1 : 0) > 0 && g.log[g.log.length - 1]?.n === g.cast - 1) {
      const rise = Math.min(1, (g.t - g.shownAt) * 3);
      drawFish(ctx, W * 0.5, H * (0.72 - 0.18 * rise), H * 0.13, FISH[g.fish]);
    }
  }, { running: !resting });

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
    if (g.mode === "show" && g.t - g.shownAt < 0.9) return;
    if (g.mode === "ready" || g.mode === "show") {
      g.mode = "wait";
      g.grams = 0;
      g.bite = g.t + 1.1 + Math.random() * 2.2;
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
  const caught = last && last.n === view.cast - 1 ? w.got(w.fish[last.f], last.g ? w.kg(last.g) : "😅") : "";
  const banner = view.mode === "ready" ? w.ready : view.mode === "wait" ? w.wait : view.mode === "bite" ? w.bite : view.mode === "reel" ? w.reel : view.mode === "over" ? w.over(w.kg(view.total)) : view.say || caught;
  const under = view.mode === "show" ? w.next : view.mode === "over" ? `${mine ? `${w.best(w.kg(mine))} · ` : ""}${w.again}` : "";
  // A click, not a press: a thumb scrolling the chat must not cast a line.
  return (
    <Scene theme="sky">
      <Stack>
        <Row between>
          <Text variant="title" truncate>{w.title}</Text>
          <Text variant="caption" style={{ marginRight: 34 }}>🏆 {leader ? `${leader.name.split(" ")[0]} · ${w.kg(leader.best)}` : w.none}</Text>
        </Row>
        <Fill>
          <div onClick={tap} style={{ position: "relative", height: "100%", borderRadius: 12, overflow: "hidden", touchAction: "manipulation" }}>
            <canvas ref={canvas} role="img" aria-label={w.lake} style={{ width: "100%", height: "100%", display: "block" }} />
            <div style={{ position: "absolute", top: 24, left: 6, right: 6, textAlign: "center", pointerEvents: "none" }}>
              <div key={banner} className="s-hud" style={{ fontSize: "clamp(15px, 6.4cqmin, 26px)" }}>{banner}</div>
              {under && <div className="s-hud" style={{ fontSize: "clamp(12px, 4.5cqmin, 17px)", marginTop: 4 }}>{under}</div>}
            </div>
            <div style={{ position: "absolute", left: 6, bottom: 6, pointerEvents: "none" }}>
              <span className="s-chip">{w.catch} {w.kg(view.total)} · {view.cast}/{CASTS}</span>
            </div>
          </div>
        </Fill>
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
