import { useEffect, useRef, useState } from "react";
import { Spiral, useFrame, useSound, useHaptic, useLeaderboard, useViewport } from "@spiral/sdk";
import { animate, burst } from "@spiral/play";
import { Scene, Stack, Fill, Text, Only, Leaderboard } from "@spiral/ui";

const ROUND = 5; // a round is five tries; the table keeps the average
const HUMAN = 100; // faster than this is a guess, not a reaction

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    title: "Хто швидший", none: "рекорду ще немає", unit: "мс",
    start: "Торкніться, щоб почати", how: `${ROUND} спроб · тисніть, щойно стане зелено`,
    wait: "Чекайте…", go: "Тисніть!", early: "Зарано!", retry: "Торкніться — ще раз",
    next: "Торкніться — далі", average: "Середнє", best: (b) => `ваш рекорд ${b}`, again: "Торкніться — ще раунд", record: "Новий рекорд!",
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    title: "Кто быстрее", none: "рекорда ещё нет", unit: "мс",
    start: "Коснитесь, чтобы начать", how: `${ROUND} попыток · жмите, как только станет зелёным`,
    wait: "Ждите…", go: "Жмите!", early: "Рано!", retry: "Коснитесь — ещё раз",
    next: "Коснитесь — дальше", average: "Среднее", best: (b) => `ваш рекорд ${b}`, again: "Коснитесь — ещё раунд", record: "Новый рекорд!",
  },
  en: {
    failed: "Couldn't save that — try again",
    title: "Who's faster", none: "no record yet", unit: "ms",
    start: "Tap to start", how: `${ROUND} tries · tap the moment it turns green`,
    wait: "Wait…", go: "Tap!", early: "Too soon!", retry: "Tap to try again",
    next: "Tap for the next one", average: "Average", best: (b) => `your best ${b}`, again: "Tap for another round", record: "New record!",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);

// The signal lamp: its glass, its glow, and the console's tint, by mode.
const LAMP = {
  idle: { glass: "radial-gradient(circle at 35% 30%, #fff3c4 0%, #f7b733 38%, #b86b09 100%)", glow: "0 0 0 6px rgb(247 183 51 / 0.18), 0 0 34px rgb(247 183 51 / 0.45)", tint: "#1c1733" },
  wait: { glass: "radial-gradient(circle at 35% 30%, #ffd0c9 0%, #f04438 38%, #8c140c 100%)", glow: "0 0 0 6px rgb(240 68 56 / 0.2), 0 0 40px rgb(240 68 56 / 0.55)", tint: "#2a1222" },
  go: { glass: "radial-gradient(circle at 35% 30%, #e2ffd9 0%, #2fd36b 38%, #0b7a35 100%)", glow: "0 0 0 8px rgb(47 211 107 / 0.25), 0 0 56px rgb(47 211 107 / 0.75)", tint: "#0f3a24" },
  early: { glass: "radial-gradient(circle at 35% 30%, #ffe0c4 0%, #ff8a3d 38%, #9a3a06 100%)", glow: "0 0 0 6px rgb(255 138 61 / 0.2), 0 0 34px rgb(255 138 61 / 0.5)", tint: "#2b1a14" },
};
const lampOf = (mode) => (mode === "wait" ? LAMP.wait : mode === "go" ? LAMP.go : mode === "early" ? LAMP.early : LAMP.idle);

// A small cup for the chat's best — drawn, not an emoji.
const Cup = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: "none" }}>
    <path d="M6 3h12v5a6 6 0 0 1-12 0z" fill="#ffcf3f" />
    <path d="M6 5H3v2a4 4 0 0 0 4 4M18 5h3v2a4 4 0 0 1-4 4" fill="none" stroke="#ffcf3f" strokeWidth="2" />
    <path d="M10 14h4v3h-4z M7 19h10v2H7z" fill="#e8a91c" />
  </svg>
);

// A number arrives on a spring the moment it is put on screen (a ref
// callback runs before the first paint); its own style is its rest.
const pop = (el) => {
  if (el) animate(el, [{ transform: "scale(0.55)", opacity: 0 }, { transform: "none", opacity: 1 }], { easing: { stiffness: 520, damping: 19 }, fill: "none" });
};
const arrive = (el) => {
  if (el) animate(el, [{ transform: "translateY(22px) scale(0.88)", opacity: 0 }, { transform: "none", opacity: 1 }], { easing: { stiffness: 380, damping: 20 }, fill: "none" });
};

// On the game-over card «…try again» would read as «play again»: the card
// says only that the score was not saved.
const unsaved = (w) => w.failed.split(" — ")[0];

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const ms = (n) => `${n} ${w.unit}`;
  // A time's unit is a word, so the card says it in each reader's language.
  const board = useLeaderboard({ better: "lower", format: (n, l) => `${n} ${(WORDS[l] ?? w).unit}` });
  const sound = useSound();
  const haptic = useHaptic();
  const viewport = useViewport();
  const panel = useRef(null);
  const lamp = useRef(null);
  const game = useRef({ mode: "ready", times: [], goAt: 0, start: 0, overAt: 0 });
  const [view, setView] = useState({ mode: "ready", times: [], last: 0, record: false });
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };
  // A new round starts with a clean card.
  useEffect(() => { if (failed && view.mode !== "over") setFailed(false); }, [view.mode]);

  const show = (mode, last = 0, record = false) => {
    game.current.mode = mode;
    setView({ mode, times: game.current.times.slice(), last, record });
  };
  const arm = () => {
    game.current.goAt = performance.now() + 1200 + Math.random() * 2300;
    show("wait");
  };

  // Green is painted from the frame itself, not through a React render, and
  // the clock starts in the same frame — a render's delay is not the player's.
  useFrame(() => {
    const g = game.current;
    if (g.mode !== "wait" || performance.now() < g.goAt) return;
    g.mode = "go";
    if (lamp.current) {
      lamp.current.style.background = LAMP.go.glass;
      lamp.current.style.boxShadow = LAMP.go.glow;
    }
    if (panel.current) panel.current.style.background = LAMP.go.tint;
    g.start = performance.now();
    // Green reaches the glass a refresh after this frame — 17 ms on a 60 Hz
    // phone, 8 ms on a 120 Hz one — so the clock starts then, or the same
    // hand scores worse on the slower screen (§ 5.80).
    requestAnimationFrame(() => { if (g.mode === "go") g.start = performance.now(); });
    setView((v) => ({ ...v, mode: "go" }));
  }, { running: view.mode === "wait" });

  // Too soon: the lamp shakes its head.
  useEffect(() => {
    if (view.mode === "early") animate(lamp.current, [{ transform: "translateX(0)" }, { transform: "translateX(-9px)" }, { transform: "translateX(8px)" }, { transform: "translateX(-5px)" }, { transform: "translateX(3px)" }, { transform: "translateX(0)" }], { duration: 380, easing: "ease-out", fill: "none" });
    if (view.mode === "over" && view.record) burst(panel.current, { from: [0.5, 0.4], count: 34 });
  }, [view.mode, view.times.length]);

  const tap = (e) => {
    const g = game.current;
    const now = performance.now();
    // The touch's own time when the event carries it: a busy frame between
    // the finger and this handler is not the player's either.
    const at = Number.isFinite(e.timeStamp) && Math.abs(now - e.timeStamp) < 1000 ? e.timeStamp : now;
    if (g.mode === "wait" || (g.mode === "go" && at - g.start < HUMAN)) {
      show("early");
      sound("lose");
      haptic("warning");
      return;
    }
    if (g.mode === "go") {
      const t = Math.round(at - g.start);
      g.times.push(t);
      if (g.times.length < ROUND) {
        show("hit", t);
        sound("tap");
        haptic("light");
        return;
      }
      const average = Math.round(g.times.reduce((a, b) => a + b, 0) / ROUND);
      const mine = board.mine?.best;
      g.overAt = now;
      show("over", average, mine === undefined || average < mine);
      wrote(board.submit(average));
      sound("win");
      haptic("success");
      return;
    }
    if (g.mode === "over") {
      if (now - g.overAt < 800) return;
      g.times = [];
    }
    arm();
    haptic("light");
  };

  const { mode, times, last, record } = view;
  const mine = board.mine?.best;
  const leader = board.leader;
  const look = lampOf(mode);
  const display = { fontFamily: "var(--s-font-display)", lineHeight: 1.05 };
  const shout = { ...display, textTransform: "uppercase", fontSize: "clamp(18px, 8cqmin, 36px)" };
  const small = { fontSize: "clamp(12px, 4.2cqmin, 16px)", color: "rgb(255 255 255 / 0.82)", lineHeight: 1.25 };
  const main = {
    ready: <div style={shout}>{w.start}</div>,
    wait: <div style={shout}>{w.wait}</div>,
    go: <div ref={pop} style={{ ...shout, fontSize: "clamp(24px, 12cqmin, 52px)", color: "#b8ffd0" }}>{w.go}</div>,
    hit: <div ref={pop} key={times.length} style={{ ...display, fontSize: "clamp(26px, 13cqmin, 56px)", fontVariantNumeric: "tabular-nums" }}>{ms(last)}</div>,
    early: <div ref={pop} style={{ ...shout, color: "#ffc59e" }}>{w.early}</div>,
    over: null,
  }[mode];
  const sub = { ready: w.how, wait: "", go: "", hit: w.next, early: w.retry, over: "" }[mode];
  const touch = viewport.mode === "expanded" ? "none" : "manipulation";

  return (
    <Scene theme="night" bg="linear-gradient(180deg, #2a2150 0%, #17122e 100%)">
      <Stack>
        <Text variant="title" truncate>{w.title}</Text>
        <Fill>
          <div
            ref={panel}
            className="rx-panel"
            onPointerDown={tap}
            style={{
              position: "relative", height: "100%", borderRadius: 18, background: look.tint, overflow: "hidden",
              boxShadow: "inset 0 0 0 2px rgb(255 255 255 / 0.08), inset 0 -40px 60px rgb(0 0 0 / 0.25)",
              touchAction: touch, cursor: "pointer", userSelect: "none", WebkitUserSelect: "none",
              display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
              gap: "clamp(6px, 2.4cqmin, 14px)", padding: "10px 14px", textAlign: "center", boxSizing: "border-box", color: "#ffffff",
            }}
          >
            {/* Five tries as five small lamps, lit as they are used. */}
            {/* Pinned to the panel's top edge, clear of the lamp's glow (operator, 2026-11-13). */}
            <div style={{ position: "absolute", top: "clamp(10px, 4cqmin, 18px)", left: 0, right: 0, display: "flex", justifyContent: "center", gap: 7, pointerEvents: "none" }} aria-hidden="true">
              {Array.from({ length: ROUND }, (_, i) => (
                <span key={i} style={{ width: 10, height: 10, borderRadius: 5, background: i < times.length ? "#ffd84d" : "rgb(255 255 255 / 0.18)", boxShadow: i < times.length ? "0 0 8px rgb(255 216 77 / 0.8)" : "none", transition: "background 0.3s var(--s-ease-out), box-shadow 0.3s var(--s-ease-out)" }} />
              ))}
            </div>
            {mode === "over" ? (
              <div ref={arrive} style={{ padding: "12px 18px", borderRadius: 18, background: "rgb(255 252 244 / 0.97)", color: "#1d1838", boxShadow: "0 10px 26px rgb(0 0 0 / 0.35), 0 0 0 3px #f7b733", maxWidth: "92%" }}>
                <div style={{ fontSize: "clamp(12px, 4.2cqmin, 16px)", fontWeight: 700, color: "#5a5480" }}>{w.average}</div>
                <div style={{ ...display, fontSize: "clamp(28px, 13cqmin, 56px)", fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>{ms(last)}</div>
                <div style={{ fontSize: "clamp(11px, 3.8cqmin, 14px)", color: "#5a5480", fontVariantNumeric: "tabular-nums" }}>{times.join(" · ")}</div>
                {(failed || record || mine) && (
                  <div style={{ marginTop: 4, fontSize: "clamp(12px, 4.2cqmin, 16px)", fontWeight: 800, color: record && !failed ? "#c2410c" : "#5a5480" }}>{failed ? unsaved(w) : record ? w.record : w.best(ms(mine))}</div>
                )}
              </div>
            ) : (
              <div
                ref={lamp}
                aria-hidden="true"
                style={{ flex: "none", width: "clamp(56px, min(46cqw, 30cqh), 220px)", aspectRatio: "1", borderRadius: "50%", background: look.glass, boxShadow: look.glow, border: "4px solid #0e0b1c", transition: "box-shadow 0.25s var(--s-ease-out)" }}
              />
            )}
            {main}
            {sub && <div style={small}>{sub}</div>}
            {mode === "over" && <div style={small}>{w.again}</div>}
          </div>
        </Fill>
        {/* The chat's best under the console: the title keeps the head. */}
        <Only in="row">
          <div style={{ display: "flex", justifyContent: "center" }}>
            <span className="s-chip"><Cup />{leader ? `${leader.name.split(" ")[0]} · ${ms(leader.best)}` : w.none}</span>
          </div>
        </Only>
        <Only in="expanded">
          <Leaderboard entries={board.entries} me={Spiral.viewer} max={8} format={ms} />
        </Only>
      </Stack>
    </Scene>
  );
}
