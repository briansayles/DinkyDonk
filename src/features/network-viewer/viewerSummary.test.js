/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  generateMysteryBountiesForUpdate, generateTriggeredMysteryBounties,
  getNewMysteryBountyPayouts, getNewRevealedMysteryBounties, getViewerSummary,
} from "./viewerSummary.js";
import { getDisplayedTimerMessage, getTimerMessages } from "../timer/timerMessages.js";

test("viewer detects only newly revealed bounties, including simultaneous knockouts", () => {
  const first = { place: 5, timestamp: 100, amount: 10 };
  const second = { place: 4, timestamp: 100, amount: 20 };
  const third = { place: 3, timestamp: 101, amount: 30 };
  const previous = { id: "a", revealedMysteryBounties: [first] };
  const next = { id: "a", revealedMysteryBounties: [first, second, third] };
  assert.deepEqual(getNewRevealedMysteryBounties(null, next), []);
  assert.deepEqual(getNewRevealedMysteryBounties(previous, next), [second, third]);
  assert.deepEqual(getNewRevealedMysteryBounties(next, next), []);
  assert.deepEqual(getNewRevealedMysteryBounties(previous, { ...next, id: "b" }), []);
  assert.deepEqual(getNewRevealedMysteryBounties(next, { id: "a", revealedMysteryBounties: [] }), []);
});

test("viewer totals use aggregate records and exclude disabled entry types", () => {
  const summary = getViewerSummary({
    buyinCount: 10, buyinCost: 20, startingChipstack: 1000,
    rebuyCount: 2, rebuyCost: 10, rebuyChipstack: 500, rebuysAllowed: true,
    addonCount: 4, addonCost: 100, addonChipstack: 1000, addonsAllowed: false,
    otherPrizePool: 30, otherChipstack: 1000, bustoutCount: 3,
    percentPaid: 20, payoutModel: "Standard", allowPayoutOverride: false,
    payoutPlaces: 0, payouts: [], maxPlayersPerTable: 3,
  });
  assert.equal(summary.totalEntries, 12);
  assert.equal(summary.totalPrizePool, 250);
  assert.equal(summary.totalChipsInPlay, 12000);
  assert.equal(summary.remainingPlayers, 7);
  assert.equal(summary.averageChipstack, 1714);
  assert.equal(summary.tableCount, 3);
  assert.equal(summary.effectivePayoutPlaces, 2);
});

test("bounty pool is separate from main payouts and chips in all modes", () => {
  const tournament = {
    buyinCount: 4, buyinCost: 20, startingChipstack: 1000,
    rebuyCount: 1, rebuyCost: 10, rebuyChipstack: 500, rebuysAllowed: true,
    addonCount: 0, addonsAllowed: false, otherPrizePool: 0, otherChipstack: 0,
    bustoutCount: 0, percentPaid: 25, payoutModel: "Standard",
    allowPayoutOverride: false, payoutPlaces: 0, payouts: [],
    bountiesEnabled: true, bountyCost: 5, bountyCount: 2,
  };
  for (const [mode, pool] of [[false, 10], [true, 20]]) {
    const summary = getViewerSummary({ ...tournament, bountyMandatory: mode });
    assert.equal(summary.bountyPrizePool, pool);
    assert.equal(summary.totalPrizePool, 90);
    assert.equal(summary.totalChipsInPlay, 4500);
    assert.equal(summary.totalEntries, 5);
    assert.equal(summary.payouts.reduce((sum, payout) => sum + payout, 0), 90);
  }
  assert.equal(getViewerSummary({ ...tournament, bountiesEnabled: false }).bountyPrizePool, 0);
});

test("mystery bounty generation uses the remaining places except the winner", (t) => {
  t.mock.method(Math, "random", () => 0.5);
  const tournament = {
    name: "Example", buyins: Array.from({ length: 6 }, () => ({})),
    rebuys: [], addons: [], bounties: [], bustouts: [{}, {}],
    bountiesEnabled: true, bountyMandatory: true, bountyCost: 5,
    mysteryBountyEnabled: true, mysteryBountyTrigger: "players", mysteryBountyPlayers: 4,
    mysteryBountyMin: 0, mysteryBountyMax: 20, mysteryBountySkew: 0.1,
    mysteryBountyPayouts: null, buyinCost: 20, startingChipstack: 1000,
    otherPrizePool: 0, otherChipstack: 0, percentPaid: 50, payoutModel: "Standard",
    allowPayoutOverride: false, payoutPlaces: 0, payouts: [], levels: [{ duration: 1 }],
    timerElapsedMs: 1, timerIsRunning: false,
  };
  assert.deepEqual(generateTriggeredMysteryBounties(tournament, 0), [10, 10, 10]);
  assert.equal(generateTriggeredMysteryBounties({ ...tournament, timerElapsedMs: 0 }, 0), null);
  assert.equal(generateTriggeredMysteryBounties({ ...tournament, bustouts: [{}] }, 0), null);
  assert.equal(generateTriggeredMysteryBounties({ ...tournament, mysteryBountyPayouts: [1, 2, 3] }, 0), null);
  assert.throws(() => generateTriggeredMysteryBounties({ ...tournament, mysteryBountyMax: 5 }, 0), /Pool too large/);
  assert.throws(() => generateTriggeredMysteryBounties({ ...tournament, mysteryBountyMin: 11 }, 0), /Pool too small/);

  const level = { ...tournament, mysteryBountyTrigger: "level", mysteryBountyLevel: 1 };
  assert.equal(generateTriggeredMysteryBounties({ ...level, timerElapsedMs: 59_999 }, 0), null);
  assert.deepEqual(generateTriggeredMysteryBounties({ ...level, timerElapsedMs: 60_000 }, 0), [10, 10, 10]);
  const inMoney = { ...tournament, mysteryBountyTrigger: "inMoney", percentPaid: 50 };
  assert.equal(generateTriggeredMysteryBounties(inMoney, 0), null);
  assert.deepEqual(generateTriggeredMysteryBounties({ ...inMoney, bustouts: [{}, {}, {}] }, 0), [15, 15]);
});

test("mystery bounty notifications match newly saved knockouts to their places", () => {
  const previous = {
    name: "Example", bountiesEnabled: true, mysteryBountyEnabled: true,
    mysteryBountyPayouts: [5, 0, 15], bustouts: [{ place: 5 }],
  };
  const crossing = { ...previous, mysteryBountyPayouts: null, bustouts: [] };
  assert.deepEqual(getNewMysteryBountyPayouts(crossing, previous), []);

  const knockout = { ...previous, bustouts: [{ place: 4 }, ...previous.bustouts] };
  assert.deepEqual(getNewMysteryBountyPayouts(previous, knockout), [
    { tournamentName: "Example", place: 4, amount: 15 },
  ]);
  const final = { ...knockout, bustouts: [
    { place: 1 }, { place: 2 }, { place: 3 }, ...knockout.bustouts,
  ] };
  assert.deepEqual(getNewMysteryBountyPayouts(knockout, final), [
    { tournamentName: "Example", place: 3, amount: 0 },
    { tournamentName: "Example", place: 2, amount: 5 },
  ]);
  assert.deepEqual(getNewMysteryBountyPayouts(final, knockout), []);
  assert.deepEqual(getNewMysteryBountyPayouts(previous, { ...knockout, mysteryBountyEnabled: false }), []);
});

test("a previously reached trigger generates before a new knockout", (t) => {
  t.mock.method(Math, "random", () => 0.5);
  const previous = {
    name: "Example", buyins: Array.from({ length: 6 }, () => ({})),
    rebuys: [], addons: [], bounties: [], bustouts: [{ place: 5 }, { place: 6 }],
    bountiesEnabled: true, bountyMandatory: true, bountyCost: 5,
    mysteryBountyEnabled: true, mysteryBountyTrigger: "level", mysteryBountyLevel: 1,
    mysteryBountyMin: 0, mysteryBountyMax: 20, mysteryBountySkew: 0.1,
    mysteryBountyPayouts: null, buyinCost: 20, startingChipstack: 1000,
    otherPrizePool: 0, otherChipstack: 0, percentPaid: 50, payoutModel: "Standard",
    allowPayoutOverride: false, payoutPlaces: 0, payouts: [], levels: [{ duration: 1 }],
    timerElapsedMs: 60_000, timerIsRunning: false,
  };
  const next = { ...previous, bustouts: [{ place: 4 }, ...previous.bustouts] };
  assert.deepEqual(generateMysteryBountiesForUpdate(previous, next, 0), [10, 10, 10]);

  const crossingPrevious = { ...previous, mysteryBountyTrigger: "players", mysteryBountyPlayers: 3 };
  const crossingNext = { ...next, mysteryBountyTrigger: "players", mysteryBountyPlayers: 3 };
  assert.deepEqual(generateMysteryBountiesForUpdate(crossingPrevious, crossingNext, 0), [15, 15]);
});

test("shared timer messages show the average in big blinds and suppress it on breaks", () => {
  const { messages, averageChipstackMessage } = getTimerMessages({
    name: "Example", startingPlayers: 10, totalEntries: 12, totalPrizePool: 250,
    effectivePayoutPlaces: 2, allowPayoutOverride: false, payoutPlaces: 0,
    payouts: [], remainingPlayers: 7, averageChipstack: 1000,
  });
  const index = messages.length - 1;
  assert.equal(
    getDisplayedTimerMessage(messages[index], index, messages, averageChipstackMessage, 1000, { level: { bigBlind: 100 } }),
    `${averageChipstackMessage} (10xBB)`,
  );
  assert.equal(
    getDisplayedTimerMessage(messages[index], index, messages, averageChipstackMessage, 1000, { level: { isBreak: true, bigBlind: 100 } }),
    averageChipstackMessage,
  );
});
