import { useEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useViewport, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Fill, Row, Text, Meta, Button, Check, Input, List, Avatar, Only } from "@spiral/ui";
import { burst } from "@spiral/play";

const MAX_ITEMS = 60; // a post's state is 16 KB, and a list of sixty is long enough
const MAX_TEXT = 80;

// The post's own words, in the language of whoever is looking at it. What
// people write on the list stays as they wrote it.
const WORDS = {
  uk: {
    title: "Спільний список", add: "Додати", placeholder: "Що додати?", empty: "Поки порожньо — напишіть першу справу",
    left: (n, all) => `Лишилось ${n} з ${all}`, allDone: "Усе зроблено!", done: (n, all) => `${n} з ${all}`,
    added: (what) => `додано: ${what}`, did: (what) => `${what} ✓`, finished: "Список закрито — усе зроблено 🎉",
    forYou: (who, what) => `${what} → ${who}`, mine: (what) => `взято на себе: ${what}`, assign: (what) => `Кому: ${what}`, nobody: "Нікому", clear: "Прибрати зроблене",
    remove: "Прибрати ✕", more: (what) => `Дії: ${what}`, full: "Список повний — приберіть зроблене", failed: "Не вдалося записати — спробуйте ще раз",
  },
  ru: {
    title: "Общий список", add: "Добавить", placeholder: "Что добавить?", empty: "Пока пусто — напишите первое дело",
    left: (n, all) => `Осталось ${n} из ${all}`, allDone: "Всё сделано!", done: (n, all) => `${n} из ${all}`,
    added: (what) => `добавлено: ${what}`, did: (what) => `${what} ✓`, finished: "Список закрыт — всё сделано 🎉",
    forYou: (who, what) => `${what} → ${who}`, mine: (what) => `взято на себя: ${what}`, assign: (what) => `Кому: ${what}`, nobody: "Никому", clear: "Убрать сделанное",
    remove: "Убрать ✕", more: (what) => `Действия: ${what}`, full: "Список полон — уберите сделанное", failed: "Не удалось записать — попробуйте ещё раз",
  },
  en: {
    title: "Shared list", add: "Add", placeholder: "What's next?", empty: "Nothing yet — write the first one",
    left: (n, all) => `${n} of ${all} left`, allDone: "All done!", done: (n, all) => `${n} of ${all}`,
    added: (what) => `added: ${what}`, did: (what) => `${what} ✓`, finished: "List closed — all done 🎉",
    forYou: (who, what) => `${what} → ${who}`, mine: (what) => `taking on ${what}`, assign: (what) => `Who for: ${what}`, nobody: "Nobody", clear: "Clear what's done",
    remove: "Remove ✕", more: (what) => `Options: ${what}`, full: "The list is full — clear what's done", failed: "Couldn't save that — try again",
  },
};

const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
// The line an action writes to the card, once per language, so each reader's
// phone shows its own (§ 5.68).
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const brief = (text) => (text.length > 40 ? `${text.slice(0, 39)}…` : text);

// A yellow notepad on a mint fridge door, held by a red magnet.
const CSS = `
.sl{--sl-ink:#1F2A44;--sl-paper:#FFF6B8;--sl-rule:rgb(70 120 200 / .22);--sl-red:#E5484D}
.sl-title{color:#163A35!important;font-family:ui-rounded,-apple-system,system-ui,sans-serif!important;font-weight:800!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.sl-count{flex:none;font-size:clamp(11px,3.6cqi,14px);font-weight:800;padding:3px 9px;border-radius:999px;background:rgb(22 58 53 / .1);color:#163A35;font-variant-numeric:tabular-nums;transition:background .3s,color .3s}
.sl-count.all{background:#16A34A;color:#fff}
.sl-pad{position:relative;flex:1 1 0;min-height:0;display:flex;flex-direction:column;padding:14px 12px 6px 14px;border-radius:4px 4px 10px 10px;background:repeating-linear-gradient(180deg,transparent 0 39px,var(--sl-rule) 39px 40px) 0 24px/100% calc(100% - 24px) no-repeat,var(--sl-paper);box-shadow:0 1px 0 rgb(0 0 0 / .06),0 8px 18px rgb(22 58 53 / .22);transform:rotate(-.6deg)}
.sl-pad::before{content:"";position:absolute;left:0;right:0;top:0;height:8px;border-radius:4px 4px 0 0;background:repeating-linear-gradient(90deg,#E9DB7A 0 3px,transparent 3px 7px),#F4E58A}
.sl-magnet{position:absolute;top:-7px;left:50%;width:22px;height:22px;margin-left:-11px;border-radius:50%;background:radial-gradient(circle at 38% 32%,#FF8A8E,var(--sl-red) 55%,#A3161B);box-shadow:0 3px 5px rgb(0 0 0 / .3);z-index:2}
.sl-bar{height:4px;border-radius:2px;background:rgb(31 42 68 / .1);overflow:hidden;margin:2px 0 4px;flex:none}
.sl-bar i{display:block;height:100%;background:#16A34A;transform-origin:0 50%;transition:transform .6s var(--s-ease-out)}
.sl .s-fill{min-height:0}
.sl .s-list{gap:0}
.sl-row{display:flex;align-items:center;gap:6px;transition:opacity .35s}
.sl-row.in{animation:sl-in .38s var(--s-ease-out) both}
.sl-row.done{opacity:.62}
.sl .s-check{min-height:40px;gap:9px;color:var(--sl-ink)}
.sl .s-check__label{color:var(--sl-ink)!important;text-decoration:none!important}
.sl .s-check__box{flex:0 0 20px;width:20px;height:20px;border:2px solid #8A6D1F;border-radius:50%;background:rgb(255 255 255 / .5);color:#fff;font-size:12px;font-weight:900;transition:background .2s,border-color .2s}
.sl .s-check--done .s-check__box{background:#16A34A;border-color:#16A34A;animation:sl-tick .45s var(--s-ease-pop)}
.sl-item{display:flex;align-items:center;gap:6px;min-width:0}
.sl-text{position:relative;flex:0 1 auto;font-family:"Marker Felt",Noteworthy,ui-rounded,system-ui,sans-serif;font-size:clamp(14px,4.8cqi,18px);line-height:1.2}
.sl-strike{position:absolute;left:-2px;right:-2px;top:55%;height:2px;border-radius:2px;background:#C2410C;transform:scaleX(0);transform-origin:0 50%;transition:transform .35s var(--s-ease-out)}
.sl-row.done .sl-strike{transform:scaleX(1)}
.sl .s-list__more{color:#6B5A1F;font-size:12px;padding:2px 0 0 29px}
.sl-empty{margin:auto 0;text-align:center;color:#6B5A1F;font-family:"Marker Felt",Noteworthy,ui-rounded,system-ui,sans-serif;font-size:clamp(14px,4.6cqi,17px)}
.sl-add{display:flex;gap:6px;align-items:center}
.sl .s-input__field{min-height:40px;border-radius:12px;border:0;background:rgb(255 255 255 / .85);box-shadow:inset 0 0 0 1.5px rgb(22 58 53 / .18);color:var(--sl-ink)}
.sl .s-button--primary{min-width:40px;min-height:40px;padding:0;border-radius:50%;background:#163A35;color:#fff;font-size:20px;font-weight:700;transition:transform .15s var(--s-ease-out)}
.sl .s-button--primary:active:not(:disabled){transform:scale(.9)}
.sl .s-button--secondary{background:rgb(255 255 255 / .7);color:#163A35}
html[data-spiral-viewport="expanded"] .sl-strike{display:none}
html[data-spiral-viewport="expanded"] .sl-row.done .sl-text{text-decoration:line-through;text-decoration-color:#C2410C;text-decoration-thickness:2px}
html[data-spiral-viewport="expanded"] .sl .s-button--secondary{min-height:40px;min-width:44px}
.sl-pick{display:flex;flex-direction:column;gap:6px;animation:sl-in .3s var(--s-ease-out) both}
@keyframes sl-in{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}
@keyframes sl-tick{0%{transform:scale(.6)}60%{transform:scale(1.25)}100%{transform:scale(1)}}
`;

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const members = useRoomMembers();
  const { mode } = useViewport();
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const [draft, setDraft] = useState("");
  const [choosing, setChoosing] = useState(null);
  const [failed, setFailed] = useState(false);

  const member = (id) => members?.find((m) => m.userId === id);
  const nameOf = (id) => member(id)?.displayName ?? id.replace(/^@/, "").split(":")[0];

  // The list is the room's order; what is done sinks. An item is a line in a
  // list, and its tick and its person sit beside it by id: one person ticking
  // and another adding never touch the same value.
  const items = (Array.isArray(state.items) ? state.items : []).filter((x) => isObject(x) && typeof x.id === "string");
  const ticks = isObject(state.done) ? state.done : {};
  const owners = isObject(state.for) ? state.for : {};
  const isDone = (x) => typeof ticks[x.id] === "string";
  const open = items.filter((x) => !isDone(x));
  const closed = items.filter(isDone);
  const finished = items.length > 0 && open.length === 0;

  useChanged(finished ? 1 : 0, (now) => {
    if (now) sound("win");
  });

  // A refused write is said, and the list goes back to what the room holds.
  const write = (op, said) => {
    setFailed(false);
    Promise.resolve(apply(op, said)).catch((e) => { if (e?.code !== "full") setFailed(true); });
  };

  const add = () => {
    const text = draft.trim().slice(0, MAX_TEXT);
    if (!text || items.length >= MAX_ITEMS) return;
    write(
      { listAppend: { path: "items", item: { id: Math.random().toString(36).slice(2, 10), text, by: me } } },
      summary({ line: every((w) => w.added(brief(text))) }),
    );
    setDraft("");
    sound("tap");
    haptic("light");
  };

  const toggle = (x) => {
    if (isDone(x)) {
      write({ del: { path: ["done", x.id] } });
      sound("tap");
      haptic("light");
      return;
    }
    const last = open.length === 1;
    write(
      { set: { path: ["done", x.id], value: me } },
      summary({ line: every((w) => (last ? w.finished : w.did(brief(x.text)))) }),
    );
    sound("pick");
    haptic(last ? "success" : "light");
  };

  // Each with its own tick and person: thirty fit one action, which is at
  // most sixty-four operations.
  const dropOps = (x) => [
    { listRemove: { path: "items", id: x.id } },
    { del: { path: ["done", x.id] } },
    { del: { path: ["for", x.id] } },
  ];
  const remove = (x) => {
    write({ batch: { ops: dropOps(x) } });
    setChoosing(null);
    sound("tap");
    haptic("medium");
  };
  const clearDone = () => {
    write({ batch: { ops: closed.slice(0, 20).flatMap(dropOps) } });
    sound("pop");
    haptic("medium");
  };

  // Asking someone is the one thing here that reaches a phone by name.
  const assign = (x, id) => {
    setChoosing(null);
    if (id === null) {
      write({ del: { path: ["for", x.id] } });
      return;
    }
    write(
      { set: { path: ["for", x.id], value: id } },
      summary({ line: every((w) => (id === me ? w.mine(brief(x.text)) : w.forYou(nameOf(id).split(" ")[0], brief(x.text)))), mention: id === me ? undefined : id }),
    );
    sound("pick");
    haptic("light");
  };

  // Which lines this phone has already seen: a new one slides in, the list
  // that arrives with the post does not (§ 5.80).
  const seen = useRef(null);
  const fresh = (id) => seen.current !== null && !seen.current.has(id);
  useEffect(() => {
    if (seen.current === null && !state.items) return;
    seen.current = new Set(items.map((x) => x.id));
  });

  // The whole list done: confetti over the pad.
  const pad = useRef(null);
  useChanged(finished ? 1 : 0, (now) => {
    if (now) burst(pad.current, { from: [0.5, 0.35], count: 30 });
  });

  const label = (x) => (
    <span className="sl-item">
      <span className={`sl-text${mode === "row" ? " s-truncate" : ""}`}>{x.text}<i className="sl-strike" aria-hidden="true" /></span>
      {typeof owners[x.id] === "string" && <Avatar name={nameOf(owners[x.id])} userId={owners[x.id]} src={member(owners[x.id])?.avatarUrl} size={20} />}
    </span>
  );

  const picking = items.find((x) => x.id === choosing);
  const status = failed ? w.failed : items.length >= MAX_ITEMS ? w.full : finished ? w.allDone : items.length ? w.left(open.length, items.length) : w.empty;

  // A notepad held to the fridge by a magnet: the list in ink on ruled
  // yellow paper, a tick that pops, a line drawn through what is done.
  return (
    <Scene theme="sky" bg="radial-gradient(130% 90% at 20% 0%, #E8F4F1, #BFDCD6 75%)" className="sl">
      <style>{CSS}</style>
      <Stack gap={8}>
        <Row between align="center">
          <Text variant="title" className="sl-title">{w.title}</Text>
          {items.length > 0 && <span className={`sl-count${finished ? " all" : ""}`}>{w.done(closed.length, items.length)}</span>}
        </Row>
        <div className="sl-pad" ref={pad}>
          <span className="sl-magnet" aria-hidden="true" />
          <div className="sl-bar" role="progressbar" aria-label={w.done(closed.length, items.length)} aria-valuenow={items.length ? Math.round((closed.length / items.length) * 100) : 0} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ transform: `scaleX(${items.length ? closed.length / items.length : 0})` }} />
          </div>
          <Fill scroll>
            <List items={[...open, ...closed]} keyOf={(x) => x.id} max={3}>
              {(x, i) => (
                <div className={`sl-row${isDone(x) ? " done" : ""}${fresh(x.id) ? " in" : ""}`} style={{ animationDelay: `${Math.min(i, 6) * 50}ms` }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Check label={label(x)} done={isDone(x)} onToggle={() => toggle(x)} />
                  </div>
                  <Only in="expanded">
                    <Button variant="secondary" onPress={() => setChoosing(choosing === x.id ? null : x.id)}>
                      <span role="img" aria-label={w.more(x.text)}>⋯</span>
                    </Button>
                  </Only>
                </div>
              )}
            </List>
            {items.length === 0 && <p className="sl-empty">{w.empty}</p>}
          </Fill>
        </div>
        <Only in="expanded">
          {picking && (
            <div className="sl-pick">
              <Meta truncate>{w.assign(picking.text)}</Meta>
              <Row style={{ flexWrap: "wrap" }} gap={6}>
                {(members ?? []).slice(0, 8).map((m) => (
                  <Button key={m.userId} variant="secondary" onPress={() => assign(picking, m.userId)}>{m.displayName.split(" ")[0]}</Button>
                ))}
                {typeof owners[picking.id] === "string" && <Button variant="secondary" onPress={() => assign(picking, null)}>{w.nobody}</Button>}
                <Button variant="secondary" onPress={() => remove(picking)}>{w.remove}</Button>
              </Row>
            </div>
          )}
          {closed.length > 0 && <Button variant="secondary" onPress={clearDone}>{w.clear}</Button>}
        </Only>
        <div className="sl-add" onKeyDown={(e) => { if (e.key === "Enter") add(); }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <Input value={draft} onChange={(v) => setDraft(v.slice(0, MAX_TEXT))} placeholder={w.placeholder} />
          </div>
          <Button onPress={add} disabled={!draft.trim() || items.length >= MAX_ITEMS}>
            <span role="img" aria-label={w.add}>＋</span>
          </Button>
        </div>
        {(failed || items.length >= MAX_ITEMS) && <Meta truncate>{status}</Meta>}
      </Stack>
    </Scene>
  );
}
