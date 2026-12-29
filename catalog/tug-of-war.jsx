import { useEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useChanged, useSound, useHaptic, useViewport, summary } from "@spiral/sdk";
import { animate, burst, spring, EASE } from "@spiral/play";
import { Scene, Stack, Fill, Row, Text, Meta, Button, Avatar, accent } from "@spiral/ui";

const GOAL = 15; // pulls per player it takes to drag the ribbon over your line
const REACH = 26; // how far the goal lines are from the middle, in % of the field
const SEND_MS = 500; // taps go to the room twice a second, summed

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    title: "Перетягування каната", T: { L: "Сині", R: "Червоні" }, by: { L: "синіх", R: "червоних" },
    joined: (t) => `за ${t}`, waiting: "Чекаємо на суперника", need: (t) => `Потрібен хтось за ${t}`,
    pull: "Тягніть!", lead: (t) => `${t} ведуть`, even: "Нарівно", won: (t) => `${t} перемагають!`, banner: (t) => `${t} перемогли!`,
    hint: "Торкайтеся якомога частіше", join: "Торкніться — і ви в команді", pick: { L: "За синіх", R: "За червоних" }, move: { L: "Перейти до синіх", R: "Перейти до червоних" }, side: "Оберіть команду", again: "Ще раз", fresh: "Новий раунд",
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    title: "Перетягивание каната", T: { L: "Синие", R: "Красные" }, by: { L: "синих", R: "красных" },
    joined: (t) => `за ${t}`, waiting: "Ждём соперника", need: (t) => `Нужен кто-то за ${t}`,
    pull: "Тяните!", lead: (t) => `${t} ведут`, even: "Поровну", won: (t) => `${t} побеждают!`, banner: (t) => `${t} победили!`,
    hint: "Касайтесь как можно чаще", join: "Коснитесь — и вы в команде", pick: { L: "За синих", R: "За красных" }, move: { L: "Перейти к синим", R: "Перейти к красным" }, side: "Выберите команду", again: "Ещё раз", fresh: "Новый раунд",
  },
  en: {
    failed: "Couldn't save that — try again",
    title: "Tug of war", T: { L: "Blue", R: "Red" }, by: { L: "Blue", R: "Red" },
    joined: (t) => `pulling for ${t}`, waiting: "Waiting for an opponent", need: (t) => `Someone has to pull for ${t}`,
    pull: "Pull!", lead: (t) => `${t} leads`, even: "Dead even", won: (t) => `${t} wins!`, banner: (t) => `${t} wins!`,
    hint: "Tap as fast as you can", join: "Tap to join a team", pick: { L: "Join Blue", R: "Join Red" }, move: { L: "Move to Blue", R: "Move to Red" }, side: "Pick a team", again: "Again", fresh: "New round",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

// The teams' kit: a shirt, its shade, and confetti for the winners.
const KIT = {
  L: { shirt: "#2f6fe0", shade: "#1d4fb0", confetti: ["#2f6fe0", "#8fb4ff", "#ffffff", "#ffd84d"] },
  R: { shirt: "#e0453a", shade: "#a8271f", confetti: ["#e0453a", "#ffa49c", "#ffffff", "#ffd84d"] },
};
// Where each puller stands along the rope, from the middle out, in % of the
// field. Measured in the studio, every frame of fast heaves: 13 % keeps two
// faces of a team a face and 4 px apart, in the row and full screen, even
// while the tapper leans 4° further; 34 % keeps the last face inside the
// field at the peak of a heave.
const SPOTS = [8, 21, 34];
// At the finish each team stands on its own half, spread out so nobody's
// face is behind anybody else's: winners hopping, losers sat in the mud.
const FINISH = [15, 28, 41];
// Where a figure stands, as a share of the field across from the middle.
const placeOf = (t, i, done) => (t === "L" ? -1 : 1) * (done ? FINISH[i] : SPOTS[i]);
// How far each half of the rope dips toward the ribbon at rest, in degrees.
const SAG = 2.2;
// Leaning back from the feet, by team: + is away from the middle.
const lean = (t, deg) => `rotate(${t === "L" ? -deg : deg}deg)`;
// A move that goes out fast and springs back to where it rests, as one
// animation (an eased segment, then a spring segment), on transform only.
// Restarted by the next tap rather than queued behind it.
const kick = (el, rest, to, { out = 90, stiffness = 320, damping = 14 } = {}) => {
  if (!el) return;
  for (const a of el.getAnimations?.() ?? []) a.cancel();
  const back = spring({ stiffness, damping });
  const total = out + back.duration;
  animate(el, [{ transform: rest, easing: EASE.out }, { transform: to, offset: out / total, easing: back.easing }, { transform: rest }], { duration: total, easing: "linear", fill: "none" });
};
// From wherever an element is now to its new rest, on a spring.
const settle = (el, from, to, options) => {
  if (!el) return;
  const running = el.getAnimations?.() ?? [];
  const now = running.length ? getComputedStyle(el).transform : from;
  for (const a of running) a.cancel();
  animate(el, [{ transform: now === "none" ? from : now }, { transform: to }], { easing: options, fill: "none" });
};
// The banner sweeps in from the side; «Again» pops once it is there. Both
// run as they mount (a ref callback) and rest in their own style.
const sweep = (el) => {
  if (el) animate(el, [{ transform: "translateX(-115%) skewX(-12deg)", opacity: 0 }, { transform: "none", opacity: 1 }], { easing: { stiffness: 210, damping: 19 }, fill: "none" });
};
const pop = (el) => {
  if (el) animate(el, [{ transform: "scale(0.7)", opacity: 0 }, { transform: "none", opacity: 1 }], { easing: { stiffness: 480, damping: 18 }, fill: "none" });
};

// The braid's period along the rope: 10 px stripes at 135° repeat every
// 10 / sin 45° across, so a slide by exactly that is seamless.
const BRAID = 10 / Math.SQRT1_2;
const MUD = ["#6b4426", "#8a5a33", "#a8763f", "#5a3a20"];

// One puller: legs braced, a shirt in the team's colour, arms on the rope,
// and the person's own face for a head. A free place is a dashed outline.
const Puller = ({ t, face, size, cheer = false, sit = false }) => {
  const k = KIT[t];
  return (
    <div style={{ position: "relative", width: size, height: size * 2, transform: `scaleX(${t === "L" ? 1 : -1})` }}>
      <svg viewBox="0 0 40 80" width={size} height={size * 2} aria-hidden="true" style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        {face ? (
          <g strokeLinecap="round" strokeLinejoin="round">
            {sit ? (
              <>
                <path d="M16 52 L30 62 L36 74 M22 52 L36 58 L42 70" stroke="#2a2a35" strokeWidth="5" fill="none" />
                <path d="M34 75 h6 M40 71 h6" stroke="#1a1a22" strokeWidth="4" />
              </>
            ) : (
              <>
                <path d="M18 52 L8 78 M22 52 L30 78" stroke="#2a2a35" strokeWidth="5" fill="none" />
                <path d="M5 78 h7 M27 78 h8" stroke="#1a1a22" strokeWidth="4" />
              </>
            )}
            <rect x="9" y="26" width="22" height="29" rx="9" fill={k.shirt} />
            <rect x="9" y="44" width="22" height="9" rx="4" fill={k.shade} />
            {cheer ? (
              <path d="M12 32 L4 12 M28 32 L36 12" stroke={k.shirt} strokeWidth="5" fill="none" />
            ) : (
              <>
                <path d="M22 33 L40 47" stroke={k.shade} strokeWidth="5" fill="none" />
                <path d="M16 35 L40 49" stroke={k.shirt} strokeWidth="5" fill="none" />
              </>
            )}
          </g>
        ) : (
          <g fill="none" stroke="rgb(255 255 255 / 0.55)" strokeWidth="2" strokeDasharray="4 3">
            <circle cx="20" cy="13" r="11" />
            <rect x="9" y="27" width="22" height="27" rx="9" />
            <path d="M18 55 L10 78 M22 55 L30 78" />
          </g>
        )}
      </svg>
      {face && <div style={{ position: "absolute", left: "50%", top: 0, transform: `translateX(-50%) scaleX(${t === "L" ? 1 : -1})`, borderRadius: "50%", boxShadow: `0 0 0 2px ${k.shirt}` }}>{face}</div>}
    </div>
  );
};

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, put] = useSharedState();
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };
  const apply = (op, said) => wrote(put(op, said));
  const members = useRoomMembers();
  const sound = useSound();
  const haptic = useHaptic();
  const view = useViewport();
  const me = Spiral.viewer;
  const arena = useRef(null);
  const headline = useRef(null);

  // Teams by the ROOM's order of joining — first Blue, then Red, and so on —
  // not by what a phone could see: two joining at once both became Blue (§ 5.80).
  const joined = [...new Set((Array.isArray(state.joined) ? state.joined : []).filter((id) => typeof id === "string"))];
  // Each person's team is their own choice, kept in their own corner
  // (`by.<id>.team`), so no other phone can move them. Someone who joined
  // before there was a choice keeps the room's order: first Blue, then Red.
  const by = isObject(state.by) ? state.by : {};
  const teamOf = (id) => {
    const i = joined.indexOf(id);
    if (i < 0) return null;
    const chosen = isObject(by[id]) ? by[id].team : undefined;
    return chosen === "L" || chosen === "R" ? chosen : i % 2 === 0 ? "L" : "R";
  };
  // Everything about a round is kept under its number, the first under 0, so a
  // pull or a claim still on its way from the last cannot land in this one.
  const round = Number(state.round) || 0;
  const pullsNow = isObject(state.pulls) && isObject(state.pulls[String(round)]) ? state.pulls[String(round)] : {};
  // Won by the round's first claim: a side and a score (once, a side alone).
  const winners = isObject(state.winners) ? state.winners : {};
  const claimed = [].concat(winners[round] ?? []).map((c) => (isObject(c) ? c : { t: c })).find((c) => c.t === "L" || c.t === "R");
  const winner = claimed?.t ?? null;
  const mine = teamOf(me);
  const roster = { L: [], R: [] };
  for (const id of joined) roster[teamOf(id)].push(id);
  const nameOf = (id) => members?.find((m) => m.userId === id)?.displayName ?? id.replace(/^@/, "").split(":")[0];
  const ready = roster.L.length > 0 && roster.R.length > 0;

  // My taps since the last send: shown at once, sent once a second.
  const unsent = useRef(0);
  const timer = useRef(undefined);
  const [, redraw] = useState(0);
  const send = () => {
    timer.current = undefined;
    const k = unsent.current;
    unsent.current = 0;
    if (k > 0 && mine) apply({ incr: { path: ["pulls", String(round), me], by: k } });
  };
  useEffect(() => () => { clearTimeout(timer.current); send(); }, [mine]);

  // Pulls per player PULLING this round: one who pulls hard beats three who do
  // not, and a teammate long gone does not halve the team. + is Blue's way.
  const total = { L: 0, R: 0 };
  const per = (t) => {
    let sum = 0, pulling = 0;
    for (const id of roster[t]) {
      const n = (Number(pullsNow[id]) || 0) + (id === me ? unsent.current : 0);
      if (n > 0) { sum += n; pulling += 1; }
    }
    total[t] = sum;
    return sum / Math.max(1, pulling);
  };
  const lead = ready ? per("L") - per("R") : 0;
  const scoreOf = (t) => `${Math.round(per(t))} : ${Math.round(per(t === "L" ? "R" : "L"))}`;
  const pos = winner ? (winner === "L" ? GOAL : -GOAL) : Math.max(-GOAL, Math.min(GOAL, lead));

  // A player who sees the ribbon over a line says so; the room's first claim
  // counts. It only adds to a list, so one that lost its place is sent again by
  // itself. The app tells of each refused one: it isn't made again soon, nor by
  // a watcher while a player is in the room. A full post takes none.
  const played = !members || joined.some((id) => members.some((m) => m.userId === id));
  const claim = useRef({});
  useEffect(() => {
    if (winner || !ready || Math.abs(lead) < GOAL || (!mine && played)) return;
    if (claim.current.round !== round) claim.current = { round, tries: 0 };
    const asked = claim.current;
    if (asked.sent) return;
    asked.sent = true;
    const answered = (e) => {
      if (e?.code === "full") return;
      setTimeout(() => { asked.sent = false; redraw((n) => n + 1); }, (e ? 60_000 : 4000) * 2 ** asked.tries);
      asked.tries += 1;
    };
    const t = lead > 0 ? "L" : "R";
    // The winners first: two claims at once take each other's place.
    if (t !== mine && !asked.tries) { answered(); return; }
    const item = { t, s: scoreOf(t) };
    if (unsent.current > 0) { clearTimeout(timer.current); send(); }
    put({ listAppend: { path: ["winners", String(round)], item } }, summary({ line: every((w) => w.won(w.T[t])) })).then(answered, answered);
  });
  // Heard by everyone pulling when it lands — not when a finished game opens.
  useChanged(winner, (t) => {
    if (!t || !mine) return;
    sound(t === mine ? "win" : "lose");
    haptic(t === mine ? "success" : "warning");
  });

  // ---------------------------------------------------------------- the pull
  // Everything below moves `transform` and `opacity` only, through the shared
  // helpers; React state never changes per frame.
  const world = useRef(null);
  const ropeLayer = useRef(null);
  const crewLayer = useRef(null);
  const halfL = useRef(null);
  const halfR = useRef(null);
  const braidL = useRef(null);
  const braidR = useRef(null);
  const knot = useRef(null);
  const ribbon = useRef(null);
  const lines = { L: useRef(null), R: useRef(null) };
  const fx = useRef(null);
  const streakBadge = useRef(null);
  const bodies = useRef(new Map());
  const pit = useRef(null);
  // The mud pit's place: the middle, or under whoever lost.
  const pitOf = (won) => {
    if (!won) return 0;
    const lost = roster[won === "L" ? "R" : "L"].slice(0, 3).length || 1;
    const middle = FINISH.slice(0, lost).reduce((a, b) => a + b, 0) / lost;
    return won === "L" ? middle : -middle;
  };
  const [fieldW, setFieldW] = useState(300);
  useEffect(() => {
    const el = arena.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => setFieldW(el.getBoundingClientRect().width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The ribbon's knot sits where the two halves of the rope meet.
  const sagPx = 0.8 * fieldW * Math.tan((SAG * Math.PI) / 180);

  // How each puller stands at rest: upright while waiting, braced while pulling;
  // at the finish the winners stand and cheer, the losers sit in the mud.
  const UP = "translateY(0%) rotate(0deg)";
  const SAT = (t) => `translateY(16%) ${lean(t, 8)}`;
  const restOf = (t, won = winner) => (won ? (won === t ? UP : SAT(t)) : ready ? `translateY(0%) ${lean(t, 9)}` : UP);

  // One heave: the team leans back and springs upright, the tapper a little
  // harder; heels dig in; the rope snaps taut; the braid runs; the ribbon
  // swings; the other team is yanked forward. Seen on every phone.
  const heave = (t, hardest) => {
    const other = t === "L" ? "R" : "L";
    for (const id of roster[t].slice(0, 3)) {
      const b = bodies.current.get(id);
      kick(b?.lean, restOf(t), `translateY(0%) ${lean(t, id === hardest ? 21 : 17)}`, { out: 85, stiffness: 340, damping: 13 });
      animate(b?.dust, [{ opacity: 0.9, transform: "translateX(0) scale(0.4)" }, { opacity: 0, transform: `translateX(${t === "L" ? -16 : 16}px) translateY(-4px) scale(1.6)` }], { duration: 420, easing: EASE.out, fill: "none" });
    }
    for (const id of roster[other].slice(0, 3)) kick(bodies.current.get(id)?.lean, restOf(other), `translateY(0%) ${lean(other, -9)}`, { out: 110, stiffness: 260, damping: 12 });
    kick(halfL.current, `rotate(${SAG}deg)`, "rotate(0deg)", { out: 70, stiffness: 520, damping: 8 });
    kick(halfR.current, `rotate(${-SAG}deg)`, "rotate(0deg)", { out: 70, stiffness: 520, damping: 8 });
    kick(knot.current, `translateY(${sagPx}px)`, "translateY(0px)", { out: 70, stiffness: 520, damping: 8 });
    const run = t === "L" ? -BRAID : BRAID;
    for (const braid of [braidL.current, braidR.current]) animate(braid, [{ transform: "translateX(0)" }, { transform: `translateX(${run}px)` }], { duration: 160, easing: EASE.out, fill: "none" });
    kick(ribbon.current, "rotate(0deg)", `rotate(${t === "L" ? -26 : 26}deg)`, { out: 80, stiffness: 150, damping: 5 });
    if (danger) kick(world.current, "translate(0px, 0px)", "translate(2px, -1px)", { out: 30, stiffness: 900, damping: 10 });
  };
  const tappedAt = useRef(0);
  const pulled = useRef({ L: 0, R: 0 });
  useEffect(() => {
    for (const t of ["L", "R"]) {
      if (total[t] > pulled.current[t] && !winner) heave(t, t === mine && performance.now() - tappedAt.current < 80 ? me : undefined);
      pulled.current[t] = total[t];
    }
  });

  // The balance: rope and ribbon go all the way, the teams a little less, on a
  // spring that just overshoots. At the finish the teams stand on their own
  // halves and the rope drops to the grass, slack.
  const shift = (-pos / GOAL) * REACH;
  const crewShift = winner ? 0 : shift * 0.08;
  const ropeOf = (sh, won) => `translate(${sh}%, ${won ? dropPx : 0}px)`;
  const was = useRef({ shift, crewShift, won: Boolean(winner) });
  useEffect(() => {
    const before = was.current;
    const won = Boolean(winner);
    if (before.shift === shift && before.crewShift === crewShift && before.won === won) return;
    const spr = won !== before.won ? { stiffness: 170, damping: 14 } : { stiffness: 230, damping: 15 };
    settle(ropeLayer.current, ropeOf(before.shift, before.won), ropeOf(shift, won), spr);
    settle(crewLayer.current, `translateX(${before.crewShift}%)`, `translateX(${crewShift}%)`, spr);
    was.current = { shift, crewShift, won };
  }, [shift, crewShift, Boolean(winner)]);

  // Near a line, that line pulses red: one more heave and it is over.
  const near = pos / GOAL;
  const danger = winner ? null : near > 0.6 ? "L" : near < -0.6 ? "R" : null;
  useEffect(() => {
    for (const t of ["L", "R"]) {
      const el = lines[t].current;
      if (!el) continue;
      for (const a of el.getAnimations?.() ?? []) a.cancel();
      if (danger === t) animate(el, [{ opacity: 1 }, { opacity: 0.35 }], { duration: 420, iterations: Infinity, direction: "alternate", easing: EASE.inOut, fill: "none" });
    }
  }, [danger]);

  // The tapper's own reward: a «+1» from their puller, and a streak «×N».
  const streak = useRef(0);
  const cheer = () => {
    const now = performance.now();
    streak.current = now - tappedAt.current < 420 ? streak.current + 1 : 1;
    tappedAt.current = now;
    const host = fx.current;
    const head = bodies.current.get(me)?.lean;
    if (!host || !head) return;
    const box = host.getBoundingClientRect();
    const at = head.getBoundingClientRect();
    const plus = document.createElement("div");
    plus.textContent = "+1";
    plus.setAttribute("aria-hidden", "true");
    plus.style.cssText = `position:absolute;left:${at.left - box.left + at.width / 2}px;top:${at.top - box.top - 4}px;transform:translate(-50%,0);font-weight:900;font-size:16px;color:#ffffff;text-shadow:0 1px 0 ${KIT[mine].shade},0 0 6px rgb(0 0 0 / 0.35);pointer-events:none`;
    host.appendChild(plus);
    animate(plus, [{ transform: "translate(-50%, 0) scale(0.7)", opacity: 1 }, { transform: "translate(-50%, -26px) scale(1)", opacity: 1, offset: 0.6 }, { transform: "translate(-50%, -34px) scale(1)", opacity: 0 }], { duration: 620, easing: EASE.out, fill: "none" }).then(() => plus.remove());
    const badge = streakBadge.current;
    if (badge && streak.current >= 3) {
      badge.firstChild.textContent = `×${streak.current}`;
      animate(badge, [{ opacity: 0, transform: "scale(0.6)" }, { opacity: 1, transform: "scale(1.12)", offset: 0.18 }, { opacity: 1, transform: "scale(1)", offset: 0.65 }, { opacity: 0, transform: "scale(1)" }], { duration: 900, easing: "linear", fill: "none" }).then(() => {
        // Gone from the page once the streak is over, not only from sight.
        if (performance.now() - tappedAt.current > 850) badge.firstChild.textContent = "";
      });
      for (const [k, line] of [...badge.querySelectorAll("i")].entries()) {
        animate(line, [{ opacity: 0.9, transform: "translateX(0) scaleX(0.4)" }, { opacity: 0, transform: `translateX(${mine === "L" ? -18 : 18}px) scaleX(1)` }], { duration: 300, delay: k * 40, easing: EASE.out, fill: "none" });
      }
    }
  };

  // The finish, as its own moment: the rope drops slack, the winners walk out
  // and hop with their arms up, the losers sit down in the mud with a splash;
  // the winners' banner sweeps across, confetti follows, only then «Again».
  // A phone that opens a finished round sees the end at once.
  const [stage, setStage] = useState(winner ? 2 : 0);
  const wasWinner = useRef(winner);
  useEffect(() => {
    const before = wasWinner.current;
    wasWinner.current = winner;
    const live = winner && before !== winner;
    const back = !winner && before;
    if (!live && !back) return undefined;
    const spr = { stiffness: 190, damping: 16 };
    for (const t of ["L", "R"]) {
      roster[t].slice(0, 3).forEach((id, i) => {
        const b = bodies.current.get(id);
        settle(b?.place, `translateX(${placeOf(t, i, !winner)}%)`, `translateX(${placeOf(t, i, Boolean(winner))}%)`, spr);
        settle(b?.lean, back ? restOf(t, before) : `translateY(0%) ${lean(t, 9)}`, restOf(t), spr);
      });
    }
    settle(pit.current, `translateX(${pitOf(back ? before : null)}%)`, `translateX(${pitOf(winner)}%)`, spr);
    for (const [el, deg] of [[halfL.current, SAG], [halfR.current, -SAG]]) {
      if (winner) animate(el, [{ transform: `rotate(${deg}deg)` }, { transform: "rotate(0deg)" }], { duration: 300, easing: EASE.in, fill: "none" });
      else animate(el, [{ transform: "rotate(0deg)" }, { transform: `rotate(${deg}deg)` }], { duration: 300, easing: EASE.out, fill: "none" });
    }
    if (back) { setStage(0); return undefined; }
    // The streak is over with the round.
    for (const a of streakBadge.current?.getAnimations?.({ subtree: true }) ?? []) a.cancel();
    if (streakBadge.current?.firstChild) streakBadge.current.firstChild.textContent = "";
    const timers = [
      setTimeout(() => {
        burst(arena.current, { from: [0.5 + pitOf(winner) / 100, 1 - ground / 100], colors: MUD, count: 20, spread: 0.2, up: true });
        roster[winner].slice(0, 3).forEach((id, i) => {
          animate(bodies.current.get(id)?.lean, [
            { transform: UP, easing: EASE.out },
            { transform: "translateY(-16%) rotate(0deg)", easing: EASE.in },
            { transform: UP },
          ], { duration: 440, delay: i * 90, iterations: 3, easing: "linear", fill: "none" });
        });
      }, 380),
      setTimeout(() => setStage(1), 300),
      setTimeout(() => burst(arena.current, { from: [winner === "L" ? 0.27 : 0.73, 0.32], colors: KIT[winner].confetti, count: 32, up: true }), 900),
      setTimeout(() => setStage(2), 1250),
    ];
    return () => timers.forEach(clearTimeout);
  }, [winner, round]);

  // Joining is a choice (operator, 2026-11-13). A button names the side; a tap
  // on a half of the field joins that half, in the middle the side with fewer
  // players. The first one in a chat of two calls the other.
  const join = (t) => {
    if (!members || mine) return;
    const other = members.length === 2 && joined.length === 0 ? members.find((m) => m.userId !== me)?.userId : undefined;
    apply({ batch: { ops: [
      { listAppend: { path: "joined", item: me } },
      { set: { path: Spiral.mine("team"), value: t } },
    ] } }, summary({ line: every((w) => w.joined(w.by[t])), ...(other ? { challenge: other } : {}) }));
    sound("pop");
    haptic("medium");
  };
  // A player may change sides whenever no round is being pulled: between
  // rounds, and while one cannot start because a side is empty.
  const refusedMove = useRef(false);
  const switchTo = (t, quiet = false) => {
    if (!mine || t === mine || (ready && !winner)) return;
    const write = put({ set: { path: Spiral.mine("team"), value: t } }, summary({ line: every((w) => w.joined(w.by[t])) }));
    // Made for a stuck player: refused, it stays quiet and isn't made again.
    if (quiet) write.catch(() => { refusedMove.current = true; });
    else wrote(write);
    sound("pop");
    haptic("light");
  };
  // A room can end up all on one side — two tapping Blue at once, or someone
  // moving to the winners before «Again» — and the round can never start.
  // Everyone there is offered the move; if nobody takes it, the one who joined
  // that side last moves after a while (their own phone, their own corner).
  const otherOf = (t) => (t === "L" ? "R" : "L");
  const stuck = !winner && Boolean(mine) && roster[mine].length >= 2 && roster[otherOf(mine)].length === 0;
  const lastIn = mine ? roster[mine].reduce((a, id) => (joined.indexOf(id) > joined.indexOf(a) ? id : a), roster[mine][0]) : null;
  useEffect(() => {
    if (!stuck || lastIn !== me) return undefined;
    const t = setTimeout(() => refusedMove.current || switchTo(otherOf(mine), true), 6000);
    return () => clearTimeout(t);
  }, [stuck, lastIn, mine]);
  const fewer = () => (roster.L.length === roster.R.length ? (joined.length % 2 === 0 ? "L" : "R") : roster.L.length < roster.R.length ? "L" : "R");
  const tap = (e) => {
    if (winner) return;
    if (!mine) {
      const box = e?.currentTarget?.getBoundingClientRect?.();
      const at = box && box.width ? (e.clientX - box.left) / box.width : 0.5;
      join(at < 0.4 ? "L" : at > 0.6 ? "R" : fewer());
      return;
    }
    if (!ready) return;
    cheer();
    unsent.current += 1;
    if (timer.current === undefined) timer.current = setTimeout(send, SEND_MS);
    redraw((n) => n + 1);
    haptic("light");
  };

  const reset = () => {
    // The next round by number, the same from every phone that presses at
    // once; old pulls go by number, so a late press takes nothing of the new
    // round. The last winners are kept.
    apply({ batch: { ops: [
      ...Object.keys(state.pulls ?? {}).map((k) => ({ del: { path: ["pulls", k] } })),
      ...Object.keys(winners).filter((k) => Number(k) < round - 3).map((k) => ({ del: { path: ["winners", k] } })),
      { set: { path: "round", value: round + 1 } },
    ] } }, summary({ line: every((w) => w.fresh) }));
    sound("pop");
  };

  // The banner says who won; the head stays calm.
  const title = winner ? w.title
    : roster.L.length + roster.R.length === 0 ? w.title
    : !ready ? w.waiting
    : Math.abs(lead) < 0.5 ? (Object.keys(pullsNow).length === 0 && unsent.current === 0 ? w.pull : w.even)
    : w.lead(w.T[lead > 0 ? "L" : "R"]);
  // A new headline pops in; the same one does not.
  useEffect(() => {
    animate(headline.current, [{ transform: "translateY(6px) scale(0.94)", opacity: 0.3 }, { transform: "none", opacity: 1 }], { easing: { stiffness: 460, damping: 22 }, fill: "none" });
  }, [title]);
  const hint = winner ? "" : !mine ? w.join : !ready ? w.need(w.by[mine === "L" ? "R" : "L"]) : w.hint;
  const color = { L: accent(0), R: accent(1) };
  const size = view.mode === "expanded" ? 52 : 40;
  const touch = view.mode === "expanded" ? "none" : "manipulation";
  // Where the pullers stand, from the field's bottom: lower in the chat's
  // square, nearer the middle on the tall full screen.
  const ground = view.mode === "expanded" ? 34 : 20;
  const ropeAt = `calc(${ground}% + ${size * 0.74}px)`;
  // How far the rope falls when the pull is over: to the grass at the feet.
  const dropPx = size * 0.74 - 3;

  // The banner keeps the round as it ended — its winners and its counts —
  // even when someone changes sides before the next one. The counts are the
  // claim's; this phone's own for a round won before claims kept them.
  const finale = useRef(null);
  if (!winner) finale.current = null;
  if (winner && finale.current?.round !== round) {
    finale.current = { round, faces: roster[winner].slice(0, 3), score: scoreOf(winner) };
  }

  // A side to pull for: its colour, its name, how many pull for it now. The
  // side with fewer players glows a little as a hint; yours carries a tick.
  // Compact between rounds, where «Again» shares the row.
  const side = (t, compact = false) => {
    const n = roster[t].length;
    const marked = mine === t;
    const hint = !mine && !winner && n < roster[t === "L" ? "R" : "L"].length;
    const act = () => (mine ? switchTo(t) : join(t));
    return (
      <span
        key={t}
        role="button"
        tabIndex={0}
        aria-pressed={marked}
        aria-label={`${w.pick[t]} · ${n}`}
        onClick={act}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act(); } }}
        style={{
          flex: compact ? "none" : "1 1 0", minWidth: 0, minHeight: 40, padding: compact ? "0 11px" : "0 12px", boxSizing: "border-box",
          display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5, borderRadius: 999, cursor: "pointer",
          background: marked ? KIT[t].shirt : hint ? "rgb(255 255 255 / 0.16)" : "rgb(0 0 0 / 0.2)",
          boxShadow: marked ? `0 2px 0 ${KIT[t].shade}` : `inset 0 0 0 2px ${KIT[t].shirt}${hint ? ", 0 0 12px rgb(255 255 255 / 0.25)" : ""}`,
          color: "#ffffff", fontWeight: 800, fontSize: compact ? 13 : 14, whiteSpace: "nowrap", userSelect: "none", WebkitUserSelect: "none", touchAction: "manipulation",
          transition: "background 0.25s var(--s-ease-out), box-shadow 0.25s var(--s-ease-out)",
        }}
      >
        {marked && (
          <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: "none" }}><path d="M5 12.5 L10 17 L19 7" fill="none" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        )}
        <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{compact ? w.T[t] : w.pick[t]}</span>
        {/* Between rounds the field already shows who stands where. */}
        {!compact && <span aria-hidden="true" style={{ flex: "none", minWidth: 20, padding: "0 6px", borderRadius: 999, background: "rgb(255 255 255 / 0.22)", fontSize: 12, textAlign: "center", fontVariantNumeric: "tabular-nums" }}>{n}</span>}
      </span>
    );
  };

  // A team at its end of the rope: up to three pullers, nearest the middle
  // in front, and a free place for whoever joins next.
  const team = (t) => {
    const people = roster[t].slice(0, 3);
    const spots = people.length ? people : [null];
    return spots.map((id, i) => (
      <div
        key={`${t}-${id ?? "free"}`}
        ref={(el) => { if (id) bodies.current.set(id, { ...bodies.current.get(id), place: el }); }}
        style={{ position: "absolute", left: 0, right: 0, bottom: `${ground}%`, height: 0, transform: `translateX(${placeOf(t, i, Boolean(winner))}%)`, zIndex: 3 - i }}
      >
        <div style={{ position: "absolute", left: "50%", bottom: 0, transform: "translateX(-50%)" }}>
          <span ref={(el) => { if (id) bodies.current.set(id, { ...bodies.current.get(id), dust: el }); }} aria-hidden="true" style={{ position: "absolute", bottom: -2, [t === "L" ? "left" : "right"]: -4, width: size * 0.5, height: size * 0.22, borderRadius: "50%", background: "radial-gradient(closest-side, rgb(214 186 140 / 0.95), rgb(214 186 140 / 0))", opacity: 0, pointerEvents: "none" }} />
          <div ref={(el) => { if (id) bodies.current.set(id, { ...bodies.current.get(id), lean: el }); }} style={{ transform: id ? restOf(t) : "none", transformOrigin: "50% 100%" }}>
            <Puller t={t} size={size} cheer={winner === t} sit={Boolean(winner) && winner !== t} face={id ? <Avatar name={nameOf(id)} userId={id} src={members?.find((m) => m.userId === id)?.avatarUrl} size={Math.round(size * 0.62)} /> : null} />
          </div>
        </div>
      </div>
    ));
  };
  // Half of the rope: a clipped band, its braid a wider strip inside that
  // slides through on a heave; it dips toward the ribbon at rest.
  const half = (side) => (
    <div ref={side === "L" ? halfL : halfR} style={{ position: "absolute", [side === "L" ? "left" : "right"]: "-30%", width: "80.4%", bottom: ropeAt, height: 8, borderRadius: 4, overflow: "hidden", transformOrigin: side === "L" ? "0% 50%" : "100% 50%", transform: `rotate(${winner ? 0 : side === "L" ? SAG : -SAG}deg)`, boxShadow: "0 2px 0 rgb(0 0 0 / 0.28)" }}>
      <div ref={side === "L" ? braidL : braidR} style={{ position: "absolute", top: 0, bottom: 0, left: -2 * BRAID, right: -2 * BRAID, background: "repeating-linear-gradient(135deg, #8a5a2b 0 5px, #c99b5a 5px 10px)" }} />
    </div>
  );

  // A field (§ 5.76): grass in stripes, a mud pit, a dashed line for each
  // team. The rope, its ribbon and the teams slide together.
  return (
    <Scene theme="field" bg="linear-gradient(180deg, #1f5130 0%, #163d24 100%)">
      <Stack>
        <Text variant="title" truncate><span ref={headline} style={{ display: "inline-block" }}>{title}</span></Text>
        <Fill>
          <div
            ref={arena}
            className="tw-arena"
            onPointerDown={tap}
            style={{
              position: "relative", height: "100%", overflow: "hidden", borderRadius: 14, touchAction: touch, cursor: "pointer", userSelect: "none", WebkitUserSelect: "none",
              background: "repeating-linear-gradient(90deg, #4f9d4a 0 12.5%, #5aab53 12.5% 25%)",
              boxShadow: "inset 0 0 0 2px rgb(255 255 255 / 0.12), inset 0 -30px 40px rgb(0 0 0 / 0.12)",
            }}
          >
            <div ref={world} style={{ position: "absolute", inset: 0 }}>
              {ready && !winner && (
                <div aria-hidden="true" style={{ position: "absolute", top: "7%", left: 0, right: 0, display: "flex", justifyContent: "center", gap: 8, pointerEvents: "none" }}>
                  {["L", "R"].map((t) => (
                    <span key={t} style={{ minWidth: 44, padding: "3px 10px", borderRadius: 999, background: KIT[t].shirt, color: "#ffffff", fontWeight: 900, fontSize: 15, textAlign: "center", fontVariantNumeric: "tabular-nums", boxShadow: `0 2px 0 ${KIT[t].shade}` }}>{Math.round(per(t))}</span>
                  ))}
                </div>
              )}
              {/* The mud: in the middle while the rope is live, under the losers after. */}
              <div ref={pit} style={{ position: "absolute", left: 0, right: 0, bottom: `${ground - 9}%`, height: "18%", transform: `translateX(${pitOf(winner)}%)`, pointerEvents: "none" }}>
                <div style={{ position: "absolute", left: "34%", right: "34%", top: 0, bottom: 0, borderRadius: "50%", background: "radial-gradient(closest-side, #5a3a20, #7a5030 60%, rgb(138 90 51 / 0) 100%)" }} />
              </div>
              <div style={{ position: "absolute", top: "8%", bottom: "8%", left: "50%", borderLeft: "2px solid rgb(255 255 255 / 0.55)" }} />
              {["L", "R"].map((t) => (
                <div key={t} ref={lines[t]} style={{ position: "absolute", top: "8%", bottom: "8%", left: `${50 + (t === "L" ? -REACH : REACH)}%`, borderLeft: `3px dashed ${danger === t ? "#ff4d3d" : KIT[t].shirt}`, boxShadow: danger === t ? "0 0 12px 2px rgb(255 77 61 / 0.6)" : "none", filter: danger === t ? "none" : "brightness(1.25)" }} />
              ))}
              <div ref={crewLayer} style={{ position: "absolute", inset: 0, transform: `translateX(${crewShift}%)`, pointerEvents: "none", zIndex: winner ? 2 : 0 }}>
                {team("L")}
                {team("R")}
              </div>
              <div ref={ropeLayer} style={{ position: "absolute", inset: 0, transform: ropeOf(shift, Boolean(winner)), pointerEvents: "none", zIndex: winner ? 0 : 1 }}>
                {half("L")}
                {half("R")}
                {/* The ribbon, tied where the halves meet, swinging from its knot. */}
                <div ref={knot} style={{ position: "absolute", left: "50%", bottom: ropeAt, width: 0, height: 0, transform: `translateY(${winner ? 0 : sagPx}px)`, opacity: winner ? 0 : 1, transition: "opacity 0.25s var(--s-ease-in)" }}>
                  <div ref={ribbon} style={{ position: "absolute", left: -9, top: -2, width: 18, height: 36, transformOrigin: "50% 0%" }}>
                    <svg viewBox="0 0 18 36" width="18" height="36" aria-hidden="true">
                      <path d="M4 3 C3 14 2 22 1 34 L7 29 L9 34 C10 22 9 12 8 3 Z" fill="#e0453a" />
                      <path d="M10 3 C11 13 13 21 17 33 L11 30 L9 34 C9 22 9 12 8 3 Z" fill="#ffd84d" />
                      <circle cx="8" cy="4" r="4" fill="#ffd84d" stroke="#8a5a2b" strokeWidth="1.5" />
                    </svg>
                  </div>
                </div>
              </div>
            </div>
            {/* The winners' banner sweeps across the top of the field, over
                no one's face: the winners' faces, the words, the counts. */}
            {winner && stage >= 1 && (
              <div style={{ position: "absolute", top: "5%", left: 6, right: 6, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
                <div ref={sweep} style={{ display: "flex", alignItems: "center", gap: 8, maxWidth: "100%", padding: "5px 10px 5px 6px", borderRadius: 14, background: `linear-gradient(180deg, ${KIT[winner].shirt}, ${KIT[winner].shade})`, color: "#ffffff", boxShadow: "0 6px 16px rgb(0 0 0 / 0.3), inset 0 1px 0 rgb(255 255 255 / 0.3)" }}>
                  <span style={{ display: "flex", flex: "none" }}>
                    {finale.current.faces.map((id, i) => (
                      <span key={id} style={{ marginLeft: i ? -7 : 0, borderRadius: "50%", boxShadow: "0 0 0 2px #ffffff", display: "inline-flex", zIndex: 3 - i }}>
                        <Avatar name={nameOf(id)} userId={id} src={members?.find((m) => m.userId === id)?.avatarUrl} size={20} />
                      </span>
                    ))}
                  </span>
                  <span style={{ fontWeight: 900, fontSize: "clamp(13px, 4.6cqmin, 20px)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>{w.banner(w.T[winner])}</span>
                  <span style={{ flex: "none", padding: "1px 7px", borderRadius: 999, background: "rgb(255 255 255 / 0.22)", fontWeight: 800, fontSize: 13, fontVariantNumeric: "tabular-nums" }}>{String(claimed.s ?? finale.current.score)}</span>
                </div>
              </div>
            )}
            {/* The tapper's own: rising «+1»s, and a streak badge. */}
            <div ref={fx} aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }}>
              {mine && (
                <div ref={streakBadge} style={{ position: "absolute", top: "7%", [mine === "L" ? "left" : "right"]: "4%", opacity: 0, display: "flex", alignItems: "center", gap: 4, flexDirection: mine === "L" ? "row-reverse" : "row" }}>
                  <span style={{ padding: "2px 9px", borderRadius: 999, background: "#ffd84d", color: "#3b2a00", fontWeight: 900, fontSize: 15, boxShadow: `0 2px 0 ${KIT[mine].shade}` }} />
                  <span style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    {[14, 20, 12].map((len, k) => <i key={k} style={{ display: "block", width: len, height: 2, borderRadius: 1, background: "rgb(255 255 255 / 0.85)", transformOrigin: mine === "L" ? "100% 50%" : "0% 50%", opacity: 0 }} />)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </Fill>
        <Meta align="center" style={{ minHeight: "1.4em" }}>{failed ? w.failed : hint}</Meta>
        {winner ? (
          // Between rounds: switch sides if you like, then go again.
          <Row between style={{ minHeight: 40 }}>
            <div ref={stage >= 2 ? pop : undefined} style={{ display: "flex", gap: 6, minWidth: 0, opacity: stage >= 2 ? 1 : 0, pointerEvents: stage >= 2 ? "auto" : "none" }}>
              {side("L", true)}
              {side("R", true)}
            </div>
            <div ref={stage >= 2 ? pop : undefined} style={{ flex: "none", opacity: stage >= 2 ? 1 : 0, pointerEvents: stage >= 2 ? "auto" : "none" }}>
              <Button onPress={reset}>{w.again}</Button>
            </div>
          </Row>
        ) : !mine ? (
          // Not in yet: pick a side.
          <div style={{ display: "flex", gap: 8, minHeight: 40 }} aria-label={w.side} role="group">
            {side("L")}
            {side("R")}
          </div>
        ) : stuck ? (
          // Everyone is on one side: offer the other.
          <div style={{ display: "flex", minHeight: 40 }}>
            <span
              role="button"
              tabIndex={0}
              onClick={() => switchTo(otherOf(mine))}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); switchTo(otherOf(mine)); } }}
              style={{ flex: "1 1 auto", minHeight: 40, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 999, cursor: "pointer", background: KIT[otherOf(mine)].shirt, boxShadow: `0 2px 0 ${KIT[otherOf(mine)].shade}`, color: "#ffffff", fontWeight: 800, fontSize: 15, userSelect: "none", WebkitUserSelect: "none", touchAction: "manipulation" }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" style={{ transform: mine === "R" ? "scaleX(-1)" : undefined }}><path d="M4 12 H19 M13 6 L19 12 L13 18" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
              {w.move[otherOf(mine)]}
            </span>
          </div>
        ) : (
          <Row between style={{ minHeight: 40 }}>
            <Meta truncate style={{ minWidth: 0 }}>
              <span style={{ color: color.L }}>●</span> {roster.L.map((id) => nameOf(id).split(" ")[0]).join(", ") || "—"}
              &nbsp;&nbsp;
              <span style={{ color: color.R }}>●</span> {roster.R.map((id) => nameOf(id).split(" ")[0]).join(", ") || "—"}
            </Meta>
          </Row>
        )}
      </Stack>
    </Scene>
  );
}
