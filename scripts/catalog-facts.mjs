/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

What the catalogue says about a template besides its name (question 412):
who it is for, a few facts about how it plays, and which templates are new.
No free text: each fact is a value the app phrases itself, with its own symbol
and its own words in every language it ships, so 47 templates do not need
three sentences each translated forty times.

  players   "1"   each plays alone (a record game; the chat keeps the table)
            "2"   two take the seats, anyone in the chat can watch
            "2+"  the whole chat takes part
  traits    up to three of TRAITS, most telling first; a post page shows the
            players and then as many traits as fit in three lines
  new       top-level, ordered: the first is the catalogue's «Нове» card, and
            every one listed wears a small «Нове» badge on its shelf card

The values are a closed set on purpose: an app meets only the ones it knows
and skips any other (decision 96), so a new value is added here and in the
apps together. The pack refuses a catalogue that breaks these rules, before a
file is written.
*/

export const PLAYERS = ["1", "2", "2+"];

/**
 * Every trait, and what must be true of a template that carries it. Read the
 * template, not its title: a trait is a promise on the post's page.
 */
export const TRAITS = {
  /** A move or an answer stays hidden until everyone has chosen (`useSealed`, revealed together). */
  sealed: "hidden until everyone has chosen",
  /** Something only one person sees: a fleet, a secret word, your own guesses. */
  secret: "only its owner sees it",
  /** Players take turns, and the one whose turn it is gets told. */
  turns: "turns, with a ping for whose it is",
  /** It changes as people act, on every phone at once: a tug, a canvas, a ticking clock. */
  live: "changes live on every phone",
  /** One result, drawn or worked out once, the same on every phone. */
  sameForAll: "one result, the same for all",
  /** A score, a match tally or a room leaderboard that stays in the chat. */
  score: "the score stays in the chat",
  /** The chat's people are the content: a wheel of names, a vote for a person, a rota. */
  names: "made of the chat's people",
  /** The agent fills it in from its owner's words first (the item carries `asks`). */
  agentFills: "the agent fills it in",
  /** Everyone sees who chose what. */
  shown: "everyone sees who chose what",
  /** Everyone adds their own to one shared thing: a list, a goal, a fire. */
  together: "everyone adds to one thing",
};

export const MAX_TRAITS = 3;

/**
 * The rules, as messages: an empty list means the catalogue's facts are fine.
 * @param {{ items: { id: string, players?: unknown, traits?: unknown, asks?: unknown }[], new?: unknown }} index
 * @returns {string[]}
 */
export function checkFacts(index) {
  const problems = [];
  const ids = new Set(index.items.map((item) => item.id));
  for (const item of index.items) {
    if (!PLAYERS.includes(item.players)) problems.push(`${item.id}: players must be one of ${PLAYERS.join(", ")}, not ${JSON.stringify(item.players)}`);
    if (!Array.isArray(item.traits)) {
      problems.push(`${item.id}: traits must be a list`);
      continue;
    }
    if (item.traits.length > MAX_TRAITS) problems.push(`${item.id}: ${item.traits.length} traits, at most ${MAX_TRAITS}`);
    for (const trait of item.traits) {
      if (!Object.hasOwn(TRAITS, trait)) problems.push(`${item.id}: unknown trait ${JSON.stringify(trait)}`);
    }
    if (new Set(item.traits).size !== item.traits.length) problems.push(`${item.id}: a trait listed twice`);
    // The agent fills exactly the templates that ask their owner first.
    if (item.traits.includes("agentFills") !== Boolean(item.asks)) {
      problems.push(`${item.id}: agentFills ${item.asks ? "missing on an item that asks" : "on an item that asks nothing"}`);
    }
  }
  const fresh = index.new;
  if (fresh !== undefined) {
    if (!Array.isArray(fresh)) problems.push("new must be a list of item ids");
    else {
      for (const id of fresh) if (!ids.has(id)) problems.push(`new: no item ${JSON.stringify(id)}`);
      if (new Set(fresh).size !== fresh.length) problems.push("new: an id listed twice");
    }
  }
  return problems;
}
