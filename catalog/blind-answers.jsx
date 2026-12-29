import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useSealed, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Input, Avatar, Only } from "@spiral/ui";
import { animate, EASE } from "@spiral/play";

const MAX_TEXT = 120;
const WAIT_MS = 60 * 60_000; // how long a lone envelope waits for another

// Questions to start from, kept by index so that two people reading in two
// languages answer one question. Anyone can write their own instead.
const QUESTIONS = [
  { uk: "Що б ви взяли на безлюдний острів?", ru: "Что бы вы взяли на необитаемый остров?", en: "What would you take to a desert island?" },
  { uk: "Яку страву їли б усе життя?", ru: "Какое блюдо ели бы всю жизнь?", en: "What one dish would you eat for life?" },
  { uk: "Ваша марна суперсила?", ru: "Ваша бесполезная суперсила?", en: "What's your useless superpower?" },
  { uk: "Ідеальні вихідні одним словом?", ru: "Идеальные выходные одним словом?", en: "The perfect weekend, in one word?" },
  { uk: "Фільм, який дивитеся знову й знову?", ru: "Фильм, который смотрите снова и снова?", en: "The film you watch again and again?" },
  { uk: "Куди б ви поїхали просто завтра?", ru: "Куда бы вы поехали прямо завтра?", en: "Where would you go tomorrow?" },
  { uk: "Найкраща порада, яку ви чули?", ru: "Лучший совет, который вы слышали?", en: "The best advice you ever heard?" },
  { uk: "Що вас завжди смішить?", ru: "Что вас всегда смешит?", en: "What always makes you laugh?" },
];

// The post's own words, in the language of whoever is looking at it. A sealed
// answer is «in an envelope», the seal in words a person uses (§ 5.78).
const WORDS = {
  uk: {
    answer: "Ваша відповідь", seal: "У конверт ✉️", sealed: "Ваша відповідь у конверті", count: (a, all) => `Відповіли ${a} з ${all}`,
    open: "Відкрити всі", waiting: "Відкриється, коли відповідять усі", opens: "конверт ще не відкрито", remind: "Нагадати", reminded: "Нагадали",
    next: "Наступне питання", other: "Інше питання", own: "Своє питання", set: "Поставити", late: "Конверти вже відкрито", elsewhere: "Ви відповіли на іншому телефоні",
    answered: "відповідь у конверті", nudge: "чекаємо на вашу відповідь", reveal: "Усі конверти відкрито ✉️", fresh: "Нове питання — відповідайте наосліп", failed: "Не вдалося записати — спробуйте ще раз",
  },
  ru: {
    answer: "Ваш ответ", seal: "В конверт ✉️", sealed: "Ваш ответ в конверте", count: (a, all) => `Ответили ${a} из ${all}`,
    open: "Открыть все", waiting: "Откроется, когда ответят все", opens: "конверт ещё не открыт", remind: "Напомнить", reminded: "Напомнили",
    next: "Следующий вопрос", other: "Другой вопрос", own: "Свой вопрос", set: "Задать", late: "Конверты уже открыты", elsewhere: "Вы ответили на другом телефоне",
    answered: "ответ в конверте", nudge: "ждём вашего ответа", reveal: "Все конверты открыты ✉️", fresh: "Новый вопрос — отвечайте вслепую", failed: "Не удалось записать — попробуйте ещё раз",
  },
  en: {
    answer: "Your answer", seal: "Seal it ✉️", sealed: "Your answer is sealed", count: (a, all) => `${a} of ${all} answered`,
    open: "Open them all", waiting: "Opens when everyone has answered", opens: "envelope still closed", remind: "Remind them", reminded: "Reminded",
    next: "Next question", other: "Another question", own: "Your own question", set: "Ask it", late: "The envelopes are already open", elsewhere: "You answered on another phone",
    answered: "sealed an answer", nudge: "waiting for your answer", reveal: "All the envelopes are open ✉️", fresh: "A new question — answer blind", failed: "Couldn't save that — try again",
  },
};

const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const said = (words, l = language()) =>
  typeof words === "string" ? words : words?.[l] ?? words?.en ?? Object.values(words ?? {})[0] ?? "";
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
// What is sealed is the answer and when (`{ t, at }`); the version before
// sealed the answer alone.
const textOf = (v) => (isObject(v) ? v.t : v);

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

// Question 412: a letterbox at night. Everyone's envelope waits as a dashed
// outline until they seal it; a sealed one drops in with a wax stamp; at the
// reveal the flaps lift and the answers slide out as paper notes, one by one.
const NIGHT = "radial-gradient(circle at 14% 18%, rgb(255 255 255 / 0.9) 0 1px, transparent 1.5px), radial-gradient(circle at 42% 8%, rgb(255 255 255 / 0.7) 0 1px, transparent 1.5px), radial-gradient(circle at 76% 22%, rgb(255 255 255 / 0.85) 0 1.2px, transparent 1.8px), radial-gradient(circle at 90% 54%, rgb(255 255 255 / 0.6) 0 1px, transparent 1.5px), radial-gradient(90% 60% at 50% 110%, rgb(244 114 182 / 0.35), transparent 70%), linear-gradient(180deg, #1e1b4b, #4c1d95)";
const WAX = ["#dc2626", "#2563eb", "#d97706", "#059669", "#7c3aed", "#db2777", "#0891b2", "#65a30d"];
const CSS = `
.ba { display: flex; flex-direction: column; gap: clamp(5px, 2cqi, 10px); height: 100%; min-width: 0; }
.ba > * { flex: none; min-width: 0; }
.ba > .ba-box, .ba > .ba-notes, .ba > .ba-mid { flex: 1 1 0; min-height: 0; }
.ba-q { padding-right: 34px; min-width: 0; }
.ba-q .s-text { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.2; }
html[data-spiral-viewport="expanded"] .ba-q .s-text { -webkit-line-clamp: 5; }
.ba-box { display: flex; flex-wrap: wrap; align-content: center; justify-content: center; gap: clamp(6px, 2.4cqi, 12px); min-height: 0; overflow: hidden; perspective: 600px; }
.ba-env { position: relative; width: clamp(54px, 22cqi, 92px); aspect-ratio: 1.45; flex: none; }
.ba-env svg { width: 100%; height: 100%; display: block; overflow: visible; }
.ba-flap { transform-origin: 50% 0%; transform-box: fill-box; }
.ba-name { position: absolute; left: 0; right: 0; top: 100%; margin-top: 2px; text-align: center; font-size: clamp(11px, 3.2cqi, 13px); color: rgb(255 255 255 / 0.85); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ba-wait svg { opacity: 0.55; }
.ba-mine { font-size: clamp(12px, 3.8cqi, 15px); color: #fef3c7; text-align: center; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; width: 100%; }
.ba-say { font-size: clamp(11px, 3.6cqi, 14px); line-height: 1.25; text-align: center; color: #ede9fe; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-height: 1.25em; }
.ba-row { display: flex; gap: 6px; align-items: center; min-width: 0; }
.ba-row > :first-child { flex: 1; min-width: 0; }
.ba-row > .s-button { flex: none; }
.ba .s-button--primary { background: #fbbf24; color: #1e1b4b; font-weight: 800; }
.ba-notes { display: flex; flex-direction: column; justify-content: center; gap: clamp(4px, 1.6cqi, 8px); min-height: 0; overflow: hidden; }
.ba-note { position: relative; display: flex; align-items: center; gap: 9px; padding: clamp(5px, 1.8cqi, 9px) 10px; border-radius: 10px; background: linear-gradient(180deg, #fffdf5, #fdf3d7); color: #2e1065; box-shadow: 0 3px 10px rgb(0 0 0 / 0.3); min-width: 0; }
.ba-note::after { content: ""; position: absolute; right: 8px; top: -4px; width: 12px; height: 12px; border-radius: 50%; background: var(--wax); box-shadow: inset 0 -2px 0 rgb(0 0 0 / 0.2); }
.ba-note div { flex: 1; min-width: 0; }
.ba-note small { display: block; font-size: 11px; font-weight: 700; color: #6d28d9; line-height: 1.2; }
.ba-note p { margin: 0; font-weight: 650; line-height: 1.25; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: clamp(13px, 4.2cqi, 16px); }
html[data-spiral-viewport="expanded"] .ba-note p { white-space: normal; }
.ba-note.ba-shut p { color: #7c6f9a; font-weight: 500; }
html:not([data-spiral-viewport="expanded"]) .ba-note:nth-child(n + 4) { display: none; }
`;

// An envelope: a dashed outline until it is sealed, then paper with a wax
// stamp, and at the reveal its flap stands open.
const Envelope = ({ m, i, sealed, open, label }) => {
  const ref = useRef(null);
  useChanged(sealed ? "in" : "", (now) => {
    if (!now) return;
    move(ref.current, [{ transform: "translateY(-40%) rotate(-8deg)", opacity: 0 }, { transform: "none", opacity: 1 }], { easing: { stiffness: 320, damping: 18 } });
    move(ref.current?.querySelector(".ba-stamp"), [{ transform: "scale(2)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { easing: { stiffness: 500, damping: 20 }, delay: 220 });
  });
  useChanged(open ? "open" : "", (now) => {
    if (!now) return;
    move(ref.current?.querySelector(".ba-flap"), [{ transform: "scaleY(1)" }, { transform: "scaleY(-1)" }], { duration: 420, easing: EASE.inOut, delay: i * 70 });
  });
  const wax = WAX[i % WAX.length];
  const initial = ([...String(m.displayName ?? "?")][0] ?? "?").toUpperCase();
  return (
    <div className={`ba-env${sealed ? "" : " ba-wait"}`} ref={ref} role="img" aria-label={label}>
      <svg viewBox="0 0 145 100" aria-hidden="true">
        {sealed ? (
          <>
            <rect x="2" y="2" width="141" height="96" rx="8" fill="#fdf6e3" stroke="#d6c7a1" strokeWidth="2" />
            <path d="M4 96l52-44M141 96L89 52" stroke="#e7d9b5" strokeWidth="3" fill="none" />
            <path className="ba-flap" d="M4 4h137L76 58q-4 3-7 0z" fill={open ? "#f3e7c4" : "#f7edd0"} stroke="#d6c7a1" strokeWidth="2" style={open ? { transform: "scaleY(-1)" } : undefined} />
            {!open && (
              <g className="ba-stamp" style={{ transformOrigin: "72px 56px", transformBox: "view-box" }}>
                <circle cx="72" cy="56" r="15" fill={wax} />
                <circle cx="72" cy="56" r="11" fill="none" stroke="rgb(0 0 0 / 0.2)" strokeWidth="2" />
                <text x="72" y="62" textAnchor="middle" fontSize="16" fontWeight="800" fill="#fff" className="s-avatar">{initial}</text>
              </g>
            )}
          </>
        ) : (
          <rect x="3" y="3" width="139" height="94" rx="8" fill="rgb(255 255 255 / 0.06)" stroke="rgb(255 255 255 / 0.55)" strokeWidth="3" strokeDasharray="9 7" />
        )}
      </svg>
      <span className="ba-name">{m.displayName.split(" ")[0]}</span>
    </div>
  );
};

// A write that every phone makes on one event goes out phone after phone. All at
// once they take each other's numbers, and one that lost twice is gone, and its
// person told. `ahead` is how many are to write before this phone: its turn is as
// soon as they have, or a second for each that keeps silent (a post not open),
// three at most. Refused, or lost twice, it goes out again, later each time. `key`
// names the event; empty, there is nothing to write. What a post finds when it is
// opened goes at once: the others are long done.
const useInTurn = (key, ahead, write) => {
  const turn = useRef({});
  const found = useRef(key);
  const [again, redraw] = useState(0);
  useEffect(() => {
    if (!key) return undefined;
    if (turn.current.key !== key) turn.current = { key, tries: 0 };
    const mine = turn.current;
    if (mine.full) return undefined;
    const t = setTimeout(() => {
      mine.wait = 3 * 2 ** mine.tries;
      mine.tries += 1;
      write().catch((e) => {
        mine.full = e?.code === "full";
        mine.wait *= 5;
        redraw((n) => n + 1);
      });
    }, (mine.tries ? Math.min(600, mine.wait) : key === found.current ? 0 : Math.min(3, ahead) + Math.max(0, ahead - 3) / 3) * 1000);
    return () => clearTimeout(t);
  }, [key, ahead, again]);
};

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const members = useRoomMembers();
  const now = useNow(60_000);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const people = members ?? [];
  const member = (id) => people.find((m) => m.userId === id);
  const nameOf = (id) => (member(id)?.displayName ?? id.replace(/^@/, "").split(":")[0]);
  const first = (id) => nameOf(id).split(" ")[0];

  const round = Number(state.round) || 1;
  const asked = state.q ?? 0;
  const question = typeof asked === "string" ? asked : said(QUESTIONS[Number(asked) % QUESTIONS.length]);

  const by = isObject(state.by) ? state.by : {};
  const keysOf = (id, at) => (isObject(by[id]) && isObject(by[id][at]) ? Object.keys(by[id][at]) : []);
  const slot = `a${round}`;
  const iSealed = keysOf(me, "sealed").includes(slot);

  // Everyone seals, and every phone opens its own as soon as the whole room
  // has sealed, or someone says «open them all» by opening theirs. A phone that
  // is not on screen opens when its owner next looks. The whole room is the
  // people in it, and only once the roster has answered: it can come after this
  // phone's own corner does, and a single phone opening too soon opens the round
  // for everyone, with someone still to answer. Whoever seals last opens in the
  // same action (`openWhen`); the others in turn, below.
  const allIn = (ids) => ids.length >= 2 && people.length > 0 && people.every((m) => ids.includes(m.userId));
  const envelope = useSealed(slot, { openWhen: (ids) => !iSealed && allIn(ids), latestOnly: true });
  const { sealed, opened } = envelope;
  const mine = textOf(envelope.mine);

  const revealed = Object.keys(opened).length > 0;
  const silent = people.filter((m) => !sealed.includes(m.userId));
  // After whoever opened before this phone, in the order of their ids, round and
  // round: the first after an open envelope is next.
  const queue = [...sealed].sort();
  const place = queue.indexOf(me);
  const after = queue.findIndex((_, k) => opened[queue[(place - k - 1 + queue.length) % queue.length]] !== undefined);
  const due = iSealed && mine !== undefined && !keysOf(me, "opened").includes(slot) && (revealed || state.reveal === round || allIn(sealed));
  useInTurn(due ? slot : "", after < 0 ? place : after, () => envelope.open());
  // A closed envelope is said to be closed only when nobody has opened for a while.
  const news = `${round}:${Object.keys(opened).length}`;
  const [settled, setSettled] = useState(news);
  useEffect(() => {
    const t = setTimeout(() => setSettled(news), 4000);
    return () => clearTimeout(t);
  }, [news]);
  // Two envelopes open a round early, but a lone one in a room that never
  // answers would wait for ever: after an hour, on the host's clock, it opens too.
  // The hour is sealed with the answer, so an answer is one action: with a time
  // beside it, two people sealing at once took each other's place twice, and an
  // answer was lost. `state.at` is the version before's.
  const sealedAt = isObject(envelope.mine) ? envelope.mine.at : state.at;
  const quiet = now !== undefined && sealedAt !== undefined && now - (Number(sealedAt) || 0) >= WAIT_MS;

  const [draft, setDraft] = useState("");
  const [ownQuestion, setOwnQuestion] = useState("");
  const [nudged, setNudged] = useState(0);
  const [failed, setFailed] = useState(false);

  useChanged(revealed ? round : 0, (now) => {
    if (now) { sound("win"); haptic("success"); }
  });
  // A new round only: one taken back by a refused write keeps what was said.
  useChanged(round, (now, before) => {
    if (now < before) return;
    setDraft("");
    setFailed(false);
  });

  // A round's envelopes are only worth keeping while it is played: a post's
  // state is 16 KB. Each phone clears its own, the only ones it may touch.
  const clear = (keep) => ["sealed", "opened"].flatMap((at) => keysOf(me, at).filter((k) => k !== keep).map((k) => ({ del: { path: Spiral.mine(at, k) } })));
  const old = clear(slot);
  // Who has some of the round before; what is older is of a phone long closed.
  const clearing = Object.keys(by).filter((id) => keysOf(id, "sealed").includes(`a${round - 1}`)).sort();
  // One refused waits for the next round, as in a full post: nobody asked for it.
  useInTurn(old.length ? slot : "", Math.max(0, clearing.indexOf(me)), () => apply({ batch: { ops: old.slice(0, 40) } }).catch(() => Promise.reject({ code: "full" })));

  const seal = async () => {
    const text = draft.trim().slice(0, MAX_TEXT);
    if (!text || iSealed || revealed) return;
    sound("pop");
    haptic("medium");
    const others = sealed.filter((id) => id !== me);
    const last = allIn([...sealed, me]);
    const line = every((w) => (last ? w.reveal : w.answered));
    try {
      await envelope.seal({ t: text, at: now ?? 0 }, summary({ line, mention: last ? others : undefined }));
      setFailed(false);
    } catch (e) {
      if (e?.code !== "full") setFailed(true);
    }
  };

  // A refused write is said where the round's count is, until the next one.
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };

  const openAll = () => {
    sound("pick");
    haptic("medium");
    const told = summary({ line: every((w) => w.reveal), mention: sealed.filter((id) => id !== me) });
    // One action, not two: an envelope opened opens the round. A phone that
    // hasn't this person's answer can only ask the others to.
    wrote(mine === undefined ? apply({ set: { path: "reveal", value: round } }, told) : envelope.open(told));
  };

  const remind = () => {
    setNudged(round);
    sound("tap");
    haptic("light");
    // Refused, nobody was reminded: the button comes back.
    Promise.resolve(wrote(apply({ set: { path: "nudged", value: round } }, summary({ line: every((w) => w.nudge), mention: silent.map((m) => m.userId) })))).catch(() => setNudged(0));
  };

  const ask = (q, line) => {
    sound("pop");
    haptic("light");
    return wrote(apply({ batch: { ops: [{ set: { path: "round", value: round + 1 } }, { set: { path: "q", value: q } }, { del: { path: "reveal" } }, ...clear().slice(0, 40)] } }, summary({ line })));
  };
  const next = () => ask((typeof asked === "number" ? asked : round) + 1 + Math.floor(Math.random() * 3), every((w) => w.fresh));
  const askOwn = () => {
    const text = ownQuestion.trim().slice(0, MAX_TEXT);
    if (!text) return;
    setOwnQuestion("");
    // Refused, the question is given back to edit and send again.
    Promise.resolve(ask(text, text)).catch(() => setOwnQuestion(text));
  };

  const results = sealed.map((id) => ({ id, text: textOf(opened[id]) }));
  const notesRef = useRef(null);
  // At the reveal the flaps lift first; the notes come out after them.
  const [notesFor, setNotesFor] = useState(revealed ? round : 0);
  const opening = useRef(false);
  useChanged(revealed ? round : 0, (now) => {
    if (!now) return;
    opening.current = true;
    setTimeout(() => { opening.current = false; setNotesFor(now); }, 760);
  });
  useEffect(() => { if (!opening.current && notesFor !== (revealed ? round : 0)) setNotesFor(revealed ? round : 0); });
  const showNotes = revealed && notesFor === round;
  const notesLive = useRef(false);
  useEffect(() => { if (opening.current) notesLive.current = true; });
  useLayoutEffect(() => {
    if (!showNotes || !notesLive.current) return;
    notesLive.current = false;
    notesRef.current?.querySelectorAll(".ba-note").forEach((n, i) => move(n, [{ transform: "translateY(18px) scale(0.96)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 420, delay: i * 70, easing: EASE.out }));
  }, [showNotes]);

  const box = (
    <div className="ba-box">
      {people.slice(0, 8).map((m, i) => <Envelope key={m.userId} m={m} i={i} sealed={sealed.includes(m.userId)} open={revealed} label={`${m.displayName}: ${sealed.includes(m.userId) ? "✉️" : "…"}`} />)}
    </div>
  );

  // Envelopes under the stars (§ 5.76): the question up top, an answer you
  // cannot take back, the room's envelopes filling up, and then everything at once.
  return (
    <Scene theme="night" bg={NIGHT}>
      <style>{CSS}</style>
      <div className="ba">
        <div className="ba-q"><Text variant="title">{question}</Text></div>
        {revealed ? (
          <>
            {!showNotes ? box : <div className="ba-notes" ref={notesRef}>
              {results.map((r) => (
                <div key={r.id} className={`ba-note${r.text === undefined ? " ba-shut" : ""}`} style={{ "--wax": WAX[Math.max(0, people.findIndex((m) => m.userId === r.id)) % WAX.length] }}>
                  <Avatar name={nameOf(r.id)} userId={r.id} src={member(r.id)?.avatarUrl} size={28} />
                  <div><small>{first(r.id)}</small><p>{r.text ?? (settled === news ? `✉️ ${w.opens}` : "✉️")}</p></div>
                </div>
              ))}
            </div>}
            <div className="ba-say">{failed ? w.failed : !iSealed ? w.late : w.count(sealed.length, people.length)}</div>
            <Button onPress={next}>{w.next}</Button>
          </>
        ) : iSealed ? (
          <>
            <div className="ba-mid" style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 8 }}>
              {box}
              <div className="ba-mine">{mine === undefined ? w.elsewhere : `${w.sealed}: «${mine}»`}</div>
            </div>
            <div className="ba-say">{failed ? w.failed : members && sealed.length >= 2 ? w.count(sealed.length, people.length) : w.waiting}</div>
            <div className="ba-row">
              {(sealed.length >= 2 || quiet) && <div style={{ flex: 1, display: "grid" }}><Button onPress={openAll}>{w.open}</Button></div>}
              {silent.length > 0 && <div style={{ flex: 1, display: "grid" }}><Button variant="secondary" disabled={nudged === round || state.nudged === round} onPress={remind}>{nudged === round || state.nudged === round ? w.reminded : w.remind}</Button></div>}
            </div>
          </>
        ) : (
          <>
            {box}
            <div className="ba-say">{failed ? w.failed : members ? w.count(sealed.length, people.length) : w.waiting}</div>
            <div onKeyDown={(e) => { if (e.key === "Enter") seal(); }} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div className="ba-row">
                <div><Input value={draft} onChange={(v) => setDraft(v.slice(0, MAX_TEXT))} placeholder={w.answer} /></div>
                <Button onPress={seal} disabled={!draft.trim()}>{w.seal}</Button>
              </div>
              <Only in="expanded">
                {sealed.length === 0 && (
                  <>
                    <Button variant="secondary" onPress={next}>{w.other}</Button>
                    <div className="ba-row">
                      <div><Input value={ownQuestion} onChange={(v) => setOwnQuestion(v.slice(0, MAX_TEXT))} placeholder={w.own} /></div>
                      <Button variant="secondary" onPress={askOwn} disabled={!ownQuestion.trim()}>{w.set}</Button>
                    </div>
                  </>
                )}
              </Only>
            </div>
          </>
        )}
      </div>
    </Scene>
  );
}
