import { useState } from "react";
import { Spiral, useSharedState, useOwnState, useRoomMembers, useChanged, summary } from "@spiral/sdk";
import { Scene, Text, Stack, Meta, Only, List, Avatar, Row } from "@spiral/ui";

const MOOD_IDS = ["great", "good", "meh", "sad", "tired"];
const EMOJI = { great: "😄", good: "🙂", meh: "😐", sad: "😔", tired: "😫" };
// Each mood's own face and colour — by meaning, not by position: a sun for
// great, a raincloud blue for sad, a grey for tired.
const SKIN = { great: "#FFC83D", good: "#7BD88F", meh: "#C9B6F2", sad: "#7FB2F0", tired: "#B9BCC8" };
const COLUMN = { great: "#F6A609", good: "#2FB45A", meh: "#8E6CE0", sad: "#3A80E0", tired: "#7C8195" };
// Eyes and a mouth, drawn: what a face says without a font's emoji.
const FACES = {
  great: { eyes: "M12 16 q2.5 -3 5 0 M23 16 q2.5 -3 5 0", mouth: "M11 23 q9 11 18 0 z", fill: true },
  good: { dots: true, mouth: "M13 24 q7 6 14 0" },
  meh: { dots: true, mouth: "M13 25.5 h14" },
  sad: { dots: true, mouth: "M13 28 q7 -6 14 0" },
  tired: { eyes: "M11.5 17 h5.5 M23 17 h5.5", mouth: "M15 26.5 q5 -3 10 0 q-5 3 -10 0 z", fill: true },
};
const Face = ({ id }) => {
  const f = FACES[id];
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" style={{ width: "100%", height: "100%", display: "block", overflow: "visible" }}>
      <circle cx="20" cy="21" r="18" fill="rgb(0 0 0 / .12)" />
      <circle cx="20" cy="19.5" r="18" fill={SKIN[id]} />
      <circle cx="14" cy="13" r="6" fill="rgb(255 255 255 / .35)" />
      {id === "great" && <><circle cx="9.5" cy="22" r="2.6" fill="#FF8A65" opacity=".55" /><circle cx="30.5" cy="22" r="2.6" fill="#FF8A65" opacity=".55" /></>}
      {f.dots && <><circle cx="14.5" cy="16" r="2.2" fill="#2A2340" /><circle cx="25.5" cy="16" r="2.2" fill="#2A2340" /></>}
      {f.eyes && <path d={f.eyes} stroke="#2A2340" strokeWidth="2.2" strokeLinecap="round" fill="none" />}
      <path d={f.mouth} stroke="#2A2340" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill={f.fill ? "#2A2340" : "none"} />
      {id === "sad" && <path d="M29 19 q-1.8 3.2 0 4.2 q1.8 -1 0 -4.2 z" fill="#2563EB" />}
    </svg>
  );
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
    title: "Який у тебе настрій?",
    labels: { great: "Чудово", good: "Добре", meh: "Так собі", sad: "Сумно", tired: "Втома" },
    votes: (n) => `${n} ${slavic(n, "голос", "голоси", "голосів")}`,
    most: "найбільше",
    hint: "Обери обличчя — побачиш, як у всіх",
    line: (n) => `Настрій дня: ${n} ${slavic(n, "голос", "голоси", "голосів")}`,
  },
  ru: {
    failed: "Не удалось записать — попробуйте ещё раз",
    title: "Какое у тебя настроение?",
    labels: { great: "Отлично", good: "Хорошо", meh: "Так себе", sad: "Грустно", tired: "Устал(а)" },
    votes: (n) => `${n} ${slavic(n, "голос", "голоса", "голосов")}`,
    most: "больше всего",
    hint: "Выбери лицо — увидишь, как у всех",
    line: (n) => `Настроение дня: ${n} ${slavic(n, "голос", "голоса", "голосов")}`,
  },
  en: {
    failed: "Couldn't save that — try again",
    title: "How are you feeling?",
    labels: { great: "Great", good: "Good", meh: "So-so", sad: "Sad", tired: "Tired" },
    votes: (n) => `${n} ${n === 1 ? "vote" : "votes"}`,
    most: "mostly",
    hint: "Pick a face — see how everyone is",
    line: (n) => `Mood of the day: ${n} ${n === 1 ? "vote" : "votes"}`,
  },
};

// The viewer's language — or, from a runtime older than the host saying it,
// the frame's own, which is the phone's.
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
// The line an action writes to the card, once per language, so each reader's
// phone shows its own (§ 5.68).
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));

// A morning sky: five faces on the ground, and over each a column in its
// colour that rises with every vote for it.
const CSS = `
.md{--md-ink:#2A2340}
.md-title{color:var(--md-ink)!important;font-family:ui-rounded,-apple-system,system-ui,sans-serif!important;font-weight:800!important;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;line-height:1.15!important;min-width:0}
.md-sun{flex:none;width:22px;height:22px;border-radius:50%;background:radial-gradient(circle at 40% 35%,#FFF1B8,#FFC83D 65%);box-shadow:0 0 0 5px rgb(255 200 61 / .25),0 0 18px 6px rgb(255 200 61 / .35)}
.md-cols{flex:1 1 0;min-height:0;display:flex;gap:clamp(2px,1cqi,8px);align-items:stretch}
.md-col{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;gap:3px;cursor:pointer;border-radius:16px;padding:4px 1px 3px;transition:background .2s,transform .18s var(--s-ease-out);-webkit-tap-highlight-color:transparent}
.md-col:active{transform:scale(.96)}
.md-col.mine{background:rgb(255 255 255 / .6);box-shadow:inset 0 0 0 2px var(--md-ink)}
.md-track{position:relative;flex:1 1 0;min-height:14px;width:64%;border-radius:10px;background:rgb(255 255 255 / .45);overflow:hidden}
.md-fill{position:absolute;inset:0;transform-origin:50% 100%;border-radius:10px;transition:transform .7s var(--s-ease-out)}
.md-n{position:absolute;left:0;right:0;bottom:3px;text-align:center;font-weight:800;font-size:clamp(11px,3.8cqi,15px);color:var(--md-ink);font-variant-numeric:tabular-nums}
.md-n.on{color:#fff}
.md-face{flex:none;width:min(88%,15cqi,26cqh);aspect-ratio:1}
.md-face.pop{animation:md-pop .55s var(--s-ease-pop)}
.md-lbl{flex:none;max-width:100%;font-size:clamp(11px,3.2cqi,13px);font-weight:600;letter-spacing:-.02em;color:var(--md-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.md .s-meta{color:#4A3F66!important;justify-content:center}
@keyframes md-pop{0%{transform:scale(1)}35%{transform:scale(1.28) rotate(-8deg)}65%{transform:scale(.94) rotate(4deg)}100%{transform:scale(1)}}
html[data-spiral-viewport="expanded"] .md-cols{flex:0 0 46%}
`;

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const MOODS = MOOD_IDS.map((id) => ({ id, emoji: EMOJI[id], label: w.labels[id] }));
  const [state] = useSharedState();
  const [mine, setMine] = useOwnState();
  const members = useRoomMembers();
  const by = state?.by ?? {};
  // By user id: the host's own order differs from phone to phone (§ 5.80).
  const entries = Object.entries(by)
    .filter(([, own]) => MOODS.some((m) => m.id === own?.mood))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const total = entries.length;
  const count = (id) => entries.filter(([, own]) => own.mood === id).length;
  // «Most of all» only when one mood is ahead: on a tie it named whichever
  // came first in the list.
  const most = Math.max(0, ...MOODS.map((m) => count(m.id)));
  const leaders = MOODS.filter((m) => count(m.id) === most);
  const top = total && leaders.length === 1 ? leaders[0] : null;

  // The face just picked pops — when it is picked, not every time the post
  // opens: the class followed the state, and the state arrives after the
  // first frame (§ 5.80).
  const [popped, setPopped] = useState(null);
  useChanged(mine?.mood ?? "", (now) => setPopped(now || null));
  // A write the host turned away (offline, say): the runtime has already put
  // it back, and the post says so until the next one.
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== "full") setFailed(true); });
    return write;
  };

  const pick = (m) => {
    if (mine?.mood === m.id) return;
    const n = total + (mine?.mood ? 0 : 1);
    wrote(setMine("mood", m.id, summary({ line: every((w) => w.line(n)) })));
  };

  const nameOf = (id) => members?.find((p) => p.userId === id)?.displayName ?? id.split(":")[0].slice(1);

  return (
    <Scene theme="sky" bg="linear-gradient(180deg, #FFE0BD 0%, #FFD3DF 48%, #CFE2FF 100%)" className="md">
      <style>{CSS}</style>
      <Stack gap={8}>
        <Row between align="center">
          <Text variant="title" className="md-title">{w.title}</Text>
          <span className="md-sun" aria-hidden="true" />
        </Row>
        <div className="md-cols">
          {MOODS.map((m) => {
            const picked = mine?.mood === m.id;
            const share = total ? count(m.id) / total : 0;
            return (
              <div key={m.id} role="button" aria-label={m.label} aria-pressed={picked} onClick={() => pick(m)} className={`md-col${picked ? " mine" : ""}`}>
                <div className="md-track">
                  <div className="md-fill" style={{ background: COLUMN[m.id], transform: `scaleY(${share})` }} />
                  <span className={`md-n${share > 0.25 ? " on" : ""}`}>{count(m.id)}</span>
                </div>
                <div className={`md-face${picked && popped === m.id ? " pop" : ""}`}><Face id={m.id} /></div>
                <span className="md-lbl">{m.label}</span>
              </div>
            );
          })}
        </div>
        <Meta>
          {failed ? w.failed : total ? (top ? `${w.votes(total)} · ${w.most} ${top.emoji} ${top.label}` : `${w.votes(total)} · ${leaders.map((m) => m.emoji).join(" ")}`) : w.hint}
        </Meta>
        <Only in="expanded">
          <List items={entries} keyOf={([id]) => id} separated max={20} expandedMax={50}>
            {([id, own]) => {
              const m = MOODS.find((x) => x.id === own.mood);
              return (
                <Row between>
                  <Row>
                    <Avatar name={nameOf(id)} userId={id} src={members?.find((p) => p.userId === id)?.avatarUrl} size={28} />
                    <Text variant="body">{nameOf(id)}</Text>
                  </Row>
                  <Row gap={6} align="center">
                    <span style={{ width: 22, height: 22, display: "block" }}><Face id={m.id} /></span>
                    <Text variant="body">{m.label}</Text>
                  </Row>
                </Row>
              );
            }}
          </List>
        </Only>
      </Stack>
    </Scene>
  );
}
