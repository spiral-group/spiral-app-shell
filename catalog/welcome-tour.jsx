import { useLayoutEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useOwnState, useRoomMembers, useViewport, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Meta, Only } from "@spiral/ui";
import { animate, burst, EASE } from "@spiral/play";

// The tour: one thing Spiral does per slide, each with its own Spark. Only
// what is true of the app today (2026-11-20); a new slide is a new fact.
const SLIDES = [
  {
    pose: "wave",
    title: { uk: "Вітаю в Spiral!", ru: "Добро пожаловать в Spiral!", en: "Welcome to Spiral!" },
    body: { uk: "Дивись, що вміє Spiral, — гортай далі.", ru: "Смотри, что умеет Spiral, — листай дальше.", en: "Here's what Spiral can do. Read on!" },
  },
  {
    pose: "shield",
    title: { uk: "Наскрізне шифрування", ru: "Сквозное шифрование", en: "End-to-end encryption" },
    body: { uk: "Розмову читають лише її учасники. І номер телефону не потрібен.", ru: "Переписку читают только её участники. И номер телефона не нужен.", en: "Only the people in a chat can read it. No phone number needed." },
  },
  {
    pose: "translate",
    title: { uk: "Дзвінки з живим перекладом", ru: "Звонки с живым переводом", en: "Calls with live translation" },
    body: { uk: "Кожен говорить своєю мовою — Spiral перекладає наживо.", ru: "Каждый говорит на своём языке — Spiral переводит вживую.", en: "Everyone speaks their own language, and Spiral translates live." },
  },
  {
    pose: "listen",
    title: { uk: "Особистий ШІ-помічник", ru: "Личный ИИ-помощник", en: "A personal AI assistant" },
    body: { uk: "Він допомагає, але діє лише з твого дозволу.", ru: "Он помогает, но действует только с твоего разрешения.", en: "It helps out, and acts only with your permission." },
  },
  {
    pose: "joy",
    title: { uk: "Ігри просто в чаті", ru: "Игры прямо в чате", en: "Games right in the chat" },
    body: { uk: "Інтерактивні пости: ігри та інструменти — як цей тур.", ru: "Интерактивные посты: игры и инструменты — как этот тур.", en: "Interactive posts: games and tools, like this tour." },
  },
  {
    pose: "peek",
    title: { uk: "Вхід за 12 словами", ru: "Вход по 12 словам", en: "Sign in with 12 words" },
    body: { uk: "Фраза з 12 слів — і ти в Spiral, анонімно.", ru: "Фраза из 12 слов — и ты в Spiral, анонимно.", en: "A 12-word phrase and you're in, anonymously." },
  },
];

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: { back: "Назад", next: "Далі", again: "Спочатку", of: (i, n) => `Слайд ${i} з ${n}`, seen: "Переглянули до кінця:", nobody: "Ще ніхто не догортав до кінця", line: "✓ тур Spiral переглянуто" },
  ru: { back: "Назад", next: "Дальше", again: "Сначала", of: (i, n) => `Слайд ${i} из ${n}`, seen: "Досмотрели до конца:", nobody: "Пока никто не долистал до конца", line: "✓ тур по Spiral просмотрен" },
  en: { back: "Back", next: "Next", again: "Start over", of: (i, n) => `Slide ${i} of ${n}`, seen: "Seen to the end:", nobody: "Nobody has reached the end yet", line: "✓ took the Spiral tour" },
};

const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const said = (words, l = language()) =>
  typeof words === "string" ? words : words?.[l] ?? words?.en ?? Object.values(words ?? {})[0] ?? "";
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w, l)]));

// Spiral's own calm look: the onboarding's white and blue, deep navy when
// the phone is dark.
const CSS = `
.s-root.s-scene.wl{--s-bg:radial-gradient(70% 50% at 50% 30%,rgb(255 255 255 / .95),transparent 72%),linear-gradient(180deg,#E3ECFF,#F6F8FF 70%);--s-fg:#14213D;--s-fg-muted:#45536F;--s-accent:#2E6BE6;--s-on-accent:#FFFFFF;--s-control:rgb(46 107 230 / .11);--s-control-strong:rgb(46 107 230 / .2);--s-line:rgb(20 33 61 / .14);--s-font:-apple-system,system-ui,sans-serif;--wl-glow:rgb(46 107 230 / .18);--wl-dot:rgb(20 33 61 / .2)}
@media (prefers-color-scheme: dark){.s-root.s-scene.wl{--s-bg:radial-gradient(70% 50% at 50% 30%,rgb(46 107 230 / .34),transparent 72%),linear-gradient(180deg,#0D1730,#152850 75%);--s-fg:#F3F6FF;--s-fg-muted:#BCC8E6;--s-control:rgb(255 255 255 / .12);--s-control-strong:rgb(255 255 255 / .2);--s-line:rgb(255 255 255 / .2);--wl-glow:rgb(120 160 255 / .22);--wl-dot:rgb(255 255 255 / .28)}}
.wt{position:relative;height:100%;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto auto;gap:clamp(4px,1.8cqh,8px);text-align:center;touch-action:pan-y}
.wt-stage{position:relative;min-height:0;display:flex;align-items:flex-end;justify-content:center}
.wt-glow{position:absolute;left:50%;bottom:4%;width:min(70%,95cqh);aspect-ratio:1;transform:translateX(-50%);border-radius:50%;background:radial-gradient(circle,var(--wl-glow),transparent 66%);pointer-events:none}
.wt-spark{position:relative;height:100%;aspect-ratio:1;max-width:100%}
.wt-spark svg{position:absolute;inset:0;width:100%;height:100%;opacity:0;user-select:none;pointer-events:none}
.wt-spark svg.on{opacity:1}
.wt-words{display:flex;flex-direction:column;gap:2px;min-width:0}
.wt-title{font-size:calc(clamp(17px,6.4cqmin,26px) * var(--s-type))!important;line-height:1.15!important;text-wrap:balance;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.wt-body{margin:0;font-size:calc(clamp(12px,4.2cqmin,16px) * var(--s-type));line-height:1.3;color:var(--s-fg-muted);text-wrap:balance;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;min-height:2.6em}
.wt-bar{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:8px}
.wt-bar .s-button{font-weight:700;white-space:nowrap}
.wt-bar .s-button--primary{min-width:7.2em}
.wt-dots{display:flex;justify-content:center;gap:6px;min-width:0}
.wt-dots i{width:7px;height:7px;border-radius:50%;background:var(--wl-dot);transition:transform .3s var(--s-ease-out),background .3s}
.wt-dots i.on{background:var(--s-accent);transform:scale(1.3)}
.wt-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.wt-list{display:flex;flex-direction:column;align-items:center;gap:4px}
html[data-spiral-viewport="expanded"] .wt{grid-template-rows:auto auto auto auto;align-content:center;gap:14px}
html[data-spiral-viewport="expanded"] .wt-stage{height:46cqh}
`;

const SPARKLES = ["#2E6BE6", "#7FA7F5", "#FFFFFF", "#FBBF24", "#BFD3FF"];

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state] = useSharedState();
  const [mine, setMine] = useOwnState();
  const members = useRoomMembers();
  const viewport = useViewport();
  const haptic = useHaptic();
  // Each reader turns the pages at their own pace: the slide is the
  // viewer's, not the room's.
  const [at, setAt] = useState(0);
  const from = useRef(0);
  const spark = useRef(null);
  const words = useRef(null);
  const stage = useRef(null);
  const swipe = useRef(null);
  const last = SLIDES.length - 1;
  const slide = SLIDES[at];

  const seen = Object.entries(state.by ?? {}).filter(([, own]) => own?.seen).map(([id]) => id).sort();
  const nameOf = (id) => members?.find((m) => m.userId === id)?.displayName ?? String(id).replace(/^@/, "").split(":")[0];

  // A new slide comes in from the side it was turned towards; the first
  // paint already shows it there, so nothing jumps.
  useLayoutEffect(() => {
    const dir = at === from.current ? 0 : at > from.current ? 1 : -1;
    from.current = at;
    if (dir === 0) return;
    animate(spark.current, [{ transform: `translateX(${dir * 22}%) scale(.92)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 420, easing: EASE.out, fill: "none" });
    animate(words.current, [{ transform: `translateX(${dir * 10}%)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 360, delay: 60, easing: EASE.out, fill: "backwards" });
  }, [at]);

  const go = (to) => {
    const next = Math.max(0, Math.min(last, to));
    if (next === at) return;
    haptic("light");
    setAt(next);
    // The end of the tour, once per person, tells the chat they saw it.
    if (next === last) {
      burst(stage.current, { from: [0.5, 0.4], colors: SPARKLES, count: 18, spread: 0.45 });
      if (!mine?.seen) setMine("seen", true, summary({ line: every((w) => w.line) }))?.catch?.(() => {});
    }
  };

  // A sideways swipe turns the page in the full-screen viewer; in the chat
  // the buttons do, so a row never takes a swipe meant for the chat.
  const down = (e) => {
    if (viewport.mode === "expanded") swipe.current = e.clientX;
  };
  const up = (e) => {
    if (swipe.current === null) return;
    const dx = e.clientX - swipe.current;
    swipe.current = null;
    if (Math.abs(dx) > 40) go(at + (dx < 0 ? 1 : -1));
  };

  return (
    <Scene theme="sky" className="wl">
      <style>{CSS}</style>
      <div className="wt" onPointerDown={down} onPointerUp={up} onPointerCancel={() => (swipe.current = null)}>
        <div className="wt-stage" ref={stage}>
          <i className="wt-glow" aria-hidden="true" />
          <div className="wt-spark" ref={spark} aria-hidden="true">
            {SLIDES.map((s) => <svg key={s.pose} viewBox={SPARK[s.pose][0]} className={s.pose === slide.pose ? "on" : undefined} aria-hidden="true" dangerouslySetInnerHTML={{ __html: SPARK[s.pose][1] }} />)}
          </div>
        </div>
        <div className="wt-words" ref={words} aria-live="polite">
          <span className="wt-sr">{w.of(at + 1, SLIDES.length)}</span>
          <Text variant="title" className="wt-title">{said(slide.title)}</Text>
          <p className="wt-body">{said(slide.body)}</p>
        </div>
        <div className="wt-bar">
          <Button variant="secondary" onPress={() => go(at - 1)} disabled={at === 0}>
            <span aria-hidden="true">‹</span><span className="wt-sr">{w.back}</span>
          </Button>
          <div className="wt-dots" aria-hidden="true">
            {SLIDES.map((s, i) => <i key={s.pose} className={i === at ? "on" : undefined} />)}
          </div>
          {at < last
            ? <Button onPress={() => go(at + 1)}>{w.next} ›</Button>
            : <Button variant="secondary" onPress={() => go(0)}>↺ {w.again}</Button>}
        </div>
        <Only in="expanded">
          <div className="wt-list">
            <Text variant="caption">{w.seen}</Text>
            <Meta align="center">{seen.length > 0 ? seen.map(nameOf).join(", ") : w.nobody}</Meta>
          </div>
        </Only>
      </div>
    </Scene>
  );
}

// Spark, Spiral's mascot: Pencil's vector trace of each onboarding pose
// (docs/DESIGNS/onboarding-images/spark-*.png, traces in
// docs/DESIGNS/welcome-post-images/spark-vector), svgo'd to whole units with
// ids prefixed per pose. Each viewBox is the same 1047 px frame of the
// 1254 px art, so he stands the same size in every pose. A post has no
// network, so he travels inside it.
const SPARK = {
  wave: ["44.5 24.2 350.7 350.7", "M0 0h420v420H0z", `b cadff7 fffefe rotate(224 111 56)scale(102.0035 144.5636)skewY(1)
c d5e5f8 fbfcfd rotate(-34 68 -7)scale(22.2017 32.0003)skewX(-31)
d cde0f7 fff rotate(232 32 20)scale(52.90883 38.9211)skewY(29)
e dce9fa fff rotate(128 1 16)scale(10.60287 20.21856)
f b5d2f3 ecf4fd rotate(125 5 14)scale(13.39227 20.20315)
g 357de7 6fbffa matrix(27.6 -14.5 23.2 12.3 32 9)`, `b m74 29 3-5C90 5 116-3 139 1a135 135 0 0 1 39 14l23 20 14 14c16 17 35 35 60 22l6-2c4 1 2 7 1 10-6 19-28 34-49 33h-7a117 117 0 0 1-1 46l-3 15c9 7 17 21 19 32q5 19-5 33c-6 8-19 11-27 5q-6 5-13 7 2 11 1 21c10 1 28 3 37 7l2 3c1 3-4 4-6 5l-11 3-27 4a603 603 0 0 1-119-2c-6-1-16-3-21-6l-2-3 1-2c5-6 33-8 41-9-3-9-7-26-8-36l-11-13c-16-23-17-49-12-76-21-20-31-34-39-62l-8-6C9 72 0 66 0 57q1-10 10-10-2-10 6-15 5-1 9 1 1-6 6-8c10-2 13 6 16 13l5-1q5 0 7 3c8 9-4 22-4 32l1 6q6 18 18 29l10-18 1-2-5-4a44 44 0 0 1-6-54|67 53
79b7f2 M91 86q1-6 7-8c10-2 13 6 16 13l5-1q4 0 7 3c8 9-4 22-4 31l1 7q5 17 18 29l10-18 3 4c-17 22-27 64-24 93q4 29 28 48a84 84 0 0 0 44 17l17 1 2 5c2 6 6 17 12 21l7 3h8q6 0 9-5c5-5 2-17 1-24v-5l9-4 6-3-2-5-3-2c-8-5-5-14 0-21 4-4 1-10-1-15q-3-5 1-6l-2-5c-2-6 0-14 7-16h6q2-3 6-1l3-17 1-9 3 15-3 15c9 7 17 21 19 32q5 18-6 33c-5 8-18 11-26 5q-6 5-13 7 2 11 1 21c10 0 28 2 37 7l2 3c1 3-4 4-6 5l-11 3-27 4a603 603 0 0 1-119-3c-6 0-16-2-21-6l-2-2 1-2c5-6 33-8 41-9-3-9-7-26-8-36l-11-13c-16-23-17-49-12-76-21-20-31-34-39-62l-8-6c-5-6-14-12-14-21q1-9 10-10-2-10 6-15 5-1 8 1
b4d1f0 M200 321h3l18 1q3 10 13 15 10 4 21 0 8-4 9-13c10 0 28 2 37 7l2 3c1 3-4 4-6 5l-11 3-27 4a603 603 0 0 1-119-3c-6 0-16-2-21-6l-2-2 1-2c5-6 33-8 41-9q4 10 15 12 10 2 19-3 7-4 7-12
c m2 22-1-5Q-2 6 8 0l6 1 5 4q23 20 20 49c-2 10-10 20-22 18-6-1-8-8-7-13l1-5-5 7c-7-3-3-11 0-16q6-8 1-15z|265 222
eff4fb M298 261q4 1 1 4-4-1-1-4m-97 47 15 1 5 13-18-1h-3z
d M26 20c3-2-6-15 1-19 8-5 11 6 12 12-1 1-3 8-1 9q2-6 8-10l4 1q3 1 3 3c2 7-6 18-7 26l2 8q6 18 20 32c-4 8-8 21-10 30a113 113 0 0 1-34-53l-2-7c-5-3-6-3-11-8L2 33q-4-5 0-10c5-4 11 5 13 5l1-1q-5-6-6-13-1-6 6-7c6 0 7 9 10 13|71 82
eff4fb M87 109q-5-7-7-13 1-6 7-7c6 0 7 9 10 12l-6 5zm-14 6 8 6 1 5z
e M0 0q18 13 40 16c0 7 1 17-5 22l-9 3Q10 42 5 25L2 9z|156 292
f M0 0q18 13 40 16c0 7 1 17-5 22l-9 3 2-2c5-5 2-15-2-19q-8-5-17-7L2 9z|156 292
79b7f2 M141 82q0-2 3-5c13-20 39-27 62-23a135 135 0 0 1 38 14q14 9 24 20l14 14c15 17 35 35 59 22l7-2c4 1 2 7 1 9-7 20-28 35-49 34h-7a117 117 0 0 1-1 46l-3-15-2-10c-10-31-34-61-68-66h-11l-1 4c-4 18-24 26-40 22l-11-3-2 3-3-4 1-2-5-4a44 44 0 0 1-6-54
1d5be4 M239 69c2-4 5 1 8 2l-3-2v-1q13 9 24 20l14 14c15 17 35 35 59 22l7-2c4 1 2 7 1 9-7 20-28 35-49 34h-7l-1-5-5-19-4-10-1-3q-14-35-43-59
g m0 0 8 7c16 15 41 14 55-3l3-3c-7 20-28 35-49 34l-7-1-1-5-5-19z|283 131
438bf5 m247 71-3-2v-1q14 9 24 20l14 14c15 17 35 35 59 22-1 5-10 8-15 8-23 3-40-19-54-35l-18-19zm-68 48q-4-4-3-9c1-13 17-19 29-18 21 2 38 17 52 33q17 19 28 44l4 13c2 3 4 14 5 16l-2 13-3-15-2-10c-10-31-34-61-68-66h-11l-1 4q1-10-5-18-3-4-10-5c-10 0-18 8-13 18
b4d1f0 M141 82q0-2 3-5c13-20 39-27 62-23a135 135 0 0 1 38 14v1l3 2c-3-1-6-6-8-2q29 24 43 59l-5-7q-19-34-51-53c-32-16-70-9-87 24l1-4z
2f6ded M217 57a85 85 0 0 1 27 11v1l3 2c-3-1-6-6-8-2l-17-10z
438bf5 m152 140 4 3-2 3-3-4z
b4d1f0 M181 63q5-1 8 2v2q-2 3-6 3l-15 7q-10 4-6-5c4-5 13-9 19-9m-26 17c5 0 2 6-1 7-5 0-2-6 1-7m40-16q7 1 3 5-8-1-3-5
0c2d82 M222 177c13-1 12 17 1 20h-6c-6-4-4-14 1-18zm-49-13c12-2 12 16 1 20l-5-1c-7-2-5-12-1-16q3-3 5-3`],
  shield: ["42.4 23 334 334", "M0 0h400v400H0z", `b 53acfe 89c9fd rotate(-111 63 4)scale(71.49409 98.6938)skewX(-18)
c 1d61d9 397eef matrix(4.1 -19 63.2 5.4 63 33)
d 387ee0 6bb9ff matrix(14.4 -23.1 27 7.6 26 13)
e 398bf1 7dc9ff rotate(207 33 34)scale(43.80612 81.1131)skewY(6)
f a0c8f0 fbfdfe matrix(11 21.6 -26.2 64.5 35 134)
g c9e1f6 fff rotate(245 20 6)scale(19.38946 22.41031)skewY(2)
h 7bc1fd bae2fd matrix(-31 -20.1 39.6 -14.7 48 13)
i cee5f9 fffffe rotate(-121 18 11)scale(20.13926 20.3864)skewX(13)
j dcedfb fffffe matrix(-4.3 -9.8 12.6 -2.5 12 11)
k b0d3f4 fff rotate(140 6 20)scale(19.8637 30.07638)skewY(-5)
l 8bc9fd d6f0fc matrix(-14.6 -25.8 49 -3.4 50 25)`, `edf4fb m108 94 3-7q8-11 18-20 21-12 44-11l10 1 10 2q26 7 48 23 12 9 26 14 15 5 29-3l8-5q3-2 5 0 2 6 0 10-3 21-20 32-10 7-22 8l7 23 1 5 2 12c1 8 1 26-1 34q11 13 12 28a29 29 0 0 1-14 23q-5 18-19 28 1 14-2 28-2 8-8 12-9 4-19 2-9-3-12-10l-2-6-1-4-2-8-1 1c-8 3-10 2-18-1l-2 12q-5 18-23 16-11 0-16-9l-2-4-2-10-1-19q-15-11-20-28l-4-5q-6-7-7-17-1-14 9-25l-1-10q-6-30 7-57-15-7-21-23c-3-9-3-23 1-32
b m3 38 4-7q6-11 18-20Q45-1 69 0l9 1 11 2q26 7 48 23 12 9 25 14 16 5 30-3l7-5q3-2 6 0 2 6 0 10-4 21-21 32-10 7-21 8 4 10 6 23l1 5 2 12-2-4-6-12-2-5a83 83 0 0 0-57-46q-17-3-32 4l2 8c-2 22-28 34-47 27l-5-1Q9 86 3 70c-4-9-4-23 0-32|105 56
c m0 0 11 2q25 6 48 23 11 8 25 13 16 5 29-2l8-5q3-3 6 0v10q-5 20-21 32-10 7-22 7l-1-4-1-2-9-16-5-8-4-5-5-6Q38 12 6 2z|183 57
d m0 9 3 2q12 8 27 7 15 0 24-13l4-5h1q-5 20-21 32-10 7-22 7l-1-3-1-3-9-16z|251 98
418cec m149 122-4-6c-2-14 14-23 25-25q30-4 55 14 31 21 47 55l3 6 2 12-2-4-6-12-3-5a83 83 0 0 0-57-46q-15-3-31 4-2-5-6-8c-10-10-31 1-23 15
60acf7 M108 94v7l1 10q4 17 18 25c16 8 36 5 45-11q3-6 2-14l-2-4q5 3 6 8l1 8c-1 22-27 34-46 27l-5-1q-15-7-21-23c-3-9-3-23 1-32m156 37 2 3q-3-1-2-3
bcd4ed M152 66q6 0 5 5-3 3-7 4l-7 3-9 6c-7 3-6-4-3-7q8-9 21-11m-28 22c6-1 2 7-2 9q-4-1-3-4 2-4 5-5m40-23q7 2 2 5-8-1-2-5
e m118 0 6 12 2 4c1 8 1 26-1 34q12 12 12 28a29 29 0 0 1-14 23q-3 17-19 27 2 15-2 29-1 8-8 11-9 6-19 2-8-2-11-9l-3-6-1-5-2-7-1 1c-8 3-10 1-17-2l-5-2q-24-12-35-37l3-2 6-3v-1l2-1 1 4v-1q7-8 3-19 0-7-7-12v-3l1-8 1 3 3 2q1-4 7-7l-1 1v-3l22-8c11-5 8-4 18 1l6 2 21 6q4 1 6 4v10l1-1 7-2 4-1 9 1 5-1 3-5 1-6-1-1 1-11-1-25z|151 162
f m60 0 6 12 2 4c1 8 1 26-1 34q11 12 12 28a29 29 0 0 1-14 23q-5 17-19 27 1 15-2 29-2 8-8 11c-5 4-14 4-19 2q-9-2-12-9l-2-6-1-5-2-7 4-2q25-12 37-38l-4-2-2 5-5-5-1-1 1-3 1-1 1-4 1 1h1q-8-9-1-20v-5l2-1 7-2 4-1 9 1 5-1 2-5 2-6-2-1 1-11V16z|209 162
g M34 0q10 9 10 23c1 20-21 30-37 20l-3-3q-7-10 0-20v-5l1-1 7-3h13l5-1 3-5z|239 216
89b2dd M255 227h9l5-1q0 3-3 4c-6 3-15-4-24 5v-5l2-1 7-2z
89b2dd m269 162 6 12 2 4c1 8 1 26-1 34q11 12 12 28a29 29 0 0 1-14 23q-5 18-19 28l-2 28q-2 8-8 12-9 4-19 2-9-3-12-10l-2-6-1-4-2-8 4-2 3 12q2 7 8 12 7 4 15 1 5-1 8-5c3-7 3-20 4-28v-6l6-6q8-7 11-17-9 2-18-1l-4-1-1 4-6-4-1-2 1-3 1-1 1-4 1 2h1l3 2c16 11 37 0 37-19q0-14-10-23l-2-2 1-11v-25z
60acf7 m240 258 6 6-1 4-6-4-1-2 1-3z
edf4fb m216 315 1 4h3l-1-2 4 6 2 1 12-1h9q-3 4-8 5-8 3-15-1-6-4-8-12
h m9 1 2-1 4 8q6 11 17 18l6 4 9 5h7c13-6 28-18 33-32l2 2 5 4 2-4 3 1a74 74 0 0 1-42 41c-8 3-10 2-17-1l-5-2Q11 32 0 6l3-1z|151 259
418cec m246 264 4 1a74 74 0 0 1-42 41c-8 3-10 2-18-1l-4-2q-24-12-35-38l3-1 2 4q14 26 41 35 8 1 15-3 21-11 33-32z
bcd4ed m238 262 1 2q-11 23-36 32-4 2-10-2l-5-3 2 1q4 3 9 3l-10-5v-1l8 5q4 2 7-1c14-5 29-17 34-31
60acf7 m160 260 1-1 4 8-3-4v1-1l-6 5-2-4z
bcd4ed M170 218c4-1 10-5 14-3l1 1-1 2-9 7-7 7h-3q-3-3-2-7 3-6 7-7
418cec m239 259-1 1c-7-7-4-26 4-30v4q-7 10 1 21h-1l-1-2-1 4z
i M6 17q-2-7 4-13a13 13 0 0 1 18 0q5 6 4 13 6 1 6 8c-1 6 1 15-2 21l-3 1H6q-4 0-6-4V23q1-5 6-6|182 222
j M0 17q-1-7 4-13a13 13 0 0 1 18 0q5 6 4 13l-5 1z|188 222
60acf7 M193 239q-1-5 2-9 2-3 6-3 3 0 5 3 4 4 3 9zm7 8 4 2q2 1 1 4l-2 3q1 4-1 7-4 1-4-3v-4q-5-6 2-9
k M0 0q8 3 14 2l7-2q11 25 35 37l-1 5c-1 8-2 18-11 21-6 2-16 1-20-5q-6-13-5-28l-1-6-5-4Q4 12 0 0|130 265
89b2dd m128 149 5 1-3 6q-8 17-6 36l2 16 1 8-6 8c-10 17 0 40 22 38q6 0 12-4l3-2q8-10 0-21v-5q6 5 8 12 3 11-3 19v1l-2-4-1 2h-1l-5 4-3 1-7 2q-6 1-14-2 4 12 13 20l5 4 1 6q-1 15 5 28c4 7 14 7 20 5 9-3 10-13 11-20l1-5 4 2-2 12q-5 19-23 16-11 0-16-9l-2-4-2-10-1-19q-15-11-20-28l-4-5q-6-7-7-17-1-14 9-25l-1-10q-6-30 7-57
60acf7 M158 230q6 5 8 12 3 11-3 19v1l-2-4-1 2h-1l2-2-1-4 1 3q11-14-2-26-1 4 1 7c4 4 3 14-2 18q8-10 0-21z
l m52 0 9 4 26 8 10 3q4 3 3 8v9l-7 2-2 1v-9q0-5-5-5l-27-8c-11-5-8-5-18 0l-6 2-16 5-1 3h1q-4 1-7 7l-2-3-1-2c-2 0-1 5-2 7v3l-7-3h1c1-7-4-15 7-16l10-3q11-2 21-7c4-1 8-5 13-4z|151 195
bcd4ed m203 195 9 4 26 9 9 2-1 2-4-1-28-8-11-5z
60acf7 M158 227c0-11 1-9 12-12l-1 3h1q-4 1-7 7l-2-3-1-2q-2 3-2 7
bcd4ed m242 221 1 9-2 1z
60acf7 M146 225v-9c0-11 10-11 18-12l24-8q6-4 12-5l18 7 18 5 10 2c11 3 9 13 9 22h-4v-9q1-5-4-8l-9-2-26-9-9-4v3c-5-2-9 2-13 4a124 124 0 0 1-31 9c-11 1-6 10-7 16h-2l-4-1z
edf4fb M150 227v-12c0-7 13-7 18-9q10-2 19-6l11-5h5v3c-5-2-9 2-13 4a124 124 0 0 1-31 9c-11 1-6 10-7 16z
89b2dd M146 225v1l4 1h1l7 3v5q-4-4-10-5h-2z
89b2dd m148 230-12 1q-4 0-5-4h15v3z
113d87 m224 158 5 1c7 5 6 18-4 20-11 0-13-19-1-21m-52 4c11-1 13 19 1 20s-13-18-1-20
bcd4ed M188 317h24l2 6q3 7 12 10 10 2 19-2 6-4 8-12c7 1 33 4 37 9l1 3-2 2c-7 4-24 6-32 7a496 496 0 0 1-136-4c-33-9 18-16 26-16l2 4q5 9 16 9 18 2 23-16`],
  translate: ["42.4 23 334 334", "M0 0h400v400H0z", `b e1ecfc fffefd rotate(226 76 65)scale(70.66945 117.56582)skewY(11)
c 53b0fe 8eccfd matrix(-17.4 -50.3 96.9 -8.4 74 48)
d bbe0fe f7fafc matrix(-14.9 -28.5 38.4 -4.7 41 19)
e 1e67e2 357ef4 matrix(5.3 -16.3 59.2 8.5 59 36)
f 3a83ea 72c5ff matrix(15.8 -17.4 23.2 7.8 26 9)
g bddbfb e5effc rotate(101 8 55)scale(68.07188 64.08867)skewX(1)
h cae1fa fffffe matrix(-0.3 -27.3 19.3 -0.7 19 28)
i b3d5f9 fffefe matrix(3.5 19.5 -18.5 4.5 21 23)
j 58b0fe a9d8fc rotate(240 16 7)scale(23.5029 19.00848)skewY(17)
k 86c9fd dbeffc rotate(218 10 10)scale(15.16657 15.2971)skewY(31)
l 6fbbfd e5f5fc rotate(231 17 7)scale(19.61766 21.5048)skewY(13)
m aad9fc 75bffd matrix(6.6 6.3 -5.1 11.8 7 13)
n 4c91e3 7fc0f9 rotate(260 26 -6)scale(30.2827 35.75818)skewY(-21)
o 3883db 79bffe matrix(3.2 -26.7 12.3 6.8 12 26)
p 3a7fd1 5da5f1 rotate(186 7 17)scale(15.13996 32.21628)skewY(17)
q 368cf5 7cc9ff rotate(247 29 4)scale(36.55642 34.3876)skewY(-2)
r 4ba2fc 81c5fe rotate(245 27 2)scale(30.73242 37.0078)skewY(-4)`, `b m10 35 4-7q8-12 22-20Q53-2 72 0l9 1q33 6 58 29c14 12 31 25 50 16 3-2 9-8 12-4l1 9q-3 16-16 25-10 6-21 6l4 13q4 0 7 2l4 2q12 7 12 21 9 5 12 14c6 19-6 41-24 47l-9 1a73 73 0 0 1-19 48c0 9 0 26-3 33 9 1 25 3 32 7l4 3-1 2c-2 4-9 5-13 6-22 5-48 6-70 6q-33 0-67-5-10-1-18-5-2-1-2-3v-2c5-5 29-8 36-9h1l-2-8v-17q-10-3-16-10H23q-9-2-14-10-5-11-3-23 5-17 20-27l-1-6v-1h-5l-4-2c-14-3-18-20-15-32q1-7 7-12l4-2q7-4 15-1l8-16-5-3-4-2-3 3-3-3 2-3Q11 79 7 66q-4-17 3-31m84 212-3 14h18l-1-4-2-10z|93 70
c m5 35 4-7q8-12 22-20Q48-2 67 0l8 1q34 6 59 29c14 12 31 25 50 16 3-2 8-8 12-4v9q-2 16-15 25-10 6-21 6l4 13h-6l-2 1-2 1q-7-12-19-20a67 67 0 0 0-49-11l-6 1 1 7-2 4c-5 13-19 20-33 20h-8l-4-1-4-1-5-3-4-2-3 3-3-3 2-3Q6 79 2 66q-4-17 3-31|98 70
3c87ee M167 121c-8-6-24-2-23 10l2 4-4-5c-3-11 9-20 19-23 26-7 53 11 72 27l9 8 4 3 3 2h3l2-2-3-6 5 8 2 5 4 12h-2l-4 1-2 1-2 1q-7-12-19-21c-14-9-33-13-49-10l-5 1-2-5q-2-7-10-11
d M5 1a73 73 0 0 1 74 35l-2 1-2 1q-7-12-19-20A67 67 0 0 0 7 7L1 8 0 3z|177 129
bdd5f1 m177 132 6-1 1 6-5 1z
7bb2ee m252 147 2-2-3-6 5 8 2 5 4 12h-2c-1-5-14-18-18-22l4 3q2 0 3 2z
e M0 0c22 3 42 15 58 28 15 13 31 26 51 16 3-1 8-7 11-4q2 5 1 9-3 16-16 25-9 7-20 7l-3-5-4-8-10-14-3-4-13-16Q34 13 10 3L3 1z|174 71
f m0 5 4 3 11 5q21 7 36-10l2-3v1q-3 16-16 24-9 7-20 7l-3-4-4-8z|241 120
7bb2ee M115 158q-11-9-15-23-5-15 3-31l-1 4v4q-1 19 11 31 13 12 31 11l15-3c10-5 17-18 10-28l-2-2q8 4 10 11l2 5v6l-2 4c-5 13-19 21-33 21l-8-1-3-1-5-1-5-2-4-3-3 4-3-4z
50a1f6 m113 160 2-2 4 2-3 4z
bdd5f1 M144 81q4-1 6 2l1 1-5 5q-6 2-11 6l-8 6q-2 2-4 1c-5-3 1-10 3-12q7-7 18-9m-27 23c6 0 2 7-2 9-5 0-3-7 2-9
bdd5f1 M157 80q6 1 1 5-8-2-1-5
7bb2ee M265 202q2-16 17-13l3 1q9 5 12 14c6 18-6 40-25 46l-9 2a73 73 0 0 1-18 48c0 9 0 25-3 33 9 1 25 3 32 7l4 3-1 2c-2 3-9 5-13 6-22 5-48 6-70 6q-33 1-67-5-10-1-18-6l-2-2v-2c5-6 29-9 36-9h1l-2-8-1-17q-9-2-15-11h-10q-9-1-14-9-5-11-3-23 5-18 20-28l-1-5v-2l5-1v3l1 5v3l-6 3c-11 9-20 28-12 42q3 6 11 8 13 3 18-10 1-6-1-12l7-15v15q1 6 4 10c10 12 26 16 40 18 17 1 36-1 49-13a53 53 0 0 0 18-33l1-3v-30l4 2-2 9h1v-2l3-3-2 2v-10q4 2 8 0l3-4 1-2zm-78 115-3 14h18l-1-5-2-9z
g m122 0 5 1-2 9c-1 9 1 11 3 19v7q-2 17-9 31l-4 6-4 4-7 4q-14 9-30 10h-1l-18 1q-4 0-3 6-2 11-8 20c-5 5-18 5-22 0-7-8-6-21-6-30v-3q-4-3-9-4l-7-6q6-3 8-9 3-7-1-15l3-7v7q0 5 5 10 16 16 40 17 27 4 49-12a53 53 0 0 0 18-33v-3q2-15 0-30|130 220
bdd5f1 M184 331h18q2 8 9 13c9 4 25 3 30-8l1-3c9 1 25 3 32 7l4 3-1 2c-2 3-9 5-13 6-22 5-48 6-70 6q-33 1-67-5-10-1-18-6l-2-2v-2c5-6 29-9 36-9h1q2 8 9 11 9 4 19 1 7-2 10-9z
h m21 23-6-8c-3-7 0-16 8-15q12 3 15 15c4 19-11 40-30 41l-6-3 1 4v1c-2-9-4-10-3-19l1-2 2-3 5-3q7-3 10-9z|255 192
i m38 0-1 10q1 15-5 28c-3 7-14 7-20 5q-6-2-8-8c-2-4-5-17-4-21h1q16-1 30-10z|203 297
j m8 4 4-2q7-4 15 0l-1 2 3 3c7 9 10 28 2 38l-11 5-4-1C2 45-2 28 1 17Q2 9 8 4|93 180
k m9 2 2-2v2h1q6 2 8 9 4 9 3 18c-1 12-10 18-19 7q-6-10-4-21l2-5 1-2q1-4 6-6|96 184
f4f8fd M105 186q4-1 7 2l-3 2c-7-3-9 3-11 3v-1q3-5 7-6
f4f8fd m112 188 1 3v5l-4-6zm-9 3c5 0-1 10-2 11-4 0-3-5-2-7z
l M0 19C1 13 3 4 10 1h8l5-1 4 2c8 4 12 14 12 22l-3-2q-15-2-17 14l4 10-4 5Q5 50 2 36c-1-3-3-14-2-17|246 166
7bb2ee M247 186c0-7 3-16 9-19h13l4 1c8 4 12 14 12 22l-3-1q0-7-4-13c-3-4-10-9-15-5q-6 6-7 14c-1 9 1 26 12 29l-3 4q-14-2-17-16c-1-3-3-13-1-16
50a1f6 m269 167 4 1c8 4 12 14 12 22l-3-1q0-7-4-13c-3-4-10-9-15-5q-6 6-7 14c-1 9 1 26 12 29l-3 4q-14-2-17-16l2 4q1 5 6 8c1 1 8 5 9 3l-3-2-3-3q-8-12-6-26l1-6q2-10 10-13z
bdd5f1 M247 186c0-7 3-16 9-19h8q-8 3-10 13v-1l2-6-4 4-1 1-3 8 1-4h-1z
m M2 28Q-2 17 2 6q2-4 5-6 5 0 8 3c2 2 4 9 4 12Q3 12 2 28|263 174
f4f8fd M263 174q4 0 3 4l-5 10h-2c-2-3 1-11 4-14
n M7 1q26-4 49 10 12 9 19 21l-4 4-1 2q-6-10-16-18a62 62 0 0 0-48-9l-6 1 2-4-1-6z|177 135
3c87ee M179 143q25-6 49 6c7 4 18 14 21 21l-2 3q-6-10-16-18a62 62 0 0 0-47-10l-7 2z
f4f8fd M184 145q25-4 47 10 10 8 16 18l2-3 3-3 2-1 2-1 4-1h2q4 0 7 3h-13c-6 3-9 12-9 19-2 3 0 13 1 16q3 14 17 16-4 2-8 0v10l2-2-3 3v2h-1l2-9-4-2a122 122 0 0 1-1 33l1-4q1-15-1-29c-11-7-12-23-11-35l1-9c-9-23-36-32-59-27z
o M13 0h6l6 2-4 1h-8C6 6 4 15 3 21c-1 3 1 14 2 17q3 13 16 15-3 3-7 1h-1C-2 47-3 22 4 9l1-3 3-3 2-1z|243 164
bdd5f1 m177 147 7-2-1 4q-1 10-10 17a39 39 0 0 1-41 6l4-5 8 1c14 0 28-8 33-21
p m16 0 4 1 3 1-4 5-6 14 3 6c4 11 6 29-6 37l-4 1-1 2v-1l-5-1 11-6c8-9 5-28-2-37l-3-3 1-2v-1z|113 165
3c87ee m133 166 3 1-4 5-6 14-2-2c2-8 4-10 9-18
f4f8fd m126 186 4 4c6 11 8 33-3 41l-4 1v-3c11-8 10-26 6-37z
bdd5f1 M124 237h7l-7 3z
154398 M167 180c11-1 15 18 3 21-12 1-14-18-3-21m50-7c11-1 15 18 4 21-11 1-15-17-4-21
q M28 0h13l11 1c10 1 17 11 17 21s2 21-6 29q-4 5-9 6c0 2 1 8-1 9-4 1-12-6-15-8H27q-12 2-21-7-5-5-6-13V20l1-4v-1l3-3 3-5q8-8 21-7|286 50
f4f8fd M321 59q5 1 3 6l15 1 1 2-1 2-6 1q-1 7-7 14 6 4 13 6v4q-4 2-8-1l-9-6q-4 5-10 6-3 2-6 1l-2-2 1-2q7-2 13-6c-2-2-10-13-4-14q3 1 4 5l4 5q4-4 6-10h-14l-8-1-2-2 3-3h12zm-66 22q-13-6-13-22c0-10-1-19 8-27q10-10 25-9h13q12-1 23 6 8 10 6 21h-3q-12-1-21 7l-3 4-3 4h1l-1 5-1 8v4h-11c-4 2-12 10-16 10l-3-1q-2-6-1-10
r M13 57Q0 52 0 36C0 26-1 17 7 9Q18-1 33 0h13q12-1 23 6 8 9 6 21h-3q1-12-8-20-7-4-15-3H36q-15-3-26 7c-8 7-6 16-6 26q0 14 12 18l1 10c2 1 12-8 15-10h12v3l-11 1c-4 2-12 10-16 10l-3-1q-2-6-1-11|242 23
154398 M271 58c-1 2-2 8-5 7q-3-2-1-6l9-20q3-3 6-1l3 8 7 15-3 4q-3-2-4-7z
f4f8fd m277 44 4 9h-8z
3c87ee m119 160 4 3 5 2-3 5-5 11v1q-8-4-15 0l-4 2 3-1q2-11 7-20l2-3 3 4z
f4f8fd m123 163 5 2-3 5-5 11-5-1z
bdd5f1 m123 163 5 2-3 5-5-3zm-10-3 3 4-2 3q-4 6-6 14l7-1 5 1v1q-8-4-15 0l-4 2 3-1q2-11 7-20z
7bb2ee m113 160 3 4-2 3-3-4z`],
  listen: ["42.4 23 334 334", "M0 0h400v400H0z", `b cfe4fa fcfcfe rotate(235 100 54)scale(102.60808 121.6811)skewY(8)
c 549df8 78c1fd rotate(-123 61 12)scale(76.7932 95.16334)skewX(-28)
d 4a8be2 73b5f5 matrix(19.7 -21.9 27 9.5 29 11)`, `b M18 39c2-7 10-18 15-22Q56-3 87 0a102 102 0 0 1 32 7q15 7 29 18c21 15 45 39 73 22l6-3q6 3 3 9-6 19-22 30l-16 7-6 2-2 5v2q7-8 15-5l3 3q8 1 9 10 5 4 6 10 4 20-8 38-8 11-21 16l-7 1q0 16-4 31t-13 27l-7 7-1 6q-1 15-9 27c-6 8-22 9-30 3-5-5-5-16-5-22l-21-1c-1 7-3 17-7 21-6 6-17 6-24 4-10-3-12-15-14-25l-1-13q-8-8-13-18c-32 8-47-44-10-63q-1-36 18-64a42 42 0 0 1-22-53|94 56
c M3 39c1-7 9-18 15-22Q41-3 71 0a102 102 0 0 1 32 7q15 7 29 18c22 15 45 39 73 22q3-3 7-3 5 3 2 9c-2 12-12 23-21 30l-17 7-6 2-2 5 1 2-5 9-2 4-8-14a93 93 0 0 0-55-37l-10-1h-6l-7 1v5c-2 17-19 28-35 29q-6 1-13-2l-4-1A42 42 0 0 1 3 39|109 56
2966dd M180 56a102 102 0 0 1 32 8q16 6 29 17c22 16 45 39 74 22q2-2 6-2c4 0 3 6 2 9-2 11-12 23-21 29q-8 5-16 7l-7 2h-3l-2-5-8-17-5-9-4-7c-16-24-40-46-69-52z
d m0 7 5 4q9 6 19 7A39 39 0 0 0 59 3l3-3c-2 11-12 23-21 29q-8 5-17 7l-6 2-3 1-3-6-7-17z|261 110
508ff1 M212 64q16 6 29 17c22 16 45 39 74 22v1q-7 6-15 8c-25 6-48-21-66-34l-16-10z
89b7ea M134 148a42 42 0 0 1-22-53v8l1 6q3 11 10 20c13 14 37 16 50 3q8-6 9-16 0-5-3-9l4 4 2 6 8-1-8 2v4c-1 17-18 29-34 29q-7 0-13-2z
a9d8fc M112 95c1-7 10-18 15-22q23-20 53-17l1 1 7 1c29 6 53 28 69 52l4 7 5 9v-1l-1 1-3-5-4-7q-20-29-52-44-29-14-59-3-21 9-32 29l-3 7z
89b7ea m279 148-1 5-2-4v-1z
a9d8fc M153 67c5 0 9 3 4 7q-6 2-11 6-6 2-10 6c-7 3-6-4-3-8q8-8 20-11m-25 22 2 1q0 5-4 6c-4 0-2-6 2-7m37-22q7 0 2 4c-5 1-6-3-2-4
89b7ea m134 148 4 1-5 7a106 106 0 0 0-13 55q4-2 7 2h-1c-17 1-30 19-29 35q1 10 7 17c6 8 18 10 26 3q5-3 5-10 1-6-4-11l-4-3q0-5 3-9l2-2v3l-1 6q6 4 8 12 2 12-9 20 3 7 9 13l4 5c0 8 1 26 7 32 5 6 19 6 24 1q6-10 7-22l2-1 26 1c2 6-1 20 6 24s21 2 24-6q6-14 7-29l9-9q13-18 15-43v-11l-2-2q1-2 5-2c24-2 37-29 34-52-2-9-9-9-12-1l-1 6-1-1v-4q0-6 5-9v-4h1l-2-3c-9-1-12 14-13 19q-2-14 8-21c-5-4-9 0-12 3q-8 14-5 29 5 0 9 4l1 2-3-1-7-2-3 9-2 2h-2c4-8 2-16 2-24l2-8 1-5 5-9c3-3 10-8 15-4l2 3q9 0 10 9 5 4 6 10 2 21-9 38-7 12-21 16l-7 2q0 15-4 30-3 16-13 28l-7 7-1 6q-1 15-8 26c-7 8-22 9-30 3-5-4-5-16-6-22h-20c-1 6-3 16-8 21-5 6-16 6-23 3-11-3-13-15-14-25l-1-13q-8-7-13-18c-33 8-48-43-11-63q0-34 19-64
a9d8fc m299 160 2 3-3 1zm-33-1 6 10-2 8-2-9zm29 13-2 9v-8 4l1 1zm-27 33v-4h2z
193b7d M188 164c9-1 15 15 6 18-10 0-16-16-6-18m44-8c9-1 16 14 7 18-9 1-17-15-7-18`],
  joy: ["42.4 23 334 334", "M0 0h400v400H0z", `b cfe3f9 fdfdfe rotate(224 89 51)scale(87.04871 119.73712)skewY(6)
c 4aa6fe 86c5fd matrix(-12 -64.6 98.4 -6.7 78 62)
d 387be1 61aaf9 matrix(16.4 -19 25 7.2 25 9)
e d4e6f9 fffffe rotate(-107 16 2)scale(19.12124 18.17)skewX(15)
f bfdaf8 e6f1fc rotate(239 17 6)scale(23.36035 18.5289)skewY(16)
g dfecfb fffefe matrix(-9.8 4.1 -3.3 -15.7 10 17)`, `b M30 36q4-12 14-21Q61 2 82 0l16 1a99 99 0 0 1 53 23c18 14 43 38 66 21q2-2 5-1c4 0 2 7 1 10q-5 17-20 27-11 6-23 5 5 15 6 29 3-5 9-6 4 0 7 3c13-6 25 6 22 20q-5 12-15 20-12 10-26 15l-1 1c-3 19-5 38-25 50q0 6-4 13-6 17-22 24-8 3-17 0c-11-6-12-18-7-28-8 0-12-1-20-3-4 8-11 17-21 18q-6 1-13-3c-12-9-10-26-2-37a78 78 0 0 1-17-57q-6-2-9-5c-11-8-22-19-25-33-2-9 4-20 14-22q7 0 13 4c8-4 14 3 13 11 0 3-1 2 1 6q3-11 8-20l-5-3c-12-7-18-21-17-34q0-7 3-13|90 46
c M3 36q5-12 15-21Q34 2 55 0l17 1a99 99 0 0 1 53 23c18 14 42 38 66 21q1-2 4-1c5 0 3 7 2 10q-5 17-21 27-10 6-22 5 5 15 6 29h-1l-1 5-3-7-5-9c-14-26-41-49-72-47l-8 1-1 9c-4 16-23 24-38 21l-3-1h-1l-4-1-6-3C6 76-1 62 0 49q0-7 3-13|117 46
205fdf M189 47a99 99 0 0 1 53 24c18 13 42 37 66 20l4-1c5 1 3 8 2 10q-5 17-21 27-10 5-22 6l-2-7-11-22-4-6c-13-21-33-40-57-48z
d m0 4 5 4c14 10 33 11 45-1l6-7q-5 18-21 26-10 7-22 6l-2-6z|258 100
428df4 M214 54q15 6 28 17c18 13 42 37 66 20 0 4-10 8-13 9q-14 2-27-6-22-15-43-32l-7-5zm-54 54q-7-9 0-18c21-21 54-4 72 12q24 19 38 46l6 14-1 4-3-7-5-9c-14-26-41-49-72-47l-8 2-1-1-4-8c-6-8-22-6-23 5q-1 4 1 7
5cabfd M120 82v8a36 36 0 0 0 37 35c12 0 26-9 26-23q1-3-1-6l4 8 1 1-1 8c-4 16-23 25-38 21h-3l-1-1-4-1-6-3c-11-7-18-21-17-34q0-6 3-13
b8d1f1 M157 57c1 0 6 0 5 3 0 3-5 5-7 6l-12 7c-6 4-6-2-3-5q6-8 17-11m-23 20c5 0 2 5 0 7-4 0-3-5 0-7m35-21q2-1 3 2 1 2-2 2-6 0-1-4
8fbae9 m124 191-9-5c-11-8-22-19-24-32-2-10 4-21 14-22q7-1 13 3c8-4 13 4 13 11 0 4-2 3 0 7l9-21 4 1 1 1-3 3q-12 23-13 49-5 35 18 62l-1 1-2 3c-5 9-8 24 3 30l5 2c10 1 17-8 21-15l-5-3 5 2 2-2-7-3h1l8 3q14 4 28 3-4 6-6 13-1 13 11 16c16 3 28-15 32-28l1-8 6-4c13-10 16-26 19-42v-1c-1-1-5-3-4-4h2q14-4 24-11c9-6 27-22 18-34q-2-4-7-5t-11 3q0-7-7-3-5 4-5 10l-17 11-4 2q5-10 15-14l2-1 1-3 1-4 1-1q3-5 9-6 4 0 6 3c13-6 26 6 22 20q-4 12-14 20-12 10-27 15v1c-4 20-6 38-25 50l-4 14c-5 9-13 20-23 23q-8 3-17 0-15-11-6-27c-9-1-12-1-21-4-4 8-11 17-20 18q-8 2-14-3c-11-8-9-26-2-37a78 78 0 0 1-17-57
b8d1f1 M268 216v-1c-1-1-5-3-4-4h2l-1 1h4z
e M1 8Q6-2 18 1l4 4q3-5 8-1 3 5 0 12l5 5-6 30C17 43-5 25 1 8|95 136
f M30 0q3 5 0 12l5 5-6 30C17 39-5 21 1 4l1 7q5 11 14 18c10 8 14 0 15-9q-1-5-3-7l2-7z|95 140
g m5 0 9 12 8 6c4 5-4 14-9 15l-6-2C-3 24-1 9 5 0|139 252
5cabfd m272 159 3 7-1 3-2 1z
b8d1f1 m147 248 3 4-4-3z
14337b m216 151 8 1q5 2 6 8 2 6-3 5 0-3-5-7l-1-1q-6-2-10 3l-4 3q-1 1-3-1 2-7 8-10zm-50-4q10-1 14 9 2 3-1 5-4-2-5-6l-3-2q-6-2-10 2-1 3-4 4c-4 1-2-4-1-6q4-5 10-6
b8d1f1 M193 316c15 0 68 1 78 8l2 2-1 1c-7 8-56 9-68 9h-22c-11 0-49-2-56-8l-1-2v-1q3-3 7-3l14-3q23-3 47-3M89 96c1 0 2 8 4 10l8 3-8 4c-3 2-3 8-4 9l-2-5q-4-6-9-7l-1-1 7-3c3-3 3-9 5-10m16 120c1 0 2 6 5 6l3 1c-5 3-5 2-7 8l-3-5-4-2v-1l3-1zm-29-94 1 3 5 3c-5 2-4 2-6 6l-2-4-4-2 2-1z`],
  peek: ["42.4 23 334 334", "M0 0h400v400H0z", `b d9eafb fffffd rotate(255 106 31)scale(59.69156 118.73842)skewY(-4)
c 3063de 437bf2 matrix(6.5 -20.4 70.5 10 70 43)
d 4684dd 79c0ff matrix(21 -20.8 27.8 9.6 30 10)
e cfe4fa fffffe matrix(-3.3 -15.9 22.8 -2.5 22 17)
f cee4fa fffffe matrix(-2.7 -16.8 22.8 -2.1 23 18)`, `b M18 41q7-15 19-26Q65-5 98 1c28 3 48 15 69 34q12 10 25 17 20 9 39-1c3-1 7-6 10-2q2 4 0 10c-2 11-12 23-21 29-10 7-17 8-29 9l3 7a128 128 0 0 1 7 40l-1 11 6 2c15 10 17 27-1 35q-9 4-18 0-6-2-8-8H39c-8 18-40 9-39-9 0-10 12-20 21-21q-1-32 17-57l-3-2a43 43 0 0 1-17-54|87 90
7abcf9 M105 130q7-15 19-25 28-20 61-14c28 3 48 15 69 33q12 11 25 18 20 9 39-1c3-2 7-6 10-3q2 5 0 11c-2 10-12 23-21 29-10 6-17 8-29 8l3 8a128 128 0 0 1 7 39q-4-6-6-13l-7-13c-18-32-54-62-93-51q2 11-4 20a40 40 0 0 1-42 14l-6-1-5-2-3-3a43 43 0 0 1-17-54
c M0 0c28 3 48 16 69 34q12 10 26 18 20 8 38-2c3-1 7-5 10-2 2 2 1 8 0 10-2 11-12 24-21 29q-12 10-28 9c-2-4-12-28-15-31l-1-1-3-6-6-9C53 27 31 8 5 1z|185 91
d M65 0c-2 11-12 24-21 29-10 7-17 8-29 9C14 34 4 10 1 7L0 6l7 5q13 8 28 7 14-2 24-11z|263 149
5194f4 M152 159q-3-1-4-6c-1-14 16-23 28-24 21-2 39 8 55 20a187 187 0 0 1 50 61l5 10v-1l2 14q-4-6-6-13l-7-13c-18-32-54-62-93-51v-3l-4-7q-5-5-13-5-6-1-11 4-6 7-2 14
67b0fb M105 130v10a42 42 0 0 0 43 39c18 0 36-14 30-33l4 7v3q2 11-4 20a40 40 0 0 1-42 14l-6-1-5-2-3-3a43 43 0 0 1-17-54
c5e1fa M105 130q7-15 19-25 28-20 61-14l4 1c27 6 49 26 65 48l6 9 3 5 1 2-4-5-7-8c-13-16-24-27-42-37a76 76 0 0 0-88 8 69 69 0 0 0-16 22l-2 4z
c5e1fa M150 102q11 1 3 7l-10 5-11 7q-4 2-6-1 0-4 3-6 8-11 21-12m-28 23c5 0 3 6 0 8-5 1-5-6 0-8m41-24q5-1 5 3l-2 2q-4 1-5-3zm19 55c39-11 75 19 93 51l7 13q2 7 6 13l-1 11-4-1q-9-1-16 2v-6q1-9-1-17c-6-30-36-59-68-57l-8 1-4 11c-11 22-38 27-58 15l2-3 6 1c15 4 32-1 42-14q6-9 4-20
67b0fb M282 220q2 7 6 13l-1 11-4-1v-14z
7abcf9 m125 187 5 2-2 3a85 85 0 0 0-15 51q10-2 18 6 11 8 8 21v1h1-1l-3 2 8 1h16-34c-8 17-40 9-39-9 0-10 12-20 21-21q0-32 17-57
e M22 0h3q14 2 20 15 4 7-2 9-4 1-6-1-1-4-4-7v4q1 6-3 10C17 41-10 27 4 10q7-9 18-10|91 246
7abcf9 M267 245q7-3 16-2l4 1 6 3c15 10 17 27-1 35q-9 3-18 0-5-3-8-8h-72 28l33-1-2-2h-2 2l-1-2q0-10 7-18z
f M0 21Q0 11 9 5q8-6 17-5 10 2 17 10c13 17-18 32-28 19q-4-6-2-13l-2 2-2 5q-5 4-9-2|256 246
c5e1fa m267 264-2 5q-6 4-9-1h3c5-1 5-3 8-4
fefefe M292 254q4 1 2 4l-3-3z
c5e1fa m252 269 1 2h-2 2l2 2-33 1h-78l-8-1 3-2h1-1v-1l11 1h98l5-1z
1a398b M216 210c13-1 15 18 3 21-13 2-15-18-3-21m-53-2c12 0 13 19 2 22q-8 0-10-8-1-4 2-9 2-4 6-5`],
};

// Spark's markup from compact rows: gradient "id from to transform", path
// "fill d|translate" (a one-letter fill is a gradient of the pose).
const svgOf = (pose, [, clip, grads, paths]) => {
  const p = "s" + pose[0];
  const g = grads.split("\n").map((r) => { const [id, a, b, ...t] = r.split(" "); return `<linearGradient id="${p}${id}" x1="-1" x2="1" gradientTransform="${t.join(" ")}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#${a}"/><stop offset="1" stop-color="#${b}"/></linearGradient>`; });
  const d = paths.split("\n").map((r) => { const [h, t] = r.split("|"); const i = h.indexOf(" "); const f = h.slice(0, i); return `<path fill="${f.length === 1 ? `url(#${p}${f})` : "#" + f}" d="${h.slice(i + 1)}"${t ? ` transform="translate(${t})"` : ""}/>`; });
  return `<defs>${g.join("")}<clipPath id="${p}a"><path d="${clip}"/></clipPath></defs><g clip-path="url(#${p}a)">${d.join("")}</g>`;
};
for (const pose in SPARK) SPARK[pose][1] = svgOf(pose, SPARK[pose]);

