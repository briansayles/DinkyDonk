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
import { startViewerWakeLock } from "./viewerWakeLock.js";

class FakeDocument extends EventTarget {
  visibilityState = "visible";

  setVisibility(state) {
    this.visibilityState = state;
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

class FakeWakeLockSentinel extends EventTarget {
  released = false;

  async release() {
    this.released = true;
    this.dispatchEvent(new Event("release"));
  }
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test("does not request wake lock when the viewer is insecure or unsupported", () => {
  const document = new FakeDocument();
  let requests = 0;
  for (const [isSecureContext, wakeLock] of [
    [false, { request() { requests += 1; } }],
    [true, undefined],
  ]) {
    const stop = startViewerWakeLock({ document, isSecureContext, wakeLock });
    stop();
  }
  assert.equal(requests, 0);
});

test("acquires while visible, releases while hidden, reacquires on return and cleans up", async () => {
  const document = new FakeDocument();
  const locks = [];
  const stop = startViewerWakeLock({
    document,
    isSecureContext: true,
    wakeLock: {
      async request(type) {
        assert.equal(type, "screen");
        const lock = new FakeWakeLockSentinel();
        locks.push(lock);
        return lock;
      },
    },
  });
  await settle();
  assert.equal(locks.length, 1);
  document.setVisibility("hidden");
  assert.equal(locks[0].released, true);
  document.setVisibility("visible");
  await settle();
  assert.equal(locks.length, 2);
  stop();
  assert.equal(locks[1].released, true);
  document.setVisibility("hidden");
  document.setVisibility("visible");
  assert.equal(locks.length, 2);
});

test("reacquires after returning to the page following an unexpected release", async () => {
  const document = new FakeDocument();
  const locks = [];
  const stop = startViewerWakeLock({
    document,
    isSecureContext: true,
    wakeLock: { async request() { const lock = new FakeWakeLockSentinel(); locks.push(lock); return lock; } },
  });
  await settle();
  await locks[0].release();
  document.setVisibility("hidden");
  document.setVisibility("visible");
  await settle();
  assert.equal(locks.length, 2);
  stop();
});

test("a denied request is logged without displaying a warning", async () => {
  const document = new FakeDocument();
  const originalError = console.error;
  const errors = [];
  console.error = (...args) => errors.push(args);
  try {
    const stop = startViewerWakeLock({
      document,
      isSecureContext: true,
      wakeLock: { async request() { throw new Error("denied"); } },
    });
    await settle();
    assert.equal(errors.length, 1);
    stop();
  } finally {
    console.error = originalError;
  }
});

test("releases stale requests after visibility changes or cleanup", async () => {
  const document = new FakeDocument();
  const pending = [];
  const stop = startViewerWakeLock({
    document,
    isSecureContext: true,
    wakeLock: { request() { return new Promise((resolve) => pending.push(resolve)); } },
  });
  document.setVisibility("hidden");
  document.setVisibility("visible");
  const staleLock = new FakeWakeLockSentinel();
  pending[0](staleLock);
  await settle();
  assert.equal(staleLock.released, true);
  stop();
  const stoppedLock = new FakeWakeLockSentinel();
  pending[1](stoppedLock);
  await settle();
  assert.equal(stoppedLock.released, true);
});
