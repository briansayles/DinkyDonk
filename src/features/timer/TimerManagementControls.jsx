/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { useState } from "react";
import CurrencyInput from "../../components/CurrencyInput";
import { MAX_PARTICIPANT_COUNT } from "../../domain/participants";
import { formatChipNumber, formatCurrency, normalizeMaxPlayersPerTable } from "../../domain/tournament";
import TimerIcon from "./TimerIcon";

export default function TimerManagementControls({ management }) {
  const [otherChipstackFocused, setOtherChipstackFocused] = useState(false);
  const {
    activeEntryCountDrafts,
    allowPayoutOverride,
    averageChipstack,
    bounty,
    bountyTriggered,
    bustoutCount,
    bustoutsCollapsed,
    defaultPayoutPlaces,
    defaultPayouts,
    editTournamentSection,
    effectivePayoutPlaces,
    entriesCollapsed,
    entryRows,
    payoutIncrement,
    payoutPlaces,
    payoutTotal,
    payouts,
    payoutsCollapsed,
    remainingPlayers,
    setBustoutsCollapsed,
    setEntriesCollapsed,
    setPayoutsCollapsed,
    setTablesCollapsed,
    startingPlayers,
    tableRows,
    tablesCollapsed,
    totalChipsInPlay,
    totalPlayersAtTables,
    totalPrizePool,
    totalTableCount,
    tournamentState,
  } = management;
  const {
    activeTournament,
    beginTournamentFieldEdit,
    endTournamentFieldEdit,
    flushTournamentFieldUpdates,
    payoutDrafts,
    payoutPlaceDrafts,
    resetBustoutCount,
    resetEntryCounts,
    resetPayouts,
    resetTables,
    saving,
    setEntryCountDrafts,
    setPayoutDrafts,
    setPayoutPlaceDrafts,
    setTableMaxDrafts,
    tableMaxDrafts,
    updateTournamentField,
  } = tournamentState;
  const otherChipstack =
    activeEntryCountDrafts.otherChipstack ?? activeTournament.otherChipstack ?? 0;

  return (
    <div className="timer-right-middle timer-entry-column">
      <div className="timer-entry-controls">
        <div className="timer-entry-heading">
          <h3>Entries</h3>
          <div className="timer-entry-heading-actions">
            <button
              className="timer-entry-reset"
              type="button"
              onClick={() => resetEntryCounts(activeTournament)}
              disabled={saving}
              aria-label="Reset entries"
              title="Reset entries"
            >
              <TimerIcon name="reset" />
            </button>
            <button
              className="timer-entry-reset"
              type="button"
              onClick={() =>
                setEntriesCollapsed((collapsed) => !collapsed)
              }
              aria-expanded={!entriesCollapsed}
              aria-controls="timer-entry-table"
              aria-label={
                entriesCollapsed
                  ? "Expand entries"
                  : "Collapse entries"
              }
              title={
                entriesCollapsed
                  ? "Expand entries"
                  : "Collapse entries"
              }
            >
              <TimerIcon
                name={entriesCollapsed ? "expand" : "collapse"}
              />
            </button>
          </div>
        </div>
        <table
          className="timer-entry-table"
          id="timer-entry-table"
          data-tour="timer-entries"
        >
          <thead>
            <tr>
              <th scope="col">Type</th>
              <th scope="col">Count</th>
              <th scope="col">Chips</th>
              <th scope="col">Prize Pool</th>
            </tr>
          </thead>
          {!entriesCollapsed && (
          <tbody>
            {entryRows.map((entry) => (
              <tr key={entry.countField}>
                <th
                  scope="row"
                  onDoubleClick={() =>
                    editTournamentSection(
                      activeTournament.id,
                      entry.countField === "buyinCount"
                        ? "edit-entry-buyin"
                        : entry.countField === "rebuyCount"
                          ? "edit-entry-rebuy"
                          : "edit-entry-addon",
                    )
                  }
                  title={`Double-click to edit ${entry.label.toLowerCase()} settings`}
                >
                  {entry.label}
                </th>
                <td>
                  <input
                    type="number"
                    min="0"
                    max={MAX_PARTICIPANT_COUNT}
                    step="1"
                    value={activeEntryCountDrafts[entry.countField] ?? entry.count}
                    aria-label={`${entry.label} count`}
                    onChange={(event) => {
                      const value = event.target.value;
                      beginTournamentFieldEdit(activeTournament, entry.countField);
                      setEntryCountDrafts((drafts) => ({
                        ...drafts,
                        [activeTournament.id]: {
                          ...drafts[activeTournament.id],
                          [entry.countField]: value,
                        },
                      }));
                    }}
                    onBlur={(event) => {
                      const expected = endTournamentFieldEdit(activeTournament.id, entry.countField);
                      if (expected) {
                        updateTournamentField(
                          activeTournament.id,
                          entry.countField,
                          event.target.value,
                          undefined,
                          undefined,
                          undefined,
                          expected,
                        );
                        flushTournamentFieldUpdates();
                      }
                      setEntryCountDrafts((drafts) => {
                        const nextDrafts = {
                          ...drafts[activeTournament.id],
                        };
                        delete nextDrafts[entry.countField];
                        return {
                          ...drafts,
                          [activeTournament.id]: nextDrafts,
                        };
                      });
                    }}
                  />
                </td>
                <td>{entry.chipsInPlay.toLocaleString()}</td>
                <td>{formatCurrency(entry.contribution)}</td>
              </tr>
            ))}
            {activeTournament.bountiesEnabled && (
              <tr>
                <th scope="row" onDoubleClick={() => editTournamentSection(activeTournament.id, "edit-entry-bounty")}
                  title="Double-click to edit bounty settings">Bounties</th>
                <td>
                  {activeTournament.bountyMandatory ? bounty.count : (
                    <input type="number" min="0" max={MAX_PARTICIPANT_COUNT} step="1"
                      aria-label="Bounties count"
                      value={activeEntryCountDrafts.bountyCount ?? bounty.count}
                      onChange={(event) => {
                        const value = event.target.value;
                        beginTournamentFieldEdit(activeTournament, "bountyCount");
                        setEntryCountDrafts((drafts) => ({
                          ...drafts,
                          [activeTournament.id]: { ...drafts[activeTournament.id], bountyCount: value },
                        }));
                      }}
                      onBlur={(event) => {
                        const expected = endTournamentFieldEdit(activeTournament.id, "bountyCount");
                        if (expected) {
                          updateTournamentField(activeTournament.id, "bountyCount", event.target.value, undefined, undefined, undefined, expected);
                          flushTournamentFieldUpdates();
                        }
                        setEntryCountDrafts((drafts) => {
                          const nextDrafts = { ...drafts[activeTournament.id] };
                          delete nextDrafts.bountyCount;
                          return { ...drafts, [activeTournament.id]: nextDrafts };
                        });
                      }}
                    />
                  )}
                </td>
                <td>—</td>
                <td>{formatCurrency(bounty.prizePool)} (separate)</td>
              </tr>
            )}
            <tr>
              <th scope="row">Other</th>
              <td aria-label="Other entry count" />
              <td>
                <input
                  className="timer-other-input"
                  type={otherChipstackFocused ? "number" : "text"}
                  min="0"
                  step="any"
                  inputMode="decimal"
                  value={
                    otherChipstackFocused
                      ? otherChipstack
                      : formatChipNumber(otherChipstack)
                  }
                  aria-label="Other chips-in-play contribution"
                  onFocus={() => setOtherChipstackFocused(true)}
                  onChange={(event) => {
                    const value = event.target.value;
                    beginTournamentFieldEdit(activeTournament, "otherChipstack");
                    setEntryCountDrafts((drafts) => ({
                      ...drafts,
                      [activeTournament.id]: {
                        ...drafts[activeTournament.id],
                        otherChipstack: value,
                      },
                    }));
                    updateTournamentField(
                      activeTournament.id,
                      "otherChipstack",
                      value,
                    );
                  }}
                  onBlur={() => {
                    setOtherChipstackFocused(false);
                    flushTournamentFieldUpdates();
                    endTournamentFieldEdit(activeTournament.id, "otherChipstack");
                    setEntryCountDrafts((drafts) => {
                      const nextDrafts = {
                        ...drafts[activeTournament.id],
                      };
                      delete nextDrafts.otherChipstack;
                      return {
                        ...drafts,
                        [activeTournament.id]: nextDrafts,
                      };
                    });
                  }}
                />
              </td>
              <td>
                <CurrencyInput
                  className="timer-other-input"
                  min="0"
                  step="any"
                  value={
                    activeEntryCountDrafts.otherPrizePool ??
                    activeTournament.otherPrizePool ??
                    0
                  }
                  aria-label="Other prize-pool contribution"
                  onChange={(value) => {
                    beginTournamentFieldEdit(activeTournament, "otherPrizePool");
                    setEntryCountDrafts((drafts) => ({
                      ...drafts,
                      [activeTournament.id]: {
                        ...drafts[activeTournament.id],
                        otherPrizePool: value,
                      },
                    }));
                    updateTournamentField(
                      activeTournament.id,
                      "otherPrizePool",
                      value,
                    );
                  }}
                  onBlur={() => {
                    flushTournamentFieldUpdates();
                    endTournamentFieldEdit(activeTournament.id, "otherPrizePool");
                    setEntryCountDrafts((drafts) => {
                      const nextDrafts = {
                        ...drafts[activeTournament.id],
                      };
                      delete nextDrafts.otherPrizePool;
                      return {
                        ...drafts,
                        [activeTournament.id]: nextDrafts,
                      };
                    });
                  }}
                />
              </td>
            </tr>
          </tbody>
          )}
          <tfoot>
            <tr>
              <th colSpan="2" scope="row">
                Total
              </th>
              <td>{totalChipsInPlay.toLocaleString()}</td>
              <td>{formatCurrency(totalPrizePool)}</td>
            </tr>
            {activeTournament.bountiesEnabled && <tr>
              <th colSpan="3" scope="row" className={bountyTriggered ? "timer-bounty-pulse" : undefined}>Bounty prize pool</th>
              <td className={bountyTriggered ? "timer-bounty-pulse" : undefined}>{formatCurrency(bounty.prizePool)}</td>
            </tr>}
          </tfoot>
        </table>
      </div>
      <div className="timer-bustout-controls timer-bustout-section">
        <div className="timer-entry-heading">
          <h3>Bustouts</h3>
          <div className="timer-entry-heading-actions">
            <label className="timer-payout-places">
              <span>Busted</span>
              <input
                type="number"
                data-tour="timer-bustouts"
                min="0"
                max={Math.min(MAX_PARTICIPANT_COUNT, startingPlayers)}
                step="1"
                value={bustoutCount}
                aria-label="Bustouts count"
                aria-description="Use the spinner or arrow keys to adjust the count."
                onKeyDown={(event) => {
                  const navigationKeys = [
                    "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
                    "Home", "End", "Tab", "Shift", "Control", "Meta",
                    "Alt", "Escape",
                  ];
                  const copyOrSelect =
                    (event.ctrlKey || event.metaKey) &&
                    ["a", "c"].includes(event.key.toLowerCase());
                  if (!navigationKeys.includes(event.key) && !copyOrSelect) {
                    event.preventDefault();
                  }
                }}
                onBeforeInput={(event) => event.preventDefault()}
                onPaste={(event) => event.preventDefault()}
                onCut={(event) => event.preventDefault()}
                onDrop={(event) => event.preventDefault()}
                onChange={(event) => {
                  beginTournamentFieldEdit(activeTournament, "bustoutCount");
                  updateTournamentField(
                    activeTournament.id,
                    "bustoutCount",
                    event.target.value,
                  );
                }}
                onBlur={() => {
                  flushTournamentFieldUpdates();
                  endTournamentFieldEdit(activeTournament.id, "bustoutCount");
                }}
              />
            </label>
            <button
              className="timer-entry-reset"
              type="button"
              onClick={() => resetBustoutCount(activeTournament)}
              disabled={saving}
              aria-label="Reset bustouts"
              title="Reset bustouts"
            >
              <TimerIcon name="reset" />
            </button>
            <button
              className="timer-entry-reset"
              type="button"
              onClick={() =>
                setBustoutsCollapsed((collapsed) => !collapsed)
              }
              aria-expanded={!bustoutsCollapsed}
              aria-controls="timer-bustout-table"
              aria-label={
                bustoutsCollapsed
                  ? "Expand bustouts"
                  : "Collapse bustouts"
              }
              title={
                bustoutsCollapsed
                  ? "Expand bustouts"
                  : "Collapse bustouts"
              }
            >
              <TimerIcon
                name={bustoutsCollapsed ? "expand" : "collapse"}
              />
            </button>
          </div>
        </div>
        <table
          className="timer-bustout-table"
          id="timer-bustout-table"
        >
          <thead>
            <tr>
              <th scope="col">Busted</th>
              <th scope="col">Remaining</th>
              <th scope="col">Average Chipstack</th>
            </tr>
          </thead>
          <tfoot>
            <tr>
              <th scope="row">
                {bustoutCount.toLocaleString()}
              </th>
              <td>{remainingPlayers.toLocaleString()}</td>
              <td>{averageChipstack.toLocaleString()}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="timer-tables-controls">
        <div className="timer-entry-heading">
          <h3>Tables</h3>
          <div className="timer-entry-heading-actions">
            <label className="timer-payout-places">
              <span>Max/Table</span>
              <input
                data-tour="timer-tables-max"
                type="number"
                min="0"
                step="1"
                value={
                  tableMaxDrafts[activeTournament.id] ??
                  normalizeMaxPlayersPerTable(activeTournament.maxPlayersPerTable)
                }
                aria-label="Maximum players per table"
                onChange={(event) => {
                  beginTournamentFieldEdit(activeTournament, "maxPlayersPerTable");
                  setTableMaxDrafts((drafts) => ({
                    ...drafts,
                    [activeTournament.id]: event.target.value,
                  }));
                  updateTournamentField(
                    activeTournament.id,
                    "maxPlayersPerTable",
                    event.target.value,
                  );
                }}
                onBlur={() => {
                  flushTournamentFieldUpdates();
                  endTournamentFieldEdit(activeTournament.id, "maxPlayersPerTable");
                  setTableMaxDrafts((drafts) => {
                    const nextDrafts = { ...drafts };
                    delete nextDrafts[activeTournament.id];
                    return nextDrafts;
                  });
                }}
              />
            </label>
            <button
              className="timer-entry-reset"
              type="button"
              onClick={() => resetTables(activeTournament)}
              disabled={saving}
              aria-label="Reset tables"
              title="Reset tables"
            >
              <TimerIcon name="reset" />
            </button>
            <button
              className="timer-entry-reset"
              type="button"
              onClick={() =>
                setTablesCollapsed((collapsed) => !collapsed)
              }
              aria-expanded={!tablesCollapsed}
              aria-controls="timer-tables-table"
              aria-label={
                tablesCollapsed ? "Expand tables" : "Collapse tables"
              }
              title={
                tablesCollapsed ? "Expand tables" : "Collapse tables"
              }
            >
              <TimerIcon
                name={tablesCollapsed ? "expand" : "collapse"}
              />
            </button>
          </div>
        </div>
        <table className="timer-tables-table" id="timer-tables-table">
          {!tablesCollapsed && <tbody>
            {tableRows.map((row, index) => (
              <tr key={index}>
                <td className="timer-tables-description">
                  {row.count > 0
                    ? `${row.count.toLocaleString()} ${
                        row.count === 1 ? "Table" : "Tables"
                      } of ${row.playersPerTable?.toLocaleString()}`
                    : "—"}
                </td>
                <td>{row.total.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>}
          <tfoot>
            <tr>
              <th scope="row">
                {totalTableCount.toLocaleString()}{" "}
                {totalTableCount === 1 ? "Table" : "Tables"}
              </th>
              <td>{totalPlayersAtTables.toLocaleString()}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="timer-payout-controls timer-payout-section">
        <div className="timer-entry-heading">
          <h3>Payouts</h3>
          <div className="timer-entry-heading-actions">
            <label className="timer-payout-places">
              <span>Players paid</span>
              <input
                type="number"
                min="0"
                max="1000"
                step="1"
                title={`Calculated: ${defaultPayoutPlaces} players to be paid`}
                disabled={!allowPayoutOverride}
                value={
                  !allowPayoutOverride
                    ? defaultPayoutPlaces
                    : payoutPlaceDrafts[activeTournament.id] !==
                        undefined
                      ? payoutPlaceDrafts[activeTournament.id]
                      : payoutPlaces > 0
                        ? payoutPlaces
                        : defaultPayoutPlaces
                }
                aria-label="Number of players paid"
                data-tour="timer-paid-places"
                onChange={(event) => {
                  beginTournamentFieldEdit(activeTournament, "payoutPlaces");
                  setPayoutPlaceDrafts((drafts) => ({
                    ...drafts,
                    [activeTournament.id]: event.target.value,
                  }));
                  updateTournamentField(
                    activeTournament.id,
                    "payoutPlaces",
                    event.target.value,
                  );
                }}
                onBlur={() => {
                  flushTournamentFieldUpdates();
                  endTournamentFieldEdit(activeTournament.id, "payoutPlaces");
                  setPayoutPlaceDrafts((drafts) => {
                    const nextDrafts = { ...drafts };
                    delete nextDrafts[activeTournament.id];
                    return nextDrafts;
                  });
                }}
              />
            </label>
            <button
              className="timer-entry-reset"
              type="button"
              onClick={() => resetPayouts(activeTournament)}
              disabled={saving || !allowPayoutOverride}
              aria-label="Reset payouts"
              title="Reset payouts"
            >
              <TimerIcon name="reset" />
            </button>
            <button
              className="timer-entry-reset"
              type="button"
              onClick={() =>
                setPayoutsCollapsed((collapsed) => !collapsed)
              }
              aria-expanded={!payoutsCollapsed}
              aria-controls="timer-payout-table"
              aria-label={
                payoutsCollapsed
                  ? "Expand payouts"
                  : "Collapse payouts"
              }
              title={
                payoutsCollapsed
                  ? "Expand payouts"
                  : "Collapse payouts"
              }
            >
              <TimerIcon
                name={payoutsCollapsed ? "expand" : "collapse"}
              />
            </button>
          </div>
        </div>
        <div
          className="timer-payout-table-scroll"
          role="region"
          aria-label="Payout table"
        >
        <table
          className="timer-payout-table"
          id="timer-payout-table"
          data-tour="timer-payouts"
          title="Double-click to edit payout settings"
          onDoubleClick={(event) => {
            if (
              event.target instanceof Element &&
              event.target.closest("input, textarea, select")
            ) {
              return;
            }

            editTournamentSection(
              activeTournament.id,
              "edit-entry-payout",
            );
          }}
        >
          {!payoutsCollapsed && <thead>
            <tr>
              <th scope="col">Place</th>
              <th scope="col">Payout</th>
            </tr>
          </thead>}
          {!payoutsCollapsed && <tbody tabIndex={0}>
            {payouts.map((payout, index) => (
              <tr key={index}>
                <th scope="row">{index + 1}</th>
                <td>
                  <CurrencyInput
                    step={payoutIncrement}
                    value={payouts[index] ?? 0}
                    disabled={!allowPayoutOverride}
                    aria-label={`Payout for place ${index + 1}`}
                    title={
                      defaultPayouts?.[index] === null ||
                      defaultPayouts?.[index] === undefined
                        ? "Calculated: pending"
                        : `Calculated: ${formatCurrency(defaultPayouts[index])}`
                    }
                    onChange={(value) => {
                      beginTournamentFieldEdit(activeTournament, "payout");
                      const nextDrafts = [
                        ...(payoutDrafts[activeTournament.id] ?? []),
                      ];
                      nextDrafts[index] = value;
                      setPayoutDrafts((drafts) => ({
                        ...drafts,
                        [activeTournament.id]: nextDrafts,
                      }));
                      updateTournamentField(
                        activeTournament.id,
                        "payout",
                        value,
                        index,
                        effectivePayoutPlaces,
                        defaultPayouts,
                      );
                    }}
                    onBlur={() => {
                      flushTournamentFieldUpdates();
                      endTournamentFieldEdit(activeTournament.id, "payout");
                      setPayoutDrafts((drafts) => {
                        const nextPayoutDrafts = [
                          ...(drafts[activeTournament.id] ?? []),
                        ];
                        delete nextPayoutDrafts[index];
                        return {
                          ...drafts,
                          [activeTournament.id]: nextPayoutDrafts,
                        };
                      });
                    }}
                  />
                </td>
              </tr>
            ))}
          </tbody>}
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className="timer-payout-total">
                {formatCurrency(payoutTotal)}
              </td>
            </tr>
          </tfoot>
        </table>
        </div>
      </div>
    </div>
  );
}
