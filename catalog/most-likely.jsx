import { useEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useOwnState, useRoomMembers, useViewport, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Choice, Avatar } from "@spiral/ui";
import { animate, burst, EASE } from "@spiral/play";

// The questions, by index, so two people reading in two languages vote on
// one. Each finishes «Who is most likely to…».
const PROMPTS = [
  { uk: "спізниться на власне весілля", ru: "опоздает на собственную свадьбу", en: "be late to their own wedding" },
  { uk: "виживе на безлюдному острові", ru: "выживет на необитаемом острове", en: "survive on a desert island" },
  { uk: "стане мером міста", ru: "станет мэром города", en: "become the mayor" },
  { uk: "забуде паспорт в аеропорту", ru: "забудет паспорт в аэропорту", en: "forget their passport at the airport" },
  { uk: "з'їсть останній шматок піци", ru: "съест последний кусок пиццы", en: "eat the last slice of pizza" },
  { uk: "засне в кіно", ru: "уснёт в кино", en: "fall asleep at the cinema" },
  { uk: "раптово розбагатіє", ru: "внезапно разбогатеет", en: "get rich overnight" },
  { uk: "заведе десять котів", ru: "заведёт десять котов", en: "end up with ten cats" },
  { uk: "напише книжку", ru: "напишет книгу", en: "write a book" },
  { uk: "напише не в той чат", ru: "напишет не в тот чат", en: "post in the wrong chat" },
];

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    who: "Хто найімовірніше…", votes: (a, all) => `Голосів ${a} з ${all}`, pick: "Торкніться людини", next: "Далі", more: (n) => `ще ${n} — відкрийте пост`,
    decided: (n) => `${n} — це про тебе! 🏆`, tied: "Нічия — сперечайтеся 😄", voted: "голос віддано", fresh: "Нове питання: хто найімовірніше…",
    verdict: (n, p) => `Кімната вирішила: ${n} — ${p}`, verdictLast: (p) => `Кімната вирішила: той, хто голосував останнім, — ${p}`,
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    who: "Кто скорее всего…", votes: (a, all) => `Голосов ${a} из ${all}`, pick: "Коснитесь человека", next: "Дальше", more: (n) => `ещё ${n} — откройте пост`,
    decided: (n) => `${n} — это про тебя! 🏆`, tied: "Ничья — спорьте 😄", voted: "голос отдан", fresh: "Новый вопрос: кто скорее всего…",
    verdict: (n, p) => `Комната решила: ${n} — ${p}`, verdictLast: (p) => `Комната решила: тот, кто голосовал последним, — ${p}`,
  },
  en: {
    failed: "Couldn't save that — try again",
    who: "Who's most likely to…", votes: (a, all) => `${a} of ${all} voted`, pick: "Tap a person", next: "Next", more: (n) => `${n} more — open the post`,
    decided: (n) => `${n}, that's you! 🏆`, tied: "A tie — argue it out 😄", voted: "voted", fresh: "New question: who's most likely to…",
    verdict: (n, p) => `The room decided: ${n} would ${p}`, verdictLast: (p) => `The room decided: the last to vote would ${p}`,
  },
};

const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w, l)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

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

// Question 412: a line-up. The room's faces stand against a wall marked with
// heights under a spotlight; after your vote each card fills up the wall with
// its share, and when everyone has voted the one picked is lit and crowned.
const WALL = "radial-gradient(60% 45% at 50% -8%, rgb(255 228 140 / 0.35), transparent 70%), repeating-linear-gradient(180deg, transparent 0 15px, rgb(255 255 255 / 0.10) 15px 16px), linear-gradient(180deg, #23304f, #111827)";
const CSS = `
.ml { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; gap: clamp(5px, 2cqi, 10px); height: 100%; }
.ml-q { padding-right: 34px; min-width: 0; }
.ml-q small { display: block; font-size: clamp(11px, 3.6cqi, 14px); font-weight: 700; letter-spacing: 0.04em; color: #fde68a; }
.ml-q .s-text { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.15; }
.ml-grid { display: grid; grid-template-columns: repeat(var(--cols, 2), minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); gap: clamp(4px, 1.6cqi, 8px); min-height: 0; overflow: hidden; }
html[data-spiral-viewport="expanded"] .ml-grid { grid-auto-rows: minmax(0, 190px); align-content: center; }
html[data-spiral-viewport="expanded"] .ml-q .s-text { font-size: clamp(22px, 7.4cqi, 32px); -webkit-line-clamp: 4; }
html:not([data-spiral-viewport="expanded"]) .ml-card:nth-child(n + 7) { display: none; }
.ml-card { position: relative; border-radius: 14px; overflow: hidden; background: rgb(255 255 255 / 0.08); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.14); transition: box-shadow 0.35s var(--s-ease-out); }
.ml-bar { position: absolute; inset: 0; background: linear-gradient(0deg, rgb(244 114 182 / 0.6), rgb(251 191 36 / 0.45)); transform-origin: 50% 100%; transform: scaleY(0); pointer-events: none; }
.ml-card .s-choice { position: relative; height: 100%; flex-direction: column; justify-content: center; border: 0; background: transparent; min-height: clamp(40px, 13cqmin, 48px); padding: 4px; color: #ffffff; }
.ml-card .s-choice:active:not(:disabled) { background: rgb(255 255 255 / 0.1); }
.ml-card .s-choice--picked { box-shadow: none; }
.ml-mine { box-shadow: inset 0 0 0 2px #fde68a; }
.ml-win { box-shadow: inset 0 0 0 2px #fde68a, 0 0 18px rgb(253 230 138 / 0.55); }
.ml-who { display: flex; flex-direction: column; align-items: center; gap: 3px; min-width: 0; max-width: 100%; font-weight: 700; }
.ml-card .s-choice__label { flex: none; max-width: 100%; }
.ml-who .s-avatar { box-shadow: 0 0 0 2px rgb(255 255 255 / 0.85); }
.ml-who > span:last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ml-crown { position: absolute; left: 7px; top: 4px; font-size: clamp(13px, 4.4cqi, 18px); pointer-events: none; }
.ml-count { position: absolute; right: 9px; top: 5px; font-weight: 800; font-size: clamp(13px, 4.4cqi, 18px); line-height: 1; color: #fde68a; font-variant-numeric: tabular-nums; pointer-events: none; }
.ml-foot { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 40px; }
.ml-say { flex: 1; min-width: 0; font-size: clamp(11px, 3.6cqi, 14px); line-height: 1.25; color: #f8fafc; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ml-say.ml-big { font-weight: 800; color: #fde68a; font-size: clamp(13px, 4.2cqi, 17px); }
.ml .s-button--primary { background: #fde68a; color: #1f2937; font-weight: 800; }
`;

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const [own, setOwn] = useOwnState();
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };
  const members = useRoomMembers();
  const { mode } = useViewport();
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const people = members ?? [];
  const first = (m) => (m?.displayName ?? "").split(" ")[0];

  const round = Number(state.round) || 0;
  const prompt = PROMPTS[(Number(state.at) || 0) % PROMPTS.length];

  // A vote names its round, so a new question needs nobody's old vote
  // cleared: there is only ever one per person, and only this round's count.
  const votes = Object.entries(isObject(state.by) ? state.by : {})
    .map(([id, slice]) => [id, isObject(slice) && isObject(slice.vote) && slice.vote.r === round ? slice.vote.id : null])
    .filter(([, id]) => people.some((m) => m.userId === id));
  const countFor = (id) => votes.filter(([, v]) => v === id).length;
  const myVote = isObject(own.vote) && own.vote.r === round ? own.vote.id : null;
  const top = Math.max(0, ...people.map((m) => countFor(m.userId)));
  const leaders = people.filter((m) => top > 0 && countFor(m.userId) === top);
  const everyone = people.length > 0 && votes.length >= people.length;
  const shown = people.slice(0, 40);

  useChanged(everyone ? round + 1 : 0, (now) => {
    if (now) sound("win");
  });

  const vote = (m) => {
    if (myVote === m.userId) return;
    sound("pick");
    haptic("light");
    const count = (id) => votes.filter(([voter, v]) => v === id && voter !== me).length + (id === m.userId ? 1 : 0);
    const last = !myVote && votes.length + 1 >= people.length;
    const most = Math.max(...people.map((p) => count(p.userId)));
    const winners = people.filter((p) => count(p.userId) === most);
    const single = last && winners.length === 1 ? winners[0] : null;
    wrote(setOwn("vote", { r: round, id: m.userId }, summary({
      line: myVote ? undefined : every((w, l) => (!single ? w.voted : single.userId === me ? w.verdictLast(prompt[l]) : w.verdict(first(single), prompt[l]))),
      mention: single && single.userId !== me ? single.userId : undefined,
    })));
  };

  const next = () => {
    sound("pop");
    haptic("medium");
    const at = (Number(state.at) || 0) + 1 + Math.floor(Math.random() * 3);
    wrote(apply({ batch: { ops: [{ set: { path: "round", value: round + 1 } }, { set: { path: "at", value: at } }] } }, summary({ line: every((w) => w.fresh) })));
  };

  const status = failed ? w.failed : everyone
    ? leaders.length === 1 ? w.decided(first(leaders[0])) : w.tied
    : myVote ? w.votes(votes.length, people.length) : w.pick;

  // ---- motion ---------------------------------------------------------------
  const gridRef = useRef(null), stageRef = useRef(null), sayRef = useRef(null);
  const shares = shown.map((m) => (myVote && votes.length ? countFor(m.userId) / votes.length : 0));
  const key = shares.map((s) => s.toFixed(3)).join(",");
  const drawnKey = useRef("");
  // The bars grow up the wall from where they stood, one card after another.
  useEffect(() => {
    const cards = gridRef.current?.querySelectorAll(".ml-bar") ?? [];
    const before = drawnKey.current.split(",").map(Number);
    drawnKey.current = key;
    cards.forEach((bar, i) => {
      const to = shares[i] ?? 0;
      const from = Number.isFinite(before[i]) ? before[i] : 0;
      if (Math.abs(from - to) < 0.001) { bar.style.transform = `scaleY(${to})`; return; }
      move(bar, [{ transform: `scaleY(${from})` }, { transform: `scaleY(${to})` }], { duration: 650, delay: i * 60, easing: EASE.out });
    });
  }, [key]);
  useChanged(everyone ? round + 1 : 0, (now) => {
    if (!now) return;
    move(sayRef.current, [{ opacity: 0, transform: "scale(0.8)" }, { opacity: 1, transform: "none" }], { easing: { stiffness: 460, damping: 18 } });
    if (leaders.length === 1) {
      const i = shown.findIndex((m) => m.userId === leaders[0].userId);
      const card = gridRef.current?.querySelectorAll(".ml-card")[i];
      move(card, [{ transform: "scale(1)" }, { transform: "scale(1.06)" }, { transform: "scale(1)" }], { duration: 600, easing: EASE.pop });
      if (card && stageRef.current) {
        const a = card.getBoundingClientRect(), b = stageRef.current.getBoundingClientRect();
        burst(stageRef.current, { from: [(a.left + a.width / 2 - b.left) / b.width, (a.top + a.height / 2 - b.top) / b.height], count: 22, spread: 0.35 });
      }
    }
  });
  useChanged(round, () => {
    gridRef.current?.querySelectorAll(".ml-card").forEach((c, i) => move(c, [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 360, delay: i * 50, easing: EASE.out }));
  });

  // A party (§ 5.76): the room's own faces are the answers. The bars stay
  // hidden until the viewer has voted, so nobody votes with the crowd.
  return (
    <Scene theme="party" bg={WALL}>
      <style>{CSS}</style>
      <div className="ml" ref={stageRef}>
        <div className="ml-q">
          <small>{w.who}</small>
          <Text variant="title">{prompt[language()] ?? prompt.en}</Text>
        </div>
        <div className="ml-grid" ref={gridRef} style={{ "--cols": Math.min(people.length, 6) > 4 ? 3 : 2 }}>
          {shown.map((m) => {
            const n = countFor(m.userId);
            const win = everyone && leaders.length === 1 && leaders[0].userId === m.userId;
            return (
              <div key={m.userId} className={`ml-card${win ? " ml-win" : myVote === m.userId ? " ml-mine" : ""}`}>
                <span className="ml-bar" aria-hidden="true" />
                <Choice
                  onPress={() => vote(m)}
                  picked={myVote === m.userId}
                  label={
                    <span className="ml-who">
                      <Avatar name={m.displayName} userId={m.userId} src={m.avatarUrl} size={34} />
                      <span>{first(m)}</span>
                    </span>
                  }
                />
                {myVote && <span className="ml-count">{n}</span>}
                {win && <span className="ml-crown" aria-hidden="true">👑</span>}
              </div>
            );
          })}
        </div>
        <div className="ml-foot">
          <span ref={sayRef} className={`ml-say${everyone && !failed ? " ml-big" : ""}`}>{!failed && people.length > 6 && mode === "row" ? w.more(people.length - 6) : status}</span>
          {myVote && <Button variant={everyone ? "primary" : "secondary"} onPress={next}>{w.next}</Button>}
        </div>
      </div>
    </Scene>
  );
}
