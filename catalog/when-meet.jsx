import { useState } from "react";
import { Spiral, useSharedState, useOwnState, useRoomMembers, useNow, useExpand, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Fill, Grid, Row, Text, Meta, Button, List, Avatar, Only } from "@spiral/ui";

// THE OWNER'S WORDS. The agent writes them from the owner's answer — what the
// meeting is, the days and the times — as plain strings in the owner's
// language: one language, as written, for every reader. Until then they are
// the catalogue's example, and an example speaks each viewer's language
// ({ uk, ru, en }, read through `said`, § 5.81). `days` is the owner's list,
// as ["2027-03-14", "2027-03-15"]; left null the example is the coming week.
// A slot's `short` is what fits a cell: "19:00", an emoji.
const PLAN = {
  title: { uk: "Коли зустрінемось?", ru: "Когда встретимся?", en: "When can we meet?" },
  days: null,
  slots: [
    { id: "morning", short: "🌅", label: { uk: "ранок", ru: "утро", en: "morning" } },
    { id: "day", short: "☀️", label: { uk: "день", ru: "день", en: "afternoon" } },
    { id: "evening", short: "🌙", label: { uk: "вечір", ru: "вечер", en: "evening" } },
  ],
};
const ROW_DAYS = 4; // what the chat's row has room for; the full view shows them all
const CELL = "clamp(40px, 10cqh, 60px)"; // a finger's width in a row, more where there is room

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    syncing: "Звіряємо годинник…", hint: "Торкніться часу, коли вам зручно", best: (d, n, all) => `Найкраще: ${d} · ${n} з ${all}`, allDays: "Усі дні", bestTimes: "Найкращий час",
    cell: (d, n, mine) => `${d}: вільні ${n}${mine ? ", і ви" : ""}`, silent: (n) => `Ще не відмітились: ${n}`, remind: "Нагадати", reminded: "Нагадали",
    marked: (who) => `${who} відмітив свій час`, nudge: (who) => `${who} чекає, коли ви відмітите свій час`, all: (d) => `Усім зручно: ${d} 🎉`,
  },
  ru: {
    syncing: "Сверяем часы…", hint: "Коснитесь времени, когда вам удобно", best: (d, n, all) => `Лучше всего: ${d} · ${n} из ${all}`, allDays: "Все дни", bestTimes: "Лучшее время",
    cell: (d, n, mine) => `${d}: свободны ${n}${mine ? ", и вы" : ""}`, silent: (n) => `Ещё не отметились: ${n}`, remind: "Напомнить", reminded: "Напомнили",
    marked: (who) => `${who} отметил своё время`, nudge: (who) => `${who} ждёт, когда вы отметите своё время`, all: (d) => `Всем удобно: ${d} 🎉`,
  },
  en: {
    syncing: "Checking the clock…", hint: "Tap the times that suit you", best: (d, n, all) => `Best so far: ${d} · ${n} of ${all}`, allDays: "All days", bestTimes: "Best times",
    cell: (d, n, mine) => `${d}: ${n} free${mine ? ", you too" : ""}`, silent: (n) => `Not marked yet: ${n}`, remind: "Remind them", reminded: "Reminded",
    marked: (who) => `${who} marked their times`, nudge: (who) => `${who} is waiting for your times`, all: (d) => `Everyone can make ${d} 🎉`,
  },
};

const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const said = (words, l = language()) =>
  typeof words === "string" ? words : words?.[l] ?? words?.en ?? Object.values(words ?? {})[0] ?? "";
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w, l)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
// Noon: a day written as a date is that day on every phone, whatever its zone.
const dateOf = (day) => new Date(`${day}T12:00:00`);
const comingWeek = (now) =>
  Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() + i + 1);
    return iso(d);
  });

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const [own, setOwn] = useOwnState();
  const members = useRoomMembers();
  const now = useNow(3600000);
  const expand = useExpand();
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const people = members ?? [];
  const member = (id) => people.find((m) => m.userId === id);
  const nameOf = (id) => member(id)?.displayName ?? id.replace(/^@/, "").split(":")[0];

  const days = PLAN.days ?? (now ? comingWeek(now) : []);
  const weekday = (day, l = WORDS[language()] ? language() : "en") => dateOf(day).toLocaleDateString(l, { weekday: "short" });
  const dayOfMonth = (day) => dateOf(day).getDate();
  const nameOfCell = (day, slot, l = WORDS[language()] ? language() : "en") => `${weekday(day, l)} ${dayOfMonth(day)}, ${said(slot.label, l)}`;
  const key = (day, slot) => `${day}|${slot.id}`;

  // Each person's marks are their own slice: nobody's tap can touch anyone
  // else's, and the heat map is only those slices added up.
  const marks = Object.entries(isObject(state.by) ? state.by : {})
    .filter(([, slice]) => isObject(slice) && Array.isArray(slice.free))
    .map(([id, slice]) => ({ id, free: slice.free }));
  const mine = Array.isArray(own.free) ? own.free : [];
  const whoFree = (k) => marks.filter((m) => m.free.includes(k)).map((m) => m.id);
  const total = Math.max(people.length, marks.length, 1);

  const cells = days.flatMap((day) => PLAN.slots.map((slot) => ({ day, slot, k: key(day, slot), n: whoFree(key(day, slot)).length })));
  const ranked = cells.filter((c) => c.n > 0).sort((a, b) => b.n - a.n || (a.k < b.k ? -1 : 1));
  const best = ranked[0];
  const silent = people.filter((m) => !marks.some((x) => x.id === m.userId));
  const together = best !== undefined && people.length > 1 && best.n >= people.length;

  useChanged(together ? best.k : "", (k) => {
    if (k) { sound("win"); haptic("success"); }
  });

  const toggle = (k) => {
    const next = mine.includes(k) ? mine.filter((x) => x !== k) : [...mine, k];
    sound("tap");
    haptic("light");
    const who = nameOf(me).split(" ")[0];
    // The card hears of a person once, not of every cell they touch; and of
    // the moment a time suits the whole room.
    const cell = cells.find((c) => c.k === k);
    const all = cell && !mine.includes(k) && people.length > 1 && whoFree(k).length + 1 >= people.length;
    const said_ = all ? summary({ line: every((w, l) => w.all(nameOfCell(cell.day, cell.slot, l))) })
      : Array.isArray(own.free) ? undefined
      : summary({ line: every((w) => w.marked(who)) });
    setOwn("free", next, said_)?.catch?.(() => {});
  };

  const [nudged, setNudged] = useState(false);
  const remind = () => {
    setNudged(true);
    sound("tap");
    haptic("light");
    const who = nameOf(me).split(" ")[0];
    apply({ set: { path: "reminded", value: true } }, summary({ line: every((w) => w.nudge(who)), mention: silent.map((m) => m.userId) }));
  };

  // The heat: the scene's brass, as strong as the share of the room that is
  // free. The ink turns dark where the brass is strong.
  const cell = (day, slot) => {
    const k = key(day, slot);
    const n = whoFree(k).length;
    const heat = Math.round((n / total) * 100);
    const on = mine.includes(k);
    return (
      <div
        key={k}
        role="button"
        aria-pressed={on}
        aria-label={w.cell(nameOfCell(day, slot), n, on)}
        onClick={() => toggle(k)}
        style={{
          height: CELL, minWidth: 40, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer",
          background: n ? `color-mix(in srgb, var(--s-accent) ${Math.max(heat, 30)}%, #2b1b12)` : "var(--s-control)",
          boxShadow: on ? "inset 0 0 0 2px #ffffff" : "inset 0 0 0 1px var(--s-line)",
          color: heat > 45 ? "#2b1b12" : "var(--s-fg)", fontWeight: 700, fontVariantNumeric: "tabular-nums",
        }}
      >
        {n || ""}
      </div>
    );
  };
  const head = (day) => (
    <div key={day} style={{ height: CELL, display: "flex", flexDirection: "column", justifyContent: "center", lineHeight: 1.1 }}>
      <Text variant="caption" align="center" style={{ fontSize: 12 }}>{weekday(day)}</Text>
      <Text variant="caption" align="center" style={{ fontSize: 12, fontWeight: 700 }}>{dayOfMonth(day)}</Text>
    </div>
  );
  const inRow = (day, i, node) => (i < ROW_DAYS ? node : <Only key={day} in="expanded">{node}</Only>);

  // A calendar on a walnut desk (§ 5.76): the week in brass, warmer where
  // more people are free, the viewer's own times ringed.
  return (
    <Scene theme="board">
      <Stack>
        <Text variant="title" truncate>{said(PLAN.title)}</Text>
        {days.length === 0 ? <Fill><Text variant="body">{w.syncing}</Text></Fill> : (
          <Grid cols={Math.min(days.length, ROW_DAYS) + 1} expandedCols={days.length + 1}>
            <div />
            {days.map((day, i) => inRow(day, i, head(day)))}
            {PLAN.slots.flatMap((slot) => [
              <div key={slot.id} aria-hidden="true" style={{ display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13 }}>{slot.short}</div>,
              ...days.map((day, i) => inRow(`${day}|${slot.id}`, i, cell(day, slot))),
            ])}
          </Grid>
        )}
        <Meta truncate>{best ? w.best(nameOfCell(best.day, best.slot), best.n, total) : w.hint}</Meta>
        <Only in="row">
          <Row between>
            <Meta truncate>{silent.length ? w.silent(silent.length) : ""}</Meta>
            {days.length > ROW_DAYS && <Button variant="secondary" onPress={() => expand()}>{w.allDays}</Button>}
          </Row>
        </Only>
        <Only in="expanded">
          {ranked.length > 0 && <Text variant="caption">{w.bestTimes}</Text>}
          <Fill scroll>
            <List items={ranked.slice(0, 5)} keyOf={(c) => c.k} separated>
              {(c) => (
                <Row between>
                  <Text variant="body" truncate>{nameOfCell(c.day, c.slot)}</Text>
                  <Row gap={3} style={{ flex: "none" }}>
                    {whoFree(c.k).slice(0, 5).map((id) => <Avatar key={id} name={nameOf(id)} userId={id} src={member(id)?.avatarUrl} size={24} />)}
                  </Row>
                </Row>
              )}
            </List>
          </Fill>
          {silent.length > 0 && Array.isArray(own.free) && (
            <Row between>
              <Meta truncate>{w.silent(silent.length)}</Meta>
              <Button variant="secondary" disabled={nudged} onPress={remind}>{nudged ? w.reminded : w.remind}</Button>
            </Row>
          )}
        </Only>
      </Stack>
    </Scene>
  );
}
