import { useEffect, useRef, useState } from "react";
import { Spiral, useLeaderboard, useViewport, useExpand, useSound, useHaptic } from "@spiral/sdk";
import { animate, burst } from "@spiral/play";
import { Scene, Stack, Row, Text, Meta, Button, Square, Leaderboard, Only } from "@spiral/ui";

const N = 4;
const SWIPE_PX = 24;
const STAR = 7; // the goal: from dust, a star of your own

// The post's own words, in the language of whoever is looking at it. A body
// is known by its look on the board and by its name to VoiceOver.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    title: "Зоряне злиття", mass: "Маса", best: "Рекорд", hint: "Зсувайте однакове — воно зліпиться", play: "Грати", goal: "Мета: запалити зорю", lit: "Зоря горить! Грайте далі", over: "Місця в космосі більше немає", again: "Новий космос",
    bodies: ["пил", "камінь", "супутник", "крижаний світ", "живий світ", "світ із кільцями", "гігант", "зоря", "нова", "галактика"],
    move: { up: "Вгору", down: "Вниз", left: "Ліворуч", right: "Праворуч" }, board: (cells) => `Космос: ${cells}`, none: "порожньо", leader: (n, s) => `Лідер чату: ${n} · ${s}`, ladder: "Від пилу до зорі", record: "Новий рекорд!", gained: (n) => `Маса ${n}`,
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    title: "Звёздное слияние", mass: "Масса", best: "Рекорд", hint: "Сдвигайте одинаковое — оно слепится", play: "Играть", goal: "Цель: зажечь звезду", lit: "Звезда горит! Играйте дальше", over: "Места в космосе больше нет", again: "Новый космос",
    bodies: ["пыль", "камень", "спутник", "ледяной мир", "живой мир", "мир с кольцами", "гигант", "звезда", "новая", "галактика"],
    move: { up: "Вверх", down: "Вниз", left: "Влево", right: "Вправо" }, board: (cells) => `Космос: ${cells}`, none: "пусто", leader: (n, s) => `Лидер чата: ${n} · ${s}`, ladder: "От пыли до звезды", record: "Новый рекорд!", gained: (n) => `Масса ${n}`,
  },
  en: {
    failed: "Couldn't save that — try again",
    title: "Star merge", mass: "Mass", best: "Best", hint: "Slide alike together and they stick", play: "Play", goal: "Goal: light a star", lit: "The star is lit! Keep going", over: "No room left in space", again: "New space",
    bodies: ["dust", "rock", "moon", "ice world", "living world", "ringed world", "giant", "star", "nova", "galaxy"],
    move: { up: "Up", down: "Down", left: "Left", right: "Right" }, board: (cells) => `Space: ${cells}`, none: "empty", leader: (n, s) => `Chat's best: ${n} · ${s}`, ladder: "From dust to a star", record: "New record!", gained: (n) => `Mass ${n}`,
  },
};

const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);

// Each body: how much of its place it fills, what it is made of, and its
// shape — dust is a few grains, a rock is lumpy, a world has its seas.
const crater = (x, y, r, c = "rgb(0 0 0 / 0.22)") => `radial-gradient(circle at ${x}% ${y}%, ${c} 0 ${r}%, transparent ${r + 2}%)`;
const BODIES = [
  { size: 34, shape: "50%", flat: true, paint: [crater(30, 40, 14, "#cbd5e1"), crater(66, 30, 11, "#94a3b8"), crater(56, 70, 13, "#e2e8f0"), crater(24, 74, 8, "#a8b3c4")].join(", ") },
  { size: 44, shape: "46% 54% 40% 60% / 55% 42% 58% 45%", paint: [crater(36, 38, 9), crater(64, 62, 7), "radial-gradient(circle at 35% 30%, #d6cfc7, #7a6a5c 70%, #4a3f36)"].join(", ") },
  { size: 52, paint: [crater(32, 36, 10), crater(62, 30, 6), crater(58, 66, 12), "radial-gradient(circle at 35% 30%, #ffffff, #b8c2d1 55%, #6b7689)"].join(", ") },
  { size: 60, paint: ["radial-gradient(ellipse 60% 22% at 50% 4%, #ffffff 0 70%, transparent 74%)", "radial-gradient(ellipse 50% 18% at 50% 98%, #f0fdff 0 70%, transparent 74%)", "radial-gradient(circle at 35% 30%, #e0fbff, #38c9e8 45%, #0b6f8f)"].join(", ") },
  { size: 66, paint: [crater(34, 40, 16, "#3fbf5f"), crater(66, 62, 13, "#2fa24f"), crater(60, 26, 8, "#5ccf6f"), "radial-gradient(circle at 35% 30%, #b9e3ff, #2f7fe0 50%, #183f9c)"].join(", "), glow: "rgb(120 190 255 / 0.55)", soft: true },
  { size: 58, paint: "linear-gradient(160deg, #fff1c9 0%, #e8a33c 45%, #a25d14 100%)", ring: true },
  { size: 80, paint: [crater(64, 62, 9, "#c2412d"), "repeating-linear-gradient(172deg, #fbc7a4 0 11%, #e07a52 11% 19%, #f6a77d 19% 30%, #c95a3a 30% 36%)"].join(", ") },
  { size: 80, paint: "radial-gradient(circle, #ffffff 0%, #fff3b0 30%, #fbbf24 62%, #f59e0b)", glow: "#fbbf24" },
  { size: 88, paint: "radial-gradient(circle, #ffffff, #d9ccff 40%, #8b5cf6 70%, #5b21b6)", glow: "#a78bfa" },
  { size: 96, paint: "conic-gradient(from 20deg, #f0abfc, #1e1b4b, #93c5fd, #1e1b4b, #f0abfc)", glow: "#f0abfc" },
];
const bodyOf = (level) => BODIES[Math.min(level, BODIES.length - 1)];

const CSS = `
.sm-place { position: absolute; width: 25%; height: 25%; display: flex; align-items: center; justify-content: center; transition: transform 110ms ease-out; will-change: transform; }
.sm-body { position: relative; border-radius: 50%; }
.sm-ring { position: absolute; left: -38%; right: -38%; top: 36%; bottom: 36%; border-radius: 50%; border: 3px solid rgb(253 230 138 / 0.9); box-shadow: 0 0 0 2px rgb(217 119 6 / 0.45); transform: rotate(-18deg); }
.sm-ring--back { clip-path: inset(0 0 50% 0); z-index: -1; }
.sm-ring--front { clip-path: inset(50% 0 0 0); }
.sm-orbit { width: 72%; height: 72%; border-radius: 50%; border: 1px dashed rgb(255 255 255 / 0.12); }
.sm-flash { position: absolute; inset: 8%; border-radius: 50%; border: 2px solid #ffffff; opacity: 0; pointer-events: none; }
@media (prefers-reduced-motion: reduce) { .sm-place { transition: none; } }
`;

// The board's own sky: far stars as dots of light, a wisp of nebula.
const SKY = [
  "radial-gradient(1px 1px at 12% 18%, #ffffff, transparent)",
  "radial-gradient(1px 1px at 38% 72%, #ffffff, transparent)",
  "radial-gradient(1.5px 1.5px at 64% 34%, #e0e7ff, transparent)",
  "radial-gradient(1px 1px at 82% 82%, #ffffff, transparent)",
  "radial-gradient(1px 1px at 90% 12%, #c7d2fe, transparent)",
  "radial-gradient(1.5px 1.5px at 22% 52%, #fef3c7, transparent)",
  "radial-gradient(1px 1px at 52% 90%, #ffffff, transparent)",
  "radial-gradient(60% 40% at 70% 30%, rgb(167 139 250 / 0.16), transparent)",
  "radial-gradient(50% 45% at 20% 80%, rgb(56 189 248 / 0.12), transparent)",
  "rgb(6 5 20 / 0.55)",
].join(", ");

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

// A body appears with a spring: a new one from nothing, a merged one from a
// squeeze — the ref runs as it mounts, so it is never seen still first.
// Its own style is its rest; nothing is committed at the end.
const born = (el) => {
  if (el) animate(el, [{ transform: "scale(0.2)", opacity: 0 }, { transform: "none", opacity: 1 }], { easing: { stiffness: 520, damping: 22 }, fill: "none" });
};
const merged = (el) => {
  if (el) animate(el, [{ transform: "scale(0.7)" }, { transform: "none" }], { easing: { stiffness: 600, damping: 14 }, fill: "none" });
};
// The ring of light where two met.
const flash = (el) => {
  if (el) animate(el, [{ transform: "scale(0.6)", opacity: 0.9 }, { transform: "scale(1.5)", opacity: 0 }], { duration: 420, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "none" });
};

const Body = ({ level, size, pop }) => {
  const look = bodyOf(level);
  const shadow = look.glow ? `0 0 16px 4px ${look.glow}${look.soft ? ", inset -4px -5px 8px rgb(0 0 0 / 0.35)" : ""}` : look.flat ? "none" : "inset -4px -5px 8px rgb(0 0 0 / 0.38)";
  return (
    <div
      ref={pop === "new" ? born : pop === "merged" ? merged : undefined}
      className="sm-body"
      style={{ width: size ?? `${look.size}%`, height: size ?? `${look.size}%`, background: look.paint, borderRadius: look.shape ?? "50%", boxShadow: shadow }}
    >
      {look.ring && <><div className="sm-ring sm-ring--back" /><div className="sm-ring sm-ring--front" /></>}
      {pop === "merged" && <div ref={flash} className="sm-flash" />}
    </div>
  );
};

// The result card arrives on a spring as it mounts.
const arrive = (el) => {
  if (el) animate(el, [{ transform: "translateY(24px) scale(0.88)", opacity: 0 }, { transform: "none", opacity: 1 }], { easing: { stiffness: 380, damping: 20 }, fill: "none" });
};

// On the game-over card «…try again» would read as «play again»: the card
// says only that the score was not saved.
const unsaved = (w) => w.failed.split(" — ")[0];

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
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };
  const [lit, setLit] = useState(false);
  const [record, setRecord] = useState(false);
  const space = useRef(null);
  const weigh = useRef(null);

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
      const mine = board.mine?.best;
      setRecord(total > 0 && (mine === undefined || total > mine));
      setOver(true);
      sound("lose");
      haptic("warning");
      wrote(board.submit(total));
    }
  };

  // Started afresh mid-game, the mass so far still counts.
  const restart = () => {
    const now = game.current;
    setFailed(false);
    if (!now.over && now.mass > 0) wrote(board.submit(now.mass));
    setBodies(opening());
    setGone([]);
    setMass(0);
    setOver(false);
    setLit(false);
    setRecord(false);
    sound("pop");
    haptic("medium");
  };

  // Mass gained: the number jumps. A record at the end throws confetti.
  useEffect(() => {
    if (mass > 0) animate(weigh.current, [{ transform: "scale(1.25)" }, { transform: "none" }], { easing: { stiffness: 560, damping: 18 }, fill: "none" });
  }, [mass]);
  useEffect(() => {
    if (over && record) burst(space.current, { from: [0.5, 0.45], count: 34, colors: ["#fbbf24", "#a78bfa", "#93c5fd", "#ffffff", "#f0abfc"] });
  }, [over]);
  // The star is lit: a burst of its own light.
  useEffect(() => {
    if (lit) burst(space.current, { from: [0.5, 0.5], count: 22, colors: ["#fff3b0", "#fbbf24", "#ffffff"] });
  }, [lit]);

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
      <Body key={t.merged ? `m${t.level}` : "still"} level={t.level} pop={t.fresh ? "new" : t.merged ? "merged" : undefined} />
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
    <Scene theme="night" bg="radial-gradient(120% 70% at 85% 0%, #3d1f74 0%, rgb(61 31 116 / 0) 62%), radial-gradient(90% 60% at 0% 100%, #123d63 0%, rgb(18 61 99 / 0) 62%), #0c0a22">
      <style>{CSS}</style>
      <Stack>
        <Row between>
          <Text variant="title" truncate>{w.title}</Text>
          <Row gap={6} style={{ flex: "none" }}>
            <span ref={weigh} className="s-chip" style={{ display: "inline-flex" }}>{w.mass} {mass}</span>
            <Only in="expanded"><span className="s-chip">{w.best} {best}</span></Only>
          </Row>
        </Row>
        <Square large>
          <div
            role="img"
            aria-label={w.board(reading || w.none)}
            ref={space}
            className="sm-space"
            onPointerDown={down}
            onPointerUp={up}
            onPointerCancel={() => { from.current = null; }}
            style={{ position: "absolute", inset: 0, borderRadius: 18, background: SKY, boxShadow: "inset 0 0 0 1px rgb(255 255 255 / 0.08), inset 0 0 40px rgb(0 0 0 / 0.45)", touchAction: mode === "row" ? undefined : "none", overflow: "hidden" }}
          >
            {Array.from({ length: N * N }, (_, i) => (
              <div key={i} className="sm-place" style={{ transform: `translate(${(i % N) * 100}%, ${Math.floor(i / N) * 100}%)` }}>
                <div className="sm-orbit" />
              </div>
            ))}
            {gone.map((t) => place(t, true))}
            {bodies.map((t) => place(t, false))}
            {over && (
              <div style={{ position: "absolute", inset: 0, zIndex: 2, display: "grid", placeItems: "center", background: "rgb(12 10 34 / 0.55)" }}>
                <div ref={arrive} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, maxWidth: "86%", padding: "14px 16px", borderRadius: 18, background: "rgb(26 22 64 / 0.96)", boxShadow: "0 12px 28px rgb(0 0 0 / 0.45), 0 0 0 2px #a78bfa", textAlign: "center" }}>
                  <Text variant="title" align="center">{w.over}</Text>
                  <Meta align="center">{failed ? unsaved(w) : record ? w.record : w.gained(mass)}</Meta>
                  <Button onPress={restart}>{w.again}</Button>
                </div>
              </div>
            )}
          </div>
        </Square>
        <Only in="row">
          <Row between>
            <Meta truncate>{failed ? w.failed : lit ? w.lit : leader ? w.leader(leader.name.split(" ")[0], leader.best) : w.goal}</Meta>
            {!over && <Button onPress={open}>{w.play}</Button>}
          </Row>
        </Only>
        <Only in="expanded">
          <Meta>{failed ? w.failed : lit ? w.lit : mass ? w.goal : w.hint}</Meta>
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
