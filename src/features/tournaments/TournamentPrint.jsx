/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { useRef, useState } from "react";
import {
  DEFAULT_ALLOW_PAYOUT_OVERRIDE, DEFAULT_PAYOUT_MODEL, DEFAULT_PERCENT_PAID,
  areAddonsEnabled, areBountiesEnabled, areRebuysEnabled,
  formatChipNumber, formatChipDenomination, formatCurrency, getChipColorUpsByLevel,
  getEffectivePayouts,
} from "../../domain/tournament";
import { PrintLayout } from "./PrintHeader";
import { openTournamentPrintWindow } from "./printWindow";
import "./tournamentPrint.css";

const yesNo = (value) => value ? "Yes" : "No";
const number = (value) => value == null || value === "" ? "Not set" : formatChipNumber(value);
const currency = (value) => value == null || value === "" ? "Not set" : formatCurrency(value);

export function TournamentPrintSheet({ tournament, logoRef, qrRef }) {
  const chips = tournament.chips ?? [];
  const levels = tournament.levels ?? [];
  const colorUps = getChipColorUpsByLevel(chips, levels);
  let blindLevel = 0;
  const trigger = tournament.mysteryBountyTrigger === "players"
    ? `When down to ${number(tournament.mysteryBountyPlayers)} players`
    : tournament.mysteryBountyTrigger === "inMoney"
      ? "When in the money"
      : `At the end of level ${number(tournament.mysteryBountyLevel)}`;
  const payoutPlayerCount = tournament.buyins?.length ?? 0;
  const printPayouts = getEffectivePayouts({
    ...tournament,
    playerCount: payoutPlayerCount,
    totalPrizePool: payoutPlayerCount * Number(tournament.buyinCost ?? 0) +
      (tournament.rebuys?.length ?? 0) * Number(tournament.rebuyCost ?? 0) +
      (tournament.addons?.length ?? 0) * Number(tournament.addonCost ?? 0) +
      Number(tournament.otherPrizePool ?? 0),
  }).payouts;

  return <PrintLayout logoRef={logoRef} qrRef={qrRef} tournamentName={tournament.name} subtitle="Tournament setup">
    <section>
      <h2>Entries</h2>
      <dl>
        <div><dt>Buy-in cost</dt><dd>{currency(tournament.buyinCost)}</dd></div>
        <div><dt>Starting chipstack</dt><dd>{number(tournament.startingChipstack)}</dd></div>
        {tournament.buyinDescription && <div><dt>Buy-in description</dt><dd>{tournament.buyinDescription}</dd></div>}
        {areRebuysEnabled(tournament) && <>
          <div><dt>Rebuy cost</dt><dd>{currency(tournament.rebuyCost)}</dd></div>
          <div><dt>Rebuy chipstack</dt><dd>{number(tournament.rebuyChipstack)}</dd></div>
          {tournament.rebuyDescription && <div><dt>Rebuy description</dt><dd>{tournament.rebuyDescription}</dd></div>}
        </>}
        {areAddonsEnabled(tournament) && <>
          <div><dt>Add-on cost</dt><dd>{currency(tournament.addonCost)}</dd></div>
          <div><dt>Add-on chipstack</dt><dd>{number(tournament.addonChipstack)}</dd></div>
          {tournament.addonDescription && <div><dt>Add-on description</dt><dd>{tournament.addonDescription}</dd></div>}
        </>}
      </dl>
    </section>
    {areBountiesEnabled(tournament) && <section>
      <h2>Bounties</h2>
      <dl>
        {areBountiesEnabled(tournament) && <>
          <div><dt>Bounty cost</dt><dd>{currency(tournament.bountyCost)}</dd></div>
          <div><dt>Mandatory for each buy-in</dt><dd>{yesNo(tournament.bountyMandatory)}</dd></div>
          <div><dt>Mystery bounty</dt><dd>{yesNo(tournament.mysteryBountyEnabled)}</dd></div>
          {tournament.mysteryBountyEnabled && <>
            <div><dt>Trigger</dt><dd>{trigger}</dd></div>
            <div><dt>Minimum bounty</dt><dd>{currency(tournament.mysteryBountyMin)}</dd></div>
            <div><dt>Maximum bounty</dt><dd>{currency(tournament.mysteryBountyMax)}</dd></div>
            <div><dt>Skew</dt><dd>{number(tournament.mysteryBountySkew)}</dd></div>
          </>}
        </>}
      </dl>
    </section>}
    <section>
      <h2>Chips</h2>
      {chips.length === 0 ? <p>No chips defined.</p> : <table>
        <thead><tr><th>Chip</th><th>Denomination</th><th>Per player</th><th>Available</th></tr></thead>
        <tbody>{chips.map((chip, index) => <tr key={index}>
          <td className="print-chip-preview-cell"><span
            className="print-chip-preview"
            style={{
              "--chip-color": chip.color,
              "--chip-edge-spot-color": chip.edgeSpotColor ?? "#ffffff",
              "--chip-text-color": chip.textColor ?? "#ffffff",
              "--chip-edge-spot-quantity": chip.edgeSpotQuantity ?? 6,
            }}
          >{formatChipDenomination(chip.denomination)}</span></td>
          <td>{number(chip.denomination)}</td>
          <td>{number(chip.quantityPerPlayer)}</td><td>{number(chip.availableQuantity)}</td>
        </tr>)}</tbody>
      </table>}
    </section>
    <section className="print-new-page">
      <h2>Blinds schedule</h2>
      {levels.length === 0 ? <p>No levels defined.</p> : <table>
        <thead><tr><th>Level</th><th>Minutes</th><th>Small blind</th><th>Big blind</th><th>Ante</th><th>Color up</th></tr></thead>
        <tbody>{levels.map((level, index) => <tr key={index}>
          <th scope="row">{level.isBreak ? "Break" : ++blindLevel}</th>
          <td>{number(level.duration)}</td>
          <td>{level.isBreak ? "—" : number(level.smallBlind)}</td>
          <td>{level.isBreak ? "—" : number(level.bigBlind)}</td>
          <td>{level.isBreak ? "—" : number(level.ante)}</td>
          <td className="print-color-up-previews">{colorUps.has(index) ? colorUps.get(index).map((chip, chipIndex) =>
            <span key={chipIndex}             className="print-chip-preview" style={{
              "--chip-color": chip.color,
              "--chip-edge-spot-color": chip.edgeSpotColor ?? "#ffffff",
              "--chip-text-color": chip.textColor ?? "#ffffff",
              "--chip-edge-spot-quantity": chip.edgeSpotQuantity ?? 6,
            }}>{formatChipDenomination(chip.denomination)}</span>
          ) : "—"}</td>
        </tr>)}</tbody>
      </table>}
    </section>
    {printPayouts.length > 0 && <section className="print-new-page">
      <h2>Payouts</h2>
      <dl>
        <div><dt>Field paid</dt><dd>{number(tournament.percentPaid ?? DEFAULT_PERCENT_PAID)}%</dd></div>
        <div><dt>Payout model</dt><dd>{tournament.payoutModel ?? DEFAULT_PAYOUT_MODEL}</dd></div>
        <div><dt>Payout rounding</dt><dd>{tournament.payoutRoundTo == null ? "Automatic" : currency(tournament.payoutRoundTo)}</dd></div>
      </dl>
      <p>
        Based on {payoutPlayerCount} buy-ins, {tournament.rebuys?.length ?? 0} rebuys,
        {" "}{tournament.addons?.length ?? 0} add-ons, and {currency(
          Number(tournament.otherPrizePool ?? 0)
        )} other prize pool.
      </p>
      <table className="print-structure-payout-table">
        <thead><tr><th>Place</th><th>Payout</th></tr></thead>
        <tbody>{printPayouts.map((payout, index) =>
          <tr key={index}><th>{index + 1}</th><td>{formatCurrency(payout)}</td></tr>
        )}</tbody>
      </table>
    </section>}
  </PrintLayout>;
}

export default function TournamentPrintButton({ tournament, disabled }) {
  const [error, setError] = useState("");
  const dialogRef = useRef(null);
  const [includePayouts, setIncludePayouts] = useState(true);
  const [payoutPlayerCount, setPayoutPlayerCount] = useState("");

  async function print() {
    setError("");
    try {
      await openTournamentPrintPage(
        window,
        tournament.id,
        includePayouts ? Number(payoutPlayerCount) : 0,
      );
      dialogRef.current?.close();
    } catch (failure) {
      console.error("Could not open the tournament print page.", failure);
      setError("Could not open the print page. Check your browser's pop-up settings and try again.");
    }
  }

  return <>
    <button className="tournament-card-action" type="button" disabled={disabled}
      aria-label={`Print setup for ${tournament.name}`} title="Print tournament setup"
      onClick={(event) => {
        event.stopPropagation();
        dialogRef.current?.showModal();
      }}>
      <svg className="tournament-card-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M6 9V3h12v6M6 18H4V9h16v9h-2M6 14h12v7H6zM17 11h.01" />
      </svg>
    </button>
    <dialog ref={dialogRef} className="tournament-print-options-dialog">
      <form onSubmit={(event) => { event.preventDefault(); void print(); }}>
        <h3>Print tournament structure</h3>
        <label>
          <input
            type="checkbox"
            checked={includePayouts}
            onChange={(event) => setIncludePayouts(event.target.checked)}
          />
          Include paytable
        </label>
        {includePayouts && <label className="form-field">
          Number of players
          <input
            type="number"
            min="1"
            step="1"
            required
            value={payoutPlayerCount}
            onChange={(event) => setPayoutPlayerCount(event.target.value)}
          />
        </label>}
        <div className="form-actions">
          <button type="button" onClick={() => dialogRef.current?.close()}>Cancel</button>
          <button type="submit">Print</button>
        </div>
      </form>
    </dialog>
    {error && <span role="alert">{error}</span>}
  </>;
}

export function openTournamentPrintPage(browser, tournamentId) {
  if (tournamentId == null || tournamentId === "") throw new Error("A tournament ID is required.");
  const params = new URLSearchParams({ tournament: tournamentId });
  const url = `/tournament-print.html?${params}`;
  return openTournamentPrintWindow(browser, url);
}
