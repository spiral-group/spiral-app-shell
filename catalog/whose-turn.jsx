import { useEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Fill, Row, Text, Meta, Button, Choice, List, Avatar, Only } from "@spiral/ui";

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
    failed: "Не вдалося записати — спробуйте ще раз",
    title: (c) => `Чия черга: ${c}`, yours: "Твоя черга!", done: "Зроблено ✓", skip: "Пропустити", remind: "Нагадати", reminded: "Нагадали", loading: "Завантаження…", nobody: "У черзі нікого — додайте людей",
    next: (n) => `Далі: ${n}`, last: (n, ago) => `Востаннє ${n} ${ago}`, late: (n) => `Чекає вже ${n} ${slavic(n, "день", "дні", "днів")}`, ago: (d) => (d === 0 ? "сьогодні" : d === 1 ? "вчора" : `${d} ${slavic(d, "день", "дні", "днів")} тому`),
    did: (who, c, next) => `${c} ✓${who ? ` (${who})` : ""}${next ? ` · далі ${next}` : ""}`, passed: (who, next) => `пропуск${who ? ` (${who})` : ""}${next ? ` · далі ${next}` : ""}`, poke: (c) => `Твоя черга: ${c}`, inRota: "Хто в черзі", times: (n) => `${n} ×`,
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    title: (c) => `Чья очередь: ${c}`, yours: "Твоя очередь!", done: "Сделано ✓", skip: "Пропустить", remind: "Напомнить", reminded: "Напомнили", loading: "Загрузка…", nobody: "В очереди никого — добавьте людей",
    next: (n) => `Дальше: ${n}`, last: (n, ago) => `В последний раз ${n} ${ago}`, late: (n) => `Ждёт уже ${n} ${slavic(n, "день", "дня", "дней")}`, ago: (d) => (d === 0 ? "сегодня" : d === 1 ? "вчера" : `${d} ${slavic(d, "день", "дня", "дней")} назад`),
    did: (who, c, next) => `${c} ✓${who ? ` (${who})` : ""}${next ? ` · дальше ${next}` : ""}`, passed: (who, next) => `пропуск${who ? ` (${who})` : ""}${next ? ` · дальше ${next}` : ""}`, poke: (c) => `Твоя очередь: ${c}`, inRota: "Кто в очереди", times: (n) => `${n} ×`,
  },
  en: {
    failed: "Couldn't save that — try again",
    title: (c) => `Whose turn to ${c}`, yours: "Your turn!", done: "Done ✓", skip: "Skip", remind: "Remind", reminded: "Reminded", loading: "Loading…", nobody: "Nobody on the rota — add people",
    next: (n) => `Next: ${n}`, last: (n, ago) => `Last: ${n}, ${ago}`, late: (n) => `Waiting for ${n} ${n === 1 ? "day" : "days"}`, ago: (d) => (d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`),
    did: (who, c, next) => `${c} ✓${who ? ` (${who})` : ""}${next ? ` · next up: ${next}` : ""}`, passed: (who, next) => `skipped${who ? ` (${who})` : ""}${next ? ` · next up: ${next}` : ""}`, poke: (c) => `Your turn to ${c}`, inRota: "On the rota", times: (n) => `${n} ×`,
  },
};

const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const said = (words, l = language()) =>
  typeof words === "string" ? words : words?.[l] ?? words?.en ?? Object.values(words ?? {})[0] ?? "";
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w, l)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

// Chalk is a colour and a grain here, not a font: no chalk face on a phone
// writes Cyrillic, and half the room reads it.
const CHALK = "ui-rounded, -apple-system, system-ui, sans-serif";
const CSS = `
.wt{--wt-chalk:#F4F1E6;--wt-yellow:#FFE27A;--s-font:${CHALK};--s-font-display:${CHALK}}
.wt::before{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at 20% 30%,rgb(255 255 255 / .05),transparent 40%),radial-gradient(circle at 80% 70%,rgb(255 255 255 / .04),transparent 45%)}
.wt-title{color:var(--wt-chalk)!important;font-family:${CHALK}!important;font-weight:700!important;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;line-height:1.2!important}
.wt-stage{position:relative;flex:1 1 0;min-height:0;display:flex;align-items:center;justify-content:center;container-type:size}
.wt-say{margin:0;color:var(--wt-chalk);font-family:${CHALK};text-align:center}
.wt-board{position:relative;width:min(100cqw,100cqh);height:min(100cqw,100cqh);flex:none;container-type:size}
.wt-ring{position:absolute;inset:10%;border-radius:50%;border:2px dashed rgb(244 241 230 / .45)}
.wt-arm{position:absolute;left:50%;top:50%;width:0;height:0;transition:transform .8s var(--s-ease-in-out)}
.wt-arm i{position:absolute;left:-4.5cqi;top:-32.5cqi;width:9cqi;height:8cqi;background:var(--wt-yellow);clip-path:polygon(50% 0,100% 100%,50% 75%,0 100%);opacity:.95}
.wt-seat{position:absolute;transform:translate(-50%,-50%) scale(.9);transition:transform .45s var(--s-ease-pop),filter .3s;filter:grayscale(.35) brightness(.9)}
.wt-seat .s-avatar{width:13cqi!important;height:13cqi!important;font-size:6.5cqi!important;box-shadow:0 0 0 2px rgb(244 241 230 / .7)}
.wt-seat.up{transform:translate(-50%,-50%) scale(1.35);filter:none}
.wt-seat.up .s-avatar{box-shadow:0 0 0 2.5px var(--wt-yellow),0 0 14px 4px rgb(255 226 122 / .45)}
.wt-center{position:absolute;left:20%;right:20%;top:30%;bottom:30%;display:flex;align-items:center;justify-content:center;text-align:center}
.wt-center b{display:block;max-width:100%;color:var(--wt-chalk);font-family:${CHALK};font-weight:700;font-size:clamp(15px,10.5cqi,38px);line-height:1.05;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-shadow:0 0 1px rgb(244 241 230 / .6)}
.wt.mine .wt-center b{color:var(--wt-yellow);white-space:normal;font-size:clamp(14px,9.5cqi,32px);animation:wt-pulse 2.4s var(--s-ease-in-out) infinite}
.wt-in{animation:wt-in .5s var(--s-ease-out) both}
.wt .s-meta{color:#CFE3D6!important;font-family:${CHALK}}
.wt .s-button--primary{background:var(--wt-yellow);color:#1B3A2E;font-weight:800;box-shadow:0 3px 0 #C9A93A;transition:transform .15s var(--s-ease-out)}
.wt .s-button--primary:active:not(:disabled){transform:translateY(2px) scale(.98)}
.wt .s-button--secondary{background:rgb(244 241 230 / .14);color:var(--wt-chalk)}
.wt .s-choice{border-color:rgb(244 241 230 / .3)}
@keyframes wt-in{from{opacity:0;transform:translateY(10px) scale(.9)}to{opacity:1;transform:none}}
@keyframes wt-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
html[data-spiral-viewport="expanded"] .wt-stage{flex:1 1 44%;min-height:150px}
`;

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
  // Whoever ends a turn says so in their own corner, under the turn's number, so
  // the room sends a press that lost its place again, and two for one turn say the
  // same. The newest number counts; of a Done and a Skip for it, the Done.
  // `state.after`, `doneAt`, `doneBy`, `count`: from the version before.
  const corners = Object.values(isObject(state.by) ? state.by : {}).filter(isObject);
  const newest = (key) => corners.map((c) => c[key]).filter((c) => isObject(c) && Number.isSafeInteger(c.n) && typeof c.who === "string")
    .reduce((a, b) => (!a || b.n > a.n || (b.n === a.n && b.who < a.who) ? b : a), undefined);
  const lastDone = newest("done") ?? { n: 0, who: state.doneBy, at: state.doneAt };
  const lastSkip = newest("skip");
  const last = lastSkip?.n > lastDone.n ? lastSkip : lastDone.n ? lastDone : { n: 0, who: state.after };
  const turn = last.n + 1;
  const current = typeof last.who === "string" ? after(last.who) : rota[0];
  const next = current ? after(current.userId) : undefined;
  const mine = current?.userId === me;

  const doneAt = Number(lastDone.at) || 0;
  const dayOf = (t) => new Date(t).setHours(0, 0, 0, 0);
  const since = doneAt && now ? Math.max(0, Math.round((dayOf(now) - dayOf(doneAt)) / 86400000)) : null;
  const late = since !== null && since > CHORE.days ? since - CHORE.days : 0;

  // The highest anybody has written: two who press for one turn write the same.
  const countOf = (id) => Math.max(0, ...[state, ...corners].map((c) => Number(c.count?.[id]) || 0));

  const [nudged, setNudged] = useState("");
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };
  // Whoever is up hears it land, wherever they pressed from.
  const [passed, setPassed] = useState(false);
  // Once a turn: a press on its way again takes the turn back for a moment.
  const called = useRef(0);
  useChanged(current?.userId ?? "", (id, before) => {
    if (!before) return;
    setPassed(true);
    if (id !== me || called.current === turn) return;
    called.current = turn;
    sound("pop");
    haptic("medium");
  });

  // A finger that comes down as the turn passes meant the one before: the
  // second tap of two, or somebody else's press for the same chore.
  const open = useRef(turn);
  open.current = turn;
  const turnedAt = useRef(-1000);
  useChanged(turn, () => { turnedAt.current = performance.now(); });
  const pressing = useRef(false);
  const early = () => pressing.current || performance.now() - turnedAt.current < 400;

  const pass = (ops, line) => {
    wrote(apply({ batch: { ops } }, summary({ line, mention: next.userId === me ? undefined : next.userId })));
    setNudged("");
  };
  // Anyone may press it for whoever did the job: a rota is kept by the room.
  const done = async () => {
    if (!current || early()) return;
    sound("win");
    haptic("success");
    pressing.current = true;
    const at = await Spiral.time.now().catch(() => now ?? 0);
    pressing.current = false;
    // Somebody else's got here meanwhile.
    if (open.current !== turn) return;
    pass(
      [{ set: { path: Spiral.mine("done"), value: { n: turn, who: current.userId, at } } }, { set: { path: Spiral.mine("count", current.userId), value: countOf(current.userId) + 1 } }],
      every((w, l) => w.did(current.userId === me ? "" : firstOf(current.userId), said(CHORE.name, l), next.userId === me ? "" : firstOf(next.userId))),
    );
  };
  const skip = () => {
    if (!current || early()) return;
    sound("tap");
    haptic("light");
    pass([{ set: { path: Spiral.mine("skip"), value: { n: turn, who: current.userId } } }], every((w) => w.passed(current.userId === me ? "" : firstOf(current.userId), next.userId === me ? "" : firstOf(next.userId))));
  };
  const remind = () => {
    setNudged(current.userId);
    sound("tap");
    haptic("light");
    // Refused, nobody was reminded: the button comes back.
    Promise.resolve(wrote(apply({ set: { path: Spiral.mine("reminded"), value: current.userId } }, summary({ line: every((w, l) => w.poke(said(CHORE.name, l))), mention: current.userId })))).catch(() => setNudged(""));
  };
  const setOnRota = (m, on) => {
    sound("tap");
    haptic("light");
    wrote(apply(on ? { del: { path: ["away", m.userId] } } : { set: { path: ["away", m.userId], value: true } }));
  };

  const footer = [
    late ? w.late(late) : null,
    next && next.userId !== current?.userId ? w.next(firstOf(next.userId)) : null,
    since !== null && lastDone.who ? w.last(firstOf(lastDone.who), w.ago(since)) : null,
  ].filter(Boolean).join(" · ");

  // The chalk arrow points at whoever is up, and always goes round the same
  // way: from one person to the next, never back through everyone.
  const n = Math.max(rota.length, 1);
  const at = current ? Math.max(0, rota.findIndex((m) => m.userId === current.userId)) : 0;
  const arm = useRef(null);
  const turned = useRef(null);
  useEffect(() => {
    const el = arm.current;
    if (!el) return;
    const target = (at * 360) / n;
    const before = turned.current;
    const angle = before === null ? target : before + ((((target - before) % 360) + 360) % 360);
    el.style.transition = before === null ? "none" : "";
    el.style.transform = `rotate(${angle}deg)`;
    turned.current = angle;
  }, [at, n]);

  // A chalkboard by the kitchen door: everyone on the rota in a chalk circle,
  // an arrow pointing at whoever is up, their name written large inside.
  return (
    <Scene theme="board" bg="radial-gradient(120% 90% at 30% 10%, #2F5A48, #1B3A2E 70%)" className={`wt${mine ? " mine" : ""}`}>
      <style>{CSS}</style>
      <Stack gap={8}>
        <Text variant="title" className="wt-title">{w.title(said(CHORE.name))}</Text>
        <div className="wt-stage">
          {!members ? <p className="wt-say">{w.loading}</p>
            : !current ? <p className="wt-say">{w.nobody}</p>
            : (
              <div className="wt-board">
                <div className="wt-ring" />
                <div className="wt-arm" ref={arm}><i /></div>
                {rota.map((m, i) => {
                  const a = ((i * 360) / n - 90) * (Math.PI / 180);
                  return (
                    <div
                      key={m.userId}
                      className={`wt-seat${m.userId === current.userId ? " up" : ""}`}
                      style={{ left: `${50 + Math.cos(a) * 40}%`, top: `${50 + Math.sin(a) * 40}%` }}
                    >
                      <Avatar name={m.displayName} userId={m.userId} src={m.avatarUrl} size={26} />
                    </div>
                  );
                })}
                <div className="wt-center">
                  <b key={current.userId} className={passed ? "wt-in" : undefined}>{mine ? w.yours : firstOf(current.userId)}</b>
                </div>
              </div>
            )}
        </div>
        {current && (
          <Row gap={8}>
            <div style={{ flex: 1, minWidth: 0, display: "grid" }}><Button onPress={done}>{w.done}</Button></div>
            {rota.length > 1 && <Button variant="secondary" onPress={skip}>{w.skip}</Button>}
          </Row>
        )}
        <Meta truncate>{failed ? w.failed : footer || " "}</Meta>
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
                  detail={w.times(countOf(m.userId))}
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
