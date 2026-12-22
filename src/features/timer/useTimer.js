/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  getChipsInUse,
  getCurrentLevel,
  getCurrentOrLastLevel,
  getLevelDurationMs,
} from "../../domain/tournament";
import { getTimerControlEvent, playPayoutAudio, playTimerAlarm, unlockViewerAudio } from "./timerAudio";
import { applySpeechVoice } from "./speechSynthesis.js";

export const TIMER_UPDATE_INTERVAL_MS = 250;
const MAX_TIMER_CHIPS = 4;

export function useTimer({
  activeTab,
  activeTournament,
  timerMessages,
  timerSettings,
  setTimerSettingsError,
  updateTournamentTimer,
  readOnly = false,
  clockOffsetMs = 0,
  payoutNotification,
  onPayoutNotificationComplete,
}) {
  const [clockNowMs, setClockNowMs] = useState(() => Date.now() + clockOffsetMs);
  const [timerChips, setTimerChips] = useState([]);
  const [timerFullscreenError, setTimerFullscreenError] = useState("");
  const [timerIsFullscreen, setTimerIsFullscreen] = useState(false);
  const [viewerAudioEnabled, setViewerAudioEnabled] = useState(false);
  const [viewerAudioError, setViewerAudioError] = useState("");
  const timerChipsTargetRef = useRef([]);
  const timerPanelRef = useRef(null);
  const fullscreenExitInProgressRef = useRef(false);
  const fullscreenExitTimerRef = useRef(null);
  const audioContextRef = useRef(null);
  const timerSettingsRef = useRef(timerSettings);
  timerSettingsRef.current = timerSettings;
  const previousChipLevelRef = useRef(null);
  const previousLevelRef = useRef(null);
  const previousWarningLevelRef = useRef(null);
  const completedPayoutRef = useRef(onPayoutNotificationComplete);
  const soundedPayoutRef = useRef(null);
  const payoutNotificationRef = useRef(payoutNotification);
  const viewerAudioEnabledRef = useRef(viewerAudioEnabled);
  payoutNotificationRef.current = payoutNotification;
  viewerAudioEnabledRef.current = viewerAudioEnabled;
  completedPayoutRef.current = onPayoutNotificationComplete;

  useEffect(() => {
    if (!payoutNotification) return undefined;
    if (soundedPayoutRef.current !== payoutNotification) {
      soundedPayoutRef.current = payoutNotification;
      const volume = timerSettingsRef.current.volume;
      if ((!readOnly || viewerAudioEnabled) && volume > 0) {
        if (!readOnly && !audioContextRef.current) prepareTimerAudio();
        playPayoutAudio(
          audioContextRef.current, timerSettingsRef.current, payoutNotification,
          (message) => {
            if (payoutNotificationRef.current !== payoutNotification ||
                (readOnly && !viewerAudioEnabledRef.current) || timerSettingsRef.current.volume <= 0) return;
            speakPayoutMessage(message);
          },
          reportPayoutAudioError,
        );
      }
    }
    if (payoutNotification.kind === "prize" && payoutNotification.place === 1) return undefined;
    const timeout = window.setTimeout(() => completedPayoutRef.current?.(), 10_000);
    return () => window.clearTimeout(timeout);
  }, [payoutNotification, readOnly]);

  const elapsedMs = activeTournament?.timerElapsedMs ?? 0;
  const timerIsRunning = activeTournament?.timerIsRunning ?? false;
  const timerGeneration = activeTournament?.timerGeneration ?? 0;
  const previousControlStateRef = useRef(null);

  useEffect(() => {
    const current = activeTournament
      ? { id: activeTournament.id, running: timerIsRunning, generation: timerGeneration }
      : null;
    const event = getTimerControlEvent(previousControlStateRef.current, current);
    previousControlStateRef.current = current;
    if (!event) return;
    const settings = timerSettingsRef.current;
    if ((readOnly && !viewerAudioEnabledRef.current) || settings.volume <= 0) return;
    const sound = event === "start" ? settings.timerStartSound : settings.timerPauseSound;
    if (sound === "off") return;
    if (!readOnly && !audioContextRef.current) prepareTimerAudio();
    playLevelAlarm(
      null,
      sound,
      () => {},
      event === "start" ? settings.timerStartCustomAudio : settings.timerPauseCustomAudio,
    );
  }, [activeTournament?.id, timerIsRunning, timerGeneration]);
  const startedAt = timerIsRunning
    ? (activeTournament?.timerStartedAt ?? null)
    : null;

  const activeTournamentKey = readOnly
    ? activeTournament?.id ?? ""
    : activeTournament
    ? JSON.stringify({
        ...activeTournament,
        buyins: undefined,
        rebuys: undefined,
        addons: undefined,
        otherPrizePool: undefined,
        otherChipstack: undefined,
        bustouts: undefined,
        payoutPlaces: undefined,
        payouts: undefined,
        maxPlayersPerTable: undefined,
        timerIsRunning: undefined,
        timerStartedAt: undefined,
        timerElapsedMs: undefined,
        timerGeneration: undefined,
      })
    : "";
  const totalDurationMs =
    activeTournament?.levels.reduce(
      (total, level) => total + getLevelDurationMs(level),
      0,
    ) ?? 0;
  const currentElapsedMs =
    startedAt === null
      ? elapsedMs
      : Math.max(0, elapsedMs + clockNowMs - startedAt);
  const currentLevel = activeTournament
    ? getCurrentOrLastLevel(activeTournament.levels, currentElapsedMs)
    : null;
  const nextLevel =
    activeTournament && currentLevel
      ? getCurrentLevel(activeTournament.levels, currentLevel.endMs)
      : null;
  const secondProgress = currentLevel?.remainingMs > 0
    ? (currentLevel.remainingMs % 60_000 || 60_000) / 60_000
    : 0;
  const minuteProgress = currentLevel
    ? (Math.floor(currentLevel.remainingMs / 60_000) % 60) / 60
    : 0;
  const hourProgress = currentLevel
    ? (Math.floor(currentLevel.remainingMs / 3_600_000) % 12) / 12
    : 0;
  const progressColor =
    currentLevel?.remainingMs > 60_000
      ? "green"
      : currentLevel?.remainingMs >= 30_000
        ? "yellow"
        : "red";
  const activeTimerMessageIndex = timerMessages.length
    ? Math.floor(currentElapsedMs / 10_000) % timerMessages.length
    : 0;

  useEffect(() => {
    const levelIndex = currentLevel?.index ?? null;
    const previousChipLevel = previousChipLevelRef.current;
    const sameTournament = previousChipLevel?.tournamentId === activeTournament?.id;
    const levelChanged =
      sameTournament &&
      previousChipLevel?.index != null &&
      levelIndex != null &&
      previousChipLevel.index !== levelIndex;
    const movingBackwards = levelChanged && levelIndex < previousChipLevel.index;
    previousChipLevelRef.current = {
      tournamentId: activeTournament?.id,
      index: levelIndex,
    };

    const chipsInUse = activeTournament
      ? getChipsInUse(
          activeTournament.chips ?? [],
          activeTournament.levels,
          currentLevel?.index,
        )
      : [];
    const keyCounts = new Map();
    const targetChips = chipsInUse
      .slice(0, MAX_TIMER_CHIPS)
      .map((chip) => {
        const identity = JSON.stringify([chip.color, chip.denomination]);
        const count = keyCounts.get(identity) ?? 0;
        keyCounts.set(identity, count + 1);
        return { ...chip, key: `${identity}-${count}` };
      });
    timerChipsTargetRef.current = targetChips;

    setTimerChips((previousChips) => {
      const visiblePreviousChips = previousChips.slice(0, MAX_TIMER_CHIPS);
      const previousByKey = new Map(visiblePreviousChips.map((chip) => [chip.key, chip]));
      const nextChips = targetChips.map((chip) => {
        const previous = previousByKey.get(chip.key);
        return {
          ...chip,
          isEntering: previous?.isEntering ?? (levelChanged && !previous),
          isEnteringBackwards: previous?.isEnteringBackwards ?? movingBackwards,
          isExiting: false,
        };
      });
      const targetKeys = new Set(targetChips.map((chip) => chip.key));
      const hasExitingChips = visiblePreviousChips.some(
        (chip) => !targetKeys.has(chip.key),
      );

      return hasExitingChips
        ? visiblePreviousChips.map((chip) => ({
            ...chip,
            isExiting: !targetKeys.has(chip.key),
            isEntering: targetKeys.has(chip.key) && chip.isEntering,
            isExitingBackwards: !targetKeys.has(chip.key) &&
              (levelChanged ? movingBackwards : sameTournament && (chip.isExitingBackwards ?? false)),
          }))
        : nextChips;
    });
  }, [activeTournament, currentLevel?.index]);

  useEffect(() => {
    setClockNowMs(Date.now() + clockOffsetMs);
  }, [activeTournament?.id, clockOffsetMs, startedAt]);

  useEffect(() => {
    if (readOnly && !viewerAudioEnabled) return;
    const previousLevel = previousLevelRef.current;
    const nextLevelIndex = currentLevel?.index ?? null;

    if (
      startedAt !== null &&
      previousLevel?.tournamentKey === activeTournamentKey &&
      previousLevel.levelIndex !== null &&
      nextLevelIndex !== null &&
      nextLevelIndex > previousLevel.levelIndex
    ) {
      playLevelAlarm(currentLevel.level);
    }

    previousLevelRef.current = {
      tournamentKey: activeTournamentKey,
      levelIndex: nextLevelIndex,
    };
  }, [activeTournamentKey, currentLevel?.index, startedAt, timerSettings, readOnly, viewerAudioEnabled]);

  useEffect(() => {
    if (readOnly && !viewerAudioEnabled) return;
    const levelKey =
      activeTournament?.id && currentLevel
        ? `${activeTournament.id}:${currentLevel.index}`
        : null;
    const previousWarning = previousWarningLevelRef.current;
    const warningThresholdMs =
      timerSettings.countdownWarningSeconds * 1_000;
    const sameLevel = previousWarning?.levelKey === levelKey;
    let armed = sameLevel ? previousWarning.armed : true;
    const previousRemainingMs = sameLevel
      ? previousWarning.remainingMs
      : null;
    const endTransitionGuardMs = 500;

    if (levelKey !== null) {
      if (!sameLevel) {
        armed = currentLevel.remainingMs > warningThresholdMs;
      } else if (currentLevel.remainingMs > warningThresholdMs) {
        armed = true;
      } else if (
        currentLevel.remainingMs > endTransitionGuardMs &&
        startedAt !== null &&
        armed &&
        previousRemainingMs > warningThresholdMs
      ) {
        playLevelAlarm(
          currentLevel.level,
          timerSettings.countdownWarningSound,
          speakCountdownWarningAfterAlarm,
          timerSettings.countdownWarningCustomAudio,
        );
        armed = false;
      }
    } else {
      armed = true;
    }

    previousWarningLevelRef.current = {
      levelKey,
      armed,
      remainingMs: currentLevel?.remainingMs ?? null,
    };
  }, [
    activeTournament?.id,
    currentLevel?.index,
    currentLevel?.remainingMs,
    startedAt,
    timerSettings.countdownWarningSeconds,
    readOnly,
    viewerAudioEnabled,
  ]);

  useEffect(() => {
    if (startedAt === null) {
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      setClockNowMs(Date.now() + clockOffsetMs);
    }, TIMER_UPDATE_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, [startedAt, clockOffsetMs]);

  useEffect(() => {
    if (readOnly) return undefined;
    function updateKeepAwake() {
      const enabled =
        activeTab === "Timer" &&
        startedAt !== null &&
        document.visibilityState === "visible";
      invoke("set_keep_awake", { enabled }).catch((error) => {
        console.error("Could not update keep-awake state.", error);
      });
    }

    function releaseKeepAwake() {
      invoke("set_keep_awake", { enabled: false }).catch((error) => {
        console.error("Could not release keep-awake state.", error);
      });
    }

    updateKeepAwake();
    document.addEventListener("visibilitychange", updateKeepAwake);
    window.addEventListener("pagehide", releaseKeepAwake);

    return () => {
      document.removeEventListener("visibilitychange", updateKeepAwake);
      window.removeEventListener("pagehide", releaseKeepAwake);
    };
  }, [activeTab, startedAt, readOnly]);

  useEffect(() => {
    function updateFullscreenState() {
      setTimerIsFullscreen(
        timerPanelRef.current !== null && document.fullscreenElement === timerPanelRef.current,
      );
      if (document.fullscreenElement !== timerPanelRef.current) {
        fullscreenExitInProgressRef.current = false;
        window.clearTimeout(fullscreenExitTimerRef.current);
        fullscreenExitTimerRef.current = null;
      }
    }

    document.addEventListener("fullscreenchange", updateFullscreenState);
    return () =>
      document.removeEventListener("fullscreenchange", updateFullscreenState);
  }, []);

  useEffect(() => {
    if (
      activeTab !== "Timer" &&
      timerPanelRef.current !== null &&
      document.fullscreenElement === timerPanelRef.current
    ) {
      document.exitFullscreen().catch((error) => {
        console.error("Could not exit timer fullscreen after navigation.", error);
        setTimerFullscreenError("Could not exit fullscreen mode.");
      });
    }
  }, [activeTab]);

  useEffect(() => {
    if (!timerIsFullscreen) {
      return undefined;
    }

    function exitFullscreenAtScreenTop(event) {
      if (event.clientY > 1) {
        window.clearTimeout(fullscreenExitTimerRef.current);
        fullscreenExitTimerRef.current = null;
        return;
      }

      if (
        fullscreenExitTimerRef.current !== null ||
        fullscreenExitInProgressRef.current
      ) {
        return;
      }

      fullscreenExitTimerRef.current = window.setTimeout(() => {
        fullscreenExitTimerRef.current = null;
        if (document.fullscreenElement !== timerPanelRef.current) {
          return;
        }

        fullscreenExitInProgressRef.current = true;
        document.exitFullscreen().catch((error) => {
          fullscreenExitInProgressRef.current = false;
          console.error(
            "Could not exit timer fullscreen at screen edge.",
            error,
          );
          setTimerFullscreenError("Could not exit fullscreen mode.");
        });
      }, 500);
    }

    window.addEventListener("mousemove", exitFullscreenAtScreenTop);
    return () => {
      window.removeEventListener("mousemove", exitFullscreenAtScreenTop);
      window.clearTimeout(fullscreenExitTimerRef.current);
      fullscreenExitTimerRef.current = null;
    };
  }, [timerIsFullscreen]);

  function prepareTimerAudio() {
    try {
      const AudioContextConstructor = window.AudioContext;
      if (!AudioContextConstructor) {
        console.error("The Web Audio API is not available in this browser.");
        return;
      }

      const audioContext =
        audioContextRef.current ?? new AudioContextConstructor();
      audioContextRef.current = audioContext;
      if (audioContext.state === "suspended") {
        audioContext.resume().catch((error) => {
          console.error("Could not resume timer audio.", error);
        });
      }
    } catch (error) {
      console.error("Could not initialize timer audio.", error);
    }
  }

  function reportPayoutAudioError(error) {
    console.error("Could not play payout notification audio.", error);
    const message = error?.message || "The payout notification sound could not be played.";
    if (readOnly) setViewerAudioError(message);
    else setTimerSettingsError(message);
  }

  function speakPayoutMessage(message) {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      reportPayoutAudioError(new Error("Speech synthesis is not available in this browser."));
      return;
    }
    try {
      const utterance = new window.SpeechSynthesisUtterance(message);
      utterance.volume = timerSettingsRef.current.volume;
      utterance.rate = timerSettingsRef.current.announcementSpeed;
      applySpeechVoice(utterance, window.speechSynthesis, timerSettingsRef.current.announcementVoice);
      utterance.onerror = (event) => reportPayoutAudioError(
        new Error(`Could not speak payout notification: ${event.error || "unknown error"}.`),
      );
      window.speechSynthesis.speak(utterance);
    } catch (error) {
      reportPayoutAudioError(error);
    }
  }

  function previewPayoutAudio(kind) {
    if (!audioContextRef.current) prepareTimerAudio();
    playPayoutAudio(
      audioContextRef.current, timerSettingsRef.current, { kind, place: 2, amount: 100 },
      speakPayoutMessage, reportPayoutAudioError,
    );
  }

  function previewPayout() {
    previewPayoutAudio("prize");
  }

  function previewMysteryBounty() {
    previewPayoutAudio("bounty");
  }

  async function enableViewerAudio() {
    setViewerAudioError("");
    try {
      const AudioContextConstructor = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContextConstructor) {
        throw new Error("The Web Audio API is not available.");
      }
      const audioContext = audioContextRef.current ?? new AudioContextConstructor();
      audioContextRef.current = audioContext;
      await unlockViewerAudio(audioContext, window.speechSynthesis, window.SpeechSynthesisUtterance);
      if (audioContext.state !== "running") {
        throw new Error(`Audio context is ${audioContext.state}.`);
      }
      setViewerAudioEnabled(true);
    } catch (error) {
      console.error("Could not enable viewer audio.", error);
      setViewerAudioError("Could not enable sound. Check your browser audio settings and try again.");
    }
  }

  function speakLevelAnnouncement(level) {
    const timerSettings = timerSettingsRef.current;
    if (!timerSettings.spokenAnnouncementEnabled) {
      return;
    }

    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      console.error("Speech synthesis is not available in this browser.");
      return;
    }

    if (level.isBreak) {
      const announcement = new window.SpeechSynthesisUtterance("Break.");
      announcement.volume = timerSettings.volume;
      announcement.rate = timerSettings.announcementSpeed;
      applySpeechVoice(announcement, window.speechSynthesis, timerSettings.announcementVoice);
      window.speechSynthesis.speak(announcement);
      return;
    }

    const ante = Number(level.ante ?? 0);
    const text = timerSettings.announcement.replace(
      /\{(smallBlind|bigBlind|ante|antePhrase)\}/g,
      (match, token) => {
        if (token === "antePhrase") {
          return ante > 0 ? `, with an ante of ${ante}` : "";
        }
        if (token === "smallBlind") {
          return String(level.smallBlind ?? 0);
        }
        if (token === "bigBlind") {
          return String(level.bigBlind ?? 0);
        }
        return String(ante);
      },
    );
    if (!text.trim()) {
      return;
    }

    const announcement = new window.SpeechSynthesisUtterance(text);
    announcement.volume = timerSettings.volume;
    announcement.rate = timerSettings.announcementSpeed;
    applySpeechVoice(announcement, window.speechSynthesis, timerSettings.announcementVoice);
    window.speechSynthesis.speak(announcement);
  }

  function speakCountdownWarning() {
    const timerSettings = timerSettingsRef.current;
    if (!timerSettings.countdownWarningSpeechEnabled) {
      return;
    }

    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      console.error("Speech synthesis is not available in this browser.");
      return;
    }

    const text = timerSettings.countdownWarningAnnouncement.replace(
      /\{seconds\}/g,
      String(timerSettings.countdownWarningSeconds),
    );
    if (!text.trim()) {
      return;
    }

    const announcement = new window.SpeechSynthesisUtterance(text);
    announcement.volume = timerSettings.volume;
    announcement.rate = timerSettings.announcementSpeed;
    applySpeechVoice(announcement, window.speechSynthesis, timerSettings.announcementVoice);
    window.speechSynthesis.speak(announcement);
  }

  function speakCountdownWarningAfterAlarm() {
    window.setTimeout(speakCountdownWarning, 1_000);
  }

  function playLevelAlarm(
    level,
    sound = timerSettings.alarmSound,
    onComplete = () =>
      window.setTimeout(() => speakLevelAnnouncement(level), 1_000),
    customAudio = timerSettings.alarmCustomAudio,
  ) {
    playTimerAlarm(
      audioContextRef.current,
      timerSettings.volume,
      sound,
      onComplete,
      sound === "custom" || readOnly ? (error) => {
        if (sound === "custom") {
          const message = `Custom alarm could not be played${error?.message ? `: ${error.message}` : "."}`;
          if (readOnly) setViewerAudioError(message);
          else setTimerSettingsError(message);
        } else if (readOnly && error) {
          setViewerAudioError(`Alarm audio could not be played${error.message ? `: ${error.message}` : "."}`);
        } else if (readOnly) {
          setViewerAudioEnabled(false);
          setViewerAudioError("Sound was interrupted. Tap Enable sound to try again.");
        }
      } : undefined,
      customAudio,
    );
  }

  async function previewAlarm(sound, customAudio, onComplete, errorMessage) {
    if (sound !== "off") {
      prepareTimerAudio();
      const audioContext = audioContextRef.current;
      if (audioContext?.state === "suspended") {
        try {
          await audioContext.resume();
        } catch (error) {
          console.error(errorMessage.log, error);
          setTimerSettingsError(errorMessage.display);
          return;
        }
      }
    }

    playLevelAlarm(
      { smallBlind: 100, bigBlind: 200, ante: 25 },
      sound,
      onComplete,
      customAudio,
    );
  }

  function previewLevelAlarm() {
    return previewAlarm(
      timerSettings.alarmSound,
      timerSettings.alarmCustomAudio,
      undefined,
      {
        log: "Could not start timer alarm preview.",
        display: "The alarm preview could not be played.",
      },
    );
  }

  function previewTimerControl(sound, customAudio, name) {
    return previewAlarm(sound, customAudio, () => {}, {
      log: `Could not start timer ${name} preview.`,
      display: `The timer ${name} sound preview could not be played.`,
    });
  }

  function previewTimerStart() {
    return previewTimerControl(timerSettings.timerStartSound, timerSettings.timerStartCustomAudio, "start");
  }

  function previewTimerPause() {
    return previewTimerControl(timerSettings.timerPauseSound, timerSettings.timerPauseCustomAudio, "pause");
  }

  function previewCountdownWarning() {
    return previewAlarm(
      timerSettings.countdownWarningSound,
      timerSettings.countdownWarningCustomAudio,
      speakCountdownWarningAfterAlarm,
      {
        log: "Could not start countdown warning preview.",
        display: "The countdown warning preview could not be played.",
      },
    );
  }

  function finishTimerChipAnimation(key, animationName) {
    if (animationName === "timer-chip-remove") {
      setTimerChips((chips) => {
        const exitingChip = chips.find((chip) => chip.key === key && chip.isExiting);
        if (!exitingChip) {
          return chips;
        }
        const remainingChips = chips.filter((chip) => chip.key !== key);
        if (remainingChips.some((chip) => chip.isExiting)) {
          return remainingChips;
        }

        const remainingByKey = new Map(remainingChips.map((chip) => [chip.key, chip]));
        return timerChipsTargetRef.current.map((chip) => {
          const previous = remainingByKey.get(chip.key);
          return {
            ...chip,
            isEntering: previous?.isEntering ?? true,
            isEnteringBackwards: previous?.isEnteringBackwards ?? exitingChip.isExitingBackwards,
            isExiting: false,
          };
        });
      });
    } else if (animationName === "timer-chip-add") {
      setTimerChips((chips) =>
        chips.map((chip) =>
          chip.key === key && chip.isEntering
            ? { ...chip, isEntering: false }
            : chip,
        ),
      );
    }
  }

  async function toggleTimerFullscreen() {
    try {
      setTimerFullscreenError("");
      if (document.fullscreenElement === timerPanelRef.current) {
        await document.exitFullscreen();
      } else {
        if (!timerPanelRef.current?.requestFullscreen) {
          setTimerFullscreenError("Fullscreen mode is not available.");
          return;
        }
        await timerPanelRef.current.requestFullscreen();
      }
    } catch (error) {
      console.error("Could not toggle timer fullscreen.", error);
      setTimerFullscreenError("Could not change fullscreen mode.");
    }
  }

  async function enterTimerFullscreen() {
    if (document.fullscreenElement === timerPanelRef.current) {
      return;
    }

    try {
      setTimerFullscreenError("");
      if (!timerPanelRef.current?.requestFullscreen) {
        setTimerFullscreenError("Fullscreen mode is not available.");
        return;
      }
      await timerPanelRef.current.requestFullscreen();
    } catch (error) {
      console.error("Could not enter timer fullscreen.", error);
      setTimerFullscreenError("Could not enter fullscreen mode.");
    }
  }

  function toggleTimer() {
    if (!activeTournament || (!timerIsRunning && totalDurationMs <= 0)) {
      return;
    }

    const now = Date.now() + clockOffsetMs;
    if (timerIsRunning) {
      const elapsedSinceStart =
        activeTournament.timerStartedAt === null ||
        activeTournament.timerStartedAt === undefined
          ? 0
          : now - activeTournament.timerStartedAt;
      updateTournamentTimer(activeTournament.id, {
        timerElapsedMs: Math.max(0, elapsedMs + elapsedSinceStart),
        timerStartedAt: null,
        timerIsRunning: false,
      }, activeTournament);
    } else {
      prepareTimerAudio();
      updateTournamentTimer(activeTournament.id, {
        timerElapsedMs: elapsedMs,
        timerStartedAt: now,
        timerIsRunning: true,
        timerGeneration: ((activeTournament.timerGeneration ?? 0) + 1) % 4_294_967_296,
      }, activeTournament);
    }
    setClockNowMs(now);
  }

  function resetTimer() {
    if (activeTournament) {
      updateTournamentTimer(activeTournament.id, {
        timerElapsedMs: 0,
        timerStartedAt: null,
        timerIsRunning: false,
        timerGeneration: ((activeTournament.timerGeneration ?? 0) + 1) % 4_294_967_296,
      }, activeTournament);
    }
    setClockNowMs(Date.now() + clockOffsetMs);
  }

  function setTimerPosition(positionMs, now) {
    if (activeTournament) {
      updateTournamentTimer(activeTournament.id, {
        timerElapsedMs: positionMs,
        timerStartedAt: timerIsRunning ? now : null,
        timerIsRunning,
      }, activeTournament);
    }
    setClockNowMs(now);
  }

  function restartCurrentLevel() {
    if (!activeTournament) {
      return;
    }

    const now = Date.now() + clockOffsetMs;
    const elapsedAtAction =
      startedAt === null
        ? elapsedMs
        : Math.max(0, elapsedMs + now - startedAt);
    const levelAtAction = getCurrentOrLastLevel(
      activeTournament.levels,
      elapsedAtAction,
    );
    if (levelAtAction) {
      setTimerPosition(levelAtAction.startMs, now);
    }
  }

  function jumpToNextLevel() {
    if (!activeTournament) {
      return;
    }

    const now = Date.now() + clockOffsetMs;
    const elapsedAtAction =
      startedAt === null
        ? elapsedMs
        : Math.max(0, elapsedMs + now - startedAt);
    const levelAtAction = getCurrentOrLastLevel(
      activeTournament.levels,
      elapsedAtAction,
    );
    if (
      levelAtAction &&
      getCurrentLevel(activeTournament.levels, levelAtAction.endMs)
    ) {
      setTimerPosition(levelAtAction.endMs, now);
    }
  }

  function jumpToPreviousLevel() {
    if (!activeTournament) {
      return;
    }

    const now = Date.now() + clockOffsetMs;
    const elapsedAtAction =
      startedAt === null
        ? elapsedMs
        : Math.max(0, elapsedMs + now - startedAt);
    const levelAtAction = getCurrentOrLastLevel(
      activeTournament.levels,
      elapsedAtAction,
    );
    if (levelAtAction?.index > 0) {
      const previousLevel = getCurrentLevel(
        activeTournament.levels,
        Math.max(0, levelAtAction.startMs - 1),
      );
      if (previousLevel) {
        setTimerPosition(previousLevel.startMs, now);
      }
    }
  }

  return {
    activeTimerMessageIndex,
    activeTimerMessage: timerMessages[activeTimerMessageIndex],
    currentLevel,
    currentElapsedMs,
    elapsedMs,
    enableViewerAudio,
    enterTimerFullscreen,
    finishTimerChipAnimation,
    hourProgress,
    jumpToNextLevel,
    jumpToPreviousLevel,
    minuteProgress,
    nextLevel,
    previewCountdownWarning,
    previewLevelAlarm,
    previewPayout,
    previewMysteryBounty,
    previewTimerStart,
    previewTimerPause,
    progressColor,
    resetTimer,
    restartCurrentLevel,
    secondProgress,
    startedAt,
    timerChips,
    timerFullscreenError,
    timerIsFullscreen,
    timerPanelRef,
    toggleTimer,
    toggleTimerFullscreen,
    totalDurationMs,
    viewerAudioEnabled,
    viewerAudioError,
  };
}
