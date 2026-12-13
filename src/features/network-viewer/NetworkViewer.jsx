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
import TimerPanel from "../timer/TimerPanel";
import TimerIcon from "../timer/TimerIcon";
import { getDisplayedTimerMessage, getTimerMessages } from "../timer/timerMessages";
import { useTimer } from "../timer/useTimer";
import { getNewRevealedMysteryBounties, getViewerSummary } from "./viewerSummary";
import { getRequestedTournamentId, getTimerWindowName, getTournamentUrl, getViewerShareUrl } from "./viewerShare";
import { startViewerWakeLock } from "./viewerWakeLock";

const TIMER_ANCHOR_DRIFT_THRESHOLD_MS = 2_000;
const VIEWER_SYNC_INTERVAL_MS = 1_000;

export default function NetworkViewer() {
  const tournamentId = getRequestedTournamentId(window.location);
  const [tournament, setTournament] = useState(null);
  const [bountyNotifications, setBountyNotifications] = useState([]);
  const previousBountySnapshot = useRef(null);
  const [showNetworkViewerQr, setShowNetworkViewerQr] = useState(false);
  const [status, setStatus] = useState({ message: "Connecting to the desktop app...", missing: false });
  const [audioSettings, setAudioSettings] = useState(defaultTimerSettings);
  const [volume, setVolume] = useState(defaultTimerSettings.volume);
  const lastVolume = useRef(defaultTimerSettings.volume);
  const viewerTimerSettings = useMemo(() => ({ ...audioSettings, volume }), [audioSettings, volume]);

  useEffect(() => {
    const previous = previousBountySnapshot.current;
    if (!tournament || previous?.id !== tournament.id ||
        (previous.revealedMysteryBounties?.length > 0 &&
          !tournament.revealedMysteryBounties?.length)) {
      setBountyNotifications([]);
    } else {
      const newBounties = getNewRevealedMysteryBounties(previous, tournament);
      if (newBounties.length) {
        setBountyNotifications((pending) => [...pending, ...newBounties]);
      }
    }
    previousBountySnapshot.current = tournament;
  }, [tournament]);

  useEffect(() => {
    // Lets the director's "View timer" link find and reuse this tab.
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
  });
  const timer = useTimer({
    activeTab: "Timer",
    activeTournament: tournament,
    timerMessages: messages,
    timerSettings: viewerTimerSettings,
    readOnly: true,
    bountyNotification: bountyNotifications[0],
    onBountyNotificationComplete: () => setBountyNotifications((pending) => pending.slice(1)),
  });
  const message = getDisplayedTimerMessage(
    timer.activeTimerMessage, timer.activeTimerMessageIndex, messages,
    averageChipstackMessage, summary?.averageChipstack ?? 0, timer.currentLevel,
  );
  const bountyTriggered = isMysteryBountyTriggered({
    tournament,
    elapsedMs: timer.currentElapsedMs,
    startingPlayers: tournament?.buyinCount,
    remainingPlayers: summary?.remainingPlayers,
    effectivePayoutPlaces: summary?.effectivePayoutPlaces,
  });
  const viewerUrl = getViewerShareUrl(window.location, tournamentId ?? tournament?.id);
  const viewerShare = !showNetworkViewerQr ? null : !viewerUrl ? (
    <p className="network-viewer-share-warning">
      Open the viewer using a network address to share it.
    </p>
  ) : (
    <a className="network-viewer-share" href={viewerUrl} aria-label={`Scan to open the timer at ${viewerUrl}`}>
      <QRCodeSVG value={viewerUrl} size={160} marginSize={4} aria-hidden="true" />
      <span>Scan to view timer</span>
    </a>
  );

  return (
    <section
      ref={timer.timerPanelRef}
      className={`tab-panel timer-tab-panel network-viewer${timer.startedAt !== null ? " timer-tab-panel-active" : ""}`}
      style={{ "--timer-color-offset": `-${Math.floor(timer.currentElapsedMs ?? 0) % 240_000}ms` }}
      aria-label="Read-only tournament timer"
    >
      {status.message && <p className="network-viewer-status" role="status">
        {status.message} {status.missing && <a href="/app">Go to home page</a>}
      </p>}
      {timer.timerFullscreenError && <p className="timer-fullscreen-error" role="alert">{timer.timerFullscreenError}</p>}
      {tournament && (
        <div className="active-structure-panel timer-panel-content">
          <TimerPanel
            readOnly
            activeTimerMessage={message}
            activeTimerMessageIndex={timer.activeTimerMessageIndex}
            timerMessageCount={messages.length}
            bountyNotification={bountyNotifications[0]}
            currentLevel={timer.currentLevel}
            elapsedMs={timer.elapsedMs}
            headerActions={
              <div className="network-viewer-sound-controls">
                <button className="timer-qr-fullscreen-button" type="button"
                  onClick={() => {
                    if (!timer.viewerAudioEnabled) {
                      void timer.enableViewerAudio();
                    } else if (volume > 0) {
                      lastVolume.current = volume;
                      setVolume(0);
                    } else {
                      setVolume(lastVolume.current);
                    }
                  }}
                  aria-label={!timer.viewerAudioEnabled ? "Enable sound" : volume > 0 ? "Mute sound" : "Unmute sound"}
                  title={!timer.viewerAudioEnabled ? "Enable sound" : volume > 0 ? "Mute sound" : "Unmute sound"}>
                  <TimerIcon name={!timer.viewerAudioEnabled || volume === 0 ? "muted" : "volume"} />
                </button>
                {timer.viewerAudioEnabled && <input
                  type="range"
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
                />}
              </div>
            }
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
            timerSettings={defaultTimerSettings}
            totalDurationMs={timer.totalDurationMs}
          >
            <div className="timer-right-middle timer-entry-column network-viewer-summary">
              {viewerShare}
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
                      <tr><th scope="col">Place</th><th scope="col">Payout</th></tr>
                    </thead>
                    <tbody tabIndex={0}>
                      {summary.payouts.map((payout, index) => (
                        <tr key={index}>
                          <th scope="row">{index + 1}</th>
                          <td>{formatCurrency(payout)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <th scope="row">Total</th>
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
