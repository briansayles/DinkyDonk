/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { useEffect, useId, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getTournamentPageUrl } from "../network-viewer/viewerShare";
import { importCustomAudio } from "../timer/customAudio";
import { bundledSounds, isBundledSound } from "../timer/bundledAudio";

function CustomAudioInput({ label, audio, onImported, onUploadingChange, invokeCommand }) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef(null);
  const filenameId = useId();

  async function handleFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    onUploadingChange(true);
    setError("");
    try {
      onImported(await importCustomAudio(file, invokeCommand));
    } catch (failure) {
      console.error("Could not import custom audio.", failure);
      setError(`Could not import audio: ${failure instanceof Error ? failure.message : String(failure)}`);
    } finally {
      setUploading(false);
      onUploadingChange(false);
    }
  }

  return (
    <div>
      <div className="form-field">
        <span>{label} (WAV or MP3, maximum 5 MB)</span>
        <div className="settings-custom-audio-file">
          <button type="button" aria-label={`Choose ${label.toLowerCase()} file`} aria-describedby={filenameId}
            onClick={() => fileInputRef.current?.click()} disabled={uploading}>Choose file</button>
          <span id={filenameId} aria-live="polite">{uploading ? "Importing audio..." : audio?.name ?? "No file chosen"}</span>
          <input ref={fileInputRef} type="file" accept=".wav,.mp3,audio/wav,audio/mpeg"
            onChange={handleFile} disabled={uploading} hidden />
        </div>
      </div>
      {error && <p className="storage-error" role="alert">{error}</p>}
    </div>
  );
}

function BundledSoundOptions({ selected }) {
  const missing = isBundledSound(selected) && !bundledSounds.some((sound) => sound.value === selected);
  return <>
    {missing && <option value={selected}>Unavailable: {selected.slice("bundled:".length)}</option>}
    {bundledSounds.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
  </>;
}

function SoundOptions({ selected, offLabel = "Off" }) {
  return <>
    <option value="single-ding">Single ding</option>
    <option value="double-ding">Ding ding</option>
    <option value="triple-ding">Ding ding ding</option>
    <option value="alarm-clock">Alarm clock (beep beep beep)</option>
    <option value="hockey-horn">Hockey goal horn</option>
    <option value="train-whistle">Train whistle</option>
    <option value="ship-horn">Ship horn</option>
    <BundledSoundOptions selected={selected} />
    <option value="custom">Custom audio</option>
    <option value="off">{offLabel}</option>
  </>;
}

function PayoutAudioSettings({ title, kind, soundField, audioField, speechField, timerSettings,
  pendingCustom, uploading, selectSound, audioImported, setUploading, setTimerSettings,
  invokeCommand, preview }) {
  return <section className="settings-countdown-warning">
    <h3>{title}</h3>
    <label className="form-field">
      {title} sound
      <select className="settings-sound-select"
        value={pendingCustom[kind] ? "custom" : timerSettings[soundField]}
        disabled={uploading[kind]}
        onChange={(event) => selectSound(event, kind, soundField, audioField)}>
        <SoundOptions selected={timerSettings[soundField]} />
      </select>
    </label>
    {(pendingCustom[kind] || timerSettings[soundField] === "custom") && <CustomAudioInput
      label={`${title} audio`} audio={timerSettings[audioField]} invokeCommand={invokeCommand}
      onImported={(audio) => audioImported(kind, soundField, audioField, audio)}
      onUploadingChange={(busy) => setUploading((current) => ({ ...current, [kind]: busy }))}
    />}
    {speechField && <label className="settings-switch">
      <span>Speak payout message</span>
      <input type="checkbox" role="switch" aria-label={`Speak ${title.toLowerCase()} message`}
        checked={timerSettings[speechField]}
        onChange={(event) => setTimerSettings((current) => ({
          ...current, [speechField]: event.target.checked,
        }))} />
      <span className="settings-switch-track" aria-hidden="true" />
    </label>}
    <button type="button" onClick={preview} disabled={pendingCustom[kind] || uploading[kind]}>
      Test {title.toLowerCase()} sound{speechField && timerSettings[speechField] ? " and speech" : ""}
    </button>
  </section>;
}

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
  previewPayout,
  previewMysteryBounty,
  previewTimerStart,
  previewTimerPause,
  setTimerSettings,
  timerSettings,
  timerSettingsError,
  timerSettingsLoaded,
  invokeCommand = invoke,
}) {
  const [pendingCustom, setPendingCustom] = useState({ level: false, warning: false });
  const [uploading, setUploading] = useState({ level: false, warning: false });

  function selectSound(event, kind, soundField, audioField) {
    const sound = event.target.value;
    const needsFile = sound === "custom" && !timerSettings[audioField];
    setPendingCustom((current) => ({ ...current, [kind]: needsFile }));
    if (!needsFile) {
      setTimerSettings((current) => ({ ...current, [soundField]: sound }));
    }
  }

  function audioImported(kind, soundField, audioField, audio) {
    setTimerSettings((current) => ({ ...current, [soundField]: "custom", [audioField]: audio }));
    setPendingCustom((current) => ({ ...current, [kind]: false }));
  }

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
          value={pendingCustom.level ? "custom" : timerSettings.alarmSound}
          disabled={uploading.level}
          onChange={(event) => selectSound(event, "level", "alarmSound", "alarmCustomAudio")}
        >
          <SoundOptions selected={timerSettings.alarmSound} offLabel="Off (announcement only)" />
        </select>
      </label>
      {(pendingCustom.level || timerSettings.alarmSound === "custom") && <CustomAudioInput
        label="Level-change audio"
        audio={timerSettings.alarmCustomAudio}
        invokeCommand={invokeCommand}
        onImported={(audio) => audioImported("level", "alarmSound", "alarmCustomAudio", audio)}
        onUploadingChange={(busy) => setUploading((current) => ({ ...current, level: busy }))}
      />}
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
        <button type="button" onClick={previewLevelAlarm} disabled={pendingCustom.level || uploading.level}>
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
            value={pendingCustom.warning ? "custom" : timerSettings.countdownWarningSound}
            disabled={uploading.warning}
            onChange={(event) => selectSound(event, "warning", "countdownWarningSound", "countdownWarningCustomAudio")}
          >
            <SoundOptions selected={timerSettings.countdownWarningSound} />
          </select>
        </label>
        {(pendingCustom.warning || timerSettings.countdownWarningSound === "custom") && <CustomAudioInput
          label="Warning audio"
          audio={timerSettings.countdownWarningCustomAudio}
          invokeCommand={invokeCommand}
          onImported={(audio) => audioImported("warning", "countdownWarningSound", "countdownWarningCustomAudio", audio)}
          onUploadingChange={(busy) => setUploading((current) => ({ ...current, warning: busy }))}
        />}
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
        <button type="button" onClick={previewCountdownWarning} disabled={pendingCustom.warning || uploading.warning}>
          Test countdown warning
          {timerSettings.countdownWarningSpeechEnabled &&
            " and announcement"}{" "}
        </button>
      </div>
      <PayoutAudioSettings title="Payout" kind="payout" soundField="payoutSound"
        audioField="payoutCustomAudio" speechField="payoutSpeechEnabled"
        timerSettings={timerSettings} pendingCustom={pendingCustom} uploading={uploading}
        selectSound={selectSound} audioImported={audioImported} setUploading={setUploading}
        setTimerSettings={setTimerSettings} invokeCommand={invokeCommand} preview={previewPayout} />
      <PayoutAudioSettings title="Mystery bounty" kind="bounty" soundField="mysteryBountySound"
        audioField="mysteryBountyCustomAudio" speechField="mysteryBountySpeechEnabled"
        timerSettings={timerSettings} pendingCustom={pendingCustom} uploading={uploading}
        selectSound={selectSound} audioImported={audioImported} setUploading={setUploading}
        setTimerSettings={setTimerSettings} invokeCommand={invokeCommand} preview={previewMysteryBounty} />
              <PayoutAudioSettings title="Timer start" kind="start" soundField="timerStartSound"
                audioField="timerStartCustomAudio"
                timerSettings={timerSettings} pendingCustom={pendingCustom} uploading={uploading}
                selectSound={selectSound} audioImported={audioImported} setUploading={setUploading}
                setTimerSettings={setTimerSettings} invokeCommand={invokeCommand} preview={previewTimerStart} />
              <PayoutAudioSettings title="Timer pause" kind="pause" soundField="timerPauseSound"
                audioField="timerPauseCustomAudio"
                timerSettings={timerSettings} pendingCustom={pendingCustom} uploading={uploading}
                selectSound={selectSound} audioImported={audioImported} setUploading={setUploading}
                setTimerSettings={setTimerSettings} invokeCommand={invokeCommand} preview={previewTimerPause} />
        </div>
      </section>
    </div>
  );
}
