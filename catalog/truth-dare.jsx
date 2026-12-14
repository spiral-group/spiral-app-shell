import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Spiral, useSharedState, useRoomMembers, useNow, useChanged, useSound, useHaptic, summary } from '@spiral/sdk';
import { Scene, Text, Button, Only } from '@spiral/ui';
import { animate, burst, crossings, EASE } from '@spiral/play';

const ROUNDS = 8;
const WAIT_MS = 15 * 60_000;

const TRUTHS = `
Яка їжа вам досі не смакує?|Какая еда вам до сих пор не нравится?|What food do you still not like?
Яку пісню ви знаєте напам'ять, хоч і не зізнаєтесь?|Какую песню вы знаете наизусть, хоть и не признаётесь?|What song do you know by heart but never admit?
Що ви зробили б із вільним днем просто зараз?|Что бы вы сделали со свободным днём прямо сейчас?|What would you do with a free day right now?
Яка ваша найдивніша звичка?|Какая ваша самая странная привычка?|What's your oddest habit?
Ким ви хотіли стати в дитинстві?|Кем вы хотели стать в детстве?|What did you want to be as a child?
Який найкращий подарунок ви отримували?|Какой лучший подарок вы получали?|What's the best present you ever got?
Що ви востаннє гуглили?|Что вы искали в интернете в последний раз?|What was the last thing you looked up?
Який фільм змусив вас заплакати?|Какой фильм заставил вас заплакать?|Which film made you cry?
Чого ви боялися в дитинстві?|Чего вы боялись в детстве?|What were you afraid of as a child?
Який ваш найгучніший провал на кухні?|Какой ваш самый громкий провал на кухне?|What's your biggest kitchen disaster?
Хто в цьому чаті смішить вас найбільше?|Кто в этом чате смешит вас больше всех?|Who in this chat makes you laugh the most?
Що ви завжди відкладаєте на потім?|Что вы всегда откладываете на потом?|What do you always put off?
Який застосунок на телефоні вам соромно показати?|Какое приложение на телефоне вам стыдно показать?|Which app on your phone are you shy about?
Що вас заспокоює після важкого дня?|Что вас успокаивает после тяжёлого дня?|What calms you down after a hard day?
Яку маленьку річ ви любите понад усе?|Какую мелочь вы любите больше всего?|What small thing do you love most?
Де ви побували б, якби квитки були безкоштовні?|Где бы вы побывали, будь билеты бесплатными?|Where would you go if tickets were free?
Який ваш прихований талант?|Какой ваш скрытый талант?|What's your hidden talent?
Яку пораду ви дали б собі десять років тому?|Какой совет вы дали бы себе десять лет назад?|What advice would you give yourself ten years ago?
Що ви робите, коли ніхто не бачить?|Что вы делаете, когда никто не видит?|What do you do when nobody's looking?
Який ваш улюблений дурнуватий жарт?|Какая ваша любимая дурацкая шутка?|What's your favourite silly joke?
Без чого ви не поїдете у відпустку?|Без чего вы не поедете в отпуск?|What won't you go on holiday without?
Яку книжку ви вдавали, що прочитали?|Какую книгу вы делали вид, что прочитали?|Which book have you pretended to have read?
Який смак морозива найкращий і чому?|Какой вкус мороженого лучший и почему?|Which ice cream flavour is the best, and why?
Яку тварину ви б завели, якби могли будь-яку?|Какое животное вы бы завели, если бы могли любое?|What pet would you have if you could have any?`.trim().split("\n").map((r) => r.split('|'));
const DARES = `
Напишіть у чат комплімент тому, хто над вами в списку|Напишите в чат комплимент тому, кто над вами в списке|Write a compliment to whoever's above you in the list
Надішліть фото того, що зараз ліворуч від вас|Отправьте фото того, что сейчас слева от вас|Send a photo of whatever is on your left
Опишіть свій день трьома емодзі|Опишите свой день тремя эмодзи|Describe your day in three emoji
Запишіть голосове зі звуком улюбленої тварини|Запишите голосовое со звуком любимого животного|Send a voice note of your favourite animal's sound
Напишіть вірш із двох рядків про цей чат|Напишите стих из двух строк про этот чат|Write a two-line poem about this chat
Наступне повідомлення напишіть лише великими літерами|Следующее сообщение напишите только заглавными буквами|Write your next message in capitals only
Вигадайте прізвисько тому, хто грає наступним|Придумайте прозвище тому, кто играет следующим|Make up a nickname for whoever plays next
Намалюйте кота за 20 секунд і надішліть фото|Нарисуйте кота за 20 секунд и отправьте фото|Draw a cat in 20 seconds and send a photo
Надішліть останнє смішне фото зі своєї галереї|Отправьте последнее смешное фото из своей галереи|Send the last funny photo in your gallery
Розкажіть анекдот одним повідомленням|Расскажите анекдот одним сообщением|Tell a joke in one message
Вгадайте, що зараз робить той, хто грає наступним|Угадайте, что сейчас делает тот, кто играет следующим|Guess what the next player is doing right now
Напишіть рекламу свого сніданку|Напишите рекламу своего завтрака|Write an advert for your breakfast
Покажіть вид зі свого вікна|Покажите вид из своего окна|Show the view from your window
Заспівайте голосовим один рядок будь-якої пісні|Спойте голосовым одну строчку любой песни|Sing one line of any song in a voice note
Напишіть прогноз погоди для цього чату|Напишите прогноз погоды для этого чата|Write a weather forecast for this chat
Опишіть сусіда по чату трьома добрими словами|Опишите соседа по чату тремя добрыми словами|Describe someone here in three kind words
Вигадайте девіз для цього чату|Придумайте девиз для этого чата|Make up a motto for this chat
Надішліть фото своєї чашки|Отправьте фото своей чашки|Send a photo of your mug
Напишіть назву фільму про свій тиждень|Напишите название фильма о своей неделе|Write the title of a film about your week
Наступні три повідомлення пишіть без літери «а»|Следующие три сообщения пишите без буквы «а»|Write your next three messages without the letter “a”
Розкажіть кумедний випадок за 10 слів|Расскажите забавный случай за 10 слов|Tell a funny story in 10 words
Зробіть селфі з найкумеднішим виразом обличчя|Сделайте селфи с самым смешным выражением лица|Take a selfie with your silliest face
Порекомендуйте чату одну пісню|Порекомендуйте чату одну песню|Recommend one song to the chat
Подякуйте комусь із чату за щось конкретне|Поблагодарите кого-то из чата за что-то конкретное|Thank someone here for something specific`.trim().split("\n").map((r) => r.split('|'));
const LANGUAGES = ['uk', 'ru', 'en'];

const WORDS = {
  uk: {
    failed: 'Не вдалося записати — спробуйте ще раз',
    title: 'Правда чи дія', spin: 'Крутнути пляшку', truth: 'Правда', dare: 'Дія', yourPick: 'Вам випало — обирайте', picks: (n) => `Обирає: ${n}`, plays: (n) => `Грає: ${n}`, yours: 'Ваша черга',
    done: 'Зроблено ✓', pass: 'Пас', skip: 'Крутнути ще раз', pointed: (n) => `Пляшка вказала на: ${n}`, back: 'Пляшка обрала того, хто крутив', chose: (k) => `обрано: ${k}`, did: 'зроблено ✓', passed: 'пас', timeUp: 'Час вийшов', timedOut: (n) => `час вийшов${n ? ` · ${n}` : ''}`,
    left: (n) => `Лишилося карток: ${n}`, over: 'Гру завершено!', most: (n) => `Найсміливіше: ${n}`, tie: 'Усі молодці', again: 'Нова гра', fresh: 'Нова гра — крутіть пляшку', ring: 'Коло гравців', bottle: 'Пляшка', tally: (d, p) => `✓ ${d} · пас ${p}`, rule: 'Пляшка обирає, ви обираєте правду чи дію', flick: 'Або крутніть пляшку пальцем', spinning: 'Пляшка крутиться…',
  },
  ru: {
    failed: 'Не удалось записать — попробуйте ещё раз',
    title: 'Правда или действие', spin: 'Крутнуть бутылку', truth: 'Правда', dare: 'Действие', yourPick: 'Выпало вам — выбирайте', picks: (n) => `Выбирает: ${n}`, plays: (n) => `Играет: ${n}`, yours: 'Ваша очередь',
    done: 'Сделано ✓', pass: 'Пас', skip: 'Крутнуть ещё раз', pointed: (n) => `Бутылка указала на: ${n}`, back: 'Бутылка выбрала того, кто крутил', chose: (k) => `выбрано: ${k}`, did: 'сделано ✓', passed: 'пас', timeUp: 'Время вышло', timedOut: (n) => `время вышло${n ? ` · ${n}` : ''}`,
    left: (n) => `Осталось карточек: ${n}`, over: 'Игра окончена!', most: (n) => `Смелее всех: ${n}`, tie: 'Все молодцы', again: 'Новая игра', fresh: 'Новая игра — крутите бутылку', ring: 'Круг игроков', bottle: 'Бутылка', tally: (d, p) => `✓ ${d} · пас ${p}`, rule: 'Бутылка выбирает, вы выбираете правду или действие', flick: 'Или крутните бутылку пальцем', spinning: 'Бутылка крутится…',
  },
  en: {
    failed: "Couldn't save that — try again",
    title: 'Truth or dare', spin: 'Spin the bottle', truth: 'Truth', dare: 'Dare', yourPick: "It's you — pick one", picks: (n) => `${n} is picking`, plays: (n) => `${n}'s turn`, yours: 'Your turn',
    done: 'Done ✓', pass: 'Pass', skip: 'Spin again', pointed: (n) => `The bottle points at ${n}`, back: 'The bottle picked its spinner', chose: (k) => `picked: ${k}`, did: 'done ✓', passed: 'passed', timeUp: "Time's up", timedOut: (n) => `time's up${n ? ` · ${n}` : ''}`,
    left: (n) => `Cards left: ${n}`, over: 'Game over!', most: (n) => `Bravest: ${n}`, tie: 'Everyone did well', again: 'New game', fresh: 'New game — spin the bottle', ring: 'Circle of players', bottle: 'The bottle', tally: (d, p) => `✓ ${d} · passed ${p}`, rule: 'The bottle picks you, you pick truth or dare', flick: 'Or flick the bottle with a finger', spinning: 'The bottle is spinning…',
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? '').slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

const BOTTLE_DEFS = "<linearGradient id=\"td-g2\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(1.062151 -0.206565 0.129862 2.606303 1.6561 2.7132)\"><stop offset=\"0\" stop-color=\"#d7a50c\"/><stop offset=\"1\" stop-color=\"#b68903\"/></linearGradient><linearGradient id=\"td-g3\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-26.049285 -19.357026 11.147321 -49.344107 36.8029 73.3473)\"><stop offset=\"0\" stop-color=\"#036d02\"/><stop offset=\"1\" stop-color=\"#3fb905\"/></linearGradient><linearGradient id=\"td-g4\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-17.86005 6.275393 -5.039835 -52.856684 29.663 77.033)\"><stop offset=\"0\" stop-color=\"#279d05\"/><stop offset=\"1\" stop-color=\"#44c10e\"/></linearGradient>";
const BOTTLE_FILLS = `f4cc42 bb8f04 b88c04 f7fcf3 fce787 e6ba31 4ac510 d2a50d fef7d3 a07601 2aa105 108203 025401 url(#td-g2) url(#td-g3) url(#td-g4)`.split(' ').map((f) => (f[0] === 'u' ? f : '#' + f));
const BOTTLE = `
mM64 106c1-2 1-2 3-2 2-1 5-1 8-1H92c5 1 5 4 5 8v1 1c-1 0-3 1-2 2 1 2 3 4 2 7l-2 2c-1 2 0 10 1 13l1 16 1 12c1 6 1 12 4 17s6 9 8 15c2 7 1 16 1 24v41 12 6 4c0 9 1 18 0 27 0 5 1 9 0 14 0 4-1 6-4 9-5 2-16 2-22 2-8 0-16 0-24-1-4 0-6 0-10-3 0-1 0-2-1-2 0-1 0-2-1-3v-5-2-6-19-68-12c0-7-1-11 1-17 2-7 5-10 8-16 1-3 2-5 3-8 0-2 0-5 1-8 0-4 0-9 1-14l1-16c0-3 1-10 1-12-3-2-3-4-2-7l1-1c1-2 1-3-1-3-1-1 0-2 0-3v-4h1z
bM64 106c1-2 1-2 3-2 2-1 5-1 8-1H92c5 1 5 4 5 8v1 1c-1-1-2 0-2-1H94l-1 1c-1 0-1 0-2-1H90 89c0 1-1 1-2 1v-1H85 84c0 1-2 1-2 1-1-1-1-1-2-1-2 1-2 1-3 1s-1 0-1-1H75c-1 0-1 0-2 1H72l-1-1H69c0 1 0 1-1 1l-1-1H66c-1 1-1 1-2 0l-1 1c-1-1 0-2 0-3v-4h1z
hM79 105c1 0 8-1 9 0 1 0 1 1 1 1 1 1 2 5 1 6H89c0 1-1 1-2 1v-1H85 84c0 1-2 1-2 1-1-1-1-1-2-1-2 1-2 1-3 1s-1 0-1-1H75 74v-1-3c0-2 0-2 1-3 2 0 2 0 3 1 0 0 1 0 1-1z
aM75 105c2 0 2 0 3 1-1 1 0 1-1 1H76c0 1 0 5-1 5H74v-1-3c0-2 0-2 1-3z
eM74 108c1 1 1 4 0 4v-1-3z
bM77 108v1c3 0 1 1 2 3h1c-2 1-2 1-3 1s-1 0-1-1 0-3 1-4z
cM77 108v5c-1 0-1 0-1-1s0-3 1-4z
bM87 108c1 1 1 0 1 0 1 1 1 2 1 3v1c0 1-1 1-2 1v-1H85h1v-1c0-2 0-2 1-3z
cM86 111c0-1 0-2 1-2v2 1H85h1v-1z
bM82 108c1 1 1 0 2 1v3c0 1-2 1-2 1 0-2-1-4 0-5z
cM80 112h1c0-1 0-4 1-4-1 1 0 3 0 5-1-1-1-1-2-1z
aM89 111v-3c0 1 1 4 1 4H89v-1z
eM85 112H84v-5c1 2 1 4 1 5z
eM79 112v-5c0 2 1 4 1 5H79z
iM72 105h3c-1 1-1 1-1 3v3 1h1c-1 0-1 0-2 1H72l-1-1H69c0 1 0 1-1 1l-1-1H66c0-1 1-6 2-6 1-1 3-1 4-1z
aM71 112c0-1 0-7 3-4v3 1h1c-1 0-1 0-2 1H72l-1-1z
hM74 108v3 1h1c-1 0-1 0-2 1H72v-2c0-1 1-1 0-2l2-1z
cM74 108v3 1h1c-1 0-1 0-2 1 0-2 0-3 1-5z
bM71 112c0-1 1-3 1-4v1c1 1 0 1 0 2v2l-1-1z
fM67 109c0-1 1-2 2-2 1 1 1 4 1 5h1-2c0 1 0 1-1 1l-1-1v-3z
cM68 109c1 0 1 0 1-1 1 1 0 3 0 4s0 1-1 1l-1-1c1 0 1-1 1-1v-2z
aM64 108c0-2 1-3 3-4 2 0 4 0 5 1-1 0-3 0-4 1-1 0-2 5-2 6h1-1c-1 1-1 1-2 0H63c0-1 1-3 1-4z
nM2 1V0C3 0 2 4 3 5 2 6 1 5 0 5 0 4 0 2 1 1V0L2 1z|translate(63.4184 107.5239)
aM64 108h1c0 1-1 4-1 4H63c0-1 1-3 1-4z
fM67 104H91c-1 1-2 0-3 1-1-1-8 0-9 0 0 1-1 1-1 1-1-1-1-1-3-1H72c-1-1-3-1-5-1z
jM91 112c0-1 0-3 1-4 1 0 1 4 1 5-1 0-1 0-2-1z
jM95 112c0-1-1-3 0-4 1 0 1 4 1 5 1 0 1-1 1-1v1c-1-1-2 0-2-1z
aM93 112v-4c1 1 1 1 1 3 0 0 1 1 0 1H93z
oM19 1C29 0 37 0 46 2c1 2 3 3 5 4s4 1 7 1h1v9V34l-2 1c1 1 0 3 0 5V56l1 26c0 5 0 10-1 15 0 8-3 8-10 9-4 0-8 0-12 1 1-1 6-1 6-1H39c-2 0-5 1-8 1-7 0-14-1-21-2H7c-4-1-5-4-5-7-1-6 0-13 0-20V50 35L0 34V7H2C3 7 6 7 7 6c2 0 4-2 5-3s1-1 1-2h6z|translate(50.6167 225.1296)
fM70 226c9-1 17-1 27 1 1 2 3 3 5 4s4 1 6 1c1 0 1 0 1 1 1 2 0 6 0 8v19h-1c-4 0-9 2-11 6-9 2-18 2-27 1-2 0-4-1-6-1v4-4H63c0-1-1-2-2-3s-2-1-4-2c-1-1-3-1-5-1H51V232h1c2 0 4 0 5-1 2 0 4-1 6-3 0-1 0-1 1-1 2-1 4-1 6-1z
iM77 227c6 0 13 1 18 2 3 4 8 5 13 5v24c-5 0-10 2-13 6-3 1-8 1-12 1-6 0-12 0-18-1-3-4-8-6-13-6V234h4c4-1 7-2 9-5 4-1 8-2 12-2z
gM52 260c2 0 4 0 5 1 2 1 3 1 4 2s2 2 2 3h1v4-4c2 0 4 1 6 1v36c1 2 1 5 1 8 0 1 0 7-1 8-3 3-8 5-11 7-1 1-2 1-2 1 0 1-1 1-1 2s1 1 2 1c-4 0-5-4-5-7-1-6-1-13-1-20V275 260z
dM57 261c2 1 3 1 4 2s2 2 2 3h1v4c0 16 1 33 0 48 0 1-1 3-1 4-3 3-5-4-5-6-1-7-1-14-1-21V261z
pM35 0h5c1 11 2 21 2 32 1 5 1 10 1 14 1 3 1 5 2 8s3 5 5 8 3 7 4 11c2 5 2 11 2 17v12 5c-2 1-4 0-6-1-3-1-4-2-5-4-10-2-18-2-27-1-2 0-4 0-6 1-1 0-1 0-1 1-2 2-4 3-6 3-1 1-4 2-5 1V91C0 80 0 72 6 62c2-2 3-3 4-6 2-2 2-6 2-9V42l1-10c1-10 2-22 3-32H35z|translate(52.1988 124.9647)
gM87 125h5c1 11 2 21 3 32 0 5 0 10 1 14 0 1 0 1-1 1H90 84 72c0 2 0 7-3 8-4 0-2-4-2-7l-1-1H64c0-1 0-4 1-5V157c1-11 2-22 3-32H87z
dM70 125h3l-1 47c0 2 0 7-3 8-4 0-2-4-2-7v-5-10l3-33z
kM87 125h5c1 11 2 21 3 32 0 5 0 10 1 14 0 1 0 1-1 1H90v-6l-1-13c-1-9-1-19-2-28z
gM59 187c1-1 2-2 3-2 2-2 6-4 9-2 2 1 1 5 1 6-3 12-2 24-2 37-2 0-4 0-6 1-1 0-1 0-1 1-2 2-4 3-6 3-1 1-3 1-5 1V216c0-11 0-19 7-29z
dM57 231V207c0-6 2-13 6-19 1-1 3-4 5-2 2 1 0 5-1 6-1 3-2 6-2 9-1 4-1 8-1 13v13c-1 0-1 0-1 1-2 2-4 3-6 3z
lM96 171c0 3 0 5 1 8s3 5 5 8 4 7 5 11c1 5 1 11 1 17v12 5c-2 0-4 0-6-1V219c0-7 0-15-2-22-1-4-2-7-5-10-1-2-3-4-4-6s-1-6-1-9h5c1 0 1 0 1-1z
kM82 115H92c1 2 4 6 1 7-1 1-7 1-8 1-5-1-12 0-17 0-1-1-2-1-2-2-1-2 1-4 2-6H82z
lM82 115H92c1 2 4 6 1 7-1 1-7 1-8 1 1-1 2-1 3-1 2-1 1-4 0-6 0 0-1 0-1-1h1-6z
dM70 116h4c-1 1-1 3-1 4v2H70c-3 0-1-5 0-6z`.trim().split("\n").map((r) => { const [d, t] = r.slice(1).split('|'); return [d, BOTTLE_FILLS[r.charCodeAt(0) - 97], t]; });

const move = (el, frames, options = {}) => {
  if (!el) return Promise.resolve();
  const last = { ...frames[frames.length - 1] };
  delete last.offset;
  const done = () => {
    if (options.fill === 'none') return;
    Object.assign(el.style, last);
    for (const a of el.getAnimations?.() ?? []) if (a.playState === 'finished') a.cancel();
  };
  try {
    return animate(el, frames, { ...options, fill: options.fill === 'none' ? 'none' : 'backwards' }).then(done, done);
  } catch {
    done();
    return Promise.resolve();
  }
};

const CSS = `
.td{grid-template-columns:minmax(0,1fr);position:relative;display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:clamp(6px,2.4cqi,12px);height:100%}.td-head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:30px;padding-right:34px;min-width:0}.td-head>:first-child{min-width:0}.td-count{flex:none;font-weight:800;font-size:clamp(12px,3.8cqi,15px);padding:3px 10px;border-radius:999px;background:rgb(0 0 0 / .28);color:#fde68a;font-variant-numeric:tabular-nums}.td-stage{position:relative;min-height:0;container-type:size}.td-table{position:absolute;left:50%;top:50%;width:min(100cqw,100cqh);aspect-ratio:1;margin:0;transform-origin:50% 50%;translate:-50% -50%;touch-action:none;container-type:inline-size}.td-felt{position:absolute;inset:4%;border-radius:50%;background:radial-gradient(circle at 50% 42%,rgb(255 255 255 / .10),rgb(0 0 0 / .12) 72%);box-shadow:inset 0 0 0 1.4cqw rgb(0 0 0 / .14)}.td-ring{position:absolute;inset:13%;border-radius:50%;border:.7cqw dashed rgb(255 255 255 / .22)}.td-seat,.td-seat.s-avatar{position:absolute;display:grid;width:17cqw;aspect-ratio:1;translate:-50% -50%;border-radius:50%;display:grid;place-items:center;overflow:hidden;font-weight:800;font-size:7.6cqw;line-height:1;color:#052e16;background:var(--c);box-shadow:0 .9cqw 2.2cqw rgb(0 0 0 / .35),0 0 0 0 rgb(253 230 138 / 0);transition:box-shadow .35s var(--s-ease-out),opacity .35s}.td-seat img{width:100%;height:100%;object-fit:cover;display:block}.td-seat.td-hit{box-shadow:0 0 0 1.6cqw #fde68a,0 0 9cqw rgb(253 230 138 / .85)}.td-table.td-picked .td-seat:not(.td-hit){opacity:.55}.td-bottle{position:absolute;left:50%;top:50%;width:20%;height:55%;margin:-27.5% 0 0 -10%;filter:drop-shadow(0 2cqw 2cqw rgb(0 0 0 / .45));will-change:transform}.td-bottle svg{width:100%;height:100%;display:block}.td-ctrl{display:flex;flex-direction:column;gap:6px;min-width:0}.td-ctrl .s-button--primary,.td-sheet .td-go .s-button--primary{width:100%;background:#fde68a;color:#052e16;box-shadow:0 4px 0 #ca8a04;font-weight:800}.td-ctrl .s-button--primary:disabled{opacity:.55;box-shadow:none}.td-hint{font-size:clamp(11px,3.5cqi,14px);line-height:1.25;text-align:center;color:rgb(255 255 255 / .92);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-height:1.25em}.td-sheet{position:relative;height:clamp(150px,54cqmin,230px);perspective:900px;will-change:transform}.td-card{position:absolute;inset:0}.td-face{position:absolute;inset:0;border-radius:18px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(6px,2.4cqi,12px);padding:clamp(10px,4cqi,18px);text-align:center;box-shadow:0 6px 16px rgb(0 0 0 / .35);min-width:0}.td-front{background:linear-gradient(160deg,#fef3c7,#fbbf24);color:#3b1f00}.td-back{background:#ffffff;color:#1c1c1e}.td-ava{width:clamp(34px,12cqi,52px);aspect-ratio:1;border-radius:50%;display:grid;place-items:center;overflow:hidden;font-weight:800;font-size:clamp(16px,5.4cqi,24px);color:#052e16;background:var(--c);box-shadow:0 0 0 3px rgb(255 255 255 / .8);flex:none}.td-ava img{width:100%;height:100%;object-fit:cover}.td-who{font-weight:800;font-size:clamp(15px,5cqi,20px);line-height:1.2;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.td-pair{display:flex;gap:8px;width:100%}.td-pair>div{flex:1;display:grid;min-width:0}.td-face .s-button--primary{background:#3b1f00;color:#fde68a;font-weight:800}.td-face .s-button--secondary{background:rgb(59 31 0 / .12);color:#3b1f00;font-weight:700}.td-back .s-button--primary{background:#052e16;color:#fde68a}.td-back .s-button--secondary{background:rgb(5 46 22 / .1);color:#052e16}.td-face .s-chip{background:transparent;color:#b45309;font-weight:800;letter-spacing:.08em;text-transform:uppercase;font-size:clamp(11px,3.6cqi,14px);padding:0}.td-q{font-weight:650;font-size:clamp(14px,4.6cqi,19px);line-height:1.3;text-wrap:balance;overflow:hidden;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical}.td-small{font-size:clamp(11px,3.5cqi,14px);color:#6c4a1a;line-height:1.25}.td-back .td-small{color:#4b5563}.td-dots{display:inline-flex;gap:4px}.td-dots i{width:6px;height:6px;border-radius:50%;background:#92400e;animation:td-dot 1.2s var(--s-ease-in-out) infinite}.td-dots i:nth-child(2){animation-delay:.15s}.td-dots i:nth-child(3){animation-delay:.3s}@keyframes td-dot{0%,60%,100%{transform:translateY(0);opacity:.45}30%{transform:translateY(-5px);opacity:1}}.td-board{display:flex;flex-direction:column;gap:6px;min-height:0;overflow:hidden}.td-line{display:flex;align-items:center;gap:10px;padding:6px 10px;border-radius:14px;background:rgb(0 0 0 / .22);min-width:0}.td-line .td-ava{width:30px;font-size:14px;box-shadow:none}.td-line b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700}.td-line>span:last-child{flex:none;font-variant-numeric:tabular-nums;color:#fde68a;font-weight:700;font-size:.92em}.td-crown{box-shadow:inset 0 0 0 2px #fde68a}@media (prefers-reduced-motion:reduce){.td-dots i{animation:none}}
`;


const SEAT_COLORS = ['#F9A8D4', '#93C5FD', '#FDE68A', '#A7F3D0', '#C4B5FD', '#FDBA74', '#FCA5A5', '#99F6E4'];
const SPIN = [0.12, 0.6, 0.1, 1];
const usable = (src) => typeof src === 'string' && /^(https|data):/.test(src);
const letter = (name) => ([...String(name ?? '?').trim()][0] ?? '?').toUpperCase();

const Bottle = ({ label }) => (
  <svg viewBox='0 0 160 440' role='img' aria-label={label}>
    <defs dangerouslySetInnerHTML={{ __html: BOTTLE_DEFS }} />
    {BOTTLE.map(([d, fill, t], i) => <path key={i} d={d} fill={fill} transform={t} />)}
  </svg>
);

const Face = ({ m, color, className }) => (
  <span className={`s-avatar ${className}`} style={{ '--c': color }} aria-hidden='true'>
    {usable(m?.avatarUrl) ? <img src={m.avatarUrl} alt='' /> : letter(m?.displayName ?? m?.userId?.replace(/^@/, ''))}
  </span>
);

const Titled = ({ line, style, children }) => (
  <Text variant='title' truncate style={line ? { ...style, position: 'relative', overflow: 'visible' } : style}>
    {line ? (
      <>
        <span aria-hidden='true' style={{ display: 'block', visibility: 'hidden', overflow: 'hidden', textOverflow: 'ellipsis' }}>{children}</span>
        <span style={{ position: 'absolute', left: 0, right: style?.paddingRight ?? 0, top: '50%', transform: 'translateY(-50%)', display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflow: 'hidden', whiteSpace: 'normal', fontSize: 'calc(clamp(11px, 4cqmin, 14px) * var(--s-type, 1))', lineHeight: 1.1, fontWeight: 650, letterSpacing: 0 }}>{line}</span>
      </>
    ) : children}
  </Text>
);

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const l = LANGUAGES.indexOf(WORDS[language()] ? language() : 'en');
  const [state, put] = useSharedState();
  const [failed, setFailed] = useState(false);
  const wrote = (write) => {
    setFailed(false);
    Promise.resolve(write).catch((e) => { if (e?.code !== 'full') setFailed(true); });
    return write;
  };
  const apply = (op, said) => wrote(put(op, said));
  const members = useRoomMembers();
  const now = useNow(30_000);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;

  const people = members ?? [];
  const first = (id) => (people.find((m) => m.userId === id)?.displayName ?? id?.replace(/^@/, '').split(':')[0] ?? '—').split(' ')[0];
  const spin = isObject(state.spin) ? state.spin : null;
  const card = isObject(state.card) ? state.card : null;
  const results = isObject(state.res) ? Object.values(state.res).filter(isObject) : [];
  const played = results.length;
  const did = {}, passed = {};
  for (const r of results) (r.ok ? did : passed)[r.by] = ((r.ok ? did : passed)[r.by] ?? 0) + 1;
  const over = played >= ROUNDS;
  const who = spin?.open ? spin.who : null;
  const idle = now !== undefined && now - (Number(card?.at ?? spin?.at) || 0) >= WAIT_MS;

  const ring = people.slice(0, 8);
  if (spin?.who && !ring.some((m) => m.userId === spin.who)) {
    const chosen = people.find((m) => m.userId === spin.who);
    if (chosen) ring[ring.length - 1] = chosen;
  }
  const seat = (id) => Math.max(0, ring.findIndex((m) => m.userId === id));
  const seatAngle = (id) => (seat(id) / Math.max(1, ring.length)) * 360;
  const colorOf = (id) => SEAT_COLORS[seat(id) % SEAT_COLORS.length];

  const bottleRef = useRef(null);
  const tableRef = useRef(null);
  const angle = useRef(0);
  const lastA = useRef(Number(spin?.a) || 0);
  const busy = useRef(false);
  const [throwing, setThrowing] = useState(false);
  const [landed, setLanded] = useState(spin?.n ?? 0);
  const [revealed, setRevealed] = useState(spin?.n ?? 0);
  const live = useRef(false);
  const latest = useRef(spin);
  latest.current = spin;

  const aim = (id, turns) => {
    const from = angle.current;
    const base = from - (((from % 360) + 360) % 360);
    let to = base + 360 * turns + seatAngle(id);
    while (to <= from + 360 * Math.max(0, turns - 1)) to += 360;
    return to;
  };
  const point = (deg) => {
    angle.current = deg;
    if (bottleRef.current) bottleRef.current.style.transform = `rotate(${deg}deg)`;
  };

  const throwBottle = async () => {
    const s = latest.current;
    if (!s?.who) return;
    busy.current = true;
    live.current = true;
    setThrowing(true);
    const turns = Math.min(6, Math.max(3, Math.round(((Number(s.a) || 0) - lastA.current) / 360) || 4));
    lastA.current = Number(s.a) || 0;
    const from = angle.current;
    const to = aim(s.who, turns);
    const ms = 2300 + turns * 160;
    sound('tick');
    for (const t of crossings(to - from, 360 / Math.max(2, ring.length), ms, SPIN).slice(-12)) setTimeout(() => haptic('light'), t);
    await move(bottleRef.current, [{ transform: `rotate(${from}deg)` }, { transform: `rotate(${to}deg)` }], { duration: ms, easing: EASE.spin });
    angle.current = to;
    const settled = latest.current;
    if (settled?.who && settled.who !== s.who) {
      const fix = aim(settled.who, 0);
      await move(bottleRef.current, [{ transform: `rotate(${to}deg)` }, { transform: `rotate(${fix}deg)` }], { duration: 500, easing: EASE.inOut });
      angle.current = fix;
    }
    busy.current = false;
    setThrowing(false);
    const n = latest.current?.n ?? 0;
    setLanded(n);
    sound('pick');
    haptic(latest.current?.who === me ? 'medium' : 'light');
    setTimeout(() => { if ((latest.current?.n ?? 0) === n) setRevealed(n); }, 750);
  };
  useChanged(spin?.n ?? 0, (n, before) => { if (n > before) throwBottle(); });

  useEffect(() => {
    if (busy.current) return;
    const n = spin?.n ?? 0;
    if (landed !== n || revealed !== n) {
      if (landed !== n) live.current = false;
      if (spin?.who) point(aim(spin.who, 0));
      lastA.current = Number(spin?.a) || 0;
      setLanded(n);
      if (!live.current) setRevealed(n);
    }
  });
  useLayoutEffect(() => {
    if (bottleRef.current && !busy.current) bottleRef.current.style.transform = `rotate(${angle.current}deg)`;
  });

  const shownWho = who && landed === (spin?.n ?? 0) && !throwing ? who : null;
  const hit = shownWho && seat(shownWho) >= 0 ? shownWho : null;
  useChanged(hit ?? '', (id) => {
    for (const el of tableRef.current?.querySelectorAll('.td-seat') ?? []) el.style.transform = '';
    if (!id) return;
    const el = tableRef.current?.querySelector(`[data-seat="${seat(id)}"]`);
    move(el, [{ transform: 'scale(1)' }, { transform: 'scale(1.3)' }, { transform: 'scale(1.12)' }], { duration: 550, easing: EASE.pop });
  });

  const wantSheet = Boolean(who && revealed === (spin?.n ?? 0) && landed === (spin?.n ?? 0) && !throwing && !over);
  const [sheetOn, setSheetOn] = useState(wantSheet);
  const [leaving, setLeaving] = useState(false);
  const sheetRef = useRef(null);
  const cardRef = useRef(null);
  const snap = useRef({ who, card });
  if (wantSheet) snap.current = { who, card };
  const view = wantSheet ? { who, card } : snap.current;
  const entering = useRef(false);
  useEffect(() => {
    if (wantSheet && !sheetOn) {
      entering.current = live.current;
      setSheetOn(true);
    } else if (!wantSheet && sheetOn && !leaving) {
      setLeaving(true);
      move(sheetRef.current, [{ transform: 'translateY(0)' }, { transform: 'translateY(115%)' }], { duration: 260, easing: EASE.in }).then(() => {
        setLeaving(false);
        setSheetOn(false);
      });
    }
  });
  useLayoutEffect(() => {
    if (!sheetOn || !entering.current) return;
    entering.current = false;
    move(sheetRef.current, [{ transform: 'translateY(115%)' }, { transform: 'translateY(0)' }], { easing: { stiffness: 300, damping: 26 } });
  }, [sheetOn]);

  const [faceUp, setFaceUp] = useState(Boolean(card));
  const flipping = useRef(false);
  const halfway = useRef(false);
  useChanged(card ? `${card.k}${card.i}` : '', (key) => {
    if (!key || !cardRef.current) return;
    flipping.current = true;
    move(cardRef.current, [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(90deg)' }], { duration: 200, easing: EASE.in }).then(() => {
      halfway.current = true;
      setFaceUp(true);
    });
  });
  useLayoutEffect(() => {
    if (!halfway.current) return;
    halfway.current = false;
    move(cardRef.current, [{ transform: 'rotateY(-90deg)' }, { transform: 'rotateY(0deg)' }], { easing: { stiffness: 260, damping: 20 } }).then(() => { flipping.current = false; });
  }, [faceUp]);
  useEffect(() => {
    if (flipping.current || leaving) return;
    if (faceUp !== Boolean(view.card)) setFaceUp(Boolean(view.card));
  });

  const box = useRef(null);
  useLayoutEffect(() => {
    const el = tableRef.current;
    if (!el) return;
    const r = { x: el.offsetLeft, y: el.offsetTop, s: el.offsetWidth };
    const b = box.current;
    box.current = r;
    if (!b || !b.s || !r.s || (Math.abs(b.s - r.s) < 1 && Math.abs(b.y - r.y) < 1)) return;
    move(el, [{ transform: `translate(${b.x - r.x}px, ${b.y - r.y}px) scale(${b.s / r.s})` }, { transform: 'none' }], { duration: 420, easing: EASE.out });
  });

  const drag = useRef(null);
  const canSpin = Boolean(members) && !over && !who && !throwing && !sheetOn;
  const angleAt = (e) => {
    const r = tableRef.current.getBoundingClientRect();
    return (Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180) / Math.PI;
  };
  const down = (e) => {
    if (!canSpin || !tableRef.current) return;
    drag.current = { last: angleAt(e), samples: [{ a: 0, t: e.timeStamp }] };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const follow = (e) => {
    const d = drag.current;
    if (!d) return;
    const a = angleAt(e);
    let delta = a - d.last;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    d.last = a;
    d.samples = [...d.samples, { a: d.samples[d.samples.length - 1].a + delta, t: e.timeStamp }].filter((s) => e.timeStamp - s.t < 120);
    point(angle.current + delta);
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.samples.length < 2) return;
    const f = d.samples[0], z = d.samples[d.samples.length - 1];
    const v = Math.abs(z.a - f.a) / Math.max(16, z.t - f.t);
    if (v > 0.35) spinIt(Math.min(6, Math.max(3, Math.round(v * 2.2))));
  };

  const spinIt = (turns = 4) => {
    if (!members) return;
    const pool = people.filter((m) => m.userId !== spin?.who);
    const from = pool.length ? pool : people;
    const chosen = from[Math.floor(Math.random() * from.length)];
    if (!chosen) return;
    const at = seat(chosen.userId) / Math.max(1, ring.length);
    const a = ((spin?.a ?? 0) - ((spin?.a ?? 0) % 360)) + 360 * turns + Math.round(at * 360);
    sound('pop');
    haptic('medium');
    apply({ batch: { ops: [{ set: { path: 'spin', value: { n: (spin?.n ?? 0) + 1, who: chosen.userId, a, open: true, at: now ?? 0 } } }, { del: { path: 'card' } }] } }, summary({ line: every((w) => (chosen.userId === me ? w.back : w.pointed(first(chosen.userId)))), turn: chosen.userId === me ? undefined : chosen.userId }));
  };

  const take = (k) => {
    if (!members) return;
    const deck = k === 't' ? TRUTHS : DARES;
    const used = Array.isArray(state[`used${k}`]) ? state[`used${k}`] : [];
    const left = deck.map((_, i) => i).filter((i) => !used.includes(i));
    const pool = left.length ? left : deck.map((_, i) => i);
    const i = pool[Math.floor(Math.random() * pool.length)];
    sound('pick');
    haptic('light');
    apply({ batch: { ops: [{ set: { path: 'card', value: { k, i, at: now ?? 0 } } }, { set: { path: `used${k}`, value: left.length ? [...used, i] : [i] } }] } }, summary({ line: every((w) => w.chose(k === 't' ? w.truth : w.dare)) }));
  };

  const finish = (ok, line) => {
    if (!members || !spin) return;
    sound(ok ? 'win' : 'tap');
    haptic(ok ? 'success' : 'light');
    apply({ batch: { ops: [{ setIfAbsent: { path: ['res', String(spin.n)], value: { by: me, ok } } }, { del: { path: 'card' } }, { set: { path: ['spin', 'open'], value: false } }] } }, summary({ line: every(line) }));
  };

  const timeUp = () => {
    if (!members || !spin) return;
    sound('tap');
    haptic('light');
    apply({ batch: { ops: [{ setIfAbsent: { path: ['res', String(spin.n)], value: { by: who, ok: false } } }, { del: { path: 'card' } }, { set: { path: ['spin', 'open'], value: false } }] } }, summary({ line: every((w) => w.timedOut(who === me ? '' : first(who))) }));
  };

  const again = () => {
    sound('pop');
    apply({ batch: { ops: ['card', 'spin', 'res'].map((path) => ({ del: { path } })) } }, summary({ line: every((w) => w.fresh) }));
  };

  const stageRef = useRef(null);
  useChanged(over ? 'over' : '', (now) => {
    if (!now) return;
    sound('win');
    haptic('success');
    burst(stageRef.current, { from: [0.5, 0.2], up: false, colors: ['#FDE68A', '#F9A8D4', '#93C5FD', '#A7F3D0', '#FFFFFF'] });
  });

  const vWho = view.who;
  const vMine = vWho === me;
  const vCard = view.card;
  const cardText = vCard ? (vCard.k === 't' ? TRUTHS : DARES)[Number(vCard.i) % 24]?.[l] : '';
  const tally = people
    .filter((m) => did[m.userId] || passed[m.userId])
    .map((m) => ({ id: m.userId, m, d: did[m.userId] ?? 0, p: passed[m.userId] ?? 0 }))
    .sort((a, b) => b.d - a.d || a.p - b.p);
  const best = tally[0] && tally.filter((t) => t.d === tally[0].d).length === 1 ? tally[0] : null;
  const busyNow = throwing || (who && landed !== (spin?.n ?? 0));
  const title = over ? w.over : busyNow ? w.spinning : shownWho ? (shownWho === me ? w.yours : w.plays(first(shownWho))) : w.title;
  const moved = `${over ? 1 : 0}|${spin?.n ?? 0}|${shownWho ?? ''}|${played}`;
  const failedAt = useRef(null);
  const refused = failed && (failedAt.current === null || failedAt.current === moved);
  useEffect(() => {
    if (!failed) failedAt.current = null;
    else if (failedAt.current === null) failedAt.current = moved;
    else if (failedAt.current !== moved) setFailed(false);
  }, [failed, moved]);

  const board = (max) => (
    <div className='td-board'>
      {tally.slice(0, max).map((t, i) => (
        <div key={t.id} className={`td-line${best && i === 0 ? ' td-crown' : ''}`}>
          <Face m={t.m} color={colorOf(t.id)} className='td-ava' />
          <b>{t.m.displayName}</b>
          <span>{w.tally(t.d, t.p)}</span>
        </div>
      ))}
    </div>
  );

  const table = (
    <div ref={tableRef} className={`td-table${hit ? ' td-picked' : ''}`} role='group' aria-label={w.ring} style={{ touchAction: 'none' }} onPointerDown={down} onPointerMove={follow} onPointerUp={up} onPointerCancel={() => { drag.current = null; }}>
      <div className='td-felt' aria-hidden='true' />
      <div className='td-ring' aria-hidden='true' />
      {ring.map((m, i) => {
        const t = (i / Math.max(1, ring.length)) * Math.PI * 2;
        return (
          <span key={m.userId} data-seat={i} className={`s-avatar td-seat${m.userId === hit ? ' td-hit' : ''}`} style={{ left: `${50 + Math.sin(t) * 37}%`, top: `${50 - Math.cos(t) * 37}%`, '--c': SEAT_COLORS[i % SEAT_COLORS.length] }} aria-label={m.displayName}>
            {usable(m.avatarUrl) ? <img src={m.avatarUrl} alt='' /> : letter(m.displayName)}
          </span>
        );
      })}
      <div ref={bottleRef} className='td-bottle'><Bottle label={w.bottle} /></div>
    </div>
  );

  const vm = vWho ? people.find((m) => m.userId === vWho) : null;
  const sheet = sheetOn && vWho ? (
    <div ref={sheetRef} className='td-sheet'>
      <div ref={cardRef} className='td-card'>
        {!faceUp && (<div className='td-face td-front'>
          <Face m={vm} color={colorOf(vWho)} className='td-ava' />
          <div className='td-who'>{vMine ? w.yourPick : w.picks(first(vWho))}</div>
          {vMine && !vCard ? (
            <div className='td-pair'>
              <div><Button onPress={() => take('t')} disabled={leaving}>{w.truth}</Button></div>
              <div><Button onPress={() => take('d')} disabled={leaving}>{w.dare}</Button></div>
            </div>
          ) : !vCard ? (
            idle ? <div className='td-pair'><div><Button variant='secondary' onPress={() => spinIt()} disabled={leaving}>{w.skip}</Button></div></div>
              : <>
                  <span className='td-dots' aria-hidden='true'><i /><i /><i /></span>
                  <Only in='expanded'><div className='td-pair'><div><Button variant='secondary' onPress={() => spinIt()} disabled={leaving}>{w.skip}</Button></div></div></Only>
                </>
          ) : null}
        </div>)}
        {faceUp && (<div className='td-face td-back'>
          {vCard && (
            <>
              <span className='s-chip'>{vCard.k === 't' ? w.truth : w.dare}</span>
              <div className='td-q'>{cardText}</div>
              {vMine ? (
                <div className='td-pair'>
                  <div style={{ flex: 2, display: 'grid' }}><Button onPress={() => finish(true, (w) => w.did)} disabled={leaving}>{w.done}</Button></div>
                  <div><Button variant='secondary' onPress={() => finish(false, (w) => w.passed)} disabled={leaving}>{w.pass}</Button></div>
                </div>
              ) : idle ? (
                <div className='td-pair'><div><Button variant='secondary' onPress={timeUp} disabled={leaving}>{w.timeUp}</Button></div></div>
              ) : (
                <div className='td-small'>{w.left(ROUNDS - played)}</div>
              )}
            </>
          )}
        </div>)}
      </div>
    </div>
  ) : null;

  return (
    <Scene theme='party' bg='radial-gradient(110% 85% at 50% 0%, #166534, #052e16 76%)'>
      <style>{CSS}</style>
      <div className='td'>
        <div className='td-head'>
          <Titled line={refused ? w.failed : null}>{title}</Titled>
          {!over && <span className='td-count'>{`${played}/${ROUNDS}`}</span>}
        </div>
        <div className='td-stage' ref={stageRef}>
          {over ? <><Only in='row'>{board(3)}</Only><Only in='expanded'>{board(12)}</Only></> : table}
        </div>
        {over ? (
          <div className='td-ctrl'>
            <div className='td-hint'>{best ? w.most(first(best.id)) : w.tie}</div>
            <Button onPress={again}>{w.again}</Button>
          </div>
        ) : sheet ?? (
          <div className='td-ctrl'>
            <Button onPress={() => spinIt()} disabled={!canSpin}>{w.spin}</Button>
            <div className='td-hint'>{busyNow ? '' : played ? w.left(ROUNDS - played) : w.flick}</div>
            <Only in='expanded'>{tally.length > 0 && board(12)}</Only>
          </div>
        )}
      </div>
    </Scene>
  );
}
