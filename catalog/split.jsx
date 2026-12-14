import { useState, useEffect, useRef } from "react";
import { Spiral, useSharedState, summary } from "@spiral/sdk";
import { Scene, Text, Counter, Input, Row, Stack } from "@spiral/ui";

// The post's own words, in the language of whoever is looking at it. The
// currency is the room's, not the reader's: the bill is one bill.
const CURRENCY = "₴";
const WORDS = {
  uk: { locale: "uk-UA", title: "Розділити рахунок", amount: "Сума рахунку", people: "Людей", tip: "Чайові %", each: "З кожного", receipt: "Чек", total: (t, tip) => `Разом ${t} · чайові ${tip}`, line: (e, p, t) => `По ${e} з кожного (${p} ос., чайові ${t}%)`, failed: "Не вдалося записати — спробуйте ще раз" },
  ru: { locale: "ru-RU", title: "Разделить счёт", amount: "Сумма счёта", people: "Человек", tip: "Чаевые %", each: "С каждого", receipt: "Чек", total: (t, tip) => `Итого ${t} · чаевые ${tip}`, line: (e, p, t) => `По ${e} с каждого (${p} чел., чаевые ${t}%)`, failed: "Не удалось записать — попробуйте ещё раз" },
  en: { locale: "en-US", title: "Split the bill", amount: "Bill amount", people: "People", tip: "Tip %", each: "Each", receipt: "Receipt", total: (t, tip) => `Total ${t} · tip ${tip}`, line: (e, p, t) => `${e} each (${p === 1 ? "1 person" : `${p} people`}, ${t}% tip)`, failed: "Couldn't save that — try again" },
};

// The viewer's language — or, from a runtime older than the host saying it,
// the frame's own, which is the phone's.
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
// The line an action writes to the card, once per language, so each reader's
// phone shows its own (§ 5.68).
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
// Money as a reader of that language writes it: «1 375,5 ₴», «1,375.5 ₴».
const money = (w, n) => `${(Math.round(n * 100) / 100).toLocaleString(w.locale, { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${CURRENCY}`;
const parse = (s) => Math.round(Math.max(0, Math.min(10000000, Number(String(s).replace(",", ".")) || 0)) * 100) / 100;

// How long the field waits after the last keystroke before the sum goes to
// the room: one action for «1250», not one per digit.
const SETTLE_MS = 700;


// A receipt on a café table at night: the sum, the people round the table
// and the tip, torn off at the bottom, and what each pays stamped on it.
const CSS = `
.sp{--sp-ink:#2A2118;--sp-mute:#7A6A55;--sp-paper:#FFFBF0;--sp-mono:ui-monospace,"SF Mono",Menlo,monospace}
.sp-title{color:#FFF6E5!important;font-family:ui-rounded,-apple-system,system-ui,sans-serif!important;font-weight:800!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.sp-lamp{flex:none;width:22px;height:22px;border-radius:50%;background:radial-gradient(circle at 40% 35%,#FFE7A8,#F2B23E 60%,#B9751A);box-shadow:0 0 14px 4px rgb(255 196 90 / .35)}
.sp-paper{position:relative;flex:1 1 0;min-height:0;display:flex;flex-direction:column;justify-content:space-between;gap:clamp(3px,1.6cqh,8px);padding:clamp(8px,3cqi,14px) clamp(10px,3.6cqi,16px) clamp(6px,2cqi,10px);margin-bottom:8px;background:var(--sp-paper);color:var(--sp-ink);border-radius:6px 6px 0 0;box-shadow:0 6px 14px rgb(0 0 0 / .3);font-family:ui-rounded,-apple-system,system-ui,sans-serif}
.sp-paper::after{content:"";position:absolute;left:0;right:0;top:100%;height:8px;background:linear-gradient(135deg,var(--sp-paper) 50%,transparent 50%) 0 0/12px 8px repeat-x,linear-gradient(225deg,var(--sp-paper) 50%,transparent 50%) 0 0/12px 8px repeat-x}
.sp-line{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:0}
.sp-key{font-size:clamp(12px,3.9cqi,15px);color:var(--sp-mute);white-space:nowrap}
.sp .s-input{flex-direction:row;align-items:center;justify-content:space-between;gap:8px}
.sp .s-input__label{font-family:ui-rounded,-apple-system,system-ui,sans-serif;font-size:clamp(12px,3.9cqi,15px);color:var(--sp-mute)!important;white-space:nowrap}
.sp .s-input__field{width:min(52%,180px);min-height:40px;padding:0 10px;border:0;border-bottom:2px dotted #CDBFA6;border-radius:0;background:transparent;color:var(--sp-ink);text-align:right;font-family:var(--sp-mono);font-weight:700;font-size:16px}
.sp .s-input__field:focus{outline:none;border-bottom-color:#E0892B;background:rgb(224 137 43 / .08)}
.sp .s-input__field::-webkit-inner-spin-button,.sp .s-input__field::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
.sp .s-counter{gap:2px}
.sp .s-counter button{width:40px;height:40px;background:#F3E9D6;color:var(--sp-ink);font-weight:700;transition:transform .15s var(--s-ease-out)}
.sp .s-counter button:active:not(:disabled){transform:scale(.88);background:#EADBC0}
.sp .s-counter__value{min-width:2.4ch;color:var(--sp-ink)!important;font-family:var(--sp-mono);font-weight:800;font-size:15px}
.sp-folk{display:flex;align-items:flex-end;gap:2px;flex:1 1 auto;min-width:0;justify-content:flex-end;height:22px;overflow:hidden}
.sp-folk i{display:block;width:9px;height:20px;flex:none;background:radial-gradient(circle at 50% 4px,var(--c) 3.6px,transparent 4px),radial-gradient(ellipse 5px 7px at 50% 100%,var(--c) 98%,transparent 100%);animation:sp-in .45s var(--s-ease-pop) both}
.sp-folk b{font-size:11px;color:var(--sp-mute);margin-left:2px}
.sp-coin{display:block;flex:none;width:12px;height:12px;border-radius:50%;margin-right:-4px;background:radial-gradient(circle at 40% 35%,#FFE39A,#E3A72F 70%);box-shadow:0 0 0 1px #B9831E;animation:sp-in .4s var(--s-ease-pop) both}
.sp-rule{border-top:2px dashed #DCCEB4;margin:2px 0}
.sp-each{display:flex;align-items:center;justify-content:space-between;gap:8px;flex:1 1 auto;min-height:0}
.sp-each small{font-size:clamp(12px,3.9cqi,15px);color:var(--sp-mute);text-transform:uppercase;letter-spacing:.06em;font-weight:700}
.sp-big{position:relative;overflow:hidden;padding:0 6px;font-family:var(--sp-mono);font-weight:800;font-size:clamp(22px,9cqi,40px);line-height:1.15;letter-spacing:-.02em;white-space:nowrap;background:linear-gradient(transparent 40%,rgb(253 224 71 / .8) 40%,rgb(253 224 71 / .8) 88%,transparent 88%)}
.sp-big span{display:inline-block;animation:sp-roll .42s var(--s-ease-out) both}
.sp-sum{font-family:var(--sp-mono);font-size:clamp(11px,3.4cqi,13px);color:var(--sp-mute);text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@keyframes sp-in{from{transform:scale(0) translateY(6px);opacity:0}to{transform:none;opacity:1}}
@keyframes sp-roll{from{transform:translateY(70%);opacity:0}to{transform:none;opacity:1}}
html[data-spiral-viewport="expanded"] .sp-paper{flex:0 1 560px;margin:auto 0 auto;padding:22px 18px 16px}
html[data-spiral-viewport="expanded"] .sp .s-counter button{width:44px;height:44px}
html[data-spiral-viewport="expanded"] .sp-folk{height:30px}
.sp-head{display:none;text-align:center;font-family:var(--sp-mono);font-weight:700;letter-spacing:.3em;color:var(--sp-mute);padding-bottom:8px;border-bottom:2px dashed #DCCEB4}
html[data-spiral-viewport="expanded"] .sp-head{display:block}
html[data-spiral-viewport="expanded"] .sp-each{flex-direction:column;justify-content:center;gap:10px}
html[data-spiral-viewport="expanded"] .sp-big{font-size:clamp(30px,14cqi,60px)}
html[data-spiral-viewport="expanded"] .sp-sum{text-align:center}
html[data-spiral-viewport="expanded"] .sp-folk i{transform:scale(1.35);margin:0 2px}
`;
const FOLK = ["#E0892B", "#3A86FF", "#16B37E", "#F2405C", "#9B5DE5", "#F5A20C"];

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const amount = typeof state.amount === "number" ? state.amount : 0;
  const people = typeof state.people === "number" ? state.people : 3;
  const tip = typeof state.tip === "number" ? state.tip : 10;

  // The field keeps what is being typed until it settles. It used to write on
  // every keystroke and drop the draft whenever the room's sum differed from
  // it — and this phone's own earlier digit, coming back from the room while
  // the next was still on its way, differed: «1250» typed at a normal pace
  // landed as 120 on every phone (§ 5.80).
  const [draft, setDraft] = useState(null);
  const sent = useRef(null);
  const waiting = useRef(null);
  // What is being typed counts at once, on this phone; the room hears it
  // when it settles.
  const sum = draft !== null ? parse(draft) : amount;
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };

  const write = (key, value, next) => {
    const a = next.amount ?? sum, p = next.people ?? people, t = next.tip ?? tip;
    const e = p > 0 ? (a * (1 + t / 100)) / p : 0;
    wrote(apply({ set: { path: key, value } }, summary({ line: every((w) => w.line(money(w, e), p, t)) })));
  };

  const commit = () => {
    if (!waiting.current) return;
    clearTimeout(waiting.current.timer);
    const n = parse(waiting.current.text);
    waiting.current = null;
    sent.current = n;
    if (n !== amount) write("amount", n, { amount: n });
  };

  const onAmount = (v) => {
    const text = String(v);
    setDraft(text);
    if (waiting.current) clearTimeout(waiting.current.timer);
    waiting.current = { text, timer: setTimeout(commit, SETTLE_MS) };
  };

  // Leaving with a sum typed still sends it.
  const commitRef = useRef(commit);
  commitRef.current = commit;
  useEffect(() => () => commitRef.current(), []);

  // Someone ELSE changed the sum: theirs wins over a draft — but not this
  // phone's own write coming back, and not while typing goes on.
  useEffect(() => {
    if (draft === null || waiting.current) return;
    if (amount === sent.current || amount === parse(draft)) return;
    setDraft(null);
  }, [amount]);

  const total = sum * (1 + tip / 100);
  const each = people > 0 ? total / people : 0;
  const eachText = money(w, each);
  const coins = Math.min(5, Math.ceil(tip / 5));

  return (
    <Scene theme="paper" flush bg="radial-gradient(120% 80% at 50% 0%, #1F5250, #0B2827 70%)" className="sp" style={{ padding: 12 }}>
      <style>{CSS}</style>
      <Stack gap={8}>
        <Row between align="center">
          <Text variant="title" className="sp-title">{w.title}</Text>
          <span className="sp-lamp" aria-hidden="true" />
        </Row>
        <div className="sp-paper">
          <div className="sp-head" aria-hidden="true">* {w.receipt.toUpperCase()} *</div>
          <Input kind="number" value={draft ?? (amount ? String(amount) : "")} onChange={onAmount} label={`${w.amount}, ${CURRENCY}`} placeholder="0" />
          <div className="sp-line">
            <span className="sp-key">{w.people}</span>
            <span className="sp-folk" aria-hidden="true">
              {Array.from({ length: Math.min(people, 6) }, (_, i) => <i key={i} style={{ "--c": FOLK[i % FOLK.length] }} />)}
              {people > 6 && <b>+{people - 6}</b>}
            </span>
            <Counter label={w.people} value={people} min={1} max={50} onChange={(v) => { commit(); write("people", v, { people: v }); }} />
          </div>
          <div className="sp-line">
            <span className="sp-key">{w.tip}</span>
            <span className="sp-folk" aria-hidden="true">
              {Array.from({ length: coins }, (_, i) => <s key={i} className="sp-coin" style={{ animationDelay: `${i * 50}ms` }} />)}
            </span>
            <Counter label={w.tip} value={tip} min={0} max={50} onChange={(v) => { commit(); write("tip", v, { tip: v }); }} />
          </div>
          <div className="sp-rule" />
          <div className="sp-each">
            <small>{w.each}</small>
            <span className="sp-big"><span key={eachText}>{eachText}</span></span>
          </div>
          <div className="sp-sum">{failed ? w.failed : w.total(money(w, total), money(w, total - sum))}</div>
        </div>
      </Stack>
    </Scene>
  );
}
