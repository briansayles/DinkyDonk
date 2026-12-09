/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { playTimerAlarm, unlockViewerAudio } from "./timerAudio.js";

test("viewer unlock starts silent audio and initializes speech before resume resolves", async () => {
  const calls = [];
  let resolveResume;
  const context = {
    state: "suspended",
    sampleRate: 44100,
    destination: {},
    resume() {
      calls.push("resume");
      return new Promise((resolve) => { resolveResume = resolve; });
    },
    createBuffer(channels, length, sampleRate) {
      assert.deepEqual([channels, length, sampleRate], [1, 1, 44100]);
      return {};
    },
    createBufferSource() {
      return {
        connect(destination) { assert.equal(destination, context.destination); },
        start() { calls.push("start"); },
      };
    },
  };
  class Utterance {
    constructor(text) { this.text = text; }
  }
  const speech = {
    speak(utterance) {
      assert.equal(utterance.volume, 0);
      assert.equal(utterance.text, ".");
      calls.push("speech");
    },
  };

  const unlocked = unlockViewerAudio(context, speech, Utterance);
  assert.deepEqual(calls, ["start", "speech", "resume"]);
  resolveResume();
  await unlocked;
});

test("interrupted audio resumes before scheduling the alarm", async () => {
  let started = 0;
  let ended;
  const parameter = {
    setValueAtTime() {},
    exponentialRampToValueAtTime() {},
  };
  const context = {
    state: "interrupted",
    currentTime: 0,
    destination: {},
    async resume() { this.state = "running"; },
    createGain() { return { gain: parameter, connect() {} }; },
    createOscillator() {
      return {
        frequency: parameter,
        connect() {},
        start() { started += 1; },
        stop() {},
        addEventListener(event, callback) {
          assert.equal(event, "ended");
          ended = callback;
        },
      };
    },
  };
  let completed = 0;
  await playTimerAlarm(context, 0.5, "single-ding", () => { completed += 1; }, () => {
    assert.fail("audio should resume");
  });
  assert.equal(started, 1);
  assert.equal(completed, 0);
  ended();
  assert.equal(completed, 1);
});

test("a failed resume reports the error and completes the alarm", async () => {
  const context = {
    state: "interrupted",
    async resume() { throw new Error("interrupted"); },
  };
  let failed = 0;
  let completed = 0;
  await playTimerAlarm(context, 0.5, "single-ding", () => { completed += 1; }, () => { failed += 1; });
  assert.equal(failed, 1);
  assert.equal(completed, 1);
});
