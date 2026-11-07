import { useEffect, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useViewport, useSealed, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Fill, Row, Text, Meta, Button, Input, List, Avatar, Only } from "@spiral/ui";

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
    answered: (n) => `${n}: відповідь у конверті`, nudge: (n) => `${n} чекає на вашу відповідь`, reveal: "Усі конверти відкрито ✉️", fresh: "Нове питання — відповідайте наосліп", failed: "Не вдалося записати — спробуйте ще раз",
  },
  ru: {
    answer: "Ваш ответ", seal: "В конверт ✉️", sealed: "Ваш ответ в конверте", count: (a, all) => `Ответили ${a} из ${all}`,
    open: "Открыть все", waiting: "Откроется, когда ответят все", opens: "конверт ещё не открыт", remind: "Напомнить", reminded: "Напомнили",
    next: "Следующий вопрос", other: "Другой вопрос", own: "Свой вопрос", set: "Задать", late: "Конверты уже открыты", elsewhere: "Вы ответили на другом телефоне",
    answered: (n) => `${n}: ответ в конверте`, nudge: (n) => `${n} ждёт вашего ответа`, reveal: "Все конверты открыты ✉️", fresh: "Новый вопрос — отвечайте вслепую", failed: "Не удалось записать — попробуйте ещё раз",
  },
  en: {
    answer: "Your answer", seal: "Seal it ✉️", sealed: "Your answer is sealed", count: (a, all) => `${a} of ${all} answered`,
    open: "Open them all", waiting: "Opens when everyone has answered", opens: "envelope still closed", remind: "Remind them", reminded: "Reminded",
    next: "Next question", other: "Another question", own: "Your own question", set: "Ask it", late: "The envelopes are already open", elsewhere: "You answered on another phone",
    answered: (n) => `${n} sealed an answer`, nudge: (n) => `${n} is waiting for your answer`, reveal: "All the envelopes are open ✉️", fresh: "A new question — answer blind", failed: "Couldn't save that — try again",
  },
};

const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const said = (words, l = language()) =>
  typeof words === "string" ? words : words?.[l] ?? words?.en ?? Object.values(words ?? {})[0] ?? "";
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const members = useRoomMembers();
  const now = useNow(60_000);
  const { mode } = useViewport();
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

  // Everyone seals, and every phone opens its own as soon as the whole room
  // has sealed — or someone says «open them all». A phone that is not on
  // screen opens when its owner next looks. The whole room is the people in
  // it, and only once the roster has answered: it can come after this phone's
  // own corner does, and a single phone opening too soon opens the round for
  // everyone, with someone still to answer.
  const allIn = (ids) => ids.length >= 2 && people.length > 0 && people.every((m) => ids.includes(m.userId));
  const envelope = useSealed(`a${round}`, {
    openWhen: (sealed) => state.reveal === round || allIn(sealed),
    latestOnly: true,
  });
  const { sealed, opened, mine } = envelope;

  const iSealed = sealed.includes(me);
  const revealed = Object.keys(opened).length > 0;
  const silent = people.filter((m) => !sealed.includes(m.userId));
  // Two envelopes open a round early, but a lone one in a room that never
  // answers would wait for ever: after an hour, on the host's clock, it opens too.
  const quiet = now !== undefined && now - (Number(state.at) || 0) >= WAIT_MS;

  const [draft, setDraft] = useState("");
  const [ownQuestion, setOwnQuestion] = useState("");
  const [nudged, setNudged] = useState(0);
  const [failed, setFailed] = useState(false);

  useChanged(revealed ? round : 0, (now) => {
    if (now) { sound("win"); haptic("success"); }
  });
  useChanged(round, () => {
    setDraft("");
    setFailed(false);
  });

  // A round's envelopes are only worth keeping while it is played: a post's
  // state is 16 KB. Each phone clears its own, the only ones it may touch.
  const own = isObject(state.by) && isObject(state.by[me]) ? state.by[me] : {};
  const stale = [
    ...Object.keys(isObject(own.sealed) ? own.sealed : {}).map((k) => ["sealed", k]),
    ...Object.keys(isObject(own.opened) ? own.opened : {}).map((k) => ["opened", k]),
  ].filter(([, k]) => k !== `a${round}`);
  useEffect(() => {
    if (stale.length === 0) return;
    apply({ batch: { ops: stale.slice(0, 40).map(([slot, k]) => ({ del: { path: Spiral.mine(slot, k) } })) } })?.catch?.(() => {});
  }, [round, stale.length]);

  const seal = async () => {
    const text = draft.trim().slice(0, MAX_TEXT);
    if (!text || iSealed || revealed) return;
    sound("pop");
    haptic("medium");
    const others = sealed.filter((id) => id !== me);
    const last = allIn([...sealed, me]);
    const line = every((w) => (last ? w.reveal : w.answered(first(me))));
    try {
      apply({ set: { path: "at", value: now ?? 0 } })?.catch?.(() => {});
      await envelope.seal(text, summary({ line, mention: last ? others : undefined }));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };

  const openAll = () => {
    sound("pick");
    haptic("medium");
    apply({ set: { path: "reveal", value: round } }, summary({ line: every((w) => w.reveal), mention: sealed.filter((id) => id !== me) }));
  };

  const remind = () => {
    setNudged(round);
    sound("tap");
    haptic("light");
    apply({ set: { path: "nudged", value: round } }, summary({ line: every((w) => w.nudge(first(me))), mention: silent.map((m) => m.userId) }));
  };

  const ask = (q, line) => {
    sound("pop");
    haptic("light");
    apply({ batch: { ops: [{ set: { path: "round", value: round + 1 } }, { set: { path: "q", value: q } }, { del: { path: "reveal" } }] } }, summary({ line }));
  };
  const next = () => ask((typeof asked === "number" ? asked : round) + 1 + Math.floor(Math.random() * 3), every((w) => w.fresh));
  const askOwn = () => {
    const text = ownQuestion.trim().slice(0, MAX_TEXT);
    if (!text) return;
    setOwnQuestion("");
    ask(text, text);
  };

  const faces = (
    <Row gap={6} style={{ flexWrap: "wrap", justifyContent: "center" }}>
      {people.slice(0, 8).map((m) => (
        <span key={m.userId} style={{ position: "relative", display: "inline-flex" }}>
          <Avatar name={m.displayName} userId={m.userId} src={m.avatarUrl} size={28} />
          {sealed.includes(m.userId) && <span aria-hidden="true" style={{ position: "absolute", right: -6, bottom: -5, fontSize: 12 }}>✉️</span>}
        </span>
      ))}
    </Row>
  );

  const results = sealed.map((id) => ({ id, text: opened[id] }));

  // Envelopes under the stars (§ 5.76): the question up top, an answer you
  // cannot take back, the room's faces filling up with envelopes, and then
  // everything at once.
  return (
    <Scene theme="night">
      <Stack>
        <Text variant="title">{question}</Text>
        {revealed ? (
          <>
            <Fill scroll>
              <List items={results} keyOf={(r) => r.id} separated max={3}>
                {(r) => (
                  <Row gap={8} style={{ padding: "3px 0" }}>
                    <Avatar name={nameOf(r.id)} userId={r.id} src={member(r.id)?.avatarUrl} size={28} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <Meta truncate>{first(r.id)}</Meta>
                      <Text variant="body" truncate={mode === "row"}>{r.text ?? `✉️ ${w.opens}`}</Text>
                    </div>
                  </Row>
                )}
              </List>
            </Fill>
            {!iSealed && <Meta truncate>{w.late}</Meta>}
            <Button onPress={next}>{w.next}</Button>
          </>
        ) : iSealed ? (
          <>
            <Fill>
              <Stack center gap={10}>
                <Text variant="body">{mine === undefined ? w.elsewhere : `${w.sealed}: «${mine}»`}</Text>
                {faces}
              </Stack>
            </Fill>
            <Meta truncate>{members && sealed.length >= 2 ? w.count(sealed.length, people.length) : w.waiting}</Meta>
            <Row gap={8}>
              {(sealed.length >= 2 || quiet) && <div style={{ flex: 1, display: "grid" }}><Button onPress={openAll}>{w.open}</Button></div>}
              {silent.length > 0 && <div style={{ flex: 1, display: "grid" }}><Button variant="secondary" disabled={nudged === round || state.nudged === round} onPress={remind}>{nudged === round || state.nudged === round ? w.reminded : w.remind}</Button></div>}
            </Row>
          </>
        ) : (
          <>
            <Fill>
              <Stack center gap={8}>
                <div aria-hidden="true" style={{ fontSize: "clamp(34px, 15cqmin, 72px)", lineHeight: 1 }}>✉️</div>
                {faces}
              </Stack>
            </Fill>
            <Meta truncate>{failed ? w.failed : members ? w.count(sealed.length, people.length) : w.waiting}</Meta>
            <div onKeyDown={(e) => { if (e.key === "Enter") seal(); }}>
              <Row gap={6}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Input value={draft} onChange={(v) => setDraft(v.slice(0, MAX_TEXT))} placeholder={w.answer} />
                </div>
                <Button onPress={seal} disabled={!draft.trim()}>{w.seal}</Button>
              </Row>
            </div>
            <Only in="expanded">
              {sealed.length === 0 && (
                <>
                  <Button variant="secondary" onPress={next}>{w.other}</Button>
                  <Row gap={6}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <Input value={ownQuestion} onChange={(v) => setOwnQuestion(v.slice(0, MAX_TEXT))} placeholder={w.own} />
                    </div>
                    <Button variant="secondary" onPress={askOwn} disabled={!ownQuestion.trim()}>{w.set}</Button>
                  </Row>
                </>
              )}
            </Only>
          </>
        )}
      </Stack>
    </Scene>
  );
}
