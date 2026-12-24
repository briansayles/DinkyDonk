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
  formatBlinds, formatClock, formatCurrency, getBountySummary, getCurrentOrLastLevel,
  areAddonsEnabled,
  areRebuysEnabled,
  getEntryContributions, sortLevels,
} from "../../domain/tournament";
import { getNewMysteryBountyPayouts, getViewerSummary } from "../network-viewer/viewerSummary";
import { PrintLayout } from "../tournaments/PrintHeader";

function getBustoutLevel(bustout, levels) {
  if (Number.isInteger(bustout.blindLevel) && bustout.blindLevel > 0) {
    return String(bustout.blindLevel);
  }
  const blinds = bustout.blinds;
  if (blinds?.smallBlind == null || blinds?.bigBlind == null) return "—";
  const matches = levels.filter((level) =>
    level.smallBlind != null && level.bigBlind != null &&
    Number(level.smallBlind) === Number(blinds.smallBlind) &&
    Number(level.bigBlind) === Number(blinds.bigBlind) &&
    Number(level.ante ?? 0) === Number(blinds.ante ?? 0));
  return matches.length === 1 ? `${levels.indexOf(matches[0]) + 1}` : "—";
}

export default function DirectorSummary({ tournament, hostTime, logoRef, qrRef }) {
  const snapshot = {
    ...tournament,
    buyinCount: tournament.buyins.length,
    rebuyCount: tournament.rebuys.length,
    addonCount: tournament.addons.length,
    bountyCount: tournament.bounties.length,
    bustoutCount: tournament.bustouts.length,
  };
  const summary = getViewerSummary(snapshot);
  const bounty = getBountySummary(snapshot);
  const entries = [
    { label: "Buy-ins", count: snapshot.buyinCount, cost: tournament.buyinCost, chips: tournament.startingChipstack },
    ...(areRebuysEnabled(tournament) ? [{ label: "Rebuys", count: snapshot.rebuyCount, cost: tournament.rebuyCost, chips: tournament.rebuyChipstack }] : []),
    ...(areAddonsEnabled(tournament) ? [{ label: "Add-ons", count: snapshot.addonCount, cost: tournament.addonCost, chips: tournament.addonChipstack }] : []),
  ];
  const elapsed = Math.max(0, (tournament.timerElapsedMs ?? 0) +
    (tournament.timerIsRunning && tournament.timerStartedAt != null ? hostTime - tournament.timerStartedAt : 0));
  const levels = sortLevels(tournament.levels);
  const level = getCurrentOrLastLevel(levels, elapsed);
  const blindLevels = levels.filter((item) => !item.isBreak);
  const bustouts = tournament.bustouts.map((bustout) => ({
    ...bustout, reportLevel: getBustoutLevel(bustout, blindLevels),
  }));
  const revealedBounties = getNewMysteryBountyPayouts({ bustouts: [] }, tournament);
  const payoutTotal = summary.payouts.reduce((sum, amount) => sum + amount, 0);

  return <PrintLayout logoRef={logoRef} qrRef={qrRef} tournamentName={tournament.name}
    subtitle={`Tournament summary · ${new Date(hostTime).toLocaleString()}`}>
    <section>
      <h2>Current status</h2>
      <dl>
        <div><dt>Timer</dt><dd>{tournament.timerIsRunning ? "Running" : "Paused"}</dd></div>
        <div><dt>Current blinds</dt><dd>{level ? (level.level.isBreak ? "Break" : formatBlinds(level.level.smallBlind, level.level.bigBlind, level.level.ante)) : "No timed levels"}</dd></div>
        {level && <div><dt>Time remaining</dt><dd>{formatClock(level.remainingMs)}</dd></div>}
        <div><dt>Players remaining</dt><dd>{summary.remainingPlayers.toLocaleString()}</dd></div>
        <div><dt>Bustouts</dt><dd>{snapshot.bustoutCount.toLocaleString()}</dd></div>
        <div><dt>Tables</dt><dd>{summary.tableCount.toLocaleString()}</dd></div>
        <div><dt>Average chipstack</dt><dd>{summary.averageChipstack.toLocaleString()}</dd></div>
      </dl>
    </section>
    <section>
      <h2>Entries</h2>
      <table>
        <thead><tr><th>Type</th><th>Count</th><th>Chips</th><th>Prize pool</th></tr></thead>
        <tbody>
          {entries.map((entry) => {
            const amounts = getEntryContributions(entry.count, entry.cost, entry.chips);
            return <tr key={entry.label}><th scope="row">{entry.label}</th><td>{entry.count.toLocaleString()}</td>
              <td>{amounts.chipsInPlay.toLocaleString()}</td><td>{formatCurrency(amounts.contribution)}</td></tr>;
          })}
          <tr><th scope="row">Other</th><td>—</td><td>{Number(tournament.otherChipstack).toLocaleString()}</td><td>{formatCurrency(tournament.otherPrizePool)}</td></tr>
          <tr><th scope="row">Total</th><td>{summary.totalEntries.toLocaleString()}</td><td>{summary.totalChipsInPlay.toLocaleString()}</td><td>{formatCurrency(summary.totalPrizePool)}</td></tr>
        </tbody>
      </table>
    </section>
    <section>
      <h2>Payouts</h2>
      {summary.payouts.length ? <table>
        <thead><tr><th>Place</th><th>Player</th><th>Scheduled payout</th></tr></thead>
        <tbody>{summary.payouts.map((amount, index) => <tr key={index}>
          <th scope="row">{index + 1}</th>
          <td className="print-payout-player">{bustouts.find((bustout) => bustout.place === index + 1)?.name === "Unnamed"
            ? "" : bustouts.find((bustout) => bustout.place === index + 1)?.name ?? ""}</td>
          <td>{amount == null ? "Unavailable" : formatCurrency(amount)}</td>
        </tr>)}
          <tr><th scope="row">Total</th><td></td><td>{summary.payouts.some((amount) => amount == null) ? "Unavailable" : formatCurrency(payoutTotal)}</td></tr>
        </tbody>
      </table> : <p>No payouts.</p>}
    </section>
    <section>
      <h2>Bounties</h2>
      {tournament.bountiesEnabled ? <dl>
        <div><dt>Bounty entries</dt><dd>{bounty.count.toLocaleString()}</dd></div>
        <div><dt>Bounty prize pool</dt><dd>{formatCurrency(bounty.prizePool)}</dd></div>
        <div><dt>Type</dt><dd>{tournament.mysteryBountyEnabled ? "Mystery bounty" : "Standard bounty"}</dd></div>
      </dl> : <p>Bounties not enabled.</p>}
    </section>
    <section className="print-new-page">
      <h2>Bustouts</h2>
      {bustouts.length ? <>
        <table>
          <thead><tr><th>Place</th><th className="print-bustout-player">Player</th><th>Payout earned</th><th>Blind level</th><th>Blinds</th></tr></thead>
          <tbody>{bustouts.map((bustout, index) => <tr key={index}>
            <td>{bustout.place ?? "—"}</td><td>{bustout.name === "Unnamed" ? "" : bustout.name}</td>
            <td>{bustout.payout == null ? "—" : formatCurrency(bustout.payout)}</td>
            <td>{bustout.reportLevel}</td>
            <td>{bustout.blinds?.smallBlind == null || bustout.blinds?.bigBlind == null
              ? "—" : formatBlinds(bustout.blinds.smallBlind, bustout.blinds.bigBlind, bustout.blinds.ante)}</td>
          </tr>)}</tbody>
        </table>
        {bustouts.some((bustout) => bustout.reportLevel.endsWith("*")) &&
          <p>* Level inferred from the current schedule; it may have changed.</p>}
      </> : <p>No bustouts recorded.</p>}
    </section>
    {tournament.bountiesEnabled && tournament.mysteryBountyEnabled && <section className="print-new-page">
      <h2>Revealed mystery bounties</h2>
      {revealedBounties.length ? <table>
        <thead><tr><th>Place Knocked Out</th><th>Bounty</th></tr></thead>
        <tbody>{revealedBounties.map((entry, index) => <tr key={index}>
          <td>{entry.place}</td><td>{formatCurrency(entry.amount)}</td>
        </tr>)}</tbody>
      </table> : <p>No mystery bounties revealed.</p>}
    </section>}
  </PrintLayout>;
}
