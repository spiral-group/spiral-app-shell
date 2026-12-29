import { useMemo, useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Input, Only } from "@spiral/ui";
import { animate, EASE } from "@spiral/play";

const MAX_WORD = 24;
const MAX_CHAIN = 150; // the chain fits a post's 16 KB with room to spare
const WAIT_MS = 60 * 60_000; // how long a chain waits before its last writer may end it

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    title: "Ланцюжок слів", any: "Перше слово — будь-яке", next: "Слово на літеру", word: "Ваше слово", send: "Далі", wait: "Тепер хтось інший", none: "Ланцюжок порожній",
    needs: (c) => `Потрібне слово на «${c}»`, used: "Це слово вже було", bad: "Лише літери, мінімум дві", said: (s) => `«${s}»`, links: (n) => `${n} ${slavic(n, "ланка", "ланки", "ланок")}`,
    notWord: "Такого слова нема", struck: (s) => `«${s}» — не слово`, giveUp: "Здаюся", sure: "Точно? Ланцюжок закінчиться", ended: (n, k) => `${n} здається · ${k}`, quit: (k) => `здаюся · ${k}`, full: (k) => `Ланцюжок завершено · ${k}`,
    again: "Новий ланцюжок", fresh: "Новий ланцюжок — перше слово будь-яке", best: (k) => `Рекорд кімнати: ${k}`, last: (n) => `Останнє слово: ${n}`, most: (n, k) => `Найбільше слів: ${n} · ${k}`, rule: "Кожне слово починається з останньої літери попереднього", failed: "Не вдалося записати — спробуйте ще раз",
  },
  ru: {
    title: "Цепочка слов", any: "Первое слово — любое", next: "Слово на букву", word: "Ваше слово", send: "Дальше", wait: "Теперь кто-то другой", none: "Цепочка пуста",
    needs: (c) => `Нужно слово на «${c}»`, used: "Это слово уже было", bad: "Только буквы, минимум две", said: (s) => `«${s}»`, links: (n) => `${n} ${slavic(n, "звено", "звена", "звеньев")}`,
    notWord: "Такого слова нет", struck: (s) => `«${s}» — не слово`, giveUp: "Сдаюсь", sure: "Точно? Цепочка закончится", ended: (n, k) => `${n} сдаётся · ${k}`, quit: (k) => `сдаюсь · ${k}`, full: (k) => `Цепочка завершена · ${k}`,
    again: "Новая цепочка", fresh: "Новая цепочка — первое слово любое", best: (k) => `Рекорд комнаты: ${k}`, last: (n) => `Последнее слово: ${n}`, most: (n, k) => `Больше всех слов: ${n} · ${k}`, rule: "Каждое слово начинается с последней буквы предыдущего", failed: "Не удалось записать — попробуйте ещё раз",
  },
  en: {
    title: "Word chain", any: "First word: anything", next: "A word starting with", word: "Your word", send: "Next", wait: "Someone else's go now", none: "The chain is empty",
    needs: (c) => `It has to start with “${c}”`, used: "That word was used", bad: "Letters only, at least two", said: (s) => `“${s}”`, links: (n) => `${n} ${n === 1 ? "link" : "links"}`,
    notWord: "That's not a word", struck: (s) => `“${s}” is not a word`, giveUp: "I give up", sure: "Sure? This ends the chain", ended: (n, k) => `${n} gave up · ${k}`, quit: (k) => `I give up · ${k}`, full: (k) => `The chain is complete · ${k}`,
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

// `animate`, keeping the last frame by hand. WebKit's `commitStyles` wrote the
// FIRST frame back for some delays (a 900 ms spring delayed 180 or 240 ms,
// measured 2026-11-13), and a tile stayed edge-on; so the motion holds its end
// and this writes it to the element, then lets the finished motion go.
const move = (el, frames, options = {}) => {
  if (!el) return Promise.resolve();
  const last = { ...frames[frames.length - 1] };
  delete last.offset;
  const done = () => {
    if (options.fill === "none") return;
    Object.assign(el.style, last);
    for (const a of el.getAnimations?.() ?? []) if (a.playState === "finished") a.cancel();
  };
  try {
    return animate(el, frames, { ...options, fill: options.fill === "none" ? "none" : "backwards" }).then(done, done);
  } catch {
    // A page with no Web Animations (a test's DOM): the end state, at once.
    done();
    return Promise.resolve();
  }
};

// Question 412: beads on a string. The last words hang as glass beads on a
// thread, each in its writer's colour; the letter that holds the next word
// hangs below as a gold medallion that turns over when the letter changes.
const TABLE = "radial-gradient(circle, rgb(15 47 85 / 0.07) 1px, transparent 1.5px) 0 0 / 14px 14px, radial-gradient(80% 60% at 50% 0%, #ffffff, transparent 70%), linear-gradient(180deg, #e0f2fe, #fef3c7)";
const BEADS = ["#fbcfe8", "#bfdbfe", "#fde68a", "#bbf7d0", "#ddd6fe", "#fed7aa"];
const CSS = `
.wc { display: flex; flex-direction: column; gap: clamp(5px, 2cqi, 10px); height: 100%; min-width: 0; }
.wc > * { flex: none; min-width: 0; }
.wc > .wc-stage { flex: 1 1 0; min-height: 0; }
.wc-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-right: 34px; min-width: 0; }
.wc-head > :first-child { min-width: 0; }
.wc-chip { flex: none; font-weight: 800; font-size: clamp(12px, 3.8cqi, 15px); padding: 2px 10px; border-radius: 999px; background: #0b2f55; color: #fde68a; font-variant-numeric: tabular-nums; }
.wc-stage { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: clamp(4px, 2cqmin, 12px); min-height: 0; container-type: size; }
.wc-string { position: relative; display: flex; align-items: center; justify-content: center; max-width: 100%; padding: 6px 0; }
.wc-string::before { content: ""; position: absolute; left: -12px; right: -12px; top: 50%; height: 2px; margin-top: -1px; background: linear-gradient(90deg, transparent, #92400e 12%, #92400e 88%, transparent); }
.wc-bead { position: relative; flex: 0 1 auto; min-width: 0; max-width: 46cqw; margin: 0 3px; padding: clamp(5px, 3cqmin, 9px) clamp(10px, 5cqmin, 18px); border-radius: 999px; background: radial-gradient(120% 140% at 30% 20%, #ffffff, var(--c) 55%); color: #1e293b; font-weight: 800; font-size: clamp(14px, 9cqmin, 22px); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; box-shadow: inset 0 -3px 0 rgb(15 23 42 / 0.12), 0 3px 8px rgb(15 23 42 / 0.18); }
.wc-bead b { color: #b91c1c; }
.wc-bead.wc-old { opacity: 0.7; transform: scale(0.88); }
.wc-medal { position: relative; width: clamp(60px, 52cqmin, 140px); aspect-ratio: 1; border-radius: 50%; display: grid; place-items: center; background: conic-gradient(from 210deg, #fbbf24, #fde68a, #d97706, #fbbf24, #fde68a, #d97706, #fbbf24); box-shadow: 0 6px 14px rgb(146 64 14 / 0.35); }
.wc-medal::before { content: ""; position: absolute; left: 50%; bottom: 100%; width: 2px; height: clamp(6px, 4cqmin, 16px); background: #92400e; }
.wc-medal span { width: 80%; aspect-ratio: 1; border-radius: 50%; display: grid; place-items: center; background: radial-gradient(circle at 35% 30%, #fffbeb, #fde68a); color: #b91c1c; font-weight: 800; font-size: clamp(30px, 28cqmin, 72px); line-height: 1; text-transform: uppercase; box-shadow: inset 0 2px 4px rgb(146 64 14 / 0.35); }
.wc-big { font-size: clamp(17px, 12cqmin, 28px); font-weight: 800; text-align: center; color: #0b2f55; text-wrap: balance; }
.wc-say { font-size: clamp(11px, 3.6cqi, 14px); line-height: 1.25; text-align: center; color: #0b2f55; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-height: 1.25em; }
.wc-say.wc-warn { color: #b91c1c; font-weight: 700; }
.wc-row { display: flex; gap: 6px; align-items: center; min-width: 0; }
.wc-row > :first-child { flex: 1; min-width: 0; }
.wc-row > .s-button { flex: none; }
.wc-all { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 0; }
.wc-all .wc-bead { font-size: 14px; }
`;

const Word = ({ text }) => {
  const letters = [...text];
  const keep = tail(text);
  let at = letters.length - 1;
  while (at > 0 && plain(letters[at]) !== keep) at -= 1;
  return <>{letters.slice(0, at).join("")}<b>{letters[at]}</b>{letters.slice(at + 1).join("")}</>;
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

  // Each chain is kept under its number (the first has none), so a «New
  // chain» the room hears late cannot take the words of the one already begun.
  const turn = Number(state.chain) || 0;
  const at = (name) => (turn ? `${name}${turn}` : name);
  const list = Array.isArray(state[at("words")]) ? state[at("words")] : [];
  const { chain, seen } = useMemo(() => link(list), [JSON.stringify(list)]);
  const last = chain[chain.length - 1];
  const need = last ? tail(last.w) : "";
  const ended = isObject(state[at("ended")]) ? state[at("ended")] : null;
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
    apply({ batch: { ops: [{ listAppend: { path: at("words"), item: { id: Math.random().toString(36).slice(2, 8), w: text, by: me } } }, { set: { path: "at", value: now ?? 0 } }] } }, summary({ line: every((w) => w.said(text)), ...callNext }))?.catch?.((e) => { if (e?.code !== "full") setNote(w.failed); });
  };

  const strike = () => {
    if (!last || !members) return;
    sound("tap");
    haptic("medium");
    setNote("");
    apply({ listRemove: { path: at("words"), id: last.id } }, summary({ line: every((w) => w.struck(last.w)), mention: last.by }))?.catch?.((e) => { if (e?.code !== "full") setNote(w.failed); });
  };

  const giveUp = () => {
    if (!members) return;
    if (!sure) { setSure(true); haptic("warning"); return; }
    setSure(false);
    sound("lose");
    haptic("medium");
    setNote("");
    apply({ batch: { ops: [{ setIfAbsent: { path: at("ended"), value: { by: me } } }, { set: { path: "best", value: best } }] } }, summary({ line: every((w) => w.quit(w.links(chain.length))), result: last?.by === me ? undefined : last?.by }))?.catch?.((e) => { if (e?.code !== "full") setNote(w.failed); });
  };

  const again = () => {
    sound("pop");
    haptic("medium");
    setNote("");
    const old = Object.keys(state).filter((key) => /^(words|ended)\d*$/.test(key)).map((key) => ({ del: { path: key } }));
    apply({ batch: { ops: [{ set: { path: "chain", value: turn + 1 } }, ...old, { set: { path: "best", value: best } }] } }, summary({ line: every((w) => w.fresh) }))?.catch?.((e) => { if (e?.code !== "full") setNote(w.failed); });
  };

  const counts = {};
  for (const item of chain) counts[item.by] = (counts[item.by] ?? 0) + 1;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const shown = chain.slice(-3);
  const colorOf = (id) => BEADS[Math.max(0, (members ?? []).findIndex((m) => m.userId === id)) % BEADS.length];

  // ---- motion ---------------------------------------------------------------
  // A new bead is threaded on from the right, the older ones step aside, and
  // the medallion turns over to the new letter. A refusal shakes the field.
  const stringRef = useRef(null), medalRef = useRef(null), sayRef = useRef(null), stageRef = useRef(null);
  useChanged(last?.id ?? "", (now, before) => {
    if (!now) return;
    const beads = stringRef.current?.querySelectorAll(".wc-bead") ?? [];
    const fresh = beads[beads.length - 1];
    move(fresh, [{ transform: "translateX(60%) scale(0.4)", opacity: 0 }, { transform: "none", opacity: 1 }], { easing: { stiffness: 340, damping: 20 } });
    for (let i = 0; i < beads.length - 1; i += 1) move(beads[i], [{ transform: "translateX(24px)" }, { transform: "none" }], { duration: 420, easing: EASE.out, fill: "none" });
    if (before) move(medalRef.current, [{ transform: "rotateY(90deg) scale(0.9)" }, { transform: "none" }], { easing: { stiffness: 260, damping: 18 }, delay: 120 });
  });
  useChanged(note, (now) => {
    if (now) move(sayRef.current, [{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "translateX(0)" }], { duration: 300, easing: EASE.inOut, fill: "none" });
  });
  useChanged(over ? "over" : "", (now) => {
    if (now) move(stageRef.current?.querySelector(".wc-big"), [{ opacity: 0, transform: "scale(0.85)" }, { opacity: 1, transform: "none" }], { easing: { stiffness: 420, damping: 20 } });
  });

  const bead = (item, old) => <span key={item.id} className={`wc-bead${old ? " wc-old" : ""}`} style={{ "--c": colorOf(item.by) }}><Word text={item.w} /></span>;

  // Beads on a string (§ 5.76): the last words linked up, the letter that
  // holds the next one big enough to read from across the table.
  return (
    <Scene theme="sky" bg={TABLE}>
      <style>{CSS}</style>
      <div className="wc">
        <div className="wc-head">
          <Text variant="title" truncate>{w.title}</Text>
          <span className="wc-chip">{w.links(chain.length)}</span>
        </div>
        <div className="wc-stage" ref={stageRef}>
          {shown.length > 0 && (
            <div className="wc-string" ref={stringRef}>
              {shown.map((item, i) => bead(item, i < shown.length - 1))}
            </div>
          )}
          {over ? (
            <div className="wc-big">{ended ? w.ended(first(ended.by), w.links(chain.length)) : w.full(w.links(chain.length))}</div>
          ) : need ? (
            <div className="wc-medal" ref={medalRef} role="img" aria-label={`${w.next}: ${need.toUpperCase()}`}><span aria-hidden="true">{need}</span></div>
          ) : (
            <div className="wc-big">{w.any}</div>
          )}
        </div>
        <div ref={sayRef} className={`wc-say${note ? " wc-warn" : ""}`}>{note || (over ? (top ? w.most(first(top[0]), top[1]) : w.none) : myGo ? (need ? w.next : w.rule) : w.wait)}</div>
        {over ? (
          <Button onPress={again}>{w.again}</Button>
        ) : (
          <div onKeyDown={(e) => { if (e.key === "Enter") send(); }} className="wc-row">
            <div><Input value={draft} onChange={(v) => { setDraft(v.slice(0, MAX_WORD)); setNote(""); }} placeholder={w.word} disabled={!myGo} /></div>
            <Button onPress={send} disabled={!draft.trim() || !myGo || !members}>{w.send}</Button>
          </div>
        )}
        <Only in="expanded">
          {chain.length > 3 && (
            <div className="wc-all">{chain.slice(0, -3).slice(-40).map((item) => bead(item, false))}</div>
          )}
          <div className="wc-say">{w.best(w.links(best))}</div>
          {!over && last && (
            <div className="wc-row">
              {last.by !== me && <div style={{ display: "grid" }}><Button variant="secondary" onPress={strike}>{w.notWord}</Button></div>}
              {(last.by !== me || quiet) && <div style={{ flex: 1, display: "grid" }}><Button variant="secondary" onPress={giveUp}>{sure ? w.sure : w.giveUp}</Button></div>}
            </div>
          )}
        </Only>
      </div>
    </Scene>
  );
}
