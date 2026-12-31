/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import assert from "node:assert/strict";
import test from "node:test";
import {
  getTrackedPlayerRows,
  getPlayerDisplayRows,
  getTableImbalance,
  getMostRecentlyVacatedSeat,
  getTableBreakInfo,
  getLockedPlayersAtTable,
  getLockedSeatingConflicts,
  breakTrackedPlayerTable,
  generateTrackedPlayerSeating,
  parsePlayerNames,
  resizePlayerEntries,
} from "./playerTracking.js";

test("player lists split on semicolons, trim spaces, and name empty segments", () => {
  assert.deepEqual(parsePlayerNames(" Alex ; Sam;  Taylor  ;;", 7), [
    "Alex", "Sam", "Taylor", "Player 7", "Player 8",
  ]);
  assert.deepEqual(parsePlayerNames(""), ["Player 1"]);
  assert.deepEqual(parsePlayerNames("+3", 7), [
    "Player 7", "Player 8", "Player 9",
  ]);
});

test("player IDs associate entry types even when names match another player", () => {
  const tournament = {
    buyins: [{ playerId: "alex", name: "Alex", timestamp: 1, tableNumber: 2, seatNumber: 4 }],
    rebuys: [{ playerId: "alex", name: "Alex", timestamp: 2 }, { playerId: "alex", name: "Alex", timestamp: 3 }],
    addons: [{ playerId: "alex", name: "Alex", timestamp: 4 }],
    bounties: [],
    bustouts: [{ playerId: "alex", name: "Alex", timestamp: 5 }],
  };
  assert.deepEqual(getTrackedPlayerRows(tournament), [{
    playerId: "alex",
    name: "Alex",
    timestamp: 1,
    tableNumber: 2,
    seatNumber: 4,
    seatLocked: false,
    rebuyCount: 2,
    addonCount: 1,
    bountyCount: 0,
    bustout: tournament.bustouts[0],
  }]);
});

test("entry counts resize only the selected player ID", () => {
  const player = { playerId: "alex", name: "Alex" };
  const entries = [
    { playerId: "alex", name: "Alex", timestamp: 1 },
    { playerId: "sam", name: "Alex", timestamp: 2 },
    { playerId: "alex", name: "Alex", timestamp: 3 },
  ];
  const resized = resizePlayerEntries(entries, player, 3, 10);
  assert.deepEqual(resized.filter((entry) => entry.playerId === "alex"), [
    { playerId: "alex", name: "Alex", timestamp: 1 },
    { playerId: "alex", name: "Alex", timestamp: 3 },
    { playerId: "alex", name: "Alex", timestamp: 10 },
  ]);
  assert.deepEqual(resized.filter((entry) => entry.playerId === "sam"), [
    { playerId: "sam", name: "Alex", timestamp: 2 },
  ]);
});

test("random seating preserves locked positions and assigns every unlocked player once", () => {
  const players = [
    { playerId: "alex", name: "Alex", timestamp: 1, tableNumber: 1, seatNumber: 2, seatLocked: true },
    { playerId: "sam", name: "Sam", timestamp: 2 },
    { playerId: "taylor", name: "Taylor", timestamp: 3 },
    { playerId: "casey", name: "Casey", timestamp: 4 },
  ];
  const seated = generateTrackedPlayerSeating(players, 2, () => 0);
  assert.deepEqual(
    seated.map(({ tableNumber, seatNumber }) => [tableNumber, seatNumber]).sort(),
    [[1, 1], [1, 2], [2, 1], [2, 2]],
  );
  assert.deepEqual(
    seated.find((player) => player.name === "Alex"),
    players[0],
  );
  assert.deepEqual(
    seated.filter((player) => !player.seatLocked).map((player) => player.name),
    ["Sam", "Taylor", "Casey"],
  );
});

test("random seating moves every unlocked player with a seat to a different seat", () => {
  const players = [
    { playerId: "a", name: "A", timestamp: 1, tableNumber: 1, seatNumber: 1 },
    { playerId: "b", name: "B", timestamp: 2, tableNumber: 1, seatNumber: 2 },
    { playerId: "c", name: "C", timestamp: 3, tableNumber: 2, seatNumber: 1 },
  ];
  const seated = generateTrackedPlayerSeating(players, 2, () => 0);
  for (const previous of players) {
    const next = seated.find((player) => player.playerId === previous.playerId);
    assert.notDeepEqual(
      [next.tableNumber, next.seatNumber],
      [previous.tableNumber, previous.seatNumber],
    );
  }
});

test("random seating rejects duplicate or incomplete locked positions", () => {
  assert.throws(() => generateTrackedPlayerSeating([
    { playerId: "alex", name: "Alex", timestamp: 1, tableNumber: 1, seatNumber: 1, seatLocked: true },
    { playerId: "sam", name: "Sam", timestamp: 2, tableNumber: 1, seatNumber: 1, seatLocked: true },
  ], 2), /invalid or duplicated/);
  assert.throws(() => generateTrackedPlayerSeating([
    { playerId: "alex", name: "Alex", timestamp: 1, seatLocked: true },
  ], 2), /Assign a table and seat/);
});

test("busted players do not reserve locked seats", () => {
  const players = [
    { playerId: "busted", name: "Busted", timestamp: 1, tableNumber: 1, seatNumber: 1, seatLocked: true, bustout: { name: "Busted" } },
    { playerId: "active", name: "Active", timestamp: 2 },
  ];
  assert.deepEqual(generateTrackedPlayerSeating(players, 2, () => 0), [
    { playerId: "active", name: "Active", timestamp: 2, tableNumber: 1, seatNumber: 1 },
  ]);
});

test("tracked players sort by table and seat after assignments", () => {
  const tournament = {
    buyins: [
      { playerId: "unseated", name: "Unseated", timestamp: 1 },
      { playerId: "table-2", name: "Table 2", timestamp: 2, tableNumber: 2, seatNumber: 1 },
      { playerId: "table-1-2", name: "Table 1 Seat 2", timestamp: 3, tableNumber: 1, seatNumber: 2 },
      { playerId: "table-1-1", name: "Table 1 Seat 1", timestamp: 4, tableNumber: 1, seatNumber: 1 },
    ],
    rebuys: [], addons: [], bounties: [], bustouts: [],
  };
  assert.deepEqual(
    getTrackedPlayerRows(tournament).map((player) => player.name),
    ["Table 1 Seat 1", "Table 1 Seat 2", "Table 2", "Unseated"],
  );
});

test("player display rows include every vacant seat after seating is assigned", () => {
  const rows = getPlayerDisplayRows({
    buyins: [
      { playerId: "a", name: "A", tableNumber: 1, seatNumber: 2 },
      { playerId: "b", name: "B", tableNumber: 2, seatNumber: 1 },
    ],
    bustouts: [],
    rebuys: [],
    addons: [],
    bounties: [],
  }, 2);
  assert.deepEqual(
    rows.map((row) => [
      row.vacant ? "vacant" : row.playerId,
      row.tableNumber,
      row.seatNumber,
    ]),
    [
      ["vacant", 1, 1],
      ["a", 1, 2],
      ["b", 2, 1],
      ["vacant", 2, 2],
    ],
  );
});

test("player display rows support entry and name sort modes", () => {
  const tournament = {
    buyins: [
      { playerId: "z", name: "Zoe", timestamp: 2 },
      { playerId: "a", name: "Alex", timestamp: 1 },
    ],
    bustouts: [],
    rebuys: [],
    addons: [],
    bounties: [],
  };
  assert.deepEqual(
    getPlayerDisplayRows(tournament, 9, "entry").map((player) => player.name),
    ["Alex", "Zoe"],
  );
  assert.deepEqual(
    getPlayerDisplayRows(tournament, 9, "name").map((player) => player.name),
    ["Alex", "Zoe"],
  );
});

test("busted players sort below active seated and unseated players", () => {
  const tournament = {
    buyins: [
      { playerId: "busted", name: "Busted", timestamp: 1, tableNumber: 1, seatNumber: 1 },
      { playerId: "unseated", name: "Unseated", timestamp: 2 },
      { playerId: "seated", name: "Seated", timestamp: 3, tableNumber: 1, seatNumber: 2 },
    ],
    rebuys: [], addons: [], bounties: [],
    bustouts: [{ playerId: "busted", name: "Busted", timestamp: 4 }],
  };
  assert.deepEqual(
    getTrackedPlayerRows(tournament).map((player) => player.name),
    ["Seated", "Unseated", "Busted"],
  );
});

test("busted players sort by highest finish place first", () => {
  const tournament = {
    buyins: [
      { playerId: "first-out", name: "First out", timestamp: 1 },
      { playerId: "second-place", name: "Second place", timestamp: 2 },
      { playerId: "third-place", name: "Third place", timestamp: 3 },
    ],
    rebuys: [],
    addons: [],
    bounties: [],
    bustouts: [
      { playerId: "first-out", name: "First out", place: 4, timestamp: 4 },
      { playerId: "second-place", name: "Second place", place: 2, timestamp: 5 },
      { playerId: "third-place", name: "Third place", place: 3, timestamp: 6 },
    ],
  };
  assert.deepEqual(
    getTrackedPlayerRows(tournament).map((player) => player.name),
    ["Second place", "Third place", "First out"],
  );
});

test("table imbalance reports seated active-table spreads greater than one", () => {
  const tournament = {
    buyins: [
      { playerId: "a", name: "A", tableNumber: 1, seatNumber: 1 },
      { playerId: "b", name: "B", tableNumber: 1, seatNumber: 2 },
      { playerId: "c", name: "C", tableNumber: 1, seatNumber: 3 },
      { playerId: "d", name: "D", tableNumber: 2, seatNumber: 1 },
    ],
    bustouts: [],
  };
  assert.deepEqual(getTableImbalance(tournament), {
    tables: [{ tableNumber: 1, count: 3 }, { tableNumber: 2, count: 1 }],
    lowestCount: 1,
    highestCount: 3,
    targetTableNumber: 2,
    suggestedFromTableNumber: 1,
  });
  assert.equal(getTableImbalance({
    ...tournament,
    bustouts: [{ playerId: "a", name: "A" }],
  }), null);
  assert.equal(getTableImbalance({
    ...tournament,
    bustouts: [
      { playerId: "d", name: "D", timestamp: 5 },
    ],
  }), null);
});

test("table balancing uses circular table distance and breaks ties randomly", () => {
  const tournament = {
    buyins: [
      { playerId: "a", name: "A", tableNumber: 1, seatNumber: 1 },
      { playerId: "b", name: "B", tableNumber: 2, seatNumber: 1 },
      { playerId: "c", name: "C", tableNumber: 2, seatNumber: 2 },
      { playerId: "d", name: "D", tableNumber: 2, seatNumber: 3 },
      { playerId: "e", name: "E", tableNumber: 3, seatNumber: 1 },
      { playerId: "f", name: "F", tableNumber: 4, seatNumber: 1 },
      { playerId: "g", name: "G", tableNumber: 4, seatNumber: 2 },
      { playerId: "h", name: "H", tableNumber: 4, seatNumber: 3 },
    ],
    bustouts: [],
  };
  assert.equal(getTableImbalance(tournament, 1, () => 0).suggestedFromTableNumber, 2);
  assert.equal(getTableImbalance(tournament, 1, () => 0.99).suggestedFromTableNumber, 4);
  assert.equal(getTableImbalance(tournament, 3, () => 0).suggestedFromTableNumber, 2);
});

test("table balancing prioritizes a table with the largest imbalance", () => {
  const tournament = {
    buyins: [
      ...Array.from({ length: 6 }, (_, index) => ({
        playerId: `a${index}`,
        name: `A${index}`,
        tableNumber: 1,
        seatNumber: index + 1,
      })),
      ...Array.from({ length: 4 }, (_, index) => ({
        playerId: `b${index}`,
        name: `B${index}`,
        tableNumber: 2,
        seatNumber: index + 1,
      })),
      ...Array.from({ length: 4 }, (_, index) => ({
        playerId: `c${index}`,
        name: `C${index}`,
        tableNumber: 3,
        seatNumber: index + 1,
      })),
    ],
    bustouts: [],
  };
  assert.equal(getTableImbalance(tournament, 3).suggestedFromTableNumber, 1);
});

test("most recently vacated seat excludes seats occupied by active players", () => {
  const tournament = {
    buyins: [
      { playerId: "first", name: "First", tableNumber: 1, seatNumber: 1 },
      { playerId: "latest", name: "Latest", tableNumber: 2, seatNumber: 3 },
      { playerId: "moved", name: "Moved", tableNumber: 3, seatNumber: 2 },
      { playerId: "table-1-active", name: "Table 1 Active", tableNumber: 1, seatNumber: 2 },
      { playerId: "table-2-active", name: "Table 2 Active", tableNumber: 2, seatNumber: 1 },
    ],
    bustouts: [
      { playerId: "first", name: "First", timestamp: 10 },
      { playerId: "latest", name: "Latest", timestamp: 20 },
    ],
  };
  assert.equal(getMostRecentlyVacatedSeat(tournament).playerId, "latest");
  tournament.buyins.push({
    playerId: "active",
    name: "Active",
    tableNumber: 2,
    seatNumber: 3,
  });
  assert.equal(getMostRecentlyVacatedSeat(tournament).playerId, "first");
  tournament.buyins = tournament.buyins.filter((player) =>
    player.playerId !== "moved"
  );
  tournament.bustouts.push({
    playerId: "moved",
    name: "Moved",
    timestamp: 30,
  });
  assert.equal(getMostRecentlyVacatedSeat(tournament).playerId, "first");
});

test("table break eligibility suggests tables with the fewest players", () => {
  const tournament = {
    buyins: [
      ...Array.from({ length: 3 }, (_, index) => ({
        playerId: `a${index}`, name: `A${index}`, tableNumber: 1, seatNumber: index + 1,
      })),
      ...Array.from({ length: 2 }, (_, index) => ({
        playerId: `b${index}`, name: `B${index}`, tableNumber: 2, seatNumber: index + 1,
      })),
      ...Array.from({ length: 2 }, (_, index) => ({
        playerId: `c${index}`, name: `C${index}`, tableNumber: 3, seatNumber: index + 1,
      })),
    ],
    bustouts: [],
  };
  assert.deepEqual(getTableBreakInfo(tournament, 4), {
    canBreak: true,
    tables: [
      { tableNumber: 1, count: 3 },
      { tableNumber: 2, count: 2 },
      { tableNumber: 3, count: 2 },
    ],
    requiredTableCount: 2,
    candidateTableNumbers: [3],
  });
});

test("breaking a table reassigns only its active players", () => {
  const players = [
    { playerId: "a", name: "A", tableNumber: 1, seatNumber: 1 },
    { playerId: "b", name: "B", tableNumber: 1, seatNumber: 2 },
    { playerId: "c", name: "C", tableNumber: 2, seatNumber: 1, seatLocked: true },
    { playerId: "d", name: "D", tableNumber: 3, seatNumber: 1 },
  ];
  const reassigned = breakTrackedPlayerTable(players, 1, 2, () => 0);
  assert.deepEqual(
    reassigned.filter((player) => player.playerId !== "a" && player.playerId !== "b"),
    players.slice(2),
  );
  assert.notDeepEqual(
    reassigned.filter((player) => ["a", "b"].includes(player.playerId))
      .map((player) => [player.tableNumber, player.seatNumber]),
    [[1, 1], [1, 2]],
  );
  assert.throws(
    () => breakTrackedPlayerTable(players, 1, 1),
    /has 2 players, but the other tables have only 0 available seats/,
  );
});

test("table break identifies and unlocks active locked players on the selected table", () => {
  const players = [
    { playerId: "a", name: "A", tableNumber: 1, seatNumber: 1, seatLocked: true },
    { playerId: "b", name: "B", tableNumber: 1, seatNumber: 2, seatLocked: false },
    { playerId: "c", name: "C", tableNumber: 2, seatNumber: 1, seatLocked: true },
    { playerId: "busted", name: "Busted", tableNumber: 1, seatNumber: 3, seatLocked: true, bustout: {} },
  ];
  assert.deepEqual(
    getLockedPlayersAtTable(players, 1).map((player) => player.playerId),
    ["a"],
  );
  const reassigned = breakTrackedPlayerTable(players, 1, 3, () => 0);
  assert.equal(reassigned.find((player) => player.playerId === "a").seatLocked, false);
  assert.equal(reassigned.find((player) => player.playerId === "c").seatLocked, true);
});

test("locked seating conflicts include players outside the final-table layout", () => {
  const players = [
    { playerId: "a", name: "A", tableNumber: 1, seatNumber: 1, seatLocked: true },
    { playerId: "b", name: "B", tableNumber: 2, seatNumber: 1, seatLocked: true },
    { playerId: "c", name: "C", tableNumber: 1, seatNumber: 2, seatLocked: false },
  ];
  assert.deepEqual(
    getLockedSeatingConflicts(players, 9).map((player) => player.playerId),
    ["b"],
  );
  const seated = generateTrackedPlayerSeating(
    players.map((player) =>
      player.playerId === "b" ? { ...player, seatLocked: false } : player
    ),
    9,
    () => 0,
  );
  assert.deepEqual(
    seated.map((player) => [player.tableNumber, player.seatNumber])
      .sort((first, second) => first[1] - second[1]),
    [[1, 1], [1, 2], [1, 3]],
  );
  assert.equal(seated.find((player) => player.playerId === "a").seatLocked, true);
  assert.equal(seated.find((player) => player.playerId === "b").seatLocked, false);
});

test("generated assignments produce ascending table then seat row order", () => {
  const players = [
    { playerId: "a", name: "A", timestamp: 1 },
    { playerId: "b", name: "B", timestamp: 2 },
    { playerId: "c", name: "C", timestamp: 3 },
    { playerId: "d", name: "D", timestamp: 4 },
  ];
  const seated = generateTrackedPlayerSeating(players, 2, () => 0);
  const tournament = {
    buyins: seated,
    rebuys: [], addons: [], bounties: [], bustouts: [],
  };
  const positions = getTrackedPlayerRows(tournament)
    .map((player) => `${player.tableNumber}:${player.seatNumber}`);
  assert.deepEqual(positions, ["1:1", "1:2", "2:1", "2:2"]);
});

test("repeated seating shuffles players while keeping seat positions fixed", () => {
  const players = [
    { playerId: "a", name: "A", timestamp: 1 },
    { playerId: "b", name: "B", timestamp: 2 },
    { playerId: "c", name: "C", timestamp: 3 },
  ];
  const randomValues = [0.1, 0.1];
  const first = generateTrackedPlayerSeating(players, 3, () => 0.9);
  const second = generateTrackedPlayerSeating(players, 3, () => randomValues.shift() ?? 0.1);
  assert.deepEqual(first.map((player) => player.name), ["A", "B", "C"]);
  assert.notDeepEqual(
    first.map((player) => [player.name, player.tableNumber, player.seatNumber]),
    second.map((player) => [player.name, player.tableNumber, player.seatNumber]),
  );
});

