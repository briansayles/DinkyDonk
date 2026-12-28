/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { getBountySummary, getEntryContributions, normalizeMaxPlayersPerTable } from "./tournament.js";

const structureColumns = [
  "Section",
  "Index",
  "Field",
  "Value",
  "Description",
  "Enabled",
  "Color",
  "Text Color",
  "Edge Spot Color",
  "Edge Spot Quantity",
  "Denomination",
  "Available Quantity",
  "Quantity Per Player",
  "Per-Player Stack",
  "Duration (minutes)",
  "Small Blind",
  "Big Blind",
  "Ante",
  "Is Break",
];

const resultsColumns = [
  "Record Type",
  "Index",
  "Player Name",
  "Timestamp (UTC)",
  "Place",
  "Elapsed Seconds",
  "Small Blind",
  "Big Blind",
  "Ante",
  "Points Earned",
  "Payout",
  "Amount",
  "Chipstack",
  "Field",
  "Value",
];

function csvCell(value) {
  if (value == null) {
    return '""';
  }

  const text = String(value);
  const safeText =
    typeof value === "string" && /^[\s]*[=+\-@]/.test(text)
      ? `'${text}`
      : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

function serializeCsv(columns, rows) {
  const header = columns.map(csvCell).join(",");
  const records = rows.map((row) =>
    columns.map((column) => csvCell(row[column])).join(","),
  );
  return `\uFEFF${[header, ...records].join("\r\n")}\r\n`;
}

function timestampForCsv(timestamp) {
  if (timestamp == null || !Number.isFinite(Number(timestamp))) {
    return timestamp ?? "";
  }
  const date = new Date(Number(timestamp));
  return Number.isNaN(date.getTime()) ? timestamp : date.toISOString();
}

function settingRow(field, value, description = "") {
  return {
    Section: "Tournament",
    Field: field,
    Value: value,
    Description: description,
  };
}

function summaryRow(field, value) {
  return {
    "Record Type": "Summary",
    Field: field,
    Value: value,
  };
}

function entryRows(type, records, amount, chipstack) {
  return (records ?? []).map((record, index) => ({
    "Record Type": type,
    Index: index + 1,
    "Player Name": record.name,
    "Timestamp (UTC)": timestampForCsv(record.timestamp),
    Amount: amount,
    Chipstack: chipstack,
  }));
}

export function createTournamentCsvExports(tournament) {
  const chips = tournament.chips ?? [];
  const levels = tournament.levels ?? [];
  const buyins = tournament.buyins ?? [];
  const rebuys = tournament.rebuys ?? [];
  const addons = tournament.addons ?? [];
  const bounties = tournament.bounties ?? [];
  const bustouts = tournament.bustouts ?? [];
  const buyinTotals = getEntryContributions(
    buyins.length, tournament.buyinCost, tournament.startingChipstack,
  );
  const rebuyTotals = getEntryContributions(
    tournament.rebuysAllowed ? rebuys.length : 0,
    tournament.rebuyCost,
    tournament.rebuyChipstack,
  );
  const addonTotals = getEntryContributions(
    tournament.addonsAllowed ? addons.length : 0,
    tournament.addonCost,
    tournament.addonChipstack,
  );
  const totalPrizePool = buyinTotals.contribution + rebuyTotals.contribution +
    addonTotals.contribution + Number(tournament.otherPrizePool ?? 0);
  const totalChipsInPlay = buyinTotals.chipsInPlay + rebuyTotals.chipsInPlay +
    addonTotals.chipsInPlay + Number(tournament.otherChipstack ?? 0);
  const bounty = getBountySummary({
    ...tournament, buyinCount: buyins.length, bountyCount: bounties.length,
  });

  const structureRows = [
    settingRow("ID", tournament.id),
    settingRow("Name", tournament.name),
    settingRow("Starting Chipstack", tournament.startingChipstack),
    settingRow("Buy-in Cost", tournament.buyinCost, tournament.buyinDescription),
    settingRow("Rebuys Allowed", tournament.rebuysAllowed),
    settingRow("Rebuy Cost", tournament.rebuyCost, tournament.rebuyDescription),
    settingRow("Rebuy Chipstack", tournament.rebuyChipstack),
    settingRow("Add-ons Allowed", tournament.addonsAllowed),
    settingRow("Add-on Cost", tournament.addonCost, tournament.addonDescription),
    settingRow("Add-on Chipstack", tournament.addonChipstack),
    settingRow("Bounties Enabled", tournament.bountiesEnabled ?? false),
    settingRow("Bounty Mandatory", tournament.bountyMandatory ?? false),
    settingRow("Bounty Cost", tournament.bountyCost),
    settingRow("Mystery Bounty Enabled", tournament.mysteryBountyEnabled ?? false),
    settingRow("Mystery Bounty Trigger", tournament.mysteryBountyTrigger),
    settingRow("Mystery Bounty Level", tournament.mysteryBountyLevel),
    settingRow("Mystery Bounty Players", tournament.mysteryBountyPlayers),
    settingRow("Mystery Bounty Minimum", tournament.mysteryBountyMin ?? 0),
    settingRow("Mystery Bounty Maximum", tournament.mysteryBountyMax ?? 0),
    settingRow("Mystery Bounty Skew", tournament.mysteryBountySkew ?? 0),
    settingRow("Percent Paid", tournament.percentPaid),
    settingRow("Payout Model", tournament.payoutModel),
    settingRow("Allow Payout Override", tournament.allowPayoutOverride),
    settingRow("Payout Round To", tournament.payoutRoundTo),
    settingRow("Max Players Per Table", normalizeMaxPlayersPerTable(tournament.maxPlayersPerTable)),
    ...chips.map((chip, index) => ({
      Section: "Chip",
      Index: index + 1,
      Color: chip.color,
      "Text Color": chip.textColor,
      "Edge Spot Color": chip.edgeSpotColor,
      "Edge Spot Quantity": chip.edgeSpotQuantity,
      Denomination: chip.denomination,
      "Available Quantity": chip.availableQuantity,
      "Quantity Per Player": chip.quantityPerPlayer,
      "Per-Player Stack":
        chip.quantityPerPlayer == null
          ? ""
          : Number(chip.denomination) * Number(chip.quantityPerPlayer),
    })),
    ...levels.map((level, index) => ({
      Section: "Blind Level",
      Index: index + 1,
      "Duration (minutes)": level.duration,
      "Small Blind": level.smallBlind,
      "Big Blind": level.bigBlind,
      Ante: level.ante,
      "Is Break": level.isBreak ?? false,
    })),
  ];

  const resultRows = [
    summaryRow("Tournament ID", tournament.id),
    summaryRow("Tournament Name", tournament.name),
    summaryRow("Buy-ins", buyins.length),
    summaryRow("Rebuys", rebuys.length),
    summaryRow("Add-ons", addons.length),
    summaryRow("Bounties", bounty.count),
    summaryRow("Bounty Prize Pool", bounty.prizePool),
    summaryRow("Total Entries", buyins.length + rebuys.length + addons.length),
    summaryRow("Bustouts", bustouts.length),
    summaryRow(
      "Remaining Players",
      Math.max(0, buyins.length - bustouts.length),
    ),
    summaryRow("Other Prize Pool", tournament.otherPrizePool),
    summaryRow("Other Chipstack", tournament.otherChipstack),
    summaryRow("Buy-in Cost", tournament.buyinCost),
    summaryRow("Rebuy Cost", tournament.rebuyCost),
    summaryRow("Add-on Cost", tournament.addonCost),
    summaryRow("Buy-in Prize Pool Contribution", buyinTotals.contribution),
    summaryRow("Rebuy Prize Pool Contribution", rebuyTotals.contribution),
    summaryRow("Add-on Prize Pool Contribution", addonTotals.contribution),
    summaryRow("Total Prize Pool", totalPrizePool),
    summaryRow("Starting Chipstack", tournament.startingChipstack),
    summaryRow("Rebuy Chipstack", tournament.rebuyChipstack),
    summaryRow("Add-on Chipstack", tournament.addonChipstack),
    summaryRow("Buy-in Chips in Play", buyinTotals.chipsInPlay),
    summaryRow("Rebuy Chips in Play", rebuyTotals.chipsInPlay),
    summaryRow("Add-on Chips in Play", addonTotals.chipsInPlay),
    summaryRow("Total Chips in Play", totalChipsInPlay),
    ...entryRows(
      "Buy-in",
      buyins,
      tournament.buyinCost,
      tournament.startingChipstack,
    ),
    ...entryRows("Rebuy", rebuys, tournament.rebuyCost, tournament.rebuyChipstack),
    ...entryRows("Add-on", addons, tournament.addonCost, tournament.addonChipstack),
    ...entryRows("Bounty", bounties, tournament.bountyCost, null),
    ...bustouts.map((bustout, index) => ({
      "Record Type": "Bustout",
      Index: index + 1,
      "Player Name": bustout.name,
      "Timestamp (UTC)": timestampForCsv(bustout.timestamp),
      Place: bustout.place,
      "Elapsed Seconds": bustout.elapsedSeconds,
      "Small Blind": bustout.blinds?.smallBlind,
      "Big Blind": bustout.blinds?.bigBlind,
      Ante: bustout.blinds?.ante,
      "Points Earned": bustout.pointsEarned,
      Payout: bustout.payout,
    })),
    ...(tournament.payouts ?? []).map((payout, index) => ({
      "Record Type": "Payout",
      Index: index + 1,
      Place: index + 1,
      Payout: payout,
    })),
  ];

  return {
    structure: serializeCsv(structureColumns, structureRows),
    results: serializeCsv(resultsColumns, resultRows),
  };
}

function parseCsvRows(text) {
  const source = String(text ?? "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (character === '"' && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ",") {
      row.push(cell);
      cell = "";
    } else if (character === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }
  if (cell.length || row.length) {
    row.push(cell.replace(/\r$/, ""));
    rows.push(row);
  }
  if (!rows.length) throw new Error("The structure CSV is empty.");
  const headers = rows[0];
  return rows.slice(1)
    .filter((values) => values.some((value) => value !== ""))
    .map((values) => Object.fromEntries(
      headers.map((header, index) => [header, values[index] ?? ""]),
    ));
}

function importedNumber(value) {
  if (value === "" || value == null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function importedBoolean(value) {
  return /^(true|yes|1)$/i.test(String(value ?? ""));
}

export function parseTournamentStructureCsv(text) {
  const rows = parseCsvRows(text);
  const settings = new Map(rows
    .filter((row) => row.Section === "Tournament")
    .map((row) => [row.Field, row.Value])
  );
  const name = settings.get("Name")?.replace(/^'/, "");
  if (!name?.trim()) throw new Error("The structure CSV does not contain a tournament name.");
  const chips = rows
    .filter((row) => row.Section === "Chip")
    .sort((first, second) => Number(first.Index) - Number(second.Index))
    .map((row) => ({
      color: row.Color || "#ffffff",
      textColor: row["Text Color"] || "#000000",
      edgeSpotColor: row["Edge Spot Color"] || "#ffffff",
      edgeSpotQuantity: importedNumber(row["Edge Spot Quantity"]) ?? 6,
      denomination: importedNumber(row.Denomination),
      availableQuantity: importedNumber(row["Available Quantity"]),
      quantityPerPlayer: importedNumber(row["Quantity Per Player"]),
    }));
  const levels = rows
    .filter((row) => row.Section === "Blind Level")
    .sort((first, second) => Number(first.Index) - Number(second.Index))
    .map((row) => ({
      duration: importedNumber(row["Duration (minutes)"]),
      smallBlind: importedNumber(row["Small Blind"]),
      bigBlind: importedNumber(row["Big Blind"]),
      ante: importedNumber(row.Ante),
      isBreak: importedBoolean(row["Is Break"]),
    }));
  if (!levels.length) throw new Error("The structure CSV does not contain any blind levels.");
  if (chips.some((chip) =>
    chip.denomination == null || chip.denomination <= 0
  )) {
    throw new Error("The structure CSV contains an invalid chip denomination.");
  }
  const value = (field) => settings.get(field);
  return {
    name: name.trim(),
    startingChipstack: importedNumber(value("Starting Chipstack")),
    buyinCost: importedNumber(value("Buy-in Cost")),
    buyinDescription: rows.find((row) => row.Field === "Buy-in Cost")?.Description ?? "",
    rebuysAllowed: importedBoolean(value("Rebuys Allowed")),
    rebuyCost: importedNumber(value("Rebuy Cost")),
    rebuyChipstack: importedNumber(value("Rebuy Chipstack")),
    rebuyDescription: rows.find((row) => row.Field === "Rebuy Cost")?.Description ?? "",
    addonsAllowed: importedBoolean(value("Add-ons Allowed")),
    addonCost: importedNumber(value("Add-on Cost")),
    addonChipstack: importedNumber(value("Add-on Chipstack")),
    addonDescription: rows.find((row) => row.Field === "Add-on Cost")?.Description ?? "",
    bountiesEnabled: importedBoolean(value("Bounties Enabled")),
    bountyMandatory: importedBoolean(value("Bounty Mandatory")),
    bountyCost: importedNumber(value("Bounty Cost")),
    mysteryBountyEnabled: importedBoolean(value("Mystery Bounty Enabled")),
    mysteryBountyTrigger: value("Mystery Bounty Trigger") || "level",
    mysteryBountyLevel: importedNumber(value("Mystery Bounty Level")) ?? 1,
    mysteryBountyPlayers: importedNumber(value("Mystery Bounty Players")) ?? 1,
    mysteryBountyMin: importedNumber(value("Mystery Bounty Minimum")) ?? 0,
    mysteryBountyMax: importedNumber(value("Mystery Bounty Maximum")) ?? 0,
    mysteryBountySkew: importedNumber(value("Mystery Bounty Skew")) ?? 0.1,
    percentPaid: importedNumber(value("Percent Paid")) ?? 20,
    payoutModel: value("Payout Model") || "Standard",
    allowPayoutOverride: true,
    payoutRoundTo: importedNumber(value("Payout Round To")),
    maxPlayersPerTable: importedNumber(value("Max Players Per Table")) ?? 9,
    buyins: [],
    rebuys: [],
    addons: [],
    bounties: [],
    bustouts: [],
    chips,
    levels,
    otherPrizePool: 0,
    otherChipstack: 0,
    payoutPlaces: 0,
    payouts: [],
    playerTracking: true,
    timerIsRunning: false,
    timerStartedAt: null,
    timerElapsedMs: 0,
    timerGeneration: 0,
  };
}

export function sanitizeTournamentCsvFilename(name) {
  const sanitized = String(name ?? "tournament")
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .replace(/[. ]+$/g, "");
  if (!sanitized) {
    return "tournament";
  }
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(sanitized)
    ? `_${sanitized}`
    : sanitized;
}
