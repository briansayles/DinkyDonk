/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import assert from "node:assert/strict";
import test from "node:test";
import { applySpeechVoice } from "./speechSynthesis.js";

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
