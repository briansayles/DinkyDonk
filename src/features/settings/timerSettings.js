/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { isBundledSound } from "../timer/bundledAudio.js";

export const defaultTimerSettings = {
  alarmSound: "bundled:default end of round.wav",
  alarmCustomAudio: null,
  volume: 0.5,
  spokenAnnouncementEnabled: true,
  announcementVoice: "",
  announcementSpeed: 1,
  countdownWarningSeconds: 10,
  countdownWarningSound: "bundled:default end of round approaching.wav",
  countdownWarningCustomAudio: null,
  countdownWarningSpeechEnabled: false,
  countdownWarningAnnouncement: "{seconds} seconds remaining.",
  payoutSound: "bundled:default payout award.wav",
  payoutCustomAudio: null,
  payoutSpeechEnabled: false,
  mysteryBountySound: "bundled:default mystery bounty award.wav",
  mysteryBountyCustomAudio: null,
  mysteryBountySpeechEnabled: false,
  timerStartSound: "bundled:default timer start.wav",
  timerStartCustomAudio: null,
  timerPauseSound: "bundled:default timer pause.wav",
  timerPauseCustomAudio: null,
  announcement:
    "The blinds are now {smallBlind} and {bigBlind}{antePhrase}.",
  showNetworkViewerQr: true,
  timerBackground: "poker-table",
  timerBackgroundColor: "#35654d",
  timerBackgroundImage: null,
};

const alarmSoundOptions = [
  "single-ding",
  "double-ding",
  "triple-ding",
  "alarm-clock",
  "hockey-horn",
  "train-whistle",
  "ship-horn",
  "off",
  "custom",
];

function normalizeCustomAudio(value) {
  return value && typeof value.id === "string" && typeof value.name === "string"
    ? { id: value.id, name: value.name }
    : null;
}

function normalizeSound(value, fallback) {
  return alarmSoundOptions.includes(value) || isBundledSound(value) ? value : fallback;
}

const timerBackgroundOptions = [
  "cycle",
  "green",
  "blue",
  "navy",
  "burgundy",
  "poker-table",
  "custom-color",
  "custom-image",
];

function normalizeCustomImage(value) {
  return value && typeof value.id === "string" && typeof value.name === "string"
    ? { id: value.id, name: value.name }
    : null;
}

export function normalizeTimerSettings(settings) {
  return {
    alarmSound: normalizeSound(settings?.alarmSound, defaultTimerSettings.alarmSound),
    alarmCustomAudio: normalizeCustomAudio(settings?.alarmCustomAudio),
    volume:
      typeof settings?.volume === "number" && Number.isFinite(settings.volume)
        ? Math.max(0, Math.min(1, settings.volume))
        : defaultTimerSettings.volume,
    spokenAnnouncementEnabled:
      typeof settings?.spokenAnnouncementEnabled === "boolean"
        ? settings.spokenAnnouncementEnabled
        : defaultTimerSettings.spokenAnnouncementEnabled,
    announcementVoice:
      typeof settings?.announcementVoice === "string"
        ? settings.announcementVoice
        : defaultTimerSettings.announcementVoice,
    announcementSpeed:
      typeof settings?.announcementSpeed === "number" &&
      Number.isFinite(settings.announcementSpeed)
        ? Math.max(0.5, Math.min(2, settings.announcementSpeed))
        : defaultTimerSettings.announcementSpeed,
    countdownWarningSeconds:
      typeof settings?.countdownWarningSeconds === "number" &&
      Number.isFinite(settings.countdownWarningSeconds)
        ? Math.max(
            1,
            Math.min(3_600, Math.floor(settings.countdownWarningSeconds)),
          )
        : defaultTimerSettings.countdownWarningSeconds,
    countdownWarningSound: normalizeSound(settings?.countdownWarningSound, defaultTimerSettings.countdownWarningSound),
    countdownWarningCustomAudio: normalizeCustomAudio(settings?.countdownWarningCustomAudio),
    countdownWarningSpeechEnabled:
      typeof settings?.countdownWarningSpeechEnabled === "boolean"
        ? settings.countdownWarningSpeechEnabled
        : defaultTimerSettings.countdownWarningSpeechEnabled,
    countdownWarningAnnouncement:
      typeof settings?.countdownWarningAnnouncement === "string"
        ? settings.countdownWarningAnnouncement
        : defaultTimerSettings.countdownWarningAnnouncement,
    payoutSound: normalizeSound(settings?.payoutSound, defaultTimerSettings.payoutSound),
    payoutCustomAudio: normalizeCustomAudio(settings?.payoutCustomAudio),
    payoutSpeechEnabled: typeof settings?.payoutSpeechEnabled === "boolean"
      ? settings.payoutSpeechEnabled : defaultTimerSettings.payoutSpeechEnabled,
    mysteryBountySound: normalizeSound(settings?.mysteryBountySound, defaultTimerSettings.mysteryBountySound),
    mysteryBountyCustomAudio: normalizeCustomAudio(settings?.mysteryBountyCustomAudio),
    mysteryBountySpeechEnabled: typeof settings?.mysteryBountySpeechEnabled === "boolean"
      ? settings.mysteryBountySpeechEnabled : defaultTimerSettings.mysteryBountySpeechEnabled,
    timerStartSound: normalizeSound(settings?.timerStartSound, defaultTimerSettings.timerStartSound),
    timerStartCustomAudio: normalizeCustomAudio(settings?.timerStartCustomAudio),
    timerPauseSound: normalizeSound(settings?.timerPauseSound, defaultTimerSettings.timerPauseSound),
    timerPauseCustomAudio: normalizeCustomAudio(settings?.timerPauseCustomAudio),
    announcement:
      typeof settings?.announcement === "string"
        ? settings.announcement
        : defaultTimerSettings.announcement,
    showNetworkViewerQr:
      typeof settings?.showNetworkViewerQr === "boolean"
        ? settings.showNetworkViewerQr
        : defaultTimerSettings.showNetworkViewerQr,
    timerBackground: timerBackgroundOptions.includes(settings?.timerBackground)
      ? settings.timerBackground
      : defaultTimerSettings.timerBackground,
    timerBackgroundColor:
      /^#[\da-f]{6}$/i.test(settings?.timerBackgroundColor ?? "")
        ? settings.timerBackgroundColor
        : defaultTimerSettings.timerBackgroundColor,
    timerBackgroundImage: normalizeCustomImage(settings?.timerBackgroundImage),
  };
}
