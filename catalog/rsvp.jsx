import { useRef, useState } from "react";
import { Spiral, useSharedState, useOwnState, useRoomMembers, useNow, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Fill, Row, Text, Meta, Button, Choice, List, Avatar, Only } from "@spiral/ui";
import { burst } from "@spiral/play";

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
// Each answer's own mark, drawn: a tick, a question, a cross.
const TINT = { yes: "#16A34A", maybe: "#F59E0B", no: "#E11D48" };
const Mark = ({ answer }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" style={{ width: "100%", height: "100%", display: "block" }}>
    <circle cx="12" cy="12" r="11" fill={TINT[answer]} />
    {answer === "yes" && <path d="M7 12.5 l3.2 3.2 L17 8.8" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />}
    {answer === "maybe" && <><path d="M9.2 9.4 a2.9 2.9 0 1 1 4.2 2.6 c-1 .5 -1.4 1.1 -1.4 2.2" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" /><circle cx="12" cy="17.4" r="1.4" fill="#fff" /></>}
    {answer === "no" && <path d="M8.2 8.2 l7.6 7.6 M15.8 8.2 l-7.6 7.6" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />}
  </svg>
);

const CSS = `
.rv-ticket{position:relative;display:flex;flex-direction:column;padding:10px 12px 10px 18px;border-radius:12px;background:#FFF8EC;color:#2A1D3D;box-shadow:0 8px 18px rgb(0 0 0 / .35);overflow:hidden;
  -webkit-mask:radial-gradient(circle 7px at 0 50%,#0000 98%,#000) left/51% 100% no-repeat,radial-gradient(circle 7px at 100% 50%,#0000 98%,#000) right/51% 100% no-repeat;
  mask:radial-gradient(circle 7px at 0 50%,#0000 98%,#000) left/51% 100% no-repeat,radial-gradient(circle 7px at 100% 50%,#0000 98%,#000) right/51% 100% no-repeat}
.rv-ticket::before{content:"";position:absolute;left:0;top:0;bottom:0;width:6px;background:repeating-linear-gradient(180deg,#F97362 0 8px,#FDBA74 8px 16px)}
.rv-info{display:flex;flex-direction:column;min-width:0;gap:1px}
.rv-name{color:#2A1D3D!important;font-family:ui-rounded,-apple-system,system-ui,sans-serif!important;font-weight:800!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rv-line{font-size:clamp(11px,3.7cqi,14px);color:#5B4A72;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rv-line.near{padding-right:min(45%,110px)}
.rv-stamp{position:absolute;right:10px;bottom:8px;max-width:45%;padding:3px 8px;border:2px solid #BE123C;border-radius:6px;color:#BE123C;font-weight:900;font-size:clamp(11px,3.4cqi,13px);text-transform:uppercase;letter-spacing:.04em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transform:rotate(-7deg);opacity:.9;animation:rv-stamp .5s var(--s-ease-pop) both}
.rv-stamp.over{border-color:#6B7280;color:#6B7280}
.rv-stubs{flex:1 1 0;min-height:56px;max-height:150px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(5px,2cqi,9px)}
.rv-stubs > .s-choice{height:100%}
.rv .s-choice{padding:6px 4px;min-height:clamp(56px,20cqi,84px);border:0;border-radius:12px;background:rgb(255 255 255 / .1);box-shadow:inset 0 0 0 1.5px rgb(255 255 255 / .18);transition:background .25s,box-shadow .25s,transform .15s var(--s-ease-out)}
.rv .s-choice:active:not(:disabled){transform:scale(.95);background:rgb(255 255 255 / .16)}
.rv .s-choice--picked{background:#FFF8EC;box-shadow:0 4px 12px rgb(0 0 0 / .3)}
.rv .s-choice:disabled{opacity:.45}
.rv-stub{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(2px,1.4cqh,8px);width:100%;color:#F5EFFF}
.rv .s-choice--picked .rv-stub{color:#2A1D3D}
.rv-stub svg{width:clamp(18px,9cqi,34px)!important;height:clamp(18px,9cqi,34px)!important}
.rv-stub.pop svg{animation:rv-pop .5s var(--s-ease-pop)}
.rv-word{font-size:clamp(11px,3.6cqi,14px);font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.rv-n{font-size:clamp(13px,4.4cqi,17px);font-weight:900;font-variant-numeric:tabular-nums;animation:rv-in .35s var(--s-ease-out) both}
.rv-going{display:flex;align-items:center;min-height:26px}
.rv-faces{display:flex;align-items:center;padding-left:6px}
.rv-faces .s-avatar{margin-left:-6px;box-shadow:0 0 0 2px #1D1433}
.rv-faces > span{animation:rv-pop .45s var(--s-ease-pop) both}
.rv-faces b{margin-left:6px;color:#DDD6FE;font-size:12px}
.rv .s-meta{color:#DDD6FE!important}
.rv .s-button--secondary{min-height:40px;background:rgb(255 255 255 / .14);color:#fff}
@keyframes rv-pop{0%{transform:scale(.4)}60%{transform:scale(1.2)}100%{transform:scale(1)}}
@keyframes rv-in{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
@keyframes rv-stamp{from{opacity:0;transform:rotate(-7deg) scale(1.8)}to{opacity:.9;transform:rotate(-7deg) scale(1)}}
`;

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
    failed: "Не вдалося записати — спробуйте ще раз",
    answer: { yes: "Іду", maybe: "Можливо", no: "Не зможу" }, syncing: "Звіряємо годинник…", today: "Сьогодні!", passed: "Уже минуло",
    in: (n) => `Через ${n} ${slavic(n, "день", "дні", "днів")}`, tomorrow: "Завтра", silent: (n) => `Мовчать: ${n}`, all: "Відповіли всі", remind: "Нагадати", reminded: "Нагадали",
    line: (a, event, n) => `${a} · ${event} · ідуть ${n}`, nudge: (event) => `${event} — ви будете?`,
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    answer: { yes: "Иду", maybe: "Возможно", no: "Не смогу" }, syncing: "Сверяем часы…", today: "Сегодня!", passed: "Уже прошло",
    in: (n) => `Через ${n} ${slavic(n, "день", "дня", "дней")}`, tomorrow: "Завтра", silent: (n) => `Молчат: ${n}`, all: "Ответили все", remind: "Напомнить", reminded: "Напомнили",
    line: (a, event, n) => `${a} · ${event} · идут ${n}`, nudge: (event) => `${event} — вы будете?`,
  },
  en: {
    failed: "Couldn't save that — try again",
    answer: { yes: "Going", maybe: "Maybe", no: "Can't" }, syncing: "Checking the clock…", today: "Today!", passed: "Already over",
    in: (n) => `In ${n} ${n === 1 ? "day" : "days"}`, tomorrow: "Tomorrow", silent: (n) => `No answer: ${n}`, all: "Everyone answered", remind: "Remind them", reminded: "Reminded",
    line: (a, event, n) => `${a} · ${event} · going ${n}`, nudge: (event) => `${event} — are you coming?`,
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
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };
  const [popped, setPopped] = useState(null);
  useChanged(own.rsvp ?? "", (now) => setPopped(now || null));

  const reply = (answer) => {
    if (own.rsvp === answer || over || !at) return;
    sound(answer === "yes" ? "pick" : "tap");
    haptic(answer === "yes" ? "success" : "light");
    const others = going.filter((r) => r.id !== me).length;
    const n = others + (answer === "yes" ? 1 : 0);
    // `countdownTo` rides with the line: the card counts down by itself while
    // the post is not running (§ 5.79).
    wrote(setOwn("rsvp", answer, summary({ line: every((w, l) => w.line(w.answer[answer], said(EVENT.name, l), n)), countdownTo: at })));
  };

  // Whoever has answered may ask the ones who have not: by name, once.
  const remind = () => {
    setNudged(true);
    sound("tap");
    haptic("light");
    // Refused, nobody was reminded: the button comes back.
    Promise.resolve(wrote(apply({ set: { path: "reminded", value: true } }, summary({ line: every((w, l) => w.nudge(said(EVENT.name, l))), mention: silent.map((m) => m.userId) })))).catch(() => setNudged(false));
  };

  // Everyone has answered while the post is open: a little confetti.
  const answered = !!members && people.length > 1 && silent.length === 0;
  const stage = useRef(null);
  useChanged(answered ? 1 : 0, (now) => {
    if (now) burst(stage.current, { from: [0.5, 0.3], count: 24 });
  });

  const faces = (list) => (
    <span className="rv-faces">
      {list.slice(0, 6).map((r) => <span key={r.id} style={{ display: "flex" }}><Avatar name={nameOf(r.id)} userId={r.id} src={member(r.id)?.avatarUrl} size={24} /></span>)}
      {list.length > 6 && <b>+{list.length - 6}</b>}
    </span>
  );

  // An invitation: a ticket on the evening's tablecloth — what, when and
  // where, a stamp with how long is left, and three stubs to tear off.
  return (
    <Scene theme="night" bg="radial-gradient(120% 90% at 50% 0%, #4A2E6B, #1D1433 78%)" className="rv">
      <style>{CSS}</style>
      <Stack gap={8}>
        <div className="rv-ticket" ref={stage}>
          <div className="rv-info">
            <Text variant="title" className="rv-name">{said(EVENT.name)} {EVENT.emoji}</Text>
            <span className="rv-line">{when}</span>
            <span className="rv-line near">{said(EVENT.place)}</span>
          </div>
          {away && <span key={away} className={`rv-stamp${over ? " over" : ""}`}>{away}</span>}
        </div>
        <div className="rv-stubs">
          {ANSWERS.map((a) => (
            <Choice
              key={a}
              onPress={() => reply(a)}
              picked={own.rsvp === a}
              disabled={over}
              label={
                <span className={`rv-stub rv-${a}${popped === a ? " pop" : ""}`}>
                  <Mark answer={a} />
                  <span className="rv-word">{w.answer[a]}</span>
                  <b key={of(a).length} className="rv-n">{of(a).length}</b>
                </span>
              }
            />
          ))}
        </div>
        <Only in="row">
          <div className="rv-going">{going.length > 0 && faces(going)}</div>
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
                  <Row gap={6} style={{ flex: "none" }} align="center">
                    <span style={{ width: 20, height: 20, display: "block" }}><Mark answer={r.answer} /></span>
                    <Text variant="body">{w.answer[r.answer]}</Text>
                  </Row>
                </Row>
              )}
            </List>
          </Fill>
        </Only>
        <Row between align="center" className="rv-foot">
          <Meta truncate>{failed ? w.failed : !members ? "" : silent.length ? w.silent(silent.length) : w.all}</Meta>
          {own.rsvp && silent.length > 0 && !over && (
            <Button variant="secondary" disabled={nudged} onPress={remind}>{nudged ? w.reminded : w.remind}</Button>
          )}
        </Row>
      </Stack>
    </Scene>
  );
}
