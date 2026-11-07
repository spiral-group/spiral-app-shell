import { useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Fill, Row, Text, Meta, Hero, Button, Choice, List, Avatar, Only } from "@spiral/ui";

// THE OWNER'S WORDS. The agent writes them from the owner's answer — what the
// chore is, and how many days a turn lasts — as plain strings in the owner's
// language: one language, as written, for every reader. Until then they are
// the catalogue's example, and an example speaks each viewer's language
// ({ uk, ru, en }, read through `said`, § 5.81).
const CHORE = {
  name: { uk: "винести сміття", ru: "вынести мусор", en: "take out the bins" },
  days: 2,
};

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
    title: (c) => `Чия черга: ${c}`, yours: "Твоя черга!", done: "Зроблено ✓", skip: "Пропустити", remind: "Нагадати", reminded: "Нагадали", loading: "Завантаження…", nobody: "У черзі нікого — додайте людей",
    next: (n) => `Далі: ${n}`, last: (n, ago) => `Востаннє ${n} ${ago}`, late: (n) => `Чекає вже ${n} ${slavic(n, "день", "дні", "днів")}`, ago: (d) => (d === 0 ? "сьогодні" : d === 1 ? "вчора" : `${d} ${slavic(d, "день", "дні", "днів")} тому`),
    did: (who, c, next) => `${who}: ${c} ✓ Далі ${next}`, passed: (who, next) => `${who} пропускає · далі ${next}`, poke: (c) => `Твоя черга: ${c}`, inRota: "Хто в черзі", times: (n) => `${n} ×`,
  },
  ru: {
    title: (c) => `Чья очередь: ${c}`, yours: "Твоя очередь!", done: "Сделано ✓", skip: "Пропустить", remind: "Напомнить", reminded: "Напомнили", loading: "Загрузка…", nobody: "В очереди никого — добавьте людей",
    next: (n) => `Дальше: ${n}`, last: (n, ago) => `В последний раз ${n} ${ago}`, late: (n) => `Ждёт уже ${n} ${slavic(n, "день", "дня", "дней")}`, ago: (d) => (d === 0 ? "сегодня" : d === 1 ? "вчера" : `${d} ${slavic(d, "день", "дня", "дней")} назад`),
    did: (who, c, next) => `${who}: ${c} ✓ Дальше ${next}`, passed: (who, next) => `${who} пропускает · дальше ${next}`, poke: (c) => `Твоя очередь: ${c}`, inRota: "Кто в очереди", times: (n) => `${n} ×`,
  },
  en: {
    title: (c) => `Whose turn to ${c}`, yours: "Your turn!", done: "Done ✓", skip: "Skip", remind: "Remind", reminded: "Reminded", loading: "Loading…", nobody: "Nobody on the rota — add people",
    next: (n) => `Next: ${n}`, last: (n, ago) => `Last: ${n}, ${ago}`, late: (n) => `Waiting for ${n} ${n === 1 ? "day" : "days"}`, ago: (d) => (d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`),
    did: (who, c, next) => `${who}: ${c} ✓ Next up: ${next}`, passed: (who, next) => `${who} skipped · next up: ${next}`, poke: (c) => `Your turn to ${c}`, inRota: "On the rota", times: (n) => `${n} ×`,
  },
};

const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const said = (words, l = language()) =>
  typeof words === "string" ? words : words?.[l] ?? words?.en ?? Object.values(words ?? {})[0] ?? "";
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w, l)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const members = useRoomMembers();
  const now = useNow(60000);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const people = members ?? [];
  const firstOf = (id) => (people.find((m) => m.userId === id)?.displayName ?? id?.replace(/^@/, "").split(":")[0] ?? "—").split(" ")[0];

  // The room's own order, by user ID on every phone (`parseMembers`): the turn
  // is whoever comes after the last one it passed from, so someone joining or
  // leaving moves nobody else's place. An ID keeps its place in that order
  // with its owner off the rota or out of the room, so the turn does too.
  const away = isObject(state.away) ? state.away : {};
  const rota = people.filter((m) => !away[m.userId]);
  const after = (id) => rota.find((m) => m.userId > id) ?? rota[0];
  const current = typeof state.after === "string" ? after(state.after) : rota[0];
  const next = current ? after(current.userId) : undefined;
  const mine = current?.userId === me;

  const doneAt = Number(state.doneAt) || 0;
  const dayOf = (t) => new Date(t).setHours(0, 0, 0, 0);
  const since = doneAt && now ? Math.max(0, Math.round((dayOf(now) - dayOf(doneAt)) / 86400000)) : null;
  const late = since !== null && since > CHORE.days ? since - CHORE.days : 0;

  const counts = isObject(state.count) ? state.count : {};

  const [nudged, setNudged] = useState("");
  // Whoever is up hears it land, wherever they pressed from.
  const [passed, setPassed] = useState(false);
  useChanged(current?.userId ?? "", (id, before) => {
    if (!before) return;
    setPassed(true);
    if (id === me) { sound("pop"); haptic("medium"); }
  });

  const pass = (ops, line) => {
    apply({ batch: { ops: [{ set: { path: "after", value: current.userId } }, ...ops] } }, summary({ line, mention: next.userId === me ? undefined : next.userId }));
    setNudged("");
  };
  // Anyone may press it for whoever did the job: a rota is kept by the room.
  // The count is written as a number, not added to: two people pressing at
  // once land on the same one, as they do on the same `after`.
  const done = async () => {
    if (!current) return;
    sound("win");
    haptic("success");
    const at = await Spiral.time.now();
    pass(
      [{ set: { path: "doneAt", value: at } }, { set: { path: "doneBy", value: current.userId } }, { set: { path: ["count", current.userId], value: (Number(counts[current.userId]) || 0) + 1 } }],
      every((w, l) => w.did(firstOf(current.userId), said(CHORE.name, l), firstOf(next.userId))),
    );
  };
  const skip = () => {
    if (!current) return;
    sound("tap");
    haptic("light");
    pass([], every((w) => w.passed(firstOf(current.userId), firstOf(next.userId))));
  };
  const remind = () => {
    setNudged(current.userId);
    sound("tap");
    haptic("light");
    apply({ set: { path: "reminded", value: current.userId } }, summary({ line: every((w, l) => w.poke(said(CHORE.name, l))), mention: current.userId }));
  };
  const setOnRota = (m, on) => {
    sound("tap");
    haptic("light");
    apply(on ? { del: { path: ["away", m.userId] } } : { set: { path: ["away", m.userId], value: true } });
  };

  const footer = [
    late ? w.late(late) : null,
    next && next.userId !== current?.userId ? w.next(firstOf(next.userId)) : null,
    since !== null && state.doneBy ? w.last(firstOf(state.doneBy), w.ago(since)) : null,
  ].filter(Boolean).join(" · ");

  // A notice on the kitchen wall (§ 5.76): the name in condensed capitals,
  // big enough to read from the door, and one black button.
  return (
    <Scene theme="poster">
      <Stack>
        <Text variant="title" truncate>{w.title(said(CHORE.name))}</Text>
        <Fill>
          {!members ? <Text variant="body" align="center">{w.loading}</Text>
            : !current ? <Text variant="body" align="center">{w.nobody}</Text>
            : (
              <div key={current.userId} className={passed ? "s-rise" : undefined} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, minWidth: 0 }}>
                <Avatar name={current.displayName} userId={current.userId} src={current.avatarUrl} size={56} />
                <Hero className="s-truncate" style={{ maxWidth: "100%" }}>{mine ? w.yours : firstOf(current.userId)}</Hero>
              </div>
            )}
        </Fill>
        {current && (
          <Row gap={8}>
            <div style={{ flex: 1, minWidth: 0, display: "grid" }}><Button onPress={done}>{w.done}</Button></div>
            {rota.length > 1 && <Button variant="secondary" onPress={skip}>{w.skip}</Button>}
          </Row>
        )}
        <Meta truncate>{footer || " "}</Meta>
        <Only in="expanded">
          {current && !mine && (
            <Button variant="secondary" disabled={nudged === current.userId} onPress={remind}>{nudged === current.userId ? w.reminded : w.remind}</Button>
          )}
          <Text variant="caption">{w.inRota}</Text>
          <Fill scroll>
            <List items={people} keyOf={(m) => m.userId}>
              {(m) => (
                <Choice
                  label={m.displayName}
                  picked={!away[m.userId]}
                  detail={w.times(Number(counts[m.userId]) || 0)}
                  onPress={() => setOnRota(m, Boolean(away[m.userId]))}
                />
              )}
            </List>
          </Fill>
        </Only>
      </Stack>
    </Scene>
  );
}
