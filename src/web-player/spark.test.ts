/*
Copyright 2026 the Spiral authors. AGPL-3.0-or-later.

Spark, the web player's rule-based second player (`spark.ts`): it plays only
its own turn, writes what a person's tap writes, takes a win, blocks most of
the time, and answers one position one way. Whole games run through the same
`LocalRoom` the player uses, so every move Spark makes is one the room folds.
The template's own view of those moves is `eval/spark.test.tsx`.
*/

import { describe, expect, it } from "vitest";

import { LocalRoom } from "../studio/room.ts";
import type { SpiralOp, SpiralState } from "../runtime/v1/sdk/operations.ts";
import { fourInRow, fourInRowBoard, pickFourInRow, pickTicTacToe, seeded, ticTacToe, ticTacToeBoard } from "./spark.ts";

const YOU = "@you:spiral.md";
const SPARK = "@spark:spiral.md";
const NOW = 1_800_000_000_000;

const room = (id: string): LocalRoom =>
  new LocalRoom({ id, people: [{ userId: YOU, displayName: "You" }, { userId: SPARK, displayName: "Spark" }] }, { push: () => undefined });

const write = (r: LocalRoom, who: string, op: SpiralOp): void => {
  const reply = r.call(who, who, "state.shared.write", JSON.stringify({ op }));
  expect(reply).toEqual({ ok: true, data: null });
};

/** A person's tap in tic-tac-toe: what `catalog/tic-tac-toe.jsx` writes. */
const tttTap = (state: SpiralState, i: number): SpiralOp => {
  const seats = (state["seats"] ?? {}) as Record<string, string>;
  const { turn, game } = ticTacToeBoard(state);
  const ops: SpiralOp[] = [{ set: { path: "at", value: NOW } }];
  if (!Object.values(seats).includes(YOU)) ops.push({ setIfAbsent: { path: ["seats", turn], value: YOU } });
  ops.push({ listAppend: { path: "moves", item: { g: game, i, by: YOU } } });
  return { batch: { ops } };
};

/** A person's drop in four in a row: what `catalog/four-in-row.jsx` writes. */
const frDrop = (state: SpiralState, c: number): SpiralOp => {
  const seats = (state["seats"] ?? {}) as Record<string, string>;
  const { turn } = fourInRowBoard(state);
  const ops: SpiralOp[] = [{ set: { path: "at", value: NOW } }];
  if (!Object.values(seats).includes(YOU)) ops.push({ setIfAbsent: { path: ["seats", turn], value: YOU } });
  ops.push({ listAppend: { path: "moves", item: { id: `m${c}`, c, by: YOU } } });
  return { batch: { ops } };
};

describe("Spark plays tic-tac-toe", () => {
  it("waits for a person: it never opens an empty board", () => {
    expect(ticTacToe.decide({}, SPARK, NOW)).toBeNull();
  });

  it("takes the free seat and answers with the same write a tap makes", () => {
    const r = room("tic-tac-toe");
    write(r, YOU, tttTap(r.state, 0));
    const move = ticTacToe.decide(r.state, SPARK, NOW);
    expect(move).not.toBeNull();
    const ops = (move!.op as { batch: { ops: SpiralOp[] } }).batch.ops;
    expect(ops[0]).toEqual({ set: { path: "at", value: NOW } });
    expect(ops[1]).toEqual({ setIfAbsent: { path: ["seats", "O"], value: SPARK } });
    expect(ops[2]).toMatchObject({ listAppend: { path: "moves", item: { g: 0, by: SPARK } } });
    write(r, SPARK, move!.op);
    const board = ticTacToeBoard(r.state);
    expect(board.cells.filter(Boolean)).toHaveLength(2);
    expect(board.turn).toBe("X");
  });

  it("does not move on the person's turn", () => {
    const r = room("tic-tac-toe");
    write(r, YOU, tttTap(r.state, 0));
    write(r, SPARK, ticTacToe.decide(r.state, SPARK, NOW)!.op);
    expect(ticTacToe.decide(r.state, SPARK, NOW)).toBeNull();
  });

  it("plays X when the person sat at O first", () => {
    const state: SpiralState = { seats: { O: YOU } };
    const move = ticTacToe.decide(state, SPARK, NOW);
    expect(JSON.stringify(move)).toContain('"seats","X"');
  });

  it("answers one position one way", () => {
    const state: SpiralState = { seats: { X: YOU }, moves: [{ g: 0, i: 0, by: YOU }] };
    const a = JSON.stringify(ticTacToe.decide(state, SPARK, NOW));
    for (let k = 0; k < 5; k += 1) expect(JSON.stringify(ticTacToe.decide(state, SPARK, NOW))).toBe(a);
  });

  it("takes a win, and blocks unless it slips", () => {
    // O has 3 and 4; 5 wins. X threatens 0-1-2 at 2 as well.
    expect(pickTicTacToe(["X", "X", "", "O", "O", "", "X", "", ""], "O", () => 0.99)).toBe(5);
    // X threatens 0-1-2: block at 2, unless the seeded slip says otherwise.
    expect(pickTicTacToe(["X", "X", "", "", "O", "", "", "", ""], "O", () => 0.99)).toBe(2);
    // A slip (the first draw under the miss rate), then the last corner.
    const draws = [0.0, 0.99];
    expect(pickTicTacToe(["X", "X", "", "", "O", "", "", "", ""], "O", () => draws.shift() ?? 0)).toBe(8);
  });

  it("stops when the game is over, and starts the next one if it is X", () => {
    const over: SpiralState = {
      seats: { X: SPARK, O: YOU },
      moves: [0, 3, 1, 4, 2].map((i, k) => ({ g: 0, i, by: k % 2 ? YOU : SPARK })),
    };
    expect(ticTacToeBoard(over).over).toBe(true);
    expect(ticTacToe.decide(over, SPARK, NOW)).toBeNull();
    const next = { ...over, moves: [], game: 1 };
    expect(JSON.stringify(ticTacToe.decide(next, SPARK, NOW))).toContain('"g":1');
  });

  it("finishes every game a person can play against it", () => {
    // Every first move, then the person always takes the lowest free square.
    for (let first = 0; first < 9; first += 1) {
      const r = room("tic-tac-toe");
      write(r, YOU, tttTap(r.state, first));
      for (let turns = 0; turns < 9 && !ticTacToeBoard(r.state).over; turns += 1) {
        const move = ticTacToe.decide(r.state, SPARK, NOW);
        expect(move).not.toBeNull();
        write(r, SPARK, move!.op);
        const board = ticTacToeBoard(r.state);
        if (board.over) break;
        write(r, YOU, tttTap(r.state, board.cells.findIndex((c) => !c)));
      }
      const end = ticTacToeBoard(r.state);
      expect(end.over).toBe(true);
      expect(r.refused).toEqual([]);
    }
  });
});

describe("Spark plays four in a row", () => {
  it("drops into the centre after the person's first disc", () => {
    const r = room("four-in-row");
    write(r, YOU, frDrop(r.state, 0));
    const move = fourInRow.decide(r.state, SPARK, NOW);
    expect(JSON.stringify(move)).toContain('"seats","Y"');
    write(r, SPARK, move!.op);
    const { cells, turn } = fourInRowBoard(r.state);
    expect(cells.filter(Boolean)).toHaveLength(2);
    expect(turn).toBe("R");
  });

  it("takes a win and blocks one", () => {
    const empty = Array(42).fill("") as string[];
    const bottom = (cols: number[], mark: string, base = empty) => {
      const next = base.slice();
      for (const c of cols) next[35 + c] = mark;
      return next;
    };
    // Y has 0, 1, 2 on the bottom row: 3 wins.
    expect(pickFourInRow(bottom([0, 1, 2], "Y", bottom([4, 5], "R")), "Y", () => 0.99)).toBe(3);
    // R has 1, 2, 3: Y must block 0 or 4 — the first one it checks, centre first.
    const blocked = pickFourInRow(bottom([1, 2, 3], "R"), "Y", () => 0.99);
    expect([0, 4]).toContain(blocked);
  });

  it("does not hand the person a win on top of its own disc", () => {
    // Row 4 (cells 28..34) has R at columns 0–2: R wins at 31 once column 3
    // has a disc under it. The bottom row is mixed, so nobody wins at once.
    const cells = Array(42).fill("") as string[];
    ["Y", "R", "Y", "", "R", "Y", "R"].forEach((m, c) => (cells[35 + c] = m));
    for (const i of [28, 29, 30]) cells[i] = "R";
    for (const rnd of [0.05, 0.5, 0.95]) expect(pickFourInRow(cells, "Y", () => rnd)).not.toBe(3);
  });

  it("finishes a whole game through the room with nothing refused", () => {
    const r = room("four-in-row");
    let col = 0;
    for (let turns = 0; turns < 42 && !fourInRowBoard(r.state).over; turns += 1) {
      const { cells } = fourInRowBoard(r.state);
      while (cells[col] && col < 7) col += 1;
      write(r, YOU, frDrop(r.state, col % 7));
      if (fourInRowBoard(r.state).over) break;
      const move = fourInRow.decide(r.state, SPARK, NOW);
      expect(move).not.toBeNull();
      write(r, SPARK, move!.op);
    }
    expect(fourInRowBoard(r.state).over).toBe(true);
    expect(r.refused).toEqual([]);
  });

  it("answers one position one way", () => {
    const state: SpiralState = { seats: { R: YOU }, moves: [{ id: "a", c: 2, by: YOU }] };
    const a = JSON.stringify(fourInRow.decide(state, SPARK, NOW));
    expect(JSON.stringify(fourInRow.decide(state, SPARK, NOW))).toBe(a);
  });
});

describe("the seeded generator", () => {
  it("is the same sequence for the same seed", () => {
    const a = seeded(42);
    const b = seeded(42);
    for (let k = 0; k < 10; k += 1) expect(a()).toBe(b());
  });
});
