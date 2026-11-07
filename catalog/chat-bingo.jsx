import { useMemo, useState } from "react";
import { Spiral, useSharedState, useOwnState, useRoomMembers, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Row, Text, Meta, Button, Board, List, Avatar, Only } from "@spiral/ui";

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
    title: "Бінго чату", hint: "Сталося в чаті — торкніться клітинки", call: "Бінго!", won: (n) => `${n} кричить «Бінго!»`, youWon: "Бінго! Ви перші", again: "Нові картки", fresh: "Нові картки — стежте за чатом",
    free: "Вільна", on: "позначено", off: "не позначено", near: (n) => `${n}: лишилась одна клітинка`, progress: (n, k) => `${n} · ${k}/9`, room: "Картки кімнати", yours: "Ваша картка",
  },
  ru: {
    title: "Бинго чата", hint: "Случилось в чате — коснитесь клетки", call: "Бинго!", won: (n) => `${n} кричит «Бинго!»`, youWon: "Бинго! Вы первые", again: "Новые карточки", fresh: "Новые карточки — следите за чатом",
    free: "Свободная", on: "отмечено", off: "не отмечено", near: (n) => `${n}: осталась одна клетка`, progress: (n, k) => `${n} · ${k}/9`, room: "Карточки комнаты", yours: "Ваша карточка",
  },
  en: {
    title: "Chat bingo", hint: "Happened in the chat? Tap the square", call: "Bingo!", won: (n) => `${n} calls Bingo!`, youWon: "Bingo! You're first", again: "New cards", fresh: "New cards — watch the chat",
    free: "Free", on: "marked", off: "not marked", near: (n) => `${n} is one square away`, progress: (n, k) => `${n} · ${k}/9`, room: "The room's cards", yours: "Your card",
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

const CSS = `
.bg-square { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; padding: 2px; border-radius: 10px; background: #fffbeb; color: #1f2937; text-align: center; line-height: 1.1; cursor: pointer; overflow: hidden; }
.bg-square:active { filter: brightness(0.93); }
.bg-emoji { font-size: clamp(16px, 7cqmin, 30px); line-height: 1; }
.bg-words { width: 100%; font-size: clamp(11px, 3.6cqmin, 15px); font-weight: 600; overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.bg-stamp { position: absolute; inset: 7%; border-radius: 50%; background: rgb(219 39 119 / 0.3); box-shadow: inset 0 0 0 3px rgb(190 24 93 / 0.75); pointer-events: none; }
.bg-emoji, .bg-words { position: relative; z-index: 1; }
.bg-line { background: #fde68a; }
`;

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const l = 1 + LANGUAGES.indexOf(WORDS[language()] ? language() : "en");
  const [state, apply] = useSharedState();
  const [mine, setMine] = useOwnState();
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
    setMine("card", { g: game, m: next }, close ? summary({ line: every((w) => w.near(first(me))) }) : undefined);
  };

  const call = () => {
    if (!line || won || !members) return;
    const others = (members ?? []).map((m) => m.userId).filter((id) => id !== me);
    apply({ setIfAbsent: { path: "won", value: { g: game, by: me } } }, summary({ line: every((w) => w.won(first(me))), result: others }));
  };

  const again = () => {
    haptic("medium");
    apply({ batch: { ops: [{ set: { path: "game", value: game + 1 } }, { del: { path: "won" } }] } }, summary({ line: every((w) => w.fresh) }));
  };

  // A bingo hall (§ 5.76): a paper ticket and a pink stamp.
  return (
    <Scene theme="poster">
      <style>{CSS}</style>
      <Stack>
        <Text variant="title" truncate style={{ paddingRight: 34 }}>{won ? (won.by === me ? w.youWon : w.won(first(won.by))) : w.title}</Text>
        <Board cols={N} style={{ gap: 4 }}>
          {card.map((sq, i) => {
            const on = has(mask, i);
            const words = i === FREE ? w.free : SQUARES[sq][l];
            return (
              <div key={i} role="gridcell" aria-label={`${words}: ${on ? w.on : w.off}`} aria-selected={on} className={`bg-square${line?.includes(i) ? " bg-line" : ""}`} onClick={() => mark(i)}>
                <span className="bg-emoji" aria-hidden="true">{i === FREE ? "⭐" : SQUARES[sq][0]}</span>
                <span className="bg-words">{words}</span>
                {on && <span className="bg-stamp s-pop" />}
              </div>
            );
          })}
        </Board>
        {won ? (
          <Button key="again" onPress={again} disabled={settling}>{w.again}</Button>
        ) : line ? (
          <Button key="call" onPress={call} disabled={!members}>{w.call}</Button>
        ) : (
          <Meta truncate>{w.hint}</Meta>
        )}
        <Only in="expanded">
          <Meta>{w.room}</Meta>
          <List items={room} keyOf={(m) => m.userId} separated expandedMax={8}>
            {(m) => (
              <Row between>
                <Row style={{ flex: 1, minWidth: 0 }}>
                  <Avatar name={m.displayName} userId={m.userId} src={m.avatarUrl} size={28} />
                  <div style={{ flex: 1, minWidth: 0 }}><Text variant="body" truncate>{m.displayName}</Text></div>
                </Row>
                <Meta>{`${m.marks}/9`}</Meta>
              </Row>
            )}
          </List>
        </Only>
      </Stack>
    </Scene>
  );
}
