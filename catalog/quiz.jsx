import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useOwnState, useRoomMembers, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Choice, Avatar, Only } from "@spiral/ui";
import { animate, EASE } from "@spiral/play";

// THE OWNER'S WORDS. The agent writes them from the owner's answer — the
// questions, their options and which one is right — as plain strings in the
// owner's language: one language, as written, for every reader. Until then
// they are the catalogue's example, capitals, and an example speaks each
// viewer's language ({ uk, ru, en }, read through `said`, § 5.81). Answers
// are kept by index, so two people reading in two languages take one quiz.
const QUIZ = [
  {
    q: { uk: "Столиця Австралії?", ru: "Столица Австралии?", en: "Capital of Australia?" },
    options: [{ uk: "Сідней", ru: "Сидней", en: "Sydney" }, { uk: "Канберра", ru: "Канберра", en: "Canberra" }, { uk: "Мельбурн", ru: "Мельбурн", en: "Melbourne" }],
    answer: 1,
  },
  {
    q: { uk: "Столиця Канади?", ru: "Столица Канады?", en: "Capital of Canada?" },
    options: [{ uk: "Торонто", ru: "Торонто", en: "Toronto" }, { uk: "Ванкувер", ru: "Ванкувер", en: "Vancouver" }, { uk: "Оттава", ru: "Оттава", en: "Ottawa" }],
    answer: 2,
  },
  {
    q: { uk: "Столиця Туреччини?", ru: "Столица Турции?", en: "Capital of Turkey?" },
    options: [{ uk: "Анкара", ru: "Анкара", en: "Ankara" }, { uk: "Стамбул", ru: "Стамбул", en: "Istanbul" }, { uk: "Ізмір", ru: "Измир", en: "Izmir" }],
    answer: 0,
  },
];

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    progress: (i, n, done) => `Питання ${i} з ${n} · пройшли ${done}`,
    yours: (s, n) => `Твій результат: ${s}/${n}`,
    waiting: (done) => `Пройшли ${done} · чекаємо на інших`, all: (done) => `Пройшли всі: ${done}`, right: "Правильно!", wrong: (a) => `Ні — ${a}`,
    line: (s, n, done) => `${s}/${n} · пройшли ${done}`,
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    progress: (i, n, done) => `Вопрос ${i} из ${n} · прошли ${done}`,
    yours: (s, n) => `Твой результат: ${s}/${n}`,
    waiting: (done) => `Прошли ${done} · ждём остальных`, all: (done) => `Прошли все: ${done}`, right: "Верно!", wrong: (a) => `Нет — ${a}`,
    line: (s, n, done) => `${s}/${n} · прошли ${done}`,
  },
  en: {
    failed: "Couldn't save that — try again",
    progress: (i, n, done) => `Question ${i} of ${n} · ${done} finished`,
    yours: (s, n) => `Your score: ${s}/${n}`,
    waiting: (done) => `${done} finished · waiting for the rest`, all: (done) => `Everyone finished: ${done}`, right: "Right!", wrong: (a) => `No — ${a}`,
    line: (s, n, done) => `${s}/${n} · ${done} finished`,
  },
};
const ANSWERS = QUIZ.map((q) => q.answer);

// The viewer's language — or, from a runtime older than the host saying it,
// the frame's own, which is the phone's.
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
// The owner's words are a string, the same for every reader; the example is
// { uk, ru, en } and follows the viewer.
const said = (words, l = language()) =>
  typeof words === "string" ? words : words?.[l] ?? words?.en ?? Object.values(words ?? {})[0] ?? "";
// The line an action writes to the card, once per language, so each reader's
// phone shows its own (§ 5.68).
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));

const scoreOf = (own) =>
  ANSWERS.reduce((s, answer, i) => s + (own?.[`a${i}`] === answer ? 1 : 0), 0);
const doneOf = (own) => ANSWERS.every((_, i) => typeof own?.[`a${i}`] === "number");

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

// Question 412: a quiz show. Two spotlights on a violet stage, the answers as
// coloured lettered tiles, a podium for the results.
const STAGE = "radial-gradient(70% 60% at 12% -12%, rgb(255 255 255 / 0.20), transparent 70%), radial-gradient(70% 60% at 88% -12%, rgb(255 214 102 / 0.18), transparent 70%), linear-gradient(180deg, #2b1a73, #140b3f)";
const TILE = ["#e11d48", "#2563eb", "#c2410c", "#15803d"];
const CSS = `
.qz { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; gap: clamp(5px, 2cqi, 10px); height: 100%; min-width: 0; }
.qz-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; padding-right: 34px; min-width: 0; }
.qz-q { min-width: 0; flex: 1; }
.qz-q .s-text { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.2; }
html[data-spiral-viewport="expanded"] .qz-q .s-text { -webkit-line-clamp: 6; font-size: clamp(20px, 7cqi, 30px); }
html[data-spiral-viewport="expanded"] .qz:not(.qz-done) { grid-template-rows: minmax(0, 1fr) auto auto; }
html[data-spiral-viewport="expanded"] .qz:not(.qz-done) .qz-head { position: relative; align-items: center; justify-content: center; text-align: center; padding: 28px 20px; margin-right: 0; border-radius: 24px; background: radial-gradient(80% 70% at 50% 0%, rgb(255 255 255 / 0.16), rgb(255 255 255 / 0.05)); box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.12); }
html[data-spiral-viewport="expanded"] .qz:not(.qz-done) .qz-chip { position: absolute; top: 12px; left: 14px; }
html[data-spiral-viewport="expanded"] .qz-step { flex-basis: 24%; }
.qz-chip { flex: none; margin-top: 2px; font-weight: 800; font-size: clamp(12px, 3.8cqi, 15px); padding: 2px 9px; border-radius: 999px; background: rgb(255 255 255 / 0.14); color: #ffd666; font-variant-numeric: tabular-nums; }
.qz-cup { flex: none; font-size: clamp(20px, 7cqi, 30px); line-height: 1; }
.qz-opts { display: flex; flex-direction: column; justify-content: center; gap: clamp(4px, 1.6cqi, 8px); min-height: 0; }
.qz-opt { transition: opacity 0.3s var(--s-ease-out); }
.qz-opt .s-choice { min-height: clamp(40px, 12cqmin, 48px); padding-top: 4px; padding-bottom: 4px; border: 0; border-radius: 14px; background: rgb(255 255 255 / 0.11); color: #ffffff; box-shadow: inset 0 -3px 0 rgb(0 0 0 / 0.25); transition: background-color 0.3s var(--s-ease-out); }
.qz-opt .s-choice:active:not(:disabled) { background: rgb(255 255 255 / 0.2); }
.qz-opt .s-choice__label { display: flex; align-items: center; gap: 10px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.qz-letter { flex: none; width: clamp(22px, 7cqi, 30px); aspect-ratio: 1; border-radius: 8px; display: grid; place-items: center; background: var(--c); color: #ffffff; font-weight: 800; font-size: 0.85em; box-shadow: inset 0 -2px 0 rgb(0 0 0 / 0.2); }
.qz-right .s-choice { background: #16a34a; }
.qz-right .s-choice:disabled { opacity: 1; }
.qz-right .qz-letter, .qz-wrong .qz-letter { background: rgb(255 255 255 / 0.25); }
.qz-wrong .s-choice { background: #c0284a; }
.qz-wrong .s-choice:disabled { opacity: 1; }
.qz-off { opacity: 0.45; }
.qz-opt .s-choice__share { font-weight: 800; font-size: 1.1em; }
.qz-foot { display: flex; align-items: center; gap: 10px; min-width: 0; min-height: 18px; }
.qz-bulbs { display: flex; gap: 5px; flex: none; }
.qz-bulbs i { width: 8px; height: 8px; border-radius: 50%; background: rgb(255 255 255 / 0.22); }
.qz-bulbs i.qz-lit { background: #ffd666; box-shadow: 0 0 6px rgb(255 214 102 / 0.8); }
.qz-bulbs i.qz-now { background: #ffffff; animation: qz-blink 1.2s var(--s-ease-in-out) infinite alternate; }
@keyframes qz-blink { to { opacity: 0.35; } }
.qz-say { flex: 1; min-width: 0; font-size: clamp(11px, 3.6cqi, 14px); line-height: 1.25; color: rgb(255 255 255 / 0.92); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.qz-say.qz-yes { color: #86efac; font-weight: 800; }
.qz-say.qz-no { color: #fda4af; font-weight: 800; }
.qz-done { grid-template-rows: auto minmax(0, 1fr) auto auto; }
.qz-podium { display: flex; justify-content: center; align-items: flex-end; gap: clamp(6px, 3cqi, 14px); min-height: 0; }
.qz-step { flex: 0 1 28%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 3px; min-width: 0; }
.qz-name { font-size: clamp(11px, 3.4cqi, 14px); font-weight: 700; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.qz-bar { width: 100%; min-height: 26px; border-radius: 10px 10px 4px 4px; background: linear-gradient(180deg, #7c5cff, #4a2fd0); box-shadow: inset 0 2px 0 rgb(255 255 255 / 0.25); display: flex; justify-content: center; padding-top: 4px; transform-origin: 50% 100%; }
.qz-p1 .qz-bar { background: linear-gradient(180deg, #ffd666, #f0a800); color: #3b2a00; }
.qz-bar b { font-weight: 800; font-size: clamp(12px, 3.8cqi, 16px); font-variant-numeric: tabular-nums; }
.qz-list { display: flex; flex-direction: column; gap: 6px; }
.qz-row { display: flex; align-items: center; gap: 8px; padding: 5px 10px; border-radius: 12px; background: rgb(255 255 255 / 0.1); }
.qz-row span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.qz-recap { display: flex; gap: 8px; font-size: 13px; line-height: 1.3; color: rgb(255 255 255 / 0.9); }
@media (prefers-reduced-motion: reduce) { .qz-bulbs i.qz-now { animation: none; } }
`;

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const QUESTIONS = QUIZ.map((q) => ({ q: said(q.q), options: q.options.map((o) => said(o)), answer: q.answer }));
  const [state, apply] = useSharedState();
  const [mine, setMine] = useOwnState();
  const members = useRoomMembers();
  const sound = useSound();
  const haptic = useHaptic();

  const by = state.by ?? {};

  const nameOf = (id) => members?.find((m) => m.userId === id)?.displayName ?? id.split(":")[0].replace("@", "");
  const results = Object.entries(by)
    .filter(([, own]) => doneOf(own))
    .map(([id, own]) => ({ id, name: nameOf(id), avatarUrl: members?.find((m) => m.userId === id)?.avatarUrl, score: scoreOf(own) }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

  // The answer shows before the next question takes its place: the picked
  // one, the right one, a word, for a second (§ 5.80). The next question used
  // to replace the answered one in the same frame, so a player never saw
  // whether they were right, and a second tap answered the next question with
  // the same letter. It is written with the tap, not after that second: a post
  // closed in between used to ask again, with the right answer already seen.
  const [shown, setShown] = useState(null);
  const step = shown ? shown.step : QUESTIONS.findIndex((_, i) => typeof mine?.[`a${i}`] !== "number");
  const finished = step === -1;
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };
  const pick = (idx) => {
    if (shown || finished) return;
    const q = QUESTIONS[step];
    const right = idx === q.answer;
    sound(right ? "pick" : "tap");
    haptic(right ? "success" : "light");
    setShown({ step, idx });
    if (step !== QUESTIONS.length - 1) {
      wrote(setMine(`a${step}`, idx));
      return;
    }
    // The last answer carries the line: one action.
    const score = scoreOf({ ...mine, [`a${step}`]: idx });
    const count = results.filter((r) => r.id !== Spiral.viewer).length + 1;
    wrote(setMine(`a${step}`, idx, summary({ line: every((w) => w.line(score, QUESTIONS.length, count)) })));
  };
  useEffect(() => {
    if (!shown) return undefined;
    const t = setTimeout(() => setShown(null), 1000);
    return () => clearTimeout(t);
  }, [shown]);

  // ---- motion ---------------------------------------------------------------
  // A new question arrives from the right and its answers drop in one by one;
  // a verdict pops; the podium grows when the results come up.
  const boardRef = useRef(null);
  const verdictRef = useRef(null);
  const seen = useRef(step);
  useLayoutEffect(() => {
    if (seen.current === step) return;
    seen.current = step;
    const el = boardRef.current;
    if (!el) return;
    move(el.querySelector(".qz-q"), [{ opacity: 0, transform: "translateX(24px)" }, { opacity: 1, transform: "none" }], { duration: 380, easing: EASE.out });
    el.querySelectorAll(".qz-opt").forEach((o, i) => move(o, [{ opacity: 0, transform: "translateY(10px) scale(0.97)" }, { opacity: 1, transform: "none" }], { duration: 360, delay: 90 + i * 60, easing: EASE.out }));
    if (step === -1) el.querySelectorAll(".qz-bar").forEach((b, i) => move(b, [{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], { easing: { stiffness: 260, damping: 20 }, delay: 120 + i * 90 }));
  }, [step]);
  useLayoutEffect(() => {
    if (!shown || !boardRef.current) return;
    const right = boardRef.current.querySelector(".qz-right");
    const wrong = boardRef.current.querySelector(".qz-wrong");
    move(right, [{ transform: "scale(1)" }, { transform: "scale(1.04)" }, { transform: "scale(1)" }], { duration: 420, easing: EASE.pop });
    move(wrong, [{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "translateX(-3px)" }, { transform: "translateX(0)" }], { duration: 340, easing: EASE.inOut, fill: "none" });
    move(verdictRef.current, [{ opacity: 0, transform: "translateY(6px) scale(0.9)" }, { opacity: 1, transform: "none" }], { easing: { stiffness: 460, damping: 20 } });
  }, [shown]);

  if (!finished) {
    const q = QUESTIONS[step];
    // A quiz show (§ 5.76): spotlights, the question on the stage, the answers
    // as lettered tiles, the round as a row of bulbs.
    return (
      <Scene theme="night" bg={STAGE}>
        <style>{CSS}</style>
        <div className="qz" ref={boardRef}>
          <div className="qz-head">
            <div className="qz-q"><Text variant="title">{q.q}</Text></div>
            <span className="qz-chip">{`${step + 1}/${QUESTIONS.length}`}</span>
          </div>
          <div className="qz-opts">
            {q.options.map((o, i) => {
              const state = !shown ? "" : i === q.answer ? " qz-right" : i === shown.idx ? " qz-wrong" : " qz-off";
              const mark = !shown ? "" : i === q.answer ? "✓" : i === shown.idx ? "✗" : "";
              return (
                <div key={`${step}-${i}`} className={`qz-opt${state}`} style={{ "--c": TILE[i % TILE.length] }}>
                  <Choice
                    label={<><b className="qz-letter" aria-hidden="true">{"ABCD"[i]}</b>{o}</>}
                    onPress={() => pick(i)}
                    picked={shown ? i === q.answer : false}
                    detail={mark || undefined}
                    disabled={Boolean(shown) && i !== q.answer && i !== shown.idx}
                  />
                </div>
              );
            })}
          </div>
          <div className="qz-foot">
            <span className="qz-bulbs" aria-hidden="true">
              {QUESTIONS.map((_, i) => <i key={i} className={i < step ? "qz-lit" : i === step ? "qz-now" : undefined} />)}
            </span>
            <span ref={verdictRef} className={`qz-say${shown ? (shown.idx === q.answer ? " qz-yes" : " qz-no") : ""}`}>{shown ? (shown.idx === q.answer ? w.right : w.wrong(q.options[q.answer])) : failed ? w.failed : w.progress(step + 1, QUESTIONS.length, results.length)}</span>
          </div>
        </div>
      </Scene>
    );
  }

  const myScore = scoreOf(mine);
  const top = results.slice(0, 3);
  // The podium: the winner in the middle, second on the left, third on the right.
  const order = top.length === 3 ? [top[1], top[0], top[2]] : top;
  return (
    <Scene theme="night" bg={STAGE}>
      <style>{CSS}</style>
      <div className="qz qz-done" ref={boardRef}>
        <div className="qz-head">
          <div className="qz-q"><Text variant="title" truncate>{w.yours(myScore, QUESTIONS.length)}</Text></div>
          <span className="qz-cup" aria-hidden="true">🏆</span>
        </div>
        <div className="qz-podium">
          {order.map((r) => {
            const place = top.indexOf(r);
            return (
              <div key={r.id} className={`qz-step qz-p${place + 1}`}>
                <Avatar name={r.name} userId={r.id} src={r.avatarUrl} size={30} />
                <span className="qz-name">{r.name.split(" ")[0]}</span>
                <div className="qz-bar" style={{ height: `${16 + (r.score / QUESTIONS.length) * 46}%` }}><b>{`${r.score}/${QUESTIONS.length}`}</b></div>
              </div>
            );
          })}
        </div>
        <Only in="expanded">
          <div className="qz-list">
            {results.slice(3).map((r) => (
              <div key={r.id} className="qz-row"><Avatar name={r.name} userId={r.id} src={r.avatarUrl} size={24} /><span>{r.name}</span><b>{`${r.score}/${QUESTIONS.length}`}</b></div>
            ))}
            {QUESTIONS.map((q, i) => (
              <div key={q.q} className="qz-recap"><b>{mine?.[`a${i}`] === q.answer ? "✓" : "✗"}</b><span>{q.q} — {q.options[q.answer]}</span></div>
            ))}
          </div>
        </Only>
        {/* «Waiting for the rest» only while someone in the room has not
            finished: it said so for ever, alone too. */}
        <div className="qz-foot"><span className="qz-say">{failed ? w.failed : results.length >= (members?.length ?? Infinity) ? w.all(results.length) : w.waiting(results.length)}</span></div>
      </div>
    </Scene>
  );
}
