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
import { importCustomBackgroundImage } from "../timer/customBackgroundImage";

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
    <option value="off">{offLabel}</option>
    <option value="custom">Custom audio</option>
    <BundledSoundOptions selected={selected} />
    <option value="single-ding">Beep</option>
    <option value="double-ding">Beep beep</option>
    <option value="triple-ding">Beep beep beep</option>
    <option value="alarm-clock">Alarm clock</option>
    <option value="hockey-horn">Air horn</option>
    <option value="train-whistle">Train whistle</option>
    <option value="ship-horn">Ship's horn (deep)</option>
  </>;
}

function PayoutAudioSettings({ title, kind, soundField, audioField, speechField, timerSettings,
  pendingCustom, uploading, selectSound, audioImported, setUploading, setTimerSettings,
  invokeCommand, preview, secondsField, textField, textTitle, offLabel }) {
  return <section className="settings-audio-event-row" aria-label={`${title} audio`}>
    <h3>{title}</h3>
    <label className="form-field settings-audio-event-sound">
      <span className="settings-visually-hidden">{title} sound</span>
      <select className="settings-sound-select"
        value={pendingCustom[kind] ? "custom" : timerSettings[soundField]}
        disabled={uploading[kind]}
        onChange={(event) => selectSound(event, kind, soundField, audioField)}>
        <SoundOptions selected={timerSettings[soundField]} offLabel={offLabel} />
      </select>
    </label>
    {(pendingCustom[kind] || timerSettings[soundField] === "custom") && <div className="settings-audio-event-custom">
      <CustomAudioInput
        label={`${title} audio`} audio={timerSettings[audioField]} invokeCommand={invokeCommand}
        onImported={(audio) => audioImported(kind, soundField, audioField, audio)}
        onUploadingChange={(busy) => setUploading((current) => ({ ...current, [kind]: busy }))}
      />
    </div>}
    {speechField ? <label className="settings-switch">
      <span className="settings-visually-hidden">Speak {title.toLowerCase()} message</span>
      <input type="checkbox" role="switch" aria-label={`Speak ${title.toLowerCase()} message`}
        checked={timerSettings[speechField]}
        onChange={(event) => setTimerSettings((current) => ({
          ...current, [speechField]: event.target.checked,
        }))} />
      <span className="settings-switch-track" aria-hidden="true" />
    </label> : <span className="settings-audio-event-speech-placeholder" aria-hidden="true" />}
    {secondsField ? <label className="form-field settings-audio-event-seconds">
      <span className="settings-visually-hidden">Seconds remaining for {title.toLowerCase()}</span>
      <input
        className="settings-countdown-warning-seconds"
        type="number"
        min="1"
        max="3600"
        step="1"
        value={timerSettings[secondsField]}
        onChange={(event) => setTimerSettings((current) => ({
          ...current,
          [secondsField]: Math.max(1, Math.min(3600, Math.floor(Number(event.target.value) || 1))),
        }))}
      />
    </label> : <span className="settings-audio-event-seconds-placeholder" aria-hidden="true" />}
    {textField && speechField ? <label className="form-field settings-audio-event-text">
      <span className="settings-visually-hidden">{title} spoken text</span>
      <textarea
        rows="2"
        value={timerSettings[textField]}
        disabled={!timerSettings[speechField]}
        title={textTitle}
        onChange={(event) => setTimerSettings((current) => ({
          ...current, [textField]: event.target.value,
        }))}
      />
    </label> : <span className="settings-audio-event-text-placeholder" aria-hidden="true" />}
    <div className="settings-audio-event-actions">
      <button type="button" onClick={preview} disabled={pendingCustom[kind] || uploading[kind]}>
        Preview
      </button>
    </div>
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
      <h2 id="network-viewer-heading">Network settings</h2>
      {/* <p>This program is reachable at the following address:
      {connection && connection.urls.length > 0 && (
        <ul>
          {connection.urls.map((url) => (
            <li key={url}>
              <code>{new URL("app", url).toString()}</code>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p className="storage-error" role="alert">{error}</p>
      )}
      <button type="button" onClick={refresh}>Refresh</button>
      </p> */}
      <p className="font-weight-bold"><strong>To allow other devices to connect to DinkyDonk, the host computer's firewall needs to allow incoming TCP connections on port {connection && connection.urls.length > 0 ? new URL("app", connection.urls[0]).port : "the port shown above"}.</strong>
      </p>
      <p>If you are accessing DinkyDonk only from this computer, you DO NOT need to adjust your firewall settings.
      </p>
      <label className="settings-switch">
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
    </section>
  );
}

function TimerBackgroundSettings({ timerSettings, setTimerSettings, invokeCommand }) {
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  async function importImage(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      const image = await importCustomBackgroundImage(file, invokeCommand);
      setTimerSettings((current) => ({
        ...current,
        timerBackground: "custom-image",
        timerBackgroundImage: image,
      }));
    } catch (failure) {
      console.error("Could not import timer background image.", failure);
      setError(`Could not import image: ${failure instanceof Error ? failure.message : String(failure)}`);
    } finally {
      setUploading(false);
    }
  }

  return <section className="settings-section" aria-labelledby="timer-background-heading">
    <h2 id="timer-background-heading">Timer background</h2>
    <div className="settings-timer-background-row">
      <label className="form-field">
        <span>Background</span>
        <select
          value={timerSettings.timerBackground}
          disabled={uploading}
          onChange={(event) => setTimerSettings((current) => ({
            ...current,
            timerBackground: event.target.value,
          }))}
        >
          <option value="poker-table">Poker Table (default)</option>
          <option value="cycle">Changing colors</option>
          <option value="custom-color">Custom color...</option>
          <option value="custom-image">Custom image...</option>
          {/* <option value="green">Green</option>
          <option value="blue">Blue</option>
          <option value="navy">Navy</option>
          <option value="burgundy">Burgundy</option> */}
        </select>
      </label>
      {timerSettings.timerBackground === "custom-color" && <label className="form-field">
        <span>Custom color</span>
        <input
          type="color"
          value={timerSettings.timerBackgroundColor}
          onChange={(event) => setTimerSettings((current) => ({
            ...current,
            timerBackgroundColor: event.target.value,
          }))}
        />
      </label>}
      {timerSettings.timerBackground === "custom-image" && <div className="form-field settings-background-image-field">
        <span>Custom image (PNG, JPEG, or WebP, maximum 5 MB)</span>
        <div className="settings-custom-audio-file">
          <button type="button" disabled={uploading} onClick={() => fileInputRef.current?.click()}>Choose image</button>
          <span aria-live="polite">
            {uploading ? "Importing image..." : timerSettings.timerBackgroundImage?.name ?? "No file chosen"}
          </span>
        </div>
        <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
          hidden disabled={uploading} onChange={importImage} />
      </div>}
    </div>
    {error && <p className="storage-error" role="alert">{error}</p>}
  </section>;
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
      <TimerBackgroundSettings
        timerSettings={timerSettings}
        setTimerSettings={setTimerSettings}
        invokeCommand={invokeCommand}
      />
      <section className="settings-audio-controls" aria-labelledby="settings-audio-heading">
        <h2 id="settings-audio-heading">Audio settings</h2>
        <div className="settings-audio-events">
          <div className="settings-audio-event-header" aria-hidden="true">
            <span>Event</span>
            <span>Sound</span>
            <span>Warning seconds</span>
            <span>Speech</span>
            <span>Spoken text</span>
            <span>Preview</span>
          </div>
          <PayoutAudioSettings title="Level change" kind="level" soundField="alarmSound"
            audioField="alarmCustomAudio" speechField="spokenAnnouncementEnabled" textField="announcement"
            offLabel="Off (announcement only)" textTitle="Use {smallBlind}, {bigBlind}, or {ante} to insert level values. Use {antePhrase} to include “with an ante of [ante]” only when the ante is greater than zero."
            timerSettings={timerSettings} pendingCustom={pendingCustom} uploading={uploading}
            selectSound={selectSound} audioImported={audioImported} setUploading={setUploading}
            setTimerSettings={setTimerSettings} invokeCommand={invokeCommand} preview={previewLevelAlarm} />
          <PayoutAudioSettings title="Level countdown warning" kind="warning" soundField="countdownWarningSound"
            audioField="countdownWarningCustomAudio" speechField="countdownWarningSpeechEnabled"
            secondsField="countdownWarningSeconds" textField="countdownWarningAnnouncement"
            textTitle="Use {seconds} to insert the configured countdown."
            timerSettings={timerSettings} pendingCustom={pendingCustom} uploading={uploading}
            selectSound={selectSound} audioImported={audioImported} setUploading={setUploading}
            setTimerSettings={setTimerSettings} invokeCommand={invokeCommand} preview={previewCountdownWarning} />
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
