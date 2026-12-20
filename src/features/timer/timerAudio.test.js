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
import { getTimerControlEvent, playPayoutAudio, playTimerAlarm, unlockViewerAudio } from "./timerAudio.js";
import { defaultTimerSettings } from "../settings/timerSettings.js";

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

test("custom audio plays at the configured volume and completes after playback", async () => {
  const originalFetch = globalThis.fetch;
  let fetches = 0;
  globalThis.fetch = async (url) => {
    fetches += 1;
    assert.equal(url, "/api/audio/example.wav");
    return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
  };
  let ended;
  let starts = 0;
  let gainValue;
  const context = {
    state: "running", currentTime: 7, destination: {},
    async decodeAudioData(bytes) {
      assert.deepEqual([...new Uint8Array(bytes)], [1, 2, 3]);
      return "decoded";
    },
    createGain() {
      return { gain: { setValueAtTime(value, time) { gainValue = [value, time]; } }, connect() {} };
    },
    createBufferSource() {
      return {
        connect() {},
        addEventListener(event, callback) { assert.equal(event, "ended"); ended = callback; },
        start() { assert.equal(this.buffer, "decoded"); starts += 1; },
      };
    },
  };
  try {
    let completed = 0;
    for (let i = 0; i < 2; i += 1) {
      await playTimerAlarm(context, 0.3, "custom", () => { completed += 1; }, assert.fail, { id: "example.wav" });
      assert.equal(completed, i);
      ended();
    }
    assert.equal(completed, 2);
    assert.equal(starts, 2);
    assert.equal(fetches, 1);
    assert.deepEqual(gainValue, [0.3, 7]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("missing custom audio reports a failure and still completes", async () => {
  let failure;
  let completed = 0;
  await playTimerAlarm({ state: "running" }, 0.5, "custom",
    () => { completed += 1; }, (error) => { failure = error; }, null);
  assert.match(failure.message, /Choose a custom audio file/);
  assert.equal(completed, 1);
});

test("bundled audio uses the network asset route, volume and completion callback", async () => {
  const originalFetch = globalThis.fetch;
  let fetches = 0;
  globalThis.fetch = async (url) => {
    assert.equal(url, "/audio/round-end.wav");
    fetches += 1;
    return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
  };
  let ended;
  let gainValue;
  const context = {
    state: "running", currentTime: 7, destination: {},
    async decodeAudioData(bytes) { assert.deepEqual([...new Uint8Array(bytes)], [1, 2, 3]); return "decoded"; },
    createGain() {
      return { gain: { setValueAtTime(value, time) { gainValue = [value, time]; } }, connect() {} };
    },
    createBufferSource() {
      return { connect() {}, addEventListener(event, callback) { ended = callback; }, start() {} };
    },
  };
  try {
    let completed = 0;
    for (let i = 0; i < 2; i++) {
      await playTimerAlarm(context, 0.3, "bundled:round-end.wav", () => { completed++; }, assert.fail);
      ended();
    }
    assert.equal(completed, 2);
    assert.equal(fetches, 1);
    assert.deepEqual(gainValue, [0.3, 7]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("unavailable bundled audio reports an error without blocking completion", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 404 });
  try {
    let failure;
    let completed = false;
    await playTimerAlarm({ state: "running" }, 0.5, "bundled:missing.mp3",
      () => { completed = true; }, (error) => { failure = error; });
    assert.match(failure.message, /404/);
    assert.equal(completed, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("timer start and pause are detected, but resets, tournament changes and first loads are not", () => {
  const stopped = { id: "a", running: false, generation: 1 };
  const running = { id: "a", running: true, generation: 2 };
  assert.equal(getTimerControlEvent(stopped, running), "start");
  assert.equal(getTimerControlEvent(running, { ...running, running: false }), "pause");
  assert.equal(getTimerControlEvent(running, { id: "a", running: false, generation: 3 }), null);
  assert.equal(getTimerControlEvent(running, { ...stopped, id: "b" }), null);
  assert.equal(getTimerControlEvent(null, running), null);
  assert.equal(getTimerControlEvent(running, running), null);
});

test("payout speech is independent and works with sound off, but not while muted", () => {
  const spoken = [];
  const settings = { ...defaultTimerSettings, payoutSound: "off", mysteryBountySound: "off",
    payoutSpeechEnabled: true, mysteryBountySpeechEnabled: false };
  const prize = { kind: "prize", playerName: "Alex", amount: 125, place: 2 };
  const bounty = { kind: "bounty", amount: 75, place: 3 };
  playPayoutAudio(null, settings, prize, (text) => spoken.push(text), assert.fail);
  playPayoutAudio(null, settings, bounty, (text) => spoken.push(text), assert.fail);
  assert.deepEqual(spoken, ["Alex — Prize Won: $125.00 for 2nd place"]);
  playPayoutAudio(null, { ...settings, volume: 0 }, prize, (text) => spoken.push(text), assert.fail);
  assert.equal(spoken.length, 1);
});

test("payout and bounty use their own files and speak only after sound completes", async () => {
  const originalFetch = globalThis.fetch;
  const fetched = [];
  globalThis.fetch = async (url) => {
    fetched.push(url);
    return { ok: true, arrayBuffer: async () => new Uint8Array([1]).buffer };
  };
  let ended;
  const context = {
    state: "running", currentTime: 0, destination: {},
    async decodeAudioData() { return {}; },
    createGain() { return { gain: { setValueAtTime() {} }, connect() {} }; },
    createBufferSource() { return { connect() {}, addEventListener(event, callback) { ended = callback; }, start() {} }; },
  };
  const spoken = [];
  const settings = {
    ...defaultTimerSettings, payoutSound: "custom",
    payoutCustomAudio: { id: "payout-test.wav", name: "prize.wav" }, payoutSpeechEnabled: true,
    mysteryBountySound: "bundled:bounty-test.mp3", mysteryBountySpeechEnabled: true,
  };
  try {
    await playPayoutAudio(context, settings, { kind: "prize", amount: 125, place: 2 },
      (text) => spoken.push(text), assert.fail);
    assert.deepEqual(spoken, []);
    ended();
    await playPayoutAudio(context, settings, { kind: "bounty", amount: 75, place: 3 },
      (text) => spoken.push(text), assert.fail);
    assert.equal(spoken.length, 1);
    ended();
    assert.deepEqual(fetched, ["/api/audio/payout-test.wav", "/audio/bounty-test.mp3"]);
    assert.deepEqual(spoken, ["Prize Won: $125.00 for 2nd place",
      "Mystery Bounty Won: $75.00 for 3rd place knockout"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
