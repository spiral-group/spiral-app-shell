import { useEffect, useRef, useState } from "react";
import { Spiral, useFrame, useSound, useHaptic, useLeaderboard, useRoomMembers, useViewport } from "@spiral/sdk";
import { fitCanvas } from "@spiral/play";
import { Scene, Stack, Row, Text, Meta, Button, Square, Only, Leaderboard } from "@spiral/ui";

const N = 15;
const SWIPE_PX = 22;
const GOLD_EVERY = 5;
const GOLD_STEPS = 40;

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    title: "Гусінь", leaves: "Листя", best: "Рекорд", ready: "Торкніться, щоб повзти", over: (n) => `Кінець · ${n}`, again: "Ще раз", none: "рекорду ще немає", leader: (n, s) => `Лідер чату: ${n} · ${s}`,
    left: "Ліворуч", right: "Праворуч", up: "Вгору", down: "Вниз", hint: "Золотий листок — за три, але зникає", garden: (hx, hy, lx, ly) => `Сад: голова ${hx}, ${hy}, листок ${lx}, ${ly}`, wall: "Паркан!", self: "Вкусили себе!",
  },
  ru: {
    title: "Гусеница", leaves: "Листья", best: "Рекорд", ready: "Коснитесь, чтобы ползти", over: (n) => `Конец · ${n}`, again: "Ещё раз", none: "рекорда ещё нет", leader: (n, s) => `Лидер чата: ${n} · ${s}`,
    left: "Влево", right: "Вправо", up: "Вверх", down: "Вниз", hint: "Золотой листок — за три, но исчезает", garden: (hx, hy, lx, ly) => `Сад: голова ${hx}, ${hy}, листок ${lx}, ${ly}`, wall: "Забор!", self: "Укусили себя!",
  },
  en: {
    title: "Caterpillar", leaves: "Leaves", best: "Best", ready: "Tap to crawl", over: (n) => `Game over · ${n}`, again: "Again", none: "no record yet", leader: (n, s) => `Chat's best: ${n} · ${s}`,
    left: "Turn left", right: "Turn right", up: "Up", down: "Down", hint: "A gold leaf counts three, but it fades", garden: (hx, hy, lx, ly) => `Garden: head ${hx}, ${hy}, leaf ${lx}, ${ly}`, wall: "The fence!", self: "You bit yourself!",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);

const DIR = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const fresh = () => {
  const body = [[6, 7], [5, 7], [4, 7]];
  return { mode: "ready", body, dir: [1, 0], turns: [], leaf: [10, 7], gold: 0, grow: 0, eaten: 0, score: 0, acc: 0, t: 0, why: "" };
};
const freeCell = (g) => {
  const taken = new Set(g.body.map(([x, y]) => y * N + x));
  const free = Array.from({ length: N * N }, (_, i) => i).filter((i) => !taken.has(i));
  const at = free[Math.floor(Math.random() * free.length)] ?? 0;
  return [at % N, Math.floor(at / N)];
};

const drawLeaf = (ctx, x, y, r, gold) => {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.6);
  ctx.fillStyle = gold ? "#facc15" : "#16a34a";
  ctx.beginPath();
  ctx.moveTo(-r, 0);
  ctx.quadraticCurveTo(0, -r * 1.1, r, 0);
  ctx.quadraticCurveTo(0, r * 1.1, -r, 0);
  ctx.fill();
  ctx.strokeStyle = gold ? "#a16207" : "#bbf7d0";
  ctx.lineWidth = Math.max(1, r * 0.12);
  ctx.beginPath();
  ctx.moveTo(-r * 0.8, 0);
  ctx.lineTo(r * 0.8, 0);
  ctx.stroke();
  ctx.restore();
};

// The furrows run with the grid's rows, so a turn can still be judged by eye.
const drawBed = (ctx, W, cs) => {
  ctx.fillStyle = "#7c5a3c";
  ctx.fillRect(0, 0, W, W);
  for (let y = 0; y < N; y += 1) {
    ctx.fillStyle = "#6b4a2f";
    ctx.fillRect(0, (y + 0.72) * cs, W, cs * 0.28);
    ctx.fillStyle = "#8f6c4a";
    ctx.fillRect(0, (y + 0.1) * cs, W, cs * 0.12);
  }
  ctx.fillStyle = "#a58a6b";
  for (let i = 0; i < N * 2; i += 1) {
    ctx.beginPath();
    ctx.ellipse(((i * 37) % (N * 5)) * cs / 5, ((i * 23 + 7) % (N * 5)) * cs / 5, cs * 0.13, cs * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
  }
};

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const board = useLeaderboard();
  const members = useRoomMembers();
  const { mode: where } = useViewport();
  const sound = useSound();
  const haptic = useHaptic();
  const canvas = useRef(null);
  const game = useRef(fresh());
  const [score, setScore] = useState(0);
  const [mode, setMode] = useState("ready");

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
    setMode("over");
    sound("lose");
    haptic("warning");
    if (g.score > 0) board.submit(g.score);
  };
  const crawl = (g) => {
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
    g.t += dt / 1000;
    if (g.mode === "play") {
      g.acc += dt;
      const every = Math.max(95, 210 - g.score * 4);
      if (g.acc >= every) { g.acc -= every; crawl(g); }
    }

    // A dug bed: raked rows of earth, a pebble here and there, a fence for an
    // edge, and the caterpillar drawn from its tail, each round segment
    // breathing a little after the last.
    drawBed(ctx, W, cs);
    drawLeaf(ctx, (g.leaf[0] + 0.5) * cs, (g.leaf[1] + 0.5) * cs, cs * (g.gold > 0 ? 0.62 : 0.5), g.gold > 0);
    for (let i = g.body.length - 1; i >= 0; i -= 1) {
      const [x, y] = g.body[i];
      const r = cs * (i === 0 ? 0.56 : 0.46 + Math.sin(g.t * 8 - i * 0.9) * 0.04);
      ctx.fillStyle = i === 0 ? "#f97316" : i % 2 ? "#fb7185" : "#fda4af";
      ctx.beginPath();
      ctx.arc((x + 0.5) * cs, (y + 0.5) * cs, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#7f1d1d";
      ctx.lineWidth = Math.max(1, cs * 0.06);
      ctx.stroke();
    }
    const [hx, hy] = g.body[0];
    const [dx, dy] = g.dir;
    const cx = (hx + 0.5) * cs, cy = (hy + 0.5) * cs;
    for (const side of [-1, 1]) {
      const ex = cx + dx * cs * 0.2 + dy * side * cs * 0.22, ey = cy + dy * cs * 0.2 + dx * side * cs * 0.22;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex, ey, cs * 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#111827";
      ctx.beginPath();
      ctx.arc(ex + dx * cs * 0.05, ey + dy * cs * 0.05, cs * 0.07, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#7f1d1d";
      ctx.beginPath();
      ctx.moveTo(cx + dx * cs * 0.4 + dy * side * cs * 0.15, cy + dy * cs * 0.4 + dx * side * cs * 0.15);
      ctx.lineTo(cx + dx * cs * 0.8 + dy * side * cs * 0.35, cy + dy * cs * 0.8 + dx * side * cs * 0.35);
      ctx.stroke();
    }
  }, { running: mode !== "over" });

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
  return (
    <Scene theme="field">
      <Stack>
        <Row between>
          <Text variant="title" truncate>{w.title}</Text>
          <span className="s-chip" style={{ marginRight: 34, flex: "none" }}>{w.leaves} {score}</span>
        </Row>
        <Square>
          <div
            onClick={swipes ? undefined : tapped}
            onPointerDown={down}
            onPointerUp={swipes ? up : undefined}
            onPointerCancel={() => { from.current = null; }}
            style={{ position: "relative", width: "100%", height: "100%", borderRadius: 10, overflow: "hidden", boxShadow: "0 0 0 3px #78350f", touchAction: swipes ? "none" : "auto" }}
          >
            <canvas ref={canvas} role="img" aria-label={w.garden(g.body[0][0], g.body[0][1], g.leaf[0], g.leaf[1])} style={{ width: "100%", height: "100%", display: "block" }} />
            {mode !== "play" && (
              <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, background: mode === "over" ? "rgb(20 83 45 / 0.72)" : "transparent", pointerEvents: mode === "over" ? "auto" : "none" }}>
                <div className="s-hud" style={{ fontSize: "clamp(15px, 7cqmin, 26px)", textAlign: "center" }}>{mode === "over" ? `${w[g.why] ?? ""} ${w.over(score)}` : w.ready}</div>
                {mode === "over" && <Button onPress={again}>{w.again}</Button>}
              </div>
            )}
          </div>
        </Square>
        <Only in="row">
          <Row gap={8}>
            <div style={{ flex: 1, display: "grid" }}><Button variant="secondary" disabled={mode === "over"} onPress={() => turn("left")}>↶ {w.left}</Button></div>
            <div style={{ flex: 1, display: "grid" }}><Button variant="secondary" disabled={mode === "over"} onPress={() => turn("right")}>{w.right} ↷</Button></div>
          </Row>
        </Only>
        <Only in="expanded">
          <Row gap={6}>
            {[["left", "ArrowLeft", "←"], ["up", "ArrowUp", "↑"], ["down", "ArrowDown", "↓"], ["right", "ArrowRight", "→"]].map(([name, k, mark]) => (
              <div key={k} style={{ flex: 1, minWidth: 0, display: "grid" }}>
                <Button variant="secondary" disabled={mode === "over"} onPress={() => steer(DIR[k])}><span role="img" aria-label={w[name]}>{mark}</span></Button>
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
