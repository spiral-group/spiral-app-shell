/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

The web player's own words (the posts bring theirs), and the made-up people
on its phones: the catalogue stills' names (docs/STUDIO.md), so a visitor
sees the same Olivia and Andrew the card pictures show.
*/

export type PlayerLanguage = "en" | "uk" | "ru";

export interface PlayerWords {
  readonly note: string;
  readonly players: (n: number) => string;
  readonly withSpark: string;
  readonly you: string;
  readonly friend: string;
  readonly full: string;
  readonly back: string;
  readonly again: string;
  readonly cta: string;
  readonly missing: string;
  readonly failed: string;
  readonly phones: string;
  readonly names: readonly [string, string];
}

const slavicPlural = (n: number, one: string, few: string, many: string): string => {
  const d = n % 10;
  const dd = n % 100;
  if (d === 1 && dd !== 11) return `${n} ${one}`;
  if (d >= 2 && d <= 4 && (dd < 12 || dd > 14)) return `${n} ${few}`;
  return `${n} ${many}`;
};

export const WORDS: Readonly<Record<PlayerLanguage, PlayerWords>> = {
  en: {
    note: "Try it — nothing is sent",
    players: (n) => (n === 1 ? "1 player" : `${n} players`),
    withSpark: "2 players · you and Spark",
    you: "You",
    friend: "Friend",
    full: "Full screen",
    back: "Back to chat",
    again: "Start over",
    cta: "Play with friends in Spiral",
    missing: "This post isn't in the catalogue.",
    failed: "This post couldn't start here.",
    phones: "Whose phone",
    names: ["Olivia", "Andrew"],
  },
  uk: {
    note: "Спробуйте — нічого не надсилається",
    players: (n) => slavicPlural(n, "гравець", "гравці", "гравців"),
    withSpark: "2 гравці · ви і Spark",
    you: "Ви",
    friend: "Друг",
    full: "На весь екран",
    back: "Назад до чату",
    again: "Почати знову",
    cta: "Грайте з друзями в Spiral",
    missing: "Такого допису немає в каталозі.",
    failed: "Цей допис не вдалося запустити тут.",
    phones: "Чий телефон",
    names: ["Оля", "Андрій"],
  },
  ru: {
    note: "Попробуйте — ничего не отправляется",
    players: (n) => slavicPlural(n, "игрок", "игрока", "игроков"),
    withSpark: "2 игрока · вы и Spark",
    you: "Вы",
    friend: "Друг",
    full: "На весь экран",
    back: "Назад в чат",
    again: "Начать заново",
    cta: "Играйте с друзьями в Spiral",
    missing: "Такого поста нет в каталоге.",
    failed: "Этот пост не удалось запустить здесь.",
    phones: "Чей телефон",
    names: ["Оля", "Андрей"],
  },
};

export const languageOf = (value: string | null | undefined): PlayerLanguage =>
  value === "uk" || value === "ru" ? value : "en";
