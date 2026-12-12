/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getTournamentPageUrl } from "../network-viewer/viewerShare";

function formatSettingsDirectory(directory) {
  const uncPrefix = "\\\\?\\UNC\\";
  if (directory.startsWith(uncPrefix)) {
    return `\\\\${directory.slice(uncPrefix.length)}`;
  }

  const extendedPrefix = "\\\\?\\";
  return directory.startsWith(extendedPrefix)
    ? directory.slice(extendedPrefix.length)
    : directory;
}

function NetworkViewerSettings({ activeTournamentId, showNetworkViewerQr, setTimerSettings, invokeCommand }) {
  const [connection, setConnection] = useState(null);
  const [error, setError] = useState("");

  async function refresh() {
    try {
      const result = await invokeCommand("get_network_viewer_status");
      setConnection(result);
      setError(result.error ?? "");
    } catch (failure) {
      console.error("Could not check network viewer status.", failure);
      setError(`Could not check network viewer status: ${failure}`);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  return (
    <section className="settings-section" aria-labelledby="network-viewer-heading">
      <h2 id="network-viewer-heading">Network settings</h2>      <label className="settings-switch">
        <span>Show QR code for mobile devices on timer?</span>
        <input
          type="checkbox"
          role="switch"
          checked={showNetworkViewerQr}
          onChange={(event) =>
            setTimerSettings((current) => ({
              ...current,
              showNetworkViewerQr: event.target.checked,
            }))
          }
          aria-label="Show QR code for mobile devices on timer"
        />
        <span className="settings-switch-track" aria-hidden="true" />
      </label>
      <p>To allow mobile devices and/or other computers or display devices to connect to DinkyDonk, this computer's firewall needs to allow incoming connections on the port shown below (the port number is the part after the colon).
      <br />If you are running DinkyDonk on this computer ONLY, you may not need to adjust your firewall settings.
      <br />The address and port may change when the app or network restarts.
      </p>
      {connection && connection.urls.length > 0 && (
        <ul>
          {connection.urls.map((url) => (
            <li key={url}>
              <code>{activeTournamentId ? getTournamentPageUrl(url, activeTournamentId) : new URL("app", url).toString()}</code>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p className="storage-error" role="alert">{error}</p>
      )}
      <button type="button" onClick={refresh}>Refresh addresses</button>
    </section>
  );
}

export default function SettingsPanel({
  activeTournamentId,
  databasePath,
  reloadTimerSettings,
  settingsConflict,
  settingsReloading,
  previewCountdownWarning,
  previewLevelAlarm,
  setTimerSettings,
  timerSettings,
  timerSettingsError,
  timerSettingsLoaded,
  invokeCommand = invoke,
}) {
  return (
    <div className="settings-panel">
      {timerSettingsError && (
        <p className="storage-error" role="alert">
          {timerSettingsError}
        </p>
      )}
      {settingsConflict && (
        <button type="button" onClick={reloadTimerSettings} disabled={settingsReloading}>
          Reload saved settings (discard unsaved changes)
        </button>
      )}
      <NetworkViewerSettings
        activeTournamentId={activeTournamentId}
        showNetworkViewerQr={timerSettings.showNetworkViewerQr}
        setTimerSettings={setTimerSettings}
        invokeCommand={invokeCommand}
      />
      <section className="settings-audio-controls" aria-labelledby="settings-audio-heading">
        <h2 id="settings-audio-heading">Audio settings</h2>
        <div className="settings-audio-columns">
        <div className="settings-audio-speed">
        <p>Set the spoken-announcement speed.</p>
        {/* <label className="settings-volume-control">
          <span>Volume</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={timerSettings.volume}
            onChange={(event) =>
              setTimerSettings((current) => ({
                ...current,
                volume: Number(event.target.value),
              }))
            }
            aria-label="Timer volume"
          />
        </label> */}
        <label className="settings-volume-control">
          <span>Announcement Speed</span>
          <input
            type="range"
            min="0.5"
            max="2"
            step="0.05"
            value={timerSettings.announcementSpeed}
            onChange={(event) =>
              setTimerSettings((current) => ({
                ...current,
                announcementSpeed: Number(event.target.value),
              }))
            }
            aria-label="Announcement speed"
          />
          <output>{timerSettings.announcementSpeed.toFixed(2)}×</output>
        </label>
        </div>
      <section className="settings-level-change" aria-labelledby="settings-level-change-heading">
        <h3 id="settings-level-change-heading">Level changes</h3>
        <p>Choose the alarm and spoken announcement used when a new level begins.</p>
      <label className="form-field">
        Level-change alarm
        <select
          className="settings-sound-select"
          value={timerSettings.alarmSound}
          onChange={(event) =>
            setTimerSettings((current) => ({
              ...current,
              alarmSound: event.target.value,
            }))
          }
        >
          <option value="single-ding">Single ding</option>
          <option value="double-ding">Ding ding</option>
          <option value="triple-ding">Ding ding ding</option>
          <option value="alarm-clock">Alarm clock (beep beep beep)</option>
          <option value="hockey-horn">Hockey goal horn</option>
          <option value="train-whistle">Train whistle</option>
          <option value="ship-horn">Ship horn</option>
          <option value="off">Off (announcement only)</option>
        </select>
      </label>
      <label className="settings-switch">
        <span>Spoken announcement</span>
        <input
          type="checkbox"
          role="switch"
          checked={timerSettings.spokenAnnouncementEnabled}
          onChange={(event) =>
            setTimerSettings((current) => ({
              ...current,
              spokenAnnouncementEnabled: event.target.checked,
            }))
          }
          aria-label="Enable spoken announcement"
        />
        <span className="settings-switch-track" aria-hidden="true" />
      </label>
      <label className="form-field">
        Announcement text
        <textarea
          rows="5"
          value={timerSettings.announcement}
          disabled={!(timerSettings.spokenAnnouncementEnabled)}
          title="Use {smallBlind}, {bigBlind}, or {ante} to insert level values. Use {antePhrase} to include “with an ante of [ante]” only when the ante is greater than zero."
          onChange={(event) =>
            setTimerSettings((current) => ({
              ...current,
              announcement: event.target.value,
            }))
          }
        />
      </label>
      <div className="settings-test-controls">
        <button type="button" onClick={previewLevelAlarm}>
          Test alarm
          {timerSettings.spokenAnnouncementEnabled &&
            " and announcement"}{" "}
          (100/200, ante 25)
        </button>
      </div>
      </section>
      <div className="settings-countdown-warning">
        <h3>Level countdown warning</h3>
        <p>Choose an optional alarm and announcement before a level ends.</p>
        <label className="form-field">
          Seconds remaining
          <input
            className="settings-countdown-warning-seconds"
            type="number"
            min="1"
            max="3600"
            step="1"
            value={timerSettings.countdownWarningSeconds}
            onChange={(event) =>
              setTimerSettings((current) => ({
                ...current,
                countdownWarningSeconds: Math.max(
                  1,
                  Math.min(3600, Math.floor(Number(event.target.value) || 1)),
                ),
              }))
            }
          />
        </label>
        <label className="form-field">
          Warning alarm
          <select
            className="settings-sound-select"
            value={timerSettings.countdownWarningSound}
            onChange={(event) =>
              setTimerSettings((current) => ({
                ...current,
                countdownWarningSound: event.target.value,
              }))
            }
          >
            <option value="single-ding">Single ding</option>
            <option value="double-ding">Ding ding</option>
            <option value="triple-ding">Ding ding ding</option>
            <option value="alarm-clock">Alarm clock (beep beep beep)</option>
            <option value="hockey-horn">Hockey goal horn</option>
            <option value="train-whistle">Train whistle</option>
            <option value="ship-horn">Ship horn</option>
            <option value="off">Off</option>
          </select>
        </label>
        <label className="settings-switch">
          <span>Spoken countdown message</span>
          <input
            type="checkbox"
            role="switch"
            checked={timerSettings.countdownWarningSpeechEnabled}
            onChange={(event) =>
              setTimerSettings((current) => ({
                ...current,
                countdownWarningSpeechEnabled: event.target.checked,
              }))
            }
            aria-label="Enable spoken countdown message"
          />
          <span className="settings-switch-track" aria-hidden="true" />
        </label>
        <label className="form-field">
          Countdown message
          <textarea
            rows="2"
            value={timerSettings.countdownWarningAnnouncement}
            disabled={!timerSettings.countdownWarningSpeechEnabled}
            title="Use {seconds} to insert the configured countdown."
            onChange={(event) =>
              setTimerSettings((current) => ({
                ...current,
                countdownWarningAnnouncement: event.target.value,
              }))
            }
          />
        </label>
        <button type="button" onClick={previewCountdownWarning}>
          Test countdown warning
          {timerSettings.countdownWarningSpeechEnabled &&
            " and announcement"}{" "}
        </button>
      </div>
        </div>
      </section>
    </div>
  );
}
