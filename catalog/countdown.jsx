import { useRef, useState } from "react";
import { Spiral, useSharedState, useOwnState, useRoomMembers, useNow, useChanged, useHaptic, useSound, summary } from "@spiral/sdk";
import { Scene, Text, Button, Stack, Meta, Avatar } from "@spiral/ui";
import { burst } from "@spiral/play";

// THE OWNER'S WORDS. The agent writes them from the owner's answer — what
// the event is, and when (local time of the phone reading it) — the words
// as plain strings in the owner's language: one language, as written, for
// every reader. Until then they are the catalogue's example, New Year, and
// an example speaks each viewer's language ({ uk, ru, en }, read through
// `said`, § 5.81). `at` is the owner's date, as "2027-03-14T18:00:00"; left
// null the example counts to the next New Year, so it never runs out.
const EVENT = {
  heading: { uk: "До Нового року", ru: "До Нового года", en: "Until New Year" },
  name: { uk: "Новий рік", ru: "Новый год", en: "New Year" },
  at: null,
  emoji: "🎆",
};

const pad = (n) => String(n).padStart(2, "0");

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
  uk: { days: (n) => slavic(n, "день", "дні", "днів"), hours: "год", minutes: "хв", syncing: "Звіряємо годинник…", arrived: (name) => `${name} — сьогодні!`, join: "Чекаю з вами 🥂", joined: "Я з вами ✓", waiting: (names) => `Чекають: ${names}`, nobody: "Ніхто ще не приєднався — будь першим", line: (name, n) => `Чекають на ${name} разом: ${n}`, passed: (name) => `${name} — уже минуло`, failed: "Не вдалося записати — спробуйте ще раз" },
  ru: { days: (n) => slavic(n, "день", "дня", "дней"), hours: "час", minutes: "мин", syncing: "Сверяем часы…", arrived: (name) => `${name} — сегодня!`, join: "Жду с вами 🥂", joined: "Я с вами ✓", waiting: (names) => `Ждут: ${names}`, nobody: "Никто ещё не присоединился — будь первым", line: (name, n) => `Ждут ${name} вместе: ${n}`, passed: (name) => `${name} — уже прошло`, failed: "Не удалось записать — попробуйте ещё раз" },
  en: { days: (n) => (n === 1 ? "day" : "days"), hours: "hrs", minutes: "min", syncing: "Checking the clock…", arrived: (name) => `${name} — today!`, join: "Waiting with you 🥂", joined: "I'm in ✓", waiting: (names) => `Waiting: ${names}`, nobody: "Nobody yet — be the first", line: (name, n) => `Waiting for ${name} together: ${n}`, passed: (name) => `${name} — already passed`, failed: "Couldn't save that — try again" },
};

// The viewer's language — or, from a runtime older than the host saying it,
// the frame's own, which is the phone's.
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
// The owner's words are a string, the same for every reader; the example is
// { uk, ru, en } and follows the viewer.
const said = (words, l = language()) =>
  typeof words === "string" ? words : words?.[l] ?? words?.en ?? Object.values(words ?? {})[0] ?? "";
// The line an action writes to the card, once per language, so each reader's
// phone shows its own (§ 5.68).
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w, l)]));

// Four fireworks waiting in the sky, each breathing on its own beat.
const FIREWORKS = [
  { x: 52, y: 70, r: 26, c: "#F9A8D4", delay: 0 },
  { x: 236, y: 52, r: 32, c: "#FDE68A", delay: 1.1 },
  { x: 160, y: 120, r: 18, c: "#93C5FD", delay: 2.2 },
  { x: 268, y: 170, r: 20, c: "#86EFAC", delay: 0.6 },
];

// A town along the bottom: a row of roofs of different heights.
const SKYLINE = `M0 300 ${Array.from({ length: 16 }, (_, i) => `V${300 - (10 + ((i * 37) % 23))} h${i % 3 === 0 ? 14 : 22}`).join(" ")} V300 Z`;

const CSS = `
.cd{position:relative}
.cd > .s-stack{position:relative;z-index:1}
.cd-sky{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.cd-town{position:absolute;left:0;right:0;bottom:0;width:100%;height:12%;pointer-events:none}
.cd-fw{animation:cd-glow 3.4s var(--s-ease-in-out) infinite;opacity:.35}
.cd.on .cd-fw{animation-duration:1.1s;opacity:.9}
.cd-head{position:relative;min-width:0}
.cd-title{color:#fff!important;font-family:ui-rounded,-apple-system,system-ui,sans-serif!important;font-weight:800!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cd-when{display:block;font-size:clamp(11px,3.7cqi,14px);color:#C7D2FE;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cd-stage{position:relative;flex:1 1 0;min-height:0;display:flex;align-items:center;justify-content:center;overflow:hidden;container-type:size}
.cd-board{display:flex;align-items:flex-start;justify-content:center;gap:clamp(4px,2.4cqi,12px)}
.cd-unit{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0}
.cd-unit small{font-size:clamp(11px,3.4cqi,13px);font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#C7D2FE}
.cd-tile{position:relative;min-width:clamp(48px,22cqi,96px);padding:0 clamp(6px,2cqi,12px);height:clamp(52px,min(30cqi,62cqh),120px);border-radius:12px;display:flex;align-items:center;justify-content:center;overflow:hidden;background:linear-gradient(180deg,#1F2752 0 50%,#171E45 50% 100%);box-shadow:0 6px 14px rgb(0 0 0 / .45),inset 0 1px 0 rgb(255 255 255 / .1);perspective:300px}
.cd-tile i{position:absolute;left:0;right:0;top:50%;height:2px;margin-top:-1px;background:rgb(0 0 0 / .5)}
.cd-flip{display:block;color:#fff;font-weight:800;font-size:clamp(30px,min(18cqi,40cqh),76px);line-height:1;font-variant-numeric:tabular-nums;letter-spacing:-.02em;transform-origin:50% 0;animation:cd-flip .45s var(--s-ease-out) both}
.cd-colon{align-self:center;margin-top:-18px;color:#fff;font-size:clamp(22px,10cqi,44px);font-weight:800;opacity:.65;transition:opacity .2s}
.cd-colon.dim{opacity:.2}
.cd-say{margin:0;text-align:center;color:#E0E7FF;font-weight:700}
.cd-say.big{font-size:clamp(18px,8cqi,32px);font-weight:800;color:#fff}
.cd-party{display:flex;flex-direction:column;align-items:center;gap:6px}
.cd-emoji{font-size:clamp(44px,24cqmin,96px);line-height:1;animation:cd-pop .7s var(--s-ease-pop) both}
.cd-who{display:flex;align-items:center;gap:8px;min-height:22px;min-width:0}
.cd-faces{display:flex;padding-left:6px;flex:none}
.cd-faces .s-avatar{margin-left:-6px;box-shadow:0 0 0 2px #0B1030}
.cd-faces > span{animation:cd-pop .45s var(--s-ease-pop) both}
.cd .s-meta{color:#C7D2FE!important;min-width:0}
.cd .s-button{width:100%;font-weight:800;transition:transform .15s var(--s-ease-out)}
.cd .s-button--primary{background:#FDE68A;color:#0B1030;box-shadow:0 3px 0 #C9A93A}
.cd .s-button--secondary{background:rgb(255 255 255 / .12);color:#fff;box-shadow:inset 0 0 0 1.5px rgb(199 210 254 / .5)}
.cd .s-button:active:not(:disabled){transform:scale(.97)}
@keyframes cd-flip{from{transform:rotateX(-80deg);opacity:.2}to{transform:none;opacity:1}}
@keyframes cd-glow{0%,100%{transform:scale(.85);opacity:.25}50%{transform:scale(1.05);opacity:.6}}
@keyframes cd-pop{from{transform:scale(.3);opacity:0}to{transform:none;opacity:1}}
@media (prefers-reduced-motion:reduce){.cd-fw,.cd.on .cd-fw,.cd-flip,.cd-emoji,.cd-faces > span{animation:none}}
`;

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const [mine, setMine] = useOwnState();
  const members = useRoomMembers();
  const now = useNow();
  const haptic = useHaptic();
  const sound = useSound();

  const d = now ? new Date(now) : null;
  const at = EVENT.at ? new Date(EVENT.at) : d ? new Date(d.getFullYear() + 1, 0, 1) : null;
  const target = at?.getTime() ?? 0;
  const left = d ? Math.max(0, target - now) : 0;
  // The day itself, from midnight on: the event has arrived.
  const celebrating = d && now >= target && now < target + 86400000;
  // After the day: said so, and nothing left to wait for (§ 5.80). It used
  // to stand at «0 days 00:00» with the button live for ever.
  const passed = d && now >= target + 86400000;
  const total = Math.floor(left / 1000);
  const dd = Math.floor(total / 86400);
  const hh = Math.floor(total / 3600) % 24, mm = Math.floor(total / 60) % 60, ss = total % 60;

  // By user id: the host's own order differs from phone to phone (§ 5.80).
  const waiting = Object.entries(state.by ?? {}).filter(([, own]) => own?.in).map(([id]) => id).sort();
  const nameOf = (id) => members?.find((m) => m.userId === id)?.displayName ?? id.split(":")[0].replace("@", "");
  const joined = !!mine?.in;
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };

  const toggle = () => {
    if (!at) return;
    const next = !joined;
    haptic(next ? "success" : "light");
    sound(next ? "pop" : "tap");
    const n = waiting.length + (next ? 1 : -1);
    // One action. `countdownTo` rides with the line: the card counts down
    // by itself while the post is not running — a chat scrolled past, media
    // hidden, an app the pool took back (§ 5.79).
    wrote(setMine("in", next, summary({ line: every((w, l) => w.line(said(EVENT.name, l), Math.max(0, n))), countdownTo: at })));
  };

  // The day itself arriving while the post is open: the sky goes off.
  const sky = useRef(null);
  useChanged(celebrating ? 1 : 0, (now) => {
    if (now) burst(sky.current, { from: [0.5, 0.45], count: 36 });
  });

  const when = at ? at.toLocaleString(WORDS[language()] ? language() : "en", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : " ";
  // A split-flap tile: a new number drops over the old one, the way a
  // station board turns.
  const unit = (n, label) => (
    <div className="cd-unit">
      <div className="cd-tile"><span key={n} className="cd-flip">{n}</span><i aria-hidden="true" /></div>
      <small>{label}</small>
    </div>
  );
  const colon = <b className={`cd-colon${ss % 2 ? "" : " dim"}`} aria-hidden="true">:</b>;

  // A night over the town before the big day: fireworks waiting in the sky,
  // a station board counting down, and who is waiting along with you.
  return (
    <Scene theme="night" bg="radial-gradient(120% 80% at 50% 0%, #27306B, #0B1030 70%)" className={`cd${celebrating ? " on" : ""}`}>
      <style>{CSS}</style>
      <svg className="cd-sky" viewBox="0 0 300 300" preserveAspectRatio="xMidYMin meet" aria-hidden="true">
        {FIREWORKS.map((f, i) => (
          <g key={i} className="cd-fw" style={{ transformOrigin: `${f.x}px ${f.y}px`, animationDelay: `${f.delay}s` }}>
            {Array.from({ length: 12 }, (_, k) => {
              const a = (k / 12) * Math.PI * 2;
              return <line key={k} x1={f.x + Math.cos(a) * f.r * 0.35} y1={f.y + Math.sin(a) * f.r * 0.35} x2={f.x + Math.cos(a) * f.r} y2={f.y + Math.sin(a) * f.r} stroke={f.c} strokeWidth="1.6" strokeLinecap="round" />;
            })}
          </g>
        ))}
      </svg>
      <svg className="cd-town" viewBox="0 268 300 32" preserveAspectRatio="none" aria-hidden="true">
        <path d={SKYLINE} fill="#060A24" opacity=".9" />
      </svg>
      <Stack gap={8}>
        <div className="cd-head">
          <Text variant="title" className="cd-title">{said(EVENT.heading)} {EVENT.emoji}</Text>
          <span className="cd-when">{when}</span>
        </div>
        <div className="cd-stage" ref={sky}>
          {!d ? <p className="cd-say">{w.syncing}</p>
            : passed ? <p className="cd-say big">{w.passed(said(EVENT.name))}</p>
            : celebrating ? (
              <div className="cd-party">
                <span className="cd-emoji">{EVENT.emoji}</span>
                <p className="cd-say big">{w.arrived(said(EVENT.name))}</p>
              </div>
            ) : (
              <div className="cd-board">
                {unit(dd, w.days(dd))}{colon}{unit(pad(hh), w.hours)}{colon}{unit(pad(mm), w.minutes)}
              </div>
            )}
        </div>
        {/* Two names and «+N» in the row: every name pushed the digits over
            the button from about a dozen (§ 5.80). */}
        <div className="cd-who">
          {waiting.length > 0 && (
            <span className="cd-faces">
              {waiting.slice(0, 4).map((id) => <span key={id} style={{ display: "flex" }}><Avatar name={nameOf(id)} userId={id} src={members?.find((m) => m.userId === id)?.avatarUrl} size={20} /></span>)}
            </span>
          )}
          <Meta truncate>
            {failed ? w.failed : waiting.length
              ? w.waiting(waiting.slice(0, 2).map((id) => nameOf(id).split(" ")[0]).join(", ") + (waiting.length > 2 ? ` +${waiting.length - 2}` : ""))
              : w.nobody}
          </Meta>
        </div>
        {!passed && (
          <Button onPress={toggle} variant={joined ? "secondary" : "primary"}>
            {joined ? w.joined : w.join}
          </Button>
        )}
      </Stack>
    </Scene>
  );
}
