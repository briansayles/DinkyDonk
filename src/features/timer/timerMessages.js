/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { formatCurrency, getPayoutTimerMessage } from "../../domain/tournament.js";

export function getMysteryBountyMessage(tournament, triggered = false) {
  if (!tournament?.bountiesEnabled || !tournament.mysteryBountyEnabled) return "";
  if (triggered) return "Mystery Bounty is now active!";
  if (tournament.mysteryBountyTrigger === "level") {
    const level = Number(tournament.mysteryBountyLevel);
    return Number.isInteger(level) && level > 0
      ? `Mystery Bounty activates at the end of Level ${level}`
      : "";
  }
  if (tournament.mysteryBountyTrigger === "players") {
    const players = Number(tournament.mysteryBountyPlayers);
    return Number.isInteger(players) && players > 0
      ? `Mystery Bounty activates at ${players.toLocaleString()} ${players === 1 ? "player" : "players"} remaining`
      : "";
  }
  return tournament.mysteryBountyTrigger === "inMoney"
    ? "Mystery Bounty activates when the bubble bursts"
    : "";
}

export function getTimerMessages({
  name,
  startingPlayers,
  totalEntries,
  totalPrizePool,
  effectivePayoutPlaces,
  allowPayoutOverride,
  payoutPlaces,
  payouts,
  remainingPlayers,
  averageChipstack,
  mysteryBountyMessage = "",
}) {
  const averageChipstackMessage = averageChipstack > 0
    ? `Average ChipStack: ${averageChipstack.toLocaleString()}`
    : "";
  return {
    averageChipstackMessage,
    messages: [
      name,
      startingPlayers > 0 ? ` ${startingPlayers.toLocaleString()} Starting Players` : "",
      totalPrizePool > 0 ? `Total Prize Pool: ${formatCurrency(totalPrizePool)}` : "",
      getPayoutTimerMessage({
        totalEntries, effectivePayoutPlaces, allowPayoutOverride, payoutPlaces, payouts,
      }),
      remainingPlayers > 0 ? ` ${remainingPlayers.toLocaleString()} Players Remaining` : "",
      mysteryBountyMessage,
      averageChipstackMessage,
    ].filter(Boolean),
  };
}

export function getDisplayedTimerMessage(message, index, messages, averageChipstackMessage, averageChipstack, currentLevel) {
  const currentBigBlind = currentLevel?.level.isBreak ? 0 : Number(currentLevel?.level.bigBlind);
  return averageChipstackMessage &&
    index === messages.length - 1 &&
    Number.isFinite(currentBigBlind) &&
    currentBigBlind > 0
    ? `${averageChipstackMessage} (${Math.round(averageChipstack / currentBigBlind).toLocaleString()}xBB)`
    : message;
}
