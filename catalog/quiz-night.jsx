import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useOwnState, useRoomMembers, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Button, Choice, Avatar, Only } from "@spiral/ui";
import { animate, burst, EASE } from "@spiral/play";

// THE OWNER'S WORDS. The agent writes them itself from the topic the owner
// gives: a title and six or so questions, each with three short options and
// which one is right, as plain strings in the owner's language: one language,
// as written, for every reader. Until then they are the catalogue's example,
// and an example speaks each viewer's language ({ uk, ru, en }, read through
// `said`, § 5.81). Answers are kept by index, so two people reading in two
// languages play one quiz.
const TOPIC = { uk: "Вечір вікторини", ru: "Вечер викторины", en: "Quiz night" };
const QUIZ = [
  { q: { uk: "Яка планета найбільша в Сонячній системі?", ru: "Какая планета самая большая в Солнечной системе?", en: "Which is the largest planet in the Solar System?" }, options: [{ uk: "Сатурн", ru: "Сатурн", en: "Saturn" }, { uk: "Юпітер", ru: "Юпитер", en: "Jupiter" }, { uk: "Нептун", ru: "Нептун", en: "Neptune" }], answer: 1 },
  { q: { uk: "Скільки струн у скрипки?", ru: "Сколько струн у скрипки?", en: "How many strings does a violin have?" }, options: [{ uk: "Три", ru: "Три", en: "Three" }, { uk: "Чотири", ru: "Четыре", en: "Four" }, { uk: "Шість", ru: "Шесть", en: "Six" }], answer: 1 },
  { q: { uk: "Який океан найглибший?", ru: "Какой океан самый глубокий?", en: "Which ocean is the deepest?" }, options: [{ uk: "Тихий", ru: "Тихий", en: "Pacific" }, { uk: "Атлантичний", ru: "Атлантический", en: "Atlantic" }, { uk: "Індійський", ru: "Индийский", en: "Indian" }], answer: 0 },
  { q: { uk: "Що вимірює барометр?", ru: "Что измеряет барометр?", en: "What does a barometer measure?" }, options: [{ uk: "Вітер", ru: "Ветер", en: "Wind" }, { uk: "Вологість", ru: "Влажность", en: "Humidity" }, { uk: "Тиск повітря", ru: "Давление воздуха", en: "Air pressure" }], answer: 2 },
  { q: { uk: "Який метал рідкий за кімнатної температури?", ru: "Какой металл жидкий при комнатной температуре?", en: "Which metal is liquid at room temperature?" }, options: [{ uk: "Ртуть", ru: "Ртуть", en: "Mercury" }, { uk: "Олово", ru: "Олово", en: "Tin" }, { uk: "Мідь", ru: "Медь", en: "Copper" }], answer: 0 },
  { q: { uk: "Скільки кольорів у веселки за традицією?", ru: "Сколько цветов у радуги по традиции?", en: "How many colours does a rainbow have by tradition?" }, options: [{ uk: "П'ять", ru: "Пять", en: "Five" }, { uk: "Шість", ru: "Шесть", en: "Six" }, { uk: "Сім", ru: "Семь", en: "Seven" }], answer: 2 },
];

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    step: (i, n) => `Питання ${i} з ${n}`, answered: (a, b) => `Відповіли ${a} з ${b}`, wait: "Ваша відповідь прийнята", show: "Показати відповідь", next: "Далі", finish: "Підсумки", right: "Правильно!", wrong: (a) => `Ні — ${a}`, late: (a) => `Відповідь: ${a}`,
    over: "Підсумки вечора", top: (n, s, q) => `Вечір вікторини: ${n} · ${s}/${q}`, topMe: (s, q) => `Вечір вікторини: перемога · ${s}/${q}`, tie: (s, q) => `Нічия · ${s}/${q}`, again: "Ще раз", fresh: "Вікторина спочатку", nextUp: (i) => `Питання ${i} — відповідайте`, score: (s, q) => `${s}/${q}`, fell: "Ви ще не відповідали", nobody: "Ніхто не відповів",
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    step: (i, n) => `Вопрос ${i} из ${n}`, answered: (a, b) => `Ответили ${a} из ${b}`, wait: "Ваш ответ принят", show: "Показать ответ", next: "Дальше", finish: "Итоги", right: "Верно!", wrong: (a) => `Нет — ${a}`, late: (a) => `Ответ: ${a}`,
    over: "Итоги вечера", top: (n, s, q) => `Вечер викторины: ${n} · ${s}/${q}`, topMe: (s, q) => `Вечер викторины: победа · ${s}/${q}`, tie: (s, q) => `Ничья · ${s}/${q}`, again: "Ещё раз", fresh: "Викторина сначала", nextUp: (i) => `Вопрос ${i} — отвечайте`, score: (s, q) => `${s}/${q}`, fell: "Вы ещё не отвечали", nobody: "Никто не ответил",
  },
  en: {
    failed: "Couldn't save that — try again",
    step: (i, n) => `Question ${i} of ${n}`, answered: (a, b) => `${a} of ${b} answered`, wait: "Your answer is in", show: "Show the answer", next: "Next", finish: "See the results", right: "Right!", wrong: (a) => `No — ${a}`, late: (a) => `The answer: ${a}`,
    over: "Tonight's results", top: (n, s, q) => `Quiz night: ${n} · ${s}/${q}`, topMe: (s, q) => `Quiz night: won · ${s}/${q}`, tie: (s, q) => `A tie · ${s}/${q}`, again: "Play again", fresh: "The quiz starts over", nextUp: (i) => `Question ${i}: answer now`, score: (s, q) => `${s}/${q}`, fell: "You haven't answered yet", nobody: "Nobody answered",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const said = (words, l = language()) => (typeof words === "string" ? words : words?.[l] ?? words?.en ?? Object.values(words ?? {})[0] ?? "");
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const LETTER = "ABC";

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

// Question 412: a pub quiz. A brick wall, the question chalked on a slate in a
// wooden frame, the answers as chalk-ringed pills, and at the reveal everyone's
// face pops onto the answer they picked.
// Running-bond bricks in gradients alone: mortar courses every 16 px, and the
// joints of alternate courses half a brick apart.
const BRICK = "repeating-linear-gradient(180deg, rgb(0 0 0 / 0.32) 0 2px, transparent 2px 16px), conic-gradient(at 2px 16px, transparent 0 270deg, rgb(0 0 0 / 0.3) 0) 0 0 / 48px 32px, conic-gradient(at 2px 16px, transparent 0 270deg, rgb(0 0 0 / 0.3) 0) 24px 16px / 48px 32px";
// The base is a linear gradient: the ruler reads a radial layer as decoration.
const WALL = "radial-gradient(70% 45% at 50% 0%, rgb(255 190 110 / 0.28), transparent 75%), radial-gradient(90% 70% at 50% 0%, rgb(122 53 36 / 0.9), transparent 80%), linear-gradient(180deg, #5c2619, #3a160f)";
const FACES = ["#F9A8D4", "#93C5FD", "#FDE68A", "#A7F3D0", "#C4B5FD", "#FDBA74"];
const CSS = `
.qn { position: relative; isolation: isolate; display: flex; flex-direction: column; gap: clamp(5px, 1.8cqi, 10px); height: 100%; min-width: 0; }
.qn::before { content: ""; position: absolute; inset: -12px; z-index: -1; background: ${BRICK}; pointer-events: none; }
.qn > * { flex: none; min-width: 0; }
.qn > .qn-opts, .qn > .qn-grow { flex: 1 1 0; min-height: 0; }
.qn-top { display: flex; align-items: center; gap: 8px; padding-right: 34px; min-width: 0; font-size: clamp(11px, 3.6cqi, 14px); color: #fde68a; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; }
.qn-top span:first-child { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.qn-top b { flex: none; font-variant-numeric: tabular-nums; padding: 1px 8px; border-radius: 999px; background: rgb(0 0 0 / 0.3); }
.qn-slate { position: relative; border-radius: 10px; padding: clamp(8px, 3cqi, 16px) clamp(10px, 3.6cqi, 18px); background: radial-gradient(120% 120% at 30% 0%, #35524a, #1f3530 70%); box-shadow: 0 0 0 clamp(4px, 1.6cqi, 7px) #8b5a2b, 0 0 0 calc(clamp(4px, 1.6cqi, 7px) + 1px) #5c3a19, 0 6px 14px rgb(0 0 0 / 0.45); margin: clamp(4px, 1.6cqi, 7px); color: #f5f3e7; font-family: "Chalkboard SE", "Marker Felt", ui-rounded, system-ui, sans-serif; font-weight: 700; font-size: clamp(14px, 4.8cqi, 22px); line-height: 1.22; text-align: center; text-wrap: balance; }
.qn-slate span { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
html[data-spiral-viewport="expanded"] .qn-slate span { -webkit-line-clamp: 6; }
html[data-spiral-viewport="expanded"] .qn-slate { font-size: clamp(18px, 6.4cqi, 28px); padding: 26px 18px; display: flex; align-items: center; justify-content: center; }
html[data-spiral-viewport="expanded"] .qn:not(.qn-done) > .qn-slate { flex: 1 1 0; min-height: 0; }
html[data-spiral-viewport="expanded"] .qn:not(.qn-done) > .qn-opts { flex: none; }
html[data-spiral-viewport="expanded"] .qn-done > .qn-slate { flex: 0.6 1 0; min-height: 120px; }
.qn-opts { display: flex; flex-direction: column; justify-content: center; gap: clamp(4px, 1.4cqi, 8px); min-height: 0; }
.qn-opt { position: relative; }
.qn-opt .s-choice { min-height: clamp(40px, 11.5cqmin, 46px); padding-top: 3px; padding-bottom: 3px; border: 2px solid rgb(245 243 231 / 0.55); border-radius: 999px; background: rgb(0 0 0 / 0.28); color: #fff8e7; transition: background-color 0.3s var(--s-ease-out), border-color 0.3s; }
.qn-opt .s-choice:active:not(:disabled) { background: rgb(0 0 0 / 0.45); }
.qn-opt .s-choice__label { display: flex; align-items: center; gap: 9px; font-weight: 650; min-width: 0; }
.qn-opt .s-choice__label > span:not(.qn-who) { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.qn-letter { flex: none; width: clamp(22px, 7cqi, 28px); aspect-ratio: 1; border-radius: 50%; display: grid; place-items: center; background: #fde68a; color: #3a160f; font-weight: 800; font-size: 0.85em; }
.qn-mine .s-choice { border-color: #fde68a; background: rgb(253 230 138 / 0.18); }
.qn-right .s-choice { border-color: #86efac; background: rgb(22 163 74 / 0.55); }
.qn-wrong .s-choice { border-color: #fda4af; background: rgb(192 40 74 / 0.45); }
.qn-opt .s-choice:disabled { opacity: 1; }
.qn-dim .s-choice { opacity: 0.55 !important; }
.qn-who { display: flex; flex: none; padding-left: 5px; }
.qn-who i { width: clamp(16px, 5.4cqi, 22px); aspect-ratio: 1; margin-left: -5px; border-radius: 50%; display: grid; place-items: center; font-style: normal; font-weight: 800; font-size: clamp(9px, 2.8cqi, 12px); color: #3a160f; background: var(--c); box-shadow: 0 0 0 2px #3a160f; }
.qn-foot { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 40px; }
.qn-say { flex: 1; min-width: 0; font-size: clamp(11px, 3.6cqi, 14px); line-height: 1.25; color: #fff8e7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.qn-say.qn-yes { color: #86efac; font-weight: 800; }
.qn-say.qn-no { color: #fda4af; font-weight: 800; }
.qn .s-button--primary { background: #fde68a; color: #3a160f; font-weight: 800; box-shadow: 0 3px 0 #b45309; }
.qn .s-button--secondary { background: rgb(0 0 0 / 0.32); color: #fff8e7; }
.qn-board { display: flex; flex-direction: column; gap: 5px; min-height: 0; overflow: hidden; }
.qn-row { display: flex; align-items: center; gap: 9px; padding: 5px 10px; border-radius: 12px; background: rgb(0 0 0 / 0.26); min-width: 0; }
.qn-row b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 700; }
.qn-row em { flex: none; font-style: normal; font-weight: 800; color: #fde68a; font-variant-numeric: tabular-nums; }
.qn-row.qn-first { box-shadow: inset 0 0 0 2px #fde68a; }
.qn-done .qn-slate { font-size: clamp(16px, 5.6cqi, 26px); }
`;

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, put] = useSharedState();
  const [mine, setMine] = useOwnState();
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
  const me = Spiral.viewer;
  const people = members ?? [];
  const first = (id) => (people.find((m) => m.userId === id)?.displayName ?? id?.replace(/^@/, "").split(":")[0] ?? "—").split(" ")[0];

  // The room moves through the quiz together: one question at a time, nobody
  // sees the answer until everyone has picked or someone opens it.
  const game = Number(state.game) || 1;
  const at = Math.min(Number(state.at) || 0, QUIZ.length);
  const over = at >= QUIZ.length;
  const picks = (own) => (isObject(own?.a) && own.a.g === game && isObject(own.a.p) ? own.a.p : {});
  const myPicks = picks(mine);
  const by = isObject(state.by) ? state.by : {};
  const answeredBy = Object.keys(by).filter((id) => Number.isInteger(picks(by[id])[at]));
  const everyone = members !== undefined && answeredBy.length >= Math.max(2, people.length);
  const revealed = !over && (state.open === `${game}:${at}` || everyone);
  const q = QUIZ[at];
  const picked = myPicks[at];

  // Only what has been shown counts: a score that ticks when someone picks
  // gives the answer away before the room has it.
  const shownUpTo = revealed ? at + 1 : at;
  const scoreOf = (own) => QUIZ.slice(0, shownUpTo).reduce((s, item, i) => s + (picks(own)[i] === item.answer ? 1 : 0), 0);
  const table = Object.keys(by)
    .filter((id) => Object.keys(picks(by[id])).length > 0)
    .map((id) => ({ id, name: people.find((m) => m.userId === id)?.displayName ?? first(id), src: people.find((m) => m.userId === id)?.avatarUrl, score: scoreOf(by[id]) }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

  // The button that takes the place of «Show the answer» waits a moment: a
  // press meant for one must not move the room on past it.
  const [settling, setSettling] = useState(false);
  useChanged(revealed ? `${game}:${at}` : "", (now) => {
    if (!now) return;
    sound(picked === q?.answer ? "win" : "lose", 0.6);
    haptic(picked === q?.answer ? "success" : "light");
    setSettling(true);
    setTimeout(() => setSettling(false), 1200);
  });
  useChanged(at, () => sound("pop", 0.6));

  const pick = (i) => {
    if (!members || over || revealed || picked !== undefined) return;
    sound("pick");
    haptic("light");
    wrote(setMine("a", { g: game, p: { ...myPicks, [at]: i } }));
  };
  const open = () => {
    if (!members) return;
    sound("tap");
    haptic("medium");
    apply({ set: { path: "open", value: `${game}:${at}` } });
  };
  const next = () => {
    if (!members) return;
    haptic("medium");
    const last = at + 1 >= QUIZ.length;
    const top = table[0];
    const tied = table.length > 1 && table[1].score === top?.score;
    const line = every((w2) => (!last ? w2.nextUp(at + 2) : !top ? w2.nobody : tied ? w2.tie(top.score, QUIZ.length) : top.id === me ? w2.topMe(top.score, QUIZ.length) : w2.top(first(top.id), top.score, QUIZ.length)));
    apply({ set: { path: "at", value: at + 1 } }, summary({ line, ...(last ? { result: table.map((t) => t.id).filter((id) => id !== me) } : {}) }));
  };
  const again = () => {
    sound("pop");
    apply({ batch: { ops: [{ set: { path: "game", value: game + 1 } }, { set: { path: "at", value: 0 } }, { del: { path: "open" } }] } }, summary({ line: every((w2) => w2.fresh) }));
  };

  // ---- motion ---------------------------------------------------------------
  const rootRef = useRef(null);
  const stageRef = useRef(null);
  const step = over ? -1 : at;
  const seen = useRef(step);
  useLayoutEffect(() => {
    if (seen.current === step) return;
    seen.current = step;
    const el = rootRef.current;
    if (!el) return;
    // The next question is chalked up and its answers slide in, one by one.
    move(el.querySelector(".qn-slate"), [{ opacity: 0, transform: "rotate(-2deg) scale(0.94)" }, { opacity: 1, transform: "none" }], { easing: { stiffness: 320, damping: 22 } });
    el.querySelectorAll(".qn-opt, .qn-row").forEach((o, i) => move(o, [{ opacity: 0, transform: "translateX(-14px)" }, { opacity: 1, transform: "none" }], { duration: 360, delay: 100 + i * 60, easing: EASE.out }));
  }, [step]);
  useChanged(revealed ? `${game}:${at}` : "", (now) => {
    if (!now || !rootRef.current) return;
    // Everyone's face pops onto what they picked; the right answer swells.
    rootRef.current.querySelectorAll(".qn-who i").forEach((f, i) => move(f, [{ transform: "scale(0)" }, { transform: "scale(1)" }], { easing: { stiffness: 460, damping: 20 }, delay: 120 + i * 60 }));
    move(rootRef.current.querySelector(".qn-right"), [{ transform: "scale(1)" }, { transform: "scale(1.04)" }, { transform: "scale(1)" }], { duration: 460, easing: EASE.pop });
    move(rootRef.current.querySelector(".qn-say"), [{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { easing: { stiffness: 460, damping: 20 } });
  });
  useChanged(over ? "over" : "", (now) => { if (now) burst(stageRef.current, { from: [0.5, 0.15], colors: ["#fde68a", "#f5f3e7", "#86efac", "#fda4af", "#93c5fd"] }); });

  const rows = (max) => (
    <div className="qn-board">
      {table.slice(0, max).map((t, i) => (
        <div key={t.id} className={`qn-row${i === 0 && t.score > 0 ? " qn-first" : ""}`}>
          <Avatar name={t.name} userId={t.id} src={t.src} size={26} />
          <b>{t.name}</b>
          <em>{w.score(t.score, QUIZ.length)}</em>
        </div>
      ))}
    </div>
  );

  // A pub quiz (§ 5.76): the host's slate, lettered answers, and a room that
  // waits for its last member before the answer is read out.
  if (over) {
    return (
      <Scene theme="party" bg={WALL}>
        <style>{CSS}</style>
        <div className="qn qn-done" ref={rootRef}>
          <div className="qn-top"><span>{said(TOPIC)}</span></div>
          <div className="qn-slate" ref={stageRef}><span>🏆 {w.over}</span></div>
          {failed && <div className="qn-say">{w.failed}</div>}
          <div className="qn-grow">
            <Only in="row">{rows(3)}</Only>
            <Only in="expanded">{rows(12)}</Only>
          </div>
          <Button onPress={again}>{w.again}</Button>
        </div>
      </Scene>
    );
  }

  const right = said(q.options[q.answer]);
  const verdict = picked === undefined ? w.late(right) : picked === q.answer ? w.right : w.wrong(right);
  const pickers = (i) => Object.keys(by).filter((id) => picks(by[id])[at] === i);
  return (
    <Scene theme="party" bg={WALL}>
      <style>{CSS}</style>
      <div className="qn" ref={rootRef}>
        <div className="qn-top"><span>{said(TOPIC)}</span><b>{`${at + 1}/${QUIZ.length}`}</b></div>
        <div className="qn-slate" ref={stageRef}><span>{said(q.q)}</span></div>
        <div className="qn-opts">
          {q.options.map((o, i) => {
            const look = revealed ? (i === q.answer ? " qn-right" : i === picked ? " qn-wrong" : " qn-dim") : picked === i ? " qn-mine" : "";
            return (
              <div key={`${game}-${at}-${i}`} className={`qn-opt${look}`}>
                <Choice
                  label={
                    <>
                      <b className="qn-letter" aria-hidden="true">{LETTER[i]}</b>
                      <span>{said(o)}</span>
                      {revealed && (
                        <span className="qn-who" aria-hidden="true" style={{ flex: "none" }}>
                          {pickers(i).slice(0, 5).map((id) => <i key={id} className="s-avatar" style={{ "--c": FACES[Math.max(0, people.findIndex((m) => m.userId === id)) % FACES.length] }}>{([...first(id)][0] ?? "?").toUpperCase()}</i>)}
                        </span>
                      )}
                    </>
                  }
                  onPress={() => pick(i)}
                  picked={revealed ? i === q.answer : picked === i}
                  detail={revealed ? (i === q.answer ? "✓" : i === picked ? "✗" : undefined) : undefined}
                  disabled={revealed || picked !== undefined || !members}
                />
              </div>
            );
          })}
        </div>
        <div className="qn-foot">
          <span className={`qn-say${revealed && picked !== undefined ? (picked === q.answer ? " qn-yes" : " qn-no") : ""}`}>{failed ? w.failed : revealed ? verdict : picked !== undefined ? w.answered(answeredBy.length, people.length) : w.step(at + 1, QUIZ.length)}</span>
          {revealed ? (
            <Button key="next" onPress={next} disabled={settling}>{at + 1 >= QUIZ.length ? w.finish : w.next}</Button>
          ) : answeredBy.length > 0 ? (
            <Button key="show" variant="secondary" onPress={open} disabled={!members}>{w.show}</Button>
          ) : null}
        </div>
        <Only in="expanded">{table.length > 0 && rows(12)}</Only>
      </div>
    </Scene>
  );
}
