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

test("warns when the viewer is insecure or the browser lacks wake lock", () => {
  const document = new FakeDocument();
  for (const [isSecureContext, expected] of [[false, /HTTP/], [true, /not supported/]]) {
    const warnings = [];
    const stop = startViewerWakeLock({
      document, isSecureContext, wakeLock: undefined, onWarning: (warning) => warnings.push(warning),
    });
    assert.match(warnings[0].message, expected);
    assert.equal(warnings[0].canRetry, false);
    stop();
  }
});

test("acquires while visible, releases while hidden, reacquires on return and cleans up", async () => {
  const document = new FakeDocument();
  const locks = [];
  const warnings = [];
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
    onWarning: (warning) => warnings.push(warning),
  });
  await settle();
  assert.equal(locks.length, 1);
  assert.equal(warnings.at(-1), null);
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

test("warns on unexpected release and reacquires after returning to the page", async () => {
  const document = new FakeDocument();
  const locks = [];
  const warnings = [];
  const stop = startViewerWakeLock({
    document,
    isSecureContext: true,
    wakeLock: { async request() { const lock = new FakeWakeLockSentinel(); locks.push(lock); return lock; } },
    onWarning: (warning) => warnings.push(warning),
  });
  await settle();
  await locks[0].release();
  assert.equal(warnings.at(-1).canRetry, true);
  document.setVisibility("hidden");
  document.setVisibility("visible");
  await settle();
  assert.equal(locks.length, 2);
  assert.equal(warnings.at(-1), null);
  stop();
});

test("a denied request reports an actionable warning", async () => {
  const document = new FakeDocument();
  const warnings = [];
  const originalError = console.error;
  const errors = [];
  console.error = (...args) => errors.push(args);
  try {
    const stop = startViewerWakeLock({
      document,
      isSecureContext: true,
      wakeLock: { async request() { throw new Error("denied"); } },
      onWarning: (warning) => warnings.push(warning),
    });
    await settle();
    assert.match(warnings.at(-1).message, /could not be enabled/);
    assert.equal(warnings.at(-1).canRetry, true);
    assert.equal(errors.length, 1);
    stop();
  } finally {
    console.error = originalError;
  }
});

test("releases stale requests after visibility changes or cleanup", async () => {
  const document = new FakeDocument();
  const pending = [];
  const warnings = [];
  const stop = startViewerWakeLock({
    document,
    isSecureContext: true,
    wakeLock: { request() { return new Promise((resolve) => pending.push(resolve)); } },
    onWarning: (warning) => warnings.push(warning),
  });
  document.setVisibility("hidden");
  document.setVisibility("visible");
  const staleLock = new FakeWakeLockSentinel();
  pending[0](staleLock);
  await settle();
  assert.equal(staleLock.released, true);
  assert.deepEqual(warnings, []);
  stop();
  const stoppedLock = new FakeWakeLockSentinel();
  pending[1](stoppedLock);
  await settle();
  assert.equal(stoppedLock.released, true);
  assert.deepEqual(warnings, []);
});
