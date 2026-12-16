/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { normalizeMaxPlayersPerTable } from "../../domain/tournament";
import { PrintLayout } from "../tournaments/PrintHeader";

export function generateSeatingChart(playerCount, maxPlayersPerTable, random = Math.random) {
  if (!Number.isInteger(playerCount) || playerCount < 1) {
    throw new RangeError("At least one remaining player is required for a seating chart.");
  }
  const capacity = normalizeMaxPlayersPerTable(maxPlayersPerTable);
  const players = Array.from({ length: playerCount }, (_, index) => index + 1);
  for (let index = players.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [players[index], players[other]] = [players[other], players[index]];
  }
  const tableCount = Math.ceil(playerCount / capacity);
  const baseSize = Math.floor(playerCount / tableCount);
  const largerTables = playerCount % tableCount;
  let offset = 0;
  return Array.from({ length: tableCount }, (_, index) => {
    const size = baseSize + (index < largerTables ? 1 : 0);
    const seats = players.slice(offset, offset + size);
    offset += size;
    return seats;
  });
}

export default function SeatingChart({ tournament, tables, logoRef, qrRef }) {
  return <PrintLayout logoRef={logoRef} qrRef={qrRef} tournamentName={tournament.name} subtitle="Random seating chart">
    <header>
      <p>Player numbers identify remaining players for this chart only, not their original registrations.</p>
      <p>If this chart is used for rebalancing tables during the tournament, player numbers must be reassigned accordingly.</p>
    </header>
    <div className="print-seating-grid">
      {tables.map((seats, index) => <section className="print-seating-table" key={index}>
        <h2>Table {index + 1}</h2>
        <table>
          <thead><tr><th>Seat</th><th>Player #</th></tr></thead>
          <tbody>{seats.map((player, seat) => <tr key={seat}>
            <td>{seat + 1}</td><td>{player}</td>
          </tr>)}</tbody>
        </table>
      </section>)}
    </div>
  </PrintLayout>;
}
