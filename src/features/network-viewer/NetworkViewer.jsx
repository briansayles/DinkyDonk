/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { formatChipNumber, formatCurrency, isMysteryBountyTriggered, sortChips, sortLevels } from "../../domain/tournament";
import { defaultTimerSettings, normalizeTimerSettings } from "../settings/timerSettings";
import TimerPanel, { GetDinkyDonkLink, SupportDinkyDonkLink } from "../timer/TimerPanel";
import TimerIcon from "../timer/TimerIcon";
import { getDisplayedTimerMessage, getMysteryBountyMessage, getTimerMessages } from "../timer/timerMessages";
import { useTimer } from "../timer/useTimer";
import { getViewerSummary, updateViewerPayoutNotifications } from "./viewerSummary";
import { getRequestedTournamentId, getTimerWindowName, getTournamentUrl, getViewerShareUrl } from "./viewerShare";
import { startViewerWakeLock } from "./viewerWakeLock";
import {
  applySpeechVoice,
  loadBrowserSpeechSpeed,
  loadBrowserVoice,
  saveBrowserSpeechSpeed,
  saveBrowserVoice,
} from "../timer/speechSynthesis";
import { customBackgroundImageUrl } from "../timer/customBackgroundImage";

const TIMER_ANCHOR_DRIFT_THRESHOLD_MS = 2_000;
const VIEWER_SYNC_INTERVAL_MS = 1_000;

export default function NetworkViewer() {
  const tournamentId = getRequestedTournamentId(window.location);
  const [tournament, setTournament] = useState(null);
  const [payoutNotifications, setPayoutNotifications] = useState([]);
  const previousPayoutSnapshot = useRef(null);
  const [showNetworkViewerQr, setShowNetworkViewerQr] = useState(false);
  const [status, setStatus] = useState({ message: "Connecting to the desktop app...", missing: false });
  const [audioSettings, setAudioSettings] = useState(defaultTimerSettings);
  const [volume, setVolume] = useState(defaultTimerSettings.volume);
  const [announcementVoice, setAnnouncementVoice] = useState(() =>
    loadBrowserVoice(window.localStorage)
  );
  const [announcementSpeed, setAnnouncementSpeed] = useState(() =>
    loadBrowserSpeechSpeed(window.localStorage)
  );
  const [speechVoices, setSpeechVoices] = useState([]);
  const [voiceTestError, setVoiceTestError] = useState("");
  const [audioControlsOpen, setAudioControlsOpen] = useState(false);
  const lastVolume = useRef(defaultTimerSettings.volume);
  const audioControlsRef = useRef(null);
  const browserLanguages = navigator.languages?.length
    ? navigator.languages
    : [navigator.language].filter(Boolean);
  const filteredSpeechVoices = speechVoices.filter((voice) =>
    browserLanguages.some((language) =>
      voice.lang.toLowerCase() === language.toLowerCase() ||
      voice.lang.toLowerCase().split("-")[0] === language.toLowerCase().split("-")[0]
    )
  ).sort((first, second) => {
    const naturalVoicePattern = /(natural|enhanced|premium|neural|siri|online)/i;
    const firstNatural = naturalVoicePattern.test(`${first.name} ${first.voiceURI}`);
    const secondNatural = naturalVoicePattern.test(`${second.name} ${second.voiceURI}`);
    if (firstNatural !== secondNatural) return firstNatural ? -1 : 1;
    const exactLocale = (voice) => browserLanguages.some((language) =>
      voice.lang.toLowerCase() === language.toLowerCase()
    );
    if (exactLocale(first) !== exactLocale(second)) return exactLocale(first) ? -1 : 1;
    return first.name.localeCompare(second.name, undefined, { sensitivity: "base" });
  });
  const viewerTimerSettings = useMemo(
    () => ({ ...audioSettings, announcementSpeed, announcementVoice, volume }),
    [audioSettings, announcementSpeed, announcementVoice, volume],
  );

  function timerTextColor(backgroundColor) {
    const red = Number.parseInt(backgroundColor.slice(1, 3), 16);
    const green = Number.parseInt(backgroundColor.slice(3, 5), 16);
    const blue = Number.parseInt(backgroundColor.slice(5, 7), 16);
    const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    return luminance > 150 ? "#17232a" : "#ffffff";
  }

  useEffect(() => {
    const synthesis = window.speechSynthesis;
    if (!synthesis) return undefined;
    const refreshVoices = () => setSpeechVoices(synthesis.getVoices());
    refreshVoices();
    synthesis.addEventListener("voiceschanged", refreshVoices);
    return () => synthesis.removeEventListener("voiceschanged", refreshVoices);
  }, []);

  useEffect(() => {
    if (!audioControlsOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!audioControlsRef.current?.contains(event.target)) {
        setAudioControlsOpen(false);
      }
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setAudioControlsOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [audioControlsOpen]);

  function selectAnnouncementVoice(event) {
    const voiceUri = event.target.value;
    setAnnouncementVoice(voiceUri);
    saveBrowserVoice(window.localStorage, voiceUri);
    setVoiceTestError("");
  }

  function testAnnouncementVoice() {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      setVoiceTestError("Speech synthesis is not available in this browser.");
      return;
    }
    const utterance = new window.SpeechSynthesisUtterance(
      "Dinky Donk. This is a voice preview.",
    );
    utterance.rate = announcementSpeed;
    utterance.volume = volume;
    applySpeechVoice(utterance, window.speechSynthesis, announcementVoice);
    utterance.onerror = (event) => setVoiceTestError(
      `Could not play the voice preview: ${event.error || "unknown error"}.`,
    );
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setVoiceTestError("");
  }

  useEffect(() => {
    const previous = previousPayoutSnapshot.current;
    setPayoutNotifications((pending) => updateViewerPayoutNotifications(previous, tournament, pending));
    previousPayoutSnapshot.current = tournament;
  }, [tournament]);

  useEffect(() => {
    // Lets the director's "Open timer" link find and reuse this tab.
    window.name = getTimerWindowName(tournamentId);
  }, [tournamentId]);

  useEffect(() => {
    if (!tournament?.timerIsRunning) return undefined;
    return startViewerWakeLock({
      wakeLock: navigator.wakeLock,
      isSecureContext: window.isSecureContext,
      document,
    });
  }, [tournament?.timerIsRunning]);

  useEffect(() => {
    let active = true;
    let timeout;
    let controller;

    async function synchronize() {
      controller = new AbortController();
      const requestTimeout = window.setTimeout(() => controller.abort(), 5000);
      try {
        const response = await fetch(getTournamentUrl("/api/timer", tournamentId), { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(`Server returned ${response.status}`);
        const viewerSnapshot = await response.json();
        if (!active) return;
        const snapshot = viewerSnapshot.tournament;
        setShowNetworkViewerQr(viewerSnapshot.showNetworkViewerQr);
        setAudioSettings(normalizeTimerSettings(viewerSnapshot.audioSettings));
        const now = Date.now();
        setTournament((previous) => {
          if (!snapshot) return null;

          const previousElapsedMs =
            previous?.timerIsRunning && previous.timerStartedAt !== null
              ? previous.timerElapsedMs + now - previous.timerStartedAt
              : null;
          const shouldResetAnchor =
            snapshot.running &&
            (
              !previous?.timerIsRunning ||
              previous.id !== snapshot.id ||
              previousElapsedMs === null ||
              Math.abs(snapshot.elapsedMs - previousElapsedMs) >
                TIMER_ANCHOR_DRIFT_THRESHOLD_MS
            );

          return {
            ...snapshot,
            levels: sortLevels(snapshot.levels),
            chips: sortChips(snapshot.chips),
            timerElapsedMs:
              snapshot.running && !shouldResetAnchor
                ? previous.timerElapsedMs
                : snapshot.elapsedMs,
            timerIsRunning: snapshot.running,
            timerStartedAt: snapshot.running
              ? shouldResetAnchor
                ? now
                : previous.timerStartedAt
              : null,
          };
        });
        setStatus({
          message: snapshot ? "" : tournamentId === null
            ? "No active tournament. Select one in the desktop app."
            : "Tournament not found. It may have been deleted.",
          missing: !snapshot,
        });
      } catch (error) {
        if (active) {
          console.error("Could not synchronize the timer.", error);
          setStatus({ message: "Connection lost. The displayed timer may be out of date; retrying...", missing: false });
        }
      } finally {
        window.clearTimeout(requestTimeout);
        if (active) timeout = window.setTimeout(synchronize, VIEWER_SYNC_INTERVAL_MS);
      }
    }

    synchronize();
    return () => {
      active = false;
      controller?.abort();
      window.clearTimeout(timeout);
    };
  }, [tournamentId]);

  const summary = useMemo(() => tournament ? getViewerSummary(tournament) : null, [tournament]);
  const payoutTotal = summary?.payouts.reduce((total, payout) => total + payout, 0) ?? 0;
  const { messages, averageChipstackMessage } = getTimerMessages({
    name: tournament?.name,
    startingPlayers: tournament?.buyinCount ?? 0,
    totalEntries: summary?.totalEntries ?? 0,
    totalPrizePool: summary?.totalPrizePool ?? 0,
    effectivePayoutPlaces: summary?.effectivePayoutPlaces ?? 0,
    allowPayoutOverride: tournament?.allowPayoutOverride ?? false,
    payoutPlaces: tournament?.payoutPlaces ?? 0,
    payouts: tournament?.payouts ?? [],
    remainingPlayers: summary?.remainingPlayers ?? 0,
    averageChipstack: summary?.averageChipstack ?? 0,
    mysteryBountyMessage: getMysteryBountyMessage(tournament),
  });
  const timer = useTimer({
    activeTab: "Timer",
    activeTournament: tournament,
    timerMessages: messages,
    timerSettings: viewerTimerSettings,
    readOnly: true,
    payoutNotification: payoutNotifications[0],
    onPayoutNotificationComplete: () => setPayoutNotifications((pending) => pending.slice(1)),
  });
  const bountyTriggered = isMysteryBountyTriggered({
    tournament,
    elapsedMs: timer.currentElapsedMs,
    startingPlayers: tournament?.buyinCount,
    remainingPlayers: summary?.remainingPlayers,
    effectivePayoutPlaces: summary?.effectivePayoutPlaces,
  });
  const displayedMessage = getDisplayedTimerMessage(
    timer.activeTimerMessage, timer.activeTimerMessageIndex, messages,
    averageChipstackMessage, summary?.averageChipstack ?? 0, timer.currentLevel,
  );
  const message = bountyTriggered && displayedMessage === getMysteryBountyMessage(tournament)
    ? getMysteryBountyMessage(tournament, true)
    : displayedMessage;
  const viewerUrl = getViewerShareUrl(window.location, tournamentId ?? tournament?.id);
  const viewerShare = !showNetworkViewerQr ? null : !viewerUrl ? (
    <p className="network-viewer-share-warning">
      Open the viewer using a network address to share it.
    </p>
  ) : (
    <a className="network-viewer-share" href={viewerUrl} aria-label={`Scan to open the timer at ${viewerUrl}`}>
      <QRCodeSVG value={viewerUrl} size={160} marginSize={4} aria-hidden="true" />
      <span>Scan for Mobile Timer</span>
    </a>
  );

  return (
    <section
      ref={timer.timerPanelRef}
      className={`tab-panel timer-tab-panel network-viewer${timer.startedAt !== null ? " timer-tab-panel-active" : ""}`}
      data-timer-background={audioSettings.timerBackground}
      style={{
        "--timer-color-offset": `-${Math.floor(timer.currentElapsedMs ?? 0) % 240_000}ms`,
        "--timer-custom-background-color": audioSettings.timerBackgroundColor,
        "--timer-custom-text-color": timerTextColor(audioSettings.timerBackgroundColor),
        "--timer-custom-background-image": audioSettings.timerBackgroundImage
          ? `url("${customBackgroundImageUrl(audioSettings.timerBackgroundImage.id)}")`
          : "none",
      }}
      aria-label="Read-only tournament timer"
    >
      {status.message && <p className="network-viewer-status" role="status">
        {status.message} {status.missing && <a href="/app">Go to home page</a>}
      </p>}
      {timer.timerFullscreenError && <p className="timer-fullscreen-error" role="alert">{timer.timerFullscreenError}</p>}
      {tournament && (
        <div className="active-structure-panel timer-panel-content">
          <TimerPanel
            activeTimerMessage={message}
            activeTimerMessageIndex={timer.activeTimerMessageIndex}
            timerMessageCount={messages.length}
            payoutNotification={payoutNotifications[0]}
            currentLevel={timer.currentLevel}
            headerActions={
              <div ref={audioControlsRef} className="network-viewer-sound-controls">
                <button className="timer-qr-fullscreen-button" type="button"
                  onClick={() => {
                    if (!timer.viewerAudioEnabled) {
                      void timer.enableViewerAudio();
                    }
                    setAudioControlsOpen((open) => !open);
                  }}
                  aria-label={!timer.viewerAudioEnabled ? "Enable sound" : audioControlsOpen ? "Hide audio controls" : "Show audio controls"}
                  aria-expanded={audioControlsOpen}
                  title={!timer.viewerAudioEnabled ? "Enable sound" : audioControlsOpen ? "Hide audio controls" : "Show audio controls"}>
                  <TimerIcon name={!timer.viewerAudioEnabled || volume === 0 ? "muted" : "volume"} />
                </button>
                {audioControlsOpen && <div className="network-viewer-sound-popover">
                  <label className="network-viewer-volume-control">
                    <span>Volume: {Math.round(volume * 100)}%</span>
                    <span className="network-viewer-volume-row">
                      <button
                        className="network-viewer-mute-button"
                        type="button"
                        aria-label={volume > 0 ? "Mute sound" : "Unmute sound"}
                        title={volume > 0 ? "Mute sound" : "Unmute sound"}
                        onClick={() => {
                          if (volume > 0) {
                            lastVolume.current = volume;
                            setVolume(0);
                          } else {
                            setVolume(lastVolume.current);
                          }
                        }}
                      >
                        <TimerIcon name={volume === 0 ? "muted" : "volume"} />
                      </button>
                      <input
                        type="range"
                        disabled={!timer.viewerAudioEnabled}
                        min="0"
                        max="1"
                        step="0.01"
                        value={volume}
                        onChange={(event) => {
                          const nextVolume = Number(event.target.value);
                          if (nextVolume > 0) lastVolume.current = nextVolume;
                          setVolume(nextVolume);
                        }}
                        aria-label="Viewer volume"
                      />
                    </span>
                  </label>
                  <label>
                    <span>Announcement voice</span>
                    <select
                      value={announcementVoice}
                      onChange={selectAnnouncementVoice}
                      aria-label="Announcement voice"
                      title="Stored only in this browser"
                    >
                      <option value="">Automatic (Browser Default)</option>
                      {announcementVoice &&
                        !filteredSpeechVoices.some((voice) => voice.voiceURI === announcementVoice) &&
                        <option value={announcementVoice}>Unavailable voice — using automatic</option>}
                      {filteredSpeechVoices.map((voice) => (
                        <option key={voice.voiceURI} value={voice.voiceURI}>
                          {voice.name} ({voice.lang})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="network-viewer-speech-speed">
                    <span>Speech speed: {announcementSpeed.toFixed(2)}×</span>
                    <input
                      type="range"
                      min="0.5"
                      max="2"
                      step="0.05"
                      value={announcementSpeed}
                      onChange={(event) => {
                        const speed = Number(event.target.value);
                        setAnnouncementSpeed(speed);
                        saveBrowserSpeechSpeed(window.localStorage, speed);
                      }}
                      aria-label="Announcement speed"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={testAnnouncementVoice}
                    disabled={!window.speechSynthesis || volume === 0}
                  >Test Voice</button>
                  {voiceTestError && <p className="network-viewer-voice-error" role="alert">
                    {voiceTestError}
                  </p>}
                </div>}
              </div>
            }
            hideQrLinks
            hourProgress={timer.hourProgress}
            minuteProgress={timer.minuteProgress}
            nextLevel={timer.nextLevel}
            onFinishChipAnimation={timer.finishTimerChipAnimation}
            onToggleFullscreen={timer.toggleTimerFullscreen}
            progressColor={timer.progressColor}
            secondProgress={timer.secondProgress}
            startedAt={timer.startedAt}
            timerChips={timer.timerChips}
            timerIsFullscreen={timer.timerIsFullscreen}
            totalDurationMs={timer.totalDurationMs}
          >
            <div className="timer-right-middle timer-entry-column network-viewer-summary">
              <div className="network-viewer-qr-links">
                <GetDinkyDonkLink />
                {viewerShare}
                <SupportDinkyDonkLink />
              </div>
              <dl>
                <dt>Chips in play</dt><dd>{formatChipNumber(summary.totalChipsInPlay)}</dd>
                <dt>Starting players</dt><dd>{formatChipNumber(tournament.buyinCount)}</dd>
                <dt>Players remaining</dt><dd>{formatChipNumber(summary.remainingPlayers)}</dd>
                <dt>Players paid</dt><dd>{formatChipNumber(summary.effectivePayoutPlaces)}</dd>
                {tournament.bountiesEnabled && <>
                  <dt className={bountyTriggered ? "timer-bounty-pulse" : undefined}>Bounty prize pool</dt>
                  <dd className={bountyTriggered ? "timer-bounty-pulse" : undefined}>{formatCurrency(summary.bountyPrizePool)}</dd>
                </>}
              </dl>
              <section className="network-viewer-payouts" aria-label="Payouts">
                <hr className="network-viewer-payouts-divider" />
                <div className="timer-payout-table-scroll network-viewer-payout-table-scroll" role="region" aria-label="Payout table">
                  <table className="timer-payout-table network-viewer-payout-table">
                    <thead>
                      <tr><th scope="col">Place</th><th scope="col">Player</th><th scope="col">Payout</th></tr>
                    </thead>
                    <tbody tabIndex={0}>
                      {summary.payouts.map((payout, index) => (
                        <tr key={index}>
                          <th scope="row">{index + 1}</th>
                          <td className="timer-payout-player">{tournament.revealedPrizePayouts?.find((prize) =>
                            prize.place === index + 1
                          )?.playerName ?? ""}</td>
                          <td>{formatCurrency(payout)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <th scope="row">Total</th>
                        <td></td>
                        <td className="timer-payout-total">
                          {formatCurrency(payoutTotal)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </section>
            </div>
            {timer.viewerAudioError && <div className="timer-bottom-center network-viewer-audio">
              <p role="alert">{timer.viewerAudioError}</p>
            </div>}
          </TimerPanel>
        </div>
      )}
      {!tournament && showNetworkViewerQr && (
        <div className="network-viewer-share-empty">{viewerShare}</div>
      )}
    </section>
  );
}
