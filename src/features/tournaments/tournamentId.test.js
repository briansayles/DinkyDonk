import assert from "node:assert/strict";
import test from "node:test";
import { createTournamentId } from "./tournamentId.js";

test("generates a UUID using secure random bytes when randomUUID is unavailable", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  Object.defineProperty(globalThis, "crypto", {
    configurable: true,
    value: { getRandomValues: (bytes) => bytes.fill(255) },
  });
  try {
    assert.equal(createTournamentId(), "ffffffff-ffff-4fff-bfff-ffffffffffff");
  } finally {
    if (original) Object.defineProperty(globalThis, "crypto", original);
    else delete globalThis.crypto;
  }
});
