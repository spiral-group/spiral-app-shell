import { useEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Stack, Row, Avatar } from "@spiral/ui";
import { animate, EASE } from "@spiral/play";

const DICE = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
// Which of a 3×3 grid's cells hold a pip, for each face.
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
// A real die: opposite faces add up to seven, the 1 in red. Which number
// is on which side of the cube never changes; the throw turns the cube.
const SIDE = { front: 1, right: 2, top: 3, bottom: 4, left: 5, back: 6 };
// Where each side stands on the cube.
const PLACE = { front: "", back: "rotateY(180deg)", right: "rotateY(90deg)", left: "rotateY(-90deg)", top: "rotateX(90deg)", bottom: "rotateX(-90deg)" };
// The turn that brings a number's face UP — what a die is read by:
// [rotateX, rotateY], whole quarter turns, the cube square on the table.
const UP = { 1: [90, 0], 2: [-90, 90], 3: [0, 0], 4: [180, 0], 5: [90, 90], 6: [-90, 0] };

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    title: "Кубик",
    you: "Ви",
    someone: "Учасник",
    rolling: "Кидаємо…",
    roll: "Кинути кубик",
    nobody: "Ще ніхто не кидав",
    die: "Кубик",
    line: (name, die, n) => `${name} кидає кубик: ${die} (${n})`,
  },
  ru: {
    title: "Кубик",
    you: "Вы",
    someone: "Участник",
    rolling: "Бросаем…",
    roll: "Бросить кубик",
    nobody: "Ещё никто не бросал",
    die: "Кубик",
    line: (name, die, n) => `${name} бросает кубик: ${die} (${n})`,
  },
  en: {
    title: "Dice",
    you: "You",
    someone: "Someone",
    rolling: "Rolling…",
    roll: "Roll the die",
    nobody: "Nobody has rolled yet",
    die: "A die",
    line: (name, die, n) => `${name} rolled ${die} (${n})`,
  },
};

// The viewer's language — or, from a runtime older than the host saying it,
// the frame's own, which is the phone's.
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
// The line an action writes to the card, once per language, so each reader's
// phone shows its own (§ 5.68).
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));

const CSS = `
.dc{--s-font:ui-rounded,-apple-system,system-ui,sans-serif;--s-font-display:ui-rounded,-apple-system,system-ui,sans-serif;--s-display-weight:800}
.dc-head{min-height:28px}
.dc-score{flex:none;min-width:30px;height:30px;padding:0 8px;display:grid;place-items:center;border-radius:999px;background:#FDF2E3;color:#2C180B;font-weight:800;font-size:16px;font-variant-numeric:tabular-nums;box-shadow:0 2px 0 #9A6A28}
.dc-stage{position:relative;flex:1 1 0;min-height:0;container-type:size;border-radius:16px;overflow:hidden;background:radial-gradient(120% 100% at 50% 40%,#1F7A50,#0B3A24);box-shadow:inset 0 2cqmin 5cqmin rgb(0 0 0 / .45),inset 0 0 0 2px rgb(0 0 0 / .25)}
.dc-stage::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(45deg,rgb(255 255 255 / .025) 0 2px,transparent 2px 5px);pointer-events:none}
.dc-shadow{position:absolute;left:50%;top:calc(56% + 17cqmin);width:36cqmin;height:7cqmin;margin-left:-18cqmin;border-radius:50%;background:rgb(0 0 0 / .42);filter:blur(1.4cqmin)}
.dc-hop{position:absolute;left:50%;top:56%;width:38cqmin;height:38cqmin;margin:-19cqmin 0 0 -19cqmin;perspective:180cqmin}
.dc-tilt{position:absolute;inset:0;transform-style:preserve-3d;transform:rotateX(-42deg) rotateY(34deg)}
.dc-cube{position:absolute;inset:0;transform-style:preserve-3d}
.dc-cube>div{position:absolute;inset:0}
.dc-f{border-radius:16%;background:linear-gradient(145deg,#FFFEF9,#EADCC2);box-shadow:inset 0 0 0 .3cqmin rgb(0 0 0 / .06),inset 0 -1.8cqmin 3cqmin rgb(120 80 30 / .18);backface-visibility:hidden;-webkit-backface-visibility:hidden}
.dc-f i{position:absolute;width:14.5%;height:14.5%;margin:-7.25% 0 0 -7.25%;border-radius:50%;background:#2A1C10;box-shadow:inset 0 .6cqmin .6cqmin rgb(0 0 0 / .5)}
.dc-f.one i{background:#B91C1C;width:17%;height:17%;margin:-8.5% 0 0 -8.5%}
.dc-core{inset:2%!important;background:#E6D6B8}
.dc-tray{display:flex;gap:6px;min-height:30px;overflow:hidden}
.dc-chip{display:flex;align-items:center;gap:6px;min-width:0;padding:3px 8px 3px 3px;border-radius:999px;background:rgb(0 0 0 / .26);color:#FDF2E3;font-size:clamp(11px,3.8cqi,14px);font-weight:600;transition:background .3s}
.dc-chip.last{background:rgb(253 242 227 / .2);box-shadow:inset 0 0 0 1.5px #E8B86A}
.dc-name{display:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
html[data-spiral-viewport="expanded"] .dc-name{display:inline}
.dc-chip{flex:none}
.dc-mini{position:relative;flex:none;width:20px;height:20px;border-radius:22%;background:linear-gradient(145deg,#FFFEF9,#EADCC2);box-shadow:inset 0 -2px 0 rgb(0 0 0 / .12)}
.dc-mini>div{position:absolute;inset:16%;display:grid;grid-template:repeat(3,1fr)/repeat(3,1fr)}
.dc-mini b{width:70%;aspect-ratio:1;border-radius:50%;background:#2A1C10;place-self:center}
.dc-empty{font-size:clamp(11px,3.8cqi,14px);color:#E3CDB4;align-self:center}
.dc .s-button--primary{width:100%;background:#E8B86A;color:#2C180B;font-weight:800;box-shadow:0 3px 0 #9A6A28;transition:transform .18s var(--s-ease-out),opacity .2s}
.dc .s-button--primary:active:not(:disabled){transform:translateY(2px) scale(.98)}
html[data-spiral-viewport="expanded"] .dc-tray{flex-wrap:wrap}
`;

// A small ivory die for the tray: who threw what, counted at a glance.
const Mini = ({ value }) => (
  <div className="dc-mini" aria-label={String(value)} role="img">
    <div>{Array.from({ length: 9 }, (_, i) => <span key={i} style={{ display: "grid" }}>{PIPS[value]?.includes(i) ? <b style={value === 1 ? { background: "#B91C1C" } : undefined} /> : null}</span>)}</div>
  </div>
);

// Pips placed on a 3×3 grid, row by row.
const Face = ({ n, side }) => (
  <div className={`dc-f${n === 1 ? " one" : ""}`} style={{ transform: `${PLACE[side]} translateZ(19cqmin)` }}>
    {PIPS[n].map((cell) => <i key={cell} style={{ left: `${15 + ((cell % 3) + 0.5) * (70 / 3)}%`, top: `${15 + (Math.floor(cell / 3) + 0.5) * (70 / 3)}%` }} />)}
  </div>
);

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const members = useRoomMembers();
  const sound = useSound();
  const haptic = useHaptic();

  const total = Number(state.totalRolls) || 0;
  const by = state.by && typeof state.by === "object" ? state.by : {};
  const seqOf = (b, id) => Number(b[id]?.n) || 0;
  const latestOf = (b) => Object.keys(b).reduce((best, id) => (seqOf(b, id) > seqOf(b, best ?? "") ? id : best), null);

  // What the table SHOWS: the room as it was when the die last landed. A new
  // throw is in the state a moment before it lands; the numbers wait for it.
  const [landed, setLanded] = useState(null);
  const live = useRef({ by, total });
  live.current = { by, total };
  const shown = landed ?? { by, total };
  const latest = shown.total > 0 ? latestOf(shown.by) : null;
  const value = latest ? Number(shown.by[latest]?.roll) || 1 : 1;

  const [throwing, setThrowing] = useState(false);
  const busy = useRef(false);
  const mine = useRef(false);
  const fresh = useRef(false);
  const cube = useRef(null);
  const hop = useRef(null);
  const shadow = useRef(null);
  const score = useRef(null);
  const stage = useRef(null);
  // How the cube is turned now: the last result face up.
  const turn = useRef(UP[value] ?? UP[1]);

  const pose = ([x, y]) => `rotateX(${x}deg) rotateY(${y}deg)`;

  useChanged(total, (now, before) => {
    if (now > before) fresh.current = true;
  });

  useEffect(() => {
    const landing = latestOf(by);
    if (fresh.current && landing) {
      fresh.current = false;
      tumble(Number(by[landing]?.roll) || 1, total);
      return;
    }
    fresh.current = false;
    if (busy.current) return;
    setLanded({ by, total });
    const face = total > 0 && latestOf(by) ? Number(by[latestOf(by)]?.roll) || 1 : 1;
    turn.current = UP[face] ?? UP[1];
    if (cube.current) cube.current.style.transform = pose(turn.current);
  }, [total]);

  const tumble = (n, seq) => {
    busy.current = true;
    setThrowing(true);
    // Forward, a few whole turns on both axes, onto the quarter turns that
    // put the thrown number on top.
    const [x0, y0] = turn.current;
    const [tx, ty] = UP[n] ?? UP[1];
    const spins = 2 + (seq % 2);
    const to = [x0 + 360 * spins + ((((tx - x0) % 360) + 360) % 360), y0 + 360 * (spins - 1) + ((((ty - y0) % 360) + 360) % 360)];
    turn.current = [tx, ty];
    const box = stage.current?.getBoundingClientRect();
    const H = box?.height ?? 160;
    const W = box?.width ?? 280;
    const h = -Math.min(H * 0.34, H * 0.3);
    const drift = (((seq * 47) % 21) - 10) / 10 * W * 0.12;
    const at = [0, 0.26, 0.52, 0.66, 0.8, 0.9, 1];
    const ys = [0, h, 0, h * 0.32, 0, h * 0.08, 0];
    const xs = [drift, drift * 0.45, drift * 0.2, drift * 0.1, 0, 0, 0];
    const bounce = (i) => (i % 2 === 0 ? "cubic-bezier(0.2, 0.7, 0.4, 1)" : "cubic-bezier(0.6, 0, 0.8, 0.4)");
    const duration = 1500;
    animate(cube.current, [{ transform: pose([x0, y0]) }, { transform: pose(to) }], { duration: duration * 0.86, easing: "cubic-bezier(0.22, 0.68, 0.25, 1)" }).then(() => {
      if (cube.current) cube.current.style.transform = pose([tx, ty]);
    });
    animate(hop.current, at.map((offset, i) => ({ offset, transform: `translate(${xs[i]}px, ${ys[i]}px)`, easing: bounce(i) })), { duration, easing: "linear" });
    animate(shadow.current, at.map((offset, i) => ({ offset, transform: `translateX(${xs[i]}px) scale(${[1, 0.45, 1, 0.8, 1, 0.95, 1][i]})`, opacity: [1, 0.35, 1, 0.75, 1, 0.95, 1][i], easing: bounce(i) })), { duration, easing: "linear" });
    animate(score.current, [{ transform: "scale(1)", opacity: 1 }, { transform: "scale(.7)", opacity: 0.35 }], { duration: 200, easing: EASE.in });
    // Each bounce knocks on the table.
    for (const t of [390, 990, 1350]) setTimeout(() => sound("tick"), t);
    setTimeout(() => {
      busy.current = false;
      setLanded(live.current);
      setThrowing(false);
      sound("win");
      if (mine.current) haptic("medium");
      mine.current = false;
      animate(score.current, [{ transform: "scale(.5)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { easing: { stiffness: 460, damping: 20 } });
    }, duration * 0.86);
  };

  const roll = () => {
    if (busy.current || throwing) return;
    mine.current = true;
    setThrowing(true);
    sound("pop");
    haptic("light");
    const final = Math.floor(Math.random() * 6) + 1;
    const myName = members?.find((m) => m.userId === Spiral.viewer)?.displayName ?? w.someone;
    // One action: the roll, WHICH roll of the room's it was — so everyone
    // can see who threw last — and the count.
    apply({ batch: { ops: [
      { set: { path: Spiral.mine("roll"), value: final } },
      { set: { path: Spiral.mine("n"), value: total + 1 } },
      { incr: { path: "totalRolls", by: 1 } },
    ] } }, summary({ line: every((w) => w.line(myName, DICE[final - 1], final)) }));
  };

  // Everyone who has thrown, the last throw first, the viewer before the
  // rest of those who have not.
  const people = members ?? [];
  const nameOf = (id) => (id === Spiral.viewer ? w.you : people.find((p) => p.userId === id)?.displayName ?? w.someone);
  const thrown = Object.keys(shown.by).filter((id) => Number(shown.by[id]?.roll) >= 1).sort((a, b) => seqOf(shown.by, b) - seqOf(shown.by, a));
  const avatarOf = (id) => people.find((p) => p.userId === id)?.avatarUrl;

  // A walnut table with green felt: one ivory die, thrown in three bounces,
  // and what everyone threw on the tray below it.
  return (
    <Scene theme="board" bg="radial-gradient(110% 85% at 50% 0%, #7A4A29, #2C180B 76%)" className="dc">
      <style>{CSS}</style>
      <Stack gap={8}>
        <Row between align="center" className="dc-head">
          <Text variant="title">{w.title}</Text>
          <span className="dc-score" ref={score} aria-live="polite">{latest ? value : "—"}</span>
        </Row>

        <div className="dc-stage" ref={stage}>
          <div className="dc-shadow" ref={shadow} aria-hidden="true" />
          <div className="dc-hop" ref={hop}>
            <div className="dc-tilt">
              <div
                className="dc-cube"
                role="img"
                aria-label={w.die}
                ref={(el) => { cube.current = el; if (el && !el.style.transform) el.style.transform = pose(turn.current); }}
              >
                <div className="dc-core" />
                <div className="dc-core" style={{ transform: "rotateY(90deg)" }} />
                <div className="dc-core" style={{ transform: "rotateX(90deg)" }} />
                {Object.entries(SIDE).map(([side, n]) => <Face key={side} side={side} n={n} />)}
              </div>
            </div>
          </div>
        </div>

        <div className="dc-tray">
          {thrown.length === 0 && <span className="dc-empty">{w.nobody}</span>}
          {thrown.map((id) => (
            <div key={id} className={`dc-chip${id === latest ? " last" : ""}`}>
              <Avatar name={people.find((p) => p.userId === id)?.displayName ?? nameOf(id)} userId={id} src={avatarOf(id)} size={22} />
              <span className="dc-name">{nameOf(id)}</span>
              <Mini value={Number(shown.by[id].roll)} />
            </div>
          ))}
        </div>

        <Button onPress={roll} disabled={throwing || !members}>
          {throwing ? w.rolling : w.roll}
        </Button>
      </Stack>
    </Scene>
  );
}
