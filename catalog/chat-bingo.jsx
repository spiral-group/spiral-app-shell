import { useMemo, useRef, useState } from "react";
import { Spiral, useSharedState, useOwnState, useRoomMembers, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Board, Avatar, Only } from "@spiral/ui";
import { animate, burst, EASE } from "@spiral/play";

const N = 3;
const FREE = 4; // the middle square is always the room's

// What happens in a chat. A post cannot read the chat, so each person marks
// their own card and the room takes their word for it.
const SQUARES = [
  ["👍", "Хтось: «ок»", "Кто-то: «ок»", "Someone: “ok”"], ["😂", "«Ахаха»", "«Ахаха»", "“Hahaha”"], ["🎤", "Голосове", "Голосовое", "A voice note"], ["🐱", "Фото кота", "Фото кота", "A cat photo"],
  ["🍕", "Фото їжі", "Фото еды", "A food photo"], ["⏰", "Хтось спізнюється", "Кто-то опаздывает", "Someone's late"], ["🌧", "Про погоду", "Про погоду", "The weather"], ["☕", "Про каву", "Про кофе", "Coffee talk"],
  ["🔗", "Посилання", "Ссылка", "A link"], ["🤔", "Питання без відповіді", "Вопрос без ответа", "Unanswered question"], ["✍️", "Друкарська помилка", "Опечатка", "A typo"], ["🌙", "Пише вночі", "Пишет ночью", "Written at night"],
  ["🎂", "Чиїсь іменини", "Чей-то праздник", "Someone's big day"], ["📸", "Селфі", "Селфи", "A selfie"], ["🙃", "Стікер без слів", "Стикер без слов", "A lone sticker"], ["🚗", "Хтось у дорозі", "Кто-то в дороге", "Someone's on the road"],
  ["🎬", "Радить фільм", "Советует фильм", "A film tip"], ["🎵", "Пісня в чаті", "Песня в чате", "A song shared"], ["🙏", "Хтось дякує", "Кто-то благодарит", "Someone says thanks"], ["💤", "Хтось хоче спати", "Кто-то хочет спать", "Someone's sleepy"],
  ["📅", "«Коли зустрінемось?»", "«Когда встретимся?»", "“When do we meet?”"], ["🤝", "Хтось згоден", "Кто-то согласен", "Someone agrees"], ["😴", "Тиша годину", "Тишина час", "An hour of silence"], ["🔥", "Вогники", "Огоньки", "Fire emoji"],
  ["🧾", "Спір про гроші", "Спор о деньгах", "Who owes who"], ["🏖", "Про відпустку", "Про отпуск", "Holiday talk"], ["🐶", "Фото собаки", "Фото собаки", "A dog photo"], ["📱", "«Не бачив»", "«Не видел»", "“Didn't see it”"],
];
const LANGUAGES = ["uk", "ru", "en"];
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    title: "Бінго чату", hint: "Сталося в чаті — торкніться клітинки", call: "Бінго!", won: (n) => `${n} кричить «Бінго!»`, shout: "«Бінго!»", youWon: "Бінго! Ви перші", again: "Нові картки", fresh: "Нові картки — стежте за чатом",
    free: "Вільна", on: "позначено", off: "не позначено", near: "лишилась одна клітинка", progress: (n, k) => `${n} · ${k}/9`, room: "Картки кімнати", yours: "Ваша картка",
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    title: "Бинго чата", hint: "Случилось в чате — коснитесь клетки", call: "Бинго!", won: (n) => `${n} кричит «Бинго!»`, shout: "«Бинго!»", youWon: "Бинго! Вы первые", again: "Новые карточки", fresh: "Новые карточки — следите за чатом",
    free: "Свободная", on: "отмечено", off: "не отмечено", near: "осталась одна клетка", progress: (n, k) => `${n} · ${k}/9`, room: "Карточки комнаты", yours: "Ваша карточка",
  },
  en: {
    failed: "Couldn't save that — try again",
    title: "Chat bingo", hint: "Happened in the chat? Tap the square", call: "Bingo!", won: (n) => `${n} calls Bingo!`, shout: "called Bingo!", youWon: "Bingo! You're first", again: "New cards", fresh: "New cards — watch the chat",
    free: "Free", on: "marked", off: "not marked", near: "one square away", progress: (n, k) => `${n} · ${k}/9`, room: "The room's cards", yours: "Your card",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

// A card comes from who you are and which game this is, so it is the same on
// every phone and after a reload, and nothing has to be stored for it.
const dealt = (who, game) => {
  let seed = 2166136261;
  for (const c of `${who}#${game}`) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0;
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pool = SQUARES.map((_, i) => i);
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, N * N);
};
const has = (mask, i) => i === FREE || Boolean(mask & (1 << i));
const lineOf = (mask) => LINES.find((line) => line.every((i) => has(mask, i)));
const count = (mask) => Array.from({ length: N * N }, (_, i) => i).filter((i) => has(mask, i)).length;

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

// Question 412: a bingo hall. A paper ticket with a torn edge on a sunburst,
// a pink dauber blot that lands with a squash on every square that happens,
// the winning line lit square by square and struck through, then confetti.
const HALL = "radial-gradient(circle at 50% 42%, rgb(255 255 255 / 0.55), transparent 55%), repeating-conic-gradient(from 0deg at 50% 42%, #fde68a 0 10deg, #fbcfe8 10deg 20deg)";
const CSS = `
.bg { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; gap: clamp(5px, 2cqi, 10px); height: 100%; }
.bg-head { padding-right: 34px; min-width: 0; }
.bg-ticket { position: relative; align-self: center; justify-self: center; height: 100%; max-height: 100%; aspect-ratio: 1; max-width: 100%; min-width: 0; min-height: 0; display: flex; align-items: center; padding: clamp(6px, 2.4cqmin, 12px); border-radius: 6px; background: #fffdf7; box-shadow: 0 6px 18px rgb(120 53 15 / 0.25); }
.bg-ticket::before, .bg-ticket::after { content: ""; position: absolute; left: 6px; right: 6px; height: 8px; background: radial-gradient(circle at 50% 0, transparent 3px, #fffdf7 3.5px) 0 0 / 12px 8px repeat-x; }
.bg-ticket::before { top: -7px; transform: rotate(180deg); }
.bg-ticket::after { bottom: -7px; }
html[data-spiral-viewport="expanded"] .bg-ticket { height: auto; width: 100%; aspect-ratio: auto; }
.bg-ticket .s-board { position: relative; width: 100%; max-width: 100%; max-height: 100%; }
.bg-square { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; padding: 2px; border-radius: 8px; background: #fff7ed; box-shadow: inset 0 0 0 1.5px #fed7aa; color: #1f2937; text-align: center; line-height: 1.1; cursor: pointer; overflow: hidden; transition: background-color 0.3s var(--s-ease-out); }
.bg-square:active { transform: scale(0.95); }
.bg-emoji { font-size: clamp(15px, 7cqmin, 32px); line-height: 1; }
.bg-words { width: 100%; font-size: clamp(11px, 3.4cqmin, 15px); font-weight: 650; overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.bg-stamp { position: absolute; inset: 8%; border-radius: 46% 54% 50% 50% / 52% 46% 54% 48%; background: radial-gradient(circle at 40% 35%, rgb(236 72 153 / 0.42), rgb(219 39 119 / 0.55) 70%); box-shadow: inset 0 0 0 2px rgb(190 24 93 / 0.55); pointer-events: none; }
.bg-emoji, .bg-words { position: relative; z-index: 1; }
.bg-free { background: #fef3c7; box-shadow: inset 0 0 0 1.5px #fbbf24; }
.bg-line { background: #fde047; box-shadow: inset 0 0 0 2px #f59e0b; }
.bg-strike { position: absolute; z-index: 2; height: 5px; border-radius: 3px; background: #be185d; pointer-events: none; transform-origin: 0 50%; box-shadow: 0 1px 3px rgb(0 0 0 / 0.25); }
.bg-foot { display: grid; min-height: 40px; align-items: center; }
.bg-say { font-size: clamp(11px, 3.6cqi, 14px); line-height: 1.25; text-align: center; color: #7c2d12; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bg .s-button--primary { background: #db2777; color: #ffffff; font-weight: 800; box-shadow: 0 3px 0 #9d174d; }
.bg-room { display: flex; flex-direction: column; gap: 5px; }
.bg-who { display: flex; align-items: center; gap: 8px; padding: 5px 10px; border-radius: 12px; background: rgb(255 255 255 / 0.7); }
.bg-who b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 650; }
.bg-who em { font-style: normal; font-weight: 800; color: #be185d; font-variant-numeric: tabular-nums; }
`;

// Where the stroke through a line goes, as shares of the board.
const strikeOf = (line) => {
  const key = line.join("");
  const at = (i) => (i + 0.5) / N * 100;
  if (key === "048") return { left: "4%", top: "4%", width: "130%", rotate: 45 };
  if (key === "246") return { left: "96%", top: "4%", width: "130%", rotate: 135 };
  if (line[1] - line[0] === 1) return { left: "3%", top: `${at(line[0] / N)}%`, width: "94%", rotate: 0 };
  return { left: `${at(line[0])}%`, top: "3%", width: "94%", rotate: 90 };
};

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const l = 1 + LANGUAGES.indexOf(WORDS[language()] ? language() : "en");
  const [state, apply] = useSharedState();
  const [mine, setMine] = useOwnState();
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };
  const members = useRoomMembers();
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;
  const first = (id) => (members?.find((m) => m.userId === id)?.displayName ?? id?.replace(/^@/, "").split(":")[0] ?? "—").split(" ")[0];

  const game = Number(state.game) || 1;
  const card = useMemo(() => dealt(me, game), [me, game]);
  const mask = isObject(mine.card) && mine.card.g === game ? Number(mine.card.m) || 0 : 0;
  const by = isObject(state.by) ? state.by : {};
  const maskOf = (id) => (isObject(by[id]?.card) && by[id].card.g === game ? Number(by[id].card.m) || 0 : 0);
  const won = isObject(state.won) && state.won.g === game ? state.won : null;
  const line = lineOf(mask);
  const room = (members ?? [])
    .map((m) => ({ ...m, marks: count(maskOf(m.userId)) }))
    .sort((a, b) => b.marks - a.marks);

  // A press meant for Bingo that arrives just after someone else's lands on
  // the button in its place: that one waits a moment, or it starts a new game
  // before the room has seen who won.
  const [settling, setSettling] = useState(false);
  useChanged(won?.by ?? "", (now) => {
    if (!now) return;
    sound(now === me ? "win" : "lose");
    haptic(now === me ? "success" : "medium");
    setSettling(true);
    setTimeout(() => setSettling(false), 1200);
  });
  useChanged(game, () => { sound("pop"); });

  const mark = (i) => {
    if (i === FREE || won || !members) return;
    const next = mask ^ (1 << i);
    const on = Boolean(next & (1 << i));
    sound(on ? "pick" : "tap", 0.7);
    haptic("light");
    // One square from a line says so on the card, once: the room plays better
    // knowing someone is close.
    const close = on && !lineOf(next) && !lineOf(mask) && LINES.some((row) => row.filter((c) => !has(next, c)).length === 1) && !LINES.some((row) => row.filter((c) => !has(mask, c)).length === 1);
    wrote(setMine("card", { g: game, m: next }, close ? summary({ line: every((w) => w.near) }) : undefined));
  };

  const call = () => {
    if (!line || won || !members) return;
    const others = (members ?? []).map((m) => m.userId).filter((id) => id !== me);
    wrote(apply({ setIfAbsent: { path: "won", value: { g: game, by: me } } }, summary({ line: every((w) => w.shout), result: others })));
  };

  const again = () => {
    haptic("medium");
    wrote(apply({ batch: { ops: [{ set: { path: "game", value: game + 1 } }, { del: { path: "won" } }] } }, summary({ line: every((w) => w.fresh) })));
  };

  // ---- motion ---------------------------------------------------------------
  const boardRef = useRef(null), rootRef = useRef(null), titleRef = useRef(null);
  // The dauber lands with a squash; the line lights square by square, then is struck.
  useChanged(mask, (now, before) => {
    const added = Array.from({ length: N * N }, (_, i) => i).filter((i) => (now & (1 << i)) && !(before & (1 << i)));
    for (const i of added) move(boardRef.current?.firstElementChild?.children[i]?.querySelector(".bg-stamp"), [{ transform: "scale(1.6)", opacity: 0 }, { transform: "scale(0.9, 1.1)", opacity: 1, offset: 0.6 }, { transform: "none", opacity: 1 }], { duration: 360, easing: EASE.out });
  });
  const strike = line ? strikeOf(line) : null;
  useChanged(line ? line.join("") : "", (now) => {
    if (!now) return;
    line.forEach((i, k) => move(boardRef.current?.firstElementChild?.children[i], [{ transform: "scale(1)" }, { transform: "scale(1.1)" }, { transform: "scale(1)" }], { duration: 380, delay: k * 90, easing: EASE.pop }));
    const bar = boardRef.current?.querySelector(".bg-strike");
    // The Bingo button arrives with a bounce once the stroke is through (it
    // must hold still afterwards: a finger, and a test, needs a still target).
    move(rootRef.current?.querySelector(".bg-call"), [{ transform: "scale(0.6)", opacity: 0 }, { transform: "none", opacity: 1 }], { easing: { stiffness: 420, damping: 14 }, delay: 650 });
    if (bar && strike) move(bar, [{ transform: `rotate(${strike.rotate}deg) scaleX(0)` }, { transform: `rotate(${strike.rotate}deg) scaleX(1)` }], { duration: 420, delay: 300, easing: EASE.out });
  });
  useChanged(won?.by ?? "", (now) => {
    if (!now) return;
    move(titleRef.current, [{ transform: "scale(0.7)", opacity: 0 }, { transform: "none", opacity: 1 }], { easing: { stiffness: 460, damping: 18 } });
    if (now === me) burst(rootRef.current, { from: [0.5, 0.45], count: 34 });
  });

  // A bingo hall (§ 5.76): a paper ticket and a pink dauber.
  return (
    <Scene theme="poster" bg={HALL}>
      <style>{CSS}</style>
      <div className="bg" ref={rootRef}>
        <div className="bg-head" ref={titleRef}><Text variant="title" truncate>{won ? (won.by === me ? w.youWon : w.won(first(won.by))) : w.title}</Text></div>
        <div className="bg-ticket">
          <div ref={boardRef} style={{ display: "contents" }}>
            <Board cols={N} style={{ gap: 4 }}>
              {card.map((sq, i) => {
                const on = has(mask, i);
                const words = i === FREE ? w.free : SQUARES[sq][l];
                return (
                  <div key={i} role="gridcell" aria-label={`${words}: ${on ? w.on : w.off}`} aria-selected={on} className={`bg-square${line?.includes(i) ? " bg-line" : i === FREE ? " bg-free" : ""}`} onClick={() => mark(i)}>
                    <span className="bg-emoji" aria-hidden="true">{i === FREE ? "⭐" : SQUARES[sq][0]}</span>
                    <span className="bg-words">{words}</span>
                    {on && <span className="bg-stamp" />}
                  </div>
                );
              })}
              {strike && <span className="bg-strike" aria-hidden="true" style={{ left: strike.left, top: strike.top, width: strike.width, marginTop: -2.5, transform: `rotate(${strike.rotate}deg)` }} />}
            </Board>
          </div>
        </div>
        <div className="bg-foot">
          {(() => {
            const button = won ? (
              <Button key="again" onPress={again} disabled={settling}>{w.again}</Button>
            ) : line ? (
              <div className="bg-call" style={{ display: "grid" }}><Button key="call" onPress={call} disabled={!members}>{w.call}</Button></div>
            ) : null;
            // A refused write is said beside the button, which stays for the retry.
            if (button && failed) return <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}><div className="bg-say" style={{ flex: 1, minWidth: 0 }}>{w.failed}</div>{button}</div>;
            return button ?? <div className="bg-say">{failed ? w.failed : w.hint}</div>;
          })()}
        </div>
        <Only in="expanded">
          <div className="bg-say">{w.room}</div>
          <div className="bg-room">
            {room.slice(0, 8).map((m) => (
              <div key={m.userId} className="bg-who"><Avatar name={m.displayName} userId={m.userId} src={m.avatarUrl} size={26} /><b>{m.displayName}</b><em>{`${m.marks}/9`}</em></div>
            ))}
          </div>
        </Only>
      </div>
    </Scene>
  );
}
