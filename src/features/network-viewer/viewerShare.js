/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

export function getTournamentUrl(path, tournamentId) {
  if (tournamentId === null || tournamentId === undefined) return path;
  return `${path}?${new URLSearchParams({ tournament: tournamentId })}`;
}

export function getTournamentPageUrl(base, tournamentId, director = false) {
  if (tournamentId == null || tournamentId === "") {
    throw new Error("A tournament ID is required.");
  }
  const root = base.replace(/\/+$/, "");
  const path = `/tournament/${encodeURIComponent(tournamentId)}`;
  return `${root}${path}${director ? "/td" : ""}`;
}

export function getTimerWindowName(tournamentId) {
  return `dinkydonk-timer-${tournamentId ?? "active"}`;
}

export function openTournamentPageInNewTab(browser, tournamentId, director = false) {
  const tab = browser.open(getTournamentPageUrl("", tournamentId, director), "_blank");
  if (!tab) throw new Error("The browser blocked the new tab.");
  tab.opener = null;
}

export function getRequestedTournamentId({ pathname }) {
  const match = /^\/tournament\/([^/]+)(?:\/td)?\/?$/.exec(pathname);
  if (match) {
    try {
      return decodeURIComponent(match[1]);
    } catch (error) {
      console.error("Invalid tournament ID in URL.", error);
      return match[1];
    }
  }
  return null;
}

function getNetworkShareUrl({ hostname, origin }, tournamentId, director) {
  const host = hostname.toLowerCase();
  if (
    tournamentId == null || tournamentId === "" ||
    host === "localhost" || host.endsWith(".localhost") ||
    /^127(?:\.\d{1,3}){3}$/.test(host) ||
    host === "[::1]" || host === "::1" || host === "0.0.0.0" || host === "[::]"
  ) {
    return null;
  }
  return getTournamentPageUrl(origin, tournamentId, director);
}

export function getViewerShareUrl(location, tournamentId) {
  return getNetworkShareUrl(location, tournamentId, false);
}

export function getDirectorShareUrl(location, tournamentId) {
  return getNetworkShareUrl(location, tournamentId, true);
}
