import { useEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useOwnState, useRoomMembers, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Meta, Avatar, Only } from "@spiral/ui";
import { animate, burst, EASE, spring } from "@spiral/play";

// THE POST'S WORDS. Sent from the catalogue as they are (the post asks
// nothing first), they are the catalogue's own and speak each viewer's
// language ({ uk, ru, en }, read through `said`, § 5.81). An owner who
// changes the post with their agent may have them rewritten as plain strings
// in the owner's language: one language, as written, for every reader.
const GREETING = {
  headline: { uk: "Вітаю в Spiral!", ru: "Добро пожаловать в Spiral!", en: "Welcome to Spiral!" },
  line: {
    uk: "Як добре, що ти тут 💙 Торкнись Spark — він привітається.",
    ru: "Как здорово, что ты здесь 💙 Коснись Spark — он поздоровается.",
    en: "So glad you're here 💙 Tap Spark and he'll say hi.",
  },
};

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    hi: "👋 Привіт, Spiral!", again: "👋 Ще раз", spark: "Spark, талісман Spiral. Торкнись, щоб він привітався",
    nobody: "Ще ніхто не помахав", count: (n) => `Помахали: ${n}`, waved: "Помахали Spark:",
    hello: (name) => `Привіт, ${name}!`, hey: "Привіт!", line: "👋 привіт, Spiral!",
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    hi: "👋 Привет, Spiral!", again: "👋 Ещё раз", spark: "Spark, талисман Spiral. Коснись, чтобы он поздоровался",
    nobody: "Пока никто не помахал", count: (n) => `Помахали: ${n}`, waved: "Помахали Spark:",
    hello: (name) => `Привет, ${name}!`, hey: "Привет!", line: "👋 привет, Spiral!",
  },
  en: {
    failed: "Couldn't save that — try again",
    hi: "👋 Hi, Spiral!", again: "👋 Again", spark: "Spark, Spiral's mascot. Tap him to say hi",
    nobody: "Nobody has waved yet", count: (n) => `${n} waved`, waved: "Waved to Spark:",
    hello: (name) => `Hi, ${name}!`, hey: "Hi there!", line: "👋 hi, Spiral!",
  },
};

// The viewer's language — or, from a runtime older than the host saying it,
// the frame's own, which is the phone's.
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
// The owner's words are a string, the same for every reader; the example is
// { uk, ru, en } and follows the viewer.
const said = (words, l = language()) =>
  typeof words === "string" ? words : words?.[l] ?? words?.en ?? Object.values(words ?? {})[0] ?? "";
// The line an action writes to the card, once per language (§ 5.68).
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w, l)]));
const firstName = (name) => String(name).trim().split(/\s+/)[0] || String(name);

// Spiral's own calm look: the onboarding's white and blue, deep navy when
// the phone is dark. Spark is drawn on top; his outline is blue, so he
// reads on both.
const CSS = `
.s-root.s-scene.wl{--s-bg:radial-gradient(70% 50% at 50% 42%,rgb(255 255 255 / .95),transparent 72%),linear-gradient(180deg,#E3ECFF,#F6F8FF 70%);--s-fg:#14213D;--s-fg-muted:#45536F;--s-accent:#2E6BE6;--s-on-accent:#FFFFFF;--s-control:rgb(46 107 230 / .11);--s-control-strong:rgb(46 107 230 / .2);--s-line:rgb(20 33 61 / .14);--s-font:-apple-system,system-ui,sans-serif;--wl-glow:rgb(46 107 230 / .18);--wl-ring:#FFFFFF}
@media (prefers-color-scheme: dark){.s-root.s-scene.wl{--s-bg:radial-gradient(70% 50% at 50% 42%,rgb(46 107 230 / .34),transparent 72%),linear-gradient(180deg,#0D1730,#152850 75%);--s-fg:#F3F6FF;--s-fg-muted:#BCC8E6;--s-control:rgb(255 255 255 / .12);--s-control-strong:rgb(255 255 255 / .2);--s-line:rgb(255 255 255 / .2);--wl-glow:rgb(120 160 255 / .22);--wl-ring:#152850}}
.ws{position:relative;height:100%;display:flex;flex-direction:column;gap:clamp(4px,1.8cqh,8px);text-align:center}
.ws > *{flex:none;min-width:0}
.ws > .ws-stage{flex:1 1 0}
.ws-head{padding:0 30px;font-size:calc(clamp(19px,7.4cqmin,30px) * var(--s-type))!important;line-height:1.1!important;text-wrap:balance;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.ws-line{margin:0;font-size:calc(clamp(12px,4.2cqmin,16px) * var(--s-type));line-height:1.3;color:var(--s-fg-muted);text-wrap:balance;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.ws-stage{position:relative;min-height:0;display:flex;align-items:flex-end;justify-content:center}
.ws-glow{position:absolute;left:50%;bottom:6%;width:min(70%,90cqh);aspect-ratio:1;transform:translateX(-50%);border-radius:50%;background:radial-gradient(circle,var(--wl-glow),transparent 66%);pointer-events:none}
.ws-spark{position:relative;height:100%;aspect-ratio:1;max-width:100%;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transform-origin:50% 88%}
.ws-float{position:absolute;inset:0;animation:ws-float 4.2s var(--s-ease-in-out,ease-in-out) infinite}
.ws-spark svg{position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity .12s linear;user-select:none;pointer-events:none}
.ws-spark svg.on{opacity:1}
.ws-voice{position:absolute;inset:0;pointer-events:none}
.ws-say{position:absolute;right:0;top:4%;max-width:46%;padding:5px 11px;border-radius:14px 14px 14px 4px;background:#FFFFFF;color:#14213D;font-weight:700;font-size:calc(clamp(12px,4cqmin,15px) * var(--s-type));line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 2px 10px rgb(20 33 61 / .16);transform-origin:0 100%;pointer-events:none}
.ws-sign{display:flex;align-items:center;justify-content:center;gap:8px;min-height:22px;min-width:0}
.ws-faces{display:flex;flex:none;padding-left:6px}
.ws-faces .s-avatar{margin-left:-6px;box-shadow:0 0 0 2px var(--wl-ring)}
.ws .s-button{width:100%;font-weight:700;white-space:nowrap}
@keyframes ws-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-3%)}}
@media (prefers-reduced-motion: reduce){.ws-float{animation:none}}
.ws-list{display:flex;flex-direction:column;align-items:center;gap:4px}
html[data-spiral-viewport="expanded"] .ws{justify-content:center;gap:12px}
html[data-spiral-viewport="expanded"] .ws > .ws-stage{flex:none;height:44cqh}
`;

// What a tap makes Spark do, in turn: a hop for joy, a peek from behind
// the line, and a big wave. The same three on every phone; only the viewer's
// own taps cycle them.
const POSES = ["wave", "joy", "peek"];
const SPARKLES = ["#2E6BE6", "#7FA7F5", "#FFFFFF", "#FBBF24", "#BFD3FF"];

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state] = useSharedState();
  const [mine, setMine] = useOwnState();
  const members = useRoomMembers();
  const sound = useSound();
  const haptic = useHaptic();
  const stage = useRef(null);
  const spark = useRef(null);
  const turn = useRef(0);
  const timer = useRef(undefined);
  const [pose, setPose] = useState("wave");
  const [say, setSay] = useState(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  // PEOPLE who waved, by user id: a second tap from one person is a hop of
  // their own, not another wave (§ 5.80).
  const wavers = Object.entries(state.by ?? {}).filter(([, own]) => own?.hi).map(([id]) => id).sort();
  const count = wavers.length;
  const nameOf = (id) => members?.find((m) => m.userId === id)?.displayName ?? String(id).replace(/^@/, "").split(":")[0];

  // Spark speaks for a moment, then goes back to waving.
  const settle = (ms, line) => {
    setSay(line);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setPose("wave");
      setSay(null);
    }, ms);
  };

  const hop = (line) => {
    setPose("joy");
    animate(spark.current, [
      { transform: "translateY(0) scale(1)" },
      { transform: "translateY(2%) scale(1.06,.92)", offset: 0.18 },
      { transform: "translateY(-9%) scale(.95,1.06)", offset: 0.45 },
      { transform: "translateY(0) scale(1.05,.95)", offset: 0.78 },
      { transform: "translateY(0) scale(1)" },
    ], { duration: 760, easing: EASE.inOut, fill: "none" });
    burst(stage.current, { from: [0.5, 0.28], colors: SPARKLES, count: 22, spread: 0.5 });
    settle(1600, line);
  };
  const peek = () => {
    setPose("peek");
    animate(spark.current, [{ transform: "translateY(10%) scale(.96)" }, { transform: "none" }], { easing: spring({ stiffness: 260, damping: 14 }), fill: "none" });
    settle(1300, null);
  };
  const wave = (line) => {
    setPose("wave");
    animate(spark.current, [
      { transform: "rotate(0)" },
      { transform: "rotate(-7deg)", offset: 0.2 },
      { transform: "rotate(6deg)", offset: 0.45 },
      { transform: "rotate(-4deg)", offset: 0.7 },
      { transform: "rotate(0)" },
    ], { duration: 900, easing: EASE.inOut, fill: "none" });
    settle(1500, line);
  };

  // The viewer's own tap on Spark: the next of his three tricks.
  const poke = () => {
    const trick = POSES[turn.current % POSES.length];
    turn.current += 1;
    haptic("light");
    sound("pop");
    if (trick === "joy") hop(w.hey);
    else if (trick === "peek") peek();
    else wave(w.hey);
  };

  // Anyone's first wave: Spark greets that person by name on every phone
  // that has the post open.
  const known = useRef([]);
  useChanged(count, (n, before) => {
    if (n <= before) return;
    const fresh = wavers.find((id) => !known.current.includes(id)) ?? wavers[wavers.length - 1];
    hop(w.hello(firstName(nameOf(fresh))));
  });
  // After useChanged has read the list it knew, so the newcomer stands out.
  useEffect(() => {
    known.current = wavers;
  });

  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };
  const hi = () => {
    sound("win");
    haptic("success");
    if (mine?.hi) {
      hop(w.hey);
      return;
    }
    wrote(setMine("hi", true, summary({ line: every((w) => w.line) })));
  };

  return (
    <Scene theme="sky" className="wl">
      <style>{CSS}</style>
      <div className="ws">
        <Text variant="title" className="ws-head">{said(GREETING.headline)}</Text>
        <div className="ws-stage" ref={stage}>
          <i className="ws-glow" aria-hidden="true" />
          <div className="ws-spark" ref={spark} role="button" aria-label={w.spark} onClick={poke}>
            <div className="ws-float">
              {POSES.map((p) => <svg key={p} viewBox={SPARK[p][0]} className={p === pose ? "on" : undefined} aria-hidden="true" dangerouslySetInnerHTML={{ __html: SPARK[p][1] }} />)}
            </div>
          </div>
          <div className="ws-voice" role="status" aria-live="polite">{say && <span key={say + pose} className="ws-say s-pop">{say}</span>}</div>
        </div>
        <p className="ws-line">{said(GREETING.line)}</p>
        <div className="ws-sign">
          {count > 0 && (
            <span className="ws-faces">
              {wavers.slice(0, 5).map((id) => (
                <span key={id} style={{ display: "flex" }}><Avatar name={nameOf(id)} userId={id} src={members?.find((m) => m.userId === id)?.avatarUrl} size={22} /></span>
              ))}
            </span>
          )}
          <Meta truncate>{failed ? w.failed : count > 0 ? w.count(count) : w.nobody}</Meta>
        </div>
        <Button onPress={hi} variant={mine?.hi ? "secondary" : "primary"}>{mine?.hi ? w.again : w.hi}</Button>
        <Only in="expanded">
          <div className="ws-list">
            <Text variant="caption">{w.waved}</Text>
            {count > 0 && <Meta align="center">{wavers.map(nameOf).join(", ")}</Meta>}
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
  wave: ["44.5 24.2 350.7 350.7", "<defs><linearGradient id=\"swb\" x1=\"-1\" x2=\"1\" gradientTransform=\"rotate(224 111 56)scale(102.0035 144.5636)skewY(1)\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#cadff7\"/><stop offset=\"1\" stop-color=\"#fffefe\"/></linearGradient><linearGradient id=\"swc\" x1=\"-1\" x2=\"1\" gradientTransform=\"rotate(-34 68 -7)scale(22.2017 32.0003)skewX(-31)\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#d5e5f8\"/><stop offset=\"1\" stop-color=\"#fbfcfd\"/></linearGradient><linearGradient id=\"swd\" x1=\"-1\" x2=\"1\" gradientTransform=\"rotate(232 32 20)scale(52.90883 38.9211)skewY(29)\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#cde0f7\"/><stop offset=\"1\" stop-color=\"#fff\"/></linearGradient><linearGradient id=\"swe\" x1=\"-1\" x2=\"1\" gradientTransform=\"rotate(128 1 16)scale(10.60287 20.21856)\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#dce9fa\"/><stop offset=\"1\" stop-color=\"#fff\"/></linearGradient><linearGradient id=\"swf\" x1=\"-1\" x2=\"1\" gradientTransform=\"rotate(125 5 14)scale(13.39227 20.20315)\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#b5d2f3\"/><stop offset=\"1\" stop-color=\"#ecf4fd\"/></linearGradient><linearGradient id=\"swg\" x1=\"-1\" x2=\"1\" gradientTransform=\"matrix(27.6 -14.5 23.2 12.3 32 9)\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#357de7\"/><stop offset=\"1\" stop-color=\"#6fbffa\"/></linearGradient><clipPath id=\"swa\"><path d=\"M0 0h420v420H0z\"/></clipPath></defs><g clip-path=\"url(#swa)\"><path fill=\"url(#swb)\" d=\"m74 29 3-5C90 5 116-3 139 1a135 135 0 0 1 39 14l23 20 14 14c16 17 35 35 60 22l6-2c4 1 2 7 1 10-6 19-28 34-49 33h-7a117 117 0 0 1-1 46l-3 15c9 7 17 21 19 32q5 19-5 33c-6 8-19 11-27 5q-6 5-13 7 2 11 1 21c10 1 28 3 37 7l2 3c1 3-4 4-6 5l-11 3-27 4a603 603 0 0 1-119-2c-6-1-16-3-21-6l-2-3 1-2c5-6 33-8 41-9-3-9-7-26-8-36l-11-13c-16-23-17-49-12-76-21-20-31-34-39-62l-8-6C9 72 0 66 0 57q1-10 10-10-2-10 6-15 5-1 9 1 1-6 6-8c10-2 13 6 16 13l5-1q5 0 7 3c8 9-4 22-4 32l1 6q6 18 18 29l10-18 1-2-5-4a44 44 0 0 1-6-54\" transform=\"translate(67 53)\"/><path fill=\"#79b7f2\" d=\"M91 86q1-6 7-8c10-2 13 6 16 13l5-1q4 0 7 3c8 9-4 22-4 31l1 7q5 17 18 29l10-18 3 4c-17 22-27 64-24 93q4 29 28 48a84 84 0 0 0 44 17l17 1 2 5c2 6 6 17 12 21l7 3h8q6 0 9-5c5-5 2-17 1-24v-5l9-4 6-3-2-5-3-2c-8-5-5-14 0-21 4-4 1-10-1-15q-3-5 1-6l-2-5c-2-6 0-14 7-16h6q2-3 6-1l3-17 1-9 3 15-3 15c9 7 17 21 19 32q5 18-6 33c-5 8-18 11-26 5q-6 5-13 7 2 11 1 21c10 0 28 2 37 7l2 3c1 3-4 4-6 5l-11 3-27 4a603 603 0 0 1-119-3c-6 0-16-2-21-6l-2-2 1-2c5-6 33-8 41-9-3-9-7-26-8-36l-11-13c-16-23-17-49-12-76-21-20-31-34-39-62l-8-6c-5-6-14-12-14-21q1-9 10-10-2-10 6-15 5-1 8 1\"/><path fill=\"#b4d1f0\" d=\"M200 321h3l18 1q3 10 13 15 10 4 21 0 8-4 9-13c10 0 28 2 37 7l2 3c1 3-4 4-6 5l-11 3-27 4a603 603 0 0 1-119-3c-6 0-16-2-21-6l-2-2 1-2c5-6 33-8 41-9q4 10 15 12 10 2 19-3 7-4 7-12\"/><path fill=\"url(#swc)\" d=\"m2 22-1-5Q-2 6 8 0l6 1 5 4q23 20 20 49c-2 10-10 20-22 18-6-1-8-8-7-13l1-5-5 7c-7-3-3-11 0-16q6-8 1-15z\" transform=\"translate(265 222)\"/><path fill=\"#eff4fb\" d=\"M298 261q4 1 1 4-4-1-1-4m-97 47 15 1 5 13-18-1h-3z\"/><path fill=\"url(#swd)\" d=\"M26 20c3-2-6-15 1-19 8-5 11 6 12 12-1 1-3 8-1 9q2-6 8-10l4 1q3 1 3 3c2 7-6 18-7 26l2 8q6 18 20 32c-4 8-8 21-10 30a113 113 0 0 1-34-53l-2-7c-5-3-6-3-11-8L2 33q-4-5 0-10c5-4 11 5 13 5l1-1q-5-6-6-13-1-6 6-7c6 0 7 9 10 13\" transform=\"translate(71 82)\"/><path fill=\"#eff4fb\" d=\"M87 109q-5-7-7-13 1-6 7-7c6 0 7 9 10 12l-6 5zm-14 6 8 6 1 5z\"/><path fill=\"url(#swe)\" d=\"M0 0q18 13 40 16c0 7 1 17-5 22l-9 3Q10 42 5 25L2 9z\" transform=\"translate(156 292)\"/><path fill=\"url(#swf)\" d=\"M0 0q18 13 40 16c0 7 1 17-5 22l-9 3 2-2c5-5 2-15-2-19q-8-5-17-7L2 9z\" transform=\"translate(156 292)\"/><path fill=\"#79b7f2\" d=\"M141 82q0-2 3-5c13-20 39-27 62-23a135 135 0 0 1 38 14q14 9 24 20l14 14c15 17 35 35 59 22l7-2c4 1 2 7 1 9-7 20-28 35-49 34h-7a117 117 0 0 1-1 46l-3-15-2-10c-10-31-34-61-68-66h-11l-1 4c-4 18-24 26-40 22l-11-3-2 3-3-4 1-2-5-4a44 44 0 0 1-6-54\"/><path fill=\"#1d5be4\" d=\"M239 69c2-4 5 1 8 2l-3-2v-1q13 9 24 20l14 14c15 17 35 35 59 22l7-2c4 1 2 7 1 9-7 20-28 35-49 34h-7l-1-5-5-19-4-10-1-3q-14-35-43-59\"/><path fill=\"url(#swg)\" d=\"m0 0 8 7c16 15 41 14 55-3l3-3c-7 20-28 35-49 34l-7-1-1-5-5-19z\" transform=\"translate(283 131)\"/><path fill=\"#438bf5\" d=\"m247 71-3-2v-1q14 9 24 20l14 14c15 17 35 35 59 22-1 5-10 8-15 8-23 3-40-19-54-35l-18-19zm-68 48q-4-4-3-9c1-13 17-19 29-18 21 2 38 17 52 33q17 19 28 44l4 13c2 3 4 14 5 16l-2 13-3-15-2-10c-10-31-34-61-68-66h-11l-1 4q1-10-5-18-3-4-10-5c-10 0-18 8-13 18\"/><path fill=\"#b4d1f0\" d=\"M141 82q0-2 3-5c13-20 39-27 62-23a135 135 0 0 1 38 14v1l3 2c-3-1-6-6-8-2q29 24 43 59l-5-7q-19-34-51-53c-32-16-70-9-87 24l1-4z\"/><path fill=\"#2f6ded\" d=\"M217 57a85 85 0 0 1 27 11v1l3 2c-3-1-6-6-8-2l-17-10z\"/><path fill=\"#438bf5\" d=\"m152 140 4 3-2 3-3-4z\"/><path fill=\"#b4d1f0\" d=\"M181 63q5-1 8 2v2q-2 3-6 3l-15 7q-10 4-6-5c4-5 13-9 19-9m-26 17c5 0 2 6-1 7-5 0-2-6 1-7m40-16q7 1 3 5-8-1-3-5\"/><path fill=\"#0c2d82\" d=\"M222 177c13-1 12 17 1 20h-6c-6-4-4-14 1-18zm-49-13c12-2 12 16 1 20l-5-1c-7-2-5-12-1-16q3-3 5-3\"/></g>"],
  joy: ["42.4 23 334 334", "<defs><linearGradient id=\"sjb\" x1=\"-1\" x2=\"1\" gradientTransform=\"rotate(224 89 51)scale(87.04871 119.73712)skewY(6)\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#cfe3f9\"/><stop offset=\"1\" stop-color=\"#fdfdfe\"/></linearGradient><linearGradient id=\"sjc\" x1=\"-1\" x2=\"1\" gradientTransform=\"matrix(-12 -64.6 98.4 -6.7 78 62)\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#4aa6fe\"/><stop offset=\"1\" stop-color=\"#86c5fd\"/></linearGradient><linearGradient id=\"sjd\" x1=\"-1\" x2=\"1\" gradientTransform=\"matrix(16.4 -19 25 7.2 25 9)\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#387be1\"/><stop offset=\"1\" stop-color=\"#61aaf9\"/></linearGradient><linearGradient id=\"sje\" x1=\"-1\" x2=\"1\" gradientTransform=\"rotate(-107 16 2)scale(19.12124 18.17)skewX(15)\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#d4e6f9\"/><stop offset=\"1\" stop-color=\"#fffffe\"/></linearGradient><linearGradient id=\"sjf\" x1=\"-1\" x2=\"1\" gradientTransform=\"rotate(239 17 6)scale(23.36035 18.5289)skewY(16)\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#bfdaf8\"/><stop offset=\"1\" stop-color=\"#e6f1fc\"/></linearGradient><linearGradient id=\"sjg\" x1=\"-1\" x2=\"1\" gradientTransform=\"matrix(-9.8 4.1 -3.3 -15.7 10 17)\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#dfecfb\"/><stop offset=\"1\" stop-color=\"#fffefe\"/></linearGradient><clipPath id=\"sja\"><path d=\"M0 0h400v400H0z\"/></clipPath></defs><g clip-path=\"url(#sja)\"><path fill=\"url(#sjb)\" d=\"M30 36q4-12 14-21Q61 2 82 0l16 1a99 99 0 0 1 53 23c18 14 43 38 66 21q2-2 5-1c4 0 2 7 1 10q-5 17-20 27-11 6-23 5 5 15 6 29 3-5 9-6 4 0 7 3c13-6 25 6 22 20q-5 12-15 20-12 10-26 15l-1 1c-3 19-5 38-25 50q0 6-4 13-6 17-22 24-8 3-17 0c-11-6-12-18-7-28-8 0-12-1-20-3-4 8-11 17-21 18q-6 1-13-3c-12-9-10-26-2-37a78 78 0 0 1-17-57q-6-2-9-5c-11-8-22-19-25-33-2-9 4-20 14-22q7 0 13 4c8-4 14 3 13 11 0 3-1 2 1 6q3-11 8-20l-5-3c-12-7-18-21-17-34q0-7 3-13\" transform=\"translate(90 46)\"/><path fill=\"url(#sjc)\" d=\"M3 36q5-12 15-21Q34 2 55 0l17 1a99 99 0 0 1 53 23c18 14 42 38 66 21q1-2 4-1c5 0 3 7 2 10q-5 17-21 27-10 6-22 5 5 15 6 29h-1l-1 5-3-7-5-9c-14-26-41-49-72-47l-8 1-1 9c-4 16-23 24-38 21l-3-1h-1l-4-1-6-3C6 76-1 62 0 49q0-7 3-13\" transform=\"translate(117 46)\"/><path fill=\"#205fdf\" d=\"M189 47a99 99 0 0 1 53 24c18 13 42 37 66 20l4-1c5 1 3 8 2 10q-5 17-21 27-10 5-22 6l-2-7-11-22-4-6c-13-21-33-40-57-48z\"/><path fill=\"url(#sjd)\" d=\"m0 4 5 4c14 10 33 11 45-1l6-7q-5 18-21 26-10 7-22 6l-2-6z\" transform=\"translate(258 100)\"/><path fill=\"#428df4\" d=\"M214 54q15 6 28 17c18 13 42 37 66 20 0 4-10 8-13 9q-14 2-27-6-22-15-43-32l-7-5zm-54 54q-7-9 0-18c21-21 54-4 72 12q24 19 38 46l6 14-1 4-3-7-5-9c-14-26-41-49-72-47l-8 2-1-1-4-8c-6-8-22-6-23 5q-1 4 1 7\"/><path fill=\"#5cabfd\" d=\"M120 82v8a36 36 0 0 0 37 35c12 0 26-9 26-23q1-3-1-6l4 8 1 1-1 8c-4 16-23 25-38 21h-3l-1-1-4-1-6-3c-11-7-18-21-17-34q0-6 3-13\"/><path fill=\"#b8d1f1\" d=\"M157 57c1 0 6 0 5 3 0 3-5 5-7 6l-12 7c-6 4-6-2-3-5q6-8 17-11m-23 20c5 0 2 5 0 7-4 0-3-5 0-7m35-21q2-1 3 2 1 2-2 2-6 0-1-4\"/><path fill=\"#8fbae9\" d=\"m124 191-9-5c-11-8-22-19-24-32-2-10 4-21 14-22q7-1 13 3c8-4 13 4 13 11 0 4-2 3 0 7l9-21 4 1 1 1-3 3q-12 23-13 49-5 35 18 62l-1 1-2 3c-5 9-8 24 3 30l5 2c10 1 17-8 21-15l-5-3 5 2 2-2-7-3h1l8 3q14 4 28 3-4 6-6 13-1 13 11 16c16 3 28-15 32-28l1-8 6-4c13-10 16-26 19-42v-1c-1-1-5-3-4-4h2q14-4 24-11c9-6 27-22 18-34q-2-4-7-5t-11 3q0-7-7-3-5 4-5 10l-17 11-4 2q5-10 15-14l2-1 1-3 1-4 1-1q3-5 9-6 4 0 6 3c13-6 26 6 22 20q-4 12-14 20-12 10-27 15v1c-4 20-6 38-25 50l-4 14c-5 9-13 20-23 23q-8 3-17 0-15-11-6-27c-9-1-12-1-21-4-4 8-11 17-20 18q-8 2-14-3c-11-8-9-26-2-37a78 78 0 0 1-17-57\"/><path fill=\"#b8d1f1\" d=\"M268 216v-1c-1-1-5-3-4-4h2l-1 1h4z\"/><path fill=\"url(#sje)\" d=\"M1 8Q6-2 18 1l4 4q3-5 8-1 3 5 0 12l5 5-6 30C17 43-5 25 1 8\" transform=\"translate(95 136)\"/><path fill=\"url(#sjf)\" d=\"M30 0q3 5 0 12l5 5-6 30C17 39-5 21 1 4l1 7q5 11 14 18c10 8 14 0 15-9q-1-5-3-7l2-7z\" transform=\"translate(95 140)\"/><path fill=\"url(#sjg)\" d=\"m5 0 9 12 8 6c4 5-4 14-9 15l-6-2C-3 24-1 9 5 0\" transform=\"translate(139 252)\"/><path fill=\"#5cabfd\" d=\"m272 159 3 7-1 3-2 1z\"/><path fill=\"#b8d1f1\" d=\"m147 248 3 4-4-3z\"/><path fill=\"#14337b\" d=\"m216 151 8 1q5 2 6 8 2 6-3 5 0-3-5-7l-1-1q-6-2-10 3l-4 3q-1 1-3-1 2-7 8-10zm-50-4q10-1 14 9 2 3-1 5-4-2-5-6l-3-2q-6-2-10 2-1 3-4 4c-4 1-2-4-1-6q4-5 10-6\"/><path fill=\"#b8d1f1\" d=\"M193 316c15 0 68 1 78 8l2 2-1 1c-7 8-56 9-68 9h-22c-11 0-49-2-56-8l-1-2v-1q3-3 7-3l14-3q23-3 47-3M89 96c1 0 2 8 4 10l8 3-8 4c-3 2-3 8-4 9l-2-5q-4-6-9-7l-1-1 7-3c3-3 3-9 5-10m16 120c1 0 2 6 5 6l3 1c-5 3-5 2-7 8l-3-5-4-2v-1l3-1zm-29-94 1 3 5 3c-5 2-4 2-6 6l-2-4-4-2 2-1z\"/></g>"],
  peek: ["42.4 23 334 334", "<defs><linearGradient id=\"spb\" x1=\"-1\" x2=\"1\" gradientTransform=\"rotate(255 106 31)scale(59.69156 118.73842)skewY(-4)\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#d9eafb\"/><stop offset=\"1\" stop-color=\"#fffffd\"/></linearGradient><linearGradient id=\"spc\" x1=\"-1\" x2=\"1\" gradientTransform=\"matrix(6.5 -20.4 70.5 10 70 43)\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#3063de\"/><stop offset=\"1\" stop-color=\"#437bf2\"/></linearGradient><linearGradient id=\"spd\" x1=\"-1\" x2=\"1\" gradientTransform=\"matrix(21 -20.8 27.8 9.6 30 10)\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#4684dd\"/><stop offset=\"1\" stop-color=\"#79c0ff\"/></linearGradient><linearGradient id=\"spe\" x1=\"-1\" x2=\"1\" gradientTransform=\"matrix(-3.3 -15.9 22.8 -2.5 22 17)\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#cfe4fa\"/><stop offset=\"1\" stop-color=\"#fffffe\"/></linearGradient><linearGradient id=\"spf\" x1=\"-1\" x2=\"1\" gradientTransform=\"matrix(-2.7 -16.8 22.8 -2.1 23 18)\" gradientUnits=\"userSpaceOnUse\"><stop offset=\"0\" stop-color=\"#cee4fa\"/><stop offset=\"1\" stop-color=\"#fffffe\"/></linearGradient><clipPath id=\"spa\"><path d=\"M0 0h400v400H0z\"/></clipPath></defs><g clip-path=\"url(#spa)\"><path fill=\"url(#spb)\" d=\"M18 41q7-15 19-26Q65-5 98 1c28 3 48 15 69 34q12 10 25 17 20 9 39-1c3-1 7-6 10-2q2 4 0 10c-2 11-12 23-21 29-10 7-17 8-29 9l3 7a128 128 0 0 1 7 40l-1 11 6 2c15 10 17 27-1 35q-9 4-18 0-6-2-8-8H39c-8 18-40 9-39-9 0-10 12-20 21-21q-1-32 17-57l-3-2a43 43 0 0 1-17-54\" transform=\"translate(87 90)\"/><path fill=\"#7abcf9\" d=\"M105 130q7-15 19-25 28-20 61-14c28 3 48 15 69 33q12 11 25 18 20 9 39-1c3-2 7-6 10-3q2 5 0 11c-2 10-12 23-21 29-10 6-17 8-29 8l3 8a128 128 0 0 1 7 39q-4-6-6-13l-7-13c-18-32-54-62-93-51q2 11-4 20a40 40 0 0 1-42 14l-6-1-5-2-3-3a43 43 0 0 1-17-54\"/><path fill=\"url(#spc)\" d=\"M0 0c28 3 48 16 69 34q12 10 26 18 20 8 38-2c3-1 7-5 10-2 2 2 1 8 0 10-2 11-12 24-21 29q-12 10-28 9c-2-4-12-28-15-31l-1-1-3-6-6-9C53 27 31 8 5 1z\" transform=\"translate(185 91)\"/><path fill=\"url(#spd)\" d=\"M65 0c-2 11-12 24-21 29-10 7-17 8-29 9C14 34 4 10 1 7L0 6l7 5q13 8 28 7 14-2 24-11z\" transform=\"translate(263 149)\"/><path fill=\"#5194f4\" d=\"M152 159q-3-1-4-6c-1-14 16-23 28-24 21-2 39 8 55 20a187 187 0 0 1 50 61l5 10v-1l2 14q-4-6-6-13l-7-13c-18-32-54-62-93-51v-3l-4-7q-5-5-13-5-6-1-11 4-6 7-2 14\"/><path fill=\"#67b0fb\" d=\"M105 130v10a42 42 0 0 0 43 39c18 0 36-14 30-33l4 7v3q2 11-4 20a40 40 0 0 1-42 14l-6-1-5-2-3-3a43 43 0 0 1-17-54\"/><path fill=\"#c5e1fa\" d=\"M105 130q7-15 19-25 28-20 61-14l4 1c27 6 49 26 65 48l6 9 3 5 1 2-4-5-7-8c-13-16-24-27-42-37a76 76 0 0 0-88 8 69 69 0 0 0-16 22l-2 4z\"/><path fill=\"#c5e1fa\" d=\"M150 102q11 1 3 7l-10 5-11 7q-4 2-6-1 0-4 3-6 8-11 21-12m-28 23c5 0 3 6 0 8-5 1-5-6 0-8m41-24q5-1 5 3l-2 2q-4 1-5-3zm19 55c39-11 75 19 93 51l7 13q2 7 6 13l-1 11-4-1q-9-1-16 2v-6q1-9-1-17c-6-30-36-59-68-57l-8 1-4 11c-11 22-38 27-58 15l2-3 6 1c15 4 32-1 42-14q6-9 4-20\"/><path fill=\"#67b0fb\" d=\"M282 220q2 7 6 13l-1 11-4-1v-14z\"/><path fill=\"#7abcf9\" d=\"m125 187 5 2-2 3a85 85 0 0 0-15 51q10-2 18 6 11 8 8 21v1h1-1l-3 2 8 1h16-34c-8 17-40 9-39-9 0-10 12-20 21-21q0-32 17-57\"/><path fill=\"url(#spe)\" d=\"M22 0h3q14 2 20 15 4 7-2 9-4 1-6-1-1-4-4-7v4q1 6-3 10C17 41-10 27 4 10q7-9 18-10\" transform=\"translate(91 246)\"/><path fill=\"#7abcf9\" d=\"M267 245q7-3 16-2l4 1 6 3c15 10 17 27-1 35q-9 3-18 0-5-3-8-8h-72 28l33-1-2-2h-2 2l-1-2q0-10 7-18z\"/><path fill=\"url(#spf)\" d=\"M0 21Q0 11 9 5q8-6 17-5 10 2 17 10c13 17-18 32-28 19q-4-6-2-13l-2 2-2 5q-5 4-9-2\" transform=\"translate(256 246)\"/><path fill=\"#c5e1fa\" d=\"m267 264-2 5q-6 4-9-1h3c5-1 5-3 8-4\"/><path fill=\"#fefefe\" d=\"M292 254q4 1 2 4l-3-3z\"/><path fill=\"#c5e1fa\" d=\"m252 269 1 2h-2 2l2 2-33 1h-78l-8-1 3-2h1-1v-1l11 1h98l5-1z\"/><path fill=\"#1a398b\" d=\"M216 210c13-1 15 18 3 21-13 2-15-18-3-21m-53-2c12 0 13 19 2 22q-8 0-10-8-1-4 2-9 2-4 6-5\"/></g>"],
};
