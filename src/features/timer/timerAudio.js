/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { loadBundledAudio, loadCustomAudio } from "./customAudio.js";
import { isBundledSound } from "./bundledAudio.js";
import { formatPayoutMessage } from "../tournaments/mysteryBountyMessage.js";

const alarmPatterns = {
  "single-ding": [
    { frequency: 880, start: 0, duration: 0.6, type: "sine", volume: 0.25 },
  ],
  "double-ding": [0, 0.62].map((start) => ({
    frequency: 880,
    start,
    duration: 0.6,
    type: "sine",
    volume: 0.25,
  })),
  "triple-ding": [0, 0.62, 1.24].map((start) => ({
    frequency: 880,
    start,
    duration: 0.6,
    type: "sine",
    volume: 0.25,
  })),
  "alarm-clock": [0, 0.28, 0.56].map((start) => ({
    frequency: 1000,
    start,
    duration: 0.18,
    type: "square",
    volume: 0.12,
  })),
  "hockey-horn": [
    { frequency: 231, start: 0, duration: 1.7, type: "sawtooth", volume: 0.1 },
    { frequency: 295, start: 0, duration: 1.7, type: "sawtooth", volume: 0.1 },
    { frequency: 335, start: 0, duration: 1.7, type: "triangle", volume: 0.12 },
  ],
  "train-whistle": [0, 0.82].flatMap((start) => [
    {
      frequency: 880,
      endFrequency: 740,
      start,
      duration: 0.68,
      type: "sine",
      volume: 0.18,
    },
    {
      frequency: 1175,
      endFrequency: 988,
      start,
      duration: 0.68,
      type: "sine",
      volume: 0.16,
    },
  ]),
  "ship-horn": [
    { frequency: 131, start: 0, duration: 1.8, type: "sawtooth", volume: 0.18 },
    { frequency: 175, start: 0, duration: 1.8, type: "triangle", volume: 0.16 },
  ],
};

export function unlockViewerAudio(audioContext, speechSynthesis, Utterance) {
  const source = audioContext.createBufferSource();
  source.buffer = audioContext.createBuffer(1, 1, audioContext.sampleRate);
  source.connect(audioContext.destination);
  source.start();

  if (speechSynthesis && Utterance) {
    try {
      const utterance = new Utterance(".");
      utterance.volume = 0;
      speechSynthesis.speak(utterance);
    } catch (error) {
      console.error("Could not initialize viewer speech.", error);
    }
  }

  return audioContext.state === "suspended" || audioContext.state === "interrupted"
    ? audioContext.resume()
    : Promise.resolve();
}

export function playPayoutAudio(audioContext, settings, notification, speak, onError) {
  if (settings.volume <= 0) return;
  const bounty = notification.kind === "bounty";
  const sound = bounty ? settings.mysteryBountySound : settings.payoutSound;
  const customAudio = bounty ? settings.mysteryBountyCustomAudio : settings.payoutCustomAudio;
  const speechEnabled = bounty ? settings.mysteryBountySpeechEnabled : settings.payoutSpeechEnabled;
  return playTimerAlarm(audioContext, settings.volume, sound, () => {
    if (speechEnabled) speak(formatPayoutMessage(notification));
  }, onError, customAudio);
}

export function getTimerControlEvent(previous, current) {
  if (!previous || !current || previous.id !== current.id) return null;
  if (!previous.running && current.running) return "start";
  // Reset also stops the timer, but it changes the generation; a pause does not.
  if (previous.running && !current.running && previous.generation === current.generation) return "pause";
  return null;
}

export function playTimerAlarm(audioContext, volume, sound, onComplete, onError, customAudio) {
  if (sound === "off") {
    onComplete();
    return;
  }

  if (onError && (audioContext?.state === "suspended" || audioContext?.state === "interrupted")) {
    return audioContext.resume().then(() => {
      if (audioContext.state !== "running") {
        console.error("Timer alarm audio is not available.", audioContext.state);
        onError();
        onComplete();
        return;
      }
      try {
        return playTimerAlarm(audioContext, volume, sound, onComplete, onError, customAudio);
      } catch (error) {
        console.error("Could not start timer alarm audio.", error);
        onError();
        onComplete();
      }
    }, (error) => {
      console.error("Could not resume timer alarm audio.", error);
      onError();
      onComplete();
    });
  }

  if (!audioContext || audioContext.state !== "running") {
    console.error("Timer alarm audio is not available.");
    onError?.();
    onComplete();
    return;
  }

  if (sound === "custom" || isBundledSound(sound)) {
    return Promise.resolve().then(async () => {
      if (sound === "custom" && !customAudio?.id) throw new Error("Choose a custom audio file in Settings.");
      const bytes = sound === "custom" ? await loadCustomAudio(customAudio.id) : await loadBundledAudio(sound);
      const buffer = await audioContext.decodeAudioData(bytes.slice(0));
      const gain = audioContext.createGain();
      gain.gain.setValueAtTime(volume, audioContext.currentTime);
      gain.connect(audioContext.destination);
      const source = audioContext.createBufferSource();
      source.buffer = buffer;
      source.connect(gain);
      source.addEventListener("ended", onComplete, { once: true });
      source.start();
    }).catch((error) => {
      console.error("Could not play timer audio file.", error);
      onError?.(error);
      onComplete();
    });
  }

  const notes = alarmPatterns[sound];
  if (!notes) {
    console.error("Unknown timer alarm sound.", sound);
    onComplete();
    return;
  }

  const now = audioContext.currentTime;
  const masterVolume = audioContext.createGain();
  masterVolume.gain.setValueAtTime(volume, now);
  masterVolume.connect(audioContext.destination);

  let finalOscillator = null;
  let finalEndTime = 0;
  for (const note of notes) {
    const startTime = now + note.start;
    const endTime = startTime + note.duration;
    const oscillator = audioContext.createOscillator();
    const noteVolume = audioContext.createGain();
    oscillator.type = note.type;
    oscillator.frequency.setValueAtTime(note.frequency, startTime);
    if (note.endFrequency) {
      oscillator.frequency.linearRampToValueAtTime(
        note.endFrequency,
        endTime,
      );
    }
    noteVolume.gain.setValueAtTime(0.0001, startTime);
    noteVolume.gain.exponentialRampToValueAtTime(
      note.volume,
      startTime + 0.025,
    );
    noteVolume.gain.setValueAtTime(note.volume, endTime - 0.08);
    noteVolume.gain.exponentialRampToValueAtTime(0.0001, endTime);
    oscillator.connect(noteVolume);
    noteVolume.connect(masterVolume);
    oscillator.start(startTime);
    oscillator.stop(endTime);
    if (endTime > finalEndTime) {
      finalEndTime = endTime;
      finalOscillator = oscillator;
    }
  }

  finalOscillator?.addEventListener("ended", onComplete);
}
