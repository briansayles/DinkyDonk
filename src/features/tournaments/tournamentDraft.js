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

export const BOUNTY_COST_ERROR = "Bounty cost must be a non-negative number.";
export const MYSTERY_BOUNTY_TRIGGER_ERROR = "Mystery bounty trigger must be a whole number between 1 and 4294967295.";
export const MYSTERY_BOUNTY_LEVEL_ERROR = "Mystery bounty level must match a blind level in the structure.";
export const MYSTERY_BOUNTY_AMOUNTS_ERROR = "Mystery bounty minimum and maximum must be non-negative whole numbers.";
export const MYSTERY_BOUNTY_RANGE_ERROR = "Mystery bounty minimum cannot exceed the maximum.";
export const MYSTERY_BOUNTY_SKEW_ERROR = "Mystery bounty skew must be between 0.1 and 4 in increments of 0.1.";
export const MYSTERY_BOUNTY_SKEW_DESCRIPTION = "Controls how unevenly the mystery bounty pool is distributed. Lower values tend to produce similar amounts; higher values tend to produce a few larger bounties and more smaller ones. Values in the 1.5 to 2.0 range produce typical mystery bounty distributions. The pool and minimum and maximum amounts also affect the result.";

export function getMysteryBountySettingsError(draft) {
  for (const value of [draft.mysteryBountyMin, draft.mysteryBountyMax]) {
    if (value === "" || value == null || !Number.isSafeInteger(Number(value)) || Number(value) < 0) {
      return MYSTERY_BOUNTY_AMOUNTS_ERROR;
    }
  }
  if (Number(draft.mysteryBountyMin) > Number(draft.mysteryBountyMax)) {
    return MYSTERY_BOUNTY_RANGE_ERROR;
  }

  const value = draft.mysteryBountySkew;
  const skew = Number(value);
  if (value === "" || value == null || !Number.isFinite(skew) || skew < 0 || skew > 4 ||
      (skew === 0 && draft.bountiesEnabled && draft.mysteryBountyEnabled) ||
      Math.abs(skew * 10 - Math.round(skew * 10)) >= 1e-8) {
    return MYSTERY_BOUNTY_SKEW_ERROR;
  }
  return "";
}

export function getMysteryBountyPlan(draft) {
  const cost = Number(draft.bountyCost);
  const minimum = Number(draft.mysteryBountyMin);
  const maximum = Number(draft.mysteryBountyMax);
  if (draft.mysteryBountyTrigger !== "players" ||
      !Number.isFinite(cost) || cost <= 0 ||
      !Number.isFinite(minimum) || !Number.isFinite(maximum) || minimum > maximum) {
    return null;
  }
  const remainingPlayers = Number(draft.mysteryBountyPlayers);
  if (!Number.isInteger(remainingPlayers) || remainingPlayers < 2) return null;
  const payoutCount = remainingPlayers - 1;
  return {
    payoutCount,
    minimumEntries: Math.ceil((payoutCount * minimum) / cost),
    maximumEntries: maximum > 0
      ? Math.floor((payoutCount * maximum) / cost)
      : 0,
  };
}

function mysteryBountyNumber(value) {
  const number = Number(value);
  return value !== "" && value != null && Number.isInteger(number) && number >= 1 && number <= 4294967295
    ? number
    : null;
}

export function getMysteryBountyTriggerError(draft) {
  if (!draft.bountiesEnabled || !draft.mysteryBountyEnabled) return "";
  if (draft.mysteryBountyTrigger === "level") {
    const level = mysteryBountyNumber(draft.mysteryBountyLevel);
    const blindLevelCount = draft.levels.filter((item) => !item.isBreak).length;
    return level === null || level > blindLevelCount ? MYSTERY_BOUNTY_LEVEL_ERROR : "";
  }
  if (draft.mysteryBountyTrigger === "players") {
    return mysteryBountyNumber(draft.mysteryBountyPlayers) === null ? MYSTERY_BOUNTY_TRIGGER_ERROR : "";
  }
  return "";
}

export function getBountyCostError(draft) {
  if (draft.bountyCost === "" || draft.bountyCost == null) {
    return draft.bountiesEnabled && draft.mysteryBountyEnabled &&
      Number(draft.mysteryBountyMax) > 0
      ? "A positive bounty cost is required for mystery bounties."
      : "";
  }
  const cost = Number(draft.bountyCost);
  if (draft.bountiesEnabled && draft.mysteryBountyEnabled &&
      Number(draft.mysteryBountyMax) > 0 && cost <= 0) {
    return "A positive bounty cost is required for mystery bounties.";
  }
  return Number.isFinite(cost) && cost >= 0 ? "" : BOUNTY_COST_ERROR;
}

export function createTournamentDraft(tournament) {
  return {
    name: tournament.name,
    startingChipstack: tournament.startingChipstack ?? "",
    rebuysAllowed: tournament.rebuysAllowed ?? false,
    addonsAllowed: tournament.addonsAllowed ?? false,
    bountiesEnabled: tournament.bountiesEnabled ?? false,
    bountyMandatory: tournament.bountyMandatory ?? false,
    bountyCost: tournament.bountyCost ?? "",
    mysteryBountyEnabled: tournament.mysteryBountyEnabled ?? false,
    mysteryBountyTrigger: tournament.mysteryBountyTrigger ?? "level",
    mysteryBountyLevel: tournament.mysteryBountyLevel ?? 1,
    mysteryBountyPlayers: tournament.mysteryBountyPlayers ?? 1,
    mysteryBountyMin: tournament.mysteryBountyMin ?? 0,
    mysteryBountyMax: tournament.mysteryBountyMax ?? 0,
    mysteryBountySkew: Number(tournament.mysteryBountySkew ?? 0.1).toFixed(1),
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

export function draftValuesEqual(first, second) {
  if (first === second) return true;
  if (first == null || second == null || typeof first !== "object" || typeof second !== "object") return false;
  if (Array.isArray(first) || Array.isArray(second)) {
    return Array.isArray(first) && Array.isArray(second) && first.length === second.length &&
      first.every((value, index) => draftValuesEqual(value, second[index]));
  }
  const keys = Object.keys(first);
  return keys.length === Object.keys(second).length &&
    keys.every((key) => Object.hasOwn(second, key) && draftValuesEqual(first[key], second[key]));
}

export function mergeTournamentDraftChanges(base, edited, current) {
  const baseDraft = createTournamentDraft(base);
  const editedDraft = createTournamentDraft(edited);
  const currentDraft = createTournamentDraft(current);
  const merged = { ...current };
  for (const field of Object.keys(baseDraft)) {
    const original = baseDraft[field];
    const changed = editedDraft[field];
    const latest = currentDraft[field];
    if (draftValuesEqual(changed, original)) continue;
    if (!draftValuesEqual(latest, original) && !draftValuesEqual(latest, changed)) return null;
    merged[field] = edited[field];
  }
  return merged;
}

export function tournamentFromDraft(draft, editingId, existingTournament) {
  return {
    id: editingId ?? createTournamentId(),
    name: draft.name.trim(),
    playerTracking: true,
    startingChipstack:
      draft.startingChipstack === "" ? null : Number(draft.startingChipstack),
    rebuysAllowed: draft.rebuysAllowed,
    addonsAllowed: draft.addonsAllowed,
    bountiesEnabled: draft.bountiesEnabled,
    bountyMandatory: draft.bountyMandatory,
    bountyCost: draft.bountyCost === "" ? null : Number(draft.bountyCost),
    mysteryBountyEnabled: draft.mysteryBountyEnabled,
    mysteryBountyTrigger: draft.mysteryBountyTrigger,
    mysteryBountyLevel: mysteryBountyNumber(draft.mysteryBountyLevel),
    mysteryBountyPlayers: mysteryBountyNumber(draft.mysteryBountyPlayers),
    mysteryBountyMin: Number(draft.mysteryBountyMin),
    mysteryBountyMax: Number(draft.mysteryBountyMax),
    mysteryBountySkew: Number(draft.mysteryBountySkew),
    mysteryBountyPayouts: existingTournament?.mysteryBountyPayouts ?? null,
    mysteryBountyError: existingTournament?.mysteryBountyError ?? null,
    mysteryBountyNotice: existingTournament?.mysteryBountyNotice ?? null,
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
    bounties: existingTournament?.bounties ?? [],
    otherPrizePool: existingTournament?.otherPrizePool ?? 0,
    otherChipstack: existingTournament?.otherChipstack ?? 0,
    bustouts: existingTournament?.bustouts ?? [],
    payoutPlaces: existingTournament?.payoutPlaces ?? 0,
    payouts: existingTournament?.payouts ?? [],
    payoutRoundTo: existingTournament?.payoutRoundTo ?? null,
    maxPlayersPerTable: normalizeMaxPlayersPerTable(existingTournament?.maxPlayersPerTable),
    timerIsRunning: existingTournament?.timerIsRunning ?? false,
    timerStartedAt: existingTournament?.timerStartedAt ?? null,
    timerElapsedMs: existingTournament?.timerElapsedMs ?? 0,
    timerGeneration: existingTournament?.timerGeneration ?? 0,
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
        duration: level.duration === "" || level.duration == null ? null : Number(level.duration),
        smallBlind: level.isBreak
          ? null
          : level.smallBlind === "" || level.smallBlind == null
            ? null
            : Number(level.smallBlind),
        bigBlind: level.isBreak
          ? null
          : level.bigBlind === "" || level.bigBlind == null
            ? null
            : Number(level.bigBlind),
        ante: level.isBreak
          ? null
          : level.ante === "" || level.ante == null
            ? null
            : Number(level.ante),
        isBreak: Boolean(level.isBreak),
      })),
    ),
  };
}

