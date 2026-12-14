import { useRef, useState } from "react";
import { Spiral, useSharedState, useOwnState, useRoomMembers, useNow, useExpand, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Fill, Row, Text, Meta, Button, List, Avatar, Only } from "@spiral/ui";
import { burst } from "@spiral/play";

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

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    failed: "Не вдалося записати — спробуйте ще раз",
    syncing: "Звіряємо годинник…", hint: "Торкніться часу, коли вам зручно", best: (d, n, all) => `Найкраще: ${d} · ${n} з ${all}`, allDays: "Усі дні", bestTimes: "Найкращий час",
    cell: (d, n, mine) => `${d}: вільні ${n}${mine ? ", і ви" : ""}`, silent: (n) => `Ще не відмітились: ${n}`, remind: "Нагадати", reminded: "Нагадали",
    marked: "час відмічено", nudge: "відмітьте свій час, будь ласка", all: (d) => `Усім зручно: ${d} 🎉`,
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    syncing: "Сверяем часы…", hint: "Коснитесь времени, когда вам удобно", best: (d, n, all) => `Лучше всего: ${d} · ${n} из ${all}`, allDays: "Все дни", bestTimes: "Лучшее время",
    cell: (d, n, mine) => `${d}: свободны ${n}${mine ? ", и вы" : ""}`, silent: (n) => `Ещё не отметились: ${n}`, remind: "Напомнить", reminded: "Напомнили",
    marked: "время отмечено", nudge: "отметьте своё время, пожалуйста", all: (d) => `Всем удобно: ${d} 🎉`,
  },
  en: {
    failed: "Couldn't save that — try again",
    syncing: "Checking the clock…", hint: "Tap the times that suit you", best: (d, n, all) => `Best so far: ${d} · ${n} of ${all}`, allDays: "All days", bestTimes: "Best times",
    cell: (d, n, mine) => `${d}: ${n} free${mine ? ", you too" : ""}`, silent: (n) => `Not marked yet: ${n}`, remind: "Remind them", reminded: "Reminded",
    marked: "marked free times", nudge: "please mark your times", all: (d) => `Everyone can make ${d} 🎉`,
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

const CSS = `
.wm{--wm-ink:#2B2350;--wm-red:#C42235}
.wm-title{color:var(--wm-ink)!important;font-family:ui-rounded,-apple-system,system-ui,sans-serif!important;font-weight:800!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wm-grid{position:relative;display:flex;flex-direction:column;gap:clamp(4px,1.6cqi,7px);flex:1 1 0;min-height:0;max-height:clamp(150px,70cqh,420px)}
.wm-row{display:flex;gap:clamp(4px,1.6cqi,7px);flex:1 1 0;min-height:30px}
.wm-row.wm-heads{flex:none;min-height:0}
.wm-row > .wm-day,.wm-row > .wm-cell,.wm-row > .s-only > .wm-day,.wm-row > .s-only > .wm-cell{flex:1 1 0;min-width:0}
html[data-spiral-viewport="expanded"] .wm-grid{flex:0 0 auto;max-height:none}
html[data-spiral-viewport="expanded"] .wm-row:not(.wm-heads){flex:0 0 52px}
.wm-day{display:flex;flex-direction:column;align-items:center;border-radius:9px;overflow:hidden;background:#fff;box-shadow:0 2px 6px rgb(43 35 80 / .12);line-height:1.05}
.wm-day b{align-self:stretch;text-align:center;padding:2px 0;background:var(--wm-red);color:#fff;font-size:clamp(11px,3.4cqi,13px);font-weight:800;text-transform:uppercase;letter-spacing:.04em}
.wm-day span{padding:2px 0 3px;color:var(--wm-ink);font-weight:800;font-size:clamp(15px,5.2cqi,20px);font-variant-numeric:tabular-nums}
.wm-slot{flex:none;width:clamp(24px,8cqi,40px);display:flex;align-items:center;justify-content:center;font-size:clamp(12px,4cqi,15px);font-weight:700;color:var(--wm-ink)}
.wm-cell{position:relative;display:flex;align-items:center;justify-content:center;min-width:0;min-height:30px;border-radius:10px;cursor:pointer;background:rgb(255 255 255 / .55);box-shadow:inset 0 0 0 1.5px rgb(43 35 80 / .12);color:var(--wm-ink);font-weight:800;font-variant-numeric:tabular-nums;transition:background .45s var(--s-ease-out),box-shadow .2s,transform .15s var(--s-ease-out);-webkit-tap-highlight-color:transparent}
.wm-cell:active{transform:scale(.92)}
.wm-cell.warm{background:color-mix(in srgb,#FF6B3D var(--heat),#FFE7D6);box-shadow:inset 0 0 0 1.5px rgb(255 107 61 / .35)}
.wm-cell.on{box-shadow:inset 0 0 0 2.5px var(--wm-ink)}
.wm-cell.best{box-shadow:inset 0 0 0 2.5px var(--wm-ink),0 0 0 3px rgb(255 196 61 / .9),0 4px 12px rgb(255 107 61 / .45)}
.wm-cell.best:not(.on){box-shadow:0 0 0 3px rgb(255 196 61 / .9),0 4px 12px rgb(255 107 61 / .45)}
.wm-n{font-size:clamp(13px,4.4cqi,17px)}
.wm-n.pop{animation:wm-pop .45s var(--s-ease-pop)}
.wm-tick{position:absolute;right:3px;top:3px;width:7px;height:7px;border-radius:50%;background:var(--wm-ink);animation:wm-pop .4s var(--s-ease-pop)}
.wm-best{min-height:18px;font-size:clamp(11px,3.7cqi,14px);font-weight:600;color:#5A4F86;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wm-best.has{color:var(--wm-ink);font-weight:800}
.wm .s-meta{color:#5A4F86!important}
.wm .s-only > .wm-foot{padding-right:0!important}
.wm-cap{color:#5A4F86!important}
.wm .s-button--secondary{min-height:40px;background:#fff;color:var(--wm-ink);box-shadow:0 2px 6px rgb(43 35 80 / .14)}
@keyframes wm-pop{0%{transform:scale(.4);opacity:0}60%{transform:scale(1.2);opacity:1}100%{transform:scale(1)}}
`;

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const [own, setOwn] = useOwnState();
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };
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

  // The time that suits the whole room: confetti from its cell.
  const grid = useRef(null);
  useChanged(together ? best.k : "", (k) => {
    if (!k) return;
    sound("win");
    haptic("success");
    const host = grid.current?.getBoundingClientRect();
    const at = grid.current?.querySelector(".wm-cell.best")?.getBoundingClientRect();
    burst(grid.current, { from: host && at ? [(at.left + at.width / 2 - host.left) / host.width, (at.top + at.height / 2 - host.top) / host.height] : [0.5, 0.5], count: 26 });
  });

  // The cell this phone just touched: its number pops.
  const [popped, setPopped] = useState(null);
  const toggle = (k) => {
    setPopped(k);
    const next = mine.includes(k) ? mine.filter((x) => x !== k) : [...mine, k];
    sound("tap");
    haptic("light");
    // The card hears of a person once, not of every cell they touch; and of
    // the moment a time suits the whole room.
    const cell = cells.find((c) => c.k === k);
    const all = cell && !mine.includes(k) && people.length > 1 && whoFree(k).length + 1 >= people.length;
    const said_ = all ? summary({ line: every((w, l) => w.all(nameOfCell(cell.day, cell.slot, l))) })
      : Array.isArray(own.free) ? undefined
      : summary({ line: every((w) => w.marked) });
    wrote(setOwn("free", next, said_));
  };

  const [nudged, setNudged] = useState(false);
  const remind = () => {
    setNudged(true);
    sound("tap");
    haptic("light");
    // Refused, nobody was reminded: the button comes back.
    Promise.resolve(wrote(apply({ set: { path: "reminded", value: true } }, summary({ line: every((w) => w.nudge), mention: silent.map((m) => m.userId) })))).catch(() => setNudged(false));
  };

  // The heat: a sunrise, from pale peach where one person is free to coral
  // where the whole room is; the viewer's own times ringed in ink.
  const cell = (day, slot) => {
    const k = key(day, slot);
    const n = whoFree(k).length;
    const heat = n / total;
    const on = mine.includes(k);
    const top = best !== undefined && best.k === k;
    return (
      <div
        key={k}
        role="button"
        aria-pressed={on}
        aria-label={w.cell(nameOfCell(day, slot), n, on)}
        onClick={() => toggle(k)}
        className={`wm-cell${on ? " on" : ""}${top ? " best" : ""}${n ? " warm" : ""}`}
        style={{ "--heat": `${Math.round(25 + heat * 75)}%` }}
      >
        <span key={`${k}:${n}:${on}`} className={`wm-n${popped === k ? " pop" : ""}`}>{n || ""}</span>
        {on && <i className="wm-tick" aria-hidden="true" />}
      </div>
    );
  };
  const head = (day) => (
    <div key={day} className="wm-day">
      <b>{weekday(day)}</b>
      <span>{dayOfMonth(day)}</span>
    </div>
  );
  const inRow = (day, i, node) => (i < ROW_DAYS ? node : <Only key={day} in="expanded">{node}</Only>);

  // A wall calendar at sunrise: a tear-off sheet for every day, three times
  // under each, warmer where more of the room is free.
  return (
    <Scene theme="sky" bg="linear-gradient(170deg, #E9E4FF 0%, #FFE9DC 70%, #FFD9C2 100%)" className="wm">
      <style>{CSS}</style>
      <Stack gap={8}>
        <Text variant="title" className="wm-title">{said(PLAN.title)}</Text>
        {days.length === 0 ? <Fill><Text variant="body">{w.syncing}</Text></Fill> : (
          <div className="wm-grid" ref={grid}>
            <div className="wm-row wm-heads">
              <div className="wm-slot" />
              {days.map((day, i) => inRow(day, i, head(day)))}
            </div>
            {PLAN.slots.map((slot) => (
              <div key={slot.id} className="wm-row">
                <div aria-hidden="true" className="wm-slot">{slot.short}</div>
                {days.map((day, i) => inRow(`${day}|${slot.id}`, i, cell(day, slot)))}
              </div>
            ))}
          </div>
        )}
        <div className={`wm-best${best && !failed ? " has" : ""}`}>{failed ? w.failed : best ? w.best(nameOfCell(best.day, best.slot), best.n, total) : w.hint}</div>
        <Only in="row">
          <Row between align="center" className="wm-foot">
            <Meta truncate>{silent.length ? w.silent(silent.length) : ""}</Meta>
            {days.length > ROW_DAYS && <Button variant="secondary" onPress={() => expand()}>{w.allDays}</Button>}
          </Row>
        </Only>
        <Only in="expanded">
          {ranked.length > 0 && <Text variant="caption" className="wm-cap">{w.bestTimes}</Text>}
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
            <Row between align="center">
              <Meta truncate>{w.silent(silent.length)}</Meta>
              <Button variant="secondary" disabled={nudged} onPress={remind}>{nudged ? w.reminded : w.remind}</Button>
            </Row>
          )}
        </Only>
      </Stack>
    </Scene>
  );
}
