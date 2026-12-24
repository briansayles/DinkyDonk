export const appTourStorageKey = "dinkydonk.appTourCompleted";

export function hasCompletedAppTour(storage) {
  try {
    return storage?.getItem(appTourStorageKey) === "true";
  } catch {
    return false;
  }
}

export function completeAppTour(storage) {
  try {
    storage?.setItem(appTourStorageKey, "true");
  } catch {
    // The tour still closes when browser storage is unavailable.
  }
}
