/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import {
  getEffectivePayouts,
  getBountySummary,
  getEntryContributions,
  generateMysteryBounties,
  isMysteryBountyTriggered,
  normalizeMaxPlayersPerTable,
} from "../../domain/tournament.js";

export function getViewerSummary(tournament) {
  const entries = [
    { count: tournament.buyinCount, cost: tournament.buyinCost, chips: tournament.startingChipstack },
    ...(tournament.rebuysAllowed
      ? [{ count: tournament.rebuyCount, cost: tournament.rebuyCost, chips: tournament.rebuyChipstack }]
      : []),
    ...(tournament.addonsAllowed
      ? [{ count: tournament.addonCount, cost: tournament.addonCost, chips: tournament.addonChipstack }]
      : []),
  ];
  const totalEntries = entries.reduce((sum, entry) => sum + entry.count, 0);
  const totals = entries.reduce((sum, entry) => {
    const contribution = getEntryContributions(entry.count, entry.cost, entry.chips);
    return {
      prizePool: sum.prizePool + contribution.contribution,
      chips: sum.chips + contribution.chipsInPlay,
    };
  }, { prizePool: tournament.otherPrizePool, chips: tournament.otherChipstack });
  const remainingPlayers = Math.max(0, tournament.buyinCount - tournament.bustoutCount);
  const averageChipstack = remainingPlayers > 0 ? Math.round(totals.chips / remainingPlayers) : 0;
  const payout = getEffectivePayouts({
    playerCount: tournament.buyinCount,
    totalPrizePool: totals.prizePool,
    percentPaid: tournament.percentPaid,
    payoutModel: tournament.payoutModel,
    allowPayoutOverride: tournament.allowPayoutOverride,
    payoutPlaces: tournament.payoutPlaces,
    payouts: tournament.payouts,
  });
  return {
    totalEntries,
    totalPrizePool: totals.prizePool,
    bountyPrizePool: getBountySummary(tournament).prizePool,
    totalChipsInPlay: totals.chips,
    remainingPlayers,
    averageChipstack,
    tableCount: Math.ceil(remainingPlayers / normalizeMaxPlayersPerTable(tournament.maxPlayersPerTable)),
    ...payout,
  };
}

export function generateTriggeredMysteryBounties(tournament, now) {
  if (tournament.mysteryBountyPayouts != null || !tournament.bountiesEnabled ||
      !tournament.mysteryBountyEnabled) return null;
  const buyinCount = tournament.buyins.length;
  if (buyinCount === 0) return null;
  const snapshot = {
    ...tournament,
    buyinCount,
    rebuyCount: tournament.rebuys.length,
    addonCount: tournament.addons.length,
    bountyCount: tournament.bounties.length,
    bustoutCount: tournament.bustouts.length,
  };
  const summary = getViewerSummary(snapshot);
  const elapsedMs = Math.max(0, (tournament.timerElapsedMs ?? 0) +
    (tournament.timerIsRunning && tournament.timerStartedAt != null
      ? now - tournament.timerStartedAt : 0));
  if (!tournament.timerIsRunning && elapsedMs === 0) return null;
  if (!isMysteryBountyTriggered({
    tournament, elapsedMs, startingPlayers: buyinCount,
    remainingPlayers: summary.remainingPlayers,
    effectivePayoutPlaces: summary.effectivePayoutPlaces,
  })) return null;
  if (summary.remainingPlayers < 2) {
    throw new Error("At least two players must remain to generate mystery bounties.");
  }
  // The generated values correspond to finishing places 2, 3, and so on.
  const payouts = generateMysteryBounties(
    summary.bountyPrizePool, summary.remainingPlayers - 1,
    tournament.mysteryBountyMin, tournament.mysteryBountyMax, tournament.mysteryBountySkew,
  );
  return payouts;
}

export function generateMysteryBountiesForUpdate(previous, tournament, now) {
  if (tournament.bountiesEnabled && tournament.mysteryBountyEnabled &&
      tournament.mysteryBountyPayouts == null && previous &&
      tournament.bustouts.length > previous.bustouts.length &&
      tournament.buyins.length === previous.buyins.length) {
    const payouts = generateTriggeredMysteryBounties(previous, now);
    if (payouts !== null) return payouts;
  }
  return generateTriggeredMysteryBounties(tournament, now);
}

export function getNewMysteryBountyPayouts(previous, tournament) {
  const payouts = tournament.mysteryBountyPayouts;
  if (!tournament.bountiesEnabled || !tournament.mysteryBountyEnabled || !Array.isArray(payouts)) {
    return [];
  }

  const added = tournament.bustouts.length - previous.bustouts.length;
  if (added <= 0) return [];
  return tournament.bustouts.slice(0, added).reverse().flatMap(({ place }) => {
    const index = place - 2;
    return Number.isInteger(place) && index >= 0 && index < payouts.length
      ? [{ tournamentName: tournament.name, place, amount: payouts[index] }]
      : [];
  });
}

export function getNewRevealedMysteryBounties(previous, tournament) {
  if (!previous || !tournament || previous.id !== tournament.id) return [];
  const key = ({ place, timestamp }) => JSON.stringify([place, timestamp]);
  const seen = new Set((previous.revealedMysteryBounties ?? []).map(key));
  return (tournament.revealedMysteryBounties ?? []).filter((event) => !seen.has(key(event)));
}
