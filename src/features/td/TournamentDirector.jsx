/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  formatBlinds, formatClock, formatCurrency, getEntryContributions,
  isMysteryBountyTriggered, normalizeMaxPlayersPerTable,
  areAddonsEnabled, areRebuysEnabled,
} from "../../domain/tournament";
import { createPlayerId, MAX_PARTICIPANT_COUNT } from "../../domain/participants";
import { createTournamentCsvExports, sanitizeTournamentCsvFilename } from "../../domain/tournamentCsv";
import { defaultTimerSettings } from "../settings/timerSettings";
import TimerIcon from "../timer/TimerIcon";
import { useTimer } from "../timer/useTimer";
import { useTournaments } from "../tournaments/useTournaments";
import MysteryBountyDialog from "../tournaments/MysteryBountyDialog";
import { openTournamentPrintWindow } from "../tournaments/printWindow";
import { getMysteryBountyMessage } from "../timer/timerMessages";
import { getNewMysteryBountyPayouts, getViewerSummary } from "../network-viewer/viewerSummary";
import { getDirectorShareUrl, getRequestedTournamentId, getTimerWindowName, getTournamentPageUrl, getTournamentUrl } from "../network-viewer/viewerShare";
import { getHostClockOffset } from "./directorClock";
import {
  getTrackedPlayerRows,
  getPlayerDisplayRows,
  getTableImbalance,
  getMostRecentlyVacatedSeat,
  getTableBreakInfo,
  getLockedPlayersAtTable,
  getLockedSeatingConflicts,
  breakTrackedPlayerTable,
  entriesForPlayer,
  generateTrackedPlayerSeating,
  parsePlayerNames,
  resizePlayerEntries,
} from "./playerTracking";
import {
  getTournamentEndTimerState,
  resizeBustouts,
} from "../../domain/participants";

async function request(path, body) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(path, body === undefined ? { cache: "no-store", signal: controller.signal } : {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(await response.text() || `Server returned ${response.status}`);
    return await response.json();
  } finally {
    window.clearTimeout(timeout);
  }
}

function EditableNumber({
  label, value, min = 0, max, step = 1, disabled, spinner = false,
  spinnerOnly = false, saving = false, onBegin, onCommit,
}) {
  const [draft, setDraft] = useState(null);
  const inputRef = useRef(null);
  const parsedDraft = draft === null || draft.trim() === "" ? NaN : Number(draft);
  const current = Number.isInteger(parsedDraft) ? parsedDraft : Number(value);
  const canDecrease = current > Number(min);
  const canIncrease = max === undefined || current < Number(max);

  function adjust(direction) {
    if (draft !== null && (draft.trim() === "" || !Number.isInteger(parsedDraft) ||
        parsedDraft < Number(min) || (max !== undefined && parsedDraft > Number(max)))) {
      onCommit(null, true);
      setDraft(null);
      return;
    }
    if (disabled || saving || (direction < 0 ? !canDecrease : !canIncrease)) return;
    const next = direction < 0
      ? Math.max(Number(min), current - 1)
      : Math.min(max === undefined ? Infinity : Number(max), current + 1);
    onBegin();
    onCommit(String(next), false);
    setDraft(null);
  }

  const input = (
    <input
      ref={inputRef}
      type="number" aria-label={label} min={min} max={max} step={step} disabled={disabled}
      inputMode={spinnerOnly ? "none" : undefined}
      aria-description={spinnerOnly ? "Use the spinner buttons or arrow keys to adjust the count." : undefined}
      value={draft ?? value}
      onFocus={() => { onBegin(); setDraft(String(value)); }}
      onChange={(event) => {
        if (!spinnerOnly) {
          onBegin();
          setDraft(event.target.value);
        }
      }}
      onKeyDown={(event) => {
        if (!spinnerOnly) return;
        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault();
          adjust(event.key === "ArrowUp" ? 1 : -1);
          return;
        }
        const navigationKeys = ["ArrowLeft", "ArrowRight", "Home", "End", "Tab", "Shift", "Control", "Meta", "Alt", "Escape"];
        const copyOrSelect = (event.ctrlKey || event.metaKey) && ["a", "c"].includes(event.key.toLowerCase());
        if (!navigationKeys.includes(event.key) && !copyOrSelect) event.preventDefault();
      }}
      onBeforeInput={spinnerOnly ? (event) => event.preventDefault() : undefined}
      onPaste={spinnerOnly ? (event) => event.preventDefault() : undefined}
      onCut={spinnerOnly ? (event) => event.preventDefault() : undefined}
      onDrop={spinnerOnly ? (event) => event.preventDefault() : undefined}
      onBlur={(event) => {
        const invalid = draft !== null && (draft.trim() === "" || !Number.isFinite(Number(draft)) || !event.currentTarget.validity.valid);
        if (!invalid && draft !== null && Number(draft) !== Number(value)) onCommit(draft, false);
        else onCommit(null, invalid);
        setDraft(null);
      }}
    />
  );
  if (!spinner) return input;
  return <span className="td-spinner">
    <button type="button" aria-label={`Decrease ${label}`} disabled={disabled || saving || !canDecrease}
      onPointerDown={(event) => { if (document.activeElement === inputRef.current) event.preventDefault(); }}
      onClick={() => adjust(-1)}>−</button>
    {input}
    <button type="button" aria-label={`Increase ${label}`} disabled={disabled || saving || !canIncrease}
      onPointerDown={(event) => { if (document.activeElement === inputRef.current) event.preventDefault(); }}
      onClick={() => adjust(1)}>+</button>
  </span>;
}

function EditablePlayerText({ label, value, onCommit, disabled }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return <input
    type="text"
    aria-label={label}
    value={draft}
    disabled={disabled}
    onChange={(event) => setDraft(event.target.value)}
    onBlur={() => {
      if (draft.trim() !== value) onCommit(draft.trim());
    }}
  />;
}

function MovePositionSpinner({ label, value, max, values, disabled, onChange }) {
  const parsed = Number(value);
  const allowedValues = values?.length
    ? [...values].sort((first, second) => first - second)
    : Array.from({ length: max }, (_, index) => index + 1);
  const current = allowedValues.includes(parsed) ? parsed : allowedValues[0];
  const currentIndex = allowedValues.indexOf(current);
  const adjust = (direction) => onChange(String(
    allowedValues[Math.max(0, Math.min(allowedValues.length - 1, currentIndex + direction))],
  ));
  return <span className="td-spinner td-move-position-spinner">
    <button
      type="button"
      aria-label={`Decrease ${label.toLowerCase()}`}
      disabled={disabled || currentIndex <= 0}
      onClick={() => adjust(-1)}
    >−</button>
    <input
      type="number"
      min="1"
      max={max}
      step="1"
      inputMode="none"
      aria-label={label}
      value={current}
      disabled={disabled}
      onChange={(event) => {
        const next = Number(event.target.value);
        if (allowedValues.includes(next)) onChange(event.target.value);
      }}
      onBlur={() => onChange(String(current))}
    />
    <button
      type="button"
      aria-label={`Increase ${label.toLowerCase()}`}
      disabled={disabled || currentIndex >= allowedValues.length - 1}
      onClick={() => adjust(1)}
    >+</button>
  </span>;
}

function formatOrdinal(value) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) return "";
  const lastTwoDigits = number % 100;
  const suffix = lastTwoDigits >= 11 && lastTwoDigits <= 13
    ? "th"
    : ({ 1: "st", 2: "nd", 3: "rd" }[number % 10] ?? "th");
  return `${number}${suffix}`;
}

export default function TournamentDirector() {
  const tournamentId = getRequestedTournamentId(window.location);
  const directorApi = getTournamentUrl("/api/td", tournamentId);
  const offset = useRef(0);
  const [clockOffset, setClockOffset] = useState(0);
  const [expandedSection, setExpandedSection] = useState("timer");
  const [roundingDraft, setRoundingDraft] = useState(null);
  const [newPlayerName, setNewPlayerName] = useState("");
  const [playerError, setPlayerError] = useState("");
  const [playerSortMode, setPlayerSortMode] = useState("table");
  const [tableImbalance, setTableImbalance] = useState(null);
  const tableImbalanceDialogRef = useRef(null);
  const [movePlayer, setMovePlayer] = useState(null);
  const [moveTableNumber, setMoveTableNumber] = useState("");
  const [moveSeatNumber, setMoveSeatNumber] = useState("");
  const movePlayerDialogRef = useRef(null);
  const [breakTableOpen, setBreakTableOpen] = useState(false);
  const [breakTableNumber, setBreakTableNumber] = useState("");
  const [breakTableError, setBreakTableError] = useState("");
  const breakTableDialogRef = useRef(null);
  const [breakTableResults, setBreakTableResults] = useState(null);
  const breakTableResultsDialogRef = useRef(null);
  const [lockedSeatConfirmation, setLockedSeatConfirmation] = useState(null);
  const lockedSeatConfirmationDialogRef = useRef(null);
  const [suggestedMovePlayerId, setSuggestedMovePlayerId] = useState("");
  const [suggestedMoveTableNumber, setSuggestedMoveTableNumber] = useState("");
  const [suggestedMoveSeatNumber, setSuggestedMoveSeatNumber] = useState("");
  const [resumeTimerPromptOpen, setResumeTimerPromptOpen] = useState(false);
  const resumeTimerDialogRef = useRef(null);
  const newPlayerInputRef = useRef(null);
  const [printError, setPrintError] = useState("");
  const invokeCommand = useCallback(async (command, args) => {
    let result;
    const start = Date.now();
    if (command === "load_tournaments") {
      result = await request(directorApi);
    } else if (command === "apply_tournament_changes") {
      if (args.changes.length === 0) {
        result = await request(directorApi);
        if (args.activeChange && result.data.activeTournamentId !== args.activeChange.expected) {
          throw new Error("Conflict: the active tournament changed elsewhere.");
        }
      } else {
        const change = args.changes[0];
        if (args.changes.length !== 1 || change.kind !== "update" ||
            !args.activeChange || args.activeChange.expected !== change.expected.id ||
            args.activeChange.value !== change.expected.id) {
          throw new Error("Only the active tournament can be controlled.");
        }
        const mutableFields = [
          "playerTracking", "buyins", "rebuys", "addons", "bounties", "otherPrizePool", "otherChipstack", "bustouts",
          "mysteryBountyPayouts",
          "mysteryBountyError",
          "mysteryBountyNotice",
          "payoutPlaces", "payouts", "payoutRoundTo", "maxPlayersPerTable", "timerIsRunning",
          "timerStartedAt", "timerElapsedMs", "timerGeneration",
        ];
        const tournament = { ...change.expected };
        for (const field of mutableFields) tournament[field] = change.tournament[field];
        result = await request(directorApi, { expected: change.expected, tournament });
      }
    } else {
      throw new Error(`Unsupported director operation: ${command}`);
    }
    const nextOffset = getHostClockOffset(result.hostTime, start, Date.now());
    offset.current = nextOffset;
    setClockOffset(nextOffset);
    return result.data;
  }, [directorApi]);

  useEffect(() => {
    const dialog = movePlayerDialogRef.current;
    if (!dialog) return;
    if (movePlayer && !dialog.open) dialog.showModal();
    if (!movePlayer && dialog.open) dialog.close();
  }, [movePlayer]);

  useEffect(() => {
    const dialog = breakTableDialogRef.current;
    if (!dialog) return;
    if (breakTableOpen && !dialog.open) dialog.showModal();
    if (!breakTableOpen && dialog.open) dialog.close();
  }, [breakTableOpen]);

  useEffect(() => {
    const dialog = breakTableResultsDialogRef.current;
    if (!dialog) return;
    if (breakTableResults && !dialog.open) dialog.showModal();
    if (!breakTableResults && dialog.open) dialog.close();
  }, [breakTableResults]);
  useEffect(() => {
    const dialog = lockedSeatConfirmationDialogRef.current;
    if (!dialog) return;
    if (lockedSeatConfirmation && !dialog.open) dialog.showModal();
    if (!lockedSeatConfirmation && dialog.open) dialog.close();
  }, [lockedSeatConfirmation]);
  useEffect(() => {
    const dialog = resumeTimerDialogRef.current;
    if (!dialog) return;
    if (resumeTimerPromptOpen && !dialog.open) dialog.showModal();
    if (!resumeTimerPromptOpen && dialog.open) dialog.close();
  }, [resumeTimerPromptOpen]);
  const hostNow = useCallback(() => Date.now() + offset.current, []);
  const controls = useTournaments({ invokeCommand, now: hostNow, reconcilePayouts: false, generateMysteryBounties: true });
  useEffect(() => {
    const dialog = tableImbalanceDialogRef.current;
    if (!dialog) return;
    const payoutPending = controls.payoutNotifications.length > 0;
    if (tableImbalance && !payoutPending && !dialog.open) dialog.showModal();
    if ((!tableImbalance || payoutPending) && dialog.open) dialog.close();
  }, [tableImbalance, controls.payoutNotifications.length]);
  const tournament = controls.activeTournament;
  const directorUrl = getDirectorShareUrl(window.location, tournamentId ?? tournament?.id);
  const timer = useTimer({
    activeTab: "Timer", activeTournament: tournament, timerMessages: [],
    timerSettings: defaultTimerSettings, updateTournamentTimer: controls.updateTournamentTimer,
    readOnly: true, clockOffsetMs: clockOffset,
  });

  function field(field, value, options = {}) {
    const key = options.index === undefined ? field : `${field}:${options.index}`;
    return <EditableNumber
      label={options.label ?? field} value={value ?? 0} min="0" max={options.max} step={options.step ?? 1}
      disabled={options.disabled} spinner={options.spinner} spinnerOnly={options.spinnerOnly} saving={controls.saving}
      onBegin={() => controls.beginTournamentFieldEdit(tournament, key)}
      onCommit={(draft, invalid) => {
        const expected = controls.endTournamentFieldEdit(tournament.id, key);
        if (invalid) {
          controls.setStorageError(`Enter a valid value for ${options.label ?? field}.`);
          return;
        }
        if (draft !== null && expected) {
          controls.updateTournamentField(tournament.id, field, draft, options.index,
            options.payoutPlaces, options.calculatedPayouts, expected);
          controls.flushTournamentFieldUpdates();
        }
      }}
    />;
  }

  const snapshot = tournament && {
    ...tournament,
    buyinCount: tournament.buyins.length,
    rebuyCount: tournament.rebuys.length,
    addonCount: tournament.addons.length,
    bountyCount: tournament.bounties?.length ?? 0,
    bustoutCount: tournament.bustouts.length,
  };
  const summary = snapshot && getViewerSummary(snapshot);
  const payoutTotal = summary?.payouts.reduce((sum, payout) => sum + payout, 0) ?? 0;
  const revealedMysteryBounties = tournament
    ? getNewMysteryBountyPayouts({ bustouts: [] }, tournament)
    : [];
  const revealedMysteryBountyTotal = revealedMysteryBounties.reduce(
    (total, bounty) => total + bounty.amount, 0,
  );
  const remainingMysteryBountyPool = Math.max(
    0, (summary?.bountyPrizePool ?? 0) - revealedMysteryBountyTotal,
  );
  const mysteryBountyTriggered = Boolean(tournament && summary && isMysteryBountyTriggered({
    tournament,
    elapsedMs: timer.currentElapsedMs,
    startingPlayers: snapshot?.buyinCount,
    remainingPlayers: summary.remainingPlayers,
    effectivePayoutPlaces: summary.effectivePayoutPlaces,
  }));
  const mysteryBountyStatus = tournament
    ? getMysteryBountyMessage(tournament, mysteryBountyTriggered)
    : "";
  const payoutsMatchPrizePool = Boolean(summary) &&
    Math.round(payoutTotal * 100) === Math.round(summary.totalPrizePool * 100);
  const entries = tournament ? [
    { label: "Buy-ins", field: "buyinCount", count: snapshot.buyinCount, cost: tournament.buyinCost, chips: tournament.startingChipstack },
    ...(areAddonsEnabled(tournament) ? [{ label: "Add-ons", field: "addonCount", count: snapshot.addonCount, cost: tournament.addonCost, chips: tournament.addonChipstack }] : []),
    ...(areRebuysEnabled(tournament) ? [{ label: "Rebuys", field: "rebuyCount", count: snapshot.rebuyCount, cost: tournament.rebuyCost, chips: tournament.rebuyChipstack }] : []),
  ] : [];
  const trackingRows = tournament ? getTrackedPlayerRows(tournament) : [];
  const mostRecentlyVacatedSeat = tournament
    ? getMostRecentlyVacatedSeat(tournament)
    : null;
  const trackedEntryTypes = tournament ? [
    ...(tournament.bountiesEnabled ? [{
      key: "bounties",
      label: "Bounties",
      cost: tournament.bountyCost,
      chips: 0,
      mandatory: tournament.bountyMandatory,
    }] : []),
    ...(areRebuysEnabled(tournament) ? [{ key: "rebuys", label: "Rebuys", cost: tournament.rebuyCost, chips: tournament.rebuyChipstack }] : []),
    ...(areAddonsEnabled(tournament) ? [{ key: "addons", label: "Add-ons", cost: tournament.addonCost, chips: tournament.addonChipstack }] : []),
  ] : [];
  const maxPerTable = tournament ? normalizeMaxPlayersPerTable(tournament.maxPlayersPerTable) : 9;
  const playerDisplayRows = tournament
    ? getPlayerDisplayRows(tournament, maxPerTable, playerSortMode)
    : [];
  const tableBreakInfo = tournament
    ? getTableBreakInfo(tournament, maxPerTable)
    : null;
  const activePlayerCount = trackingRows.filter((player) => !player.bustout).length;
  const activeTableCount = Math.max(1, Math.ceil(activePlayerCount / maxPerTable));
  const activeTableNumbers = [...new Set(trackingRows
    .filter((player) => !player.bustout && player.tableNumber != null)
    .map((player) => Number(player.tableNumber))
    .filter((number) => Number.isInteger(number) && number > 0)
  )].sort((first, second) => first - second);
  const allActivePlayersSeated = trackingRows
    .filter((player) => !player.bustout)
    .every((player) =>
      player.tableNumber != null && player.seatNumber != null
    );
  const moveTableNumbers = allActivePlayersSeated && activeTableNumbers.length
    ? activeTableNumbers
    : Array.from({ length: activeTableCount }, (_, index) => index + 1);
  const tableCount = summary?.tableCount ?? 0;
  const payoutPlayerNames = new Map((tournament?.bustouts ?? [])
    .filter((bustout) => Number.isInteger(bustout.place) && bustout.name)
    .map((bustout) => [bustout.place, bustout.name === "Unnamed" ? "" : bustout.name]));
  const currentBlindLevel = timer.currentLevel && !timer.currentLevel.level.isBreak
    ? tournament.levels.slice(0, timer.currentLevel.index + 1)
      .filter((level) => !level.isBreak).length
    : null;
  const smallTable = tableCount ? Math.floor(summary.remainingPlayers / tableCount) : 0;
  const largeTables = tableCount ? summary.remainingPlayers % tableCount : 0;
  function collapseButton(section) {
    const expanded = expandedSection === section;
    return <button className="td-collapse" type="button" aria-expanded={expanded} aria-label={`${expanded ? "Collapse" : "Expand"} ${section}`}
      onClick={() => setExpandedSection((current) => current === section ? null : section)}>
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
        <path d="m4 10 4-4 4 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>;
  }

  function expandSectionOnClick(section, event) {
    if (event.target.closest("button, a, input, select, textarea")) return;
    if (expandedSection === section) return;
    setExpandedSection(section);
  }

  function sectionProps(section) {
    return {
      "data-expanded": expandedSection === section,
      onClick: (event) => expandSectionOnClick(section, event),
      onDoubleClick: (event) => {
        if (event.target.closest("button, a, input, select, textarea")) return;
        if (expandedSection === section) setExpandedSection(null);
      },
    };
  }

  async function addTrackedPlayer(event) {
    event.preventDefault();
    const generatedNameNumbers = trackingRows
      .map((player) => /^Player (\d+)$/i.exec(player.name))
      .filter(Boolean)
      .map((match) => Number(match[1]));
    const names = parsePlayerNames(
      newPlayerName,
      generatedNameNumbers.length ? Math.max(...generatedNameNumbers) + 1 : 1,
    );
    const timestamp = hostNow();
    const saved = await controls.updateTournamentControls(tournament, {
      buyins: [
        ...tournament.buyins,
        ...names.map((name, index) => ({
          playerId: createPlayerId(),
          name,
          timestamp: timestamp + index,
          tableNumber: null,
          seatNumber: null,
          seatLocked: false,
        })),
      ],
    });
    if (saved) {
      setNewPlayerName("");
      setPlayerError("");
      requestAnimationFrame(() => newPlayerInputRef.current?.focus());
    }
  }

  async function updateTrackedPlayer(player, changes) {
    const nextName = changes.name?.trim() ?? player.name;
    if (!nextName) {
      setPlayerError("Player names cannot be blank.");
      return;
    }
    const renameEntries = (entries) => (entries ?? []).map((entry) =>
      entry.playerId === player.playerId
        ? { ...entry, name: nextName }
        : entry
    );
    const buyins = tournament.buyins.map((entry) => entry.playerId === player.playerId ? {
      ...entry,
      name: nextName,
      tableNumber: changes.tableNumber === undefined ? entry.tableNumber ?? null : changes.tableNumber,
      seatNumber: changes.seatNumber === undefined ? entry.seatNumber ?? null : changes.seatNumber,
      seatLocked: changes.seatLocked === undefined ? Boolean(entry.seatLocked) : changes.seatLocked,
    } : entry);
    const saved = await controls.updateTournamentControls(tournament, {
      buyins,
      rebuys: renameEntries(tournament.rebuys),
      addons: renameEntries(tournament.addons),
      bounties: renameEntries(tournament.bounties),
      bustouts: renameEntries(tournament.bustouts),
    });
    if (saved) setPlayerError("");
    return saved;
  }

  async function updateTrackedEntry(player, field, count) {
    const parsed = Number(count);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > MAX_PARTICIPANT_COUNT) {
      setPlayerError(`Enter a whole-number entry count between 0 and ${MAX_PARTICIPANT_COUNT}.`);
      return;
    }
    const nextCount = parsed;
    await controls.updateTournamentControls(tournament, {
      [field]: resizePlayerEntries(tournament[field], player, nextCount, hostNow()),
    });
  }

  async function saveRandomPlayerSeating(unlockPlayerIds = new Set()) {
    try {
      const seated = generateTrackedPlayerSeating(
        trackingRows.map((player) =>
          unlockPlayerIds.has(player.playerId)
            ? { ...player, seatLocked: false }
            : player
        ),
        maxPerTable,
      );
      const seatedById = new Map(seated.map((player) => [player.playerId, player]));
      const buyins = tournament.buyins.map((buyin) => {
        const seat = seatedById.get(buyin.playerId);
        if (!seat) return buyin;
        return {
          ...buyin,
          tableNumber: seat.tableNumber,
          seatNumber: seat.seatNumber,
          seatLocked: seat.seatLocked,
        };
      });
      const saved = await controls.updateTournamentControls(tournament, { buyins });
      if (saved) setPlayerError("");
      return saved ? seated : null;
    } catch (error) {
      setPlayerError(error instanceof Error ? error.message : String(error));
      return null;
    }
  }

  async function requestRandomPlayerSeating(onSuccess) {
    const lockedConflicts = getLockedSeatingConflicts(trackingRows, maxPerTable);
    const proceed = async () => {
      const seated = await saveRandomPlayerSeating(
        new Set(lockedConflicts.map((player) => player.playerId)),
      );
      if (seated) onSuccess?.(seated);
      return seated;
    };
    if (lockedConflicts.length > 0) {
      const names = lockedConflicts.map((player) => player.name).join(", ");
      setLockedSeatConfirmation({
        title: "Unlock seats and continue?",
        message: `The current locked seats for ${names} cannot be preserved in the new seating layout. Unlock ${lockedConflicts.length === 1 ? "this seat" : "these seats"} and proceed?`,
        onConfirm: proceed,
      });
      return;
    }
    await proceed();
  }

  async function generateRandomPlayerSeating() {
    await requestRandomPlayerSeating();
  }

  async function clearPlayerSeating() {
    const buyins = tournament.buyins.map((player) => ({
      ...player,
      tableNumber: null,
      seatNumber: null,
      seatLocked: false,
    }));
    const saved = await controls.updateTournamentControls(tournament, { buyins });
    if (saved) {
      setPlayerError("");
      setMovePlayer(null);
    }
  }

  function openBreakTableDialog() {
    const suggestedTable = tableBreakInfo?.candidateTableNumbers[0] ??
      tableBreakInfo?.tables[0]?.tableNumber;
    setBreakTableNumber(String(suggestedTable ?? ""));
    setBreakTableError("");
    setBreakTableOpen(true);
  }

  async function applyTableBreak(tableNumber) {
    try {
      const reassigned = breakTrackedPlayerTable(
        trackingRows,
        tableNumber,
        maxPerTable,
      );
      const reassignedById = new Map(
        reassigned.map((player) => [player.playerId, player]),
      );
      const buyins = tournament.buyins.map((buyin) => {
        const next = reassignedById.get(buyin.playerId);
        if (!next) return buyin;
        return {
          ...buyin,
          tableNumber: next.tableNumber,
          seatNumber: next.seatNumber,
          seatLocked: next.seatLocked,
        };
      });
      if (await controls.updateTournamentControls(tournament, { buyins })) {
        const movedPlayers = reassigned
          .filter((player) =>
            Number(player.tableNumber) !== Number(tableNumber)
          )
          .filter((player) => trackingRows.some((original) =>
            original.playerId === player.playerId &&
            Number(original.tableNumber) === Number(tableNumber)
          ))
          .sort((first, second) =>
            Number(first.tableNumber) - Number(second.tableNumber) ||
            Number(first.seatNumber) - Number(second.seatNumber)
          )
          .map(({ playerId, name, tableNumber, seatNumber }) => ({
            playerId,
            name,
            tableNumber,
            seatNumber,
          }));
        setBreakTableResults({
          title: `Table ${tableNumber} broken`,
          players: movedPlayers,
        });
        setBreakTableOpen(false);
        setBreakTableError("");
        return true;
      }
    } catch (error) {
      setBreakTableError(error instanceof Error ? error.message : String(error));
    }
    return false;
  }

  async function requestTableBreak(tableNumber, onSuccess) {
    const lockedPlayers = getLockedPlayersAtTable(trackingRows, tableNumber);
    const proceed = async () => {
      const saved = await applyTableBreak(tableNumber);
      if (saved) onSuccess?.();
      return saved;
    };
    if (lockedPlayers.length > 0) {
      const names = lockedPlayers.map((player) => player.name).join(", ");
      setLockedSeatConfirmation({
        title: "Unlock seats and break table?",
        message: `Table ${tableNumber} includes locked seats for ${names}. Unlock ${lockedPlayers.length === 1 ? "this seat" : "these seats"} and proceed?`,
        onConfirm: proceed,
      });
      return false;
    }
    return proceed();
  }

  async function breakTable(event) {
    event.preventDefault();
    await requestTableBreak(breakTableNumber);
  }

  async function toggleTrackedBustout(player) {
    let bustouts;
    let buyins = tournament.buyins;
    const timerState = {};
    if (player.bustout) {
      bustouts = tournament.bustouts.filter((entry) =>
        entry.playerId !== player.playerId
      );
    } else {
      const remainingPlayers = trackingRows.filter((item) => !item.bustout);
      const completesTournament = remainingPlayers.length === 2;
      const winner = completesTournament
        ? remainingPlayers.find((item) => item.playerId !== player.playerId)
        : null;
      bustouts = resizeBustouts(
        tournament,
        tournament.bustouts.length + (completesTournament ? 2 : 1),
        hostNow(),
      );
      if (completesTournament) {
        bustouts = bustouts.map((bustout) =>
          bustout.place === 2
            ? { ...bustout, playerId: player.playerId, name: player.name }
            : bustout.place === 1
              ? { ...bustout, playerId: winner.playerId, name: winner.name }
              : bustout
        );
      } else {
        bustouts[0] = {
          ...bustouts[0],
          playerId: player.playerId,
          name: player.name,
        };
      }
      buyins = tournament.buyins.map((entry) =>
        entry.playerId === player.playerId || entry.playerId === winner?.playerId
          ? { ...entry, seatLocked: false }
          : entry
      );
      Object.assign(timerState, getTournamentEndTimerState(
        tournament,
        bustouts.length,
        hostNow(),
      ) ?? {});
    }
    const saved = await controls.updateTournamentControls(tournament, {
      buyins,
      bustouts,
      ...timerState,
    });
    if (saved && !player.bustout) {
      const nextTournament = { ...tournament, buyins, bustouts };
      const imbalance = getTableImbalance(nextTournament, player.tableNumber);
      const breakInfo = getTableBreakInfo(nextTournament, maxPerTable);
      if (breakInfo.canBreak) {
        setBreakTableNumber(String(
          breakInfo.candidateTableNumbers[0] ?? breakInfo.tables[0]?.tableNumber ?? "",
        ));
        setTableImbalance({
          breakInfo,
          action: breakInfo.tables.length === 2 ? "final-table" : "break-table",
        });
      } else if (imbalance?.suggestedFromTableNumber != null) {
        const activePlayers = getTrackedPlayerRows(nextTournament)
          .filter((item) => !item.bustout);
        const sourcePlayers = activePlayers
          .filter((item) =>
            Number(item.tableNumber) === imbalance.suggestedFromTableNumber
          );
        setSuggestedMoveTableNumber(String(imbalance.suggestedFromTableNumber));
        setSuggestedMovePlayerId(sourcePlayers[0]?.playerId ?? "");
        const occupiedSeats = new Set(getTrackedPlayerRows(nextTournament)
          .filter((item) =>
            !item.bustout &&
            Number(item.tableNumber) === imbalance.targetTableNumber &&
            item.seatNumber != null
          )
          .map((item) => Number(item.seatNumber)));
        const vacantSeats = Array.from(
          { length: maxPerTable },
          (_, index) => index + 1,
        ).filter((seatNumber) => !occupiedSeats.has(seatNumber));
        setSuggestedMoveSeatNumber(String(vacantSeats[0] ?? ""));
        setTableImbalance({
          ...imbalance,
          action: "move-player",
          activePlayers,
          sourcePlayers,
          vacantSeats,
        });
      } else {
        setTableImbalance(null);
      }
    }
  }

  function openMovePlayerDialog(player) {
    setMoveTableNumber(String(Math.max(
      1,
      Math.min(
        Math.max(...moveTableNumbers),
        moveTableNumbers.includes(Number(player.tableNumber))
          ? Number(player.tableNumber)
          : moveTableNumbers[0] ?? 1,
      ),
    )));
    setMoveSeatNumber(String(Math.max(
      1,
      Math.min(maxPerTable, Number(player.seatNumber) || 1),
    )));
    setMovePlayer(player);
  }

  async function moveTrackedPlayer(tableNumber, seatNumber) {
    if (!movePlayer) return;
    const table = Number(tableNumber);
    const seat = Number(seatNumber);
    if (!moveTableNumbers.includes(table) ||
        !Number.isInteger(seat) || seat < 1 || seat > maxPerTable) {
      setPlayerError(`Choose an active table and seat 1-${maxPerTable}.`);
      return;
    }
    const occupyingPlayer = trackingRows.find((player) =>
      player.playerId !== movePlayer.playerId &&
      !player.bustout &&
      Number(player.tableNumber) === table &&
      Number(player.seatNumber) === seat
    );
    if (occupyingPlayer) {
      setPlayerError(`Table ${table}, seat ${seat} is occupied by ${occupyingPlayer.name}.`);
      return;
    }
    const proceed = async () => {
      const saved = await updateTrackedPlayer(movePlayer, {
        tableNumber: table,
        seatNumber: seat,
        ...(movePlayer.seatLocked ? { seatLocked: false } : {}),
      });
      if (saved) setMovePlayer(null);
      return saved;
    };
    if (movePlayer.seatLocked) {
      setLockedSeatConfirmation({
        title: "Unlock seat and move player?",
        message: `${movePlayer.name}'s seat is locked. Unlock it and move the player?`,
        onConfirm: proceed,
      });
      return;
    }
    await proceed();
  }

  async function removeTrackedPlayer(player) {
    const withoutPlayer = (entries) => (entries ?? []).filter(
      (entry) => entry.playerId !== player.playerId,
    );
    await controls.updateTournamentControls(tournament, {
      buyins: withoutPlayer(tournament.buyins),
      rebuys: withoutPlayer(tournament.rebuys),
      addons: withoutPlayer(tournament.addons),
      bounties: withoutPlayer(tournament.bounties),
      bustouts: withoutPlayer(tournament.bustouts),
    });
  }

  async function printReport(report) {
    setPrintError("");
    try {
      const params = new URLSearchParams({ tournament: tournament.id });
      if (report) params.set("report", report);
      await openTournamentPrintWindow(window, `/tournament-print.html?${params}`,
        () => controls.flushTournamentFieldUpdates({ checkQueuedResult: true }));
    } catch (error) {
      console.error("Could not open the tournament report.", error);
      setPrintError("Could not open the tournament report. Check your browser's pop-up settings and try again.");
    }
  }

  async function exportResults() {
    setPrintError("");
    try {
      if (!await controls.flushTournamentFieldUpdates({ checkQueuedResult: true })) {
        throw new Error("The latest tournament results were not saved.");
      }
      const { results } = createTournamentCsvExports(tournament);
      const filename = sanitizeTournamentCsvFilename(tournament.name);
      const url = URL.createObjectURL(new Blob([results], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${filename}-results.csv`;
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch (error) {
      console.error("Could not export tournament results.", error);
      setPrintError("Could not export tournament results. Please try again.");
    }
  }

  const editUrl = `/app?edit=${encodeURIComponent(tournamentId ?? tournament?.id ?? "")}`;

  async function goToEdit(event) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    try {
      if (await controls.flushTournamentFieldUpdates({ checkQueuedResult: true })) {
        window.location.assign(editUrl);
      }
    } catch (error) {
      console.error("Could not save tournament changes before leaving.", error);
      controls.setStorageError("Could not save tournament changes before leaving. Please try again.");
    }
  }

  return <main className="td-page">
    <dialog
      ref={lockedSeatConfirmationDialogRef}
      className="td-locked-seat-confirmation-dialog"
      aria-labelledby="td-locked-seat-confirmation-heading"
      onCancel={(event) => {
        event.preventDefault();
        setLockedSeatConfirmation(null);
      }}
    >
      <h2 id="td-locked-seat-confirmation-heading">
        {lockedSeatConfirmation?.title ?? "Locked seat"}
      </h2>
      <p>{lockedSeatConfirmation?.message ?? ""}</p>
      <div className="td-locked-seat-confirmation-actions">
        <button
          type="button"
          disabled={controls.saving}
          onClick={() => setLockedSeatConfirmation(null)}
        >No</button>
        <button
          type="button"
          disabled={controls.saving || !lockedSeatConfirmation}
          onClick={async () => {
            const action = lockedSeatConfirmation?.onConfirm;
            setLockedSeatConfirmation(null);
            if (action) await action();
          }}
        >Yes</button>
      </div>
    </dialog>
    <dialog
      ref={resumeTimerDialogRef}
      className="td-resume-timer-dialog"
      aria-labelledby="td-resume-timer-heading"
      onCancel={(event) => {
        event.preventDefault();
        setResumeTimerPromptOpen(false);
      }}
    >
      <h2 id="td-resume-timer-heading">Resume the timer?</h2>
      <p>The timer is still paused after the seating change.</p>
      <div className="td-break-table-results-actions">
        <button type="button" onClick={() => setResumeTimerPromptOpen(false)}>Keep paused</button>
        <button
          type="button"
          disabled={controls.saving}
          onClick={() => {
            timer.toggleTimer();
            setResumeTimerPromptOpen(false);
          }}
        >Resume timer</button>
      </div>
    </dialog>
    <dialog
      ref={breakTableResultsDialogRef}
      className="td-break-table-results-dialog"
      aria-labelledby="td-break-table-results-heading"
      onCancel={(event) => {
        event.preventDefault();
        setBreakTableResults(null);
      }}
    >
      {breakTableResults && <>
        <h2 id="td-break-table-results-heading">{breakTableResults.title}</h2>
        <p>New player assignments:</p>
        <table className="td-break-table-results-table">
          <thead><tr><th>Player</th><th>Table</th><th>Seat</th></tr></thead>
          <tbody>
            {breakTableResults.players.map((player) => <tr key={player.playerId}>
              <td>{player.name}</td>
              <td>{player.tableNumber}</td>
              <td>{player.seatNumber}</td>
            </tr>)}
          </tbody>
        </table>
        <div className="td-break-table-results-actions">
          <button
            type="button"
            disabled={controls.saving}
            onClick={timer.toggleTimer}
          >{tournament?.timerIsRunning ? "Pause timer" : "Resume timer"}</button>
          <button
            type="button"
            onClick={() => {
              setBreakTableResults(null);
              if (!tournament?.timerIsRunning) setResumeTimerPromptOpen(true);
            }}
            autoFocus
          >OK</button>
        </div>
      </>}
    </dialog>
    <dialog
      ref={breakTableDialogRef}
      className="td-break-table-dialog"
      aria-labelledby="td-break-table-heading"
      onCancel={(event) => {
        event.preventDefault();
        setBreakTableOpen(false);
      }}
    >
      <form onSubmit={breakTable}>
        <h2 id="td-break-table-heading">Break a table</h2>
        <p>Select a table to redistribute its active players to the other tables.</p>
        {tableBreakInfo?.canBreak && tableBreakInfo.tables.length === 2 && <p>
          Since only two tables remain, use <strong>Generate random seating</strong> instead to
          assign every final-table seat randomly.
        </p>}
        <button
          type="button"
          disabled={controls.saving || !tournament?.timerIsRunning}
          onClick={timer.toggleTimer}
        >{tournament?.timerIsRunning ? "Pause timer" : "Timer paused"}</button>
        {tableBreakInfo?.candidateTableNumbers.length > 0 && <p>
          Suggested: {tableBreakInfo.candidateTableNumbers
            .map((number) => `Table ${number}`)
            .join(", ")} ({tableBreakInfo.tables.find((table) =>
              table.tableNumber === tableBreakInfo.candidateTableNumbers[0]
            )?.count} players each).
        </p>}
        <label>
          Table to break
          <select
            value={breakTableNumber}
            disabled={controls.saving}
            onChange={(event) => {
              setBreakTableNumber(event.target.value);
              setBreakTableError("");
            }}
          >
            {tableBreakInfo?.tables.map((table) => <option key={table.tableNumber} value={table.tableNumber}>
              Table {table.tableNumber} ({table.count} players)
              {tableBreakInfo.candidateTableNumbers.includes(table.tableNumber) ? " — suggested" : ""}
            </option>)}
          </select>
        </label>
        {breakTableError && <p className="td-error" role="alert">{breakTableError}</p>}
        <div className="td-break-table-actions">
          <button type="button" onClick={() => setBreakTableOpen(false)}>Cancel</button>
          <button type="submit" disabled={controls.saving || !breakTableNumber}>Break Table {breakTableNumber}</button>
        </div>
      </form>
    </dialog>
    <dialog
      ref={movePlayerDialogRef}
      className="td-move-player-dialog"
      aria-labelledby="td-move-player-heading"
      onCancel={(event) => {
        event.preventDefault();
        setMovePlayer(null);
      }}
    >
      {movePlayer && <>
        <h2 id="td-move-player-heading">Move {movePlayer.name}</h2>
        {!mostRecentlyVacatedSeat && <p>No vacated seat is currently available.</p>}
        <form onSubmit={(event) => {
          event.preventDefault();
          moveTrackedPlayer(moveTableNumber, moveSeatNumber);
        }}>
          <label>
            Table
            <MovePositionSpinner
              label={`Table for ${movePlayer.name}`}
              value={moveTableNumber}
              max={Math.max(...moveTableNumbers, 1)}
              values={moveTableNumbers}
              disabled={controls.saving}
              onChange={setMoveTableNumber}
            />
          </label>
          <label>
            Seat
            <MovePositionSpinner
              label={`Seat for ${movePlayer.name}`}
              value={moveSeatNumber}
              max={maxPerTable}
              disabled={controls.saving}
              onChange={setMoveSeatNumber}
            />
          </label>
          <button type="submit" disabled={controls.saving}>Assign seat manually</button>
        </form>
        {playerError && <p className="td-error" role="alert">{playerError}</p>}
        <div className="td-move-player-actions">
          <button type="button" onClick={() => setMovePlayer(null)}>Cancel</button>
          {mostRecentlyVacatedSeat && <button
            type="button"
            disabled={controls.saving}
            onClick={() => {
              moveTrackedPlayer(
                mostRecentlyVacatedSeat.tableNumber,
                mostRecentlyVacatedSeat.seatNumber,
              );
            }}
          >
            Move to Table {mostRecentlyVacatedSeat.tableNumber}, Seat {mostRecentlyVacatedSeat.seatNumber}
          </button>}
        </div>
      </>}
    </dialog>
    <dialog
      ref={tableImbalanceDialogRef}
      className="td-table-imbalance-dialog"
      aria-labelledby="td-table-imbalance-heading"
      onCancel={(event) => {
        event.preventDefault();
        setTableImbalance(null);
      }}
    >
      {tableImbalance && <>
        <h2 id="td-table-imbalance-heading">
          {tableImbalance.action === "final-table"
            ? "Seat the final table"
            : tableImbalance.action === "break-table"
              ? "Break a table"
              : "Rebalance players"}
        </h2>
        {tableImbalance.action === "final-table" && <>
          <p>All remaining players fit at one table.</p>
          <p>Assign every final-table seat randomly.</p>
        </>}
        {tableImbalance.action === "break-table" && <>
          <p>A table can now be broken down.</p>
          <p>
            Suggested: Table {tableImbalance.breakInfo.candidateTableNumbers[0]} has the
            fewest players.
          </p>
          <label className="td-imbalance-break-select">
            Table to break
            <select
              value={breakTableNumber}
              onChange={(event) => setBreakTableNumber(event.target.value)}
            >
              {tableImbalance.breakInfo.tables.map((table) =>
                <option key={table.tableNumber} value={table.tableNumber}>
                  Table {table.tableNumber} ({table.count} players)
                </option>
              )}
            </select>
          </label>
        </>}
        {tableImbalance.action === "move-player" && <>
          <p>Tables are unbalanced.</p>
          <p>Suggestion: move a player between tables.</p>
          <p>From Table {tableImbalance.suggestedFromTableNumber} to Table {tableImbalance.targetTableNumber}.</p>
          <p>
            Select the player in the next big-blind position, as directed by the 2026
            Tournament Directors Association rules.
          </p>
          <label className="td-imbalance-break-select">
            Donor table
            <select
              value={suggestedMoveTableNumber}
              onChange={(event) => {
                const tableNumber = event.target.value;
                const sourcePlayers = tableImbalance.activePlayers.filter((player) =>
                  Number(player.tableNumber) === Number(tableNumber)
                );
                setSuggestedMoveTableNumber(tableNumber);
                setSuggestedMovePlayerId(sourcePlayers[0]?.playerId ?? "");
                setTableImbalance((current) => current
                  ? { ...current, sourcePlayers }
                  : current);
              }}
            >
              {[...new Set(tableImbalance.activePlayers
                .map((player) => Number(player.tableNumber))
                .filter(Number.isInteger)
              )].sort((first, second) => first - second).map((tableNumber) =>
                <option key={tableNumber} value={tableNumber}>
                  Table {tableNumber} ({tableImbalance.activePlayers.filter((player) =>
                    Number(player.tableNumber) === tableNumber
                  ).length} players)
                </option>
              )}
            </select>
          </label>
          <label className="td-imbalance-break-select">
            Player to move
            <select
              value={suggestedMovePlayerId}
              onChange={(event) => setSuggestedMovePlayerId(event.target.value)}
            >
              {tableImbalance.sourcePlayers.map((player) =>
                <option key={player.playerId} value={player.playerId}>{player.name}</option>
              )}
            </select>
          </label>
          <p>
            Move that player to the worst available position at the destination table,
            excluding the small blind.
          </p>
        </>}
        {tableImbalance.action === "move-player" && <label className="td-imbalance-break-select">
          Destination seat
          <select
            value={suggestedMoveSeatNumber}
            onChange={(event) => setSuggestedMoveSeatNumber(event.target.value)}
          >
            {tableImbalance.vacantSeats.map((seatNumber) =>
              <option key={seatNumber} value={seatNumber}>
                Seat {seatNumber}
              </option>
            )}
          </select>
        </label>}
        <div className="td-table-imbalance-actions">
          <button
            type="button"
            disabled={controls.saving}
            onClick={timer.toggleTimer}
          >{tournament?.timerIsRunning ? "Pause timer" : "Resume timer"}</button>
          <button type="button" onClick={() => setTableImbalance(null)}>Dismiss</button>
          <button
            type="button"
            disabled={controls.saving}
            onClick={async () => {
              if (tableImbalance.action === "final-table") {
                await requestRandomPlayerSeating((seated) => {
                  setBreakTableResults({
                    title: "Final table seated",
                    players: seated
                      .sort((first, second) =>
                        first.tableNumber - second.tableNumber ||
                        first.seatNumber - second.seatNumber
                      )
                      .map(({ playerId, name, tableNumber, seatNumber }) => ({
                        playerId, name, tableNumber, seatNumber,
                      })),
                  });
                  setTableImbalance(null);
                });
                return;
              } else if (tableImbalance.action === "break-table") {
                await requestTableBreak(
                  breakTableNumber,
                  () => setTableImbalance(null),
                );
                return;
              } else {
                const player = tableImbalance.sourcePlayers.find((item) =>
                  item.playerId === suggestedMovePlayerId
                );
                if (!player) return;
                const proceed = async () => {
                  if (!await updateTrackedPlayer(player, {
                    tableNumber: tableImbalance.targetTableNumber,
                    seatNumber: Number(suggestedMoveSeatNumber),
                    ...(player.seatLocked ? { seatLocked: false } : {}),
                  })) return;
                  setBreakTableResults({
                    title: "Player moved",
                    players: [{
                      playerId: player.playerId,
                      name: player.name,
                      tableNumber: tableImbalance.targetTableNumber,
                      seatNumber: Number(suggestedMoveSeatNumber),
                    }],
                  });
                  setTableImbalance(null);
                };
                if (player.seatLocked) {
                  setLockedSeatConfirmation({
                    title: "Unlock seat and move player?",
                    message: `${player.name}'s seat is locked. Unlock it and move the player?`,
                    onConfirm: proceed,
                  });
                  return;
                }
                await proceed();
                return;
              }
              setTableImbalance(null);
            }}
          >
            {tableImbalance.action === "final-table"
              ? "Seat final table"
              : tableImbalance.action === "break-table"
                ? "Break table"
                : "OK"}
          </button>
        </div>
        {playerError && <p className="td-error" role="alert">{playerError}</p>}
      </>}
    </dialog>
    <MysteryBountyDialog notifications={controls.payoutNotifications}
      onDismiss={controls.dismissPayoutNotification} />
    <header>
      <div className="td-brand">
        <img
          className="td-brand-icon"
          src="/logo.png"
          alt="DinkyDonk logo"
        />
        <h1>Tournament Director</h1>
      </div>
      <div className="td-header-actions">
        <a className="td-home-button" href={editUrl} aria-label="Edit tournament" title="Edit tournament" onClick={goToEdit}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d="M4 20l4-.8L20 7.2 16.8 4 4.8 16zM14.8 6l3.2 3.2" />
          </svg>
        </a>
        {tournament && <button type="button" disabled={controls.saving || Boolean(controls.storageError)}
          onClick={() => printReport(null)}>Print Structure</button>}
        {tournament && <button
          type="button"
          disabled={controls.saving || Boolean(controls.storageError) || summary.remainingPlayers === 0 ||
            trackingRows.some((player) => !player.bustout &&
              (player.tableNumber == null || player.seatNumber == null))}
          onClick={() => printReport("seating")}
        >Print seating chart</button>}
        {tournament && <button type="button" disabled={controls.saving || Boolean(controls.storageError)} onClick={() => printReport("summary")}>Print summary</button>}
        {tournament && <button
          type="button"
          disabled={controls.saving || Boolean(controls.storageError)}
          onClick={exportResults}
          title="Exports the tournament results to a CSV file"
        >Export results</button>}
        {(tournamentId ?? tournament?.id) && <a className="td-timer-link" href={getTournamentPageUrl("", tournamentId ?? tournament?.id)} target={getTimerWindowName(tournamentId ?? tournament?.id)}><span className="td-timer-button"><TimerIcon name="timer" /></span></a>}
        {directorUrl ? (
          <a className="td-share" href={directorUrl} aria-label={`Open tournament director on mobile at ${directorUrl}`}>
            <QRCodeSVG value={directorUrl} size={112} marginSize={4} aria-hidden="true" />
            <span>Open on Mobile</span>
          </a>
        ) : (
          <p className="td-share-warning">Open using a network address to share on mobile.</p>
        )}
      </div>
    </header>
    {printError && <p className="td-error" role="alert">{printError}</p>}
    {controls.mysteryBountyError && <div className="td-error">
      <p role="alert">
        {controls.mysteryBountyError} Adjust the bounty cost or mystery-bounty
        minimum/maximum in the tournament editor, save, then retry.
      </p>
      <button
        type="button"
        disabled={controls.saving}
        onClick={() => controls.retryMysteryBounties(tournament)}
      >Retry mystery bounty calculation</button>
    </div>}
    {controls.mysteryBountyNotice && <div className="td-notice" role="status">
      <p>{controls.mysteryBountyNotice}</p>
      <button type="button" onClick={() => controls.dismissMysteryBountyNotice(tournament)}>Dismiss</button>
    </div>}
    {controls.storageError && <div>
      <p className="td-error" role="alert">{controls.storageError}</p>
      <button type="button" disabled={controls.saving} onClick={async () => {
        controls.clearTournamentFieldEdits();
        try {
          await controls.loadTournaments();
          controls.setStorageError("");
        } catch (error) {
          console.error("Could not reload tournament.", error);
        }
      }}>Reload latest tournament</button>
    </div>}
    {controls.connectionNotice && <div className="td-notice" role="status">
      <p>{controls.connectionNotice}</p>
      <button type="button" onClick={() => controls.setConnectionNotice("")}>Dismiss</button>
    </div>}
    {controls.loadingTournaments && <p>Connecting to the desktop app...</p>}
    {!controls.loadingTournaments && !tournament && <p>
      {tournamentId === null
        ? "No active tournament. Select one in the desktop app."
        : "Tournament not found. It may have been deleted."}{" "}
      <a href="/app">Go to home page</a>
    </p>}
    {tournament && <>
      <h2 title={tournament.name}>{tournament.name}</h2>
      <div className="td-sections">
      <section className="td-card td-timer" {...sectionProps("timer")}>
        <h3><span>Timer <span className="td-heading-summary">{formatClock(timer.currentLevel?.remainingMs ?? 0)} · {timer.currentLevel ? (timer.currentLevel.level.isBreak ? "Break" : `Level ${currentBlindLevel} · ${formatBlinds(
          timer.currentLevel.level.smallBlind, timer.currentLevel.level.bigBlind, timer.currentLevel.level.ante,
        )}`) : "No timed levels"}</span></span><span className="td-heading-actions"><button className="td-reset-button" type="button" disabled={controls.saving} onClick={timer.resetTimer} aria-label="Reset timer" title="Reset timer"><TimerIcon name="reset" /></button>{collapseButton("timer")}</span></h3>
        {expandedSection === "timer" && <div className="td-timer-row">
        <div className="td-transport">
          <button type="button" disabled={controls.saving} onClick={timer.jumpToPreviousLevel} aria-label="Rewind to previous level" title="Rewind to previous level">
            <TimerIcon name="previous" />
          </button>
          <button type="button" disabled={controls.saving} onClick={timer.restartCurrentLevel} aria-label="Reset this level" title="Reset this level">
            <TimerIcon name="rewind" />
          </button>
          <button className="td-transport-toggle" type="button" disabled={controls.saving} onClick={timer.toggleTimer}
            aria-label={tournament.timerIsRunning ? "Pause timer" : "Play timer"}
            title={tournament.timerIsRunning ? "Pause timer" : "Play timer"}>
            <TimerIcon name={tournament.timerIsRunning ? "pause" : "play"} />
          </button>
          <button type="button" disabled={controls.saving} onClick={timer.jumpToNextLevel} aria-label="Jump to next level" title="Jump to next level">
            <TimerIcon name="next" />
          </button>
        </div>
        </div>}
      </section>
        {/* Entries are managed through the Players card.
        <section className="td-card" {...sectionProps("entries")}>
          <h3><span>Entries <span className="td-heading-summary">{snapshot.buyinCount.toLocaleString()} starting · {formatCurrency(summary.totalPrizePool)} prize pool</span></span><span className="td-heading-actions"><button className="td-reset-button" type="button" disabled={controls.saving} onClick={() => controls.resetEntryCounts(tournament)} aria-label="Reset entries" title="Reset entries"><TimerIcon name="reset" /></button>{collapseButton("entries")}</span></h3>
          {expandedSection === "entries" && <div className="td-card-content td-scroll" tabIndex={0} role="region" aria-label="Entries details">
            <p className="td-readonly-note">Entry totals are read-only; use Player Tracking to add and manage entries.</p>
            <table className="td-entries-table"><thead><tr><th>Type</th><th>Count</th><th className="td-number">Chips</th><th className="td-number">Prize pool</th></tr></thead>
            <tbody>{entries.map((entry) => {
              const amounts = getEntryContributions(entry.count, entry.cost, entry.chips);
              return <tr key={entry.field}><th>{entry.label}</th>              <td>{field(entry.field, entry.count, { label: `${entry.label} count`, max: MAX_PARTICIPANT_COUNT, spinner: true, spinnerOnly: entry.field === "buyinCount", disabled: true })}</td>
                <td className="td-number" data-label="Chips">{amounts.chipsInPlay.toLocaleString()}</td><td className="td-number" data-label="Prize pool">{formatCurrency(amounts.contribution)}</td></tr>;
            })}
            <tr><th>Other</th><td>—</td><td className="td-number" data-label="Chips">{field("otherChipstack", tournament.otherChipstack, { label: "Other chips", step: "any", disabled: true })}</td>
              <td className="td-number" data-label="Prize pool">{field("otherPrizePool", tournament.otherPrizePool, { label: "Other prize pool", step: "any", disabled: true })}</td></tr></tbody>
            <tfoot><tr><th colSpan="2">Main prize pool</th><td className="td-number" data-label="Chips">{summary.totalChipsInPlay.toLocaleString()}</td><td className="td-number" data-label="Prize pool">{formatCurrency(summary.totalPrizePool)}</td></tr>
              {tournament.bountiesEnabled && <tr className="td-bounty-spacer" aria-hidden="true"><td colSpan="4" /></tr>}
              {tournament.bountiesEnabled && <tr className="td-bounty-row"><th>Bounties</th><td>
                {tournament.bountyMandatory ? snapshot.buyinCount : field("bountyCount", snapshot.bountyCount, {
                  label: "Bounties count", max: MAX_PARTICIPANT_COUNT, spinner: true, disabled: true,
                })}
              </td><td className="td-number" data-label="Chips">—</td><td className="td-number" data-label="Bounty prize pool">{formatCurrency(summary.bountyPrizePool)}</td></tr>}
              {tournament.bountiesEnabled && <tr><th colSpan="3">Bounty prize pool</th><td className="td-number">{formatCurrency(summary.bountyPrizePool)}</td></tr>}
            </tfoot>
          </table></div>}
        </section>
        */}
        <section className="td-card" {...sectionProps("player tracking")}>
          <h3><span>Players <span className="td-heading-summary">
            {snapshot.buyinCount.toLocaleString()} starting · {summary.remainingPlayers.toLocaleString()} remaining · {snapshot.bustoutCount.toLocaleString()} busted · {formatCurrency(summary.totalPrizePool)} prize pool
            {tournament.bountiesEnabled && <> · {formatCurrency(summary.bountyPrizePool)} bounty pool</>}
          </span></span><span className="td-heading-actions">
            <button
              className="td-reset-button"
              type="button"
              disabled={controls.saving}
              onClick={() => controls.resetEntryCounts(tournament)}
              aria-label="Reset player tracking"
              title="Reset player tracking"
            ><TimerIcon name="reset" /></button>
            {collapseButton("player tracking")}
          </span></h3>
          {expandedSection === "player tracking" && <div className="td-card-content td-scroll" tabIndex={0} role="region" aria-label="Player tracking details">
            <form className="td-player-add-form" onSubmit={addTrackedPlayer}>
              <label>
                Player name(s)
                <input
                  ref={newPlayerInputRef}
                  type="text"
                  placeholder="Player name; another player"
                  title="Multiple names can be entered, separated by semicolons. To add n un-named players all at once, enter n-1 semicolons or +n."
                  value={newPlayerName}
                  disabled={controls.saving}
                  onChange={(event) => setNewPlayerName(event.target.value)}
                />
              </label>
              <button type="submit" disabled={controls.saving}>Add player(s)</button>
            </form>
            <div className="td-player-seating-controls">
              <div className="td-max-players">
                <span>Players per table</span>
                {field("maxPlayersPerTable", maxPerTable, {
                  label: "Maximum players per table",
                  spinner: true,
                })}
              </div>
              <button
                type="button"
                className="td-random-seating"
                disabled={controls.saving || trackingRows.length === 0}
                onClick={generateRandomPlayerSeating}
              >Generate random seating</button>
              <button
                type="button"
                disabled={controls.saving || !tableBreakInfo?.canBreak}
                onClick={openBreakTableDialog}
              >Break a table</button>
              <button
                type="button"
                disabled={controls.saving ||
                  !trackingRows.some((player) =>
                    player.tableNumber != null ||
                    player.seatNumber != null ||
                    player.seatLocked
                  )}
                onClick={clearPlayerSeating}
              >Clear seating assignments</button>
            </div>
            {playerError && <p className="td-error" role="alert">{playerError}</p>}
            <div className="td-player-sort-controls" role="group" aria-label="Sort players">
              <span>Sort by</span>
              <button
                type="button"
                aria-pressed={playerSortMode === "entry"}
                onClick={() => setPlayerSortMode("entry")}
              >Entry order</button>
              <button
                type="button"
                aria-pressed={playerSortMode === "name"}
                onClick={() => setPlayerSortMode("name")}
              >Name</button>
              <button
                type="button"
                aria-pressed={playerSortMode === "table"}
                onClick={() => setPlayerSortMode("table")}
              >Table</button>
            </div>
            <table className="td-player-table">
              <thead><tr>
                <th>Player Name</th>
                <th>Bustout</th>
                <th>Buy-in</th>
                {trackedEntryTypes.map((type) =>
                  <th className="td-player-entry-column" key={type.key}>{type.label}</th>
                )}
                {playerSortMode !== "table" &&
                  <th className="td-player-position-column">Table</th>}
                <th className="td-player-position-column">Seat</th>
                <th className="td-player-move-column">Move</th>
                <th className="td-player-lock-column">Lock</th>
                <th className="td-number">Chips</th>
                <th className="td-number td-player-prize-pool-column">Prize pool</th>
                <th className="td-number td-player-bounty-pool-column">Bounty pool</th>
                <th className="td-player-remove-column" aria-label="Remove player"></th>
              </tr></thead>
              <tbody>
                {playerDisplayRows.map((player, index) => {
                  const previousPlayer = playerDisplayRows[index - 1];
                  const playerGroup = player.bustout
                    ? "busted"
                    : playerSortMode !== "table"
                      ? "active"
                    : player.tableNumber != null && player.seatNumber != null
                      ? `table:${player.tableNumber}`
                      : "unassigned";
                  const previousGroup = !previousPlayer
                    ? null
                    : previousPlayer.bustout
                      ? "busted"
                      : playerSortMode !== "table"
                        ? "active"
                      : previousPlayer.tableNumber != null && previousPlayer.seatNumber != null
                        ? `table:${previousPlayer.tableNumber}`
                        : "unassigned";
                  const startsGroup = playerGroup !== previousGroup;
                  const groupMembers = playerDisplayRows.filter((row) => {
                    if (playerSortMode !== "table") {
                      return Boolean(row.bustout) === Boolean(player.bustout) && !row.vacant;
                    }
                    const rowGroup = row.bustout
                      ? "busted"
                      : row.tableNumber != null && row.seatNumber != null
                        ? `table:${row.tableNumber}`
                        : "unassigned";
                    return rowGroup === playerGroup && !row.vacant;
                  });
                  const groupHeading = player.bustout
                    ? `Busted players (${groupMembers.length})`
                    : playerSortMode !== "table"
                      ? `Active players (${groupMembers.length})`
                    : playerGroup === "unassigned"
                      ? `Unassigned players (${groupMembers.length})`
                      : `Table ${player.tableNumber} (${groupMembers.length} occupied, ${maxPerTable - groupMembers.length} empty)`;
                  if (player.vacant) {
                    return <Fragment key={player.playerId}>
                      {startsGroup && <tr className="td-player-group-heading">
                        <th colSpan={10 + trackedEntryTypes.length +
                          (playerSortMode === "table" ? 0 : 1)}>{groupHeading}</th>
                      </tr>}
                      <tr className="td-player-vacant td-player-seat-row">
                        <td></td>
                        <td></td>
                        {trackedEntryTypes.map((type) =>
                          <td key={type.key}></td>
                        )}
                        {playerSortMode !== "table" && <td>{player.tableNumber}</td>}
                        <td className="td-player-seat-cell td-player-position-value">{player.seatNumber}</td>
                        <td colSpan={playerSortMode === "table" ? 7 : 7}></td>
                      </tr>
                    </Fragment>;
                  }
                  const playerEntries = {
                    rebuys: entriesForPlayer(tournament.rebuys, player.playerId).length,
                    addons: entriesForPlayer(tournament.addons, player.playerId).length,
                    bounties: tournament.bountyMandatory ? 1 : entriesForPlayer(tournament.bounties, player.playerId).length,
                  };
                  const chips = Number(tournament.startingChipstack ?? 0) +
                    playerEntries.rebuys * Number(tournament.rebuyChipstack ?? 0) +
                    playerEntries.addons * Number(tournament.addonChipstack ?? 0);
                  const prizePool = Number(tournament.buyinCost ?? 0) +
                    playerEntries.rebuys * Number(tournament.rebuyCost ?? 0) +
                    playerEntries.addons * Number(tournament.addonCost ?? 0);
                  const bountyPrizePool = tournament.bountiesEnabled
                    ? playerEntries.bounties * Number(tournament.bountyCost ?? 0)
                    : 0;
                  return <Fragment key={player.playerId}>
                    {startsGroup && <tr className="td-player-group-heading">
                      <th colSpan={10 + trackedEntryTypes.length +
                        (playerSortMode === "table" ? 0 : 1)}>{groupHeading}</th>
                    </tr>}
                    <tr className={[
                      player.bustout ? "td-player-busted" : "",
                      !player.bustout && player.tableNumber != null && player.seatNumber != null
                        ? "td-player-seat-row"
                        : "",
                    ].filter(Boolean).join(" ") || undefined}>
                    <td><EditablePlayerText
                      label={`Name for ${player.name}`}
                      value={player.name}
                      disabled={controls.saving}
                      onCommit={(name) => updateTrackedPlayer(player, { name })}
                    /></td>
                    <td><button
                      type="button"
                      className="td-player-bustout"
                      disabled={controls.saving || Boolean(controls.mysteryBountyError)}
                      title={controls.mysteryBountyError
                        ? "Fix the mystery bounty configuration before recording another bustout."
                        : undefined}
                      onClick={() => toggleTrackedBustout(player)}
                    >{player.bustout ? "Restore" : "Bust"}</button></td>
                    <td className="td-number">1</td>
                    {trackedEntryTypes.map((type) => <td className="td-number td-player-entry-column" key={type.key}>
                      {type.mandatory ? 1 : <input
                        type="number"
                        min="0"
                        max={MAX_PARTICIPANT_COUNT}
                        step="1"
                        aria-label={`${type.label} for ${player.name}`}
                        defaultValue={playerEntries[type.key]}
                        disabled={controls.saving}
                        key={`${player.name}:${type.key}:${playerEntries[type.key]}`}
                        onBlur={(event) => updateTrackedEntry(player, type.key, event.target.value)}
                      />}
                    </td>)}
                    {playerSortMode !== "table" &&
                      <td className="td-player-position-value">{player.bustout ? null : player.tableNumber ?? "—"}</td>}
                    <td className="td-player-seat-cell td-player-position-value">
                      {player.bustout ? null : player.seatNumber ?? "—"}
                    </td>
                    <td className="td-player-finish-place">{player.bustout
                      ? formatOrdinal(player.bustout.place)
                      : <button
                      type="button"
                      className="td-player-move"
                      disabled={controls.saving}
                      onClick={() => {
                        setPlayerError("");
                        openMovePlayerDialog(player);
                      }}
                    >Move</button>}</td>
                    <td className="td-player-lock-cell">{player.bustout ? null : <button
                      type="button"
                      className={`td-player-lock${player.seatLocked ? " active" : ""}`}
                      disabled={controls.saving}
                      aria-label={`${player.seatLocked ? "Unlock" : "Lock"} seat for ${player.name}`}
                      aria-pressed={player.seatLocked}
                      title={player.seatLocked ? "Unlock seat" : "Lock seat"}
                      onClick={() => updateTrackedPlayer(player, { seatLocked: !player.seatLocked })}
                    >{player.seatLocked ? "🔒" : "🔓"}</button>}</td>
                    <td className="td-number" data-label="Chips">{chips.toLocaleString()}</td>
                    <td className="td-number td-player-prize-pool-column" data-label="Prize pool">{formatCurrency(prizePool)}</td>
                    <td className="td-number td-player-bounty-pool-column" data-label="Bounty pool">{formatCurrency(bountyPrizePool)}</td>
                    <td><button
                      type="button"
                      className="td-player-remove"
                      disabled={controls.saving}
                      aria-label={`Remove ${player.name}`}
                      title={`Remove ${player.name}`}
                      onClick={() => removeTrackedPlayer(player)}
                    >×</button></td>
                    </tr>
                  </Fragment>;
                })}
                {trackingRows.length === 0 && <tr><td className="td-player-empty" colSpan={10 + trackedEntryTypes.length +
                  (playerSortMode === "table" ? 0 : 1)}>No named players entered.</td></tr>}
              </tbody>
              {trackingRows.length > 0 && <tfoot><tr className="td-player-totals">
                <th>Totals</th>
                <td>{trackingRows.filter((player) => player.bustout).length.toLocaleString()}</td>
                <td className="td-number">{trackingRows.length.toLocaleString()}</td>
                {trackedEntryTypes.map((type) => <td className="td-number" key={type.key}>
                  {type.mandatory
                    ? trackingRows.length.toLocaleString()
                    : trackingRows.reduce((total, player) =>
                        total + entriesForPlayer(tournament[type.key], player.playerId).length, 0
                      ).toLocaleString()
                  }
                </td>)}
                {playerSortMode !== "table" && <td>—</td>}
                <td>—</td>
                <td>—</td>
                <td>—</td>
                <td className="td-number">
                  {trackingRows.reduce((total, player) =>
                    total + Number(tournament.startingChipstack ?? 0) +
                    player.rebuyCount * Number(tournament.rebuyChipstack ?? 0) +
                    player.addonCount * Number(tournament.addonChipstack ?? 0),
                  0).toLocaleString()}
                </td>
                <td className="td-number">{formatCurrency(trackingRows.reduce((total, player) =>
                  total + Number(tournament.buyinCost ?? 0) +
                  player.rebuyCount * Number(tournament.rebuyCost ?? 0) +
                  player.addonCount * Number(tournament.addonCost ?? 0),
                0))}</td>
                <td className="td-number">{formatCurrency(trackingRows.reduce((total, player) =>
                  total + (tournament.bountiesEnabled
                    ? (tournament.bountyMandatory ? 1 : player.bountyCount) * Number(tournament.bountyCost ?? 0)
                    : 0),
                0))}</td>
                <td>—</td>
              </tr></tfoot>}
            </table>
          </div>}
        </section>
        {/* Bustouts are managed through the Players card.
        <section className="td-card" {...sectionProps("bustouts")}>
          <h3><span>Bustouts <span className="td-heading-summary">{snapshot.bustoutCount.toLocaleString()} total</span></span><span className="td-heading-actions"><button className="td-reset-button" type="button" disabled={controls.saving} onClick={() => controls.resetBustoutCount(tournament)} aria-label="Reset bustouts" title="Reset bustouts"><TimerIcon name="reset" /></button>{collapseButton("bustouts")}</span></h3>
          {expandedSection === "bustouts" && <div className="td-card-content" tabIndex={0} role="region" aria-label="Bustouts details">
            <div>Busted {field("bustoutCount", snapshot.bustoutCount, { label: "Bustouts count", max: Math.min(MAX_PARTICIPANT_COUNT, snapshot.buyinCount), spinner: true, spinnerOnly: true, disabled: true })}</div>
            <p>Remaining: {summary.remainingPlayers.toLocaleString()}</p><p>Average chipstack: {summary.averageChipstack.toLocaleString()}</p>
          </div>}
        </section>
        */}
        <section className="td-card" {...sectionProps("payouts")}>
          <h3><span>Payouts <span className="td-heading-summary">{formatCurrency(payoutTotal)} total</span></span><span className="td-heading-actions"><button className="td-reset-button" type="button" disabled={controls.saving || !tournament.allowPayoutOverride} onClick={() => { setRoundingDraft(null); controls.resetPayouts(tournament); }} aria-label="Reset payouts" title="Reset payouts"><TimerIcon name="reset" /></button>{collapseButton("payouts")}</span></h3>
          {expandedSection === "payouts" && <div className="td-card-content" tabIndex={0} role="region" aria-label="Payouts details">
            <div>Players paid {field("payoutPlaces", tournament.payoutPlaces || summary.defaultPayoutPlaces, {
              label: "Number of players paid", max: 1000, disabled: !tournament.allowPayoutOverride, spinner: true,
            })}</div>
            <form className="td-payout-rounding" onSubmit={(event) => {
              event.preventDefault();
              const draft = roundingDraft?.id === tournament.id ? roundingDraft : null;
              controls.updateTournamentField(tournament.id, "payoutRoundTo",
                draft?.value ?? String(tournament.payoutRoundTo ?? ""), undefined, undefined, undefined,
                draft?.expected ?? tournament);
              controls.flushTournamentFieldUpdates();
              setRoundingDraft(null);
            }}>
              <label>Round values to{" "}
                <input type="number" min="0.01" step="0.01"
                  value={roundingDraft?.id === tournament.id ? roundingDraft.value : (tournament.payoutRoundTo ?? "")}
                  placeholder="Automatic" disabled={controls.saving || !tournament.allowPayoutOverride}
                  onChange={(event) => {
                    const value = event.target.value;
                    setRoundingDraft((current) => ({
                      id: tournament.id, value,
                      expected: current?.id === tournament.id ? current.expected : tournament,
                    }));
                  }} />
              </label>
              <button type="submit" disabled={controls.saving || !tournament.allowPayoutOverride}>Apply</button>
              <small>Leave blank for automatic rounding. Applies to calculated payouts; manual payouts are unchanged. Any remainder goes to first place.</small>
            </form>
            <table className="td-payout-table"><thead><tr><th>Place</th><th>Player</th><th className="td-number">Payout</th></tr></thead>
              <tbody>{summary.payouts.map((payout, index) => <tr key={index}><th>{index + 1}</th>
                <td className="td-payout-player">{payoutPlayerNames.get(index + 1) ?? ""}</td>
                <td className="td-number">{field("payout", payout, {
                label: `Payout for place ${index + 1}`, step: "any", index,
                payoutPlaces: summary.effectivePayoutPlaces, calculatedPayouts: summary.payouts,
                disabled: !tournament.allowPayoutOverride,
              })}</td></tr>)}</tbody></table>
            <p className="td-payout-total">Total: {formatCurrency(payoutTotal)}
              {payoutsMatchPrizePool && <span className="td-payout-match" role="img" aria-label="Payouts match the prize pool" title="Payouts match the prize pool">✓</span>}
            </p>
          </div>}
        </section>
        {tournament.bountiesEnabled && tournament.mysteryBountyEnabled && <section className="td-card" {...sectionProps("mystery bounties")}>
          <h3><span>Mystery bounties <span className="td-heading-summary">{formatCurrency(summary.bountyPrizePool)} pool · {formatCurrency(remainingMysteryBountyPool)} remaining</span></span><span className="td-heading-actions">{collapseButton("mystery bounties")}</span></h3>
          {expandedSection === "mystery bounties" && <div className="td-card-content" tabIndex={0} role="region" aria-label="Revealed mystery bounties">
            {mysteryBountyStatus && <p className="td-mystery-bounty-status" role="status">{mysteryBountyStatus}</p>}
            {revealedMysteryBounties.length > 0 ? <table className="td-mystery-bounty-table">
              <thead><tr><th>Place knocked out</th><th className="td-number">Bounty</th></tr></thead>
              <tbody>{revealedMysteryBounties.map((bounty, index) => <tr key={`${bounty.place}-${index}`}>
                <td>{bounty.place}</td><td className="td-number">{formatCurrency(bounty.amount)}</td>
              </tr>)}</tbody>
            </table> : <p>No mystery bounties revealed.</p>}
          </div>}
        </section>}
      </div>
    </>}
  </main>;
}
