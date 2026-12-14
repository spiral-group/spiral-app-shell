import { useEffect, useRef, useState } from "react";
import { Spiral, useFrame, useSound, useHaptic, useLeaderboard, useRoomMembers, useViewport } from "@spiral/sdk";
import { fitCanvas, animate, burst } from "@spiral/play";
import { Scene, Stack, Row, Text, Meta, Button, Square, Only, Leaderboard } from "@spiral/ui";

const N = 15;
const SWIPE_PX = 22;
const GOLD_EVERY = 5;
const GOLD_STEPS = 40;

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    title: "Гусінь", leaves: "Листя", best: "Рекорд", ready: "Торкніться, щоб повзти", over: (n) => `Кінець · ${n}`, again: "Ще раз", none: "рекорду ще немає", leader: (n, s) => `Лідер чату: ${n} · ${s}`,
    left: "Ліворуч", right: "Праворуч", up: "Вгору", down: "Вниз", hint: "Золотий листок — за три, але зникає", garden: (hx, hy, lx, ly) => `Сад: голова ${hx}, ${hy}, листок ${lx}, ${ly}`, wall: "Паркан!", self: "Вкусили себе!", record: "Новий рекорд!", mine: (b) => `ваш рекорд ${b}`,
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    title: "Гусеница", leaves: "Листья", best: "Рекорд", ready: "Коснитесь, чтобы ползти", over: (n) => `Конец · ${n}`, again: "Ещё раз", none: "рекорда ещё нет", leader: (n, s) => `Лидер чата: ${n} · ${s}`,
    left: "Влево", right: "Вправо", up: "Вверх", down: "Вниз", hint: "Золотой листок — за три, но исчезает", garden: (hx, hy, lx, ly) => `Сад: голова ${hx}, ${hy}, листок ${lx}, ${ly}`, wall: "Забор!", self: "Укусили себя!", record: "Новый рекорд!", mine: (b) => `ваш рекорд ${b}`,
  },
  en: {
    failed: "Couldn't save that — try again",
    title: "Caterpillar", leaves: "Leaves", best: "Best", ready: "Tap to crawl", over: (n) => `Game over · ${n}`, again: "Again", none: "no record yet", leader: (n, s) => `Chat's best: ${n} · ${s}`,
    left: "Turn left", right: "Turn right", up: "Up", down: "Down", hint: "A gold leaf counts three, but it fades", garden: (hx, hy, lx, ly) => `Garden: head ${hx}, ${hy}, leaf ${lx}, ${ly}`, wall: "The fence!", self: "You bit yourself!", record: "New record!", mine: (b) => `your best ${b}`,
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);

const DIR = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const fresh = () => {
  const body = [[6, 7], [5, 7], [4, 7]];
  return { mode: "ready", body, prev: body, dir: [1, 0], turns: [], leaf: [10, 7], gold: 0, grow: 0, eaten: 0, score: 0, acc: 0, t: 0, why: "", crumbs: [], hurt: -9, every: 210 };
};
const freeCell = (g) => {
  const taken = new Set(g.body.map(([x, y]) => y * N + x));
  const free = Array.from({ length: N * N }, (_, i) => i).filter((i) => !taken.has(i));
  const at = free[Math.floor(Math.random() * free.length)] ?? 0;
  return [at % N, Math.floor(at / N)];
};

// A leaf on its stem, a midrib and veins; a gold one has a halo.
const drawLeaf = (ctx, x, y, r, gold, t) => {
  ctx.save();
  ctx.translate(x, y);
  if (gold) {
    ctx.fillStyle = `rgb(250 204 21 / ${0.22 + Math.sin(t * 6) * 0.08})`;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.rotate(-0.6 + Math.sin(t * 2.2) * 0.08);
  ctx.fillStyle = gold ? "#fbbf24" : "#2fa84f";
  ctx.strokeStyle = gold ? "#a16207" : "#17663a";
  ctx.lineWidth = Math.max(1, r * 0.1);
  ctx.beginPath();
  ctx.moveTo(-r, 0);
  ctx.quadraticCurveTo(0, -r * 1.05, r, 0);
  ctx.quadraticCurveTo(0, r * 1.05, -r, 0);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = gold ? "#fff3b0" : "#b8f0c4";
  ctx.beginPath();
  ctx.moveTo(-r * 1.25, 0);
  ctx.lineTo(r * 0.8, 0);
  for (const k of [-0.4, 0, 0.4]) {
    ctx.moveTo(r * k, 0);
    ctx.lineTo(r * (k + 0.28), -r * 0.36);
    ctx.moveTo(r * k, 0);
    ctx.lineTo(r * (k + 0.28), r * 0.36);
  }
  ctx.stroke();
  ctx.restore();
};

// A mown lawn: stripes in two greens on the grid's own cells, so a turn can
// still be judged by eye, and a flower here and there. Painted once per size.
const drawBed = (W, cs, dpr) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(W * dpr));
  c.height = c.width;
  const ctx = c.getContext("2d");
  ctx.scale(dpr, dpr);
  for (let y = 0; y < N; y += 1) {
    for (let x = 0; x < N; x += 1) {
      ctx.fillStyle = (x + y) % 2 ? "#7cc35a" : "#86cd62";
      ctx.fillRect(x * cs, y * cs, cs + 0.5, cs + 0.5);
    }
  }
  for (let i = 0; i < 9; i += 1) {
    const fx = (((i * 37) % N) + 0.5) * cs, fy = (((i * 53 + 3) % N) + 0.5) * cs;
    ctx.fillStyle = ["#ffffff", "#ffd1e8", "#fff3a3"][i % 3];
    for (let p = 0; p < 5; p += 1) {
      ctx.beginPath();
      ctx.arc(fx + Math.cos(p * 1.26) * cs * 0.16, fy + Math.sin(p * 1.26) * cs * 0.16, cs * 0.11, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#f2a93b";
    ctx.beginPath();
    ctx.arc(fx, fy, cs * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
};

// The result card arrives on a spring as it mounts; its own style is its rest.
const arrive = (el) => {
  if (el) animate(el, [{ transform: "translateY(24px) scale(0.88)", opacity: 0 }, { transform: "none", opacity: 1 }], { easing: { stiffness: 380, damping: 20 }, fill: "none" });
};

// The turn buttons' arrows, drawn.
const Turn = ({ side }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: "none", transform: side === "right" ? "scaleX(-1)" : undefined }}>
    <path d="M9 5 L4 10 L9 15" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M4.5 10 H14 a6 6 0 0 1 6 6 v3" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
  </svg>
);

// On the game-over card «…try again» would read as «play again»: the card
// says only that the score was not saved.
const unsaved = (w) => w.failed.split(" — ")[0];

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const board = useLeaderboard();
  const members = useRoomMembers();
  const { mode: where } = useViewport();
  const sound = useSound();
  const haptic = useHaptic();
  const canvas = useRef(null);
  const stage = useRef(null);
  const chip = useRef(null);
  const bed = useRef(null);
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
  // The loop runs on a moment past a crash, for the flash, then rests.
  const [resting, setResting] = useState(false);
  useEffect(() => {
    if (mode !== "over") { setResting(false); return undefined; }
    const t = setTimeout(() => setResting(true), 500);
    return () => clearTimeout(t);
  }, [mode]);
  useEffect(() => {
    if (score > 0) animate(chip.current, [{ transform: "scale(1.3)" }, { transform: "none" }], { easing: { stiffness: 560, damping: 17 }, fill: "none" });
  }, [score]);
  useEffect(() => {
    if (mode === "over" && record) burst(stage.current, { from: [0.5, 0.4], count: 34 });
  }, [mode]);

  // Only from a fresh garden: an arrow still held at the moment of the crash
  // must not wipe the result. «Again» is the way back.
  const start = () => {
    const g = game.current;
    if (!members || g.mode === "over") return false;
    if (g.mode === "ready") {
      g.mode = "play";
      setMode("play");
      sound("pop");
      haptic("light");
    }
    return true;
  };
  const again = () => {
    Object.assign(game.current, fresh());
    setScore(0);
    setRecord(false);
    setMode("ready");
    start();
  };
  // A turn reads the last one queued: two quick turns must not reverse into
  // the body, and a key held down must not fill the queue.
  const steer = (next) => {
    if (!start()) return;
    const g = game.current;
    const now = g.turns[g.turns.length - 1] ?? g.dir;
    if (g.turns.length >= 2 || (next[0] === -now[0] && next[1] === -now[1]) || (next[0] === now[0] && next[1] === now[1])) return;
    g.turns.push(next);
    sound("tick", 0.3);
  };
  const turn = (side) => {
    const g = game.current;
    const [dx, dy] = g.turns[g.turns.length - 1] ?? g.dir;
    steer(side === "left" ? [dy, -dx] : [-dy, dx]);
  };

  const finish = (g, why) => {
    g.mode = "over";
    g.why = why;
    g.prev = g.body;
    g.hurt = g.t;
    const mine = board.mine?.best;
    setRecord(g.score > 0 && (mine === undefined || g.score > mine));
    setMode("over");
    sound("lose");
    haptic("warning");
    if (g.score > 0) wrote(board.submit(g.score));
  };
  const crawl = (g) => {
    g.prev = g.body;
    if (g.turns.length) g.dir = g.turns.shift();
    const [hx, hy] = g.body[0];
    const head = [hx + g.dir[0], hy + g.dir[1]];
    if (head[0] < 0 || head[1] < 0 || head[0] >= N || head[1] >= N) { finish(g, "wall"); return; }
    const eats = head[0] === g.leaf[0] && head[1] === g.leaf[1];
    const body = g.grow > 0 || eats ? g.body : g.body.slice(0, -1);
    if (body.some(([x, y]) => x === head[0] && y === head[1])) { finish(g, "self"); return; }
    g.body = [head, ...g.body];
    if (g.grow > 0) g.grow -= 1;
    else if (!eats) g.body.pop();
    if (g.gold > 0) {
      g.gold -= 1;
      if (g.gold === 0 && !eats) g.leaf = freeCell(g);
    }
    if (eats) {
      const worth = g.gold > 0 ? 3 : 1;
      g.score += worth;
      g.grow += worth - 1;
      g.eaten += 1;
      g.gold = g.eaten % GOLD_EVERY === 0 ? GOLD_STEPS : 0;
      const cs = (canvas.current?.getBoundingClientRect().width ?? 0) / N;
      for (let k = 0; k < 7; k += 1) g.crumbs.push({ x: (head[0] + 0.5) * cs, y: (head[1] + 0.5) * cs, vx: Math.cos(k * 0.9) * cs * 3, vy: Math.sin(k * 0.9) * cs * 3, age: 0, gold: worth > 1 });
      g.leaf = freeCell(g);
      setScore(g.score);
      sound(worth > 1 ? "win" : "pick", 0.7);
      haptic(worth > 1 ? "medium" : "light");
    }
    canvas.current?.setAttribute("aria-label", w.garden(g.body[0][0], g.body[0][1], g.leaf[0], g.leaf[1]));
  };

  useFrame(({ dt }) => {
    const el = canvas.current;
    const ctx = el ? fitCanvas(el) : null;
    if (!ctx) return;
    const { width: W } = el.getBoundingClientRect();
    const g = game.current;
    const cs = W / N;
    const s = dt / 1000;
    g.t += s;
    if (g.mode === "play") {
      g.acc += dt;
      g.every = Math.max(95, 210 - g.score * 4);
      if (g.acc >= g.every) { g.acc -= g.every; crawl(g); }
    }
    for (const c of g.crumbs) { c.age += s; c.x += c.vx * s; c.y += c.vy * s; }
    g.crumbs = g.crumbs.filter((c) => c.age < 0.35);

    // The lawn (painted once per size), the leaf, crumbs of the last one, and
    // the caterpillar drawn from its tail. Between two steps every segment
    // glides from where it was to where it is going, so the crawl is smooth
    // at any frame rate while the game still moves cell by cell.
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (!bed.current || bed.current.w !== W || bed.current.dpr !== dpr) bed.current = { w: W, dpr, img: drawBed(W, cs, dpr) };
    ctx.drawImage(bed.current.img, 0, 0, W, W);
    drawLeaf(ctx, (g.leaf[0] + 0.5) * cs, (g.leaf[1] + 0.5) * cs, cs * (g.gold > 0 ? 0.6 : 0.48), g.gold > 0, g.t);
    for (const c of g.crumbs) {
      ctx.fillStyle = c.gold ? `rgb(251 191 36 / ${1 - c.age / 0.35})` : `rgb(47 168 79 / ${1 - c.age / 0.35})`;
      ctx.fillRect(c.x - 2, c.y - 2, 4, 4);
    }
    const k = g.mode === "play" ? Math.min(1, g.acc / g.every) : 1;
    const at = (i) => {
      const [x, y] = g.body[i];
      const [px, py] = g.prev[i] ?? g.body[i];
      return [(px + (x - px) * k + 0.5) * cs, (py + (y - py) * k + 0.5) * cs];
    };
    ctx.lineWidth = Math.max(1, cs * 0.07);
    ctx.strokeStyle = "#2c5a1a";
    for (let i = g.body.length - 1; i >= 1; i -= 1) {
      const [cx, cy] = at(i);
      const r = cs * (0.47 + Math.sin(g.t * 8 - i * 0.9) * 0.035) * (i === g.body.length - 1 ? 0.82 : 1);
      ctx.fillStyle = i % 2 ? "#9bd83c" : "#b5e85a";
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "rgb(255 255 255 / 0.35)";
      ctx.beginPath();
      ctx.arc(cx - r * 0.3, cy - r * 0.32, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f6b93b";
      ctx.beginPath();
      ctx.arc(cx + r * 0.25, cy + r * 0.2, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
    // The head: rounder, two antennae, eyes that look where it is going,
    // rosy cheeks; dizzy after a crash.
    const [hx, hy] = at(0);
    const [dx, dy] = g.dir;
    const hr = cs * 0.58;
    ctx.strokeStyle = "#2c5a1a";
    ctx.lineWidth = Math.max(1, cs * 0.07);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(hx + dx * hr * 0.4 + dy * side * hr * 0.3, hy + dy * hr * 0.4 + dx * side * hr * 0.3);
      ctx.quadraticCurveTo(hx + dx * hr * 1.2 + dy * side * hr * 0.4, hy + dy * hr * 1.2 + dx * side * hr * 0.4, hx + dx * hr * 1.25 + dy * side * hr * 0.8, hy + dy * hr * 1.25 + dx * side * hr * 0.8);
      ctx.stroke();
      ctx.fillStyle = "#f05a7e";
      ctx.beginPath();
      ctx.arc(hx + dx * hr * 1.25 + dy * side * hr * 0.8, hy + dy * hr * 1.25 + dx * side * hr * 0.8, hr * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#7cc82f";
    ctx.beginPath();
    ctx.arc(hx, hy, hr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    const dizzy = g.mode === "over";
    for (const side of [-1, 1]) {
      const ex = hx + dx * hr * 0.35 + dy * side * hr * 0.4, ey = hy + dy * hr * 0.35 + dx * side * hr * 0.4;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex, ey, hr * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#1b2a10";
      ctx.lineWidth = Math.max(1, cs * 0.05);
      if (dizzy) {
        ctx.beginPath();
        ctx.moveTo(ex - hr * 0.15, ey - hr * 0.15); ctx.lineTo(ex + hr * 0.15, ey + hr * 0.15);
        ctx.moveTo(ex + hr * 0.15, ey - hr * 0.15); ctx.lineTo(ex - hr * 0.15, ey + hr * 0.15);
        ctx.stroke();
      } else {
        ctx.fillStyle = "#1b2a10";
        ctx.beginPath();
        ctx.arc(ex + dx * hr * 0.1, ey + dy * hr * 0.1, hr * 0.14, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "rgb(240 90 126 / 0.45)";
      ctx.beginPath();
      ctx.arc(hx - dx * hr * 0.1 + dy * side * hr * 0.62, hy - dy * hr * 0.1 + dx * side * hr * 0.62, hr * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
    // A crash: the lawn flashes red for a moment.
    const f = 1 - (g.t - g.hurt) / 0.35;
    if (f > 0) {
      ctx.fillStyle = `rgb(255 80 60 / ${0.35 * f})`;
      ctx.fillRect(0, 0, W, W);
    }
  }, { running: !resting });

  const steerRef = useRef(steer);
  steerRef.current = steer;
  useEffect(() => {
    const onKey = (e) => {
      if (DIR[e.key]) { e.preventDefault(); steerRef.current(DIR[e.key]); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // In the chat a vertical swipe is the timeline's, so the row steers with two
  // buttons. Only the full view reads swipes.
  const from = useRef(null);
  const down = (e) => { from.current = { x: e.clientX, y: e.clientY }; };
  const up = (e) => {
    const s = from.current;
    from.current = null;
    if (!s) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) { start(); return; }
    steer(Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]);
  };

  // In the row only a tap counts: a finger that travelled was going somewhere else.
  const tapped = (e) => {
    const s = from.current;
    from.current = null;
    if (s && Math.max(Math.abs(e.clientX - s.x), Math.abs(e.clientY - s.y)) >= SWIPE_PX) return;
    start();
  };

  const leader = board.leader;
  const g = game.current;
  const swipes = where === "expanded";
  const mine = board.mine?.best;
  return (
    <Scene theme="field" bg="linear-gradient(180deg, #2d6b34 0%, #1f4f27 100%)">
      <Stack>
        <Row between>
          <Text variant="title" truncate>{w.title}</Text>
          <span ref={chip} className="s-chip" style={{ flex: "none" }}>{w.leaves} {score}</span>
        </Row>
        <Square>
          <div
            ref={stage}
            onClick={swipes ? undefined : tapped}
            onPointerDown={down}
            onPointerUp={swipes ? up : undefined}
            onPointerCancel={() => { from.current = null; }}
            style={{ position: "relative", width: "100%", height: "100%", borderRadius: 12, overflow: "hidden", padding: 4, boxSizing: "border-box", background: "repeating-linear-gradient(90deg, #c99a5e 0 7px, #9c6b37 7px 9px)", boxShadow: "0 3px 0 #5b3a1c", touchAction: swipes ? "none" : "auto" }}
          >
            <canvas ref={canvas} role="img" aria-label={w.garden(g.body[0][0], g.body[0][1], g.leaf[0], g.leaf[1])} style={{ width: "100%", height: "100%", display: "block", borderRadius: 8 }} />
            {mode === "ready" && (
              <div style={{ position: "absolute", top: "12%", left: 0, right: 0, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
                <span style={{ padding: "4px 12px", borderRadius: 999, background: "rgb(20 60 25 / 0.82)", color: "#ffffff", fontWeight: 800, fontSize: "clamp(13px, 4.6cqmin, 18px)" }}>{w.ready}</span>
              </div>
            )}
            {mode === "over" && (
              <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "rgb(20 50 20 / 0.35)" }}>
                <div ref={arrive} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, maxWidth: "86%", padding: "12px 16px", borderRadius: 18, background: "rgb(24 58 28 / 0.96)", color: "#ffffff", textAlign: "center", boxShadow: "0 10px 24px rgb(0 0 0 / 0.35), 0 0 0 3px #9bd83c" }}>
                  <div style={{ fontSize: "clamp(12px, 4.2cqmin, 16px)", fontWeight: 700, color: "#cfeaa6" }}>{w[g.why] ?? ""}</div>
                  <div style={{ fontWeight: 900, fontSize: "clamp(17px, 7cqmin, 28px)", lineHeight: 1.1 }}>{w.over(score)}</div>
                  {(failed || record || mine) && <div style={{ fontSize: "clamp(12px, 4.2cqmin, 16px)", fontWeight: 800, color: record && !failed ? "#ffd84d" : "#cfeaa6" }}>{failed ? unsaved(w) : record ? w.record : w.mine(mine)}</div>}
                  <Button onPress={again}>{w.again}</Button>
                </div>
              </div>
            )}
          </div>
        </Square>
        <Only in="row">
          <Row gap={8}>
            <div style={{ flex: 1, display: "grid" }}><Button variant="secondary" disabled={mode === "over"} onPress={() => turn("left")}><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Turn side="left" />{w.left}</span></Button></div>
            <div style={{ flex: 1, display: "grid" }}><Button variant="secondary" disabled={mode === "over"} onPress={() => turn("right")}><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>{w.right}<Turn side="right" /></span></Button></div>
          </Row>
        </Only>
        <Only in="expanded">
          <Row gap={6}>
            {[["left", "ArrowLeft", "M15 6 L9 12 L15 18"], ["up", "ArrowUp", "M6 15 L12 9 L18 15"], ["down", "ArrowDown", "M6 9 L12 15 L18 9"], ["right", "ArrowRight", "M9 6 L15 12 L9 18"]].map(([name, k, d]) => (
              <div key={k} style={{ flex: 1, minWidth: 0, display: "grid" }}>
                <Button variant="secondary" disabled={mode === "over"} onPress={() => steer(DIR[k])}>
                  <span role="img" aria-label={w[name]} style={{ display: "inline-flex" }}><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
                </Button>
              </div>
            ))}
          </Row>
          <Meta>{leader ? w.leader(leader.name.split(" ")[0], leader.best) : w.hint}</Meta>
          <Leaderboard entries={board.entries} me={Spiral.viewer} max={3} expandedMax={5} />
        </Only>
      </Stack>
    </Scene>
  );
}
