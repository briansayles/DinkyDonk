/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import assert from "node:assert/strict";
import test from "node:test";
import {
  applySpeechVoice,
  browserVoiceStorageKey,
  browserSpeechSpeedStorageKey,
  loadBrowserSpeechSpeed,
  loadBrowserVoice,
  saveBrowserSpeechSpeed,
  saveBrowserVoice,
} from "./speechSynthesis.js";

test("selected speech voice is applied when available and ignored otherwise", () => {
  const available = { name: "Local Voice", voiceURI: "local:voice" };
  const synthesis = { getVoices: () => [available] };
  const utterance = {};

  applySpeechVoice(utterance, synthesis, "local:voice");
  assert.equal(utterance.voice, available);

  const fallback = {};
  applySpeechVoice(fallback, synthesis, "missing:voice");
  assert.equal(fallback.voice, undefined);
});

test("browser voice selection persists locally and defaults to automatic", () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  assert.equal(loadBrowserVoice(storage), "");
  saveBrowserVoice(storage, "local:voice");
  assert.equal(values.get(browserVoiceStorageKey), "local:voice");
  assert.equal(loadBrowserVoice(storage), "local:voice");
  saveBrowserVoice(storage, "");
  assert.equal(loadBrowserVoice(storage), "");
});

test("browser speech speed persists locally and defaults to normal speed", () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  assert.equal(loadBrowserSpeechSpeed(storage), 1);
  saveBrowserSpeechSpeed(storage, 1.35);
  assert.equal(values.get(browserSpeechSpeedStorageKey), "1.35");
  assert.equal(loadBrowserSpeechSpeed(storage), 1.35);
});
