import { useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Stack, Fill, Row, Text, Meta, Button, Choice, List, Avatar, Square, Only } from "@spiral/ui";

const ROUNDS = 8; // cards in one game
const WAIT_MS = 15 * 60_000; // how long the room waits for someone who was called

// Cards, kept by index so that two people reading in two languages play one
// card. Clean ones: a dare is something a phone in a chat can do.
const TRUTHS = [
  ["Яка їжа вам досі не смакує?", "Какая еда вам до сих пор не нравится?", "What food do you still not like?"],
  ["Яку пісню ви знаєте напам'ять, хоч і не зізнаєтесь?", "Какую песню вы знаете наизусть, хоть и не признаётесь?", "What song do you know by heart but never admit?"],
  ["Що ви зробили б із вільним днем просто зараз?", "Что бы вы сделали со свободным днём прямо сейчас?", "What would you do with a free day right now?"],
  ["Яка ваша найдивніша звичка?", "Какая ваша самая странная привычка?", "What's your oddest habit?"],
  ["Ким ви хотіли стати в дитинстві?", "Кем вы хотели стать в детстве?", "What did you want to be as a child?"],
  ["Який найкращий подарунок ви отримували?", "Какой лучший подарок вы получали?", "What's the best present you ever got?"],
  ["Що ви востаннє гуглили?", "Что вы искали в интернете в последний раз?", "What was the last thing you looked up?"],
  ["Який фільм змусив вас заплакати?", "Какой фильм заставил вас заплакать?", "Which film made you cry?"],
  ["Чого ви боялися в дитинстві?", "Чего вы боялись в детстве?", "What were you afraid of as a child?"],
  ["Який ваш найгучніший провал на кухні?", "Какой ваш самый громкий провал на кухне?", "What's your biggest kitchen disaster?"],
  ["Хто в цьому чаті смішить вас найбільше?", "Кто в этом чате смешит вас больше всех?", "Who in this chat makes you laugh the most?"],
  ["Що ви завжди відкладаєте на потім?", "Что вы всегда откладываете на потом?", "What do you always put off?"],
  ["Який застосунок на телефоні вам соромно показати?", "Какое приложение на телефоне вам стыдно показать?", "Which app on your phone are you shy about?"],
  ["Що вас заспокоює після важкого дня?", "Что вас успокаивает после тяжёлого дня?", "What calms you down after a hard day?"],
  ["Яку маленьку річ ви любите понад усе?", "Какую мелочь вы любите больше всего?", "What small thing do you love most?"],
  ["Де ви побували б, якби квитки були безкоштовні?", "Где бы вы побывали, будь билеты бесплатными?", "Where would you go if tickets were free?"],
  ["Який ваш прихований талант?", "Какой ваш скрытый талант?", "What's your hidden talent?"],
  ["Яку пораду ви дали б собі десять років тому?", "Какой совет вы дали бы себе десять лет назад?", "What advice would you give yourself ten years ago?"],
  ["Що ви робите, коли ніхто не бачить?", "Что вы делаете, когда никто не видит?", "What do you do when nobody's looking?"],
  ["Який ваш улюблений дурнуватий жарт?", "Какая ваша любимая дурацкая шутка?", "What's your favourite silly joke?"],
  ["Без чого ви не поїдете у відпустку?", "Без чего вы не поедете в отпуск?", "What won't you go on holiday without?"],
  ["Яку книжку ви вдавали, що прочитали?", "Какую книгу вы делали вид, что прочитали?", "Which book have you pretended to have read?"],
  ["Який смак морозива найкращий і чому?", "Какой вкус мороженого лучший и почему?", "Which ice cream flavour is the best, and why?"],
  ["Яку тварину ви б завели, якби могли будь-яку?", "Какое животное вы бы завели, если бы могли любое?", "What pet would you have if you could have any?"],
];
const DARES = [
  ["Напишіть у чат комплімент тому, хто над вами в списку", "Напишите в чат комплимент тому, кто над вами в списке", "Write a compliment to whoever's above you in the list"],
  ["Надішліть фото того, що зараз ліворуч від вас", "Отправьте фото того, что сейчас слева от вас", "Send a photo of whatever is on your left"],
  ["Опишіть свій день трьома емодзі", "Опишите свой день тремя эмодзи", "Describe your day in three emoji"],
  ["Запишіть голосове зі звуком улюбленої тварини", "Запишите голосовое со звуком любимого животного", "Send a voice note of your favourite animal's sound"],
  ["Напишіть вірш із двох рядків про цей чат", "Напишите стих из двух строк про этот чат", "Write a two-line poem about this chat"],
  ["Наступне повідомлення напишіть лише великими літерами", "Следующее сообщение напишите только заглавными буквами", "Write your next message in capitals only"],
  ["Вигадайте прізвисько тому, хто грає наступним", "Придумайте прозвище тому, кто играет следующим", "Make up a nickname for whoever plays next"],
  ["Намалюйте кота за 20 секунд і надішліть фото", "Нарисуйте кота за 20 секунд и отправьте фото", "Draw a cat in 20 seconds and send a photo"],
  ["Надішліть останнє смішне фото зі своєї галереї", "Отправьте последнее смешное фото из своей галереи", "Send the last funny photo in your gallery"],
  ["Розкажіть анекдот одним повідомленням", "Расскажите анекдот одним сообщением", "Tell a joke in one message"],
  ["Вгадайте, що зараз робить той, хто грає наступним", "Угадайте, что сейчас делает тот, кто играет следующим", "Guess what the next player is doing right now"],
  ["Напишіть рекламу свого сніданку", "Напишите рекламу своего завтрака", "Write an advert for your breakfast"],
  ["Покажіть вид зі свого вікна", "Покажите вид из своего окна", "Show the view from your window"],
  ["Заспівайте голосовим один рядок будь-якої пісні", "Спойте голосовым одну строчку любой песни", "Sing one line of any song in a voice note"],
  ["Напишіть прогноз погоди для цього чату", "Напишите прогноз погоды для этого чата", "Write a weather forecast for this chat"],
  ["Опишіть сусіда по чату трьома добрими словами", "Опишите соседа по чату тремя добрыми словами", "Describe someone here in three kind words"],
  ["Вигадайте девіз для цього чату", "Придумайте девиз для этого чата", "Make up a motto for this chat"],
  ["Надішліть фото своєї чашки", "Отправьте фото своей чашки", "Send a photo of your mug"],
  ["Напишіть назву фільму про свій тиждень", "Напишите название фильма о своей неделе", "Write the title of a film about your week"],
  ["Наступні три повідомлення пишіть без літери «а»", "Следующие три сообщения пишите без буквы «а»", "Write your next three messages without the letter “a”"],
  ["Розкажіть кумедний випадок за 10 слів", "Расскажите забавный случай за 10 слов", "Tell a funny story in 10 words"],
  ["Зробіть селфі з найкумеднішим виразом обличчя", "Сделайте селфи с самым смешным выражением лица", "Take a selfie with your silliest face"],
  ["Порекомендуйте чату одну пісню", "Порекомендуйте чату одну песню", "Recommend one song to the chat"],
  ["Подякуйте комусь із чату за щось конкретне", "Поблагодарите кого-то из чата за что-то конкретное", "Thank someone here for something specific"],
];
const LANGUAGES = ["uk", "ru", "en"];

// The post's own words, in the language of whoever is looking at it.
const WORDS = {
  uk: {
    title: "Правда чи дія", spin: "Крутнути пляшку", truth: "Правда", dare: "Дія", yourPick: "Вам випало — обирайте", picks: (n) => `Обирає: ${n}`, plays: (n) => `Грає: ${n}`, yours: "Ваша черга",
    done: "Зроблено ✓", pass: "Пас", skip: "Крутнути ще раз", pointed: (n) => `Пляшка вказала на: ${n}`, chose: (n, k) => `${n} обирає: ${k}`, did: (n) => `${n}: зроблено`, passed: (n) => `${n}: пас`, timeUp: "Час вийшов", timedOut: (n) => `${n}: час вийшов`,
    left: (n) => `Лишилося карток: ${n}`, over: "Гру завершено!", most: (n) => `Найсміливіше: ${n}`, tie: "Усі молодці", again: "Нова гра", fresh: "Нова гра — крутіть пляшку", ring: "Коло гравців", bottle: "Пляшка", tally: (d, p) => `✓ ${d} · пас ${p}`, rule: "Пляшка обирає, ви обираєте правду чи дію",
  },
  ru: {
    title: "Правда или действие", spin: "Крутнуть бутылку", truth: "Правда", dare: "Действие", yourPick: "Выпало вам — выбирайте", picks: (n) => `Выбирает: ${n}`, plays: (n) => `Играет: ${n}`, yours: "Ваша очередь",
    done: "Сделано ✓", pass: "Пас", skip: "Крутнуть ещё раз", pointed: (n) => `Бутылка указала на: ${n}`, chose: (n, k) => `${n} выбирает: ${k}`, did: (n) => `${n}: сделано`, passed: (n) => `${n}: пас`, timeUp: "Время вышло", timedOut: (n) => `${n}: время вышло`,
    left: (n) => `Осталось карточек: ${n}`, over: "Игра окончена!", most: (n) => `Смелее всех: ${n}`, tie: "Все молодцы", again: "Новая игра", fresh: "Новая игра — крутите бутылку", ring: "Круг игроков", bottle: "Бутылка", tally: (d, p) => `✓ ${d} · пас ${p}`, rule: "Бутылка выбирает, вы выбираете правду или действие",
  },
  en: {
    title: "Truth or dare", spin: "Spin the bottle", truth: "Truth", dare: "Dare", yourPick: "It's you — pick one", picks: (n) => `${n} is picking`, plays: (n) => `${n}'s turn`, yours: "Your turn",
    done: "Done ✓", pass: "Pass", skip: "Spin again", pointed: (n) => `The bottle points at ${n}`, chose: (n, k) => `${n} picks: ${k}`, did: (n) => `${n}: done`, passed: (n) => `${n} passed`, timeUp: "Time's up", timedOut: (n) => `${n}: time's up`,
    left: (n) => `Cards left: ${n}`, over: "Game over!", most: (n) => `Bravest: ${n}`, tie: "Everyone did well", again: "New game", fresh: "New game — spin the bottle", ring: "Circle of players", bottle: "The bottle", tally: (d, p) => `✓ ${d} · passed ${p}`, rule: "The bottle picks you, you pick truth or dare",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

const CSS = `
.td-bottle { position: absolute; left: 50%; top: 50%; width: 22%; height: 58%; margin-left: -11%; margin-top: -29%; }
.td-spin { transition: transform 2.4s cubic-bezier(0.15, 0.7, 0.2, 1); }
@media (prefers-reduced-motion: reduce) { .td-spin { transition: none; } }
`;

// A green bottle, drawn pointing up.
const Bottle = ({ label }) => (
  <svg viewBox="0 0 40 110" role="img" aria-label={label} style={{ width: "100%", height: "100%", display: "block" }}>
    <path d="M15 2h10v26c0 6 11 12 11 24v48c0 4-3 8-8 8H12c-5 0-8-4-8-8V52c0-12 11-18 11-24z" fill="#15803d" stroke="#052e16" strokeWidth="2" />
    <rect x="13" y="2" width="14" height="8" rx="2" fill="#fbbf24" stroke="#052e16" strokeWidth="2" />
    <path d="M9 56c0-8 5-13 8-18v60H9z" fill="#ffffff" opacity="0.28" />
    <rect x="6" y="64" width="28" height="22" fill="#fef3c7" stroke="#052e16" strokeWidth="1.5" />
  </svg>
);

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const l = LANGUAGES.indexOf(WORDS[language()] ? language() : "en");
  const [state, apply] = useSharedState();
  const members = useRoomMembers();
  const now = useNow(30_000);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const people = members ?? [];
  const first = (id) => (people.find((m) => m.userId === id)?.displayName ?? id?.replace(/^@/, "").split(":")[0] ?? "—").split(" ")[0];
  const spin = isObject(state.spin) ? state.spin : null;
  const card = isObject(state.card) ? state.card : null;
  // A card counts once, under its spin's own key, whoever presses at the time.
  const results = isObject(state.res) ? Object.values(state.res).filter(isObject) : [];
  const played = results.length;
  const did = {}, passed = {};
  for (const r of results) (r.ok ? did : passed)[r.by] = ((r.ok ? did : passed)[r.by] ?? 0) + 1;
  const over = played >= ROUNDS;
  const who = spin?.open ? spin.who : null;
  const mine = who === me;
  // Whoever was called may have left the chat with a dare in hand. The wait is
  // on the host's clock, from the spin or the card, so it is one on every phone.
  const idle = now !== undefined && now - (Number(card?.at ?? spin?.at) || 0) >= WAIT_MS;

  // The ring shows eight at most; whoever the bottle chose is always on it.
  const ring = people.slice(0, 8);
  if (who && !ring.some((m) => m.userId === who)) {
    const chosen = people.find((m) => m.userId === who);
    if (chosen) ring[ring.length - 1] = chosen;
  }
  const seat = (id) => Math.max(0, ring.findIndex((m) => m.userId === id));

  // The bottle turns only when someone spins with the post on screen; on
  // opening it simply points where it pointed.
  const [turning, setTurning] = useState(false);
  useChanged(spin?.n ?? 0, (n) => {
    if (!n) return;
    setTurning(true);
    sound("tick");
    setTimeout(() => setTurning(false), 2500);
  });
  useChanged(over ? "over" : "", (now) => { if (now) { sound("win"); haptic("success"); } });

  const spinIt = () => {
    if (!members) return;
    const pool = people.filter((m) => m.userId !== spin?.who);
    const from = pool.length ? pool : people;
    const chosen = from[Math.floor(Math.random() * from.length)];
    if (!chosen) return;
    const at = seat(chosen.userId) / Math.max(1, ring.length);
    const turns = ((spin?.a ?? 0) - ((spin?.a ?? 0) % 360)) + 360 * 4 + Math.round(at * 360);
    sound("pop");
    haptic("medium");
    apply({ batch: { ops: [{ set: { path: "spin", value: { n: (spin?.n ?? 0) + 1, who: chosen.userId, a: turns, open: true, at: now ?? 0 } } }, { del: { path: "card" } }] } }, summary({ line: every((w) => w.pointed(first(chosen.userId))), turn: chosen.userId === me ? undefined : chosen.userId }));
  };

  const take = (k) => {
    if (!members) return;
    const deck = k === "t" ? TRUTHS : DARES;
    const used = Array.isArray(state[`used${k}`]) ? state[`used${k}`] : [];
    const left = deck.map((_, i) => i).filter((i) => !used.includes(i));
    const pool = left.length ? left : deck.map((_, i) => i);
    const i = pool[Math.floor(Math.random() * pool.length)];
    sound("pick");
    haptic("light");
    apply({ batch: { ops: [{ set: { path: "card", value: { k, i, at: now ?? 0 } } }, { set: { path: `used${k}`, value: left.length ? [...used, i] : [i] } }] } }, summary({ line: every((w) => w.chose(first(me), k === "t" ? w.truth : w.dare)) }));
  };

  const finish = (ok, line) => {
    if (!members) return;
    sound(ok ? "win" : "tap");
    haptic(ok ? "success" : "light");
    apply({ batch: { ops: [{ setIfAbsent: { path: ["res", String(spin.n)], value: { by: me, ok } } }, { del: { path: "card" } }, { set: { path: ["spin", "open"], value: false } }] } }, summary({ line: every(line) }));
  };

  // Anyone can call time on a card left open: it counts as that person's pass,
  // once, under the spin's key, whoever else presses at the time.
  const timeUp = () => {
    if (!members) return;
    sound("tap");
    haptic("light");
    apply({ batch: { ops: [{ setIfAbsent: { path: ["res", String(spin.n)], value: { by: who, ok: false } } }, { del: { path: "card" } }, { set: { path: ["spin", "open"], value: false } }] } }, summary({ line: every((w) => w.timedOut(first(who))) }));
  };

  const again = () => {
    sound("pop");
    apply({ batch: { ops: ["card", "spin", "res"].map((path) => ({ del: { path } })) } }, summary({ line: every((w) => w.fresh) }));
  };

  const cardText = card ? (card.k === "t" ? TRUTHS : DARES)[Number(card.i) % 24]?.[l] : "";
  const tally = people
    .filter((m) => did[m.userId] || passed[m.userId])
    .map((m) => ({ id: m.userId, name: m.displayName, src: m.avatarUrl, d: did[m.userId] ?? 0, p: passed[m.userId] ?? 0 }))
    .sort((a, b) => b.d - a.d || a.p - b.p);
  const best = tally[0] && tally.filter((t) => t.d === tally[0].d).length === 1 ? tally[0] : null;

  const table = (
    <List items={tally} keyOf={(t) => t.id} separated max={3} expandedMax={12}>
      {(t) => (
        <Row between>
          <Row style={{ flex: 1, minWidth: 0 }}>
            <Avatar name={t.name} userId={t.id} src={t.src} size={28} />
            <div style={{ flex: 1, minWidth: 0 }}><Text variant="body" truncate>{t.name}</Text></div>
          </Row>
          <Meta>{w.tally(t.d, t.p)}</Meta>
        </Row>
      )}
    </List>
  );

  // A party circle (§ 5.76): the room's faces around a bottle on the floor.
  const circle = (
    <Square>
      <div role="group" aria-label={w.ring} style={{ position: "absolute", inset: 0, borderRadius: "50%", background: "radial-gradient(circle, rgb(255 255 255 / 0.16), rgb(255 255 255 / 0.04) 70%)" }}>
        {ring.map((m, i) => {
          const t = (i / Math.max(1, ring.length)) * Math.PI * 2;
          const here = m.userId === spin?.who;
          return (
            <div key={m.userId} style={{ position: "absolute", left: `${50 + Math.sin(t) * 40}%`, top: `${50 - Math.cos(t) * 40}%`, transform: "translate(-50%, -50%)", borderRadius: "50%", boxShadow: here ? "0 0 0 3px #fde047" : "none" }}>
              <Avatar name={m.displayName} userId={m.userId} src={m.avatarUrl} size={30} />
            </div>
          );
        })}
        <div className={`td-bottle${turning ? " td-spin" : ""}`} style={{ transform: `rotate(${spin?.a ?? 0}deg)` }}><Bottle label={w.bottle} /></div>
      </div>
    </Square>
  );

  return (
    <Scene theme="party">
      <style>{CSS}</style>
      <Stack>
        <Row between>
          <Text variant="title" truncate>{over ? w.over : mine ? w.yours : who ? w.plays(first(who)) : w.title}</Text>
          {!over && <span className="s-chip" style={{ marginRight: 34, flex: "none" }}>{`${played}/${ROUNDS}`}</span>}
        </Row>
        {over ? (
          <>
            <Fill scroll>{table}</Fill>
            <Meta truncate>{best ? w.most(first(best.id)) : w.tie}</Meta>
            <Button onPress={again}>{w.again}</Button>
          </>
        ) : card ? (
          <>
            <Fill>
              <Stack center gap={8}>
                <span className="s-chip">{card.k === "t" ? w.truth : w.dare}</span>
                <Text variant="title" align="center">{cardText}</Text>
              </Stack>
            </Fill>
            {mine ? (
              <Row gap={6}>
                <div style={{ flex: 2, display: "grid" }}><Button onPress={() => finish(true, (w) => w.did(first(me)))}>{w.done}</Button></div>
                <div style={{ flex: 1, display: "grid" }}><Button variant="secondary" onPress={() => finish(false, (w) => w.passed(first(me)))}>{w.pass}</Button></div>
              </Row>
            ) : (
              <Row between gap={6}>
                <div style={{ flex: 1, minWidth: 0 }}><Meta truncate>{w.left(ROUNDS - played)}</Meta></div>
                {idle && <Button variant="secondary" onPress={timeUp}>{w.timeUp}</Button>}
              </Row>
            )}
          </>
        ) : who ? (
          <>
            {mine ? (
              <Fill>
                <Stack center>
                  <Text variant="body" align="center">{w.yourPick}</Text>
                  <Choice label={`🗣 ${w.truth}`} onPress={() => take("t")} />
                  <Choice label={`🎭 ${w.dare}`} onPress={() => take("d")} />
                </Stack>
              </Fill>
            ) : (
              <>
                {circle}
                <Meta truncate>{w.picks(first(who))}</Meta>
                {idle ? <Button variant="secondary" onPress={spinIt}>{w.skip}</Button> : <Only in="expanded"><Button variant="secondary" onPress={spinIt}>{w.skip}</Button></Only>}
              </>
            )}
          </>
        ) : (
          <>
            {circle}
            <Meta truncate>{played ? w.left(ROUNDS - played) : w.rule}</Meta>
            <Button onPress={spinIt} disabled={!members}>{w.spin}</Button>
          </>
        )}
        <Only in="expanded">{!over && tally.length > 0 && <Fill scroll>{table}</Fill>}</Only>
      </Stack>
    </Scene>
  );
}
