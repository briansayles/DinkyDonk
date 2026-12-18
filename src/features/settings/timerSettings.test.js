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

test("announcement voice is persisted while older settings use the browser default", () => {
  assert.equal(defaultTimerSettings.announcementVoice, "");
  assert.equal(normalizeTimerSettings({}).announcementVoice, "");
  assert.equal(
    normalizeTimerSettings({ announcementVoice: "Microsoft David" }).announcementVoice,
    "Microsoft David",
  );
  assert.equal(normalizeTimerSettings({ announcementVoice: 42 }).announcementVoice, "");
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

test("bundled audio selections survive normalization without accepting invalid paths", () => {
  const settings = normalizeTimerSettings({
    alarmSound: "bundled:round-end.wav",
    countdownWarningSound: "bundled:warning.mp3",
  });

  assert.equal(settings.alarmSound, "bundled:round-end.wav");
  assert.equal(settings.countdownWarningSound, "bundled:warning.mp3");
  for (const invalid of ["bundled:../secret.wav", "bundled:.hidden.mp3", "bundled:alarm.txt"]) {
    assert.equal(normalizeTimerSettings({ alarmSound: invalid }).alarmSound, defaultTimerSettings.alarmSound);
  }
});

test("uploaded sounds are defaults and audio selections remain independent", () => {
  const defaults = normalizeTimerSettings({});
  assert.equal(defaults.alarmSound, "bundled:default end of round.wav");
  assert.equal(defaults.countdownWarningSound, "bundled:default end of round approaching.wav");
  assert.equal(defaults.payoutSound, "bundled:default payout award.wav");
  assert.equal(defaults.mysteryBountySound, "bundled:default mystery bounty award.wav");
  assert.equal(defaults.timerStartSound, "bundled:default timer start.wav");
  assert.equal(defaults.timerPauseSound, "bundled:default timer pause.wav");
  assert.equal(defaults.payoutSpeechEnabled, false);
  assert.equal(defaults.mysteryBountySpeechEnabled, false);
  const audio = { id: "payout.wav", name: "payout.wav" };
  const selected = normalizeTimerSettings({
    payoutSound: "custom", payoutCustomAudio: audio, payoutSpeechEnabled: true,
    mysteryBountySound: "bundled:bounty.mp3", mysteryBountySpeechEnabled: false,
  });
  assert.equal(selected.payoutSound, "custom");
  assert.deepEqual(selected.payoutCustomAudio, audio);
  assert.equal(selected.payoutSpeechEnabled, true);
  assert.equal(selected.mysteryBountySound, "bundled:bounty.mp3");
  assert.equal(selected.mysteryBountySpeechEnabled, false);
  assert.equal(normalizeTimerSettings({ payoutSound: "bundled:../bad.wav" }).payoutSound, defaults.payoutSound);
  const control = normalizeTimerSettings({
    timerStartSound: "bundled:start.wav", timerPauseSound: "custom", timerPauseCustomAudio: audio,
  });
  assert.equal(control.timerStartSound, "bundled:start.wav");
  assert.deepEqual(control.timerPauseCustomAudio, audio);
});
