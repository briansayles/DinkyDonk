/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { formatChipNumber, getAggressivenessEvaluation, getLevelStatistics } from "../../domain/tournament";

export default function GuidedTournamentReview({ tournament, onAccept, onStartOver, saving, error }) {
  const blindLevels = tournament.levels.filter((level) => !level.isBreak);
  const firstLevel = blindLevels[0];
  const breakCount = tournament.levels.length - blindLevels.length;
  const evaluation = getAggressivenessEvaluation(
    getLevelStatistics(tournament.levels).aggressiveness,
  );
  const totalMinutes = tournament.levels.reduce(
    (total, level) => total + Number(level.duration),
    0,
  );

  return (
    <div className="guided-tournament-review">
      <h3 id="guided-tournament-review-heading">Review your tournament</h3>
      <p>Accept to save the tournament and continue to the editor, or start over with new answers.</p>
      <dl className="guided-tournament-summary">
        <dt>Starting chipstack</dt>
        <dd>{formatChipNumber(tournament.startingChipstack)}</dd>
        <dt>Starting blinds</dt>
        <dd>
          {formatChipNumber(firstLevel.smallBlind)} / {formatChipNumber(firstLevel.bigBlind)}
          {Number(firstLevel.ante) > 0 && ` + ${formatChipNumber(firstLevel.ante)} ante`}
        </dd>
        <dt>Number of levels</dt>
        <dd>
          {formatChipNumber(blindLevels.length)}
          {breakCount > 0 && ` (${formatChipNumber(breakCount)} ${breakCount === 1 ? "break" : "breaks"})`}
        </dd>
        <dt>Duration of each level</dt>
        <dd>
          {formatChipNumber(firstLevel.duration)} {Number(firstLevel.duration) === 1 ? "minute" : "minutes"}
          {breakCount > 0 && " (same for breaks)"}
        </dd>
        <dt>Total scheduled duration</dt>
        <dd>{formatChipNumber(totalMinutes)} {totalMinutes === 1 ? "minute" : "minutes"}</dd>
        <dt>Aggressiveness evaluation</dt>
        <dd>{evaluation ?? "Not set"}</dd>
      </dl>
      <p>Please review the tournament details carefully before accepting. Once accepted, the tournament will be saved and you will proceed to the editor where you can modify the tournament settings as needed.</p>
      <p>We've assumed a buy-in, chip colors/denominations, and a payout structure. You can change these settings in the editor.</p>
      {error && <p className="storage-error" role="alert">{error}</p>}
      <div className="guided-tournament-dialog-actions">
        <button type="button" onClick={onStartOver} disabled={saving}>Start over</button>
        <button type="button" onClick={onAccept} disabled={saving}>
          {saving ? "Saving…" : "Accept"}
        </button>
      </div>
    </div>
  );
}

