/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createServer } from "vite";

test("Vite discovers bundled sound files for selection", async () => {
  const root = await mkdtemp(join(tmpdir(), "dinkydonk-bundled-audio-"));
  let server;
  try {
    await mkdir(join(root, "public", "audio"), { recursive: true });
    await writeFile(join(root, "bundledAudio.js"), await readFile(new URL("./bundledAudio.js", import.meta.url)));
    await writeFile(join(root, "public", "audio", "round-end.wav"), "test");
    await writeFile(join(root, "public", "audio", "default end of round.wav"), "test");
    await writeFile(join(root, "public", "audio", "warning.mp3"), "test");
    server = await createServer({ root, configFile: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
    const { bundledSounds } = await server.ssrLoadModule("/bundledAudio.js");
    assert.deepEqual(bundledSounds, [
      { value: "bundled:default end of round.wav", label: "default end of round" },
      { value: "bundled:round-end.wav", label: "round end" },
      { value: "bundled:warning.mp3", label: "warning" },
    ]);
  } finally {
    if (server) await server.close();
    await rm(root, { recursive: true, force: true });
  }
});
