/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export function applySpeechVoice(utterance, speechSynthesis, voiceUri) {
  if (!voiceUri || !speechSynthesis?.getVoices) return;
  const voice = speechSynthesis.getVoices().find((item) => item.voiceURI === voiceUri);
  if (voice) utterance.voice = voice;
}
