import { useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useViewport, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Fill, Row, Text, Meta, Button, Check, Input, List, Progress, Avatar, Only } from "@spiral/ui";

const MAX_ITEMS = 60; // a post's state is 16 KB, and a list of sixty is long enough
const MAX_TEXT = 80;

// The post's own words, in the language of whoever is looking at it. What
// people write on the list stays as they wrote it.
const WORDS = {
  uk: {
    title: "Спільний список", add: "Додати", placeholder: "Що додати?", empty: "Поки порожньо — напишіть першу справу",
    left: (n, all) => `Лишилось ${n} з ${all}`, allDone: "Усе зроблено!", done: (n, all) => `${n} з ${all}`,
    added: (who, what) => `${who} додає: ${what}`, did: (who, what) => `${who}: ${what} ✓`, finished: "Список закрито — усе зроблено 🎉",
    forYou: (who, what) => `${who} просить вас: ${what}`, assign: (what) => `Кому: ${what}`, nobody: "Нікому", clear: "Прибрати зроблене",
    remove: "Прибрати ✕", more: (what) => `Дії: ${what}`, full: "Список повний — приберіть зроблене", failed: "Не вдалося записати — спробуйте ще раз",
  },
  ru: {
    title: "Общий список", add: "Добавить", placeholder: "Что добавить?", empty: "Пока пусто — напишите первое дело",
    left: (n, all) => `Осталось ${n} из ${all}`, allDone: "Всё сделано!", done: (n, all) => `${n} из ${all}`,
    added: (who, what) => `${who} добавляет: ${what}`, did: (who, what) => `${who}: ${what} ✓`, finished: "Список закрыт — всё сделано 🎉",
    forYou: (who, what) => `${who} просит вас: ${what}`, assign: (what) => `Кому: ${what}`, nobody: "Никому", clear: "Убрать сделанное",
    remove: "Убрать ✕", more: (what) => `Действия: ${what}`, full: "Список полон — уберите сделанное", failed: "Не удалось записать — попробуйте ещё раз",
  },
  en: {
    title: "Shared list", add: "Add", placeholder: "What's next?", empty: "Nothing yet — write the first one",
    left: (n, all) => `${n} of ${all} left`, allDone: "All done!", done: (n, all) => `${n} of ${all}`,
    added: (who, what) => `${who} added: ${what}`, did: (who, what) => `${who}: ${what} ✓`, finished: "List closed — all done 🎉",
    forYou: (who, what) => `${who} asks you: ${what}`, assign: (what) => `Who for: ${what}`, nobody: "Nobody", clear: "Clear what's done",
    remove: "Remove ✕", more: (what) => `Options: ${what}`, full: "The list is full — clear what's done", failed: "Couldn't save that — try again",
  },
};

const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
// The line an action writes to the card, once per language, so each reader's
// phone shows its own (§ 5.68).
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const brief = (text) => (text.length > 40 ? `${text.slice(0, 39)}…` : text);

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
  const myName = nameOf(me).split(" ")[0];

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
    Promise.resolve(apply(op, said)).catch(() => setFailed(true));
  };

  const add = () => {
    const text = draft.trim().slice(0, MAX_TEXT);
    if (!text || items.length >= MAX_ITEMS) return;
    write(
      { listAppend: { path: "items", item: { id: Math.random().toString(36).slice(2, 10), text, by: me } } },
      summary({ line: every((w) => w.added(myName, brief(text))) }),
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
      summary({ line: every((w) => (last ? w.finished : w.did(myName, brief(x.text)))) }),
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
      summary({ line: every((w) => w.forYou(myName, brief(x.text))), mention: id === me ? undefined : id }),
    );
    sound("pick");
    haptic("light");
  };

  const label = (x) => (
    <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
      <span className={mode === "row" ? "s-truncate" : undefined} style={{ flex: "0 1 auto" }}>{x.text}</span>
      {typeof owners[x.id] === "string" && <Avatar name={nameOf(owners[x.id])} userId={owners[x.id]} src={member(owners[x.id])?.avatarUrl} size={20} />}
    </span>
  );

  const picking = items.find((x) => x.id === choosing);
  const status = failed ? w.failed : items.length >= MAX_ITEMS ? w.full : finished ? w.allDone : items.length ? w.left(open.length, items.length) : w.empty;

  // A page of the exercise book (§ 5.76): the list in a hand, the title in
  // marker, a tick in the scene's blue; what is done sinks and fades.
  return (
    <Scene theme="paper">
      <Stack>
        <Row between>
          <Text variant="title" truncate>{w.title}</Text>
          {items.length > 0 && <Meta style={{ flex: "none" }}>{w.done(closed.length, items.length)}</Meta>}
        </Row>
        {items.length > 0 && <Progress value={closed.length / items.length} label={w.done(closed.length, items.length)} />}
        <Fill scroll>
          <List items={[...open, ...closed]} keyOf={(x) => x.id} max={3}>
            {(x) => (
              <Row gap={6}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Check label={label(x)} done={isDone(x)} onToggle={() => toggle(x)} />
                </div>
                <Only in="expanded">
                  <Button variant="secondary" onPress={() => setChoosing(choosing === x.id ? null : x.id)}>
                    <span role="img" aria-label={w.more(x.text)}>⋯</span>
                  </Button>
                </Only>
              </Row>
            )}
          </List>
          {items.length === 0 && <Text variant="body">{w.empty}</Text>}
        </Fill>
        <Only in="expanded">
          {picking && (
            <>
              <Meta truncate>{w.assign(picking.text)}</Meta>
              <Row style={{ flexWrap: "wrap" }} gap={6}>
                {(members ?? []).slice(0, 8).map((m) => (
                  <Button key={m.userId} variant="secondary" onPress={() => assign(picking, m.userId)}>{m.displayName.split(" ")[0]}</Button>
                ))}
                {typeof owners[picking.id] === "string" && <Button variant="secondary" onPress={() => assign(picking, null)}>{w.nobody}</Button>}
                <Button variant="secondary" onPress={() => remove(picking)}>{w.remove}</Button>
              </Row>
            </>
          )}
          {closed.length > 0 && <Button variant="secondary" onPress={clearDone}>{w.clear}</Button>}
        </Only>
        <div onKeyDown={(e) => { if (e.key === "Enter") add(); }}>
          <Row gap={6}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Input value={draft} onChange={(v) => setDraft(v.slice(0, MAX_TEXT))} placeholder={w.placeholder} />
            </div>
            <Button onPress={add} disabled={!draft.trim() || items.length >= MAX_ITEMS}>
              <span role="img" aria-label={w.add}>＋</span>
            </Button>
          </Row>
        </div>
        {(failed || items.length >= MAX_ITEMS) && <Meta truncate>{status}</Meta>}
      </Stack>
    </Scene>
  );
}
