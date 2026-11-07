import { useState } from "react";
import { Spiral, useSharedState, useOwnState, useRoomMembers, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Fill, Row, Text, Meta, Button, Choice, List, Avatar, Only } from "@spiral/ui";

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
    step: (i, n) => `Питання ${i} з ${n}`, answered: (a, b) => `Відповіли ${a} з ${b}`, wait: "Ваша відповідь прийнята", show: "Показати відповідь", next: "Далі", finish: "Підсумки", right: "Правильно!", wrong: (a) => `Ні — ${a}`, late: (a) => `Відповідь: ${a}`,
    over: "Підсумки вечора", top: (n, s, q) => `Вечір вікторини: ${n} · ${s}/${q}`, tie: (s, q) => `Нічия · ${s}/${q}`, again: "Ще раз", fresh: "Вікторина спочатку", nextUp: (i) => `Питання ${i} — відповідайте`, score: (s, q) => `${s}/${q}`, fell: "Ви ще не відповідали", nobody: "Ніхто не відповів",
  },
  ru: {
    step: (i, n) => `Вопрос ${i} из ${n}`, answered: (a, b) => `Ответили ${a} из ${b}`, wait: "Ваш ответ принят", show: "Показать ответ", next: "Дальше", finish: "Итоги", right: "Верно!", wrong: (a) => `Нет — ${a}`, late: (a) => `Ответ: ${a}`,
    over: "Итоги вечера", top: (n, s, q) => `Вечер викторины: ${n} · ${s}/${q}`, tie: (s, q) => `Ничья · ${s}/${q}`, again: "Ещё раз", fresh: "Викторина сначала", nextUp: (i) => `Вопрос ${i} — отвечайте`, score: (s, q) => `${s}/${q}`, fell: "Вы ещё не отвечали", nobody: "Никто не ответил",
  },
  en: {
    step: (i, n) => `Question ${i} of ${n}`, answered: (a, b) => `${a} of ${b} answered`, wait: "Your answer is in", show: "Show the answer", next: "Next", finish: "See the results", right: "Right!", wrong: (a) => `No — ${a}`, late: (a) => `The answer: ${a}`,
    over: "Tonight's results", top: (n, s, q) => `Quiz night: ${n} · ${s}/${q}`, tie: (s, q) => `A tie · ${s}/${q}`, again: "Play again", fresh: "The quiz starts over", nextUp: (i) => `Question ${i}: answer now`, score: (s, q) => `${s}/${q}`, fell: "You haven't answered yet", nobody: "Nobody answered",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const said = (words, l = language()) => (typeof words === "string" ? words : words?.[l] ?? words?.en ?? Object.values(words ?? {})[0] ?? "");
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const LETTER = "ABC";

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const [mine, setMine] = useOwnState();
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
    setMine("a", { g: game, p: { ...myPicks, [at]: i } });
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
    const line = every((w2) => (!last ? w2.nextUp(at + 2) : !top ? w2.nobody : tied ? w2.tie(top.score, QUIZ.length) : w2.top(first(top.id), top.score, QUIZ.length)));
    apply({ set: { path: "at", value: at + 1 } }, summary({ line, ...(last ? { result: table.map((t) => t.id).filter((id) => id !== me) } : {}) }));
  };
  const again = () => {
    sound("pop");
    apply({ batch: { ops: [{ set: { path: "game", value: game + 1 } }, { set: { path: "at", value: 0 } }, { del: { path: "open" } }] } }, summary({ line: every((w2) => w2.fresh) }));
  };

  const rows = (
    <List items={table} keyOf={(t) => t.id} separated max={3} expandedMax={12}>
      {(t) => (
        <Row between>
          <Row style={{ flex: 1, minWidth: 0 }}>
            <Avatar name={t.name} userId={t.id} src={t.src} size={28} />
            <div style={{ flex: 1, minWidth: 0 }}><Text variant="body" truncate>{t.name}</Text></div>
          </Row>
          <Text variant="body">{w.score(t.score, QUIZ.length)}</Text>
        </Row>
      )}
    </List>
  );

  // A pub quiz (§ 5.76): the host's card, lettered answers, and a room that
  // waits for its last member before the answer is read out.
  if (over) {
    return (
      <Scene theme="party">
        <Stack>
          <Text variant="title" truncate style={{ paddingRight: 34 }}>🏆 {w.over}</Text>
          <Fill scroll>{rows}</Fill>
          <Button onPress={again}>{w.again}</Button>
        </Stack>
      </Scene>
    );
  }

  const right = said(q.options[q.answer]);
  const verdict = picked === undefined ? w.late(right) : picked === q.answer ? w.right : w.wrong(right);
  return (
    <Scene theme="party">
      <Stack>
        <Only in="expanded">
          <Row between>
            <Text variant="caption" truncate>{said(TOPIC)}</Text>
            <span className="s-chip" style={{ marginRight: 34, flex: "none" }}>{`${at + 1}/${QUIZ.length}`}</span>
          </Row>
        </Only>
        <Text variant="title" style={{ paddingRight: 34 }}>{said(q.q)}</Text>
        <Fill>
          <Stack gap={5}>
            {q.options.map((o, i) => (
              <Choice
                key={i}
                label={`${LETTER[i]}  ${said(o)}`}
                onPress={() => pick(i)}
                picked={revealed ? i === q.answer : picked === i}
                detail={revealed ? (i === q.answer ? "✓" : i === picked ? "✗" : undefined) : undefined}
                disabled={revealed || picked !== undefined || !members}
              />
            ))}
          </Stack>
        </Fill>
        <Row between gap={6}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <Meta truncate>{revealed ? verdict : picked !== undefined ? w.answered(answeredBy.length, people.length) : w.step(at + 1, QUIZ.length)}</Meta>
          </div>
          {revealed ? (
            <Button key="next" onPress={next} disabled={settling}>{at + 1 >= QUIZ.length ? w.finish : w.next}</Button>
          ) : answeredBy.length > 0 ? (
            <Button key="show" variant="secondary" onPress={open} disabled={!members}>{w.show}</Button>
          ) : null}
        </Row>
        <Only in="expanded">{table.length > 0 && <Fill scroll>{rows}</Fill>}</Only>
      </Stack>
    </Scene>
  );
}
