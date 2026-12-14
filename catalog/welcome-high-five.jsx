import { useEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Meta } from "@spiral/ui";
import { animate, burst, EASE, spring } from "@spiral/play";

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    title: "Дай п'ять!", done: "Привіт, Spiral! 🙌", give: "🖐 Дати п'ять", waiting: "Чекаємо…", again: "🙌 Ще раз",
    who: "Хто перший дасть п'ять?", mine: "Чекаємо, поки друг відповість…", theirs: (a) => `${a} чекає на твою п'ятірню`,
    both: (a, b) => `${a} і ${b} дали п'ять`, spark: (a) => `Spark: ${a}`, mascot: "Spark", open: "Вільне місце",
    asked: "🖐 п'ять! Хто відповість?", met: (a) => `🙌 п'ять у відповідь · ${a}`,
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    title: "Дай пять!", done: "Привет, Spiral! 🙌", give: "🖐 Дать пять", waiting: "Ждём…", again: "🙌 Ещё раз",
    who: "Кто первым даст пять?", mine: "Ждём, пока друг ответит…", theirs: (a) => `${a} ждёт твою пятюню`,
    both: (a, b) => `${a} и ${b} дали пять`, spark: (a) => `Spark: ${a}`, mascot: "Spark", open: "Свободное место",
    asked: "🖐 пять! Кто ответит?", met: (a) => `🙌 пять в ответ · ${a}`,
  },
  en: {
    failed: "Couldn't save that — try again",
    title: "High five!", done: "Hi, Spiral! 🙌", give: "🖐 High five", waiting: "Waiting…", again: "🙌 Again",
    who: "Who'll go first?", mine: "Waiting for your friend…", theirs: (a) => `${a} is waiting for your high five`,
    both: (a, b) => `${a} and ${b} high-fived`, spark: (a) => `${a}'s Spark`, mascot: "Spark", open: "An open spot",
    asked: "🖐 high five? Who's in?", met: (a) => `🙌 high-fived ${a} back`,
  },
};

const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w, l)]));
const firstName = (name) => String(name).trim().split(/\s+/)[0] || String(name);

// Each person's own Spark: his swirl turned to a hue of their own, from
// their id, the same on every phone (§ People). Small turns only, so he
// stays Spark: blue, violet, teal, indigo.
const HUES = [0, 45, -50, 22];
const hueIndex = (id) => {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % HUES.length;
};

// Spiral's own calm look: the onboarding's white and blue, deep navy when
// the phone is dark.
const CSS = `
.s-root.s-scene.wl{--s-bg:radial-gradient(60% 55% at 50% 45%,rgb(255 255 255 / .95),transparent 72%),linear-gradient(180deg,#E3ECFF,#F6F8FF 70%);--s-fg:#14213D;--s-fg-muted:#45536F;--s-accent:#2E6BE6;--s-on-accent:#FFFFFF;--s-control:rgb(46 107 230 / .11);--s-control-strong:rgb(46 107 230 / .2);--s-line:rgb(20 33 61 / .14);--s-font:-apple-system,system-ui,sans-serif;--wl-seat:rgb(46 107 230 / .55);--wl-seat-bg:rgb(255 255 255 / .6)}
@media (prefers-color-scheme: dark){.s-root.s-scene.wl{--s-bg:radial-gradient(60% 55% at 50% 45%,rgb(46 107 230 / .34),transparent 72%),linear-gradient(180deg,#0D1730,#152850 75%);--s-fg:#F3F6FF;--s-fg-muted:#BCC8E6;--s-control:rgb(255 255 255 / .12);--s-control-strong:rgb(255 255 255 / .2);--s-line:rgb(255 255 255 / .2);--wl-seat:rgb(160 190 255 / .6);--wl-seat-bg:rgb(255 255 255 / .06)}}
.hf{position:relative;height:100%;display:flex;flex-direction:column;gap:clamp(4px,1.6cqh,8px);text-align:center}
.hf > *{flex:none;min-width:0}
.hf > .hf-stage{flex:1 1 0}
.hf-head{padding:0 30px;font-size:calc(clamp(18px,6.4cqmin,28px) * var(--s-type))!important;line-height:1.1!important}
.hf-stage{position:relative;min-height:0;container-type:size}
.hf-spot{position:absolute;bottom:0;height:100%;aspect-ratio:1;max-width:46%;transform:translateX(-50%)}
.hf-spot svg{position:absolute;inset:0;width:100%;height:100%;opacity:0;user-select:none;pointer-events:none}
.hf-spot svg.on{opacity:1}
.hf-mirror svg{transform:scaleX(-1)}
.hf-seat{position:absolute;left:50%;top:50%;width:72%;aspect-ratio:1;transform:translate(-50%,-46%);border-radius:50%;border:2px dashed var(--wl-seat);background:var(--wl-seat-bg);display:flex;align-items:center;justify-content:center;font-size:clamp(11px,9cqh,14px);font-weight:700;color:var(--s-fg-muted);padding:0 4px;white-space:nowrap;animation:hf-wait 1.8s var(--s-ease-in-out,ease-in-out) infinite}
@keyframes hf-wait{0%,100%{opacity:.55}50%{opacity:1}}
.hf .s-meta{min-height:1.3em}
.hf .s-button{width:100%;font-weight:700;white-space:nowrap}
.hf-hand{font-size:clamp(26px,28cqh,64px);line-height:1}
@media (prefers-reduced-motion: reduce){.hf-seat{animation:none}}
html[data-spiral-viewport="expanded"] .hf{justify-content:center;gap:16px}
html[data-spiral-viewport="expanded"] .hf > .hf-stage{flex:none;height:40cqh}
`;

const SPARKLES = ["#2E6BE6", "#7FA7F5", "#FFFFFF", "#FBBF24", "#BFD3FF"];
// Where each Spark stands, as a share of the stage's width.
const SPOT = { solo: 50, left: 25, right: 75 };

// One Spark: his hue, his pose, his side. Each side gets its own ids for
// the art's gradients, so two Sparks on one page never share a def.
const art = (pose, side) => SPARK[pose][1].replace(/(id="|url\(#)sk/g, `$1sk${side}`);
const Spark = ({ at, hue, pose, mirror, label, spot, side }) => (
  <div className={`hf-spot${mirror ? " hf-mirror" : ""}`} style={{ left: `${at}%`, filter: hue ? `hue-rotate(${hue}deg)` : undefined }} ref={spot} role="img" aria-label={label}>
    {["wave", "joy"].map((p) => <svg key={p} viewBox={SPARK[p][0]} className={p === pose ? "on" : undefined} aria-hidden="true" dangerouslySetInnerHTML={{ __html: art(p, side) }} />)}
  </div>
);

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const members = useRoomMembers();
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;
  const stage = useRef(null);
  const left = useRef(null);
  const right = useRef(null);
  const timer = useRef(undefined);
  const [clapping, setClapping] = useState(false);
  useEffect(() => () => clearTimeout(timer.current), []);

  const nameOf = (id) => members?.find((m) => m.userId === id)?.displayName ?? String(id).replace(/^@/, "").split(":")[0];
  // Everyone who gave five, the first one first: the first is the left Spark.
  const first = typeof state.first === "string" ? state.first : null;
  const gave = Object.entries(state.by ?? {}).filter(([, own]) => own?.five).map(([id]) => id).sort();
  const givers = first && gave.includes(first) ? [first, ...gave.filter((id) => id !== first)] : gave;
  const mineGave = givers.includes(me);
  const done = givers.length >= 2;
  const [a, b] = givers;
  const claps = Number(state.claps) || 0;

  // Two people's Sparks never wear the same colour.
  const hueA = a ? hueIndex(a) : 0;
  const hueB = b ? (hueIndex(b) === hueA ? (hueA + 1) % HUES.length : hueIndex(b)) : 0;

  // The high five: the two run in, palms meet with a burst, and they spring
  // back. The same on every phone that has the post open.
  const clap = () => {
    const box = stage.current?.getBoundingClientRect();
    const size = left.current?.getBoundingClientRect().width ?? 0;
    if (!box || !size) return;
    // The raised palm sits 38 % of a Spark's width off his middle.
    const reach = Math.max(0, ((SPOT.right - SPOT.left) / 100) * box.width - 0.76 * size) / 2;
    const run = (el, dir) => animate(el, [
      { transform: "translateX(-50%)" },
      { transform: `translateX(calc(-50% + ${dir * reach}px)) rotate(${dir * 4}deg)`, offset: 0.42, easing: EASE.in },
      { transform: `translateX(calc(-50% + ${dir * (reach - 3)}px)) scale(1.04,.96)`, offset: 0.5 },
      { transform: "translateX(-50%)" },
    ], { duration: 1100, fill: "none" });
    setClapping(true);
    run(left.current, 1);
    run(right.current, -1);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      burst(stage.current, { from: [0.5, 0.3], colors: SPARKLES, count: 30, spread: 0.55 });
      sound("win");
      haptic("success");
      timer.current = setTimeout(() => setClapping(false), 600);
    }, 460);
  };
  useChanged(givers.length, (n, before) => {
    if (n >= 2 && before < 2) timer.current = setTimeout(clap, 80);
  });
  useChanged(claps, (n, before) => {
    if (n > before) clap();
  });

  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };
  // The pair's line, written by the second hand: the card says who met, and
  // the first one hears it. The mend below is the post's own, so its refusal
  // stays quiet; a hand's is said.
  const meet = (ops, quiet = false) => {
    const write = apply(
      { batch: { ops: [...ops, { set: { path: Spiral.mine("said"), value: "met" } }] } },
      summary({ line: every((w) => w.met(firstName(nameOf(givers[0])))), result: givers[0] }),
    );
    if (quiet) write?.catch?.(() => {});
    else wrote(write);
  };
  const give = () => {
    if (mineGave) return;
    haptic("medium");
    if (givers.length === 0) {
      // In a chat of two, the other one is told.
      const other = members?.length === 2 ? members.find((m) => m.userId !== me)?.userId : undefined;
      wrote(apply(
        { batch: { ops: [{ setIfAbsent: { path: "first", value: me } }, { set: { path: Spiral.mine("five"), value: true } }, { set: { path: Spiral.mine("said"), value: "asked" } }] } },
        summary({ line: every((w) => w.asked), mention: other }),
      ));
      return;
    }
    meet([{ setIfAbsent: { path: "first", value: givers[0] } }, { set: { path: Spiral.mine("five"), value: true } }]);
  };
  // Two hands that crossed (both phones saw nobody yet) both wrote the
  // invitation; «first» kept one of them. The other, seeing the pair, writes
  // the pair's line once — only the second hand, so it is never written twice.
  // Once the names are in, and once per opening: a refused write is not
  // retried in a loop.
  const own = state.by?.[me];
  const mended = useRef(false);
  useEffect(() => {
    if (!members || mended.current || !(done && givers[1] === me && own?.said === "asked")) return;
    mended.current = true;
    meet([], true);
  }, [done, givers[1], own?.said, members]);
  const again = () => {
    if (clapping) return;
    haptic("light");
    wrote(apply({ incr: { path: "claps", by: 1 } }));
  };

  const status = failed ? w.failed : done
    ? w.both(firstName(nameOf(a)), firstName(nameOf(b)))
    : a
      ? (mineGave ? w.mine : w.theirs(firstName(nameOf(a))))
      : w.who;

  return (
    <Scene theme="sky" className="wl">
      <style>{CSS}</style>
      <div className="hf">
        <Text variant="title" className="hf-head" truncate>{done ? w.done : w.title}</Text>
        <div className="hf-stage" ref={stage}>
          {!a && <Spark side="s" at={SPOT.solo} hue={0} pose="wave" label={w.mascot} />}
          {a && <Spark side="l" spot={left} at={SPOT.left} hue={HUES[hueA]} pose={done && !clapping ? "joy" : "wave"} mirror label={w.spark(nameOf(a))} />}
          {b && <Spark side="r" spot={right} at={SPOT.right} hue={HUES[hueB]} pose={done && !clapping ? "joy" : "wave"} label={w.spark(nameOf(b))} />}
          {a && !b && (
            <div className="hf-spot" style={{ left: `${SPOT.right}%` }} role="img" aria-label={w.open}>
              <span className="hf-seat">{mineGave ? w.waiting : <span className="hf-hand" aria-hidden="true">🖐</span>}</span>
            </div>
          )}
        </div>
        <div role="status" aria-live="polite"><Meta align="center" truncate>{status}</Meta></div>
        {done
          ? <Button variant="secondary" onPress={again}>{w.again}</Button>
          : <Button onPress={give} disabled={mineGave} variant={mineGave ? "secondary" : "primary"}>{mineGave ? w.waiting : w.give}</Button>}
      </div>
    </Scene>
  );
}

// Spark, Spiral's mascot: Pencil's vector traces of the onboarding poses
// (docs/DESIGNS/welcome-post-images/spark-vector/), the same paths as in
// welcome-languages, not redrawn. Each box is the crop the earlier WebP
// frames used (1047 of 1254 px), so he stands where he stood and the palms
// still meet. A post has no network, so he travels inside it.
const SPARK = {
  wave: ["45.4 25 349.3 349.3", "<defs><linearGradient id=\"skw0\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-70.46 -73.85 100.6 -103.84 218.4 225)\"><stop offset=\"0\" stop-color=\"#cadff7\"/><stop offset=\"1\" stop-color=\"#fffefe\"/></linearGradient><linearGradient id=\"skw1\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(18.45 -12.35 6.84 33.93 280.8 258.8)\"><stop offset=\"0\" stop-color=\"#d5e5f8\"/><stop offset=\"1\" stop-color=\"#fbfcfd\"/></linearGradient><linearGradient id=\"skw2\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-15.84 -54.86 30.59 -24.06 107.5 139.4)\"><stop offset=\"0\" stop-color=\"#cde0f7\"/><stop offset=\"1\" stop-color=\"#ffffff\"/></linearGradient><linearGradient id=\"skw3\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-6.48 8.39 -15.88 -12.51 169.8 316.4)\"><stop offset=\"0\" stop-color=\"#dce9fa\"/><stop offset=\"1\" stop-color=\"#ffffff\"/></linearGradient><linearGradient id=\"skw4\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-7.66 10.98 -16.47 -11.7 174.7 309.5)\"><stop offset=\"0\" stop-color=\"#b5d2f3\"/><stop offset=\"1\" stop-color=\"#ecf4fd\"/></linearGradient><linearGradient id=\"skw5\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(27.59 -14.47 23.25 12.28 315.3 139.6)\"><stop offset=\"0\" stop-color=\"#357de7\"/><stop offset=\"1\" stop-color=\"#6fbffa\"/></linearGradient></defs><path d=\"M140.6 82c.8-1.7 1.9-3.2 2.9-4.7c13.5-19.8 39.3-27.5 62.1-23.2c4 .7 7.7 1.8 11.6 2.8c7.5 1.4 17.4 5.6 24 9.4c.4.3 3 1.8 3.3 2.1c8.7 5.2 16.3 12.1 23.4 19.3c4.6 4.9 9.3 9.8 13.8 14.7c15.7 16.6 35.5 35 59.8 21.9c1.6-1 4.1-2.8 6.1-2.3c4.2 1.1 2.5 6.9 1.3 9.5c-6.4 19.7-28.3 34.7-48.8 33.7c-1.2 0-6.7-.6-7.4-.3c1.6 9.7 2.8 23 1.3 32.8c-.3 4.2-1.1 9-1.9 13.2c-1 4.5-2.2 10.5-3.5 14.9c9.3 7.4 17.1 20.9 19.7 32.5c2.5 11.2 1.3 23.2-5.8 32.5c-5.9 7.7-18.3 11.3-26.5 5.1c-3.7 3.5-8.7 5.7-13.5 7.4c1.5 7.5 2.1 12.9 1.7 20.5c10.1.6 27.6 2.7 36.8 7.3c.9.6 2.1 1.8 2.3 2.8c.4 2.9-4.1 4.5-6.4 5.3c-3.3 1.1-7.3 2.1-10.8 2.7c-8.8 1.6-18 3.2-26.9 3.9c-19.5 1.6-39 2.2-58.5 1.9c-20.2-.2-40.5-1.1-60.5-4.2c-6.2-1-16.4-2.5-21.5-6c-.7-.5-1.5-1.3-1.6-2.3c0-.8.3-1.5.8-2.1c5-5.9 33.3-8.6 41.2-9.4c-3.4-9.2-6.8-25.9-8.1-35.8c-4.4-5-7.2-7.2-11.3-13.2c-16-23.1-16.6-49.2-11.8-75.8c-20.8-20.2-30.9-33.7-38.8-62c-2.4-1.5-5.9-3.6-7.8-5.8c-5.4-5.9-14.1-12.2-14.5-20.9c-.2-5.9 4.5-10.4 10.3-10.3c-1.4-5.9-.4-12.3 6.2-14.8c2.3-.9 5.9-.6 8.1.5c.8-3.3 3.1-6.2 6.4-7.2c10.1-2.9 13.4 5.5 15.9 12.6c1.6-1 3.3-1.4 5.2-1.3c2.8.1 5.5 1.3 7.3 3.4c7.6 8.4-4.3 22.3-4.6 31.4c0 1.5 1.1 5.4 1.5 6.9c3.5 11.1 9.4 20.3 17.6 28.5c3.5-7.3 5.7-11.2 10.3-17.8c.3-.5.9-1.2 1.3-1.7c-1.8-1.6-3.7-2.8-5.4-4.5c-14.4-14-16.4-36.9-6.3-53.9z\" fill=\"url(#skw0)\"/><path d=\"M91.4 85.6c.8-3.3 3.1-6.2 6.4-7.2c10.1-2.9 13.4 5.5 15.9 12.6c1.6-1 3.3-1.4 5.2-1.3c2.8.1 5.5 1.3 7.3 3.4c7.6 8.4-4.3 22.3-4.6 31.4c0 1.5 1.1 5.4 1.5 6.9c3.5 11.1 9.4 20.3 17.6 28.5c3.5-7.3 5.7-11.2 10.3-17.8c1.5 1 1.7 2.4 3.1 3.5c-17.2 22.7-27.6 64.7-23.7 92.9c2.8 19.6 11.7 36.8 27.6 48.9c9.9 7.4 21.8 12.2 33.8 14.6c3.4.7 6.8 1.4 10.3 1.7c2.2.2 15.6.6 16.5 1.2c1.1.8 1.8 3.4 2.3 4.7c2.4 6.8 5.9 17.6 12 21.7c2.1 1.4 4.6 2.1 7.1 2.5c2.8.5 5.3.6 8 .3c3.7-.5 7.2-1.6 9.4-4.7c4.3-5.8 2-17.3.9-24c-.2-1.5-1-3.8 0-5.1c1-1.4 7-2.9 8.9-3.9c2-.9 3.8-2.3 5.6-3.6c-.9-1.7-1.2-3.1-1.8-4.9c-.1-.3-2.9-1.1-3.4-1.5c-7.3-5.8-4.9-14.8.4-20.9c4.3-5 .7-10.9-1.4-16c-.8-1.8-2.7-5.7 1.2-5.1c-.3-1.4-1.3-3.3-1.7-4.9c-1.9-6.2-.1-14.6 6.8-16.8c1.5-.5 4.8-.5 6.3.4c.5-3.4 3.8-1.7 5.5-.6c1.4-5.9 2.7-11.2 3.4-17.2c.4-3.2.4-6.6.8-9.7c1.5 3.1 2.3 11.6 3.2 15.3c-1 4.5-2.2 10.5-3.5 14.9c9.3 7.4 17.1 20.9 19.7 32.5c2.5 11.2 1.3 23.2-5.8 32.5c-5.9 7.7-18.3 11.3-26.5 5.1c-3.7 3.5-8.7 5.7-13.5 7.4c1.5 7.5 2.1 12.9 1.7 20.5c10.1.6 27.6 2.7 36.8 7.3c.9.6 2.1 1.8 2.3 2.8c.4 2.9-4.1 4.5-6.4 5.3c-3.3 1.1-7.3 2.1-10.8 2.7c-8.8 1.6-18 3.2-26.9 3.9c-19.5 1.6-39 2.2-58.5 1.9c-20.2-.2-40.5-1.1-60.5-4.2c-6.2-1-16.4-2.5-21.5-6c-.7-.5-1.5-1.3-1.6-2.3c0-.8.3-1.5.8-2.1c5-5.9 33.3-8.6 41.2-9.4c-3.4-9.2-6.8-25.9-8.1-35.8c-4.4-5-7.2-7.2-11.3-13.2c-16-23.1-16.6-49.2-11.8-75.8c-20.8-20.2-30.9-33.7-38.8-62c-2.4-1.5-5.9-3.6-7.8-5.8c-5.4-5.9-14.1-12.2-14.5-20.9c-.2-5.9 4.5-10.4 10.3-10.3c-1.4-5.9-.4-12.3 6.2-14.8c2.3-.9 5.9-.6 8.1.5z\" fill=\"#79b7f2\"/><path d=\"M200.1 320.8l.1.5c1 .2 2.2.1 3.2.1c5.8 0 11.7-.2 17.4.1c2.7 6.4 6.3 12.9 13.1 15.5c6.4 2.4 14.6 2.6 20.9-.1c5.9-2.4 8.5-7 9.4-13.1c10.1.6 27.6 2.7 36.8 7.3c.9.6 2.1 1.8 2.3 2.8c.4 2.9-4.1 4.5-6.4 5.3c-3.3 1.1-7.3 2.1-10.8 2.7c-8.8 1.6-18 3.2-26.9 3.9c-19.5 1.6-39 2.2-58.5 1.9c-20.2-.2-40.5-1.1-60.5-4.2c-6.2-1-16.4-2.5-21.5-6c-.7-.5-1.5-1.3-1.6-2.3c0-.8.3-1.5.8-2.1c4.9-5.9 33.3-8.6 41.2-9.4c2.6 6.7 7.3 11.3 14.5 12.5c6.4 1.1 14.1.9 19.7-2.7c4.7-3.1 5.8-7.5 6.8-12.7z\" fill=\"#b4d1f0\"/><path d=\"M267.8 244.4c-.3-1.4-1.3-3.3-1.7-4.9c-1.9-6.2-.1-14.6 6.8-16.8c1.5-.5 4.8-.5 6.3.4c1.3 1.9 3.8 3.2 5.5 4.8c13.4 12.1 23.1 29.8 19.6 48.3c-1.9 10.5-10.1 20.4-21.8 18.2c-6.2-1.2-8.3-7.7-7.2-13.2c.4-1.7.7-3.5 1.1-5.3c-2.4 2.4-3.3 4-4.7 7.2c-7.7-2.7-3.8-11.1-.2-15.5c4.5-5.4 3.2-9.8.6-15.7c-.9-2.2-2.8-5.5-4.3-7.5z\" fill=\"url(#skw1)\"/><path d=\"M298.2 260.6c2.6.2 2.9 2.8 1.3 4.6c-2.9-.5-3.1-2.7-1.3-4.6z\" fill=\"#eff4fb\"/><path d=\"M200.9 308.4c5.1.4 9.9.7 15.1.7c.9 3 3.4 9.5 4.8 12.4c-5.7-.3-11.6-.1-17.4-.1c-1 0-2.2.1-3.2-.1l-.1-.5c.5-3.5.8-8.7.8-12.4z\" fill=\"#eff4fb\"/><path d=\"M97.2 101.4c2.3-1.5-5.9-14.6.2-18.3c8.1-5 11.3 5.9 12.5 11.5c-.8 1.7-2.8 8.5-.8 9.5c1.8-3.9 2.6-8.2 7.5-10.2c1.1-.4 3.6 0 4.7.6c1.4.7 2.4 2.1 2.8 3.6c1.6 6.5-6.6 18.2-6.9 25.3c-.1 3.1.5 5.6 1.5 8.7c3.7 12.2 10.7 23.1 19.9 31.8c-3.3 8-8.2 21.2-9.6 29.8c-13.9-12.6-24.9-26.8-31.5-44.5c-1.1-2.9-2-5.7-2.8-8.7c-.5-1.8-1.1-4.6-1.8-6.3c-5.3-3.6-5.9-3.1-10.7-8.5c-3.1-3-7.2-6.9-9.4-10.4c-1.9-3.1-3.3-7.4.1-10.3c4.9-4.3 11.2 4.8 13.4 5.1c.5-.5.3-.2.3-1c-2.5-4.1-5.6-8.6-6.1-13.6c-.4-3.7 2.2-7 6.1-6.8c6.2.2 7.1 9.1 10.6 12.7z\" fill=\"url(#skw2)\"/><path d=\"M86.6 109.1c-2.5-4.1-5.6-8.6-6.1-13.6c-.4-3.7 2.2-7 6.1-6.8c6.2.2 7.1 9.1 10.6 12.7c-2.3 1.3-4.5 2.9-6.7 4.4c-.8.5-2.9 3.2-3.9 3.3z\" fill=\"#eff4fb\"/><path d=\"M72.9 115.3c1.1.4 7 4.7 8.2 5.6c.2 1.8.6 3.1 1.1 4.8c-3.1-3-7.2-6.9-9.3-10.4z\" fill=\"#eff4fb\"/><path d=\"M156 291.6c11.3 8 26.4 14.4 40.3 15.9c-.5 6.7.4 17-5 21.6c-2.7 2.3-5.9 2.7-9.3 3.1c-12.3.5-17.1-3.6-20.6-15.4c-1.7-5.6-2.7-10.9-3.8-16.6c-.7-2.4-1.1-6-1.6-8.6z\" fill=\"url(#skw3)\"/><path d=\"M156 291.6c11.3 8 26.4 14.4 40.3 15.9c-.5 6.7.4 17-5 21.6c-2.7 2.3-5.9 2.7-9.3 3.1c.7-.6 1.4-1.4 2.1-2.1c4.5-4.9 2.3-14.3-2.6-18.3c-4.7-3.9-11.5-4.7-16.8-7.5c-1.4-.7-6.3-4.2-7.1-4.1c-.7-2.4-1.1-6-1.6-8.6z\" fill=\"url(#skw4)\"/><g class=\"sk-hair\"><path d=\"M140.6 82c.8-1.7 1.9-3.2 2.9-4.7c13.5-19.8 39.3-27.5 62.1-23.2c4 .7 7.7 1.8 11.6 2.8c7.5 1.4 17.4 5.6 24 9.4c.4.3 3 1.8 3.3 2.1c8.7 5.2 16.3 12.1 23.4 19.3c4.6 4.9 9.3 9.8 13.8 14.7c15.7 16.6 35.5 35 59.8 21.9c1.6-1 4.1-2.8 6.1-2.3c4.2 1.1 2.5 6.9 1.3 9.5c-6.4 19.7-28.3 34.7-48.8 33.7c-1.2 0-6.7-.6-7.4-.3c1.6 9.7 2.8 23 1.3 32.8c-.3 4.2-1.1 9-1.9 13.2c-.9-3.7-1.7-12.2-3.2-15.3c.2-2-1.7-7.4-2.3-9.6c-9.7-30.6-33.6-61.2-67.3-65.7c-4-.6-7.7-.5-11.8-.5c-.1 1.7-.2 2.8-.5 4.5c-3.6 18-23.8 25.7-40.4 22.2c-3.5-.8-7-2-10.3-3.7c-.8.9-1.4 1.8-2.2 2.8c-1.4-1.1-1.6-2.5-3.1-3.5c.3-.5.9-1.2 1.3-1.7c-1.8-1.6-3.7-2.8-5.4-4.5c-14.4-14-16.4-36.9-6.3-53.9z\" fill=\"#79b7f2\"/><path d=\"M238.9 69c2.3-4.3 4.9 1.1 7.6 2.3c-.7-.8-2.2-1.6-2.4-2.6l.4-.3c8.7 5.2 16.3 12.1 23.4 19.3c4.6 4.9 9.3 9.8 13.8 14.7c15.7 16.6 35.5 35 59.8 21.9c1.6-1 4.1-2.7 6.1-2.3c4.2 1.1 2.5 6.9 1.3 9.5c-6.4 19.7-28.3 34.7-48.8 33.7c-1.2 0-6.7-.6-7.4-.3c0-.5-.8-4.5-1-5.2c-1.3-6.4-3-12.7-5.1-19c-1.1-3.4-2.5-6.7-3.5-10.1c-.4-.8-.8-1.5-1.2-2.3c-8.7-23.3-23.5-43.8-43-59.3z\" fill=\"#1d5be4\"/><path d=\"M283.1 130.6c2.4 2 5 5.2 7.5 7.4c16.7 14.6 41.7 13.7 56-3.8c.4-.5 1.8-2.4 2.3-2.7c-6.4 19.7-28.3 34.7-48.8 33.7c-1.2 0-6.7-.6-7.4-.3c0-.5-.8-4.5-1-5.2c-1.3-6.4-3-12.7-5.1-19c-1.1-3.4-2.5-6.7-3.5-10.1z\" fill=\"url(#skw5)\"/><path d=\"M246.5 71.3c-.7-.8-2.2-1.6-2.4-2.6l.4-.3c8.7 5.2 16.3 12.1 23.4 19.3c4.6 4.9 9.3 9.8 13.8 14.7c15.7 16.6 35.5 35 59.8 21.9c-1.7 4.2-11 7.5-15.2 8.1c-23.5 3-40.8-19.8-54.6-35.4c-6-6.6-11.5-13.1-18-19.2c-1.7-1.6-5-5-6.9-6.3l-.3-.2z\" fill=\"#438bf5\"/><path d=\"M179.2 118.9c-2.3-2.5-3.9-5.2-3.6-8.7c1.4-13.6 17.6-19.1 29.2-18c21.4 1.9 38.4 16.9 51.9 32.4c11.2 12.9 21 28.6 27.9 44.3c1.9 4.4 3.3 8.7 4.9 13.1c1.1 3 3.3 14.5 4.5 15.7c-.3 4.2-1.1 9-1.9 13.2c-.9-3.7-1.7-12.2-3.2-15.3c.2-2-1.7-7.4-2.3-9.6c-9.7-30.6-33.6-61.2-67.3-65.7c-4-.6-7.7-.5-11.8-.5c-.1 1.7-.2 2.8-.5 4.5l-.3-.1c.4-7.2.7-12-4.4-17.7c-2.7-3-6.6-4.9-10.6-5.1c-9.6-.5-18 8.1-12.5 17.5z\" fill=\"#438bf5\"/><path d=\"M140.6 82c.8-1.7 1.9-3.2 2.9-4.7c13.5-19.8 39.3-27.5 62.1-23.2c4 .7 7.7 1.8 11.6 2.8c7.5 1.4 17.4 5.6 24 9.4c.4.3 3 1.8 3.3 2.1l-.4.3c.2 1 1.7 1.8 2.4 2.6c-2.7-1.2-5.3-6.6-7.6-2.3c19.5 15.5 34.3 36 43 59.3c-.5-.2-4.2-6.8-4.7-7.8c-13.1-21.9-28.7-40.8-51.7-52.6c-31.3-16.1-69.7-9.1-86.3 24.3c.1-1.7.2-2.9.5-4.5c.2-1.5 1-4.5.9-5.7z\" fill=\"#b4d1f0\"/><path d=\"M217.2 56.9c7.5 1.4 17.4 5.6 24 9.4c.4.3 3 1.8 3.3 2.1l-.4.3c.2 1 1.7 1.8 2.4 2.6c-2.7-1.2-5.3-6.6-7.6-2.3c-5.1-3.8-10.6-7.2-16.5-9.7c-1.5-.6-3.9-1.5-5.2-2.4z\" fill=\"#2f6ded\"/><path d=\"M152.3 140.4c.9.5 3.2 1.8 4 2.4c-.8.9-1.4 1.8-2.2 2.8c-1.4-1.1-1.6-2.5-3.1-3.5c.3-.5.9-1.2 1.3-1.7z\" fill=\"#438bf5\"/><path d=\"M180.8 62.6c2-.4 6.9 0 8 2c.3.6.4 1.3.2 1.9c-.6 2.2-4 3.4-6 4c-5.7 1.5-10.1 3.6-15.3 6.3c-5.9 3.3-10 1.1-5.8-4.9c3.6-5 12.8-8.5 18.9-9.3z\" fill=\"#b4d1f0\"/><path d=\"M155.3 80c5 .3 2 5.7-1.1 7.3c-4.7-.2-2.7-5.9 1.1-7.3z\" fill=\"#b4d1f0\"/><path d=\"M195.2 63.8c4.3-.3 6.9 2.9 2.5 4.7c-4.1.2-7-2.6-2.5-4.7z\" fill=\"#b4d1f0\"/></g><path class=\"sk-eye\" d=\"M221.8 176.8c12.7-1.2 12.1 17.1.8 20.5c-1.6.3-3.7 0-5.1-.7c-6.7-3.6-4.9-13.8.3-17.9c1.5-1.1 2.4-1.4 4-1.9z\" fill=\"#0c2d82\"/><path class=\"sk-eye\" d=\"M172.5 163.7c12.6-1.4 12.3 16 1.3 20c-1.6.3-3.2.3-4.7-.4c-6.7-2.8-5.4-12.4-1.1-16.8c1.5-1.6 2.6-2.1 4.5-2.8z\" fill=\"#0c2d82\"/>"],
  joy: ["42.7 23.3 333.1 333.1", "<defs><linearGradient id=\"skj0\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-54.63 -68.75 83.12 -86.19 207.8 195.4)\"><stop offset=\"0\" stop-color=\"#cfe3f9\"/><stop offset=\"1\" stop-color=\"#fdfdfe\"/></linearGradient><linearGradient id=\"skj1\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-12.05 -64.55 98.35 -6.7 195.2 108.4)\"><stop offset=\"0\" stop-color=\"#4aa6fe\"/><stop offset=\"1\" stop-color=\"#86c5fd\"/></linearGradient><linearGradient id=\"skj2\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(16.38 -18.96 25 7.2 283.1 109.5)\"><stop offset=\"0\" stop-color=\"#387be1\"/><stop offset=\"1\" stop-color=\"#61aaf9\"/></linearGradient><linearGradient id=\"skj3\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-5.33 -18.38 16.03 -9.89 113.3 153.9)\"><stop offset=\"0\" stop-color=\"#d4e6f9\"/><stop offset=\"1\" stop-color=\"#fffffe\"/></linearGradient><linearGradient id=\"skj4\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-7.55 -22.71 15.9 -9.51 115.6 163.5)\"><stop offset=\"0\" stop-color=\"#bfdaf8\"/><stop offset=\"1\" stop-color=\"#e6f1fc\"/></linearGradient><linearGradient id=\"skj5\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-9.85 4 -3.28 -15.68 149.4 267.6)\"><stop offset=\"0\" stop-color=\"#dfecfb\"/><stop offset=\"1\" stop-color=\"#fffefe\"/></linearGradient></defs><path d=\"M120 82.2c2.5-7.5 8.8-16.1 14.7-21.3c10.5-8.9 23.7-14.1 37.5-14.6c6.4-.2 10.4.3 16.6.8c7.5 1 14.5 2.6 21.6 5.3c.7.2 3.3 1.2 3.9 1.6c9.1 3.3 19.9 10.9 27.5 16.7c18.1 13.8 42.3 37.6 66 20.5c1.2-.9 2.7-1.7 4.2-1.4c4.6.7 2.7 7.9 1.8 10.6c-2.8 10.7-11 21-20.6 26.4c-7.6 4.3-13.8 5.7-22.3 5.9c2.9 8.5 5.4 19.3 5.7 28.3c2.3-3.2 5-5.7 9.2-5.8c3.1 0 4.3 1 6.3 3c13.4-6.1 25.8 6.3 22 19.8c-2.2 8.2-8.3 14.7-14.5 20.1c-7.9 6.9-16.8 11.2-26.4 15.1c-.3.1-.5.7-.5 1c-3.3 19.3-5.7 38.2-25 49.8c-.6 4.7-1.9 9.3-3.9 13.5c-4.3 9.4-12.3 20-22.3 23.7c-5.4 1.9-12.2 2.2-17.4-.4c-11.1-5.5-11.2-17.2-6.5-27.1c-8.4-.6-12-1.1-20.2-3.3c-4.3 7.8-11.2 16.5-20.5 18c-4.7.8-9.6-.4-13.5-3.2c-11.8-8.5-9.9-26.2-2.2-36.7c-14.4-16.3-17.9-36-17.1-57c-3.1-1.6-6.1-3.4-9-5.4c-10.7-7.7-21.7-19-24.3-32.4c-1.8-9.6 4-20.3 14.1-22c4.6-.7 8.9.4 12.7 3.2c8-3.7 13.4 3.8 13.2 11.1c-.1 3.5-1.8 2.7.3 6.7c2.4-8.1 4.8-13.5 8.8-20.8c-1.6-1-3.7-1.8-5.4-2.9c-11.6-7.2-18.3-20.5-17.4-34.1c.3-4.6 1.4-8.4 2.9-12.7z\" fill=\"url(#skj0)\"/><g class=\"sk-hair\"><path d=\"M120 82.2c2.5-7.5 8.8-16.1 14.7-21.3c10.5-8.9 23.7-14.1 37.5-14.6c6.4-.2 10.4.3 16.6.8c7.5 1 14.5 2.6 21.6 5.3c.7.2 3.3 1.2 3.9 1.6c9 3.3 19.9 10.9 27.5 16.7c18.1 13.8 42.3 37.6 66 20.5c1.2-.9 2.7-1.7 4.2-1.4c4.6.7 2.7 7.9 1.8 10.6c-2.8 10.7-11 21-20.6 26.4c-7.6 4.3-13.8 5.7-22.3 5.9c2.9 8.5 5.4 19.3 5.7 28.3c-.1.1-.3.5-.3.7c-.8 1.5-1.2 2.5-1.6 4.1c-.5-.8-2.6-5.8-3-6.9c-1.2-2.9-3-6.2-4.5-9c-13.8-25.7-41.3-48.4-71.8-46.7c-2.5.2-6.3.7-8.8 1.4c.5 2.6.2 6.4-.5 8.9c-4.5 15.9-22.6 24-38.1 20.9c-1.1-.2-2.3-.4-3.3-.7c-.3-.2-.1-.2-.5-.2c-1.2-.1-3.2-1-4.3-1.6c-1.6-1-3.7-1.8-5.4-2.9c-11.6-7.2-18.3-20.5-17.4-34.1c.3-4.6 1.4-8.4 2.9-12.7z\" fill=\"url(#skj1)\"/><path d=\"M188.8 47.1c7.4 1 14.5 2.6 21.6 5.3c.7.2 3.3 1.2 3.9 1.6c9 3.3 19.9 10.9 27.5 16.7c18.1 13.8 42.3 37.6 66 20.5c1.2-.9 2.7-1.7 4.2-1.4c4.6.7 2.7 7.9 1.8 10.6c-2.8 10.7-11 21-20.6 26.4c-7.6 4.3-13.8 5.7-22.3 5.9c-.6-1.8-1.7-4.5-2.3-6.3c-3-7.8-7-14.9-10.7-22.3c-1.2-1.3-2.7-4.2-3.7-5.8c-13.4-21.7-33.1-40.7-57.7-48.7c-1.5-.5-6.8-1.8-7.7-2.5z\" fill=\"#205fdf\"/><path d=\"M257.9 104.1c1.5 1 3.5 2.8 5 3.9c13.6 10.2 32.5 11 45.2-1.1c1.1-1 5.1-6.2 5.7-6.5c-2.8 10.7-11 21-20.6 26.4c-7.6 4.3-13.8 5.7-22.3 5.9c-.6-1.8-1.7-4.5-2.3-6.3c-3-7.8-7-14.9-10.7-22.3z\" fill=\"url(#skj2)\"/><path d=\"M214.3 54c9 3.3 19.9 10.9 27.5 16.7c18.1 13.8 42.3 37.6 66 20.5c.3 3.5-9.5 8-12.5 8.8c-10.1 2.5-18.7-.8-27.4-5.8c-15.6-9-27.5-22.3-42.4-32.3l-7.5-4.9c-1.2-.7-3.4-1.8-3.7-3z\" fill=\"#428df4\"/><path d=\"M159.8 107.8c-5.8-4.4-3.7-13 .4-17.4c20.4-21.4 53.9-4.4 71.9 11.3c15.9 13.9 28.6 27.5 38.1 46.2c2.5 5 3.9 8.9 6.1 13.8c-.8 1.5-1.2 2.5-1.6 4.1c-.5-.8-2.6-5.8-3-6.9c-1.2-2.9-3-6.2-4.5-9c-13.8-25.7-41.3-48.4-71.8-46.7c-2.5.2-6.3.7-8.8 1.4c-.2-.3-.1-.1-.2-.5c-1-3.2-2-5.7-4.3-8.2c-6.1-8.4-22.2-5.5-23.6 5.4c-.4 2.7.2 4.1 1.3 6.5z\" fill=\"#428df4\"/><path d=\"M120 82.2c0 2.8-.1 5.3.1 8.1c.5 9.7 4 18 11 24.8c6.9 6.5 16 10.1 25.5 10c12.4-.3 26.2-9 26.8-22.8c.1-2.2-.8-4.4-1.3-6.4c2.3 2.5 3.3 5 4.3 8.2c.1.4 0 .2.2.5c.5 2.6.2 6.4-.5 8.9c-4.5 15.9-22.6 24-38.1 20.9c-1.1-.2-2.3-.4-3.3-.7c-.3-.2-.1-.2-.5-.2c-1.2-.1-3.2-1-4.3-1.6c-1.6-1-3.7-1.8-5.4-2.9c-11.6-7.2-18.3-20.5-17.4-34.1c.3-4.6 1.4-8.4 2.9-12.7z\" fill=\"#5cabfd\"/><path d=\"M156.8 57.5c1.4-.1 6.2-.4 5.6 2.6c-.8 2.7-5.2 4.7-7.6 5.7c-4.8 1.9-7.9 4.9-12.1 7.6c-5.6 3.4-5.7-2-2.9-5.6c4.1-5.4 10.2-9.2 17-10.3z\" fill=\"#b8d1f1\"/><path d=\"M134.2 77.1c4.8-.2 1.8 5.1-.6 6.8c-3.9.6-2.7-5 .6-6.8z\" fill=\"#b8d1f1\"/><path d=\"M168.6 56.3c1.6-.1 2.9 0 3.7 1.5c.2 1.6-.8 2-2 2.6c-4 .5-5.7-2.5-1.7-4.1z\" fill=\"#b8d1f1\"/></g><path d=\"M124.1 191.5c-3.1-1.6-6.1-3.4-9-5.4c-10.7-7.7-21.7-19-24.3-32.4c-1.8-9.6 4-20.3 14.1-22c4.6-.7 8.9.4 12.7 3.2c8-3.7 13.4 3.8 13.2 11.1c-.1 3.5-1.8 2.7.3 6.7c2.4-8.1 4.8-13.5 8.8-20.8c1.1.6 3.1 1.5 4.3 1.6c.4 0 .2 0 .5.2c-1 .3-2.5 2.8-3 3.8c-7.4 14.9-11.3 31.6-13 48.1c-2.2 22.5 1.9 45.6 17.9 62.5l-.8 1.3l-1.6 2.2c-5.4 9-8.2 24.2 2.4 30.6c1.7 1.1 3.7 1.8 5.8 2.1c9.3 1.1 16.8-8.2 20.8-15.4c-1.2-.6-4.3-2-5.3-2.7c2.2.2 3.3 2.2 5.1 2.1c.8-.4 1.9-1.9 2-2.7c-2.3-1.1-4.3-1.4-6.5-2.6l.1-.1c2.6 1.3 5.9 2.1 8.7 3c9.9 2.9 17.6 3.3 27.8 3.2c-2.6 4.2-4.7 8-5.8 12.9c-1.7 7.8 2.3 14.8 10.5 16.1c15.9 2.6 28.3-15.3 32.3-28.5c.7-2.5.9-5.5 1.3-8.1c1.8-1.2 3.6-2.2 5.3-3.4c13.4-9.9 16.8-26.3 19.2-41.8c-.1-.6-.1-.8-.1-1.5c-1-.5-4.3-2.5-3.3-3.8c.8-.3.8-.3 1.6-.3c8.4-2.4 16.5-6.1 23.8-10.9c9.4-6.2 26.8-21.7 18.3-34.2c-1.7-2.4-4.3-4-7.1-4.5c-4.3-.7-7.4.8-10.8 3.2c-.7-4.4-3.4-6.8-7.6-3.7c-3.2 2.3-4.4 7.1-4.9 10.8c-5.6 3.3-11.1 6.9-16.7 10.3c-1.4.8-2.9 1.7-4.4 2.4c1.9-6.6 9.8-11 15.3-14.3l2.2-1.2c.1-.9.3-1.7.5-2.8c.4-1.6.8-2.6 1.6-4.1c0-.2.2-.6.3-.7c2.3-3.2 5-5.7 9.2-5.8c3.1 0 4.3 1 6.3 3c13.4-6.1 25.8 6.3 22 19.8c-2.2 8.2-8.3 14.7-14.5 20.1c-7.9 6.9-16.8 11.2-26.4 15.1c-.3.1-.5.7-.5 1c-3.3 19.3-5.7 38.2-25 49.8c-.6 4.7-1.9 9.3-3.9 13.5c-4.3 9.4-12.3 20-22.3 23.7c-5.4 1.9-12.2 2.2-17.4-.4c-11.1-5.5-11.2-17.2-6.5-27.1c-8.4-.6-12-1.1-20.2-3.3c-4.3 7.8-11.2 16.5-20.5 18c-4.7.8-9.6-.4-13.5-3.2c-11.8-8.5-9.9-26.2-2.2-36.7c-14.4-16.3-17.9-36-17.1-57z\" fill=\"#8fbae9\"/><path d=\"M267.9 216.3c-.1-.6-.1-.8-.1-1.5c-1-.5-4.3-2.5-3.3-3.8c.8-.3.8-.3 1.6-.3c-.8.3-.9.2-1.3.8c.6.7 2.7.8 3.7.9c-.1 1.4-.1 2.6-.6 3.9z\" fill=\"#b8d1f1\"/><path d=\"M96 144.4c2.7-6.7 9.4-10.5 16.5-7.4c1.9.9 3.1 2.1 4.5 3.6c2.3-2.5 5.2-3.4 7.7-.7c2.6 3.4 1.7 8 .5 11.8c1.3 1.5 3.2 3.7 4.5 5.1c-2.2 8.3-5.1 21.4-5.3 29.9c-12.8-7.4-34.7-25.7-28.4-42.3z\" fill=\"url(#skj3)\"/><path d=\"M124.7 139.9c2.6 3.4 1.7 8 .5 11.8c1.3 1.5 3.2 3.7 4.5 5.1c-2.2 8.3-5.1 21.4-5.3 29.9c-12.8-7.4-34.7-25.7-28.4-42.3c.8 1.1.7 4.6 1.2 6.2c2.3 7.7 7.2 13.8 13.4 18.7c10.1 8.1 13.8-.1 14.9-9.5c.3-2.5-1.1-5.4-2.8-7.2c.7-2.5 1.8-4.3 2.1-7.1c.2-1.9-.4-4.1-.1-5.6z\" fill=\"url(#skj4)\"/><path d=\"M144.2 251.6c3.5 4.2 5.3 7.9 9.6 11.8c2.2 1.9 6.5 4.7 7.9 6.3c4.2 4.6-4.4 14.2-9.4 14.6c-2-.3-4-1-5.7-2.1c-10.6-6.4-7.8-21.6-2.4-30.6z\" fill=\"url(#skj5)\"/><path d=\"M271.7 158.9c.4 1.1 2.5 6.1 3 6.9c-.2 1.1-.4 1.9-.5 2.8l-2.2 1.2c.1-3.7-.2-7.2-.3-10.9z\" fill=\"#5cabfd\"/><path d=\"M146.6 248.1c1.2 1.2 2.3 2.4 3.6 3.6c-1.4-.7-3.1-1.7-4.4-2.3z\" fill=\"#b8d1f1\"/><path d=\"M215.5 151.2c2.9-.2 5.5 0 8.1 1.2c3.1 1.4 5.5 4 6.7 7.3c1.3 3.6 0 7.4-3.1 5.4c-1.4-.9-1.6-5.2-5.5-7.6l-.2-.1c-4-1.7-7.9-1.1-10.8 2.2c-1.1 1.2-1.8 2.9-3.3 3.6c-1.3.7-2.8 0-2.9-1.5c-.5-4.2 4.3-8.2 7.8-9.6c1.1-.4 2.1-.7 3.2-.9z\" fill=\"#14337b\"/><path d=\"M165.7 146.9c6.7-.5 12.3 2.3 14.5 9c.5 1.5.4 4.9-1.6 5.1c-2.7.4-3.3-3.9-4.4-5.5c-.8-1.2-1.8-1.8-3-2.5l-.3-.1c-3.6-1.2-7.5-.7-10 2.4c-.9 1-2.1 3.6-3.5 3.7c-4.2.6-2.6-4.1-1.4-5.9c2.6-3.7 5.4-5.3 9.7-6.2z\" fill=\"#14337b\"/><path d=\"M192.9 315.9c14.9-.1 68.1.6 78.4 8.5c.6.5 1.3 1.1 1.4 1.9c0 .5-.3.9-.6 1.2c-7.4 7-55.7 8.6-67.7 8.7c-7.5.1-15 .1-22.4-.2c-10.9-.3-48.5-2.3-56.4-8c-.5-.4-1.1-.9-1.1-1.6c0-.7.3-1.3.7-1.7c1.6-1.6 4.8-2.4 6.9-2.9c4.6-1.3 9.2-2 13.8-2.7c15.6-2.4 31.3-2.8 47-3.2z\" fill=\"#b8d1f1\"/><path d=\"M88.8 95.6c.9.6 1.9 8.3 4.5 9.9c1.6 1.1 7 2.9 7.4 3.7c-1.9 1.3-5.2 1.9-7.3 3.5c-3.1 2.2-3.2 7.8-4.6 9.8c-1.2-1-1.4-4.2-2.2-5.9c-2.2-5-4.2-4.8-8.8-6.7c-.5-.2-1.1-.4-1.3-1c2.1-1.2 4.9-1.6 7.3-3.3c3.3-2.5 3.2-8.2 5-10z\" fill=\"#b8d1f1\"/><path d=\"M105.2 215.7c1.1.5 1.6 6.2 4.5 6.5c.2 0 2.8 1.1 3.2 1.2c-5.3 2.6-5.3 1.3-7.4 7.6c-1.2-.3-1.4-3.8-2.3-5c-1.3-1.5-2.7-1.4-4.4-2.3l0-.3c.7-.7 1.9-1 2.9-1.5c2.1-1 2.7-4 3.5-6.2z\" fill=\"#b8d1f1\"/><path d=\"M75.6 121.7c.7.5.9 2.2 1.3 3.1c.8 1.8 3.3 2.6 5.1 3.3c-5.4 1.9-3.9 1.9-6.3 6.1c-1.1-1.3-.8-3.1-2.1-4.2c-.8-.8-3.2-1.1-3.4-2.2c.5-.5 1.4-.6 2.1-.9c2.1-.9 2.5-3.2 3.3-5.2z\" fill=\"#b8d1f1\"/>"],
};
