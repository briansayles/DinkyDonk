/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export function applySpeechVoice(utterance, speechSynthesis, voiceUri) {
  if (!voiceUri || !speechSynthesis?.getVoices) return;
  const voice = speechSynthesis.getVoices().find((item) => item.voiceURI === voiceUri);
  if (voice) utterance.voice = voice;
}

export const browserVoiceStorageKey = "dinkydonk.timer.announcementVoice";
export const browserSpeechSpeedStorageKey = "dinkydonk.timer.announcementSpeed";

export function loadBrowserVoice(storage) {
  try {
    const value = storage?.getItem(browserVoiceStorageKey);
    return typeof value === "string" ? value : "";
  } catch {
    return "";
  }
}

export function saveBrowserVoice(storage, voiceUri) {
  try {
    if (voiceUri) storage?.setItem(browserVoiceStorageKey, voiceUri);
    else storage?.removeItem(browserVoiceStorageKey);
  } catch (error) {
    console.warn("Could not save the browser announcement voice.", error);
  }
}

export function loadBrowserSpeechSpeed(storage) {
  try {
    const value = Number(storage?.getItem(browserSpeechSpeedStorageKey));
    return Number.isFinite(value) && value >= 0.5 && value <= 2 ? value : 1;
  } catch {
    return 1;
  }
}

export function saveBrowserSpeechSpeed(storage, speed) {
  try {
    const value = Number(speed);
    if (Number.isFinite(value)) {
      storage?.setItem(
        browserSpeechSpeedStorageKey,
        String(Math.max(0.5, Math.min(2, value))),
      );
    }
  } catch (error) {
    console.warn("Could not save the browser announcement speed.", error);
  }
}
