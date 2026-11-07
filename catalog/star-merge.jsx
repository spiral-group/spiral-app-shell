import { useEffect, useRef, useState } from "react";
import { Spiral, useLeaderboard, useViewport, useExpand, useSound, useHaptic } from "@spiral/sdk";
import { Scene, Stack, Row, Text, Meta, Button, Square, Leaderboard, Only } from "@spiral/ui";

const N = 4;
const SWIPE_PX = 24;
const STAR = 7; // the goal: from dust, a star of your own

// The post's own words, in the language of whoever is looking at it. A body
// is known by its look on the board and by its name to VoiceOver.
const WORDS = {
  uk: {
    title: "Зоряне злиття", mass: "Маса", best: "Рекорд", hint: "Зсувайте однакове — воно зліпиться", play: "Грати", goal: "Мета: запалити зорю", lit: "Зоря горить! Грайте далі", over: "Місця в космосі більше немає", again: "Новий космос",
    bodies: ["пил", "камінь", "супутник", "крижаний світ", "живий світ", "світ із кільцями", "гігант", "зоря", "нова", "галактика"],
    move: { up: "Вгору", down: "Вниз", left: "Ліворуч", right: "Праворуч" }, board: (cells) => `Космос: ${cells}`, none: "порожньо", leader: (n, s) => `Лідер чату: ${n} · ${s}`, ladder: "Від пилу до зорі",
  },
  ru: {
    title: "Звёздное слияние", mass: "Масса", best: "Рекорд", hint: "Сдвигайте одинаковое — оно слепится", play: "Играть", goal: "Цель: зажечь звезду", lit: "Звезда горит! Играйте дальше", over: "Места в космосе больше нет", again: "Новый космос",
    bodies: ["пыль", "камень", "спутник", "ледяной мир", "живой мир", "мир с кольцами", "гигант", "звезда", "новая", "галактика"],
    move: { up: "Вверх", down: "Вниз", left: "Влево", right: "Вправо" }, board: (cells) => `Космос: ${cells}`, none: "пусто", leader: (n, s) => `Лидер чата: ${n} · ${s}`, ladder: "От пыли до звезды",
  },
  en: {
    title: "Star merge", mass: "Mass", best: "Best", hint: "Slide alike together and they stick", play: "Play", goal: "Goal: light a star", lit: "The star is lit! Keep going", over: "No room left in space", again: "New space",
    bodies: ["dust", "rock", "moon", "ice world", "living world", "ringed world", "giant", "star", "nova", "galaxy"],
    move: { up: "Up", down: "Down", left: "Left", right: "Right" }, board: (cells) => `Space: ${cells}`, none: "empty", leader: (n, s) => `Chat's best: ${n} · ${s}`, ladder: "From dust to a star",
  },
};

const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);

// Each body: how much of its place it fills, and what it is made of.
const BODIES = [
  { size: 30, paint: "radial-gradient(circle at 35% 30%, #e2e8f0, #64748b)" },
  { size: 42, paint: "radial-gradient(circle at 35% 30%, #d6d3d1, #57534e 75%)" },
  { size: 52, paint: "radial-gradient(circle at 35% 30%, #f8fafc, #94a3b8 70%)" },
  { size: 60, paint: "radial-gradient(circle at 35% 30%, #cffafe, #22d3ee 45%, #0e7490)" },
  { size: 66, paint: "radial-gradient(circle at 30% 30%, #bbf7d0, #22c55e 30%, #1d4ed8 70%)" },
  { size: 62, paint: "radial-gradient(circle at 35% 30%, #fef3c7, #d97706 80%)", ring: true },
  { size: 80, paint: "repeating-linear-gradient(170deg, #fda4af 0 12%, #e11d48 12% 22%, #fb7185 22% 34%)" },
  { size: 84, paint: "radial-gradient(circle, #ffffff, #fde68a 45%, #f59e0b)", glow: "#fbbf24" },
  { size: 90, paint: "radial-gradient(circle, #ffffff, #c4b5fd 50%, #7c3aed)", glow: "#a78bfa" },
  { size: 96, paint: "conic-gradient(from 20deg, #f0abfc, #1e1b4b, #93c5fd, #1e1b4b, #f0abfc)", glow: "#f0abfc" },
];
const bodyOf = (level) => BODIES[Math.min(level, BODIES.length - 1)];

const CSS = `
.sm-place { position: absolute; width: 25%; height: 25%; display: flex; align-items: center; justify-content: center; transition: transform 110ms ease-out; will-change: transform; }
.sm-body { position: relative; border-radius: 50%; }
.sm-ring { position: absolute; left: -32%; right: -32%; top: 38%; bottom: 38%; border-radius: 50%; border: 2px solid #fde68a; transform: rotate(-18deg); }
.sm-orbit { width: 72%; height: 72%; border-radius: 50%; border: 1px dashed rgb(255 255 255 / 0.14); }
@media (prefers-reduced-motion: reduce) { .sm-place { transition: none; } }
`;

let nextId = 1;
const spawn = (bodies) => {
  const taken = new Set(bodies.map((t) => t.r * N + t.c));
  const free = Array.from({ length: N * N }, (_, i) => i).filter((i) => !taken.has(i));
  if (free.length === 0) return bodies;
  const at = free[Math.floor(Math.random() * free.length)];
  return [...bodies, { id: nextId++, level: Math.random() < 0.9 ? 0 : 1, r: Math.floor(at / N), c: at % N, fresh: true }];
};
const opening = () => spawn(spawn([]));

// One move. Each line is walked from the side it slides to; a body takes in
// the one behind it only once per move. `gone` are those taken in: they stay
// a moment longer, so the two are seen to meet. Heavier bodies are worth more.
const slide = (bodies, dir) => {
  const across = dir === "left" || dir === "right";
  const far = dir === "right" || dir === "down";
  const out = [];
  const gone = [];
  let gained = 0;
  let moved = false;
  for (let line = 0; line < N; line += 1) {
    const row = bodies
      .filter((t) => (across ? t.r : t.c) === line)
      .sort((a, b) => (across ? a.c - b.c : a.r - b.r) * (far ? -1 : 1));
    let slot = 0;
    let last = null;
    for (const t of row) {
      if (last && last.level === t.level && !last.merged) {
        last.level += 1;
        last.merged = true;
        gained += (last.level + 1) * (last.level + 1);
        gone.push({ ...t, r: last.r, c: last.c, fresh: false });
        moved = true;
        continue;
      }
      const at = far ? N - 1 - slot : slot;
      const placed = { ...t, r: across ? line : at, c: across ? at : line, merged: false, fresh: false };
      if (placed.r !== t.r || placed.c !== t.c) moved = true;
      out.push(placed);
      last = placed;
      slot += 1;
    }
  }
  return { bodies: out, gone, gained, moved };
};
const stuck = (bodies) => bodies.length === N * N && ["left", "right", "up", "down"].every((d) => !slide(bodies, d).moved);

const Body = ({ level, size, pop }) => {
  const look = bodyOf(level);
  return (
    <div
      className={`sm-body${pop ? " s-pop" : ""}`}
      style={{ width: size ?? `${look.size}%`, height: size ?? `${look.size}%`, background: look.paint, boxShadow: look.glow ? `0 0 14px 3px ${look.glow}` : "inset -3px -3px 6px rgb(0 0 0 / 0.35)" }}
    >
      {look.ring && <div className="sm-ring" />}
    </div>
  );
};

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const board = useLeaderboard();
  const { mode } = useViewport();
  const expand = useExpand();
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const [bodies, setBodies] = useState(opening);
  const [gone, setGone] = useState([]);
  const [mass, setMass] = useState(0);
  const [over, setOver] = useState(false);
  const [lit, setLit] = useState(false);

  // Handlers read the game through a ref: a key held down or two quick
  // swipes must each see the space the last one left.
  const game = useRef({ bodies, mass, over, lit });
  game.current = { bodies, mass, over, lit };

  const go = (dir) => {
    const now = game.current;
    if (now.over) return;
    const result = slide(now.bodies, dir);
    if (!result.moved) return;
    const next = spawn(result.bodies);
    const total = now.mass + result.gained;
    game.current = { ...now, bodies: next, mass: total };
    setBodies(next);
    setGone(result.gone);
    setMass(total);
    if (result.gained) { sound("pop", 0.6); haptic("light"); } else sound("tick", 0.4);
    if (!now.lit && next.some((t) => t.level >= STAR)) { setLit(true); sound("win"); haptic("success"); }
    if (stuck(next)) {
      setOver(true);
      sound("lose");
      haptic("warning");
      board.submit(total)?.catch?.(() => {});
    }
  };

  // Started afresh mid-game, the mass so far still counts.
  const restart = () => {
    const now = game.current;
    if (!now.over && now.mass > 0) board.submit(now.mass)?.catch?.(() => {});
    setBodies(opening());
    setGone([]);
    setMass(0);
    setOver(false);
    setLit(false);
    sound("pop");
    haptic("medium");
  };

  useEffect(() => {
    if (gone.length === 0) return undefined;
    const t = setTimeout(() => setGone([]), 120);
    return () => clearTimeout(t);
  }, [gone]);

  const moveRef = useRef(go);
  moveRef.current = go;
  useEffect(() => {
    const keys = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
    const onKey = (e) => {
      if (keys[e.key]) { e.preventDefault(); moveRef.current(keys[e.key]); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // A swipe is read where the finger lifts, so a press that goes nowhere is
  // no move. The full view's surface keeps every touch. A row's swipe belongs
  // to the timeline, which would take half of them: there the board is a
  // picture of the game, and a tap on it, or on Play, opens the full view.
  const open = () => { expand().catch(() => {}); };
  const from = useRef(null);
  const down = (e) => { from.current = { x: e.clientX, y: e.clientY }; };
  const up = (e) => {
    const start = from.current;
    from.current = null;
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    const still = Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX;
    if (mode === "row") {
      if (still && !game.current.over) open();
      return;
    }
    if (still) return;
    go(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
  };

  const place = (t, under) => (
    <div key={t.id} className="sm-place" style={{ transform: `translate(${t.c * 100}%, ${t.r * 100}%)`, zIndex: under ? 0 : 1 }}>
      <Body key={t.merged ? `m${t.level}` : "still"} level={t.level} pop={t.fresh || t.merged} />
    </div>
  );

  const nameOf = (level) => w.bodies[Math.min(level, w.bodies.length - 1)];
  const reading = bodies
    .slice()
    .sort((a, b) => a.r - b.r || a.c - b.c)
    .map((t) => nameOf(t.level))
    .join(", ");
  const best = Math.max(mass, board.mine?.best ?? 0);
  const leader = board.leader;
  const top = Math.max(0, ...bodies.map((t) => t.level));

  // Deep space (§ 5.76): faint orbits where a body can sit, and dust that
  // sticks together into moons, worlds and, if you hold on, a star.
  return (
    <Scene theme="night">
      <style>{CSS}</style>
      <Stack>
        <Row between>
          <Text variant="title" truncate>{w.title}</Text>
          <Row gap={6} style={{ flex: "none" }}>
            <span className="s-chip">{w.mass} {mass}</span>
            <Only in="expanded"><span className="s-chip">{w.best} {best}</span></Only>
          </Row>
        </Row>
        <Square large>
          <div
            role="img"
            aria-label={w.board(reading || w.none)}
            className="sm-space"
            onPointerDown={down}
            onPointerUp={up}
            onPointerCancel={() => { from.current = null; }}
            style={{ position: "absolute", inset: 0, borderRadius: 18, background: "rgb(0 0 0 / 0.28)", touchAction: mode === "row" ? undefined : "none", overflow: "hidden" }}
          >
            {Array.from({ length: N * N }, (_, i) => (
              <div key={i} className="sm-place" style={{ transform: `translate(${(i % N) * 100}%, ${Math.floor(i / N) * 100}%)` }}>
                <div className="sm-orbit" />
              </div>
            ))}
            {gone.map((t) => place(t, true))}
            {bodies.map((t) => place(t, false))}
            {over && (
              <div style={{ position: "absolute", inset: 0, zIndex: 2, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, background: "rgb(30 27 75 / 0.86)" }}>
                <Text variant="title" align="center">{w.over}</Text>
                <Button onPress={restart}>{w.again}</Button>
              </div>
            )}
          </div>
        </Square>
        <Only in="row">
          <Row between>
            <Meta truncate>{lit ? w.lit : leader ? w.leader(leader.name.split(" ")[0], leader.best) : w.goal}</Meta>
            {!over && <Button onPress={open}>{w.play}</Button>}
          </Row>
        </Only>
        <Only in="expanded">
          <Meta>{lit ? w.lit : mass ? w.goal : w.hint}</Meta>
          <div role="img" aria-label={w.ladder} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 34 }}>
            {BODIES.slice(0, STAR + 1).map((_, level) => (
              <div key={level} style={{ opacity: level <= top ? 1 : 0.35, display: "flex" }}>
                <Body level={level} size={10 + level * 2.4} />
              </div>
            ))}
          </div>
          <Row gap={6}>
            {["left", "up", "down", "right"].map((d) => (
              <div key={d} style={{ flex: 1, minWidth: 0, display: "grid" }}>
                <Button variant="secondary" disabled={over} onPress={() => go(d)}>
                  <span role="img" aria-label={w.move[d]}>{{ left: "←", up: "↑", down: "↓", right: "→" }[d]}</span>
                </Button>
              </div>
            ))}
          </Row>
          <Leaderboard entries={board.entries} me={me} max={3} expandedMax={5} />
          <Button variant="secondary" onPress={restart}>{w.again}</Button>
        </Only>
      </Stack>
    </Scene>
  );
}
