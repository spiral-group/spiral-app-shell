import { useEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useOwnState, useRoomMembers, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Button, Meta } from "@spiral/ui";
import { animate, burst, EASE, spring } from "@spiral/play";

// The hellos Spark runs through, one a tap, each marked with its language
// (`lang`), so a phone reads it as that language and the tests know it is
// meant to be foreign. Then it lands on the viewer's own.
const HELLOS = [
  ["en", "Hello!"], ["es", "¡Hola!"], ["fr", "Bonjour !"], ["it", "Ciao!"], ["de", "Hallo!"],
  ["pt", "Olá!"], ["ja", "こんにちは！"], ["ko", "안녕하세요!"], ["tr", "Merhaba!"], ["pl", "Cześć!"],
];

// The last hello, by name, for a viewer whose phone speaks one of the
// hellos' languages but not one of the post's own (uk, ru, en).
const NAMED = {
  es: (n) => `¡Hola, ${n}!`, fr: (n) => `Bonjour, ${n} !`, it: (n) => `Ciao, ${n}!`, de: (n) => `Hallo, ${n}!`,
  pt: (n) => `Olá, ${n}!`, ja: (n) => `こんにちは、${n}さん！`, ko: (n) => `안녕하세요, ${n}님!`, tr: (n) => `Merhaba, ${n}!`, pl: (n) => `Cześć, ${n}!`,
};

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    hi: (n) => (n ? `Привіт, ${n}!` : "Привіт!"), tap: "Торкніться Spark", more: "Торкніться ще",
    line: "У Spiral ви розумієте одне одного — навіть у дзвінку", again: "↺ Ще раз",
    back: (names) => `👋 ${names}: привіт!`, said: "👋 привіт!",
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    hi: (n) => (n ? `Привет, ${n}!` : "Привет!"), tap: "Коснитесь Spark", more: "Коснитесь ещё",
    line: "В Spiral вы понимаете друг друга — даже в звонке", again: "↺ Ещё раз",
    back: (names) => `👋 ${names}: привет!`, said: "👋 привет!",
  },
  en: {
    failed: "Couldn't save that — try again",
    hi: (n) => (n ? `Hi, ${n}!` : "Hi!"), tap: "Tap Spark", more: "Tap again",
    line: "In Spiral you understand each other — even on a call", again: "↺ Again",
    back: (names) => `👋 ${names}: hi!`, said: "👋 hi!",
  },
};

const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w, l)]));
const firstName = (name) => String(name ?? "").trim().split(/\s+/)[0] || "";

// Blinks at moments drawn from the viewer's id: the same rhythm on every
// open of the post, with no Math.random.
const stream = (seed) => {
  let a = 2166136261;
  for (const c of String(seed)) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  a >>>= 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const CSS = `
.s-root.s-scene.wl{--s-bg:radial-gradient(70% 55% at 50% 52%,rgb(255 255 255 / .95),transparent 72%),linear-gradient(180deg,#F4F7FF,#E1EAFD);--s-fg:#14213D;--s-fg-muted:#45536F;--s-accent:#2E6BE6;--s-on-accent:#FFFFFF;--s-control:rgb(46 107 230 / .11);--s-control-strong:rgb(46 107 230 / .2);--s-line:rgb(20 33 61 / .14);--s-font:-apple-system,system-ui,sans-serif;--wl-link:#2559C8;--wl-shadow:rgb(20 33 61 / .14)}
@media (prefers-color-scheme: dark){.s-root.s-scene.wl{--s-bg:radial-gradient(70% 55% at 50% 52%,rgb(46 107 230 / .32),transparent 72%),linear-gradient(180deg,#0D1730,#152850);--s-fg:#F3F6FF;--s-fg-muted:#BCC8E6;--s-control:rgb(255 255 255 / .12);--s-control-strong:rgb(255 255 255 / .2);--s-line:rgb(255 255 255 / .2);--wl-link:#A9C4FF;--wl-shadow:rgb(0 0 0 / .35)}}
.wg{position:relative;height:100%;display:flex;flex-direction:column;gap:clamp(4px,1.6cqh,8px);text-align:center}
.wg > *{flex:none;min-width:0}
.wg > .wg-stage{flex:1 1 0;min-height:0}
.wg-stage{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px}
.wg-say{position:relative;z-index:1;flex:none;min-height:calc(clamp(18px,6.4cqmin,26px) * 1.25 + 18px);display:grid;place-items:center;max-width:100%}
.wg-bubble{grid-area:1/1;display:inline-flex;align-items:center;gap:8px;max-width:100%;padding:8px 14px;border-radius:999px;background:#FFFFFF;color:#14213D;box-shadow:0 4px 14px var(--wl-shadow);font-weight:750;font-size:calc(clamp(18px,6.4cqmin,26px) * var(--s-type));line-height:1.25;white-space:nowrap}
.wg-bubble b{font-weight:inherit;overflow:hidden;text-overflow:ellipsis}
.wg-bubble i{flex:none;font-style:normal;font-weight:800;font-size:11px;letter-spacing:.04em;padding:2px 6px;border-radius:999px;background:#E6EEFD;color:#2559C8}
.wg-in{animation:wg-in .5s var(--s-ease-pop,cubic-bezier(.2,.8,.2,1)) both}
.wg-out{animation:wg-out .24s var(--s-ease-in,ease-in) both;pointer-events:none}
@keyframes wg-in{from{opacity:0;transform:translateY(45%) scale(.8)}to{opacity:1;transform:none}}
@keyframes wg-out{from{opacity:1;transform:none}to{opacity:0;transform:translateY(-60%) scale(.9)}}
.wg-spark{position:relative;flex:1 1 0;min-height:0;aspect-ratio:1;max-width:100%;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.wg-hop,.wg-breath{position:absolute;inset:0;transform-origin:50% 92%}
.wg-breath{animation:wg-breath 3.8s ease-in-out infinite}
@keyframes wg-breath{0%,100%{transform:none}50%{transform:scale(1.012,1.026)}}
.wg-pose{position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity .2s linear}
.wg-pose.on{opacity:1}
.wg-pose .sk-hair{transform-box:fill-box;transform-origin:25% 90%}
.wg-pose .sk-eye{transform-box:fill-box;transform-origin:50% 50%}
.wg-foot{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:2.6em}
.wg-hint{margin:0;color:var(--wl-link);font-weight:650;font-size:calc(clamp(13px,4.2cqmin,16px) * var(--s-type))}
.wg-line{margin:0;color:var(--s-fg);font-weight:650;font-size:calc(clamp(13px,4.3cqmin,16px) * var(--s-type));line-height:1.3;text-wrap:balance;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.wg-dots{display:flex;gap:4px;justify-content:center}
.wg-dots span{width:5px;height:5px;border-radius:50%;background:var(--s-line)}
.wg-dots span.on{background:var(--s-accent)}
.wg .s-button{width:100%;font-weight:700;white-space:nowrap}
@media (prefers-reduced-motion: reduce){.wg-breath{animation:none}@keyframes wg-in{from{opacity:0}to{opacity:1}}@keyframes wg-out{from{opacity:1}to{opacity:0}}}
html[data-spiral-viewport="expanded"] .wg{justify-content:center;gap:16px}
html[data-spiral-viewport="expanded"] .wg > .wg-stage{flex:none;height:58cqh}
`;

const SPARKLES = ["#2E6BE6", "#7FA7F5", "#FFFFFF", "#FBBF24", "#BFD3FF"];

export default function App() {
  const lang = language();
  const w = WORDS[lang] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const [mine, setMine] = useOwnState();
  const members = useRoomMembers();
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;
  const nameOf = (id) => members?.find((m) => m.userId === id)?.displayName ?? String(id ?? "").replace(/^@/, "").split(":")[0];

  // Each phone walks the hellos on its own; the last step is its own
  // language. Someone who got there before opens on it.
  const last = HELLOS.length;
  const [step, setStep] = useState(null);
  const at = step ?? (mine?.hi ? last : 0);
  const [gone, setGone] = useState(null);
  const done = at >= last;
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };
  const pose = done ? "joy" : at === 0 ? "wave" : "listen";

  const spark = useRef(null);
  const hop = useRef(null);
  const stage = useRef(null);

  // Everyone else who has said hi back, for this phone's footer.
  const others = Object.entries(state.by ?? {}).filter(([id, own]) => id !== me && own?.hi).map(([id]) => id).sort();

  // A blink now and then, on the open eyes.
  useEffect(() => {
    const next = stream(`blink:${me}`);
    let timer;
    const blink = () => {
      const eyes = spark.current?.querySelectorAll(".wg-pose.on .sk-eye") ?? [];
      if (!Spiral.reducedMotion) {
        const twice = next() < 0.2;
        for (const eye of eyes) {
          animate(eye, twice
            ? [{ transform: "none" }, { transform: "scaleY(.1)", offset: 0.2 }, { transform: "none", offset: 0.45 }, { transform: "scaleY(.1)", offset: 0.7 }, { transform: "none" }]
            : [{ transform: "none" }, { transform: "scaleY(.1)", offset: 0.45 }, { transform: "none" }], { duration: twice ? 380 : 170, easing: "linear", fill: "none" });
        }
      }
      timer = setTimeout(blink, 2300 + next() * 3400);
    };
    timer = setTimeout(blink, 1200 + next() * 1500);
    return () => clearTimeout(timer);
  }, [me]);

  // A hop with a crouch, a stretch and a squash on landing; the swirl
  // lags behind and springs back.
  const jump = (height) => {
    if (Spiral.reducedMotion) return;
    animate(hop.current, [
      { transform: "none", easing: EASE.out },
      { transform: "scale(1.07,.9)", offset: 0.16, easing: EASE.out },
      { transform: `translateY(-${height}%) scale(.95,1.06)`, offset: 0.46, easing: EASE.in },
      { transform: "scale(1.08,.9)", offset: 0.74, easing: EASE.out },
      { transform: "none" },
    ], { duration: 640, fill: "none" });
    const hair = spark.current?.querySelector(".wg-pose.on .sk-hair");
    animate(hair, [{ transform: "rotate(5deg)" }, { transform: "rotate(-4deg)", offset: 0.5 }, { transform: "rotate(0deg)" }], { easing: spring({ stiffness: 120, damping: 5 }), fill: "none" });
  };

  const tap = () => {
    haptic("light");
    if (done) {
      jump(10);
      sound("pop");
      return;
    }
    const to = at + 1;
    setGone(at);
    setStep(to);
    jump(to === last ? 16 : 9);
    if (to < last) {
      sound("tick");
      return;
    }
    // The last hello is the viewer's own; the chat hears it once.
    sound("win");
    haptic("success");
    setTimeout(() => burst(stage.current, { from: [0.5, 0.4], colors: SPARKLES, count: 24, spread: 0.5 }), 260);
    if (!mine?.hi) {
      const other = members?.length === 2 ? members.find((m) => m.userId !== me)?.userId : undefined;
      wrote(setMine("hi", true, summary({ line: every((x) => x.said), mention: other })));
    }
  };
  const again = () => {
    haptic("light");
    setGone(at);
    setStep(0);
  };

  const hello = (i) => {
    if (i >= last) {
      const name = firstName(nameOf(me));
      if (!WORDS[lang] && NAMED[lang]) return <span className="wg-bubble" lang={lang}><b>{name ? NAMED[lang](name) : HELLOS.find(([c]) => c === lang)[1]}</b></span>;
      return <span className="wg-bubble"><b>{w.hi(name)}</b></span>;
    }
    const [code, word] = HELLOS[i];
    return <span className="wg-bubble" lang={code}><b>{word}</b><i aria-hidden="true">{code.toUpperCase()}</i></span>;
  };

  return (
    <Scene theme="sky" className="wl">
      <style>{CSS}</style>
      <div className="wg">
        <div className="wg-stage" ref={stage}>
          <div className="wg-say" aria-live="polite">
            {gone !== null && gone !== at && <span key={`out-${gone}-${at}`} className="wg-out" style={{ gridArea: "1/1" }} aria-hidden="true" onAnimationEnd={() => setGone(null)}>{hello(gone)}</span>}
            <span key={`in-${at}`} className={step === null ? undefined : "wg-in"} style={{ gridArea: "1/1" }}>{hello(at)}</span>
          </div>
          <div className="wg-spark" ref={spark} role="button" aria-label={w.tap} onClick={tap}>
            <div className="wg-hop" ref={hop}>
              <div className="wg-breath">
                {POSES.map(([name, box, art]) => (
                  <svg key={name} className={`wg-pose${name === pose ? " on" : ""}`} viewBox={box} aria-hidden="true" dangerouslySetInnerHTML={{ __html: art }} />
                ))}
              </div>
            </div>
          </div>
        </div>
        <div className="wg-foot">
          {done
            ? <p className="wg-line">{failed ? w.failed : w.line}</p>
            : (
              <>
                <p className="wg-hint">{at === 0 ? w.tap : w.more}</p>
                <div className="wg-dots" aria-hidden="true">{HELLOS.map(([code], i) => <span key={code} className={i <= at ? "on" : undefined} />)}</div>
              </>
            )}
        </div>
        {others.length > 0 && <Meta align="center" truncate>{w.back(others.map((id) => firstName(nameOf(id))).join(", "))}</Meta>}
        {done && <Button variant="secondary" onPress={again}>{w.again}</Button>}
      </div>
    </Scene>
  );
}

// Spark, Spiral's mascot: Pencil's vector traces of the onboarding poses
// (docs/DESIGNS/welcome-post-images/spark-vector/), not redrawn. Coordinates
// rounded to a tenth, each path's offset baked in, the clip and sizes
// dropped, ids prefixed; the swirl is grouped as `sk-hair` and the eyes
// marked `sk-eye`, so they can sway and blink. The wave trace is on a 420
// grid and the others on 400, so each keeps its own box over the same crop.
const POSES = [
  ["wave", "49 40 320 320", "<defs><linearGradient id=\"skw0\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-70.46 -73.85 100.6 -103.84 218.4 225)\"><stop offset=\"0\" stop-color=\"#cadff7\"/><stop offset=\"1\" stop-color=\"#fffefe\"/></linearGradient><linearGradient id=\"skw1\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(18.45 -12.35 6.84 33.93 280.8 258.8)\"><stop offset=\"0\" stop-color=\"#d5e5f8\"/><stop offset=\"1\" stop-color=\"#fbfcfd\"/></linearGradient><linearGradient id=\"skw2\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-15.84 -54.86 30.59 -24.06 107.5 139.4)\"><stop offset=\"0\" stop-color=\"#cde0f7\"/><stop offset=\"1\" stop-color=\"#ffffff\"/></linearGradient><linearGradient id=\"skw3\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-6.48 8.39 -15.88 -12.51 169.8 316.4)\"><stop offset=\"0\" stop-color=\"#dce9fa\"/><stop offset=\"1\" stop-color=\"#ffffff\"/></linearGradient><linearGradient id=\"skw4\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-7.66 10.98 -16.47 -11.7 174.7 309.5)\"><stop offset=\"0\" stop-color=\"#b5d2f3\"/><stop offset=\"1\" stop-color=\"#ecf4fd\"/></linearGradient><linearGradient id=\"skw5\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(27.59 -14.47 23.25 12.28 315.3 139.6)\"><stop offset=\"0\" stop-color=\"#357de7\"/><stop offset=\"1\" stop-color=\"#6fbffa\"/></linearGradient></defs><path d=\"M140.6 82c.8-1.7 1.9-3.2 2.9-4.7c13.5-19.8 39.3-27.5 62.1-23.2c4 .7 7.7 1.8 11.6 2.8c7.5 1.4 17.4 5.6 24 9.4c.4.3 3 1.8 3.3 2.1c8.7 5.2 16.3 12.1 23.4 19.3c4.6 4.9 9.3 9.8 13.8 14.7c15.7 16.6 35.5 35 59.8 21.9c1.6-1 4.1-2.8 6.1-2.3c4.2 1.1 2.5 6.9 1.3 9.5c-6.4 19.7-28.3 34.7-48.8 33.7c-1.2 0-6.7-.6-7.4-.3c1.6 9.7 2.8 23 1.3 32.8c-.3 4.2-1.1 9-1.9 13.2c-1 4.5-2.2 10.5-3.5 14.9c9.3 7.4 17.1 20.9 19.7 32.5c2.5 11.2 1.3 23.2-5.8 32.5c-5.9 7.7-18.3 11.3-26.5 5.1c-3.7 3.5-8.7 5.7-13.5 7.4c1.5 7.5 2.1 12.9 1.7 20.5c10.1.6 27.6 2.7 36.8 7.3c.9.6 2.1 1.8 2.3 2.8c.4 2.9-4.1 4.5-6.4 5.3c-3.3 1.1-7.3 2.1-10.8 2.7c-8.8 1.6-18 3.2-26.9 3.9c-19.5 1.6-39 2.2-58.5 1.9c-20.2-.2-40.5-1.1-60.5-4.2c-6.2-1-16.4-2.5-21.5-6c-.7-.5-1.5-1.3-1.6-2.3c0-.8.3-1.5.8-2.1c5-5.9 33.3-8.6 41.2-9.4c-3.4-9.2-6.8-25.9-8.1-35.8c-4.4-5-7.2-7.2-11.3-13.2c-16-23.1-16.6-49.2-11.8-75.8c-20.8-20.2-30.9-33.7-38.8-62c-2.4-1.5-5.9-3.6-7.8-5.8c-5.4-5.9-14.1-12.2-14.5-20.9c-.2-5.9 4.5-10.4 10.3-10.3c-1.4-5.9-.4-12.3 6.2-14.8c2.3-.9 5.9-.6 8.1.5c.8-3.3 3.1-6.2 6.4-7.2c10.1-2.9 13.4 5.5 15.9 12.6c1.6-1 3.3-1.4 5.2-1.3c2.8.1 5.5 1.3 7.3 3.4c7.6 8.4-4.3 22.3-4.6 31.4c0 1.5 1.1 5.4 1.5 6.9c3.5 11.1 9.4 20.3 17.6 28.5c3.5-7.3 5.7-11.2 10.3-17.8c.3-.5.9-1.2 1.3-1.7c-1.8-1.6-3.7-2.8-5.4-4.5c-14.4-14-16.4-36.9-6.3-53.9z\" fill=\"url(#skw0)\"/><path d=\"M91.4 85.6c.8-3.3 3.1-6.2 6.4-7.2c10.1-2.9 13.4 5.5 15.9 12.6c1.6-1 3.3-1.4 5.2-1.3c2.8.1 5.5 1.3 7.3 3.4c7.6 8.4-4.3 22.3-4.6 31.4c0 1.5 1.1 5.4 1.5 6.9c3.5 11.1 9.4 20.3 17.6 28.5c3.5-7.3 5.7-11.2 10.3-17.8c1.5 1 1.7 2.4 3.1 3.5c-17.2 22.7-27.6 64.7-23.7 92.9c2.8 19.6 11.7 36.8 27.6 48.9c9.9 7.4 21.8 12.2 33.8 14.6c3.4.7 6.8 1.4 10.3 1.7c2.2.2 15.6.6 16.5 1.2c1.1.8 1.8 3.4 2.3 4.7c2.4 6.8 5.9 17.6 12 21.7c2.1 1.4 4.6 2.1 7.1 2.5c2.8.5 5.3.6 8 .3c3.7-.5 7.2-1.6 9.4-4.7c4.3-5.8 2-17.3.9-24c-.2-1.5-1-3.8 0-5.1c1-1.4 7-2.9 8.9-3.9c2-.9 3.8-2.3 5.6-3.6c-.9-1.7-1.2-3.1-1.8-4.9c-.1-.3-2.9-1.1-3.4-1.5c-7.3-5.8-4.9-14.8.4-20.9c4.3-5 .7-10.9-1.4-16c-.8-1.8-2.7-5.7 1.2-5.1c-.3-1.4-1.3-3.3-1.7-4.9c-1.9-6.2-.1-14.6 6.8-16.8c1.5-.5 4.8-.5 6.3.4c.5-3.4 3.8-1.7 5.5-.6c1.4-5.9 2.7-11.2 3.4-17.2c.4-3.2.4-6.6.8-9.7c1.5 3.1 2.3 11.6 3.2 15.3c-1 4.5-2.2 10.5-3.5 14.9c9.3 7.4 17.1 20.9 19.7 32.5c2.5 11.2 1.3 23.2-5.8 32.5c-5.9 7.7-18.3 11.3-26.5 5.1c-3.7 3.5-8.7 5.7-13.5 7.4c1.5 7.5 2.1 12.9 1.7 20.5c10.1.6 27.6 2.7 36.8 7.3c.9.6 2.1 1.8 2.3 2.8c.4 2.9-4.1 4.5-6.4 5.3c-3.3 1.1-7.3 2.1-10.8 2.7c-8.8 1.6-18 3.2-26.9 3.9c-19.5 1.6-39 2.2-58.5 1.9c-20.2-.2-40.5-1.1-60.5-4.2c-6.2-1-16.4-2.5-21.5-6c-.7-.5-1.5-1.3-1.6-2.3c0-.8.3-1.5.8-2.1c5-5.9 33.3-8.6 41.2-9.4c-3.4-9.2-6.8-25.9-8.1-35.8c-4.4-5-7.2-7.2-11.3-13.2c-16-23.1-16.6-49.2-11.8-75.8c-20.8-20.2-30.9-33.7-38.8-62c-2.4-1.5-5.9-3.6-7.8-5.8c-5.4-5.9-14.1-12.2-14.5-20.9c-.2-5.9 4.5-10.4 10.3-10.3c-1.4-5.9-.4-12.3 6.2-14.8c2.3-.9 5.9-.6 8.1.5z\" fill=\"#79b7f2\"/><path d=\"M200.1 320.8l.1.5c1 .2 2.2.1 3.2.1c5.8 0 11.7-.2 17.4.1c2.7 6.4 6.3 12.9 13.1 15.5c6.4 2.4 14.6 2.6 20.9-.1c5.9-2.4 8.5-7 9.4-13.1c10.1.6 27.6 2.7 36.8 7.3c.9.6 2.1 1.8 2.3 2.8c.4 2.9-4.1 4.5-6.4 5.3c-3.3 1.1-7.3 2.1-10.8 2.7c-8.8 1.6-18 3.2-26.9 3.9c-19.5 1.6-39 2.2-58.5 1.9c-20.2-.2-40.5-1.1-60.5-4.2c-6.2-1-16.4-2.5-21.5-6c-.7-.5-1.5-1.3-1.6-2.3c0-.8.3-1.5.8-2.1c4.9-5.9 33.3-8.6 41.2-9.4c2.6 6.7 7.3 11.3 14.5 12.5c6.4 1.1 14.1.9 19.7-2.7c4.7-3.1 5.8-7.5 6.8-12.7z\" fill=\"#b4d1f0\"/><path d=\"M267.8 244.4c-.3-1.4-1.3-3.3-1.7-4.9c-1.9-6.2-.1-14.6 6.8-16.8c1.5-.5 4.8-.5 6.3.4c1.3 1.9 3.8 3.2 5.5 4.8c13.4 12.1 23.1 29.8 19.6 48.3c-1.9 10.5-10.1 20.4-21.8 18.2c-6.2-1.2-8.3-7.7-7.2-13.2c.4-1.7.7-3.5 1.1-5.3c-2.4 2.4-3.3 4-4.7 7.2c-7.7-2.7-3.8-11.1-.2-15.5c4.5-5.4 3.2-9.8.6-15.7c-.9-2.2-2.8-5.5-4.3-7.5z\" fill=\"url(#skw1)\"/><path d=\"M298.2 260.6c2.6.2 2.9 2.8 1.3 4.6c-2.9-.5-3.1-2.7-1.3-4.6z\" fill=\"#eff4fb\"/><path d=\"M200.9 308.4c5.1.4 9.9.7 15.1.7c.9 3 3.4 9.5 4.8 12.4c-5.7-.3-11.6-.1-17.4-.1c-1 0-2.2.1-3.2-.1l-.1-.5c.5-3.5.8-8.7.8-12.4z\" fill=\"#eff4fb\"/><path d=\"M97.2 101.4c2.3-1.5-5.9-14.6.2-18.3c8.1-5 11.3 5.9 12.5 11.5c-.8 1.7-2.8 8.5-.8 9.5c1.8-3.9 2.6-8.2 7.5-10.2c1.1-.4 3.6 0 4.7.6c1.4.7 2.4 2.1 2.8 3.6c1.6 6.5-6.6 18.2-6.9 25.3c-.1 3.1.5 5.6 1.5 8.7c3.7 12.2 10.7 23.1 19.9 31.8c-3.3 8-8.2 21.2-9.6 29.8c-13.9-12.6-24.9-26.8-31.5-44.5c-1.1-2.9-2-5.7-2.8-8.7c-.5-1.8-1.1-4.6-1.8-6.3c-5.3-3.6-5.9-3.1-10.7-8.5c-3.1-3-7.2-6.9-9.4-10.4c-1.9-3.1-3.3-7.4.1-10.3c4.9-4.3 11.2 4.8 13.4 5.1c.5-.5.3-.2.3-1c-2.5-4.1-5.6-8.6-6.1-13.6c-.4-3.7 2.2-7 6.1-6.8c6.2.2 7.1 9.1 10.6 12.7z\" fill=\"url(#skw2)\"/><path d=\"M86.6 109.1c-2.5-4.1-5.6-8.6-6.1-13.6c-.4-3.7 2.2-7 6.1-6.8c6.2.2 7.1 9.1 10.6 12.7c-2.3 1.3-4.5 2.9-6.7 4.4c-.8.5-2.9 3.2-3.9 3.3z\" fill=\"#eff4fb\"/><path d=\"M72.9 115.3c1.1.4 7 4.7 8.2 5.6c.2 1.8.6 3.1 1.1 4.8c-3.1-3-7.2-6.9-9.3-10.4z\" fill=\"#eff4fb\"/><path d=\"M156 291.6c11.3 8 26.4 14.4 40.3 15.9c-.5 6.7.4 17-5 21.6c-2.7 2.3-5.9 2.7-9.3 3.1c-12.3.5-17.1-3.6-20.6-15.4c-1.7-5.6-2.7-10.9-3.8-16.6c-.7-2.4-1.1-6-1.6-8.6z\" fill=\"url(#skw3)\"/><path d=\"M156 291.6c11.3 8 26.4 14.4 40.3 15.9c-.5 6.7.4 17-5 21.6c-2.7 2.3-5.9 2.7-9.3 3.1c.7-.6 1.4-1.4 2.1-2.1c4.5-4.9 2.3-14.3-2.6-18.3c-4.7-3.9-11.5-4.7-16.8-7.5c-1.4-.7-6.3-4.2-7.1-4.1c-.7-2.4-1.1-6-1.6-8.6z\" fill=\"url(#skw4)\"/><g class=\"sk-hair\"><path d=\"M140.6 82c.8-1.7 1.9-3.2 2.9-4.7c13.5-19.8 39.3-27.5 62.1-23.2c4 .7 7.7 1.8 11.6 2.8c7.5 1.4 17.4 5.6 24 9.4c.4.3 3 1.8 3.3 2.1c8.7 5.2 16.3 12.1 23.4 19.3c4.6 4.9 9.3 9.8 13.8 14.7c15.7 16.6 35.5 35 59.8 21.9c1.6-1 4.1-2.8 6.1-2.3c4.2 1.1 2.5 6.9 1.3 9.5c-6.4 19.7-28.3 34.7-48.8 33.7c-1.2 0-6.7-.6-7.4-.3c1.6 9.7 2.8 23 1.3 32.8c-.3 4.2-1.1 9-1.9 13.2c-.9-3.7-1.7-12.2-3.2-15.3c.2-2-1.7-7.4-2.3-9.6c-9.7-30.6-33.6-61.2-67.3-65.7c-4-.6-7.7-.5-11.8-.5c-.1 1.7-.2 2.8-.5 4.5c-3.6 18-23.8 25.7-40.4 22.2c-3.5-.8-7-2-10.3-3.7c-.8.9-1.4 1.8-2.2 2.8c-1.4-1.1-1.6-2.5-3.1-3.5c.3-.5.9-1.2 1.3-1.7c-1.8-1.6-3.7-2.8-5.4-4.5c-14.4-14-16.4-36.9-6.3-53.9z\" fill=\"#79b7f2\"/><path d=\"M238.9 69c2.3-4.3 4.9 1.1 7.6 2.3c-.7-.8-2.2-1.6-2.4-2.6l.4-.3c8.7 5.2 16.3 12.1 23.4 19.3c4.6 4.9 9.3 9.8 13.8 14.7c15.7 16.6 35.5 35 59.8 21.9c1.6-1 4.1-2.7 6.1-2.3c4.2 1.1 2.5 6.9 1.3 9.5c-6.4 19.7-28.3 34.7-48.8 33.7c-1.2 0-6.7-.6-7.4-.3c0-.5-.8-4.5-1-5.2c-1.3-6.4-3-12.7-5.1-19c-1.1-3.4-2.5-6.7-3.5-10.1c-.4-.8-.8-1.5-1.2-2.3c-8.7-23.3-23.5-43.8-43-59.3z\" fill=\"#1d5be4\"/><path d=\"M283.1 130.6c2.4 2 5 5.2 7.5 7.4c16.7 14.6 41.7 13.7 56-3.8c.4-.5 1.8-2.4 2.3-2.7c-6.4 19.7-28.3 34.7-48.8 33.7c-1.2 0-6.7-.6-7.4-.3c0-.5-.8-4.5-1-5.2c-1.3-6.4-3-12.7-5.1-19c-1.1-3.4-2.5-6.7-3.5-10.1z\" fill=\"url(#skw5)\"/><path d=\"M246.5 71.3c-.7-.8-2.2-1.6-2.4-2.6l.4-.3c8.7 5.2 16.3 12.1 23.4 19.3c4.6 4.9 9.3 9.8 13.8 14.7c15.7 16.6 35.5 35 59.8 21.9c-1.7 4.2-11 7.5-15.2 8.1c-23.5 3-40.8-19.8-54.6-35.4c-6-6.6-11.5-13.1-18-19.2c-1.7-1.6-5-5-6.9-6.3l-.3-.2z\" fill=\"#438bf5\"/><path d=\"M179.2 118.9c-2.3-2.5-3.9-5.2-3.6-8.7c1.4-13.6 17.6-19.1 29.2-18c21.4 1.9 38.4 16.9 51.9 32.4c11.2 12.9 21 28.6 27.9 44.3c1.9 4.4 3.3 8.7 4.9 13.1c1.1 3 3.3 14.5 4.5 15.7c-.3 4.2-1.1 9-1.9 13.2c-.9-3.7-1.7-12.2-3.2-15.3c.2-2-1.7-7.4-2.3-9.6c-9.7-30.6-33.6-61.2-67.3-65.7c-4-.6-7.7-.5-11.8-.5c-.1 1.7-.2 2.8-.5 4.5l-.3-.1c.4-7.2.7-12-4.4-17.7c-2.7-3-6.6-4.9-10.6-5.1c-9.6-.5-18 8.1-12.5 17.5z\" fill=\"#438bf5\"/><path d=\"M140.6 82c.8-1.7 1.9-3.2 2.9-4.7c13.5-19.8 39.3-27.5 62.1-23.2c4 .7 7.7 1.8 11.6 2.8c7.5 1.4 17.4 5.6 24 9.4c.4.3 3 1.8 3.3 2.1l-.4.3c.2 1 1.7 1.8 2.4 2.6c-2.7-1.2-5.3-6.6-7.6-2.3c19.5 15.5 34.3 36 43 59.3c-.5-.2-4.2-6.8-4.7-7.8c-13.1-21.9-28.7-40.8-51.7-52.6c-31.3-16.1-69.7-9.1-86.3 24.3c.1-1.7.2-2.9.5-4.5c.2-1.5 1-4.5.9-5.7z\" fill=\"#b4d1f0\"/><path d=\"M217.2 56.9c7.5 1.4 17.4 5.6 24 9.4c.4.3 3 1.8 3.3 2.1l-.4.3c.2 1 1.7 1.8 2.4 2.6c-2.7-1.2-5.3-6.6-7.6-2.3c-5.1-3.8-10.6-7.2-16.5-9.7c-1.5-.6-3.9-1.5-5.2-2.4z\" fill=\"#2f6ded\"/><path d=\"M152.3 140.4c.9.5 3.2 1.8 4 2.4c-.8.9-1.4 1.8-2.2 2.8c-1.4-1.1-1.6-2.5-3.1-3.5c.3-.5.9-1.2 1.3-1.7z\" fill=\"#438bf5\"/><path d=\"M180.8 62.6c2-.4 6.9 0 8 2c.3.6.4 1.3.2 1.9c-.6 2.2-4 3.4-6 4c-5.7 1.5-10.1 3.6-15.3 6.3c-5.9 3.3-10 1.1-5.8-4.9c3.6-5 12.8-8.5 18.9-9.3z\" fill=\"#b4d1f0\"/><path d=\"M155.3 80c5 .3 2 5.7-1.1 7.3c-4.7-.2-2.7-5.9 1.1-7.3z\" fill=\"#b4d1f0\"/><path d=\"M195.2 63.8c4.3-.3 6.9 2.9 2.5 4.7c-4.1.2-7-2.6-2.5-4.7z\" fill=\"#b4d1f0\"/></g><path class=\"sk-eye\" d=\"M221.8 176.8c12.7-1.2 12.1 17.1.8 20.5c-1.6.3-3.7 0-5.1-.7c-6.7-3.6-4.9-13.8.3-17.9c1.5-1.1 2.4-1.4 4-1.9z\" fill=\"#0c2d82\"/><path class=\"sk-eye\" d=\"M172.5 163.7c12.6-1.4 12.3 16 1.3 20c-1.6.3-3.2.3-4.7-.4c-6.7-2.8-5.4-12.4-1.1-16.8c1.5-1.6 2.6-2.1 4.5-2.8z\" fill=\"#0c2d82\"/>"],
  ["listen", "46.7 38.1 304.8 304.8", "<defs><linearGradient id=\"skl0\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-45.94 -93.21 99.28 -70.36 207 223.2)\"><stop offset=\"0\" stop-color=\"#cfe4fa\"/><stop offset=\"1\" stop-color=\"#fcfcfe\"/></linearGradient><linearGradient id=\"skl1\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-41.81 -64.42 101.72 -18.06 193.9 126.5)\"><stop offset=\"0\" stop-color=\"#549df8\"/><stop offset=\"1\" stop-color=\"#78c1fd\"/></linearGradient><linearGradient id=\"skl2\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(19.69 -21.85 27.02 9.46 290 120.7)\"><stop offset=\"0\" stop-color=\"#4a8be2\"/><stop offset=\"1\" stop-color=\"#73b5f5\"/></linearGradient></defs><path d=\"M112 95c1.4-6.7 9.9-17.7 14.9-22.2c15.6-13.5 33.1-17.3 53.4-16.3c8.6.1 19.1 2.8 27.1 5.4c1 .3 4.1 1.4 4.7 1.8c10.3 3.8 20.6 10.7 29.4 17.2c21.5 15.9 44.9 39 73.1 22.1c1.8-1.2 4.2-3 6.4-2.5c4.5 1 3.3 6.3 2.3 9.3c-2.2 11-11.9 22.9-21.3 29c-5 3.3-10.6 5.8-16.4 7.5c-1.5.4-5.4 1.2-6.5 1.6c-.4 1.8-1.1 3.8-1.5 5.4l.3 2.1c3.3-3.9 9.7-8.3 14.8-4.6c1.1.8 1.8 1.8 2.5 2.9c5.9-.2 8.7 4.4 9.4 9.5c3.8 2.3 5.4 6.1 6.2 10.3c2.3 12.7-1.3 27.2-8.5 37.7c-5.1 7.6-12.5 13.2-21.1 16c-2.2.7-4.5 1.1-6.7 1.5c-.2 10.3-1.5 20.5-4.1 30.5c-2.4 10-6.9 19.4-13.1 27.5c-1.6 2.2-4.7 5.8-7 7.1c-.4 1.9-.5 4-.9 5.9c-1.7 9.2-3.1 18.9-8.9 26.5c-6.1 8-22 8.8-29.5 2.7c-5.3-4.2-5.3-15.5-5.7-22.1c-6.8.2-13.7.2-20.6-.2c-1 6.3-2.9 16.4-7.2 21.2c-5.5 5.9-16.4 5.8-23.4 3.6c-11-3.5-13-15.4-14.1-25.2c-.4-4.3-.8-8.7-1-13c-5.4-5.4-10.3-10.6-13-18.1c-32.8 8.4-47.8-43.5-10.6-63c0-23.5 5.4-44.5 18.3-64.3c-13-5.7-22-18.5-23.9-32.4c-.9-6.2-.3-14.6 2.2-20.4z\" fill=\"url(#skl0)\"/><g class=\"sk-hair\"><path d=\"M112 95c1.4-6.7 9.9-17.7 14.9-22.2c15.6-13.5 33.1-17.3 53.4-16.3c8.6.1 19.1 2.8 27.1 5.4c1 .3 4.1 1.4 4.7 1.8c10.3 3.8 20.6 10.7 29.4 17.2c21.5 15.9 44.9 39 73.1 22.1c1.8-1.2 4.2-3 6.4-2.5c4.5 1 3.3 6.3 2.3 9.3c-2.2 11-11.9 22.9-21.3 29c-5 3.3-10.6 5.8-16.4 7.5c-1.5.4-5.4 1.2-6.5 1.6c-.4 1.8-1.1 3.8-1.5 5.4l.3 2.1c-2 3-3.5 5.5-4.8 8.9c-.3.9-1 4.1-1.4 4.4l-.1-.1c-1.2-3-3.7-7.1-5.5-9.8c-.6-1.2-2-3.2-2.8-4.4c-12.5-17.4-33.1-33.1-54.5-37.2c-3.3-.6-6.7-.9-10.1-.9c-1.3 0-4.9.2-5.8 0c-1.8.6-5.6 1-7.8 1.4c.1 1.5.2 3.3.1 4.7c-1.6 17-18.5 28.3-34.6 28.8c-4 .1-9.2-.2-12.9-1.7c-1.6-.6-2.5-.9-4-1.7c-13-5.7-22-18.5-23.9-32.4c-.9-6.2-.3-14.6 2.2-20.4z\" fill=\"url(#skl1)\"/><path d=\"M180.3 56.5c8.6.1 19.1 2.8 27.1 5.4c1 .3 4.1 1.4 4.7 1.8c10.3 3.8 20.6 10.7 29.4 17.2c21.5 15.9 44.9 39 73.1 22.1c1.8-1.2 4.2-3 6.4-2.5c4.5 1 3.3 6.3 2.3 9.3c-2.2 11-11.9 22.9-21.3 29c-5 3.3-10.6 5.8-16.4 7.5c-1.5.4-5.4 1.2-6.5 1.6c-1.1.5-1.6.6-2.9.5c-.8-1.1-1.8-4.4-2.4-5.8c-1.6-3.7-5.4-13.7-7.4-16.6c-1.6-2.9-3.6-6.5-5-9.3c-1.1-1-3.4-5.4-4.4-6.8c-16.4-24.2-40.2-45.5-69.3-51.9c-2.4-.6-4.8-.8-7.1-1.5l-.3 0z\" fill=\"#2966dd\"/><path d=\"M261.4 116.7c.6.3 4.2 3.2 5.2 3.8c5.6 4.1 12.1 6.6 18.9 7.3c11.6 1.4 23.2-2.6 31.5-10.8c1.2-1.2 2.4-2.5 3.5-3.8c.6-.7 2.2-3 2.8-3.4c-2.2 11-11.9 22.9-21.3 29c-5 3.3-10.6 5.8-16.4 7.5c-1.5.4-5.4 1.2-6.5 1.6c-1.1.5-1.6.6-2.9.5c-.8-1.1-1.8-4.4-2.4-5.8c-1.6-3.7-5.4-13.7-7.4-16.6c-1.6-2.9-3.6-6.5-5-9.3z\" fill=\"url(#skl2)\"/><path d=\"M212.1 63.7c10.3 3.8 20.6 10.7 29.4 17.2c21.5 15.9 44.9 39 73.1 22.1l.1.2c0 .2-.1.4-.2.6c-3.1 3.9-9.9 6.9-14.4 8c-25 6-48.5-20.4-66.5-33.7c-5-3.7-10-6.9-15.2-10.1c-1.8-1.1-3.6-2.1-5.4-3.2c-.8-.4-.7-.4-.9-1.1z\" fill=\"#508ff1\"/><path d=\"M133.7 147.8c-13-5.7-22-18.5-23.9-32.4c-.9-6.2-.3-14.6 2.2-20.4c.3 1.3.1 6.4.3 8.5c0 1.5.4 4 .7 5.5c1.6 7.4 5.2 14.3 10.4 19.9c12.6 13.8 36.2 16.1 50.1 3.1c4.3-4.1 8-10.1 8.3-16.3c.1-2.2-1-7.1-2.4-8.6c-.1-.1-.2-.2-.3-.3l.1-.1c.8.3 3.1 3.1 3.5 4c1 1.8 2 4.5 2.4 6.5c1.4.4 5.2-1.4 7.8-.9c-1.8.6-5.6 1-7.8 1.4c.1 1.5.2 3.3.1 4.7c-1.6 17-18.5 28.3-34.6 28.8c-4 .1-9.2-.2-12.9-1.7c-1.6-.6-2.5-.9-4-1.7z\" fill=\"#89b7ea\"/><path d=\"M112 95c1.4-6.7 9.9-17.7 14.9-22.2c15.6-13.5 33.1-17.3 53.4-16.3l.3 0c2.3.7 4.7.9 7.1 1.5c29.1 6.4 52.9 27.7 69.3 51.9c1 1.4 3.3 5.8 4.4 6.8c1.4 2.8 3.4 6.4 5 9.3l-.2 0l-.7-1c-.5.1-.2 0-.8.6c-.9-1.4-1.7-3.2-2.6-4.7c-1.4-2.4-2.8-4.6-4.4-6.8c-13.2-18.6-31-35.1-51.9-44.5c-18.4-8.3-39.9-10.1-58.9-2.7c-14.3 5.4-25.3 15.7-31.8 29.5c-1.1 2.3-1.8 4.9-2.8 7.1c-.2-2.1 0-7.2-.3-8.5z\" fill=\"#a9d8fc\"/><path d=\"M279.1 147.9c-.4 1.8-1.1 3.8-1.5 5.4c-.7-.8-1.6-3.4-1.7-4.6l.3-.3c1.3.1 1.8 0 2.9-.5z\" fill=\"#89b7ea\"/><path d=\"M152.9 67.5c4.9-.8 8.7 2.6 3.7 6.2c-3.2 2.2-7.6 3.7-11 5.8c-3.1 1.9-6.1 4.3-9.3 6.1c-7 3-6.2-3.5-3.1-7.2c4.9-5.9 12.1-10 19.7-10.9z\" fill=\"#a9d8fc\"/><path d=\"M127.7 88.9c.2 0 .4 0 .6 0c.6.1 1.2.5 1.5 1.1c1.4 2.1-1.5 5.5-3.5 6.5c-4.2-.1-2.7-6.2 1.4-7.6z\" fill=\"#a9d8fc\"/><path d=\"M165.4 66.6c4.1-.2 5.7 2.8 1.4 4.5c-4.7.4-5.8-3.2-1.4-4.5z\" fill=\"#a9d8fc\"/></g><path d=\"M133.7 147.8c1.5.8 2.4 1.1 4 1.7c-1.1.9-3.9 5.5-4.6 6.7c-6.9 12.4-11.2 26-12.8 40c-.5 4.4-.8 10.2-.8 14.6c2.3-.4 7-.8 7.9 2c-.6.2-.5.1-1 .1c-17 1.3-30.2 18.8-29.1 35.4c.4 6.4 2.4 12.1 6.7 16.9c6.4 7.4 18.5 10.2 26.3 3.2c3-2.7 4.8-6.5 5-10.6c.2-3.8-1.2-7.6-3.8-10.5c-1.6-1.6-2.5-2.1-4.1-3.4c-.2-3.9.4-6.2 3-9.2c.5-.6 1.1-1.2 1.7-1.5l.4.1c.3.8-.1 2.1-.4 3c-.7 2-1.2 3.7-1.5 5.8c4.3 2.7 7.3 7 8.3 12c1.7 8-2.5 15.2-9.1 19.6c2.8 5.4 4.6 8.8 8.9 13.3c1.3 1.4 3.6 3.4 4.7 4.5c0 8.7.6 26.4 6.7 32.9c4.9 5.1 19.2 6 24.2.6c5-5.9 4.5-14.9 7-22c.2-.5 1.4-.7 1.8-.7c8.8 1.1 17 .6 25.8.2l.1.3c1.8 6.1-1 20.3 6 24c7.3 3.8 20.6 2.2 24.3-6.2c3.4-7.9 6.1-19.8 6.8-28.3c2.8-3.3 5.7-5.3 8.5-9c9.4-12.5 13.4-27.7 15-43c.3-3.2.7-8.2.7-11.4c-1.2-.7-1.8-.9-2.3-2.2c.2-2.1 3.2-1.4 4.7-1.6c24.7-2.6 37.8-29.1 34-51.8c-1.6-9-8.4-9.3-11.3-1.2c-1.3 1.2-1 4.1-1.9 5.6c-.3-.2-.3-.3-.7-.4c-.5-1.8.3-3.4-.1-4.1c.5-3.8 2.3-7.1 5.5-9.3c0-1-.3-3.2 0-3.9l.9 0l.3-.5c-.6-.9-1.8-2.2-2.9-2.3c-8.1-.8-11.9 13.6-12.4 19.3c-.3-.2-.5-.2-.5-.7c-1-7.6 1.6-16.5 8.1-21c-4.3-3.5-9-.1-11.7 3.6c-6.2 8.6-6.1 18.5-5.4 28.6c3.8.2 6.9 1.1 9.2 4.3c.5.7 1 1 1.2 1.9c-.7.1-2-1.3-3.5-1.7c-2.8-.8-4.1-1.1-7-1.1c-.2 3.2-.5 6.1-2.6 8.7c-.6.8-1.4 1.4-1.9 2c-1 .1-1.1 0-1.8-.6c4.1-7.7 2-15.3 2.1-23.8c.6-2.1.5-5.2 1.3-8.1l.1.1c.4-.3 1.1-3.5 1.4-4.4c1.3-3.4 2.8-5.9 4.8-8.9c3.3-3.9 9.7-8.3 14.8-4.6c1.1.8 1.8 1.8 2.5 2.9c5.9-.2 8.7 4.4 9.4 9.5c3.8 2.3 5.4 6.1 6.2 10.3c2.3 12.7-1.3 27.2-8.5 37.7c-5.1 7.6-12.5 13.2-21.1 16c-2.2.7-4.5 1.1-6.7 1.5c-.2 10.3-1.5 20.5-4.1 30.5c-2.4 10-6.9 19.4-13.1 27.5c-1.6 2.2-4.7 5.8-7 7.1c-.4 1.9-.5 4-.9 5.9c-1.7 9.2-3.1 18.9-8.9 26.5c-6.1 8-22 8.8-29.5 2.7c-5.3-4.2-5.3-15.5-5.7-22.1c-6.8.2-13.7.2-20.6-.2c-1 6.3-2.9 16.4-7.2 21.2c-5.5 5.9-16.4 5.8-23.4 3.6c-11-3.5-13-15.4-14.1-25.2c-.4-4.3-.8-8.7-1-13c-5.4-5.4-10.3-10.6-13-18.1c-32.8 8.4-47.8-43.5-10.6-63c0-23.5 5.4-44.5 18.3-64.3z\" fill=\"#89b7ea\"/><path d=\"M299.4 159.5c.6 1.1 1 2.2 1.4 3.4c-1.1.3-1.6.4-2.6 1c0-1-.3-3.2 0-3.9l.9 0l.3-.5z\" fill=\"#a9d8fc\"/><path d=\"M266.1 158.8c1.8 2.7 4.3 6.8 5.5 9.8c-.8 2.9-.7 6-1.3 8.1c-.7-2.3-1.5-6.3-2-8.8c-.6-2.4-1.9-6.9-2.2-9.1z\" fill=\"#a9d8fc\"/><path d=\"M295.4 172.1c-.5 1.8-1.6 8.2-2.2 8.9c-1.2-.7-1.2-6.7-.5-7.8c.4.7-.4 2.3.1 4.1c.4.1.4.2.7.4c.9-1.5.6-4.4 1.9-5.6z\" fill=\"#a9d8fc\"/><path d=\"M267.6 204.5c.1-.8.1-3.5.6-4c.7.6.8.7 1.8.6c-.8 1.3-1.5 2-2.4 3.4z\" fill=\"#a9d8fc\"/><path class=\"sk-eye\" d=\"M187.7 163.9c9.2-.5 15.7 15.3 6 18.1c-10 .3-15.7-15.5-6-18.1z\" fill=\"#193b7d\"/><path class=\"sk-eye\" d=\"M232.2 155.9c9.3-.6 15.7 14.6 6.5 18c-9.2 1.5-16.4-15.3-6.5-18z\" fill=\"#193b7d\"/>"],
  ["joy", "46.7 38.1 304.8 304.8", "<defs><linearGradient id=\"skj0\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-54.63 -68.75 83.12 -86.19 207.8 195.4)\"><stop offset=\"0\" stop-color=\"#cfe3f9\"/><stop offset=\"1\" stop-color=\"#fdfdfe\"/></linearGradient><linearGradient id=\"skj1\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-12.05 -64.55 98.35 -6.7 195.2 108.4)\"><stop offset=\"0\" stop-color=\"#4aa6fe\"/><stop offset=\"1\" stop-color=\"#86c5fd\"/></linearGradient><linearGradient id=\"skj2\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(16.38 -18.96 25 7.2 283.1 109.5)\"><stop offset=\"0\" stop-color=\"#387be1\"/><stop offset=\"1\" stop-color=\"#61aaf9\"/></linearGradient><linearGradient id=\"skj3\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-5.33 -18.38 16.03 -9.89 113.3 153.9)\"><stop offset=\"0\" stop-color=\"#d4e6f9\"/><stop offset=\"1\" stop-color=\"#fffffe\"/></linearGradient><linearGradient id=\"skj4\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-7.55 -22.71 15.9 -9.51 115.6 163.5)\"><stop offset=\"0\" stop-color=\"#bfdaf8\"/><stop offset=\"1\" stop-color=\"#e6f1fc\"/></linearGradient><linearGradient id=\"skj5\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-9.85 4 -3.28 -15.68 149.4 267.6)\"><stop offset=\"0\" stop-color=\"#dfecfb\"/><stop offset=\"1\" stop-color=\"#fffefe\"/></linearGradient></defs><path d=\"M120 82.2c2.5-7.5 8.8-16.1 14.7-21.3c10.5-8.9 23.7-14.1 37.5-14.6c6.4-.2 10.4.3 16.6.8c7.5 1 14.5 2.6 21.6 5.3c.7.2 3.3 1.2 3.9 1.6c9.1 3.3 19.9 10.9 27.5 16.7c18.1 13.8 42.3 37.6 66 20.5c1.2-.9 2.7-1.7 4.2-1.4c4.6.7 2.7 7.9 1.8 10.6c-2.8 10.7-11 21-20.6 26.4c-7.6 4.3-13.8 5.7-22.3 5.9c2.9 8.5 5.4 19.3 5.7 28.3c2.3-3.2 5-5.7 9.2-5.8c3.1 0 4.3 1 6.3 3c13.4-6.1 25.8 6.3 22 19.8c-2.2 8.2-8.3 14.7-14.5 20.1c-7.9 6.9-16.8 11.2-26.4 15.1c-.3.1-.5.7-.5 1c-3.3 19.3-5.7 38.2-25 49.8c-.6 4.7-1.9 9.3-3.9 13.5c-4.3 9.4-12.3 20-22.3 23.7c-5.4 1.9-12.2 2.2-17.4-.4c-11.1-5.5-11.2-17.2-6.5-27.1c-8.4-.6-12-1.1-20.2-3.3c-4.3 7.8-11.2 16.5-20.5 18c-4.7.8-9.6-.4-13.5-3.2c-11.8-8.5-9.9-26.2-2.2-36.7c-14.4-16.3-17.9-36-17.1-57c-3.1-1.6-6.1-3.4-9-5.4c-10.7-7.7-21.7-19-24.3-32.4c-1.8-9.6 4-20.3 14.1-22c4.6-.7 8.9.4 12.7 3.2c8-3.7 13.4 3.8 13.2 11.1c-.1 3.5-1.8 2.7.3 6.7c2.4-8.1 4.8-13.5 8.8-20.8c-1.6-1-3.7-1.8-5.4-2.9c-11.6-7.2-18.3-20.5-17.4-34.1c.3-4.6 1.4-8.4 2.9-12.7z\" fill=\"url(#skj0)\"/><g class=\"sk-hair\"><path d=\"M120 82.2c2.5-7.5 8.8-16.1 14.7-21.3c10.5-8.9 23.7-14.1 37.5-14.6c6.4-.2 10.4.3 16.6.8c7.5 1 14.5 2.6 21.6 5.3c.7.2 3.3 1.2 3.9 1.6c9 3.3 19.9 10.9 27.5 16.7c18.1 13.8 42.3 37.6 66 20.5c1.2-.9 2.7-1.7 4.2-1.4c4.6.7 2.7 7.9 1.8 10.6c-2.8 10.7-11 21-20.6 26.4c-7.6 4.3-13.8 5.7-22.3 5.9c2.9 8.5 5.4 19.3 5.7 28.3c-.1.1-.3.5-.3.7c-.8 1.5-1.2 2.5-1.6 4.1c-.5-.8-2.6-5.8-3-6.9c-1.2-2.9-3-6.2-4.5-9c-13.8-25.7-41.3-48.4-71.8-46.7c-2.5.2-6.3.7-8.8 1.4c.5 2.6.2 6.4-.5 8.9c-4.5 15.9-22.6 24-38.1 20.9c-1.1-.2-2.3-.4-3.3-.7c-.3-.2-.1-.2-.5-.2c-1.2-.1-3.2-1-4.3-1.6c-1.6-1-3.7-1.8-5.4-2.9c-11.6-7.2-18.3-20.5-17.4-34.1c.3-4.6 1.4-8.4 2.9-12.7z\" fill=\"url(#skj1)\"/><path d=\"M188.8 47.1c7.4 1 14.5 2.6 21.6 5.3c.7.2 3.3 1.2 3.9 1.6c9 3.3 19.9 10.9 27.5 16.7c18.1 13.8 42.3 37.6 66 20.5c1.2-.9 2.7-1.7 4.2-1.4c4.6.7 2.7 7.9 1.8 10.6c-2.8 10.7-11 21-20.6 26.4c-7.6 4.3-13.8 5.7-22.3 5.9c-.6-1.8-1.7-4.5-2.3-6.3c-3-7.8-7-14.9-10.7-22.3c-1.2-1.3-2.7-4.2-3.7-5.8c-13.4-21.7-33.1-40.7-57.7-48.7c-1.5-.5-6.8-1.8-7.7-2.5z\" fill=\"#205fdf\"/><path d=\"M257.9 104.1c1.5 1 3.5 2.8 5 3.9c13.6 10.2 32.5 11 45.2-1.1c1.1-1 5.1-6.2 5.7-6.5c-2.8 10.7-11 21-20.6 26.4c-7.6 4.3-13.8 5.7-22.3 5.9c-.6-1.8-1.7-4.5-2.3-6.3c-3-7.8-7-14.9-10.7-22.3z\" fill=\"url(#skj2)\"/><path d=\"M214.3 54c9 3.3 19.9 10.9 27.5 16.7c18.1 13.8 42.3 37.6 66 20.5c.3 3.5-9.5 8-12.5 8.8c-10.1 2.5-18.7-.8-27.4-5.8c-15.6-9-27.5-22.3-42.4-32.3l-7.5-4.9c-1.2-.7-3.4-1.8-3.7-3z\" fill=\"#428df4\"/><path d=\"M159.8 107.8c-5.8-4.4-3.7-13 .4-17.4c20.4-21.4 53.9-4.4 71.9 11.3c15.9 13.9 28.6 27.5 38.1 46.2c2.5 5 3.9 8.9 6.1 13.8c-.8 1.5-1.2 2.5-1.6 4.1c-.5-.8-2.6-5.8-3-6.9c-1.2-2.9-3-6.2-4.5-9c-13.8-25.7-41.3-48.4-71.8-46.7c-2.5.2-6.3.7-8.8 1.4c-.2-.3-.1-.1-.2-.5c-1-3.2-2-5.7-4.3-8.2c-6.1-8.4-22.2-5.5-23.6 5.4c-.4 2.7.2 4.1 1.3 6.5z\" fill=\"#428df4\"/><path d=\"M120 82.2c0 2.8-.1 5.3.1 8.1c.5 9.7 4 18 11 24.8c6.9 6.5 16 10.1 25.5 10c12.4-.3 26.2-9 26.8-22.8c.1-2.2-.8-4.4-1.3-6.4c2.3 2.5 3.3 5 4.3 8.2c.1.4 0 .2.2.5c.5 2.6.2 6.4-.5 8.9c-4.5 15.9-22.6 24-38.1 20.9c-1.1-.2-2.3-.4-3.3-.7c-.3-.2-.1-.2-.5-.2c-1.2-.1-3.2-1-4.3-1.6c-1.6-1-3.7-1.8-5.4-2.9c-11.6-7.2-18.3-20.5-17.4-34.1c.3-4.6 1.4-8.4 2.9-12.7z\" fill=\"#5cabfd\"/><path d=\"M156.8 57.5c1.4-.1 6.2-.4 5.6 2.6c-.8 2.7-5.2 4.7-7.6 5.7c-4.8 1.9-7.9 4.9-12.1 7.6c-5.6 3.4-5.7-2-2.9-5.6c4.1-5.4 10.2-9.2 17-10.3z\" fill=\"#b8d1f1\"/><path d=\"M134.2 77.1c4.8-.2 1.8 5.1-.6 6.8c-3.9.6-2.7-5 .6-6.8z\" fill=\"#b8d1f1\"/><path d=\"M168.6 56.3c1.6-.1 2.9 0 3.7 1.5c.2 1.6-.8 2-2 2.6c-4 .5-5.7-2.5-1.7-4.1z\" fill=\"#b8d1f1\"/></g><path d=\"M124.1 191.5c-3.1-1.6-6.1-3.4-9-5.4c-10.7-7.7-21.7-19-24.3-32.4c-1.8-9.6 4-20.3 14.1-22c4.6-.7 8.9.4 12.7 3.2c8-3.7 13.4 3.8 13.2 11.1c-.1 3.5-1.8 2.7.3 6.7c2.4-8.1 4.8-13.5 8.8-20.8c1.1.6 3.1 1.5 4.3 1.6c.4 0 .2 0 .5.2c-1 .3-2.5 2.8-3 3.8c-7.4 14.9-11.3 31.6-13 48.1c-2.2 22.5 1.9 45.6 17.9 62.5l-.8 1.3l-1.6 2.2c-5.4 9-8.2 24.2 2.4 30.6c1.7 1.1 3.7 1.8 5.8 2.1c9.3 1.1 16.8-8.2 20.8-15.4c-1.2-.6-4.3-2-5.3-2.7c2.2.2 3.3 2.2 5.1 2.1c.8-.4 1.9-1.9 2-2.7c-2.3-1.1-4.3-1.4-6.5-2.6l.1-.1c2.6 1.3 5.9 2.1 8.7 3c9.9 2.9 17.6 3.3 27.8 3.2c-2.6 4.2-4.7 8-5.8 12.9c-1.7 7.8 2.3 14.8 10.5 16.1c15.9 2.6 28.3-15.3 32.3-28.5c.7-2.5.9-5.5 1.3-8.1c1.8-1.2 3.6-2.2 5.3-3.4c13.4-9.9 16.8-26.3 19.2-41.8c-.1-.6-.1-.8-.1-1.5c-1-.5-4.3-2.5-3.3-3.8c.8-.3.8-.3 1.6-.3c8.4-2.4 16.5-6.1 23.8-10.9c9.4-6.2 26.8-21.7 18.3-34.2c-1.7-2.4-4.3-4-7.1-4.5c-4.3-.7-7.4.8-10.8 3.2c-.7-4.4-3.4-6.8-7.6-3.7c-3.2 2.3-4.4 7.1-4.9 10.8c-5.6 3.3-11.1 6.9-16.7 10.3c-1.4.8-2.9 1.7-4.4 2.4c1.9-6.6 9.8-11 15.3-14.3l2.2-1.2c.1-.9.3-1.7.5-2.8c.4-1.6.8-2.6 1.6-4.1c0-.2.2-.6.3-.7c2.3-3.2 5-5.7 9.2-5.8c3.1 0 4.3 1 6.3 3c13.4-6.1 25.8 6.3 22 19.8c-2.2 8.2-8.3 14.7-14.5 20.1c-7.9 6.9-16.8 11.2-26.4 15.1c-.3.1-.5.7-.5 1c-3.3 19.3-5.7 38.2-25 49.8c-.6 4.7-1.9 9.3-3.9 13.5c-4.3 9.4-12.3 20-22.3 23.7c-5.4 1.9-12.2 2.2-17.4-.4c-11.1-5.5-11.2-17.2-6.5-27.1c-8.4-.6-12-1.1-20.2-3.3c-4.3 7.8-11.2 16.5-20.5 18c-4.7.8-9.6-.4-13.5-3.2c-11.8-8.5-9.9-26.2-2.2-36.7c-14.4-16.3-17.9-36-17.1-57z\" fill=\"#8fbae9\"/><path d=\"M267.9 216.3c-.1-.6-.1-.8-.1-1.5c-1-.5-4.3-2.5-3.3-3.8c.8-.3.8-.3 1.6-.3c-.8.3-.9.2-1.3.8c.6.7 2.7.8 3.7.9c-.1 1.4-.1 2.6-.6 3.9z\" fill=\"#b8d1f1\"/><path d=\"M96 144.4c2.7-6.7 9.4-10.5 16.5-7.4c1.9.9 3.1 2.1 4.5 3.6c2.3-2.5 5.2-3.4 7.7-.7c2.6 3.4 1.7 8 .5 11.8c1.3 1.5 3.2 3.7 4.5 5.1c-2.2 8.3-5.1 21.4-5.3 29.9c-12.8-7.4-34.7-25.7-28.4-42.3z\" fill=\"url(#skj3)\"/><path d=\"M124.7 139.9c2.6 3.4 1.7 8 .5 11.8c1.3 1.5 3.2 3.7 4.5 5.1c-2.2 8.3-5.1 21.4-5.3 29.9c-12.8-7.4-34.7-25.7-28.4-42.3c.8 1.1.7 4.6 1.2 6.2c2.3 7.7 7.2 13.8 13.4 18.7c10.1 8.1 13.8-.1 14.9-9.5c.3-2.5-1.1-5.4-2.8-7.2c.7-2.5 1.8-4.3 2.1-7.1c.2-1.9-.4-4.1-.1-5.6z\" fill=\"url(#skj4)\"/><path d=\"M144.2 251.6c3.5 4.2 5.3 7.9 9.6 11.8c2.2 1.9 6.5 4.7 7.9 6.3c4.2 4.6-4.4 14.2-9.4 14.6c-2-.3-4-1-5.7-2.1c-10.6-6.4-7.8-21.6-2.4-30.6z\" fill=\"url(#skj5)\"/><path d=\"M271.7 158.9c.4 1.1 2.5 6.1 3 6.9c-.2 1.1-.4 1.9-.5 2.8l-2.2 1.2c.1-3.7-.2-7.2-.3-10.9z\" fill=\"#5cabfd\"/><path d=\"M146.6 248.1c1.2 1.2 2.3 2.4 3.6 3.6c-1.4-.7-3.1-1.7-4.4-2.3z\" fill=\"#b8d1f1\"/><path d=\"M215.5 151.2c2.9-.2 5.5 0 8.1 1.2c3.1 1.4 5.5 4 6.7 7.3c1.3 3.6 0 7.4-3.1 5.4c-1.4-.9-1.6-5.2-5.5-7.6l-.2-.1c-4-1.7-7.9-1.1-10.8 2.2c-1.1 1.2-1.8 2.9-3.3 3.6c-1.3.7-2.8 0-2.9-1.5c-.5-4.2 4.3-8.2 7.8-9.6c1.1-.4 2.1-.7 3.2-.9z\" fill=\"#14337b\"/><path d=\"M165.7 146.9c6.7-.5 12.3 2.3 14.5 9c.5 1.5.4 4.9-1.6 5.1c-2.7.4-3.3-3.9-4.4-5.5c-.8-1.2-1.8-1.8-3-2.5l-.3-.1c-3.6-1.2-7.5-.7-10 2.4c-.9 1-2.1 3.6-3.5 3.7c-4.2.6-2.6-4.1-1.4-5.9c2.6-3.7 5.4-5.3 9.7-6.2z\" fill=\"#14337b\"/><path d=\"M192.9 315.9c14.9-.1 68.1.6 78.4 8.5c.6.5 1.3 1.1 1.4 1.9c0 .5-.3.9-.6 1.2c-7.4 7-55.7 8.6-67.7 8.7c-7.5.1-15 .1-22.4-.2c-10.9-.3-48.5-2.3-56.4-8c-.5-.4-1.1-.9-1.1-1.6c0-.7.3-1.3.7-1.7c1.6-1.6 4.8-2.4 6.9-2.9c4.6-1.3 9.2-2 13.8-2.7c15.6-2.4 31.3-2.8 47-3.2z\" fill=\"#b8d1f1\"/><path d=\"M88.8 95.6c.9.6 1.9 8.3 4.5 9.9c1.6 1.1 7 2.9 7.4 3.7c-1.9 1.3-5.2 1.9-7.3 3.5c-3.1 2.2-3.2 7.8-4.6 9.8c-1.2-1-1.4-4.2-2.2-5.9c-2.2-5-4.2-4.8-8.8-6.7c-.5-.2-1.1-.4-1.3-1c2.1-1.2 4.9-1.6 7.3-3.3c3.3-2.5 3.2-8.2 5-10z\" fill=\"#b8d1f1\"/><path d=\"M105.2 215.7c1.1.5 1.6 6.2 4.5 6.5c.2 0 2.8 1.1 3.2 1.2c-5.3 2.6-5.3 1.3-7.4 7.6c-1.2-.3-1.4-3.8-2.3-5c-1.3-1.5-2.7-1.4-4.4-2.3l0-.3c.7-.7 1.9-1 2.9-1.5c2.1-1 2.7-4 3.5-6.2z\" fill=\"#b8d1f1\"/><path d=\"M75.6 121.7c.7.5.9 2.2 1.3 3.1c.8 1.8 3.3 2.6 5.1 3.3c-5.4 1.9-3.9 1.9-6.3 6.1c-1.1-1.3-.8-3.1-2.1-4.2c-.8-.8-3.2-1.1-3.4-2.2c.5-.5 1.4-.6 2.1-.9c2.1-.9 2.5-3.2 3.3-5.2z\" fill=\"#b8d1f1\"/>"],
];
