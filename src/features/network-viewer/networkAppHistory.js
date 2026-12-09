/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

const historyStateKey = "__dinkyDonkNetworkApp";

export function getNetworkAppHistoryState(state = window.history.state) {
  const navigation = state?.[historyStateKey];
  return navigation && typeof navigation === "object" ? navigation : null;
}

function updateHistoryState(method, tab, view, editorId) {
  const currentState = window.history.state;
  const nextState =
    currentState && typeof currentState === "object" && !Array.isArray(currentState)
      ? { ...currentState }
      : {};
  nextState[historyStateKey] = {
    tab,
    view,
    ...(editorId == null ? {} : { editorId }),
  };
  window.history[method](nextState, "", window.location.href);
}

export function pushNetworkAppHistoryState(tab, view = "tab", editorId) {
  updateHistoryState("pushState", tab, view, editorId);
}

export function replaceNetworkAppHistoryState(tab, view = "tab", editorId) {
  updateHistoryState("replaceState", tab, view, editorId);
}
