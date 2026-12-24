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

export function getPersistedSeatingChart(tournament) {
  const busted = new Set((tournament.bustouts ?? []).map((player) => player.playerId));
  const players = (tournament.buyins ?? []).filter((player) => {
    if (busted.has(player.playerId)) return false;
    if (player.tableNumber == null || player.seatNumber == null) {
      throw new Error(`Assign a table and seat to "${player.name}" before printing.`);
    }
    return true;
  });
  const maxTable = Math.max(0, ...players.map((player) => player.tableNumber));
  return Array.from({ length: maxTable }, (_, tableIndex) => {
    const tableNumber = tableIndex + 1;
    return players
      .filter((player) => player.tableNumber === tableNumber)
      .sort((first, second) => first.seatNumber - second.seatNumber);
  });
}

export default function SeatingChart({ tournament, tables, logoRef, qrRef }) {
  const tableGroups = Array.from(
    { length: Math.ceil(tables.length / 6) },
    (_, index) => tables.slice(index * 6, index * 6 + 6),
  );
  return <PrintLayout logoRef={logoRef} qrRef={qrRef} tournamentName={tournament.name} subtitle="Random seating chart">
    <header>
      <p>This chart uses the current assigned table and seat numbers.</p>
    </header>
    {tableGroups.map((group, groupIndex) => <div className="print-seating-grid" key={groupIndex}>
      {group.map((seats, groupTableIndex) => {
        const index = groupIndex * 6 + groupTableIndex;
        return <section className="print-seating-table" key={index}>
          <h2>Table {index + 1}</h2>
          <table>
            <thead><tr><th>Seat</th><th>Player</th></tr></thead>
            <tbody>{seats.map((player, seatIndex) => <tr key={player.playerId ?? `${index}:${seatIndex}`}>
              <td>{player.seatNumber ?? seatIndex + 1}</td><td>{player.name ?? player}</td>
            </tr>)}</tbody>
          </table>
        </section>;
      })}
    </div>)}
  </PrintLayout>;
}
