/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  formatBlinds, formatClock, formatCurrency, getEntryContributions,
  isMysteryBountyTriggered, normalizeMaxPlayersPerTable,
} from "../../domain/tournament";
import { MAX_PARTICIPANT_COUNT } from "../../domain/participants";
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

export default function TournamentDirector() {
  const tournamentId = getRequestedTournamentId(window.location);
  const directorApi = getTournamentUrl("/api/td", tournamentId);
  const offset = useRef(0);
  const [clockOffset, setClockOffset] = useState(0);
  const [expandedSection, setExpandedSection] = useState("timer");
  const [roundingDraft, setRoundingDraft] = useState(null);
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
          "buyins", "rebuys", "addons", "bounties", "otherPrizePool", "otherChipstack", "bustouts",
          "mysteryBountyPayouts",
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
  const hostNow = useCallback(() => Date.now() + offset.current, []);
  const controls = useTournaments({ invokeCommand, now: hostNow, reconcilePayouts: false, generateMysteryBounties: true });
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
    ...(tournament.addonsAllowed ? [{ label: "Add-ons", field: "addonCount", count: snapshot.addonCount, cost: tournament.addonCost, chips: tournament.addonChipstack }] : []),
    ...(tournament.rebuysAllowed ? [{ label: "Rebuys", field: "rebuyCount", count: snapshot.rebuyCount, cost: tournament.rebuyCost, chips: tournament.rebuyChipstack }] : []),
  ] : [];
  const maxPerTable = tournament ? normalizeMaxPlayersPerTable(tournament.maxPlayersPerTable) : 9;
  const tableCount = summary?.tableCount ?? 0;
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
    <MysteryBountyDialog notifications={controls.payoutNotifications}
      onDismiss={controls.dismissPayoutNotification} />
    <header>
      <div className="td-brand">
        <img
          className="td-brand-icon"
          src="/dinkydonk_logo_transparent_edges.png"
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
        {tournament && <button type="button" disabled={controls.saving || Boolean(controls.storageError)} onClick={() => printReport(null)}>Print Structure</button>}
        {tournament && <button type="button" disabled={controls.saving || Boolean(controls.storageError)} onClick={() => printReport("summary")}>Print summary</button>}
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
    {controls.mysteryBountyError && <p className="td-error" role="alert">{controls.mysteryBountyError}</p>}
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
        <section className="td-card" {...sectionProps("entries")}>
          <h3><span>Entries <span className="td-heading-summary">{snapshot.buyinCount.toLocaleString()} starting · {formatCurrency(summary.totalPrizePool)} prize pool</span></span><span className="td-heading-actions"><button className="td-reset-button" type="button" disabled={controls.saving} onClick={() => controls.resetEntryCounts(tournament)} aria-label="Reset entries" title="Reset entries"><TimerIcon name="reset" /></button>{collapseButton("entries")}</span></h3>
          {expandedSection === "entries" && <div className="td-card-content td-scroll" tabIndex={0} role="region" aria-label="Entries details"><table className="td-entries-table"><thead><tr><th>Type</th><th>Count</th><th className="td-number">Chips</th><th className="td-number">Prize pool</th></tr></thead>
            <tbody>{entries.map((entry) => {
              const amounts = getEntryContributions(entry.count, entry.cost, entry.chips);
              return <tr key={entry.field}><th>{entry.label}</th><td>{field(entry.field, entry.count, { label: `${entry.label} count`, max: MAX_PARTICIPANT_COUNT, spinner: true, spinnerOnly: entry.field === "buyinCount" })}</td>
                <td className="td-number" data-label="Chips">{amounts.chipsInPlay.toLocaleString()}</td><td className="td-number" data-label="Prize pool">{formatCurrency(amounts.contribution)}</td></tr>;
            })}
            <tr><th>Other</th><td>—</td><td className="td-number" data-label="Chips">{field("otherChipstack", tournament.otherChipstack, { label: "Other chips", step: "any" })}</td>
              <td className="td-number" data-label="Prize pool">{field("otherPrizePool", tournament.otherPrizePool, { label: "Other prize pool", step: "any" })}</td></tr></tbody>
            <tfoot><tr><th colSpan="2">Main prize pool</th><td className="td-number" data-label="Chips">{summary.totalChipsInPlay.toLocaleString()}</td><td className="td-number" data-label="Prize pool">{formatCurrency(summary.totalPrizePool)}</td></tr>
              {tournament.bountiesEnabled && <tr className="td-bounty-spacer" aria-hidden="true"><td colSpan="4" /></tr>}
              {tournament.bountiesEnabled && <tr className="td-bounty-row"><th>Bounties</th><td>
                {tournament.bountyMandatory ? snapshot.buyinCount : field("bountyCount", snapshot.bountyCount, {
                  label: "Bounties count", max: MAX_PARTICIPANT_COUNT, spinner: true,
                })}
              </td><td className="td-number" data-label="Chips">—</td><td className="td-number" data-label="Bounty prize pool">{formatCurrency(summary.bountyPrizePool)}</td></tr>}
              {tournament.bountiesEnabled && <tr><th colSpan="3">Bounty prize pool</th><td className="td-number">{formatCurrency(summary.bountyPrizePool)}</td></tr>}
            </tfoot>
          </table></div>}
        </section>
        <section className="td-card" {...sectionProps("tables")}>
          <h3><span>Tables <span className="td-heading-summary">{tableCount.toLocaleString()} total</span></span><span className="td-heading-actions">
            <button type="button" disabled={controls.saving || Boolean(controls.storageError) || summary.remainingPlayers === 0}
              onClick={() => printReport("seating")}>Print seating chart</button>
            <button className="td-reset-button" type="button" disabled={controls.saving} onClick={() => controls.resetTables(tournament)} aria-label="Reset tables" title="Reset tables"><TimerIcon name="reset" /></button>
            {collapseButton("tables")}
          </span></h3>
          {expandedSection === "tables" && <div className="td-card-content" tabIndex={0} role="region" aria-label="Tables details">
            <div>Max per table {field("maxPlayersPerTable", maxPerTable, { label: "Maximum players per table", spinner: true })}</div>
            <p>{tableCount.toLocaleString()} {tableCount === 1 ? "table" : "tables"}; {summary.remainingPlayers.toLocaleString()} players</p>
            {tableCount > 0 && <p>
              {largeTables > 0 && `${largeTables} ${largeTables === 1 ? "table" : "tables"} of ${smallTable + 1}; `}
              {tableCount - largeTables} {tableCount - largeTables === 1 ? "table" : "tables"} of {smallTable}
            </p>}
          </div>}
        </section>
        <section className="td-card" {...sectionProps("bustouts")}>
          <h3><span>Bustouts <span className="td-heading-summary">{snapshot.bustoutCount.toLocaleString()} total</span></span><span className="td-heading-actions"><button className="td-reset-button" type="button" disabled={controls.saving} onClick={() => controls.resetBustoutCount(tournament)} aria-label="Reset bustouts" title="Reset bustouts"><TimerIcon name="reset" /></button>{collapseButton("bustouts")}</span></h3>
          {expandedSection === "bustouts" && <div className="td-card-content" tabIndex={0} role="region" aria-label="Bustouts details">
            <div>Busted {field("bustoutCount", snapshot.bustoutCount, { label: "Bustouts count", max: Math.min(MAX_PARTICIPANT_COUNT, snapshot.buyinCount), spinner: true, spinnerOnly: true })}</div>
            <p>Remaining: {summary.remainingPlayers.toLocaleString()}</p><p>Average chipstack: {summary.averageChipstack.toLocaleString()}</p>
          </div>}
        </section>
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
            <table className="td-payout-table"><thead><tr><th>Place</th><th className="td-number">Payout</th></tr></thead>
              <tbody>{summary.payouts.map((payout, index) => <tr key={index}><th>{index + 1}</th><td className="td-number">{field("payout", payout, {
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
