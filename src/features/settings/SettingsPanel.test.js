/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import { defaultTimerSettings } from "./timerSettings.js";

test("custom audio pickers display saved filenames beside their buttons", async () => {
  const server = await createServer({
    configFile: false, plugins: [react()],
    server: { middlewareMode: true }, appType: "custom", logLevel: "silent",
  });
  try {
    const { default: SettingsPanel } = await server.ssrLoadModule("/src/features/settings/SettingsPanel.jsx");
    const html = renderToStaticMarkup(createElement(SettingsPanel, {
      timerSettings: {
        ...defaultTimerSettings,
        alarmSound: "custom", alarmCustomAudio: { id: "one", name: "level.wav" },
        countdownWarningSound: "custom", countdownWarningCustomAudio: null,
      },
    }));
    assert.match(html, /Choose file<\/button><span[^>]*>level\.wav<\/span>/);
    assert.match(html, /Choose file<\/button><span[^>]*>No file chosen<\/span>/);
    assert.doesNotMatch(html, /Selected:/);
  } finally {
    await server.close();
  }
});
