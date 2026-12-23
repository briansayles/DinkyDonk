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
  areAddonsEnabled,
  areRebuysEnabled,
} from "../../domain/tournament.js";

export function getViewerSummary(tournament) {
  const entries = [
    { count: tournament.buyinCount, cost: tournament.buyinCost, chips: tournament.startingChipstack },
    ...(areRebuysEnabled(tournament)
      ? [{ count: tournament.rebuyCount, cost: tournament.rebuyCost, chips: tournament.rebuyChipstack }]
      : []),
    ...(areAddonsEnabled(tournament)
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
    payoutRoundTo: tournament.payoutRoundTo,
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
  if (summary.remainingPlayers === 2) {
    return [summary.bountyPrizePool];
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

export function getNewPayoutNotifications(previous, tournament) {
  const added = tournament.bustouts.length - previous.bustouts.length;
  if (added <= 0) return [];
  const bounties = new Map(
    getNewMysteryBountyPayouts(previous, tournament).map((event) => [event.place, event]),
  );
  return tournament.bustouts.slice(0, added).reverse().flatMap(({ name, place, payout }) => {
    const notifications = [];
    if (Number.isInteger(place) && place > 0 && Number.isFinite(payout) && payout > 0) {
      notifications.push({
        kind: "prize",
        tournamentName: tournament.name,
        ...(name ? { playerName: name } : {}),
        place,
        amount: payout,
      });
    }
    const bounty = bounties.get(place);
    if (bounty) notifications.push({ ...bounty, kind: "bounty" });
    return notifications;
  });
}

export function getNewRevealedMysteryBounties(previous, tournament) {
  if (!previous || !tournament || previous.id !== tournament.id) return [];
  const key = ({ place, timestamp }) => JSON.stringify([place, timestamp]);
  const seen = new Set((previous.revealedMysteryBounties ?? []).map(key));
  return (tournament.revealedMysteryBounties ?? []).filter((event) => !seen.has(key(event)));
}

export function getNewViewerPayoutNotifications(previous, tournament) {
  if (!previous || !tournament || previous.id !== tournament.id) return [];
  const key = ({ place, timestamp }) => JSON.stringify([place, timestamp]);
  const seen = new Set((previous.revealedPrizePayouts ?? []).map(key));
  const prizes = (tournament.revealedPrizePayouts ?? [])
    .filter((event) => !seen.has(key(event)) && Number.isFinite(event.amount) && event.amount > 0 &&
      (event.place !== 1 || (event.timerGeneration ?? 0) === (tournament.timerGeneration ?? 0)))
    .map((event) => ({ ...event, kind: "prize" }));
  const bounties = getNewRevealedMysteryBounties(previous, tournament)
    .map((event) => ({ ...event, kind: "bounty" }));
  return [...prizes, ...bounties].sort((a, b) =>
    a.timestamp - b.timestamp || b.place - a.place ||
      (a.kind === b.kind ? 0 : a.kind === "prize" ? -1 : 1),
  );
}

export function updateViewerPayoutNotifications(previous, tournament, pending) {
  if (!tournament) return [];
  if (!previous || previous.id !== tournament.id) {
    const winner = !tournament.timerIsRunning && (tournament.revealedPrizePayouts ?? [])
      .find((event) => event.place === 1 && Number.isFinite(event.amount) && event.amount > 0 &&
        (event.timerGeneration ?? 0) === (tournament.timerGeneration ?? 0));
    return winner ? [{ ...winner, kind: "prize" }] : [];
  }
  if (previous.bustoutCount > 0 && tournament.bustoutCount === 0) return [];
  let retained = pending;
  if ((previous.timerGeneration ?? 0) !== (tournament.timerGeneration ?? 0)) {
    retained = retained.filter((event) => event.kind !== "prize" || event.place !== 1);
  }
  if (previous.revealedMysteryBounties?.length > 0 && !tournament.revealedMysteryBounties?.length) {
    retained = retained.filter((event) => event.kind !== "bounty");
  }
  return [...retained, ...getNewViewerPayoutNotifications(previous, tournament)];
}
