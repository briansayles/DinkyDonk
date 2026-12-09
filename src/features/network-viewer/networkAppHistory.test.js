/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {
  getNetworkAppHistoryState,
  pushNetworkAppHistoryState,
  replaceNetworkAppHistoryState,
} from "./networkAppHistory.js";

test("network app history entries preserve unrelated state and store the requested view", () => {
  const previousWindow = globalThis.window;
  let state = { unrelated: "preserved" };
  globalThis.window = {
    history: {
      get state() {
        return state;
      },
      pushState(nextState) {
        state = nextState;
      },
      replaceState(nextState) {
        state = nextState;
      },
    },
    location: { href: "http://localhost/app" },
  };

  try {
    pushNetworkAppHistoryState("Tournaments", "editor", "tournament-1");
    assert.deepEqual(getNetworkAppHistoryState(), {
      tab: "Tournaments",
      view: "editor",
      editorId: "tournament-1",
    });
    assert.equal(state.unrelated, "preserved");

    replaceNetworkAppHistoryState("Settings");
    assert.deepEqual(getNetworkAppHistoryState(), {
      tab: "Settings",
      view: "tab",
    });
    assert.equal(state.unrelated, "preserved");
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});
