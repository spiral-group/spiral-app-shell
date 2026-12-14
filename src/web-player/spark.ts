/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

SPARK: a small, rule-based second player for the web player's classics.

The landing and the catalogue pages let a visitor play a two-person game
alone. Spark takes the other seat. It is not a second copy of the game: it
only reads the post's shared state, picks a move by a few fixed rules, and
writes the SAME operation the template writes when a person taps — the seat
taken in the same action as the move, the move appended to `moves` — into the
same local room, as its own account. The template on the visitor's phone
replays it and decides, as always, whether it counts.

No model and no network. A move is a pure function of the position: the
"random" choices come from a generator seeded by the position itself, so the
same position always gets the same answer, and a test can say which. Spark
is beatable on purpose: now and then (seeded, too) it misses a block.
*/

import type { SpiralOp, SpiralState, SpiralValue } from "../runtime/v1/sdk/operations.ts";

/** What Spark wants to write, or nothing when it is not its turn. */
export type SparkMove = { readonly op: SpiralOp } | null;

export interface SparkDriver {
  /** The template this driver plays (`catalog/<id>.jsx`). */
  readonly id: string;
  /** Spark's move in `state`, as `sparkId`, at host time `now`. */
  decide(state: SpiralState, sparkId: string, now: number): SparkMove;
}

// ---------------------------------------------------------------- helpers

const isObject = (v: unknown): v is Record<string, SpiralValue> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** mulberry32: small, fast, and the same everywhere. */
export const seeded = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** FNV-1a over a string: the seed a position gives. */
export const hash = (text: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
};

const seatsOf = (state: SpiralState): Record<string, string> => {
  const raw = state["seats"];
  const out: Record<string, string> = {};
  if (isObject(raw)) for (const [k, v] of Object.entries(raw)) if (typeof v === "string") out[k] = v;
  return out;
};

const movesOf = (state: SpiralState): readonly SpiralValue[] =>
  Array.isArray(state["moves"]) ? (state["moves"] as readonly SpiralValue[]) : [];

/**
 * Whether Spark should play the seat whose turn it is: someone else is
 * playing (Spark never starts a game alone), and the seat to move is free
 * or Spark's own.
 */
const sparkPlays = (seats: Record<string, string>, turn: string, sparkId: string): boolean => {
  const someoneElse = Object.values(seats).some((id) => id !== sparkId);
  const holder = seats[turn];
  return someoneElse && (holder === undefined || holder === sparkId);
};

/** The ops a move writes: the time, the seat if it is not taken yet, the move. */
const moveOps = (seats: Record<string, string>, turn: string, sparkId: string, now: number, item: SpiralValue): SpiralOp => {
  const ops: SpiralOp[] = [{ set: { path: "at", value: now } }];
  if (seats[turn] === undefined) ops.push({ setIfAbsent: { path: ["seats", turn], value: sparkId } });
  ops.push({ listAppend: { path: "moves", item } });
  return { batch: { ops } };
};

// ---------------------------------------------------------------- tic-tac-toe

const TTT_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]] as const;

const tttWinner = (cells: readonly string[]): string => {
  for (const [a, b, c] of TTT_LINES) if (cells[a] && cells[a] === cells[b] && cells[a] === cells[c]) return cells[a] ?? "";
  return "";
};

/** The board as `catalog/tic-tac-toe.jsx` replays it. */
export const ticTacToeBoard = (state: SpiralState): { cells: string[]; turn: "X" | "O"; game: number; over: boolean } => {
  const seats = seatsOf(state);
  const game = Number(state["game"]) || 0;
  const cells: string[] = Array(9).fill("");
  let turn: "X" | "O" = "X";
  for (const m of movesOf(state)) {
    if (!isObject(m) || m["g"] !== game || !Number.isInteger(m["i"])) continue;
    const i = m["i"] as number;
    if (i < 0 || i > 8) continue;
    if (tttWinner(cells) || cells.every(Boolean)) break;
    if (cells[i] || m["by"] !== seats[turn]) continue;
    cells[i] = turn;
    turn = turn === "X" ? "O" : "X";
  }
  return { cells, turn, game, over: Boolean(tttWinner(cells)) || cells.every(Boolean) };
};

/** How often Spark overlooks a block, so a person can win now and then. */
const TTT_MISS = 0.25;

export const pickTicTacToe = (cells: readonly string[], me: string, rnd: () => number): number => {
  const free = cells.map((c, i) => (c ? -1 : i)).filter((i) => i >= 0);
  const them = me === "X" ? "O" : "X";
  const winsWith = (mark: string) =>
    free.find((i) => {
      const next = cells.slice();
      next[i] = mark;
      return tttWinner(next) === mark;
    });
  const win = winsWith(me);
  if (win !== undefined) return win;
  const block = winsWith(them);
  if (block !== undefined && rnd() >= TTT_MISS) return block;
  // Otherwise the centre, then a corner, then an edge — any of a kind.
  for (const kind of [[4], [0, 2, 6, 8], [1, 3, 5, 7]]) {
    const open = kind.filter((i) => !cells[i]);
    if (open.length) return open[Math.floor(rnd() * open.length)] ?? open[0]!;
  }
  return free[0] ?? -1;
};

export const ticTacToe: SparkDriver = {
  id: "tic-tac-toe",
  decide(state, sparkId, now) {
    const seats = seatsOf(state);
    const { cells, turn, game, over } = ticTacToeBoard(state);
    if (over || !sparkPlays(seats, turn, sparkId)) return null;
    const rnd = seeded(hash(`ttt|${game}|${cells.join(",")}`));
    const i = pickTicTacToe(cells, turn, rnd);
    if (i < 0) return null;
    return { op: moveOps(seats, turn, sparkId, now, { g: game, i, by: sparkId }) };
  },
};

// ---------------------------------------------------------------- four in a row

const COLS = 7;
const ROWS = 6;
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]] as const;

const frWinner = (cells: readonly string[]): string => {
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const s = cells[r * COLS + c];
      if (!s) continue;
      for (const [dr, dc] of DIRS) {
        let k = 1;
        while (k < 4) {
          const rr = r + dr * k;
          const cc = c + dc * k;
          if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS || cells[rr * COLS + cc] !== s) break;
          k += 1;
        }
        if (k === 4) return s;
      }
    }
  }
  return "";
};

/** Where a disc dropped into `c` lands, or -1 when the column is full. */
const landing = (cells: readonly string[], c: number): number => {
  for (let r = ROWS - 1; r >= 0; r -= 1) if (!cells[r * COLS + c]) return r * COLS + c;
  return -1;
};

/** The board as `catalog/four-in-row.jsx` replays it. */
export const fourInRowBoard = (state: SpiralState): { cells: string[]; turn: "R" | "Y"; over: boolean } => {
  const seats = seatsOf(state);
  const cells: string[] = Array(COLS * ROWS).fill("");
  let turn: "R" | "Y" = "R";
  for (const m of movesOf(state)) {
    if (!isObject(m)) continue;
    const c = m["c"];
    if (typeof c !== "number" || !Number.isInteger(c) || c < 0 || c >= COLS) continue;
    if (m["by"] !== seats[turn]) continue;
    const at = landing(cells, c);
    if (at < 0) continue;
    cells[at] = turn;
    turn = turn === "R" ? "Y" : "R";
  }
  return { cells, turn, over: Boolean(frWinner(cells)) || cells.every(Boolean) };
};

const FR_MISS = 0.15;
/** Centre columns first: they make the most lines. */
const CENTRE_FIRST = [3, 2, 4, 1, 5, 0, 6];

export const pickFourInRow = (cells: readonly string[], me: string, rnd: () => number): number => {
  const them = me === "R" ? "Y" : "R";
  const open = CENTRE_FIRST.filter((c) => landing(cells, c) >= 0);
  const after = (c: number, mark: string): string[] => {
    const next = cells.slice();
    next[landing(cells, c)] = mark;
    return next;
  };
  const win = open.find((c) => frWinner(after(c, me)) === me);
  if (win !== undefined) return win;
  const block = open.find((c) => frWinner(after(c, them)) === them);
  if (block !== undefined && rnd() >= FR_MISS) return block;
  // A column whose disc would let the other player win on top of it is a gift.
  const safe = open.filter((c) => {
    const next = after(c, me);
    const above = landing(next, c);
    if (above < 0) return true;
    const reply = next.slice();
    reply[above] = them;
    return frWinner(reply) !== them;
  });
  const pool = safe.length ? safe : open;
  // Mostly the most central safe column; sometimes the next one along.
  const k = rnd() < 0.7 ? 0 : Math.min(pool.length - 1, 1 + Math.floor(rnd() * 2));
  return pool[k] ?? -1;
};

export const fourInRow: SparkDriver = {
  id: "four-in-row",
  decide(state, sparkId, now) {
    const seats = seatsOf(state);
    const { cells, turn, over } = fourInRowBoard(state);
    if (over || !sparkPlays(seats, turn, sparkId)) return null;
    const key = cells.join(",");
    const rnd = seeded(hash(`fr|${key}`));
    const c = pickFourInRow(cells, turn, rnd);
    if (c < 0) return null;
    // The template tags a move with a short random id; Spark's comes from the
    // same seeded generator, so a position still gets one answer.
    const id = Math.floor(rnd() * 2 ** 31).toString(36).slice(0, 6);
    return { op: moveOps(seats, turn, sparkId, now, { id, c, by: sparkId }) };
  },
};

/** The games Spark can play, by template id. */
export const SPARK_DRIVERS: Readonly<Record<string, SparkDriver>> = {
  [ticTacToe.id]: ticTacToe,
  [fourInRow.id]: fourInRow,
};
