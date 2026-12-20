/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { formatCurrency } from "../../domain/tournament.js";

export function formatPayoutMessage({ amount, place, kind, playerName, name }) {
  const lastTwoDigits = place % 100;
  const suffix = lastTwoDigits >= 11 && lastTwoDigits <= 13
    ? "th"
    : ({ 1: "st", 2: "nd", 3: "rd" }[place % 10] ?? "th");
  const label = kind === "prize" ? "Prize Won" : "Mystery Bounty Won";
  const knockout = kind === "prize" ? "" : " knockout";
  const winnerName = kind === "prize" ? playerName ?? name : null;
  const prefix = winnerName ? `${winnerName} — ` : "";
  return `${prefix}${label}: ${formatCurrency(amount, 2)} for ${place.toLocaleString()}${suffix} place${knockout}`;
}
