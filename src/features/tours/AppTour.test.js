/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import assert from "node:assert/strict";
import test from "node:test";
import {
  appTourStorageKey,
  completeAppTour,
  hasCompletedAppTour,
} from "./appTourStorage.js";

test("app tour completion persists in the current browser", () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  assert.equal(hasCompletedAppTour(storage), false);
  completeAppTour(storage);
  assert.equal(values.get(appTourStorageKey), "true");
  assert.equal(hasCompletedAppTour(storage), true);
});
