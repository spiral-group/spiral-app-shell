import { useMemo, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Fill, Row, Text, Meta, Button, Input, Only } from "@spiral/ui";

const MAX_WORD = 24;
const MAX_CHAIN = 150; // the chain fits a post's 16 KB with room to spare
const WAIT_MS = 60 * 60_000; // how long a chain waits before its last writer may end it

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    title: "Ланцюжок слів", any: "Перше слово — будь-яке", next: "Слово на літеру", word: "Ваше слово", send: "Далі", wait: "Тепер хтось інший", none: "Ланцюжок порожній",
    needs: (c) => `Потрібне слово на «${c}»`, used: "Це слово вже було", bad: "Лише літери, мінімум дві", said: (n, s) => `${n}: ${s}`, links: (n) => `${n} ${slavic(n, "ланка", "ланки", "ланок")}`,
    notWord: "Такого слова нема", struck: (n, s) => `${n}: «${s}» — не слово`, giveUp: "Здаюся", sure: "Точно? Ланцюжок закінчиться", ended: (n, k) => `${n} здається · ${k}`, full: (k) => `Ланцюжок завершено · ${k}`,
    again: "Новий ланцюжок", fresh: "Новий ланцюжок — перше слово будь-яке", best: (k) => `Рекорд кімнати: ${k}`, last: (n) => `Останнє слово: ${n}`, most: (n, k) => `Найбільше слів: ${n} · ${k}`, rule: "Кожне слово починається з останньої літери попереднього", failed: "Не вдалося записати — спробуйте ще раз",
  },
  ru: {
    title: "Цепочка слов", any: "Первое слово — любое", next: "Слово на букву", word: "Ваше слово", send: "Дальше", wait: "Теперь кто-то другой", none: "Цепочка пуста",
    needs: (c) => `Нужно слово на «${c}»`, used: "Это слово уже было", bad: "Только буквы, минимум две", said: (n, s) => `${n}: ${s}`, links: (n) => `${n} ${slavic(n, "звено", "звена", "звеньев")}`,
    notWord: "Такого слова нет", struck: (n, s) => `${n}: «${s}» — не слово`, giveUp: "Сдаюсь", sure: "Точно? Цепочка закончится", ended: (n, k) => `${n} сдаётся · ${k}`, full: (k) => `Цепочка завершена · ${k}`,
    again: "Новая цепочка", fresh: "Новая цепочка — первое слово любое", best: (k) => `Рекорд комнаты: ${k}`, last: (n) => `Последнее слово: ${n}`, most: (n, k) => `Больше всех слов: ${n} · ${k}`, rule: "Каждое слово начинается с последней буквы предыдущего", failed: "Не удалось записать — попробуйте ещё раз",
  },
  en: {
    title: "Word chain", any: "First word: anything", next: "A word starting with", word: "Your word", send: "Next", wait: "Someone else's go now", none: "The chain is empty",
    needs: (c) => `It has to start with “${c}”`, used: "That word was used", bad: "Letters only, at least two", said: (n, s) => `${n}: ${s}`, links: (n) => `${n} ${n === 1 ? "link" : "links"}`,
    notWord: "That's not a word", struck: (n, s) => `${n}: “${s}” is not a word`, giveUp: "I give up", sure: "Sure? This ends the chain", ended: (n, k) => `${n} gave up · ${k}`, full: (k) => `The chain is complete · ${k}`,
    again: "New chain", fresh: "New chain — any first word", best: (k) => `Room's best: ${k}`, last: (n) => `Last word: ${n}`, most: (n, k) => `Most words: ${n} · ${k}`, rule: "Each word starts with the last letter of the one before", failed: "Couldn't save that — try again",
  },
};
function slavic(n, one, few, many) {
  const d = n % 10, h = n % 100;
  if (h >= 11 && h <= 14) return many;
  if (d === 1) return one;
  return d >= 2 && d <= 4 ? few : many;
}
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

// One spelling for comparing: ё is е, and an apostrophe or a hyphen is nothing.
const plain = (text) => String(text).toLowerCase().replace(/ё/g, "е").replace(/ґ/g, "г").replace(/[^\p{L}]/gu, "");
// The letter the next word starts with: the classic rule, ь ъ ы cannot start one.
const tail = (word) => {
  const letters = plain(word).replace(/[ьъы]+$/u, "");
  return letters.slice(-1);
};

// The chain from what the room holds. Two people answering at once both get
// into the list; only the one that still links stays in the chain, on every
// phone, and the other is told by what they see.
const link = (list) => {
  const chain = [];
  const seen = new Set();
  for (const item of list) {
    const p = plain(item?.w ?? "");
    if (p.length < 2 || seen.has(p)) continue;
    const before = chain[chain.length - 1];
    if (before && (item.by === before.by || !p.startsWith(tail(before.w)))) continue;
    chain.push(item);
    seen.add(p);
  }
  return { chain, seen };
};

const CSS = `
.wc-chain { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 0; }
.wc-word { padding: 4px 10px; border-radius: 999px; background: #fffdf5; color: #1e293b; font-weight: 700; box-shadow: 0 1px 0 rgb(15 23 42 / 0.3); }
.wc-word b { color: #b91c1c; }
.wc-link { width: 12px; height: 7px; margin: 0 -1px; border-radius: 4px; border: 2px solid #475569; flex: none; }
.wc-letter { width: clamp(52px, 26cqmin, 96px); height: clamp(52px, 26cqmin, 96px); border-radius: 50%; display: flex; align-items: center; justify-content: center; background: #fffdf5; color: #b91c1c; font-size: clamp(30px, 15cqmin, 56px); font-weight: 800; text-transform: uppercase; box-shadow: inset 0 0 0 3px #475569, 0 2px 0 rgb(15 23 42 / 0.3); }
`;

const Word = ({ text }) => {
  const letters = [...text];
  const keep = tail(text);
  let at = letters.length - 1;
  while (at > 0 && plain(letters[at]) !== keep) at -= 1;
  return <span className="wc-word">{letters.slice(0, at).join("")}<b>{letters[at]}</b>{letters.slice(at + 1).join("")}</span>;
};

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const members = useRoomMembers();
  const now = useNow(60_000);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;
  const first = (id) => (members?.find((m) => m.userId === id)?.displayName ?? id?.replace(/^@/, "").split(":")[0] ?? "—").split(" ")[0];

  const list = Array.isArray(state.words) ? state.words : [];
  const { chain, seen } = useMemo(() => link(list), [JSON.stringify(list)]);
  const last = chain[chain.length - 1];
  const need = last ? tail(last.w) : "";
  const ended = isObject(state.ended) ? state.ended : null;
  const full = chain.length >= MAX_CHAIN;
  const over = Boolean(ended) || full;
  const best = Math.max(Number(state.best) || 0, chain.length);
  const myGo = !over && last?.by !== me;
  // The last word's writer cannot go on alone: if nobody answers for an hour,
  // on the host's clock, they may end the chain instead of waiting for ever.
  const quiet = now !== undefined && now - (Number(state.at) || 0) >= WAIT_MS;

  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("");
  const [sure, setSure] = useState(false);

  useChanged(chain.length, (n, before) => {
    if (n > before && last?.by !== me) { sound("pop", 0.6); haptic("light"); }
    setNote("");
  });
  useChanged(over ? "over" : "", (now) => { if (now) sound("lose"); });

  const others = (members ?? []).filter((m) => m.userId !== me).map((m) => m.userId);
  const callNext = others.length === 1 ? { turn: others[0] } : {};

  const send = () => {
    const text = draft.trim().slice(0, MAX_WORD);
    const p = plain(text);
    if (!text || !myGo || !members) return;
    if (p.length < 2 || /[\p{N}]/u.test(text)) { setNote(w.bad); haptic("warning"); return; }
    if (need && !p.startsWith(need)) { setNote(w.needs(need.toUpperCase())); haptic("warning"); return; }
    if (seen.has(p)) { setNote(w.used); haptic("warning"); return; }
    setDraft("");
    setNote("");
    setSure(false);
    sound("pick");
    haptic("light");
    apply({ batch: { ops: [{ listAppend: { path: "words", item: { id: Math.random().toString(36).slice(2, 8), w: text, by: me } } }, { set: { path: "at", value: now ?? 0 } }] } }, summary({ line: every((w) => w.said(first(me), text)), ...callNext }))?.catch?.(() => setNote(w.failed));
  };

  const strike = () => {
    if (!last || !members) return;
    sound("tap");
    haptic("medium");
    apply({ listRemove: { path: "words", id: last.id } }, summary({ line: every((w) => w.struck(first(me), last.w)), mention: last.by }));
  };

  const giveUp = () => {
    if (!members) return;
    if (!sure) { setSure(true); haptic("warning"); return; }
    setSure(false);
    sound("lose");
    haptic("medium");
    apply({ batch: { ops: [{ setIfAbsent: { path: "ended", value: { by: me } } }, { set: { path: "best", value: best } }] } }, summary({ line: every((w) => w.ended(first(me), w.links(chain.length))), result: last?.by === me ? undefined : last?.by }));
  };

  const again = () => {
    sound("pop");
    haptic("medium");
    apply({ batch: { ops: [{ set: { path: "words", value: [] } }, { del: { path: "ended" } }, { set: { path: "best", value: best } }] } }, summary({ line: every((w) => w.fresh) }));
  };

  const counts = {};
  for (const item of chain) counts[item.by] = (counts[item.by] ?? 0) + 1;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const shown = chain.slice(-3);

  // Beads on a string (§ 5.76): the last words linked up, the letter that
  // holds the next one big enough to read from across the table.
  return (
    <Scene theme="sky">
      <style>{CSS}</style>
      <Stack>
        <Row between>
          <Text variant="title" truncate>{w.title}</Text>
          <span className="s-chip" style={{ marginRight: 34, flex: "none" }}>{w.links(chain.length)}</span>
        </Row>
        <Fill>
          <Stack center gap={8}>
            {shown.length > 0 && (
              <Only in="row">
                <div className="wc-chain" style={{ justifyContent: "center" }}>
                  {shown.map((item, i) => (
                    <span key={item.id} style={{ display: "inline-flex", alignItems: "center", maxWidth: "100%" }}>
                      {i > 0 && <span className="wc-link" />}
                      <Word text={item.w} />
                    </span>
                  ))}
                </div>
              </Only>
            )}
            {over ? (
              <Text variant="title" align="center">{ended ? w.ended(first(ended.by), w.links(chain.length)) : w.full(w.links(chain.length))}</Text>
            ) : need ? (
              <>
                <div className="wc-letter" aria-label={`${w.next}: ${need.toUpperCase()}`}>{need}</div>
              </>
            ) : (
              <Text variant="title" align="center">{w.any}</Text>
            )}
          </Stack>
        </Fill>
        <Meta truncate>{note || (over ? (top ? w.most(first(top[0]), top[1]) : w.none) : myGo ? (need ? w.next : w.rule) : w.wait)}</Meta>
        {over ? (
          <Button onPress={again}>{w.again}</Button>
        ) : (
          <div onKeyDown={(e) => { if (e.key === "Enter") send(); }}>
            <Row gap={6}>
              <div style={{ flex: 1, minWidth: 0 }}><Input value={draft} onChange={(v) => { setDraft(v.slice(0, MAX_WORD)); setNote(""); }} placeholder={w.word} disabled={!myGo} /></div>
              <Button onPress={send} disabled={!draft.trim() || !myGo || !members}>{w.send}</Button>
            </Row>
          </div>
        )}
        <Only in="expanded">
          {chain.length > 0 && (
            <Fill scroll>
              <div className="wc-chain">
                {chain.map((item, i) => (
                  <span key={item.id} style={{ display: "inline-flex", alignItems: "center", maxWidth: "100%" }}>
                    {i > 0 && <span className="wc-link" />}
                    <Word text={item.w} />
                  </span>
                ))}
              </div>
            </Fill>
          )}
          <Meta truncate>{w.best(w.links(best))}</Meta>
          {!over && last && (
            <Row gap={6}>
              {last.by !== me && <div style={{ flex: 1, display: "grid" }}><Button variant="secondary" onPress={strike}>{w.notWord}</Button></div>}
              {(last.by !== me || quiet) && <div style={{ flex: 1, display: "grid" }}><Button variant="secondary" onPress={giveUp}>{sure ? w.sure : w.giveUp}</Button></div>}
            </Row>
          )}
        </Only>
      </Stack>
    </Scene>
  );
}
