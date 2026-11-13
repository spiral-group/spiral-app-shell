import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Spiral, useSharedState, useRoomMembers, useNow, useChanged, useSound, useHaptic, summary } from "@spiral/sdk";
import { Scene, Text, Button, Only } from "@spiral/ui";
import { animate, burst, crossings, EASE } from "@spiral/play";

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
    left: (n) => `Лишилося карток: ${n}`, over: "Гру завершено!", most: (n) => `Найсміливіше: ${n}`, tie: "Усі молодці", again: "Нова гра", fresh: "Нова гра — крутіть пляшку", ring: "Коло гравців", bottle: "Пляшка", tally: (d, p) => `✓ ${d} · пас ${p}`, rule: "Пляшка обирає, ви обираєте правду чи дію", flick: "Або крутніть пляшку пальцем", spinning: "Пляшка крутиться…",
  },
  ru: {
    title: "Правда или действие", spin: "Крутнуть бутылку", truth: "Правда", dare: "Действие", yourPick: "Выпало вам — выбирайте", picks: (n) => `Выбирает: ${n}`, plays: (n) => `Играет: ${n}`, yours: "Ваша очередь",
    done: "Сделано ✓", pass: "Пас", skip: "Крутнуть ещё раз", pointed: (n) => `Бутылка указала на: ${n}`, chose: (n, k) => `${n} выбирает: ${k}`, did: (n) => `${n}: сделано`, passed: (n) => `${n}: пас`, timeUp: "Время вышло", timedOut: (n) => `${n}: время вышло`,
    left: (n) => `Осталось карточек: ${n}`, over: "Игра окончена!", most: (n) => `Смелее всех: ${n}`, tie: "Все молодцы", again: "Новая игра", fresh: "Новая игра — крутите бутылку", ring: "Круг игроков", bottle: "Бутылка", tally: (d, p) => `✓ ${d} · пас ${p}`, rule: "Бутылка выбирает, вы выбираете правду или действие", flick: "Или крутните бутылку пальцем", spinning: "Бутылка крутится…",
  },
  en: {
    title: "Truth or dare", spin: "Spin the bottle", truth: "Truth", dare: "Dare", yourPick: "It's you — pick one", picks: (n) => `${n} is picking`, plays: (n) => `${n}'s turn`, yours: "Your turn",
    done: "Done ✓", pass: "Pass", skip: "Spin again", pointed: (n) => `The bottle points at ${n}`, chose: (n, k) => `${n} picks: ${k}`, did: (n) => `${n}: done`, passed: (n) => `${n} passed`, timeUp: "Time's up", timedOut: (n) => `${n}: time's up`,
    left: (n) => `Cards left: ${n}`, over: "Game over!", most: (n) => `Bravest: ${n}`, tie: "Everyone did well", again: "New game", fresh: "New game — spin the bottle", ring: "Circle of players", bottle: "The bottle", tally: (d, p) => `✓ ${d} · passed ${p}`, rule: "The bottle picks you, you pick truth or dare", flick: "Or flick the bottle with a finger", spinning: "The bottle is spinning…",
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? "").slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

const BOTTLE_DEFS = "<linearGradient id=\"td-g2\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(1.062151 -0.206565 0.129862 2.606303 1.6561 2.7132)\"><stop offset=\"0\" stop-color=\"#d7a50c\"/><stop offset=\"1\" stop-color=\"#b68903\"/></linearGradient><linearGradient id=\"td-g3\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-26.049285 -19.357026 11.147321 -49.344107 36.8029 73.3473)\"><stop offset=\"0\" stop-color=\"#036d02\"/><stop offset=\"1\" stop-color=\"#3fb905\"/></linearGradient><linearGradient id=\"td-g4\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-17.86005 6.275393 -5.039835 -52.856684 29.663 77.033)\"><stop offset=\"0\" stop-color=\"#279d05\"/><stop offset=\"1\" stop-color=\"#44c10e\"/></linearGradient>";
const BOTTLE = [
  ["M64 106C65 104 65 104 67 104 69 103 72 103 75 103 81 103 86 103 92 103 97 104 97 107 97 111L97 112C97 113 97 113 97 113 96 113 94 114 95 115 96 117 98 119 97 122 96 123 96 123 95 124 94 126 95 134 96 137L97 153 98 165C99 171 99 177 102 182 105 187 108 191 110 197 112 204 111 213 111 221L111 262 111 274C111 275 111 279 111 280 111 281 111 283 111 284 111 293 112 302 111 311 111 316 112 320 111 325 111 329 110 331 107 334 102 336 91 336 85 336 77 336 69 336 61 335 57 335 55 335 51 332 51 331 51 330 50 330 50 329 50 328 49 327 49 325 49 324 49 322 49 322 49 320 49 320L49 314 49 295 49 227 49 215C49 208 48 204 50 198 52 191 55 188 58 182 59 179 60 177 61 174 61 172 61 169 62 166 62 162 62 157 63 152L64 136C64 133 65 126 65 124 62 122 62 120 63 117 63 117 64 116 64 116 65 114 65 113 63 113 62 112 63 111 63 110 63 109 63 107 63 106 64 106 64 106 64 106Z","#025401"],
  ["M64 106C65 104 65 104 67 104 69 103 72 103 75 103 81 103 86 103 92 103 97 104 97 107 97 111L97 112C97 113 97 113 97 113 96 112 95 113 95 112L94 112 94 112 93 113 93 113C92 113 92 113 91 112 91 112 90 112 90 112L90 112 89 112C89 113 88 113 87 113L87 112C86 112 85 112 85 112L84 112C84 113 82 113 82 113 81 112 81 112 80 112L80 112C78 113 78 113 77 113 76 113 76 113 76 112L75 112C74 112 74 112 73 113L72 113C72 113 72 113 71 112L71 112 69 112C69 113 69 113 68 113L67 112 67 112 66 112C65 113 65 113 64 112 63 113 64 112 63 113 62 112 63 111 63 110 63 109 63 107 63 106 64 106 64 106 64 106Z","#bb8f04"],
  ["M79 105C80 105 87 104 88 105 89 105 89 106 89 106 90 107 91 111 90 112L90 112 90 112 89 112C89 113 88 113 87 113L87 112C86 112 85 112 85 112L84 112C84 113 82 113 82 113 81 112 81 112 80 112L80 112C78 113 78 113 77 113 76 113 76 113 76 112L75 112 75 112 74 112C74 112 74 111 74 111 74 110 74 109 74 108L74 108C74 106 74 106 75 105L75 105C77 105 77 105 78 106 78 106 78 106 78 106 78 106 79 106 79 105Z","#d2a50d"],
  ["M75 105C77 105 77 105 78 106 78 106 78 106 78 106 77 107 78 107 77 107 77 107 77 107 76 107 76 108 76 112 75 112L74 112C74 112 74 111 74 111 74 110 74 109 74 108L74 108C74 106 74 106 75 105L75 105Z","#f4cc42"],
  ["M74 108C75 109 75 112 74 112 74 112 74 111 74 111 74 110 74 109 74 108L74 108Z","#fce787"],
  ["M77 108L77 108C77 108 77 108 77 109 80 109 78 110 79 112L79 112 80 112C78 113 78 113 77 113 76 113 76 113 76 112 76 111 76 109 77 108Z","#bb8f04"],
  ["M77 108C77 109 77 111 77 113 76 113 76 113 76 112 76 111 76 109 77 108Z","#b88c04"],
  ["M87 108L87 108C87 108 87 108 87 108 88 109 88 108 88 108 89 109 89 110 89 111L89 111C89 111 89 112 89 112 89 113 88 113 87 113L87 112C86 112 85 112 85 112L85 112 85 112C85 112 86 112 86 112 86 112 86 111 86 111 86 109 86 109 87 108Z","#bb8f04"],
  ["M86 111C86 110 86 109 87 109L87 109C87 109 87 110 87 111L87 111C87 111 87 112 87 112 86 112 85 112 85 112L85 112 85 112C85 112 86 112 86 112 86 112 86 111 86 111Z","#b88c04"],
  ["M82 108C83 109 83 108 84 109 84 109 84 112 84 112 84 113 82 113 82 113 82 111 81 109 82 108Z","#bb8f04"],
  ["M80 112C80 112 81 112 81 112 81 111 81 108 82 108 82 108 82 108 82 108 81 109 82 111 82 113 81 112 81 112 80 112Z","#b88c04"],
  ["M89 111L89 111C89 110 89 109 89 108L89 108C89 109 90 112 90 112L89 112C89 112 89 111 89 111Z","#f4cc42"],
  ["M85 112L84 112C84 111 84 109 84 107 85 109 85 111 85 112L85 112Z","#fce787"],
  ["M79 112C79 110 79 109 79 107 79 109 80 111 80 112L79 112Z","#fce787"],
  ["M72 105C73 105 74 105 75 105L75 105C74 106 74 106 74 108L74 108C74 109 74 110 74 111 74 111 74 112 74 112L75 112 75 112C74 112 74 112 73 113L72 113C72 113 72 113 71 112L71 112 69 112C69 113 69 113 68 113L67 112 67 112 67 112C66 112 67 112 66 112 66 111 67 106 68 106 69 105 71 105 72 105Z","#fef7d3"],
  ["M71 112C71 111 71 105 74 108 74 109 74 110 74 111 74 111 74 112 74 112L75 112 75 112C74 112 74 112 73 113L72 113C72 113 72 113 71 112L71 112 71 112Z","#f4cc42"],
  ["M74 108L74 108C74 109 74 110 74 111 74 111 74 112 74 112L75 112 75 112C74 112 74 112 73 113L72 113C72 112 72 112 72 111 72 110 73 110 72 109L74 108Z","#d2a50d"],
  ["M74 108L74 108C74 109 74 110 74 111 74 111 74 112 74 112L75 112 75 112C74 112 74 112 73 113 73 111 73 110 74 108Z","#b88c04"],
  ["M71 112C71 111 72 109 72 108 72 108 72 108 72 109 73 110 72 110 72 111 72 112 72 112 72 113 72 113 72 113 71 112Z","#bb8f04"],
  ["M67 109C67 108 68 107 69 107 70 108 70 111 70 112 70 112 70 112 71 112L71 112 69 112C69 113 69 113 68 113L67 112 67 112 67 112C67 112 67 110 67 109Z","#e6ba31"],
  ["M68 109C69 109 69 109 69 108 70 109 69 111 69 112 69 113 69 113 68 113L67 112C68 112 68 111 68 111 68 110 68 109 68 109Z","#b88c04"],
  ["M64 108C64 106 65 105 67 104 69 104 71 104 72 105 71 105 69 105 68 106 67 106 66 111 66 112 67 112 66 112 67 112L67 112 66 112C65 113 65 113 64 112L64 112C64 112 64 112 63 112 63 111 64 109 64 108Z","#f4cc42"],
  ["M2 1C2 0 2 0 2 0 3 0 2 4 3 5 2 6 1 5 0 5L0 5C0 5 0 5 0 5 0 4 0 2 1 1 1 0 1 0 1 0L2 1Z","url(#td-g2)","translate(63.4184 107.5239)"],
  ["M64 108C64 108 64 108 65 108L65 108C65 109 64 112 64 112 64 112 64 112 63 112 63 111 64 109 64 108Z","#f4cc42"],
  ["M67 104C69 104 91 104 91 104 90 105 89 104 88 105 87 104 80 105 79 105 79 106 78 106 78 106 78 106 78 106 78 106 77 105 77 105 75 105 74 105 73 105 72 105 71 104 69 104 67 104Z","#e6ba31"],
  ["M91 112C91 111 91 109 92 108 93 108 93 112 93 113L93 113C92 113 92 113 91 112Z","#a07601"],
  ["M95 112C95 111 94 109 95 108 96 108 96 112 96 113 97 113 97 112 97 112 97 113 97 113 97 113 96 112 95 113 95 112Z","#a07601"],
  ["M93 112C93 110 93 109 93 108 94 109 94 109 94 111 94 111 95 112 94 112L94 112 93 112Z","#f4cc42"],
  ["M19 1C29 0 37 0 46 2 47 4 49 5 51 6 53 7 55 7 58 7 58 7 58 7 59 7 59 9 59 14 59 16L59 34 57 35C58 36 57 38 57 40 57 45 57 51 57 56L58 82C58 87 58 92 57 97 57 105 54 105 47 106 43 106 39 106 35 107 36 106 41 106 41 106 41 106 40 106 39 106 37 106 34 107 31 107 24 107 17 106 10 105 9 105 7 105 7 105 3 104 2 101 2 98 1 92 2 85 2 78L2 50C2 45 2 40 2 35L0 34C0 26 0 16 0 7L2 7C3 7 6 7 7 6 9 6 11 4 12 3 13 2 13 2 13 1 15 1 17 1 19 1Z","url(#td-g3)","translate(50.6167 225.1296)"],
  ["M70 226C79 225 87 225 97 227 98 229 100 230 102 231 104 232 106 232 108 232 109 232 109 232 109 233 110 235 109 239 109 241L109 260 108 260C104 260 99 262 97 266 88 268 79 268 70 267 68 267 66 266 64 266 64 267 64 269 64 270 64 270 64 266 64 266 64 266 64 266 63 266 63 265 62 264 61 263 60 262 59 262 57 261 56 260 54 260 52 260L51 260C51 251 51 241 51 232L52 232C54 232 56 232 57 231 59 231 61 230 63 228 63 227 63 227 64 227 66 226 68 226 70 226Z","#e6ba31"],
  ["M77 227C83 227 90 228 95 229 98 233 103 234 108 234L108 258C103 258 98 260 95 264 92 265 87 265 83 265 77 265 71 265 65 264 62 260 57 258 52 258L52 234C54 234 55 234 56 234 60 233 63 232 65 229 69 228 73 227 77 227Z","#fef7d3"],
  ["M52 260C54 260 56 260 57 261 59 262 60 262 61 263 62 264 63 265 63 266 64 266 64 266 64 266 64 266 64 270 64 270 64 269 64 267 64 266 66 266 68 267 70 267 70 279 70 291 70 303 71 305 71 308 71 311 71 312 71 318 70 319 67 322 62 324 59 326 58 327 57 327 57 327 57 328 56 328 56 329 56 330 57 330 58 330 54 330 53 326 53 323 52 317 52 310 52 303L52 275C52 270 52 265 52 260Z","#4ac510"],
  ["M57 261C59 262 60 262 61 263 62 264 63 265 63 266 64 266 64 266 64 266 64 266 64 270 64 270 64 286 65 303 64 318 64 319 63 321 63 322 60 325 58 318 58 316 57 309 57 302 57 295L57 261Z","#f7fcf3"],
  ["M35 0C37 0 38 0 40 0 41 11 42 21 42 32 43 37 43 42 43 46 44 49 44 51 45 54 46 57 48 59 50 62 52 65 53 69 54 73 56 78 56 84 56 90L56 102C56 104 56 106 56 107 54 108 52 107 50 106 47 105 46 104 45 102 35 100 27 100 18 101 16 101 14 101 12 102 11 102 11 102 11 103 9 105 7 106 5 106 4 107 1 108 0 107L0 91C0 80 0 72 6 62 8 60 9 59 10 56 12 54 12 50 12 47 12 46 12 44 12 42L13 32C14 22 15 10 16 0L35 0Z","url(#td-g4)","translate(52.1988 124.9647)"],
  ["M87 125C89 125 90 125 92 125 93 136 94 146 95 157 95 162 95 167 96 171 96 172 96 172 95 172 94 172 92 172 90 172L90 172C88 172 86 172 84 172 80 172 76 172 72 172 72 174 72 179 69 180 65 180 67 176 67 173 67 173 67 173 66 172 66 172 65 172 64 172 64 171 64 168 65 167L65 157C66 146 67 135 68 125L87 125Z","#4ac510"],
  ["M70 125L73 125 72 172C72 174 72 179 69 180 65 180 67 176 67 173 67 172 67 170 67 168L67 158C68 147 69 136 70 125Z","#f7fcf3"],
  ["M87 125C89 125 90 125 92 125 93 136 94 146 95 157 95 162 95 167 96 171 96 172 96 172 95 172 94 172 92 172 90 172L90 172C90 170 90 168 90 166L89 153C88 144 88 134 87 125Z","#2aa105"],
  ["M59 187L59 187C60 186 61 185 62 185 64 183 68 181 71 183 73 184 72 188 72 189 69 201 70 213 70 226 68 226 66 226 64 227 63 227 63 227 63 228 61 230 59 231 57 231 56 232 54 232 52 232L52 216C52 205 52 197 59 187Z","#4ac510"],
  ["M57 231C57 223 57 215 57 207 57 201 59 194 63 188 64 187 66 184 68 186 70 187 68 191 67 192 66 195 65 198 65 201 64 205 64 209 64 214L64 227C63 227 63 227 63 228 61 230 59 231 57 231Z","#f7fcf3"],
  ["M96 171C96 174 96 176 97 179 98 182 100 184 102 187 104 190 106 194 107 198 108 203 108 209 108 215L108 227C108 228 108 231 108 232 106 232 104 232 102 231 102 228 102 223 102 219 102 212 102 204 100 197 99 193 98 190 95 187 94 185 92 183 91 181 90 179 90 175 90 172 92 172 94 172 95 172 96 172 96 172 96 171Z","#108203"],
  ["M82 115C84 115 91 115 92 115 93 117 96 121 93 122 92 123 86 123 85 123 80 122 73 123 68 123 67 122 66 122 66 121 65 119 67 117 68 115 72 115 78 115 82 115Z","#2aa105"],
  ["M82 115C84 115 91 115 92 115 93 117 96 121 93 122 92 123 86 123 85 123 86 122 87 122 88 122 90 121 89 118 88 116 88 116 87 116 87 115 87 115 87 115 88 115 87 115 84 115 82 115L82 115Z","#108203"],
  ["M70 116L74 116C73 117 73 119 73 120 73 120 73 121 73 122L73 122C72 122 71 122 70 122 67 122 69 117 70 116Z","#f7fcf3"],
];

// Question 412: the pilot's table. A ring of seats on green baize, a glass
// bottle thrown on the spin curve, the chosen seat lit, then a card that
// slides up from below and turns over. Sizes are shares of the post and of
// the table, so the row (322) and the viewer (402 × 724) draw one picture.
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

const CSS = `
.td { grid-template-columns: minmax(0, 1fr); position: relative; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; gap: clamp(6px, 2.4cqi, 12px); height: 100%; }
.td-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 30px; padding-right: 34px; min-width: 0; }
.td-head > :first-child { min-width: 0; }
.td-count { flex: none; font-weight: 800; font-size: clamp(12px, 3.8cqi, 15px); padding: 3px 10px; border-radius: 999px; background: rgb(0 0 0 / 0.28); color: #fde68a; font-variant-numeric: tabular-nums; }
.td-stage { position: relative; min-height: 0; container-type: size; }
.td-table { position: absolute; left: 50%; top: 50%; width: min(100cqw, 100cqh); aspect-ratio: 1; margin: 0; transform-origin: 50% 50%; translate: -50% -50%; touch-action: none; container-type: inline-size; }
.td-felt { position: absolute; inset: 4%; border-radius: 50%; background: radial-gradient(circle at 50% 42%, rgb(255 255 255 / 0.10), rgb(0 0 0 / 0.12) 72%); box-shadow: inset 0 0 0 1.4cqw rgb(0 0 0 / 0.14); }
.td-ring { position: absolute; inset: 13%; border-radius: 50%; border: 0.7cqw dashed rgb(255 255 255 / 0.22); }
.td-seat, .td-seat.s-avatar { position: absolute; display: grid; width: 17cqw; aspect-ratio: 1; translate: -50% -50%; border-radius: 50%; display: grid; place-items: center; overflow: hidden; font-weight: 800; font-size: 7.6cqw; line-height: 1; color: #052e16; background: var(--c); box-shadow: 0 0.9cqw 2.2cqw rgb(0 0 0 / 0.35), 0 0 0 0 rgb(253 230 138 / 0); transition: box-shadow 0.35s var(--s-ease-out), opacity 0.35s; }
.td-seat img { width: 100%; height: 100%; object-fit: cover; display: block; }
.td-seat.td-hit { box-shadow: 0 0 0 1.6cqw #fde68a, 0 0 9cqw rgb(253 230 138 / 0.85); }
.td-table.td-picked .td-seat:not(.td-hit) { opacity: 0.55; }
.td-bottle { position: absolute; left: 50%; top: 50%; width: 20%; height: 55%; margin: -27.5% 0 0 -10%; filter: drop-shadow(0 2cqw 2cqw rgb(0 0 0 / 0.45)); will-change: transform; }
.td-bottle svg { width: 100%; height: 100%; display: block; }
.td-ctrl { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.td-ctrl .s-button--primary, .td-sheet .td-go .s-button--primary { width: 100%; background: #fde68a; color: #052e16; box-shadow: 0 4px 0 #ca8a04; font-weight: 800; }
.td-ctrl .s-button--primary:disabled { opacity: 0.55; box-shadow: none; }
.td-hint { font-size: clamp(11px, 3.5cqi, 14px); line-height: 1.25; text-align: center; color: rgb(255 255 255 / 0.92); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-height: 1.25em; }
.td-sheet { position: relative; height: clamp(150px, 54cqmin, 230px); perspective: 900px; will-change: transform; }
.td-card { position: absolute; inset: 0; }
.td-face { position: absolute; inset: 0; border-radius: 18px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: clamp(6px, 2.4cqi, 12px); padding: clamp(10px, 4cqi, 18px); text-align: center; box-shadow: 0 6px 16px rgb(0 0 0 / 0.35); min-width: 0; }
.td-front { background: linear-gradient(160deg, #fef3c7, #fbbf24); color: #3b1f00; }
.td-back { background: #ffffff; color: #1c1c1e; }
.td-ava { width: clamp(34px, 12cqi, 52px); aspect-ratio: 1; border-radius: 50%; display: grid; place-items: center; overflow: hidden; font-weight: 800; font-size: clamp(16px, 5.4cqi, 24px); color: #052e16; background: var(--c); box-shadow: 0 0 0 3px rgb(255 255 255 / 0.8); flex: none; }
.td-ava img { width: 100%; height: 100%; object-fit: cover; }
.td-who { font-weight: 800; font-size: clamp(15px, 5cqi, 20px); line-height: 1.2; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.td-pair { display: flex; gap: 8px; width: 100%; }
.td-pair > div { flex: 1; display: grid; min-width: 0; }
.td-face .s-button--primary { background: #3b1f00; color: #fde68a; font-weight: 800; }
.td-face .s-button--secondary { background: rgb(59 31 0 / 0.12); color: #3b1f00; font-weight: 700; }
.td-back .s-button--primary { background: #052e16; color: #fde68a; }
.td-back .s-button--secondary { background: rgb(5 46 22 / 0.1); color: #052e16; }
.td-face .s-chip { background: transparent; color: #b45309; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; font-size: clamp(11px, 3.6cqi, 14px); padding: 0; }
.td-q { font-weight: 650; font-size: clamp(14px, 4.6cqi, 19px); line-height: 1.3; text-wrap: balance; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; }
.td-small { font-size: clamp(11px, 3.5cqi, 14px); color: #6c4a1a; line-height: 1.25; }
.td-back .td-small { color: #4b5563; }
.td-dots { display: inline-flex; gap: 4px; }
.td-dots i { width: 6px; height: 6px; border-radius: 50%; background: #92400e; animation: td-dot 1.2s var(--s-ease-in-out) infinite; }
.td-dots i:nth-child(2) { animation-delay: 0.15s; } .td-dots i:nth-child(3) { animation-delay: 0.3s; }
@keyframes td-dot { 0%, 60%, 100% { transform: translateY(0); opacity: 0.45; } 30% { transform: translateY(-5px); opacity: 1; } }
.td-board { display: flex; flex-direction: column; gap: 6px; min-height: 0; overflow: hidden; }
.td-line { display: flex; align-items: center; gap: 10px; padding: 6px 10px; border-radius: 14px; background: rgb(0 0 0 / 0.22); min-width: 0; }
.td-line .td-ava { width: 30px; font-size: 14px; box-shadow: none; }
.td-line b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 700; }
.td-line > span:last-child { flex: none; font-variant-numeric: tabular-nums; color: #fde68a; font-weight: 700; font-size: 0.92em; }
.td-crown { box-shadow: inset 0 0 0 2px #fde68a; }
@media (prefers-reduced-motion: reduce) { .td-dots i { animation: none; } }
`;


const SEAT_COLORS = ["#F9A8D4", "#93C5FD", "#FDE68A", "#A7F3D0", "#C4B5FD", "#FDBA74", "#FCA5A5", "#99F6E4"];
const SPIN = [0.12, 0.6, 0.1, 1]; // EASE.spin, as numbers for the seat crossings
const usable = (src) => typeof src === "string" && /^(https|data):/.test(src);
const letter = (name) => ([...String(name ?? "?").trim()][0] ?? "?").toUpperCase();

// The bottle from the pilot (drawn in Pencil), paths made absolute and rounded.
const Bottle = ({ label }) => (
  <svg viewBox="0 0 160 440" role="img" aria-label={label}>
    <defs dangerouslySetInnerHTML={{ __html: BOTTLE_DEFS }} />
    {BOTTLE.map(([d, fill, t], i) => <path key={i} d={d} fill={fill} transform={t} />)}
  </svg>
);

const Face = ({ m, color, className }) => (
  <span className={`s-avatar ${className}`} style={{ "--c": color }} aria-hidden="true">
    {usable(m?.avatarUrl) ? <img src={m.avatarUrl} alt="" /> : letter(m?.displayName ?? m?.userId?.replace(/^@/, ""))}
  </span>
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
  // Whoever was called may have left the chat with a dare in hand. The wait is
  // on the host's clock, from the spin or the card, so it is one on every phone.
  const idle = now !== undefined && now - (Number(card?.at ?? spin?.at) || 0) >= WAIT_MS;

  // The ring shows eight at most; whoever the bottle chose is always on it.
  const ring = people.slice(0, 8);
  if (spin?.who && !ring.some((m) => m.userId === spin.who)) {
    const chosen = people.find((m) => m.userId === spin.who);
    if (chosen) ring[ring.length - 1] = chosen;
  }
  const seat = (id) => Math.max(0, ring.findIndex((m) => m.userId === id));
  const seatAngle = (id) => (seat(id) / Math.max(1, ring.length)) * 360;
  const colorOf = (id) => SEAT_COLORS[seat(id) % SEAT_COLORS.length];

  // ---- the throw ---------------------------------------------------------
  // The bottle's angle is the phone's own: it is thrown when a spin happens
  // with the post on screen and simply points at its seat when the post opens.
  // The result — the lit seat, the title, the card — waits for it to land.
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
    sound("tick");
    // A light tick each time the neck passes a seat.
    for (const t of crossings(to - from, 360 / Math.max(2, ring.length), ms, SPIN).slice(-12)) setTimeout(() => haptic("light"), t);
    await move(bottleRef.current, [{ transform: `rotate(${from}deg)` }, { transform: `rotate(${to}deg)` }], { duration: ms, easing: EASE.spin });
    angle.current = to;
    // Two spins in one moment are one: if the room settled on someone else,
    // the bottle swings on to them.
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
    sound("pick");
    haptic(latest.current?.who === me ? "medium" : "light");
    setTimeout(() => { if ((latest.current?.n ?? 0) === n) setRevealed(n); }, 750);
  };
  useChanged(spin?.n ?? 0, (n, before) => { if (n > before) throwBottle(); });

  // Opening the post, a reload, a new game: no throw, just where it points.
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
  // The bottle keeps its angle across renders: React never sets it.
  useLayoutEffect(() => {
    if (bottleRef.current && !busy.current) bottleRef.current.style.transform = `rotate(${angle.current}deg)`;
  });

  const shownWho = who && landed === (spin?.n ?? 0) && !throwing ? who : null;
  const hit = shownWho && seat(shownWho) >= 0 ? shownWho : null;
  useChanged(hit ?? "", (id) => {
    for (const el of tableRef.current?.querySelectorAll(".td-seat") ?? []) el.style.transform = "";
    if (!id) return;
    const el = tableRef.current?.querySelector(`[data-seat="${seat(id)}"]`);
    move(el, [{ transform: "scale(1)" }, { transform: "scale(1.3)" }, { transform: "scale(1.12)" }], { duration: 550, easing: EASE.pop });
  });

  // ---- the sheet: a card that comes up from below and turns over ---------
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
      move(sheetRef.current, [{ transform: "translateY(0)" }, { transform: "translateY(115%)" }], { duration: 260, easing: EASE.in }).then(() => {
        setLeaving(false);
        setSheetOn(false);
      });
    }
  });
  useLayoutEffect(() => {
    if (!sheetOn || !entering.current) return;
    entering.current = false;
    move(sheetRef.current, [{ transform: "translateY(115%)" }, { transform: "translateY(0)" }], { easing: { stiffness: 300, damping: 26 } });
  }, [sheetOn]);

  // The card turns over in two halves: edge-on, the other face, back flat. One
  // face is drawn at a time, so nothing rests on backface-visibility.
  const [faceUp, setFaceUp] = useState(Boolean(card));
  const flipping = useRef(false);
  const halfway = useRef(false);
  useChanged(card ? `${card.k}${card.i}` : "", (key) => {
    if (!key || !cardRef.current) return;
    flipping.current = true;
    move(cardRef.current, [{ transform: "rotateY(0deg)" }, { transform: "rotateY(90deg)" }], { duration: 200, easing: EASE.in }).then(() => {
      halfway.current = true;
      setFaceUp(true);
    });
  });
  useLayoutEffect(() => {
    if (!halfway.current) return;
    halfway.current = false;
    move(cardRef.current, [{ transform: "rotateY(-90deg)" }, { transform: "rotateY(0deg)" }], { easing: { stiffness: 260, damping: 20 } }).then(() => { flipping.current = false; });
  }, [faceUp]);
  useEffect(() => {
    if (flipping.current || leaving) return;
    if (faceUp !== Boolean(view.card)) setFaceUp(Boolean(view.card));
  });

  // The table shrinks into the space the sheet leaves, and grows back.
  const box = useRef(null);
  useLayoutEffect(() => {
    const el = tableRef.current;
    if (!el) return;
    // `translate: -50% -50%` centres it, so its offset point IS its centre.
    const r = { x: el.offsetLeft, y: el.offsetTop, s: el.offsetWidth };
    const b = box.current;
    box.current = r;
    if (!b || !b.s || !r.s || (Math.abs(b.s - r.s) < 1 && Math.abs(b.y - r.y) < 1)) return;
    move(el, [{ transform: `translate(${b.x - r.x}px, ${b.y - r.y}px) scale(${b.s / r.s})` }, { transform: "none" }], { duration: 420, easing: EASE.out });
  });

  // ---- a throw by finger ---------------------------------------------------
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

  // ---- the moves (the room's rules, unchanged) ----------------------------
  const spinIt = (turns = 4) => {
    if (!members) return;
    const pool = people.filter((m) => m.userId !== spin?.who);
    const from = pool.length ? pool : people;
    const chosen = from[Math.floor(Math.random() * from.length)];
    if (!chosen) return;
    const at = seat(chosen.userId) / Math.max(1, ring.length);
    const a = ((spin?.a ?? 0) - ((spin?.a ?? 0) % 360)) + 360 * turns + Math.round(at * 360);
    sound("pop");
    haptic("medium");
    apply({ batch: { ops: [{ set: { path: "spin", value: { n: (spin?.n ?? 0) + 1, who: chosen.userId, a, open: true, at: now ?? 0 } } }, { del: { path: "card" } }] } }, summary({ line: every((w) => w.pointed(first(chosen.userId))), turn: chosen.userId === me ? undefined : chosen.userId }));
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
    if (!members || !spin) return;
    sound(ok ? "win" : "tap");
    haptic(ok ? "success" : "light");
    apply({ batch: { ops: [{ setIfAbsent: { path: ["res", String(spin.n)], value: { by: me, ok } } }, { del: { path: "card" } }, { set: { path: ["spin", "open"], value: false } }] } }, summary({ line: every(line) }));
  };

  // Anyone can call time on a card left open: it counts as that person's pass,
  // once, under the spin's key, whoever else presses at the time.
  const timeUp = () => {
    if (!members || !spin) return;
    sound("tap");
    haptic("light");
    apply({ batch: { ops: [{ setIfAbsent: { path: ["res", String(spin.n)], value: { by: who, ok: false } } }, { del: { path: "card" } }, { set: { path: ["spin", "open"], value: false } }] } }, summary({ line: every((w) => w.timedOut(first(who))) }));
  };

  const again = () => {
    sound("pop");
    apply({ batch: { ops: ["card", "spin", "res"].map((path) => ({ del: { path } })) } }, summary({ line: every((w) => w.fresh) }));
  };

  const stageRef = useRef(null);
  useChanged(over ? "over" : "", (now) => {
    if (!now) return;
    sound("win");
    haptic("success");
    burst(stageRef.current, { from: [0.5, 0.2], up: false, colors: ["#FDE68A", "#F9A8D4", "#93C5FD", "#A7F3D0", "#FFFFFF"] });
  });

  // ---- what each phone shows -----------------------------------------------
  const vWho = view.who;
  const vMine = vWho === me;
  const vCard = view.card;
  const cardText = vCard ? (vCard.k === "t" ? TRUTHS : DARES)[Number(vCard.i) % 24]?.[l] : "";
  const tally = people
    .filter((m) => did[m.userId] || passed[m.userId])
    .map((m) => ({ id: m.userId, m, d: did[m.userId] ?? 0, p: passed[m.userId] ?? 0 }))
    .sort((a, b) => b.d - a.d || a.p - b.p);
  const best = tally[0] && tally.filter((t) => t.d === tally[0].d).length === 1 ? tally[0] : null;
  const busyNow = throwing || (who && landed !== (spin?.n ?? 0));
  const title = over ? w.over : busyNow ? w.spinning : shownWho ? (shownWho === me ? w.yours : w.plays(first(shownWho))) : w.title;

  const board = (max) => (
    <div className="td-board">
      {tally.slice(0, max).map((t, i) => (
        <div key={t.id} className={`td-line${best && i === 0 ? " td-crown" : ""}`}>
          <Face m={t.m} color={colorOf(t.id)} className="td-ava" />
          <b>{t.m.displayName}</b>
          <span>{w.tally(t.d, t.p)}</span>
        </div>
      ))}
    </div>
  );

  const table = (
    <div ref={tableRef} className={`td-table${hit ? " td-picked" : ""}`} role="group" aria-label={w.ring} style={{ touchAction: "none" }} onPointerDown={down} onPointerMove={follow} onPointerUp={up} onPointerCancel={() => { drag.current = null; }}>
      <div className="td-felt" aria-hidden="true" />
      <div className="td-ring" aria-hidden="true" />
      {ring.map((m, i) => {
        const t = (i / Math.max(1, ring.length)) * Math.PI * 2;
        return (
          <span key={m.userId} data-seat={i} className={`s-avatar td-seat${m.userId === hit ? " td-hit" : ""}`} style={{ left: `${50 + Math.sin(t) * 37}%`, top: `${50 - Math.cos(t) * 37}%`, "--c": SEAT_COLORS[i % SEAT_COLORS.length] }} aria-label={m.displayName}>
            {usable(m.avatarUrl) ? <img src={m.avatarUrl} alt="" /> : letter(m.displayName)}
          </span>
        );
      })}
      <div ref={bottleRef} className="td-bottle"><Bottle label={w.bottle} /></div>
    </div>
  );

  const vm = vWho ? people.find((m) => m.userId === vWho) : null;
  const sheet = sheetOn && vWho ? (
    <div ref={sheetRef} className="td-sheet">
      <div ref={cardRef} className="td-card">
        {!faceUp && (<div className="td-face td-front">
          <Face m={vm} color={colorOf(vWho)} className="td-ava" />
          <div className="td-who">{vMine ? w.yourPick : w.picks(first(vWho))}</div>
          {vMine && !vCard ? (
            <div className="td-pair">
              <div><Button onPress={() => take("t")} disabled={leaving}>{w.truth}</Button></div>
              <div><Button onPress={() => take("d")} disabled={leaving}>{w.dare}</Button></div>
            </div>
          ) : !vCard ? (
            idle ? <div className="td-pair"><div><Button variant="secondary" onPress={() => spinIt()} disabled={leaving}>{w.skip}</Button></div></div>
              : <>
                  <span className="td-dots" aria-hidden="true"><i /><i /><i /></span>
                  <Only in="expanded"><div className="td-pair"><div><Button variant="secondary" onPress={() => spinIt()} disabled={leaving}>{w.skip}</Button></div></div></Only>
                </>
          ) : null}
        </div>)}
        {faceUp && (<div className="td-face td-back">
          {vCard && (
            <>
              <span className="s-chip">{vCard.k === "t" ? w.truth : w.dare}</span>
              <div className="td-q">{cardText}</div>
              {vMine ? (
                <div className="td-pair">
                  <div style={{ flex: 2, display: "grid" }}><Button onPress={() => finish(true, (w) => w.did(first(me)))} disabled={leaving}>{w.done}</Button></div>
                  <div><Button variant="secondary" onPress={() => finish(false, (w) => w.passed(first(me)))} disabled={leaving}>{w.pass}</Button></div>
                </div>
              ) : idle ? (
                <div className="td-pair"><div><Button variant="secondary" onPress={timeUp} disabled={leaving}>{w.timeUp}</Button></div></div>
              ) : (
                <div className="td-small">{w.left(ROUNDS - played)}</div>
              )}
            </>
          )}
        </div>)}
      </div>
    </div>
  ) : null;

  return (
    <Scene theme="party" bg="radial-gradient(110% 85% at 50% 0%, #166534, #052e16 76%)">
      <style>{CSS}</style>
      <div className="td">
        <div className="td-head">
          <Text variant="title" truncate>{title}</Text>
          {!over && <span className="td-count">{`${played}/${ROUNDS}`}</span>}
        </div>
        <div className="td-stage" ref={stageRef}>
          {over ? <><Only in="row">{board(3)}</Only><Only in="expanded">{board(12)}</Only></> : table}
        </div>
        {over ? (
          <div className="td-ctrl">
            <div className="td-hint">{best ? w.most(first(best.id)) : w.tie}</div>
            <Button onPress={again}>{w.again}</Button>
          </div>
        ) : sheet ?? (
          <div className="td-ctrl">
            <Button onPress={() => spinIt()} disabled={!canSpin}>{w.spin}</Button>
            <div className="td-hint">{busyNow ? "" : played ? w.left(ROUNDS - played) : w.flick}</div>
            <Only in="expanded">{tally.length > 0 && board(12)}</Only>
          </div>
        )}
      </div>
    </Scene>
  );
}
