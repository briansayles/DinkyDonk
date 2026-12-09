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
  DEFAULT_ALLOW_PAYOUT_OVERRIDE,
  DEFAULT_PAYOUT_MODEL,
  DEFAULT_PERCENT_PAID,
  normalizeEdgeSpotQuantity,
  normalizeMaxPlayersPerTable,
  sortChips,
  sortLevels,
} from "../../domain/tournament";
import { createTournamentId } from "./tournamentId";

export function createTournamentDraft(tournament) {
  return {
    name: tournament.name,
    startingChipstack: tournament.startingChipstack ?? "",
    rebuysAllowed: tournament.rebuysAllowed ?? false,
    addonsAllowed: tournament.addonsAllowed ?? false,
    buyinCost: tournament.buyinCost ?? "",
    buyinDescription: tournament.buyinDescription ?? "",
    rebuyCost: tournament.rebuyCost ?? "",
    rebuyChipstack: tournament.rebuyChipstack ?? "",
    rebuyDescription: tournament.rebuyDescription ?? "",
    addonCost: tournament.addonCost ?? "",
    addonChipstack: tournament.addonChipstack ?? "",
    addonDescription: tournament.addonDescription ?? "",
    percentPaid: tournament.percentPaid ?? DEFAULT_PERCENT_PAID,
    payoutModel: tournament.payoutModel ?? DEFAULT_PAYOUT_MODEL,
    allowPayoutOverride:
      tournament.allowPayoutOverride ?? DEFAULT_ALLOW_PAYOUT_OVERRIDE,
    chips: sortChips(
      (tournament.chips ?? []).map((chip) => ({
        ...chip,
        denomination: String(chip.denomination ?? ""),
        availableQuantity: chip.availableQuantity ?? "",
        quantityPerPlayer: chip.quantityPerPlayer ?? "",
        edgeSpotQuantity: normalizeEdgeSpotQuantity(
          chip.edgeSpotQuantity,
        ),
      })),
    ),
    levels: sortLevels(tournament.levels).map((level) => ({ ...level })),
  };
}

export function tournamentFromDraft(draft, editingId, existingTournament) {
  return {
    id: editingId ?? createTournamentId(),
    name: draft.name.trim(),
    startingChipstack:
      draft.startingChipstack === "" ? null : Number(draft.startingChipstack),
    rebuysAllowed: draft.rebuysAllowed,
    addonsAllowed: draft.addonsAllowed,
    buyinCost: draft.buyinCost === "" ? null : Number(draft.buyinCost),
    buyinDescription: draft.buyinDescription.trim() || null,
    rebuyCost: draft.rebuyCost === "" ? null : Number(draft.rebuyCost),
    rebuyChipstack:
      draft.rebuyChipstack === "" ? null : Number(draft.rebuyChipstack),
    rebuyDescription: draft.rebuyDescription.trim() || null,
    addonCost: draft.addonCost === "" ? null : Number(draft.addonCost),
    addonChipstack:
      draft.addonChipstack === "" ? null : Number(draft.addonChipstack),
    addonDescription: draft.addonDescription.trim() || null,
    percentPaid: Number(draft.percentPaid ?? DEFAULT_PERCENT_PAID),
    payoutModel: draft.payoutModel ?? DEFAULT_PAYOUT_MODEL,
    allowPayoutOverride:
      draft.allowPayoutOverride ?? DEFAULT_ALLOW_PAYOUT_OVERRIDE,
    buyins: existingTournament?.buyins ?? [],
    rebuys: existingTournament?.rebuys ?? [],
    addons: existingTournament?.addons ?? [],
    otherPrizePool: existingTournament?.otherPrizePool ?? 0,
    otherChipstack: existingTournament?.otherChipstack ?? 0,
    bustouts: existingTournament?.bustouts ?? [],
    payoutPlaces: existingTournament?.payoutPlaces ?? 0,
    payouts: existingTournament?.payouts ?? [],
    maxPlayersPerTable: normalizeMaxPlayersPerTable(existingTournament?.maxPlayersPerTable),
    timerIsRunning: existingTournament?.timerIsRunning ?? false,
    timerStartedAt: existingTournament?.timerStartedAt ?? null,
    timerElapsedMs: existingTournament?.timerElapsedMs ?? 0,
    chips: sortChips(
      draft.chips.map((chip) => ({
        color: chip.color,
        edgeSpotColor: chip.edgeSpotColor ?? "#000000",
        textColor: chip.textColor ?? "#ffffff",
        edgeSpotQuantity: normalizeEdgeSpotQuantity(
          chip.edgeSpotQuantity,
        ),
        denomination: Number(chip.denomination),
        availableQuantity:
          chip.availableQuantity === ""
            ? null
            : Number(chip.availableQuantity),
        quantityPerPlayer:
          chip.quantityPerPlayer === ""
            ? null
            : Number(chip.quantityPerPlayer),
      })),
    ),
    levels: sortLevels(
      draft.levels.map((level) => ({
        duration: level.duration === "" ? null : Number(level.duration),
        smallBlind: level.isBreak
          ? null
          : level.smallBlind === ""
            ? null
            : Number(level.smallBlind),
        bigBlind: level.isBreak
          ? null
          : level.bigBlind === ""
            ? null
            : Number(level.bigBlind),
        ante: level.isBreak
          ? null
          : level.ante === ""
            ? null
            : Number(level.ante),
        isBreak: Boolean(level.isBreak),
      })),
    ),
  };
}

