/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  defaultTimerSettings,
  normalizeTimerSettings,
} from "./timerSettings.js";

test("browser timer QR visibility defaults on and preserves the saved choice", () => {
  assert.equal(defaultTimerSettings.showNetworkViewerQr, true);
  assert.equal(normalizeTimerSettings({}).showNetworkViewerQr, true);
  assert.equal(
    normalizeTimerSettings({ showNetworkViewerQr: false }).showNetworkViewerQr,
    false,
  );
  assert.equal(
    normalizeTimerSettings({ showNetworkViewerQr: "false" }).showNetworkViewerQr,
    true,
  );
});

test("custom sounds and their separate files survive settings normalization", () => {
  const level = { id: "one.wav", name: "level.wav" };
  const warning = { id: "two.mp3", name: "warning.mp3" };
  const settings = normalizeTimerSettings({
    alarmSound: "custom", alarmCustomAudio: level,
    countdownWarningSound: "custom", countdownWarningCustomAudio: warning,
  });
  assert.equal(settings.alarmSound, "custom");
  assert.deepEqual(settings.alarmCustomAudio, level);
  assert.equal(settings.countdownWarningSound, "custom");
  assert.deepEqual(settings.countdownWarningCustomAudio, warning);
  assert.equal(normalizeTimerSettings({}).alarmCustomAudio, null);
});
