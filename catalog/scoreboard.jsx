import { useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Button, Avatar } from "@spiral/ui";
import { animate, EASE } from "@spiral/play";

// One, few, many — Ukrainian and Russian count in three forms.
const slavic = (n, one, few, many) => {
  const d = n % 10;
  const h = n % 100;
  if (h >= 11 && h <= 14) return many;
  if (d === 1) return one;
  if (d >= 2 && d <= 4) return few;
  return many;
};

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    title: "Рахунок гри",
    loading: "Завантаження гравців…",
    leader: "Лідер", plus: (n) => `Додати очко: ${n}`, minus: (n) => `Відняти очко: ${n}`, has: (name, n) => `${name}: ${n} ${slavic(n, "бал", "бали", "балів")}`,
    leads: (n) => `Лідер має ${n} ${slavic(n, "бал", "бали", "балів")}`,
    leader1: (name, n) => `Попереду ${name}: ${n} ${slavic(n, "бал", "бали", "балів")}`,
    fresh: "Гра щойно почалася",
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    title: "Счёт игры",
    loading: "Загрузка игроков…",
    leader: "Лидер", plus: (n) => `Добавить очко: ${n}`, minus: (n) => `Убрать очко: ${n}`, has: (name, n) => `${name}: ${n} ${slavic(n, "очко", "очка", "очков")}`,
    leads: (n) => `У лидера ${n} ${slavic(n, "очко", "очка", "очков")}`,
    leader1: (name, n) => `Впереди ${name}: ${n} ${slavic(n, "очко", "очка", "очков")}`,
    fresh: "Игра только началась",
  },
  en: {
    failed: "Couldn't save that — try again",
    title: "Scoreboard",
    loading: "Loading players…",
    leader: "Leader", plus: (n) => `Add a point: ${n}`, minus: (n) => `Take a point: ${n}`, has: (name, n) => `${name}: ${n} ${n === 1 ? "point" : "points"}`,
    leads: (n) => `The leader has ${n} ${n === 1 ? "point" : "points"}`,
    leader1: (name, n) => `${name} leads with ${n} ${n === 1 ? "point" : "points"}`,
    fresh: "The game has just started",
  },
};

// The viewer's language — or, from a runtime older than the host saying it,
// the frame's own, which is the phone's.
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
// The line an action writes to the card, once per language, so each reader's
// phone shows its own (§ 5.68).
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));

// `animate`, keeping the last frame by hand. WebKit's `commitStyles` wrote the
// FIRST frame back for some delays (a 900 ms spring delayed 180 or 240 ms,
// measured 2026-11-13), and a tile stayed edge-on; so the motion holds its end
// and this writes it to the element, then lets the finished motion go.
const move = (el, frames, options = {}) => {
  if (!el) return Promise.resolve();
  const last = { ...frames[frames.length - 1] };
  delete last.offset;
  const done = () => {
    if (options.fill === "none") return;
    Object.assign(el.style, last);
    for (const a of el.getAnimations?.() ?? []) if (a.playState === "finished") a.cancel();
  };
  try {
    return animate(el, frames, { ...options, fill: options.fill === "none" ? "none" : "backwards" }).then(done, done);
  } catch {
    // A page with no Web Animations (a test's DOM): the end state, at once.
    done();
    return Promise.resolve();
  }
};

// Question 412: a stadium scoreboard. Floodlights over the pitch, a dark LED
// board, each player's points in amber digits that roll up when they change,
// a "+1" that floats off, and a crown that pops onto the leader.
const STADIUM = "radial-gradient(45% 40% at 8% -6%, rgb(255 255 255 / 0.42), transparent 70%), radial-gradient(45% 40% at 92% -6%, rgb(255 255 255 / 0.42), transparent 70%), repeating-linear-gradient(90deg, #166534 0 26px, #14532d 26px 52px) bottom / 100% 26% no-repeat, linear-gradient(180deg, #0b1630, #13284d 74%, #14532d 74%)";
const BANDS = ["#f2405c", "#3a86ff", "#f5a20c", "#16b37e", "#9b5de5", "#f15bb5"];
const CSS = `
.sb { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) auto; gap: clamp(5px, 2cqi, 10px); height: 100%; min-width: 0; }
.sb-board { display: flex; flex-direction: column; min-height: 0; border-radius: 14px; padding: clamp(6px, 2.4cqi, 12px); background: radial-gradient(circle, rgb(255 255 255 / 0.05) 1px, transparent 1.4px) 0 0 / 6px 6px, linear-gradient(180deg, #111827, #0a0f1c); box-shadow: 0 0 0 3px #1f2937, 0 0 0 5px #374151, 0 8px 20px rgb(0 0 0 / 0.5); }
.sb-title { display: flex; align-items: center; gap: 8px; padding-right: 26px; margin-bottom: clamp(3px, 1.4cqi, 8px); font-family: ui-monospace, "SF Mono", Menlo, monospace; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; font-size: clamp(12px, 4cqi, 17px); color: #ffcc33; text-shadow: 0 0 8px rgb(255 204 51 / 0.6); min-width: 0; }
.sb-title span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sb-title i { flex: none; width: 7px; height: 7px; border-radius: 50%; background: #ef4444; box-shadow: 0 0 6px #ef4444; animation: sb-live 1.4s var(--s-ease-in-out) infinite alternate; }
@keyframes sb-live { to { opacity: 0.3; } }
.sb-rows { display: flex; flex-direction: column; gap: clamp(3px, 1.2cqi, 6px); min-height: 0; overflow: hidden; }
.sb-row { position: relative; display: flex; align-items: center; gap: clamp(6px, 2cqi, 10px); padding: 2px 4px 2px 10px; border-radius: 10px; background: rgb(255 255 255 / 0.06); min-width: 0; }
.sb-row::before { content: ""; position: absolute; left: 0; top: 6px; bottom: 6px; width: 4px; border-radius: 2px; background: var(--band); }
.sb-name { flex: 1; min-width: 0; display: flex; align-items: center; gap: 4px; color: #f8fafc; font-weight: 650; }
.sb-name span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sb-crown { flex: none; display: inline-block; font-size: 15px; line-height: 1; }
.sb-score { position: relative; flex: none; min-width: 2.2ch; text-align: right; font-family: ui-monospace, "SF Mono", Menlo, monospace; font-weight: 800; font-size: clamp(20px, 7cqi, 30px); line-height: 1; color: #ffcc33; text-shadow: 0 0 10px rgb(255 204 51 / 0.55); font-variant-numeric: tabular-nums; }
.sb-score b { display: inline-block; font-weight: inherit; }
.sb-float { position: absolute; right: 0; top: -2px; font-size: 0.55em; color: #86efac; text-shadow: none; pointer-events: none; opacity: 0; }
.sb-pm { display: flex; gap: 4px; flex: none; }
.sb-pm .s-button { width: clamp(36px, 12cqmin, 44px); height: clamp(36px, 12cqmin, 44px); min-width: 40px; min-height: 40px; border-radius: 12px; background: rgb(255 255 255 / 0.12); color: #ffffff; font-size: 20px; font-weight: 700; }
.sb-pm > :last-child .s-button { background: #ffcc33; color: #1f1400; }
.sb-pm .s-button:disabled { opacity: 0.3; }
/* What a button does, said aloud and not drawn: the face shows only − and +. */
.sb-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.sb-say { font-size: clamp(11px, 3.6cqi, 14px); line-height: 1.25; text-align: center; color: #ffffff; font-weight: 650; text-shadow: 0 1px 2px rgb(0 0 0 / 0.6); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-height: 1.25em; }
html:not([data-spiral-viewport="expanded"]) .sb-row:nth-child(n + 4) { display: none; }
html[data-spiral-viewport="expanded"] .sb-board { align-self: center; max-height: 100%; }
html[data-spiral-viewport="expanded"] .sb-row { min-height: 54px; }
html[data-spiral-viewport="expanded"] .sb-title { font-size: 20px; margin-bottom: 12px; }
.sb-more { flex: none; margin-left: auto; font-family: inherit; font-size: clamp(12px, 3.8cqi, 15px); color: #fef3c7; text-shadow: none; letter-spacing: 0; }
html[data-spiral-viewport="expanded"] .sb-more { display: none; }
@media (prefers-reduced-motion: reduce) { .sb-title i { animation: none; } }
`;

// One player's line: the digits roll when the score moves with the post on screen.
const Line = ({ p, i, val, lead, w, onChange }) => {
  const digits = useRef(null), float = useRef(null), crown = useRef(null);
  const [delta, setDelta] = useState("+1");
  useChanged(val, (now, before) => {
    const up = now > before;
    setDelta(`${up ? "+" : "−"}${Math.abs(now - before)}`);
    move(digits.current, [{ transform: `translateY(${up ? 55 : -55}%)`, opacity: 0 }, { transform: "none", opacity: 1 }], { easing: { stiffness: 420, damping: 22 } });
    move(float.current, [{ transform: "translateY(0)", opacity: 1 }, { transform: "translateY(-120%)", opacity: 0 }], { duration: 700, easing: EASE.out, fill: "none" });
  });
  useChanged(lead ? "lead" : "", (now) => { if (now) move(crown.current, [{ transform: "scale(0) rotate(-30deg)" }, { transform: "none" }], { easing: { stiffness: 460, damping: 18 } }); });
  return (
    <div className="sb-row" style={{ "--band": BANDS[i % BANDS.length] }} role="group" aria-label={w.has(p.displayName, val)}>
      <Avatar name={p.displayName} userId={p.userId} src={p.avatarUrl} size={28} />
      <div className="sb-name">
        <span>{p.displayName}</span>
        {lead && <span ref={crown} className="sb-crown" role="img" aria-label={w.leader}>👑</span>}
      </div>
      <span className="sb-score" aria-hidden="true"><b ref={digits}>{val}</b><i ref={float} className="sb-float">{delta}</i></span>
      <span className="sb-pm">
        <span data-sb={`${p.displayName} −`}><Button variant="secondary" onPress={() => onChange(val - 1)} disabled={val <= 0}><span aria-hidden="true">−</span><span className="sb-sr">{w.minus(p.displayName.split(" ")[0])}</span></Button></span>
        <span data-sb={`${p.displayName} +`}><Button onPress={() => onChange(val + 1)}><span aria-hidden="true">+</span><span className="sb-sr">{w.plus(p.displayName.split(" ")[0])}</span></Button></span>
      </span>
    </div>
  );
};

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const members = useRoomMembers();
  const sound = useSound();
  const haptic = useHaptic();

  // The viewer first, then everyone else in the room's one order: the row
  // shows three, and a viewer fourth by user id could not see — or change —
  // their own score (§ 5.80). Not by score: a list that reorders under a
  // finger moves the button being pressed.
  const people = [...(members ?? [])].sort((a, b) => (a.userId === Spiral.viewer ? -1 : b.userId === Spiral.viewer ? 1 : 0));
  const scores = state.scores ?? {};
  // Two people pressing «−» on a 1 at once add −1 twice; nobody's score is
  // shown below zero.
  const scoreOf = (id) => Math.max(0, Number(scores[id]) || 0);

  const scoreList = people.map((p) => scoreOf(p.userId));
  const maxScore = scoreList.length > 0 ? Math.max(...scoreList) : 0;
  const hasLeader = maxScore > 0;
  const leaders = people.filter((p) => hasLeader && scoreOf(p.userId) === maxScore);
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };

  const updateScore = (p, delta) => {
    if (delta === 0) return;
    sound("tap");
    haptic("light");
    const next = Math.max(0, scoreOf(p.userId) + delta);
    const diff = next - scoreOf(p.userId);
    if (diff === 0) return;

    wrote(apply(
      { incr: { path: ["scores", p.userId], by: diff } },
      summary({ line: p.userId === Spiral.viewer ? String(next) : `${p.displayName}: ${next}` })
    ));
  };

  const line = (p, i) => {
    const val = scoreOf(p.userId);
    return <Line key={p.userId} p={p} i={i} val={val} lead={hasLeader && val === maxScore} w={w} onChange={(next) => updateScore(p, next - val)} />;
  };

  return (
    <Scene theme="field" bg={STADIUM}>
      <style>{CSS}</style>
      <div className="sb">
        <div className="sb-board">
          <div className="sb-title"><i aria-hidden="true" /><span>{w.title}</span>{people.length > 3 && <b className="sb-more">{`+${people.length - 3}`}</b>}</div>
          {people.length === 0 ? (
            <div className="sb-say">{w.loading}</div>
          ) : (
            <div className="sb-rows">
              {people.slice(0, 20).map(line)}
            </div>
          )}
        </div>
        <div className="sb-say">
          {failed ? w.failed : !hasLeader ? w.fresh : leaders.length === 1 ? w.leader1(leaders[0].displayName.split(" ")[0], maxScore) : w.leads(maxScore)}
        </div>
      </div>
    </Scene>
  );
}
