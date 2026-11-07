import { useState } from "react";
import { Spiral, useSharedState, useOwnState, useRoomMembers, useNow, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Fill, Grid, Row, Text, Meta, Button, Choice, List, Avatar, Only } from "@spiral/ui";

// THE OWNER'S WORDS. The agent writes them from the owner's answer — what it
// is, where, and when (local time of the phone reading it) — as plain strings
// in the owner's language: one language, as written, for every reader. Until
// then they are the catalogue's example, and an example speaks each viewer's
// language ({ uk, ru, en }, read through `said`, § 5.81). `at` is the owner's
// date, as "2027-03-14T19:00:00"; left null the example is next Saturday.
const EVENT = {
  name: { uk: "Вечеря в суботу", ru: "Ужин в субботу", en: "Saturday dinner" },
  place: { uk: "У нас удома", ru: "У нас дома", en: "At ours" },
  at: null,
  emoji: "🍝",
};

const ANSWERS = ["yes", "maybe", "no"];
const MARK = { yes: "✅", maybe: "🤔", no: "❌" };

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
    answer: { yes: "Іду", maybe: "Можливо", no: "Не зможу" }, syncing: "Звіряємо годинник…", today: "Сьогодні!", passed: "Уже минуло",
    in: (n) => `Через ${n} ${slavic(n, "день", "дні", "днів")}`, tomorrow: "Завтра", silent: (n) => `Мовчать: ${n}`, all: "Відповіли всі", remind: "Нагадати", reminded: "Нагадали",
    line: (who, a, event, n) => `${who}: ${a} · ${event} · ідуть ${n}`, nudge: (who, event) => `${who} питає: ${event} — ви будете?`,
  },
  ru: {
    answer: { yes: "Иду", maybe: "Возможно", no: "Не смогу" }, syncing: "Сверяем часы…", today: "Сегодня!", passed: "Уже прошло",
    in: (n) => `Через ${n} ${slavic(n, "день", "дня", "дней")}`, tomorrow: "Завтра", silent: (n) => `Молчат: ${n}`, all: "Ответили все", remind: "Напомнить", reminded: "Напомнили",
    line: (who, a, event, n) => `${who}: ${a} · ${event} · идут ${n}`, nudge: (who, event) => `${who} спрашивает: ${event} — вы будете?`,
  },
  en: {
    answer: { yes: "Going", maybe: "Maybe", no: "Can't" }, syncing: "Checking the clock…", today: "Today!", passed: "Already over",
    in: (n) => `In ${n} ${n === 1 ? "day" : "days"}`, tomorrow: "Tomorrow", silent: (n) => `No answer: ${n}`, all: "Everyone answered", remind: "Remind them", reminded: "Reminded",
    line: (who, a, event, n) => `${who}: ${a} · ${event} · going ${n}`, nudge: (who, event) => `${who} asks: ${event} — are you coming?`,
  },
};

const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const said = (words, l = language()) =>
  typeof words === "string" ? words : words?.[l] ?? words?.en ?? Object.values(words ?? {})[0] ?? "";
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w, l)]));

// The example's date: the next Saturday evening, from the host's clock.
const nextSaturday = (now) => {
  const d = new Date(now);
  d.setDate(d.getDate() + (((6 - d.getDay()) + 7) % 7 || 7));
  d.setHours(19, 0, 0, 0);
  return d;
};

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const [own, setOwn] = useOwnState();
  const members = useRoomMembers();
  const now = useNow(60000);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const people = members ?? [];
  const member = (id) => people.find((m) => m.userId === id);
  const nameOf = (id) => member(id)?.displayName ?? id.replace(/^@/, "").split(":")[0];

  const at = EVENT.at ? new Date(EVENT.at) : now ? nextSaturday(now) : null;
  const days = at && now ? Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86400000) : null;
  const over = at && now ? now > at.getTime() + 6 * 3600000 : false;
  const when = at ? at.toLocaleString(WORDS[language()] ? language() : "en", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : w.syncing;
  const away = days === null ? "" : over ? w.passed : days <= 0 ? w.today : days === 1 ? w.tomorrow : w.in(days);

  // By user id: the host's own order differs from phone to phone (§ 5.80).
  const replies = Object.entries(state.by ?? {})
    .filter(([, slice]) => ANSWERS.includes(slice?.rsvp))
    .map(([id, slice]) => ({ id, answer: slice.rsvp }))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const of = (answer) => replies.filter((r) => r.answer === answer);
  const silent = people.filter((m) => !replies.some((r) => r.id === m.userId));
  const going = of("yes");

  const [nudged, setNudged] = useState(false);
  const [popped, setPopped] = useState(null);
  useChanged(own.rsvp ?? "", (now) => setPopped(now || null));

  const reply = (answer) => {
    if (own.rsvp === answer || over || !at) return;
    sound(answer === "yes" ? "pick" : "tap");
    haptic(answer === "yes" ? "success" : "light");
    const others = going.filter((r) => r.id !== me).length;
    const n = others + (answer === "yes" ? 1 : 0);
    const who = nameOf(me).split(" ")[0];
    // `countdownTo` rides with the line: the card counts down by itself while
    // the post is not running (§ 5.79).
    setOwn("rsvp", answer, summary({ line: every((w, l) => w.line(who, w.answer[answer], said(EVENT.name, l), n)), countdownTo: at }))?.catch?.(() => {});
  };

  // Whoever has answered may ask the ones who have not: by name, once.
  const remind = () => {
    setNudged(true);
    sound("tap");
    haptic("light");
    const who = nameOf(me).split(" ")[0];
    apply({ set: { path: "reminded", value: true } }, summary({ line: every((w, l) => w.nudge(who, said(EVENT.name, l))), mention: silent.map((m) => m.userId) }));
  };

  const faces = (list) => (
    <Row gap={4}>
      {list.slice(0, 6).map((r) => <Avatar key={r.id} name={nameOf(r.id)} userId={r.id} src={member(r.id)?.avatarUrl} size={26} />)}
      {list.length > 6 && <Meta>+{list.length - 6}</Meta>}
    </Row>
  );

  // An invitation on a clear day (§ 5.76): what, when and where, three
  // answers on the scene's glass, and the faces of whoever is coming.
  return (
    <Scene theme="sky">
      <Stack>
        <div>
          <Text variant="title" truncate>{said(EVENT.name)} {EVENT.emoji}</Text>
          <Text variant="caption" truncate>{when}</Text>
          <Text variant="caption" truncate>{said(EVENT.place)}{away ? ` · ${away}` : ""}</Text>
        </div>
        <Grid cols={3}>
          {ANSWERS.map((a) => (
            <Choice
              key={a}
              onPress={() => reply(a)}
              picked={own.rsvp === a}
              disabled={over}
              label={
                <span className={popped === a ? "s-pop" : undefined} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, width: "100%" }}>
                  <span style={{ fontSize: 22, lineHeight: 1 }}>{MARK[a]}</span>
                  <span style={{ fontSize: "0.87em" }}>{w.answer[a]}</span>
                  <span style={{ fontSize: "0.87em", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{of(a).length}</span>
                </span>
              }
            />
          ))}
        </Grid>
        <Only in="row">
          <Fill>{going.length > 0 && faces(going)}</Fill>
        </Only>
        <Only in="expanded">
          <Fill scroll>
            <List items={replies} keyOf={(r) => r.id} separated>
              {(r) => (
                <Row between>
                  <Row style={{ flex: 1, minWidth: 0 }}>
                    <Avatar name={nameOf(r.id)} userId={r.id} src={member(r.id)?.avatarUrl} size={28} />
                    <Text variant="body" truncate>{nameOf(r.id)}</Text>
                  </Row>
                  <Text variant="body" style={{ flex: "none" }}>{MARK[r.answer]} {w.answer[r.answer]}</Text>
                </Row>
              )}
            </List>
          </Fill>
        </Only>
        <Row between>
          <Meta truncate>{!members ? "" : silent.length ? w.silent(silent.length) : w.all}</Meta>
          {own.rsvp && silent.length > 0 && !over && (
            <Button variant="secondary" disabled={nudged} onPress={remind}>{nudged ? w.reminded : w.remind}</Button>
          )}
        </Row>
      </Stack>
    </Scene>
  );
}
