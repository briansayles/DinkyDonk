/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

export function startViewerWakeLock({ wakeLock, isSecureContext, document }) {
  if (!isSecureContext || !wakeLock?.request) return () => {};

  let stopped = false;
  let generation = 0;
  let sentinel = null;

  async function release(lock) {
    try {
      await lock.release();
    } catch (error) {
      console.error("Could not release the viewer screen wake lock.", error);
    }
  }

  function onRelease() {
    sentinel = null;
  }

  function releaseCurrent() {
    if (!sentinel) return;
    const lock = sentinel;
    sentinel = null;
    lock.removeEventListener("release", onRelease);
    void release(lock);
  }

  async function acquire() {
    const requestGeneration = ++generation;
    try {
      const lock = await wakeLock.request("screen");
      if (stopped || requestGeneration !== generation || document.visibilityState !== "visible") {
        await release(lock);
        return;
      }
      sentinel = lock;
      lock.addEventListener("release", onRelease);
      if (lock.released) {
        lock.removeEventListener("release", onRelease);
        onRelease();
      }
    } catch (error) {
      if (!stopped && requestGeneration === generation && document.visibilityState === "visible") {
        console.error("Could not acquire the viewer screen wake lock.", error);
      }
    }
  }

  function onVisibilityChange() {
    generation += 1;
    releaseCurrent();
    if (document.visibilityState === "visible") void acquire();
  }

  document.addEventListener("visibilitychange", onVisibilityChange);
  if (document.visibilityState === "visible") void acquire();
  return () => {
    stopped = true;
    generation += 1;
    document.removeEventListener("visibilitychange", onVisibilityChange);
    releaseCurrent();
  };
}
