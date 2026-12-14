import { useEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Stack, Row } from "@spiral/ui";
import { animate, burst, crossings, EASE } from "@spiral/play";

// One, few, many — Ukrainian and Russian count in three forms.
const slavic = (n, one, few, many) => {
  const d = n % 10;
  const h = n % 100;
  if (h >= 11 && h <= 14) return many;
  if (d === 1) return one;
  if (d >= 2 && d <= 4) return few;
  return many;
};

// The post's own words, in the language of whoever is looking at it: a room
// reads one post, each member in their own app language.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    title: "Хто сьогодні?",
    round: (n) => `Раунд #${n}`,
    picked: "вибір колеса",
    spinning: "Колесо крутиться…",
    spin: "Крутити",
    again: "Крутити знову",
    members: (n) => `${n} ${slavic(n, "учасник", "учасники", "учасників")} · результат для всіх`,
    loading: "Завантаження списку…",
    someone: "Учасник",
    wheel: "Колесо з іменами",
    line: (name) => `Колесо обрало: ${name} 🎯`,
    back: "Колесо обрало того, хто крутив 🎯",
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    title: "Кто сегодня?",
    round: (n) => `Раунд #${n}`,
    picked: "выбор колеса",
    spinning: "Колесо крутится…",
    spin: "Крутить",
    again: "Крутить снова",
    members: (n) => `${n} ${slavic(n, "участник", "участника", "участников")} · результат для всех`,
    loading: "Загрузка списка…",
    someone: "Участник",
    wheel: "Колесо с именами",
    line: (name) => `Колесо выбрало: ${name} 🎯`,
    back: "Колесо выбрало того, кто крутил 🎯",
  },
  en: {
    failed: "Couldn't save that — try again",
    title: "Who's it today?",
    round: (n) => `Round #${n}`,
    picked: "picked by the wheel",
    spinning: "The wheel is spinning…",
    spin: "Spin",
    again: "Spin again",
    members: (n) => `${n} ${n === 1 ? "member" : "members"} · everyone sees the result`,
    loading: "Loading members…",
    someone: "Someone",
    wheel: "A wheel of names",
    line: (name) => `The wheel picked ${name} 🎯`,
    back: "The wheel picked its spinner 🎯",
  },
};

// The viewer's language — or, from a runtime older than the host saying it,
// the frame's own, which is the phone's.
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
// The line an action writes to the card, once per language, so each reader's
// phone shows its own (§ 5.68).
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));

// A fair at night: six bright paints, then two more for a big room.
const PAINT = ["#16B37E", "#F2405C", "#F5A20C", "#3A86FF", "#9B5DE5", "#F15BB5", "#14B8A6", "#EAB308"];
const SPIN = [0.12, 0.6, 0.1, 1];
const short = (name) => {
  const first = String(name ?? "").trim().split(/\s+/)[0] ?? "";
  return first.length > 9 ? `${first.slice(0, 8)}…` : first;
};
// Stars that stand in the same places on every phone and every open.
const STARS = Array.from({ length: 18 }, (_, i) => ({ left: ((i * 53 + 7) % 94) + 3, top: ((i * 37 + 11) % 92) + 3, delay: (i * 0.47) % 3.4 }));

const CSS = `
.ww-head{min-height:26px}
.ww-title{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.ww-chip{flex:none;font-size:clamp(11px,3.6cqi,14px);font-weight:700;padding:3px 9px;border-radius:999px;background:rgb(255 255 255 / .14);color:#fff;font-variant-numeric:tabular-nums}
.ww-stage{position:relative;flex:1 1 0;min-height:0;container-type:size;overflow:hidden}
.ww-stars{position:absolute;inset:0;pointer-events:none}
.ww-stars i{position:absolute;width:3px;height:3px;border-radius:50%;background:#fff;opacity:.5;animation:ww-twinkle 3.4s ease-in-out infinite}
@keyframes ww-twinkle{50%{opacity:.1;transform:scale(.5)}}
.ww-box{position:absolute;left:50%;top:53%;width:82cqmin;aspect-ratio:1;transform:translate(-50%,-50%);container-type:size}
.ww-wheel{position:absolute;inset:0;border-radius:50%;box-shadow:0 0 0 1.9cqi #F8C23A,0 0 0 3.1cqi #231A55,0 3.5cqi 8cqi rgb(0 0 0 / .45)}
.ww-wheel::after{content:"";position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle at 35% 25%,rgb(255 255 255 / .26),transparent 55%);pointer-events:none}
.ww-nm{position:absolute;left:50%;top:50%;width:47%;transform-origin:0 50%;text-align:right;padding-right:8%;color:#fff;font-weight:800;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 .5cqi 1cqi rgb(0 0 0 / .45)}
.ww-dim{position:absolute;inset:0;border-radius:50%;pointer-events:none;opacity:0}
.ww-hub{position:absolute;left:50%;top:50%;width:17%;aspect-ratio:1;transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(circle at 35% 30%,#FFE58A,#F0A800 60%,#B97800);box-shadow:0 0 0 1.4cqi #231A55,0 1.5cqi 3cqi rgb(0 0 0 / .4)}
.ww-pointer{position:absolute;left:50%;top:-7%;width:11%;height:13%;margin-left:-5.5%;transform-origin:50% 20%;z-index:3;background:linear-gradient(#FFE17A,#F0A800);clip-path:polygon(50% 100%,0 0,100% 0);filter:drop-shadow(0 1cqi 1cqi rgb(0 0 0 / .45))}
.ww-winner{position:absolute;left:50%;bottom:6%;z-index:4;max-width:92%;transform:translateX(-50%);opacity:0;pointer-events:none;background:#fff;color:#1A1352;font-weight:800;font-size:8.6cqi;padding:2.6cqi 5.5cqi;border-radius:999px;box-shadow:0 2.4cqi 7cqi rgb(0 0 0 / .4);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ww-ctrl{display:flex;flex-direction:column;gap:6px}
.ww .s-button--primary{width:100%;background:#F8C23A;color:#231A55;font-weight:800;box-shadow:0 3px 0 #C68A00;transition:transform .18s var(--s-ease-out),opacity .2s}
.ww .s-button--primary:active:not(:disabled){transform:translateY(2px) scale(.98)}
.ww .s-button--primary:disabled{opacity:.55}
.ww-note{min-height:18px;font-size:clamp(11px,3.7cqi,14px);color:#DDD6FE;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ww-note b{color:#fff}
`;

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const members = useRoomMembers();
  const sound = useSound();
  const haptic = useHaptic();

  // By user id, so every phone draws the same wheel in the same order.
  const people = [...(members ?? [])].sort((a, b) => (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0));
  const chosenId = state.chosen?.userId;
  const chosenMember = people.find((m) => m.userId === chosenId);
  const currentName = chosenMember?.displayName || state.chosen?.name;
  const spins = state.spins ?? 0;

  // A wheel of two halves is a coin, not a wheel: a small room's names come
  // round again until there are at least six slices.
  const n = Math.max(people.length, 1);
  const reps = people.length > 0 && people.length < 6 ? Math.ceil(6 / people.length) : 1;
  const slices = people.length === 0 ? [] : Array.from({ length: n * reps }, (_, k) => people[k % n]);
  const count = Math.max(slices.length, 1);
  const seg = 360 / count;
  const paint = (k) => PAINT[count > 1 && k === count - 1 && k % PAINT.length === 0 ? 3 : k % PAINT.length];

  // Where the chosen one stands under the pointer: one of their slices
  // (which one turns with the round), a little off its middle.
  const at = people.findIndex((m) => m.userId === chosenId);
  const slot = at >= 0 ? at + n * (spins % reps) : -1;
  const jitter = ((((spins * 37) % 60) - 30) / 100) * 0.7 * seg;
  const home = slot >= 0 && spins > 0 ? (((jitter - slot * seg) % 360) + 360) % 360 : 0;
  const hasResult = slot >= 0 && spins > 0;

  const wheel = useRef(null);
  const pointer = useRef(null);
  const dim = useRef(null);
  const pill = useRef(null);
  const stage = useRef(null);
  const angle = useRef(home);
  const busy = useRef(false);
  const spunHere = useRef(false);
  const fresh = useRef(false);
  const timers = useRef([]);
  const [phase, setPhase] = useState("rest");
  // The name on the pill: the one the wheel LANDED on, not the one the
  // state already holds while it is still turning.
  const [shown, setShown] = useState(null);
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };
  // The room's result as it stands now, for a spin whose write was taken back.
  const live = useRef(null);
  live.current = { spins, home, hasResult, currentName };

  const place = (deg) => {
    angle.current = deg;
    if (wheel.current) wheel.current.style.transform = `rotate(${deg}deg)`;
  };

  // A spin that THIS phone saw happen; anything else — the state arriving
  // after the first frame, someone joining the room — stands the wheel
  // where it is, with no spin (§ 5.77).
  useChanged(spins, (now, before) => {
    if (now > before) fresh.current = true;
  });

  useEffect(() => {
    if (fresh.current && hasResult) {
      fresh.current = false;
      run();
      return;
    }
    fresh.current = false;
    if (busy.current) return;
    place(home);
    if (dim.current) dim.current.style.opacity = hasResult ? "1" : "0";
    if (pill.current) {
      pill.current.style.opacity = hasResult ? "1" : "0";
      pill.current.style.transform = "translateX(-50%)";
    }
    setShown(hasResult ? currentName : null);
    setPhase(hasResult ? "landed" : "rest");
  }, [home, spins, slot, count, currentName]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const run = () => {
    busy.current = true;
    setPhase("spinning");
    timers.current.forEach(clearTimeout);
    timers.current = [];
    animate(pill.current, [{ opacity: Number(pill.current?.style.opacity || 0), transform: "translateX(-50%) scale(1)" }, { opacity: 0, transform: "translateX(-50%) scale(.7)" }], { duration: 160, easing: EASE.in });
    animate(dim.current, [{ opacity: Number(dim.current?.style.opacity || 0) }, { opacity: 0 }], { duration: 220, easing: EASE.in });
    // Always forward, a few whole turns more each round, to the same angle
    // on every phone.
    const from = angle.current;
    const turns = 4 + (spins % 3);
    const delta = (((home - from) % 360) + 360) % 360;
    const to = from + 360 * turns + delta;
    const duration = Math.round(3000 + turns * 280);
    const name = currentName;
    const target = spins;
    angle.current = to;
    // The pointer clicks on every slice edge it passes.
    const phaseAt = (((from + seg / 2) % seg) + seg) % seg;
    const first = seg - phaseAt || seg;
    let last = -100;
    for (const t of crossings(to - from, seg, duration, SPIN, first)) {
      const tick = t - last > 70;
      last = t;
      timers.current.push(setTimeout(() => {
        animate(pointer.current, [{ transform: "rotate(0deg)" }, { transform: "rotate(-22deg)", offset: 0.3 }, { transform: "rotate(0deg)" }], { duration: 160, easing: EASE.out, fill: "none" });
        if (tick) sound("tick");
      }, t));
    }
    animate(wheel.current, [{ transform: `rotate(${from}deg)` }, { transform: `rotate(${to}deg)` }], { duration, easing: EASE.spin }).then(() => {
      busy.current = false;
      place(to);
      // The spin was refused while the wheel turned: it goes back to what
      // the room holds, with no winner nobody kept.
      if (live.current.spins < target) {
        const now = live.current;
        spunHere.current = false;
        place(now.home);
        if (dim.current) dim.current.style.opacity = now.hasResult ? "1" : "0";
        if (pill.current) pill.current.style.opacity = now.hasResult ? "1" : "0";
        setShown(now.hasResult ? now.currentName : null);
        setPhase(now.hasResult ? "landed" : "rest");
        return;
      }
      setShown(name);
      setPhase("landed");
      sound("win");
      if (spunHere.current) haptic("success");
      spunHere.current = false;
      animate(dim.current, [{ opacity: 0 }, { opacity: 1 }], { duration: 450, easing: EASE.out });
      animate(pill.current, [{ opacity: 0, transform: "translateX(-50%) translateY(12px) scale(.5)" }, { opacity: 1, transform: "translateX(-50%) translateY(0) scale(1)" }], { easing: { stiffness: 460, damping: 20 } });
      // Confetti from the pointer, wherever the stage has put the wheel.
      const box = stage.current?.getBoundingClientRect();
      const tip = pointer.current?.getBoundingClientRect();
      const y = box && tip && box.height > 0 ? (tip.top + tip.height / 2 - box.top) / box.height : 0.06;
      burst(stage.current, { from: [0.5, y], up: true, count: 28 });
    });
  };

  const spin = () => {
    // One spin at a time: a second tap during the turn used to spin again and
    // put a second name in the chat before the first had landed (§ 5.80).
    if (people.length === 0 || busy.current || phase === "spinning") return;
    spunHere.current = true;
    setPhase("spinning");
    let candidates = people;
    // The last one chosen sits this one out — in a room of three or more. In
    // a room of two that made every «draw of lots» the other person.
    if (people.length > 2 && chosenId) {
      const others = people.filter((m) => m.userId !== chosenId);
      if (others.length > 0) candidates = others;
    }
    const lucky = candidates[Math.floor(Math.random() * candidates.length)];
    const name = lucky.displayName || w.someone;
    sound("pop");
    haptic("medium");
    // What is shared is WHO it landed on, and each phone finds them on its
    // own wheel (§ 5.79).
    Promise.resolve(wrote(apply(
      { batch: { ops: [{ set: { path: "chosen", value: { userId: lucky.userId, name } } }, { incr: { path: "spins", by: 1 } }] } },
      summary({ line: every((w) => (lucky.userId === Spiral.viewer ? w.back : w.line(name))) }),
    ))).catch(() => {
      // Refused before the wheel could turn: the button comes back.
      if (busy.current) return;
      spunHere.current = false;
      setPhase(live.current.hasResult ? "landed" : "rest");
    });
  };

  const spinning = phase === "spinning";
  const landed = phase === "landed" && !!shown;
  // The wheel's own paint: one conic gradient, a slice per name, thin spokes
  // between them; the slice under the pointer stays lit when it lands.
  const conic = slices.length === 0
    ? "conic-gradient(#312E81 0deg 360deg)"
    : `conic-gradient(from ${-seg / 2}deg, ${slices.map((_, k) => `${paint(k)} ${k * seg}deg ${(k + 1) * seg}deg`).join(", ")})`;
  const spokes = `repeating-conic-gradient(from ${-seg / 2}deg, rgb(255 255 255 / .55) 0deg 0.6deg, transparent 0.6deg ${seg}deg)`;
  const lit = ((jitter % 360) + 360) % 360;
  // A name on the left half of the wheel where it STOPS is turned over, so
  // that none is read standing on its head (it turns at the throw, in the blur).
  const upside = (k) => {
    const a = (((k * seg - 90 + home) % 360) + 360) % 360;
    return a > 91 && a < 269;
  };
  const dimPaint = `conic-gradient(from ${lit - seg / 2}deg, transparent 0deg ${seg}deg, rgb(14 8 48 / .62) ${seg}deg)`;

  return (
    <Scene theme="night" bg="radial-gradient(120% 90% at 50% 8%, #4231B8, #1A1352 72%)" className="ww">
      <style>{CSS}</style>
      <Stack gap={8}>
        <Row between className="ww-head" align="center">
          <Text variant="title" className="ww-title">{w.title}</Text>
          {spins > 0 && !spinning && <span className="ww-chip">{w.round(spins)}</span>}
        </Row>

        <div className="ww-stage" ref={stage}>
          <div className="ww-stars" aria-hidden="true">
            {STARS.map((s, i) => <i key={i} style={{ left: `${s.left}%`, top: `${s.top}%`, animationDelay: `${s.delay}s` }} />)}
          </div>
          <div className="ww-box">
            <div className="ww-wheel" ref={(el) => { wheel.current = el; if (el && !el.style.transform) el.style.transform = `rotate(${angle.current}deg)`; }} role="img" aria-label={w.wheel} style={{ background: `${spokes}, ${conic}` }}>
              {slices.map((m, k) => (
                <div
                  key={`${m.userId}-${k}`}
                  className="ww-nm"
                  style={{
                    transform: `translateY(-50%) rotate(${k * seg - 90}deg)${upside(k) ? " translateX(50%) rotate(180deg) translateX(-50%)" : ""}`,
                    textAlign: upside(k) ? "left" : "right",
                    padding: upside(k) ? "0 0 0 8%" : "0 8% 0 0",
                    fontSize: count > 10 ? "6cqi" : count > 6 ? "7cqi" : "8cqi",
                  }}
                >
                  {short(m.displayName)}
                </div>
              ))}
            </div>
            <div className="ww-dim" ref={dim} style={{ background: dimPaint }} />
            <div className="ww-hub" />
            <div className="ww-pointer" ref={pointer} />
            <div className="ww-winner" ref={pill} role="status" aria-live="polite">{shown ? `${shown} 🎉` : ""}</div>
          </div>
        </div>

        <div className="ww-ctrl">
          <Button onPress={spin} disabled={people.length === 0 || spinning}>
            {spinning ? w.spinning : spins > 0 ? w.again : w.spin}
          </Button>
          <div className="ww-note">
            {failed ? w.failed : !members ? w.loading : landed ? <span><b>{shown}</b> · {w.picked}</span> : w.members(people.length)}
          </div>
        </div>
      </Stack>
    </Scene>
  );
}
