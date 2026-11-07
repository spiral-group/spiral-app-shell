import { Spiral, useSharedState, useOwnState, useRoomMembers, useViewport, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Fill, Grid, Row, Text, Meta, Button, Choice, Avatar } from "@spiral/ui";

// The questions, by index, so two people reading in two languages vote on
// one. Each finishes «Who is most likely to…».
const PROMPTS = [
  { uk: "спізниться на власне весілля", ru: "опоздает на собственную свадьбу", en: "be late to their own wedding" },
  { uk: "виживе на безлюдному острові", ru: "выживет на необитаемом острове", en: "survive on a desert island" },
  { uk: "стане мером міста", ru: "станет мэром города", en: "become the mayor" },
  { uk: "забуде паспорт в аеропорту", ru: "забудет паспорт в аэропорту", en: "forget their passport at the airport" },
  { uk: "з'їсть останній шматок піци", ru: "съест последний кусок пиццы", en: "eat the last slice of pizza" },
  { uk: "засне в кіно", ru: "уснёт в кино", en: "fall asleep at the cinema" },
  { uk: "раптово розбагатіє", ru: "внезапно разбогатеет", en: "get rich overnight" },
  { uk: "заведе десять котів", ru: "заведёт десять котов", en: "end up with ten cats" },
  { uk: "напише книжку", ru: "напишет книгу", en: "write a book" },
  { uk: "напише не в той чат", ru: "напишет не в тот чат", en: "post in the wrong chat" },
];

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    who: "Хто найімовірніше…", votes: (a, all) => `Голосів ${a} з ${all}`, pick: "Торкніться людини", next: "Далі", more: (n) => `ще ${n} — відкрийте пост`,
    decided: (n) => `${n} — це про тебе! 🏆`, tied: "Нічия — сперечайтеся 😄", voted: (n) => `${n} голосує`, fresh: "Нове питання: хто найімовірніше…",
    verdict: (n, p) => `Кімната вирішила: ${n} — ${p}`,
  },
  ru: {
    who: "Кто скорее всего…", votes: (a, all) => `Голосов ${a} из ${all}`, pick: "Коснитесь человека", next: "Дальше", more: (n) => `ещё ${n} — откройте пост`,
    decided: (n) => `${n} — это про тебя! 🏆`, tied: "Ничья — спорьте 😄", voted: (n) => `${n} голосует`, fresh: "Новый вопрос: кто скорее всего…",
    verdict: (n, p) => `Комната решила: ${n} — ${p}`,
  },
  en: {
    who: "Who's most likely to…", votes: (a, all) => `${a} of ${all} voted`, pick: "Tap a person", next: "Next", more: (n) => `${n} more — open the post`,
    decided: (n) => `${n}, that's you! 🏆`, tied: "A tie — argue it out 😄", voted: (n) => `${n} voted`, fresh: "New question: who's most likely to…",
    verdict: (n, p) => `The room decided: ${n} would ${p}`,
  },
};

const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w, l)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const [state, apply] = useSharedState();
  const [own, setOwn] = useOwnState();
  const members = useRoomMembers();
  const { mode } = useViewport();
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const people = members ?? [];
  const first = (m) => (m?.displayName ?? "").split(" ")[0];

  const round = Number(state.round) || 0;
  const prompt = PROMPTS[(Number(state.at) || 0) % PROMPTS.length];

  // A vote names its round, so a new question needs nobody's old vote
  // cleared: there is only ever one per person, and only this round's count.
  const votes = Object.entries(isObject(state.by) ? state.by : {})
    .map(([id, slice]) => [id, isObject(slice) && isObject(slice.vote) && slice.vote.r === round ? slice.vote.id : null])
    .filter(([, id]) => people.some((m) => m.userId === id));
  const countFor = (id) => votes.filter(([, v]) => v === id).length;
  const myVote = isObject(own.vote) && own.vote.r === round ? own.vote.id : null;
  const top = Math.max(0, ...people.map((m) => countFor(m.userId)));
  const leaders = people.filter((m) => top > 0 && countFor(m.userId) === top);
  const everyone = people.length > 0 && votes.length >= people.length;
  const shown = people.slice(0, mode === "row" ? 6 : 40);

  useChanged(everyone ? round + 1 : 0, (now) => {
    if (now) sound("win");
  });

  const vote = (m) => {
    if (myVote === m.userId) return;
    sound("pick");
    haptic("light");
    const count = (id) => votes.filter(([voter, v]) => v === id && voter !== me).length + (id === m.userId ? 1 : 0);
    const last = !myVote && votes.length + 1 >= people.length;
    const most = Math.max(...people.map((p) => count(p.userId)));
    const winners = people.filter((p) => count(p.userId) === most);
    const single = last && winners.length === 1 ? winners[0] : null;
    setOwn("vote", { r: round, id: m.userId }, summary({
      line: myVote ? undefined : every((w, l) => (single ? w.verdict(first(single), prompt[l]) : w.voted(first(people.find((p) => p.userId === me))))),
      mention: single && single.userId !== me ? single.userId : undefined,
    }))?.catch?.(() => {});
  };

  const next = () => {
    sound("pop");
    haptic("medium");
    const at = (Number(state.at) || 0) + 1 + Math.floor(Math.random() * 3);
    apply({ batch: { ops: [{ set: { path: "round", value: round + 1 } }, { set: { path: "at", value: at } }] } }, summary({ line: every((w) => w.fresh) }));
  };

  const status = everyone
    ? leaders.length === 1 ? w.decided(first(leaders[0])) : w.tied
    : myVote ? w.votes(votes.length, people.length) : w.pick;

  // A party (§ 5.76): the room's own faces are the answers. The bars stay
  // hidden until the viewer has voted, so nobody votes with the crowd.
  return (
    <Scene theme="party">
      <Stack>
        <div>
          <Text variant="caption">{w.who}</Text>
          <Text variant="title">{prompt[language()] ?? prompt.en}</Text>
        </div>
        <Fill scroll>
          <div style={{ marginBlock: "auto" }}>
          <Grid cols={2}>
            {shown.map((m) => {
              const n = countFor(m.userId);
              return (
                <Choice
                  key={m.userId}
                  onPress={() => vote(m)}
                  picked={myVote === m.userId}
                  label={
                    <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                      <Avatar name={m.displayName} userId={m.userId} src={m.avatarUrl} size={24} />
                      <span className="s-truncate">{first(m)}</span>
                    </span>
                  }
                  {...(myVote ? { share: votes.length ? n / votes.length : 0, detail: String(n) } : {})}
                />
              );
            })}
          </Grid>
          </div>
        </Fill>
        <Row between>
          <Meta truncate>{people.length > shown.length ? w.more(people.length - shown.length) : status}</Meta>
          {myVote && <Button variant={everyone ? "primary" : "secondary"} onPress={next}>{w.next}</Button>}
        </Row>
      </Stack>
    </Scene>
  );
}
