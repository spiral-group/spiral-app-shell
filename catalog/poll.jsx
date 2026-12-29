import { useEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useOwnState, useRoomMembers, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Choice, Stack, Row, Avatar } from "@spiral/ui";

// THE OWNER'S WORDS. The agent writes them from the owner's answer — the
// question and its options — as plain strings in the owner's language: one
// language, as written, for every reader. Until then they are the
// catalogue's example, a weekend trip, and an example speaks each viewer's
// language ({ uk, ru, en }, read through `said`, § 5.81).
const QUESTION = { uk: "Куди їдемо на вихідні?", ru: "Куда едем на выходные?", en: "Where shall we go this weekend?" };
const OPTIONS = [
  { id: "lviv", label: { uk: "Львів", ru: "Львов", en: "Lviv" } },
  { id: "karpaty", label: { uk: "Карпати", ru: "Карпаты", en: "The Carpathians" } },
  { id: "odesa", label: { uk: "Одеса", ru: "Одесса", en: "Odesa" } },
];

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: { votes: (n) => `Голосів: ${n}`, none: "Ще ніхто не голосував", tap: "Торкніться варіанта", change: "голос можна змінити", failed: "Не вдалося записати — спробуйте ще раз", line: (n) => `голосів: ${n}` },
  ru: { votes: (n) => `Голосов: ${n}`, none: "Пока никто не голосовал", tap: "Коснитесь варианта", change: "голос можно изменить", failed: "Не удалось записать — попробуйте ещё раз", line: (n) => `голосов: ${n}` },
  en: { votes: (n) => `Votes: ${n}`, none: "No votes yet", tap: "Tap an option", change: "you can change your vote", failed: "Couldn't save that — try again", line: (n) => `votes: ${n}` },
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

const shortId = (id) => String(id).replace(/^@/, "").split(":")[0];

// Paper-white cards on a pale sky; each bar fills from the left in the
// poll's blue, the leader a shade deeper.
const CSS = `
@property --pl-pct{syntax:"<integer>";inherits:false;initial-value:0}
.pl{--pl-ink:#1C2340;--pl-blue:#2E6BE6}
.pl-title{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;min-width:0;line-height:1.15!important;color:var(--pl-ink)!important;font-family:ui-rounded,-apple-system,system-ui,sans-serif!important;font-weight:800!important}
.pl-count{flex:none;font-size:clamp(11px,3.5cqi,13px);font-weight:700;padding:3px 9px;border-radius:999px;background:rgb(28 35 64 / .08);color:var(--pl-ink);font-variant-numeric:tabular-nums}
.pl-opts{flex:1 1 0;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:clamp(5px,2.2cqi,10px)}
.pl .s-choice{flex:1 1 0;min-height:30px;max-height:clamp(40px,14cqi,58px);padding:0 clamp(10px,4cqi,16px);border-radius:clamp(12px,4.4cqi,18px);border:2px solid transparent;background:#fff;overflow:hidden;box-shadow:0 1px 4px rgb(28 35 64 / .07);transition:border-color .2s,transform .18s var(--s-ease-out)}
.pl .s-choice:active:not(:disabled){transform:scale(.98);background:#fff}
.pl .s-choice--picked{border-color:var(--pl-blue)}
.pl .s-choice__label{position:static;display:flex;align-items:center;gap:8px;min-width:0;height:100%}
.pl-fill{position:absolute;inset:0;transform-origin:0 50%;transform:scaleX(0);background:rgb(46 107 230 / .16);pointer-events:none;transition:transform 1s var(--s-ease-out)}
.pl-fill.lead{background:rgb(46 107 230 / .26)}
.pl-lbl{position:relative;flex:1 1 auto;min-width:0;font-weight:650;font-size:clamp(13px,4.2cqi,17px);color:var(--pl-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pl-lbl b{color:var(--pl-blue);font-weight:800}
.pl-avs{position:relative;display:flex;flex:none;padding-left:6px}
.pl-avs .s-avatar{margin-left:-6px;box-shadow:0 0 0 2px #fff}
.pl-more{margin-left:2px;font-size:11px;font-weight:700;color:#4B5578;align-self:center}
.pl-pc{position:relative;flex:none;min-width:3.2em;text-align:right;font-weight:800;font-size:clamp(13px,4.2cqi,17px);color:var(--pl-ink);font-variant-numeric:tabular-nums;opacity:0;transition:opacity .3s,--pl-pct 1s var(--s-ease-out);counter-reset:pl var(--pl-pct)}
.pl-pc::after{content:counter(pl) "%"}
.pl-shown .pl-pc{opacity:1}
.pl-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
html[data-spiral-viewport="expanded"] .pl .s-choice{max-height:68px}
html[data-spiral-viewport="expanded"] .pl-opts{gap:12px;justify-content:center}
html[data-spiral-viewport="expanded"] .pl-avs .s-avatar{transform:scale(1.25)}
.pl-hint{min-height:18px;text-align:center;font-size:clamp(11px,3.6cqi,14px);color:#4B5578;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@keyframes pl-pop{0%{transform:scale(0)}60%{transform:scale(1.18)}100%{transform:scale(1)}}
.pl-avs .pl-in{animation:pl-pop .45s var(--s-ease-pop) both}
`;

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state] = useSharedState();
  const [mine, setMine] = useOwnState();
  const members = useRoomMembers();
  const sound = useSound();
  const haptic = useHaptic();
  // A vote the host turned away (offline, say): the runtime has already put
  // the old pick back, and the hint says so until the next tap.
  const [failed, setFailed] = useState(false);

  const nameOf = (userId) => {
    const m = Array.isArray(members) ? members.find((x) => x.userId === userId) : undefined;
    return m?.displayName || shortId(userId);
  };
  const avatarOf = (userId) => (Array.isArray(members) ? members.find((x) => x.userId === userId)?.avatarUrl : undefined);

  // By user id: the host's own order is its dictionary's, and differs from
  // phone to phone (§ 5.80).
  const entries = Object.entries(state?.by ?? {})
    .map(([userId, own]) => [userId, own?.vote])
    .filter(([, v]) => OPTIONS.some((o) => o.id === v))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const total = entries.length;
  const votersOf = (id) => entries.filter(([, v]) => v === id).map(([u]) => u);
  const counts = OPTIONS.map((o) => votersOf(o.id).length);
  const top = Math.max(0, ...counts);

  // The shares are the viewer's to see once they have voted: the bars grow
  // in from nothing, one after another, the first time they appear.
  const voted = OPTIONS.some((o) => o.id === mine?.vote);
  const [shown, setShown] = useState(false);
  const revealed = useRef(false);
  useEffect(() => {
    // A vote the host turned away takes the shares back with it, so the next
    // vote grows them in again.
    if (!voted) {
      revealed.current = false;
      setShown(false);
      return undefined;
    }
    if (revealed.current) return undefined;
    revealed.current = true;
    // One frame at zero, so the bars have somewhere to grow from.
    const t = setTimeout(() => setShown(true), 30);
    return () => clearTimeout(t);
  }, [voted]);
  const open = shown && voted;

  // Whose faces are new since the last look: they pop in.
  const seen = useRef(null);
  const before = seen.current;
  useEffect(() => {
    seen.current = new Set(entries.map(([u, v]) => `${u}:${v}`));
  });

  const pick = (id) => {
    if (mine?.vote === id) return;
    const next = total + (mine?.vote ? 0 : 1);
    sound("pop");
    haptic("light");
    setFailed(false);
    // The count alone: the chat shows this line after the voter's name, also to
    // those who have not voted, and which option it was is theirs to see after.
    Promise.resolve(setMine("vote", id, summary({ line: every((w) => w.line(next)) }))).catch((e) => {
      // A full post: the runtime says so itself.
      if (e?.code !== "full") setFailed(true);
    });
  };

  return (
    <Scene theme="sky" bg="linear-gradient(180deg, #F5F7FE, #E5ECFA)" className={`pl${open ? " pl-shown" : ""}`}>
      <style>{CSS}</style>
      <Stack gap={8}>
        <Row between align="center">
          <Text variant="title" className="pl-title">{said(QUESTION)}</Text>
          {total > 0 && <span className="pl-count">{total}</span>}
        </Row>
        <div className="pl-opts">
          {OPTIONS.map((o, i) => {
            const ids = votersOf(o.id);
            const share = open && total ? ids.length / total : 0;
            const pct = Math.round(share * 100);
            const names = ids.map((u) => nameOf(u));
            return (
              <Choice
                key={o.id}
                picked={mine?.vote === o.id}
                onPress={() => pick(o.id)}
                label={
                  <>
                    <span
                      className={`pl-fill${open && ids.length === top && top > 0 ? " lead" : ""}`}
                      style={{ transform: `scaleX(${share})`, transitionDelay: `${i * 90}ms` }}
                    />
                    <span className="pl-lbl">{said(o.label)}{mine?.vote === o.id ? <b> ✓</b> : null}</span>
                    {/* Who voted for what, and the share, only once the viewer has
                        voted — for the eye and for VoiceOver alike: before it,
                        faces and names would say which option leads. */}
                    {voted && (
                      <span className="pl-avs" aria-hidden="true">
                        {ids.slice(0, 3).map((u, k) => (
                          <span key={u} className={before && !before.has(`${u}:${o.id}`) ? "pl-in" : undefined} style={{ display: "flex", animationDelay: `${(shown ? 0 : 450) + i * 90 + k * 50}ms` }}>
                            <Avatar name={nameOf(u)} userId={u} src={avatarOf(u)} size={20} />
                          </span>
                        ))}
                        {ids.length > 3 && <span className="pl-more">+{ids.length - 3}</span>}
                      </span>
                    )}
                    <span className="pl-pc" style={{ "--pl-pct": pct, transitionDelay: `0ms, ${i * 90}ms` }} aria-hidden="true" />
                    {/* What VoiceOver reads: the share, how many votes, then two names and «+N» (§ 5.80). */}
                    {voted && (
                      <span className="pl-sr">
                        {` · ${Math.round((total ? ids.length / total : 0) * 100)}%`}
                        {names.length ? ` · ${w.votes(names.length)} · ${names.slice(0, 2).map((n) => n.split(" ")[0]).join(", ")}${names.length > 2 ? ` +${names.length - 2}` : ""}` : ""}
                      </span>
                    )}
                  </>
                }
              />
            );
          })}
        </div>
        <div className="pl-hint">
          {failed ? w.failed : <>{total ? w.votes(total) : w.none} · {voted ? w.change : w.tap}</>}
        </div>
      </Stack>
    </Scene>
  );
}
