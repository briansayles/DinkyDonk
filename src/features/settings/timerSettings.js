/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

export const defaultTimerSettings = {
  alarmSound: "triple-ding",
  alarmCustomAudio: null,
  volume: 0.5,
  spokenAnnouncementEnabled: true,
  announcementSpeed: 1,
  countdownWarningSeconds: 10,
  countdownWarningSound: "single-ding",
  countdownWarningCustomAudio: null,
  countdownWarningSpeechEnabled: false,
  countdownWarningAnnouncement: "{seconds} seconds remaining.",
  announcement:
    "The blinds are now {smallBlind} and {bigBlind}{antePhrase}.",
  showNetworkViewerQr: true,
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

export function normalizeTimerSettings(settings) {
  return {
    alarmSound: alarmSoundOptions.includes(settings?.alarmSound)
      ? settings.alarmSound
      : defaultTimerSettings.alarmSound,
    alarmCustomAudio: normalizeCustomAudio(settings?.alarmCustomAudio),
    volume:
      typeof settings?.volume === "number" && Number.isFinite(settings.volume)
        ? Math.max(0, Math.min(1, settings.volume))
        : defaultTimerSettings.volume,
    spokenAnnouncementEnabled:
      typeof settings?.spokenAnnouncementEnabled === "boolean"
        ? settings.spokenAnnouncementEnabled
        : defaultTimerSettings.spokenAnnouncementEnabled,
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
    countdownWarningSound: alarmSoundOptions.includes(
      settings?.countdownWarningSound,
    )
      ? settings.countdownWarningSound
      : defaultTimerSettings.countdownWarningSound,
    countdownWarningCustomAudio: normalizeCustomAudio(settings?.countdownWarningCustomAudio),
    countdownWarningSpeechEnabled:
      typeof settings?.countdownWarningSpeechEnabled === "boolean"
        ? settings.countdownWarningSpeechEnabled
        : defaultTimerSettings.countdownWarningSpeechEnabled,
    countdownWarningAnnouncement:
      typeof settings?.countdownWarningAnnouncement === "string"
        ? settings.countdownWarningAnnouncement
        : defaultTimerSettings.countdownWarningAnnouncement,
    announcement:
      typeof settings?.announcement === "string"
        ? settings.announcement
        : defaultTimerSettings.announcement,
    showNetworkViewerQr:
      typeof settings?.showNetworkViewerQr === "boolean"
        ? settings.showNetworkViewerQr
        : defaultTimerSettings.showNetworkViewerQr,
  };
}
