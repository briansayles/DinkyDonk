export function startViewerWakeLock({ wakeLock, isSecureContext, document, onWarning }) {
  if (!isSecureContext) {
    onWarning({
      message: "Keep awake is unavailable on HTTP network links. The screen may sleep; HTTPS or localhost is required.",
      canRetry: false,
    });
    return () => {};
  }
  if (!wakeLock?.request) {
    onWarning({
      message: "Keep awake is not supported by this browser. The screen may sleep.",
      canRetry: false,
    });
    return () => {};
  }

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
    if (!stopped && document.visibilityState === "visible") {
      onWarning({
        message: "Keep awake was stopped by the browser or device. The screen may sleep.",
        canRetry: true,
      });
    }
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
      } else {
        onWarning(null);
      }
    } catch (error) {
      if (!stopped && requestGeneration === generation && document.visibilityState === "visible") {
        console.error("Could not acquire the viewer screen wake lock.", error);
        onWarning({
          message: "Keep awake could not be enabled. The screen may sleep.",
          canRetry: true,
        });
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
