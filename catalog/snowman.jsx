import { useEffect, useRef, useState } from 'react';
import { Spiral, useSharedState, useRoomMembers, useNow, useSealed, useChanged, useSound, useHaptic, useExpand, useViewport, summary } from '@spiral/sdk';
import { Scene, Text, Meta, Button, Choice, Only } from '@spiral/ui';
import { animate, burst, EASE } from '@spiral/play';

const MISSES = 7;
const KEPT_ROUNDS = 30;
const WAIT_MS = 15 * 60_000;

const LISTS = {
  uk: 'абрикос акула ананас апельсин бабуся бджола білка блискавка будинок ведмідь велосипед веселка вишня вітрило водоспад ворона вулкан гітара глобус годинник голуб гора горобець гриб груша дельфін дерево дзеркало дорога жабка жираф журавель замок заєць зебра зірка зошит казка капуста карта каштан квітка кенгуру кішка книжка колесо комета корабель корова котик кульбаба лелека лимон лисиця літак ложка малина метелик млин море морозиво музика носоріг обрій олівець острів павук парасолька пінгвін пиріг подушка помідор пташка ракета ріка рибалка роза рукавичка садок сніжинка сова сонечко соняшник стіл тигр торт трактор троянда черепаха чайка човен шоколад штурвал яблуко ягода ялинка'.split(' '),
  ru: 'абрикос акула ананас апельсин бабочка белка береза ведро велосипед ветер вишня водопад ворона вулкан гитара глобус голубь гора гриб груша дельфин дерево дорога дракон дудка жираф журавль заяц замок звезда зебра зеркало игрушка капуста карта каштан кенгуру кисточка книга колесо комета конфета корабль корова котенок кошка кукла лампа лимон лиса лодка ложка малина матрешка медведь мельница море мороженое музыка облако одуванчик озеро олень остров палатка паук пингвин пирог подушка помидор птица радуга ракета река рыбак ромашка самолет сова солнце стакан тигр торт трактор тюльпан улитка утенок фонарик цветок чайка чашка черепаха шоколад штурвал яблоко ягода якорь'.split(' '),
  en: 'acorn anchor apple badger balloon banana basket beaver bicycle biscuit blanket bridge bucket butterfly button cactus camera candle carrot castle cherry cloud coconut comet compass cookie cotton crayon daisy dolphin dragon drum eagle feather fiddle flower forest fountain garden giraffe glove guitar hammer harbour hedgehog helmet honey island jacket jelly kangaroo kettle kitten ladder lantern lemon lighthouse lizard magnet mango meadow mitten monkey moon mountain mushroom napkin notebook ocean orange otter owl paddle panda parrot peach pebble pencil penguin pepper piano pillow pirate pumpkin puppy rabbit rainbow ribbon river rocket saddle sailor sandwich scarf shadow snowflake spider squirrel starfish sunflower teapot tiger tractor trumpet tulip turtle umbrella violin walnut whale window'.split(' '),
};
const ALPHABET = { uk: 'абвгґдеєжзиіїйклмнопрстуфхцчшщьюя', ru: 'абвгдежзийклмнопрстуфхцчшщъыьэюя', en: 'abcdefghijklmnopqrstuvwxyz' };

const WORDS = {
  uk: {
    title: 'Сніговик тане', set: 'Загадати слово', pick: 'Оберіть слово', onlyYou: 'Його бачите лише ви', rule: 'Один загадує, решта рятує сніговика літерами', choosing: (n) => `${n} обирає слово`,
    guess: 'Рятуйте сніговика: оберіть літеру', open: 'Відкрийте, щоб вгадувати', yours: (s) => `Ваше слово: ${s}`, waiting: (n) => `Чекаємо, поки ${n} відкриє пост`, watching: 'Вгадують інші, ви дивитесь', left: (n) => `Спроб лишилось: ${n}`, tried: (l) => `літера ${l}`, hit: (l) => `${l} — є!`, miss: (l) => `${l} — немає, сніговик тане`,
    saved: (s) => `Врятовано! Слово: ${s}`, wonT: 'Врятовано! ☃️', lostT: 'Розтанув… 💧', melted: (s) => `Розтанув… Слово: ${s}`, again: 'Загадати нове', starts: 'слово загадано — рятуйте сніговика', score: (a, b) => `Врятовано ${a} · розтануло ${b}`, broken: (n) => `${n}: відповіді не збігаються зі словом`, inWord: { uk: 'Слово українською', ru: 'Слово російською', en: 'Слово англійською' }, slot: (i, l) => `Літера ${i}: ${l || 'ще не відома'}`, key: (l, s) => `Літера ${l}${s}`, used: ', уже була', man: (n) => `Сніговик, розтало частин: ${n} з ${MISSES}`, elsewhere: 'Слово на іншому телефоні — відкрийте пост там', failed: 'Не вдалося записати — спробуйте ще раз', over: 'Почати спочатку', dropped: (n) => `${n} не відповідає: нове коло`,
  },
  ru: {
    title: 'Снеговик тает', set: 'Загадать слово', pick: 'Выберите слово', onlyYou: 'Его видите только вы', rule: 'Один загадывает, остальные спасают снеговика буквами', choosing: (n) => `${n} выбирает слово`,
    guess: 'Спасайте снеговика: выберите букву', open: 'Откройте, чтобы угадывать', yours: (s) => `Ваше слово: ${s}`, waiting: (n) => `Ждём, пока ${n} откроет пост`, watching: 'Угадывают другие, вы смотрите', left: (n) => `Попыток осталось: ${n}`, tried: (l) => `буква ${l}`, hit: (l) => `${l} — есть!`, miss: (l) => `${l} — нет, снеговик тает`,
    saved: (s) => `Спасён! Слово: ${s}`, wonT: 'Спасён! ☃️', lostT: 'Растаял… 💧', melted: (s) => `Растаял… Слово: ${s}`, again: 'Загадать новое', starts: 'слово загадано — спасайте снеговика', score: (a, b) => `Спасено ${a} · растаяло ${b}`, broken: (n) => `${n}: ответы не совпадают со словом`, inWord: { uk: 'Слово на украинском', ru: 'Слово на русском', en: 'Слово на английском' }, slot: (i, l) => `Буква ${i}: ${l || 'ещё не известна'}`, key: (l, s) => `Буква ${l}${s}`, used: ', уже была', man: (n) => `Снеговик, растаяло частей: ${n} из ${MISSES}`, elsewhere: 'Слово на другом телефоне — откройте пост там', failed: 'Не удалось записать — попробуйте ещё раз', over: 'Начать сначала', dropped: (n) => `${n} не отвечает: новый круг`,
  },
  en: {
    title: 'Melting snowman', set: 'Seal a word', pick: 'Pick your word', onlyYou: 'Only you can see it', rule: 'One seals a word, the rest save the snowman letter by letter', choosing: (n) => `${n} is picking a word`,
    guess: 'Save the snowman: pick a letter', open: 'Open to guess', yours: (s) => `Your word: ${s}`, waiting: (n) => `Waiting for ${n} to open the post`, watching: 'The others guess, you watch', left: (n) => `Tries left: ${n}`, tried: (l) => `letter ${l}`, hit: (l) => `${l}: yes!`, miss: (l) => `${l}: no, the snowman melts`,
    saved: (s) => `Saved! The word: ${s}`, wonT: 'Saved! ☃️', lostT: 'Melted… 💧', melted: (s) => `Melted… The word: ${s}`, again: 'Seal a new one', starts: 'sealed a word — save the snowman', score: (a, b) => `Saved ${a} · melted ${b}`, broken: (n) => `${n}: the answers do not match the word`, inWord: { uk: 'The word is Ukrainian', ru: 'The word is Russian', en: 'The word is English' }, slot: (i, l) => `Letter ${i}: ${l || 'not known yet'}`, key: (l, s) => `Letter ${l}${s}`, used: ', already tried', man: (n) => `Snowman, ${n} of ${MISSES} parts melted`, elsewhere: 'The word is on another phone — open the post there', failed: "Couldn't save that — try again", over: 'Start over', dropped: (n) => `${n} isn't answering: new round`,
  },
};
const language = () => Spiral.language ?? String(navigator.language ?? '').slice(0, 2);
const every = (say) => Object.fromEntries(Object.entries(WORDS).map(([l, w]) => [l, say(w)]));
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const threeWords = (l) => {
  const list = LISTS[l] ?? LISTS.en;
  const picked = new Set();
  while (picked.size < 3) picked.add(list[Math.floor(Math.random() * list.length)]);
  return [...picked];
};
const spots = (word, letter) => [...word].flatMap((c, i) => (c === letter ? [i] : []));

const SNOWMAN_DEFS = "<linearGradient id=\"sn-g2\" x1=\"-1\" x2=\"1\" gradientUnits=\"userSpaceOnUse\" gradientTransform=\"matrix(-2.100511 -10.387911 24.25973 -0.991821 24.1356 8.0762)\"><stop offset=\"0\" stop-color=\"#f76001\"/><stop offset=\"1\" stop-color=\"#ff9005\"/></linearGradient>";
const SNOWMAN_FILLS = `d11514 f41e1b aa0f11 8a2c0e 1c1c1d c3e1fb f9fcfd 2d2c2f fa6701 9f4919 c11010 9fc7ed url(#sn-g2) ff8404`.split(' ').map((f) => (f[0] === 'u' ? f : '#' + f));
const SNOWMAN = `
gM92 152h1l5 5 4 2c2 1 3 1 5 2l5 1c1 1 5 2 5 2v1c2 1 4 1 4 1h1c1 0 5 1 7 1 1 0 3 1 4 1v-1h1c2 0 5 1 7 1h5 3 5 3c3 0 2 0 4 1 1 1 1 1 1 2 1 2 2 3 2 5 1 2 2 6 2 8 1 2 1 4 1 6 1 3 1 5 2 8v3 2c1 3 1 5 1 8 1-1 5-1 6-1 10-1 20-4 28-9 1 2 2 4 3 5l3 7c1 2 2 4 2 6 2 3 3 5 4 8 0 2 1 4 2 6 1 3 2 6 3 8 0 1 1 3 1 3l1 4c1 1 1 3 1 4l-3 3v2h-1l1 1c2 3 9 14 9 18 0 0 0 1-1 2l3 3c1 2 3 4 4 6 17 31 7 73-20 95-6 4-12 8-18 10-19 9-47 11-67 9-24-3-43-11-58-29-13-17-19-38-17-60 2-20 11-36 27-48l3-3c-3-2-6-8-8-11-5-11-6-28-2-40 1-5 3-7 5-12 2-4 3-6 6-9 0-1-1-1-1-2-3-3-3-6-3-10 1-4 3-7 5-11 0-5-2-11 4-14z
fM92 152h1l5 5 4 2c2 1 3 1 5 2l5 1c1 1 5 2 5 2v1c2 1 4 1 4 1h1c1 0 5 1 7 1 1 0 3 1 4 1v-1h1c2 0 5 1 7 1h5 3 5 3c3 0 2 0 4 1 1 1 1 1 1 2 1 2 2 3 2 5 1 2 2 6 2 8 1 2 1 4 1 6 1 3 1 5 2 8v3 2c1 3 1 5 1 8 0 1 1 3 1 5v8c0 1 1 3 0 4 1 1 1 3 1 4v5 6 8 6c0 5 0 5-1 10-1 4-2 7-4 11v1c-18 2-48 0-66-4-5-2-18-5-18-11l3-3c-3-2-6-8-8-11-5-11-6-28-2-40 1-5 3-7 5-12 2-4 3-6 6-9 0-1-1-1-1-2-3-3-3-6-3-10 1-4 3-7 5-11 0-5-2-11 4-14z
aM92 152h1l5 5 4 2c2 1 3 1 5 2l5 1c1 1 5 2 5 2v1c2 1 4 1 4 1h1c1 0 5 1 7 1 1 0 3 1 4 1-1 2-2 4-2 7-1 4-4 19-3 23-1 0-4-1-5-1v4c-3 0-6-1-9-1-1-1-3-1-4-2-3 0-5-1-7-2l-4-1c-2-1-5-2-7-3-1-1-3-1-4-3H87c0-1-1-1-1-2-3-3-3-6-3-10 1-4 3-7 5-11 0-5-2-11 4-14z
aM117 165c2 1 4 1 4 1h1c1 0 5 1 7 1 1 0 3 1 4 1-1 2-2 4-2 7-1 4-4 19-3 23-1 0-4-1-5-1v4c-3 0-6-1-9-1-1-1-3-1-4-2s-1-2-1-4v-1c0-6 1-9 2-14 2-5 2-11 6-14z
bM129 167c1 0 3 1 4 1-1 2-2 4-2 7-1 4-4 19-3 23-1 0-4-1-5-1-1-6 2-24 6-30z
bM117 165c2 1 4 1 4 1-3 4-4 11-5 16-1 3-3 10-2 13-2 0-4 0-5-1v-1c0-6 1-9 2-14 2-5 2-11 6-14z
aM107 161l5 1c1 1 5 2 5 2v1c-4 3-4 9-6 14-1 5-2 8-2 14v1c0 2 0 3 1 4-3 0-5-1-7-2l-4-1c-1-2-1-3-2-5 1-4 2-12 5-14-1-5 0-11 4-14l1-1z
bM106 162c2 1 3 1 4 1-4 5-3 8-5 14s-3 8-3 15c-2-1-3-1-5-2 1-4 2-12 5-14-1-5 0-11 4-14z
kM92 152h1l5 5s-1 1-2 1l-1 1c-1 2-2 3-2 6 0 1-1 5-1 5-2 5-3 8-4 13v1 5H87c0-1-1-1-1-2-3-3-3-6-3-10 1-4 3-7 5-11 0-5-2-11 4-14z
cM87 189c0-1-1-1-1-2-3-3-3-6-3-10 1 2 3 6 5 7v5H87z
bM96 158c1 1 3 2 4 2-4 5-3 7-4 13-1 0-2 4-3 5-1 3-1 5-2 9-1-1-3-2-3-4 1-5 2-8 4-13 0 0 1-4 1-5 0-3 1-4 2-6l1-1z
aM133 167h1c2 0 5 1 7 1h5 3 5 3c3 0 2 0 4 1 1 1 1 1 1 2 1 2 2 3 2 5 1 2 2 6 2 8 1 2 1 4 1 6 1 3 1 5 2 8v3c-2 1-5 1-7 1h-3c-2 0-1-1-1-3h-5-1-9-5-1c-3 0-6-1-9-1-1-4 2-19 3-23 0-3 1-5 2-7v-1z
aM133 167h1c2 0 5 1 7 1h5v1c-3 6-4 23-3 30h-5-1c-3 0-6-1-9-1-1-4 2-19 3-23 0-3 1-5 2-7v-1z
bM141 168h5v1c-3 6-4 23-3 30h-5c-1-4 0-21 1-25 0-2 1-4 2-6z
aM157 168c3 0 2 0 4 1 1 1 1 1 1 2 1 2 2 3 2 5 1 2 2 6 2 8 1 2 1 4 1 6 1 3 1 5 2 8v3c-2 1-5 1-7 1h-3c-2 0-1-1-1-3-1-10-1-20-1-30-1 0-2 0-3-1h3z
dM157 168c3 0 2 0 4 1 1 1 1 1 1 2 1 2 2 3 2 5 1 2 2 6 2 8 1 2 1 4 1 6 1 3 1 5 2 8v3c-2 1-5 1-7 1h-3c-2 0-1-1-1-3 2 0 6-1 8-1-1-5-1-8-2-13-2-5-3-10-5-15 0-1-1-2-2-2z
cM159 170c2 1 3 5 4 7 0 2 1 6 1 8-2-5-3-10-5-15z
bM149 168h5c1 1 2 1 3 1 0 10 0 20 1 30h-5-1v-9c0-7 0-15 1-21v-1h-4z
lM86 261c3 4 7 7 12 9 14 7 33 9 49 9 7 0 14-1 20-1v1c-18 2-48 0-66-4-5-2-18-5-18-11l3-3z
dM162 202c2 0 5 0 7-1v2c1 3 1 5 1 8 0 1 1 3 1 5v8c0 1 1 3 0 4-2-5-4-10-6-16-1-3-2-6-3-10z
gM98 199c6 0 13 3 19 4 10 2 21 4 31 4 4 0 9-1 12 1s4 10 5 13c4 14 6 35-1 49-2 3-5 4-8 5h-8c-6 1-12 0-19-1-1 0-2-1-3-1s-2 0-4-1c-15-5-28-16-33-32-3-11-3-24 2-34 2-4 4-6 7-7z
eM147 243c3 0 7 1 9 3 2 3 3 6 2 9s-4 6-7 6c-5 1-10-2-11-7s2-10 7-11z
eM147 212c5-1 10 2 11 7s-2 10-7 11-10-2-11-7 2-10 7-11z
fM218 257h2l1 1c2 3 9 14 9 18 0 0 0 1-1 2l3 3c1 2 3 4 4 6 17 31 7 73-20 95-6 4-12 8-18 10-19 9-47 11-67 9-24-3-43-11-58-29-13-17-19-38-17-60 2-20 11-36 27-48 0 6 13 9 18 11-6-1-8 0-13 5-10 9-16 23-16 37 0 16 5 31 16 42 18 18 41 23 66 24 36 2 83-19 83-61 1-13-3-25-10-35-1-1-2-3-3-4 0-1-2-2-2-2 0-3-5-18-7-20h-3s1 0 1-1c0 0-1 0-1 1 0-1 5-3 6-4z
aM218 257h2l1 1c2 3 9 14 9 18 0 0 0 1-1 2s-2 1-4 1c0-1-1-1-1-1-3-6-5-13-9-18v1h-3s1 0 1-1c0 0-1 0-1 1 0-1 5-3 6-4z
cM218 257c0 1-1 1-1 3 1 3 9 16 8 19 0-1-1-1-1-1-3-6-5-13-9-18v1h-3s1 0 1-1c0 0-1 0-1 1 0-1 5-3 6-4z
aM204 201c1 2 2 4 3 5l3 7c1 2 2 4 2 6 2 3 3 5 4 8 0 2 1 4 2 6 1 3 2 6 3 8 0 1 1 3 1 3l1 4c1 1 1 3 1 4l-3 3v2h-1-2c-1 1-6 3-6 4 0-1 1-1 1-1 0 1-1 1-1 1h3c2 2 7 17 7 20-2 3-6 3-7-1l-2-8h-2c0-1-1-2-1-3s-1-3-1-4-1-1-1-2h-3v-1s0 1-1 1c-2 0-4 0-7 1h-1-7v1-1l2 1s1 1 1 2v-1c1 1 1 5 1 6v2c0 4 2 18-6 13-2-1-1-9-1-11h-2c0 3 0 9-2 11-2 1-5 0-6-1-1-2 0-6 1-8v-1-1h-2v2c-1 2-1 6-4 7-2 1-4 0-4-2-1-1-1-3 0-4v-1c2-4 3-7 4-11 1-5 1-5 1-10v-6-8-6-5c0-1 0-3-1-4 1-1 0-3 0-4v-8c0-2-1-4-1-5 1-1 5-1 6-1 10-1 20-4 28-9z
aM204 201c1 2 2 4 3 5l3 7c1 2 2 4 2 6 2 3 3 5 4 8-14 9-27 11-44 10v-5c0-1 0-3-1-4 1-1 0-3 0-4v-8c0-2-1-4-1-5 1-1 5-1 6-1 10-1 20-4 28-9z
aM204 201c1 2 2 4 3 5l3 7c-12 8-25 11-39 11v-8c0-2-1-4-1-5 1-1 5-1 6-1 10-1 20-4 28-9z
bM204 201c1 2 2 4 3 5-3 1-5 3-7 4-9 4-19 6-29 6 0-2-1-4-1-5 1-1 5-1 6-1 10-1 20-4 28-9z
bM210 213c1 2 2 4 2 6-10 7-28 12-40 10v3c0-1 0-3-1-4 1-1 0-3 0-4 14 0 27-3 39-11z
aM216 227c0 2 1 4 2 6 1 3 2 6 3 8-12 9-27 13-42 11-2 0-5-1-7-1v-8-6c17 1 30-1 44-10z
bM216 227c0 2 1 4 2 6v1c-11 8-25 11-39 10-2 0-5-1-7-1v-6c17 1 30-1 44-10z
bM221 241c0 1 1 3 1 3l1 4c-8 8-24 12-36 12-5-1-10-1-15-3v-6c2 0 5 1 7 1 15 2 30-2 42-11z
aM177 277v1c2-1 1-13 4-14 3 1 2 3 4 4 0 2-1 4-1 5v1h2v2h-2c0 3 0 9-2 11-2 1-5 0-6-1-1-2 0-6 1-8v-1z
dM205 262c1 0 5-1 6-1-1 4-1 3 1 7 0 2 4 11 3 12l-2-8h-2c0-1-1-2-1-3s-1-3-1-4-1-1-1-2h-3v-1z
cM180 263c1 0 3 1 4 1 0 0 0 1 1 1v3c-2-1-1-3-4-4-3 1-2 13-4 14v-1-1c0-2 1-10 2-11 0-1 1-1 1-2z
fM177 268c0-1 0-3 1-4l1 1c-1 1-2 9-2 11h-2c1-2 2-6 2-8z
aM204 263c1 0 1-1 1-1v1h3c0 1 1 1 1 2s1 3 1 4 1 2 1 3c1 3 5 17-4 13-1-1-3-12-3-14h-3c0-2 0-4-1-5-1 0-1 0-2-1h-1v-1c3-1 5-1 7-1z
cM204 263c-1 2-1 2 0 4 1 5 2 11 3 17v1c-1-1-3-12-3-14h-3c0-2 0-4-1-5-1 0-1 0-2-1h-1v-1c3-1 5-1 7-1z
aM196 264h1v1h1c1 1 1 1 2 1 1 1 1 3 1 5 1 4 2 8 2 12 1 7-8 5-7 1 0-2-1-8-1-11-1 0-1 1-2 1v-2c0-1 0-5-1-6v1c0-1-1-2-1-2l-2-1v1-1h7z
cM191 265l-2-1v1-1h7c-1 1-2 2-1 3 1 2 1 4 1 6l-1-1c0 3 2 11 1 12 0-2-1-8-1-11-1 0-1 1-2 1v-2c0-1 0-5-1-6v1c0-1-1-2-1-2z
eM148 325c5-1 10 3 11 8s-3 10-8 11-10-3-11-8 3-10 8-11z
eM148 289c5-1 9 3 10 8s-3 10-8 10c-5 1-10-3-10-8-1-5 3-9 8-10z
gM102 15c19-9 56-15 76-8 4 1 7 3 8 6 1 1 1 3 1 4 0 11-2 22-2 32v8c12 0 26-1 35 8 7 6 6 17-1 23-2 2-5 5-9 6 0 1-1 1-2 2-1 0-3 1-4 2 9 15 11 33 3 49v1s1 0 2 1c3 2 4 6 4 10v3c3 3 5 7 5 10 1 6 0 9-4 13-1 0-1 1-2 1 0 1-1 2-2 2-2 1-3 2-5 3-1 1-3 1-4 2l-1 1 2 3 2 4c-8 5-18 8-28 9-1 0-5 0-6 1 0-3 0-5-1-8v-2-3c-1-3-1-5-2-8 0-2 0-4-1-6 0-2-1-6-2-8 0-2-1-3-2-5 0-1 0-1-1-2-2-1-1-1-4-1h-3-5-3-5c-2 0-5-1-7-1h-1v1c-1 0-3-1-4-1-2 0-6-1-7-1h-1s-2 0-4-1v-1s-4-1-5-2l-5-1c-2-1-3-1-5-2l-4-2-5-5c-1-1-2-2-3-4 0 0-1-1-1-2-6-11-5-24-1-36-2-1-4-1-6-2s-5-2-7-3l-1-1c-7-4-11-14-6-21 7-10 19-13 30-15-1-3-2-5-3-8 0-1-1-5-2-6-2-5-3-10-5-16-1-2-3-7-3-10 1-6 12-11 17-13z
hM102 15c19-9 56-15 76-8 4 1 7 3 8 6 1 1 1 3 1 4 0 11-2 22-2 32v8c-2 0-6 0-8 1-10 0-21 1-31 3-10 1-21 2-31 4-6 1-11 2-17 3-1-3-2-5-3-8 0-1-1-5-2-6-2-5-3-10-5-16-1-2-3-7-3-10 1-6 12-11 17-13z
aM111 52c18-7 48-9 66-6 3 1 6 2 8 3v8c-2 0-6 0-8 1-10 0-21 1-31 3-10 1-21 2-31 4-1-4-3-10-4-13z
cM177 46c3 1 6 2 8 3v8c-2 0-6 0-8 1V46z
eM95 60c0-1-1-5-2-6-2-5-3-10-5-16-1-2-3-7-3-10 1-6 12-11 17-13 0 1-2 2-1 5l3 9 4 14c1 1 3 7 3 9 1 3 3 9 4 13-6 1-11 2-17 3-1-3-2-5-3-8z
cM111 52c1 3 3 9 4 13-6 1-11 2-17 3-1-3-2-5-3-8 4-4 11-6 16-8z
eM185 57c12 0 26-1 35 8 7 6 6 17-1 23-2 2-5 5-9 6 0 1-1 1-2 2-1 0-3 1-4 2-8-12-17-20-31-23-21-4-51 1-68 12-8 6-14 14-17 23-2-1-4-1-6-2s-5-2-7-3l-1-1c-7-4-11-14-6-21 7-10 19-13 30-15 6-1 11-2 17-3 10-2 21-3 31-4 10-2 21-3 31-3 2-1 6-1 8-1z
hM185 57c12 0 26-1 35 8 7 6 6 17-1 23-2 2-5 5-9 6 1-1 3-2 4-3 7-6 7-15 0-21-6-3-13-5-19-5-16-2-34 0-50 2-11 1-23 3-35 5S81 78 73 89c-2 2-3 5-2 8 0 3 4 7 4 8l-1-1c-7-4-11-14-6-21 7-10 19-13 30-15 6-1 11-2 17-3 10-2 21-3 31-4 10-2 21-3 31-3 2-1 6-1 8-1z
aM207 148s1 0 2 1c3 2 4 6 4 10v3c3 3 5 7 5 10 1 6 0 9-4 13-1 0-1 1-2 1 0 1-1 2-2 2-2 1-3 2-5 3-1 1-3 1-4 2l-1 1 2 3 2 4c-8 5-18 8-28 9-1 0-5 0-6 1 0-3 0-5-1-8v-2-3c-1-3-1-5-2-8 0-2 0-4-1-6 0-2-1-6-2-8 0-2-1-3-2-5 0-1 0-1-1-2-2-1-1-1-4-1 1-1 1-1 1-2l2-1c0-1 1-1 2-1 3-1 6-1 9-2 4-1 7-3 11-2 1 0 1 0 2 1 2 1 2 0 3 0h1c0-1 3-1 4-2 2-1 4-1 6-2l3-3c3-2 4-3 6-6z
aM207 148s1 0 2 1c3 2 4 6 4 10v3c3 3 5 7 5 10 1 6 0 9-4 13-1 0-1 1-2 1 0 1-1 2-2 2-2 1-3 2-5 3-1 1-3 1-4 2l-1 1c-1-1-2-4-2-5-1-2-3-5-4-7l-2-5c-1-3-2-5-3-7s-2-4-3-5c0-2-2-3-2-4 2 1 2 0 3 0h1c0-1 3-1 4-2 2-1 4-1 6-2l3-3c3-2 4-3 6-6z
bM188 161c0-1 3-1 4-2 0 1 1 1 2 1v1c4 4 5 9 7 15 2 3 3 7 4 11v4c-1 1-3 1-4 2l-1 1c-1-1-2-4-2-5-1-2-3-5-4-7l-2-5c-1-3-2-5-3-7s-2-4-3-5c0-2-2-3-2-4 2 1 2 0 3 0h1z
dM184 161c2 1 2 0 3 0h1s1 1 2 1v1c4 5 7 14 9 21 1 1 1 4 2 5h-1c1 1 1 3 1 4l-1 1c-1-1-2-4-2-5-1-2-3-5-4-7l-2-5c-1-3-2-5-3-7s-2-4-3-5c0-2-2-3-2-4z
aM190 162v1c4 5 7 14 9 21 1 1 1 4 2 5h-1c-1 0-8-16-9-19-1-2-2-5-3-7 0 0 1 0 2-1z
bM200 158c1-1 2-2 4-2 3 3 4 7 4 11 4 3 5 8 6 13-1 1-2 2-4 3 0-7-5-11-6-18-1-3-2-5-4-7z
cM218 172c1 6 0 9-4 13v-5c3-4 2-4 4-8z
aM160 165c0-1 1-1 2-1 3-1 6-1 9-2 4-1 7-3 11-2 1 0 1 0 2 1 0 1 2 2 2 4 1 1 2 3 3 5s2 4 3 7c-10 4-15 5-26 7 0-2-1-6-2-8 0-2-1-3-2-5 0-1 0-1-1-2-2-1-1-1-4-1 1-1 1-1 1-2l2-1z
aM160 165c0-1 1-1 2-1 3-1 6-1 9-2 4-1 7-3 11-2 1 0 1 0 2 1 0 1 2 2 2 4-1 0-3 0-4 1-6 2-11 3-16 4-1 0-2 0-4 1 0-1 0-1-1-2-2-1-1-1-4-1 1-1 1-1 1-2l2-1z
bM162 171c2-1 3-1 4-1 5-1 10-2 16-4 1-1 3-1 4-1 1 1 2 3 3 5-10 3-15 5-25 6 0-2-1-3-2-5z
aM166 184c11-2 16-3 26-7l2 5c1 2 3 5 4 7-8 4-17 7-26 8-1 0-3 0-3 1-1-3-1-5-2-8 0-2 0-4-1-6z
bM166 184c11-2 16-3 26-7l2 5c-9 5-17 6-27 8 0-2 0-4-1-6z
bM169 198c0-1 2-1 3-1 9-1 18-4 26-8 0 1 1 4 2 5-11 6-18 8-31 9v-2-3z
fM88 110c3-9 9-17 17-23 17-11 47-16 68-12 14 3 23 11 31 23 9 15 11 33 3 49v1c-2 3-3 4-6 6l-3 3c-2 1-4 1-6 2-1 1-4 1-4 2h-1c-1 0-1 1-3 0-1-1-1-1-2-1 3-1 5-2 8-4 7-4 14-10 16-18 4-12 2-24-3-34-5-11-14-18-25-21-18-6-43-3-59 5-10 5-18 13-21 24-4 10-3 21 1 31 10 18 32 22 50 22h11l-2 1c0 1 0 1-1 2h-3-5-3-5c-2 0-5-1-7-1h-1v1c-1 0-3-1-4-1-2 0-6-1-7-1h-1s-2 0-4-1v-1s-4-1-5-2l-5-1c-2-1-3-1-5-2l-4-2-5-5c-1-1-2-2-3-4 0 0-1-1-1-2-6-11-5-24-1-36z
mM40 3c2 0 8 0 9 2-1 2-3 3-4 4-10 5-21 9-31 12-4 2-9 0-12-3C-3 9 2-2 13 0c3 0 7 1 10 1L40 3z|translate(142.5546 111.5636)
nM156 112h9l17 2c-1 2-2 3-1 6-1 1-5 2-7 2l-1 1c-1 1-5 2-6 1-1 1-1 1-3 1-4-9 2-11 1-12l-2 2c-3 4-2 7 0 11-2 0-7 1-8 1-3-4-4-9 0-13l2-2c-1 0-2 1-3 1 1 0 1-1 2-1h-2 1 1z
iM172 123c-1-3-2-8 2-9-2 3-2 6 0 8l-1 1c-1 1-5 2-6 1 2 0 4-1 5-1z
iM157 112l-2 2c-4 4-3 9 0 13v1h-2-2 2c0-1-1-2-1-2-2-5-1-9 2-13 1 0 2-1 3-1z
eM176 131c7 0-3 11-5 12-13 9-32 8-42-5-1-1-3-5 0-6 1 0 2 2 3 2 9 14 32 14 41 0l3-3z
eM127 99c5 0 9 3 9 8s-4 9-8 9c-3 0-6-1-8-4s-2-6 0-9c1-2 4-4 7-4z
eM171 94c4 0 9 3 9 7 1 5-2 9-6 10-5 1-9-2-10-7-1-4 2-9 7-10z
jM227 196s1 0 1-1c8-3 13-9 19-14 4-3 8-6 11-10 4-4 3-11 3-16-1-4 2-5 6-3 2 3-1 9 0 12 2-2 4-3 6-5 2-3 5-6 8-3 1 4-2 5-4 7-4 4-10 8-13 13 2 1 9 0 11 0 3 1 6-1 8 2 1 2 1 3 0 4-2 1-3 1-5 1-7-1-15-3-22 2-6 3-11 9-16 13-4 4-9 7-14 10l-2 2c-1-5-2-8-4-12 2-1 5-1 7-2z
dM283 178c1 2 1 3 0 4-2 1-3 1-5 1-7-1-15-3-22 2-6 3-11 9-16 13-4 4-9 7-14 10l-2 2c-1-5-2-8-4-12 2-1 5-1 7-2h1c1-1 1-1 2-1-1 0-4 2-5 3-1 0-2 1-2 2s0 1 1 2 1 1 2 1c7 0 21-15 27-19l6-3c7-2 14 0 22 0 1-1 2-2 2-3z
dM281 156c1 4-2 5-4 7-4 4-10 8-13 13 0 0-2 1-3 0 1-3 13-12 16-15 2-2 2-3 4-5z
dM267 152c2 3-1 9 0 12 0 1 0 1-1 1-2-1 0-11 1-13z
jM32 153c2 0 5-1 5 1 1 4 1 14 5 17 8 7 18 13 26 20 1 1 3 2 3 3 3 2 6 3 10 4-2 5-4 7-5 12-7-5-13-11-19-16-5-4-13-12-20-14-4-1-12 1-16 1-3-1-4-3-4-5 2-3 5-1 8-1s5-1 8-1c0-4-16-14-13-19 3-2 5 0 7 3l6 6c0-3-3-9-1-11z
dM17 176c1 1 1 2 2 2 7 2 16-2 23 1 8 5 15 12 22 17 2 2 9 8 11 7 6-3-3-7-4-9 3 2 6 3 10 4-2 5-4 7-5 12-7-5-13-11-19-16-5-4-13-12-20-14-4-1-12 1-16 1-3-1-4-3-4-5z
dM20 155c1 1 1 2 2 3 2 3 5 6 8 9 1 2 5 5 5 6l-1 1H33c0-4-16-14-13-19z
dM32 153c0 3 3 10 2 12 0 0-1 0-1-1 0-3-3-9-1-11z
gM210 188c1 0 2-1 2-2 3 3 7 9 8 12 2 4 3 7 4 12 3 11 2 18 0 29-1 2-2 4-2 5 0 0-1-2-1-3-1-2-2-5-3-8-1-2-2-4-2-6-1-3-2-5-4-8 0-2-1-4-2-6l-3-7c-1-1-2-3-3-5l-2-4-2-3 1-1c1-1 3-1 4-2 2-1 3-2 5-3z
fM210 188c1 0 2-1 2-2 3 3 7 9 8 12 2 4 3 7 4 12 3 11 2 18 0 29-1 2-2 4-2 5 0 0-1-2-1-3-1-2-2-5-3-8h1c3-7 3-18 1-25-1-5-4-12-8-14-4-3-7 2-10 3l-2-3 1-1c1-1 3-1 4-2 2-1 3-2 5-3z
aM221 255l3-3 1 1c4 3 9 10 12 14 1 3 0 6-3 6h-1c-2-1-5-7-7-9-1-2-3-5-5-7v-2z
cM221 255l3-3 1 1c-2 1-2 2-3 3 2 3 11 15 11 17-2-1-5-7-7-9-1-2-3-5-5-7v-2z`.trim().split("\n").map((r) => { const [d, t] = r.slice(1).split('|'); return [d, SNOWMAN_FILLS[r.charCodeAt(0) - 97], t]; });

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
.sn{display:flex;flex-direction:column;gap:clamp(5px,2cqi,10px);height:100%;min-width:0}.sn>*{flex:none;min-width:0}.sn>.sn-stage{flex:1 1 0;min-height:0}.sn-head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:30px;padding-right:34px;min-width:0}.sn-head>:first-child{min-width:0}.sn-drops{display:flex;gap:3px;flex:none}.sn-drops i{width:clamp(8px,2.8cqi,11px);aspect-ratio:.78;border-radius:50% 50% 50% 50% / 60% 60% 40% 40%;background:#2e6be6;transition:opacity .4s var(--s-ease-out),transform .4s var(--s-ease-out)}.sn-drops i.sn-gone{opacity:.2;transform:scale(.7)}.sn-stage{position:relative;min-height:0;container-type:size;overflow-x:clip}.sn-sun{position:absolute;right:5cqw;top:3cqh;width:21cqmin;aspect-ratio:1;will-change:transform}.sn-sun b{position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle at 40% 35%,#ffe38a,#f5b400);box-shadow:0 0 6cqmin rgb(255 200 60 / .6)}.sn-rays{position:absolute;inset:-36%;border-radius:50%;background:repeating-conic-gradient(rgb(255 214 90 / .5) 0 8deg,transparent 0 30deg);animation:sn-rays 18s linear infinite}.sn-glow{position:absolute;inset:-75%;border-radius:50%;background:radial-gradient(circle,rgb(255 170 30 / .85),rgb(255 200 60 / .35) 45%,transparent 68%)}@keyframes sn-rays{to{transform:rotate(360deg)}}.sn-clip{position:absolute;left:0;right:0;top:0;bottom:7cqh;overflow:hidden}.sn-man{position:absolute;left:50%;bottom:0;height:min(90cqh,110cqw);aspect-ratio:300 / 420;translate:-50% 0;transform-origin:50% 100%;will-change:transform}.sn-man svg{width:100%;height:100%;display:block}.sn-puddle{position:absolute;left:50%;bottom:1cqh;width:76cqmin;height:12cqh;margin-left:-38cqmin;border-radius:50%;background:radial-gradient(ellipse at 50% 40%,rgb(255 255 255 / .55) 0 18%,rgb(64 120 215 / .62) 46%,rgb(64 120 215 / .38) 70%,transparent 71%);transform-origin:50% 50%}.sn-drip{position:absolute;left:47%;bottom:36cqh;width:3.2cqmin;aspect-ratio:.7;border-radius:50% 50% 50% 50% / 60% 60% 40% 40%;background:#6ea6ee;opacity:0}.sn-word{display:flex;justify-content:center;gap:clamp(3px,1.4cqi,6px);perspective:600px;min-width:0}.sn-slot{flex:0 1 clamp(24px,9.4cqi,40px);min-width:0;aspect-ratio:.84;border-radius:clamp(6px,2.2cqi,10px);display:grid;place-items:center;font-weight:800;font-size:clamp(14px,5.4cqi,24px);line-height:1;background:rgb(255 255 255 / .55);box-shadow:inset 0 -3px 0 rgb(22 48 90 / .2);color:#16305a}.sn-slot.sn-open{background:#ffffff;box-shadow:0 3px 8px rgb(22 48 90 / .22)}.sn-slot.sn-lost{color:#c0284a}.sn-hint{font-size:clamp(11px,3.5cqi,14px);line-height:1.25;text-align:center;color:#16305a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-height:1.25em}.sn-keys{display:grid;gap:6px;grid-template-columns:repeat(7,minmax(0,1fr))}.sn-key{display:grid;place-items:center;min-width:44px;height:44px;user-select:none;-webkit-user-select:none;border-radius:clamp(6px,2.4cqi,10px);background:#16305a;color:#ffffff;font-size:clamp(13px,4.2cqi,18px);font-weight:700;text-transform:uppercase;cursor:pointer;touch-action:manipulation;transition:opacity .25s,background-color .25s,transform .15s var(--s-ease-out)}.sn-key:active{transform:scale(.92)}.sn-key.sn-hit{background:#2e6be6;opacity:.55;cursor:default}.sn-key.sn-miss{opacity:.22;cursor:default}.sn-key.sn-wait{background:#2e6be6;animation:sn-wait 1s var(--s-ease-in-out) infinite alternate}@keyframes sn-wait{to{opacity:.5}}.sn-choices{display:flex;flex-direction:column;gap:6px}.sn-left{position:absolute;left:50%;bottom:3cqh;width:34cqmin;translate:-50% 0;animation:sn-float .6s var(--s-ease-out) both .5s}@keyframes sn-float{from{opacity:0;transform:translateY(-14px) rotate(-10deg)}}@media (prefers-reduced-motion:reduce){.sn-left{animation:none}}@media (prefers-reduced-motion:reduce){.sn-rays,.sn-key.sn-wait{animation:none}}
`;

const melt = (m) => {
  const k = Math.min(m, MISSES) / MISSES;
  return `translateY(${(k * (m >= MISSES ? 108 : 52)).toFixed(1)}%) scale(${(1 + k * 0.1).toFixed(3)}, ${(1 - k * 0.22).toFixed(3)})`;
};
const pool = (m) => { const k = Math.min(m, MISSES) / MISSES; return `scale(${(0.3 + k * 0.8).toFixed(3)}, ${(0.35 + k * 0.65).toFixed(3)})`; };
const heat = (m) => `scale(${(1 + (Math.min(m, MISSES) / MISSES) * 0.32).toFixed(3)})`;
const glow = (m) => (0.05 + (Math.min(m, MISSES) / MISSES) * 0.95).toFixed(2);

const Snowman = ({ label }) => (
  <svg viewBox='0 0 300 420' role='img' aria-label={label}>
    <defs dangerouslySetInnerHTML={{ __html: SNOWMAN_DEFS }} />
    {SNOWMAN.map(([d, fill, t], i) => <path key={i} d={d} fill={fill} transform={t} />)}
  </svg>
);

const Tile = ({ ch, label, open, lost, delay }) => {
  const ref = useRef(null);
  const before = useRef(ch);
  useEffect(() => {
    if (before.current === ch) return;
    const was = before.current;
    before.current = ch;
    if (!was && ch) move(ref.current, [{ transform: 'rotateY(-100deg)', opacity: 0.4 }, { transform: 'rotateY(0deg)', opacity: 1 }], { easing: { stiffness: 230, damping: 17 }, delay });
  }, [ch]);
  return <span ref={ref} className={`sn-slot${open ? ' sn-open' : ''}${lost ? ' sn-lost' : ''}`} aria-label={label}>{ch.toUpperCase()}</span>;
};

export default function App() {
  const w = WORDS[language()] ?? WORDS.en;
  const mineLanguage = LISTS[language()] ? language() : 'en';
  const [state, apply] = useSharedState();
  const members = useRoomMembers();
  const now = useNow(30_000);
  const sound = useSound();
  const haptic = useHaptic();
  const me = Spiral.viewer;
  const expand = useExpand();
  const { mode } = useViewport();
  const first = (id) => (members?.find((m) => m.userId === id)?.displayName ?? id?.replace(/^@/, '').split(':')[0] ?? '—').split(' ')[0];

  const round = Number(state.round) || 1;
  const setter = typeof state.setter === 'string' ? state.setter : undefined;
  const len = Number(state.len) || 0;
  const lang = LISTS[state.lang] ? state.lang : 'en';
  const tried = isObject(state.tried) ? state.tried : {};
  const iSet = setter === me;

  // What the setter's phone writes by itself (answers, how a round ended) is in
  // the setter's own corner: one that lost its place in the room is sent again.
  const by = isObject(state.by) ? state.by : {};
  const corner = (id, at) => (isObject(by[id]) && isObject(by[id][at]) ? by[id][at] : {});
  const slot = `s${round}`;
  // `state.ans`, `state.out`: from the version before.
  const answers = { ...state.ans, ...corner(setter, 'ans')[slot] };
  const outcomes = Object.assign({}, state.out, ...Object.keys(by).map((id) => corner(id, 'out')));
  const seal = useSealed(slot, { latestOnly: true });
  const sealed = setter !== undefined && seal.sealed.includes(setter) && len > 0;
  const word = iSet && sealed ? seal.mine : undefined;
  const opened = setter !== undefined ? seal.opened[setter] : undefined;

  const found = Array(len).fill('');
  for (const [letter, at] of Object.entries(answers)) for (const i of Array.isArray(at) ? at : []) if (i < len) found[i] = letter;
  const misses = Object.values(answers).filter((at) => Array.isArray(at) && at.length === 0).length;
  const won = len > 0 && found.every(Boolean);
  const lost = misses >= MISSES;
  const over = won || lost;
  const pending = Object.keys(tried).filter((l) => !Array.isArray(answers[l]));
  const stuck = setter !== undefined && !iSet && !over && (!sealed || pending.length > 0)
    && now !== undefined && now - (Number(state.at) || 0) >= WAIT_MS;
  const honest = opened === undefined || Object.entries(answers).every(([l, at]) => spots(opened, l).join() === (at ?? []).join());

  const [options, setOptions] = useState(() => threeWords(mineLanguage));
  const [note, setNote] = useState('');
  const [settling, setSettling] = useState(false);
  useChanged(round, (now, before) => { if (now < before) return; setNote(''); setOptions(threeWords(mineLanguage)); });
  useChanged(misses, (n, before) => { if (n > before) { sound('lose', 0.5); haptic('light'); } });
  useChanged(found.filter(Boolean).length, (n, before) => { if (n > before) { sound('pick'); haptic('light'); } });
  // The last round's answers stay: a new round that is refused brings it back.
  const stale = ['sealed', 'opened', 'ans'].flatMap((at) => Object.keys(corner(me, at)).map((k) => [at, k]))
    .filter(([at, k]) => k !== slot && !(at === 'ans' && k === `s${round - 1}`));
  // Once a round: refused, it can wait.
  const cleared = useRef(0);
  useEffect(() => {
    if (stale.length === 0 || cleared.current === round) return;
    cleared.current = round;
    apply({ batch: { ops: stale.slice(0, 40).map(([s, k]) => ({ del: { path: Spiral.mine(s, k) } })) } })?.catch?.(() => {});
  }, [round, stale.length]);

  // Everyone waits for these writes: refused, or lost twice, each goes out again,
  // later each time, since the app tells the setter of every one. Only a new letter
  // starts the count afresh, not the end a refused last answer takes back.
  const [, redraw] = useState(0);
  const asking = useRef({});
  const asked = `${round}:${Object.keys(tried).length}`;
  if (asking.current.at !== asked) asking.current = { at: asked, ans: {}, end: {} };
  const byItself = (one, write) => {
    if (one.sent) return;
    one.sent = one.busy = true;
    const later = (e) => {
      one.busy = false;
      redraw((n) => n + 1);
      if (e?.code === 'full') return;
      one.wait = Math.min(600, one.wait * 2 || (e ? 15 : 3));
      setTimeout(() => { one.sent = false; redraw((n) => n + 1); }, one.wait * 1000);
    };
    write().then(later, later);
  };
  useEffect(() => {
    if (!iSet || word === undefined || over || pending.length === 0) return;
    byItself(asking.current.ans, () => {
      const letter = pending[0];
      const at = pending.length === 1 ? spots(word, letter) : null;
      const ops = pending.map((l) => ({ set: { path: Spiral.mine('ans', slot, l), value: spots(word, l) } }));
      return apply({ batch: { ops } }, at === null ? undefined : summary({ line: every((w2) => (at.length ? w2.hit(letter.toUpperCase()) : w2.miss(letter.toUpperCase()))) }));
    });
  });
  const counted = outcomes[round] !== undefined;
  useEffect(() => {
    if (!iSet || word === undefined || !over || asking.current.ans.busy || (opened !== undefined && counted)) return;
    byItself(asking.current.end, async () => {
      if (opened === undefined) await seal.open();
      if (counted) return;
      const old = Object.keys(corner(me, 'out')).filter((k) => Number(k) <= round - KEPT_ROUNDS).map((k) => ({ del: { path: Spiral.mine('out', k) } }));
      await apply({ batch: { ops: [{ set: { path: Spiral.mine('out', String(round)), value: won ? 1 : 0 } }, ...old] } }, summary({ line: every((w2) => (won ? w2.saved(word) : w2.melted(word))), result: Object.values(tried).filter((id) => id !== me) }));
    });
  });

  const take = () => {
    if (!members) return;
    sound('pop');
    haptic('medium');
    setOptions(threeWords(mineLanguage));
    setNote('');
    apply({ batch: { ops: [{ setIfAbsent: { path: 'setter', value: me } }, { set: { path: 'at', value: now ?? 0 } }] } })?.catch?.((e) => { if (e?.code !== 'full') setNote(w.failed); });
  };
  const choose = async (text) => {
    if (!members) return;
    sound('pick');
    haptic('medium');
    setNote('');
    try {
      await seal.seal(text);
      await apply({ batch: { ops: [{ set: { path: 'len', value: [...text].length } }, { set: { path: 'lang', value: mineLanguage } }] } }, summary({ line: every((w2) => w2.starts) }));
    } catch (e) {
      if (e?.code !== 'full') setNote(w.failed);
    }
  };
  const press = (letter) => {
    if (!members || iSet || !sealed || over || tried[letter]) return;
    sound('tap');
    haptic('light');
    const ops = [{ setIfAbsent: { path: ['tried', letter], value: me } }, ...(pending.length === 0 ? [{ set: { path: 'at', value: now ?? 0 } }] : [])];
    setNote('');
    apply({ batch: { ops } }, summary({ line: every((w2) => w2.tried(letter.toUpperCase())), turn: pending.length === 0 ? setter : undefined }))?.catch?.((e) => { if (e?.code !== 'full') setNote(w.failed); });
  };
  const next = (line) => {
    sound('pop');
    haptic('medium');
    setNote('');
    apply({ batch: { ops: [{ set: { path: 'round', value: round + 1 } }, ...['setter', 'len', 'lang', 'tried', 'ans'].map((path) => ({ del: { path } }))] } }, line ? summary({ line }) : undefined)?.catch?.((e) => { if (e?.code !== 'full') setNote(w.failed); });
  };

  const startOver = () => next(every((w2) => w2.dropped(first(setter))));

  const tally = Object.keys(outcomes).filter((k) => Number(k) >= round - KEPT_ROUNDS).map((k) => outcomes[k]);
  const score = tally.length ? w.score(tally.filter(Boolean).length, tally.filter((v) => !v).length) : '';

  const manRef = useRef(null), poolRef = useRef(null), sunRef = useRef(null), glowRef = useRef(null), dripRef = useRef(null), stageRef = useRef(null), titleRef = useRef(null);
  const [drawn, setDrawn] = useState(misses);
  const melting = useRef(0);
  useChanged(misses, (n, before) => {
    const run = (melting.current += 1);
    const m = (v) => Math.min(v, MISSES);
    const soft = n > before ? { stiffness: 140, damping: 15 } : { stiffness: 200, damping: 26 };
    const moves = [
      move(manRef.current, [{ transform: melt(m(before)) }, { transform: melt(m(n)) }], { easing: soft }),
      move(poolRef.current, [{ transform: pool(m(before)) }, { transform: pool(m(n)) }], { duration: 900, easing: EASE.out }),
      move(sunRef.current, [{ transform: heat(m(before)) }, { transform: heat(m(n)) }], { duration: 900, easing: EASE.out }),
      move(glowRef.current, [{ opacity: glow(m(before)) }, { opacity: glow(m(n)) }], { duration: 900, easing: EASE.out }),
    ];
    if (n > before) move(dripRef.current, [{ opacity: 0, transform: 'translateY(0) scale(0.6)' }, { opacity: 1, transform: 'translateY(0) scale(1)', offset: 0.2 }, { opacity: 0, transform: 'translateY(30cqh) scale(0.8)' }], { duration: 850, easing: 'cubic-bezier(0.55, 0, 1, 0.45)', fill: 'none' });
    Promise.all(moves).then(() => { if (melting.current === run) { melting.current = 0; setDrawn(n); } });
  });
  useEffect(() => { if (!melting.current && drawn !== misses) setDrawn(misses); });

  const missed = Object.keys(answers).filter((k) => Array.isArray(answers[k]) && answers[k].length === 0).sort().join('');
  const keysRef = useRef(null);
  useChanged(missed, (now, before) => {
    for (const k of [...now].filter((c) => !before.includes(c))) {
      move(keysRef.current?.querySelector(`[data-k="${k}"]`), [{ transform: 'translateX(0)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }], { duration: 320, easing: EASE.inOut, fill: 'none' });
    }
  });
  // Once a round, too.
  const told = useRef(0);
  useChanged(over ? (won ? 'won' : 'lost') : '', (now) => {
    if (!now || told.current === round) return;
    told.current = round;
    sound(now === 'won' ? 'win' : 'lose');
    haptic(now === 'won' ? 'success' : 'warning');
    setSettling(true);
    setTimeout(() => setSettling(false), 1200);
    move(titleRef.current, [{ opacity: 0, transform: 'translateY(8px) scale(0.92)' }, { opacity: 1, transform: 'none' }], { easing: { stiffness: 460, damping: 20 } });
    if (now === 'won') {
      move(manRef.current, [{ transform: melt(misses) }, { transform: `translateY(-14%) ${melt(misses).replace(/^translateY\([^)]*\) /, '')}` }, { transform: melt(misses) }, { transform: `translateY(-5%) ${melt(misses).replace(/^translateY\([^)]*\) /, '')}` }, { transform: melt(misses) }], { duration: 900, easing: EASE.out });
      burst(stageRef.current, { from: [0.5, 0.35], colors: ['#ffffff', '#dcebfd', '#2e6be6', '#f5b400', '#d11514'] });
    }
  });

  const drops = (
    <div className='sn-drops' {...(sealed ? { 'aria-label': w.left(Math.max(0, MISSES - misses)), role: 'img' } : { 'aria-hidden': 'true' })}>
      {Array.from({ length: MISSES }, (_, i) => <i key={i} className={i >= MISSES - misses ? 'sn-gone' : undefined} />)}
    </div>
  );
  const stage = (
    <div className='sn-stage' ref={stageRef} onClick={mode === 'row' && sealed && !iSet && !over ? () => expand() : undefined}>
      <div className='sn-sun' ref={sunRef} style={{ transform: heat(drawn) }} aria-hidden='true'>
        <div className='sn-glow' ref={glowRef} style={{ opacity: glow(drawn) }} />
        <div className='sn-rays' />
        <b />
      </div>
      <div className='sn-clip'>
        <div className='sn-man' ref={manRef} style={{ transform: melt(drawn) }}>
          <Snowman label={w.man(Math.min(misses, MISSES))} />
        </div>
      </div>
      <div className='sn-puddle' ref={poolRef} style={{ transform: pool(drawn) }} aria-hidden='true' />
      {lost && drawn >= MISSES && (
        <svg className='sn-left' viewBox='0 0 120 44' aria-hidden='true'>
          <g transform='rotate(-9 40 30)'><rect x='22' y='6' width='30' height='24' rx='3' fill='#1c1c1d' /><rect x='22' y='22' width='30' height='5' fill='#d11514' /><rect x='12' y='29' width='50' height='6' rx='3' fill='#2d2c2f' /></g>
          <path d='M78 30l34-7-32 13z' fill='#fa6701' />
        </svg>
      )}
      <div className='sn-drip' ref={dripRef} aria-hidden='true' />
    </div>
  );

  if (!setter || (!sealed && !over)) {
    return (
      <Scene theme='sky' bg='linear-gradient(180deg, #86b4f0, #dcebfd 78%)'>
        <style>{CSS}</style>
        <div className='sn'>
          <div className='sn-head'>
            <Text variant='title' truncate>{iSet ? w.pick : setter ? w.choosing(first(setter)) : w.title}</Text>
            {drops}
          </div>
          {stage}
          {iSet ? (
            <>
              <div className='sn-choices'>{options.map((o) => <Choice key={o} label={o} onPress={() => choose(o)} />)}</div>
              <div className='sn-hint'>{note || w.onlyYou}</div>
            </>
          ) : (
            <>
              <div className='sn-hint'>{note || score || w.rule}</div>
              {stuck ? <Button variant='secondary' onPress={startOver}>{w.over}</Button>
                : !setter ? <Button onPress={take} disabled={!members}>{w.set}</Button>
                : <div className='sn-hint' />}
            </>
          )}
        </div>
      </Scene>
    );
  }

  const shownWord = opened ?? word;
  const letters = [...ALPHABET[lang]];
  const title = over ? (opened === undefined ? w.title : won ? w.wonT : w.lostT) : w.title;
  const hint = !honest ? w.broken(first(setter))
    : over ? (opened === undefined ? '' : won ? w.saved(opened) : w.melted(opened))
    : iSet ? (word === undefined ? w.elsewhere : w.yours(word))
    : pending.length ? w.waiting(first(setter))
    : mode === 'row' ? w.left(MISSES - misses)
    : w.guess;
  const seen = {};

  return (
    <Scene theme='sky' bg='linear-gradient(180deg, #86b4f0, #dcebfd 78%)'>
      <style>{CSS}</style>
      <div className='sn'>
        <div className='sn-head'>
          <div ref={titleRef} style={{ minWidth: 0 }}><Text variant='title' truncate>{title}</Text></div>
          {drops}
        </div>
        {stage}
        <div className='sn-word'>
          {Array.from({ length: len }, (_, i) => {
            const ch = found[i] || (over ? [...(shownWord ?? '')][i] ?? '' : '');
            const rank = (seen[ch] = (seen[ch] ?? -1) + 1);
            return <Tile key={`${round}-${i}`} ch={ch} open={Boolean(ch)} lost={!found[i] && Boolean(ch)} label={w.slot(i + 1, found[i])} delay={found[i] ? rank * 80 : i * 60} />;
          })}
        </div>
        <div className='sn-hint'>{note || hint}</div>
        {over ? (
          <Button key='next' onPress={() => next()} disabled={settling}>{w.again}</Button>
        ) : stuck ? (
          <Button key='over' variant='secondary' onPress={startOver}>{w.over}</Button>
        ) : !iSet ? (
          <>
            <Only in='row'><Button onPress={() => { haptic('light'); expand(); }}>{w.open}</Button></Only>
            <Only in='expanded'>
              <div className='sn-keys' ref={keysRef}>
                {letters.map((l) => {
                  const hit = Array.isArray(answers[l]) && answers[l].length > 0;
                  const miss = Array.isArray(answers[l]) && answers[l].length === 0;
                  const wait = tried[l] && !hit && !miss;
                  const done = Boolean(tried[l]);
                  return <div key={l} role='button' tabIndex={done ? -1 : 0} aria-disabled={done ? 'true' : undefined} data-k={l} aria-label={w.key(l.toUpperCase(), done ? w.used : '')} className={`sn-key${hit ? ' sn-hit' : miss ? ' sn-miss' : wait ? ' sn-wait' : ''}`} onClick={() => press(l)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press(l); } }}>{l}</div>;
                })}
              </div>
            </Only>
          </>
        ) : (
          <div className='sn-hint'>{w.watching}</div>
        )}
        <Only in='expanded'>
          <Meta>{w.inWord[lang]}</Meta>
          {score && <Meta>{score}</Meta>}
        </Only>
      </div>
    </Scene>
  );
}
