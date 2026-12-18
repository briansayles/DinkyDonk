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
        payoutSound: "custom", payoutCustomAudio: { id: "three", name: "prize.wav" },
        mysteryBountySound: "custom", mysteryBountyCustomAudio: { id: "four", name: "bounty.mp3" },
        payoutSpeechEnabled: true,
      },
    }));
    assert.match(html, /Choose file<\/button><span[^>]*>level\.wav<\/span>/);
    assert.match(html, /Choose file<\/button><span[^>]*>No file chosen<\/span>/);
    assert.match(html, /Choose file<\/button><span[^>]*>prize\.wav<\/span>/);
    assert.match(html, /Choose file<\/button><span[^>]*>bounty\.mp3<\/span>/);
    assert.match(html, /aria-label="Speak payout message"[^>]*checked/);
    assert.match(html, /aria-label="Speak mystery bounty message"/);
    assert.equal((html.match(/>Preview<\/button>/g) ?? []).length, 6);
    assert.match(html, /Timer start sound/);
    assert.equal((html.match(/class="settings-audio-event-row"/g) ?? []).length, 6);
    assert.match(html, /settings-audio-event-header[^>]*><span>Event<\/span><span>Sound<\/span><span>Warning seconds<\/span><span>Speech<\/span><span>Spoken text<\/span><span>Preview/);
    assert.match(html, /Seconds remaining for level countdown warning/);
    assert.match(html, /Level change spoken text/);
    assert.match(html, /Level countdown warning spoken text/);
    assert.doesNotMatch(html, /Selected:/);
    const { useTimer } = await server.ssrLoadModule("/src/features/timer/useTimer.js");
    function TimerProbe() {
      const timer = useTimer({
        activeTab: "Settings", activeTournament: null, timerMessages: [],
        timerSettings: defaultTimerSettings, setTimerSettingsError() {}, readOnly: true,
      });
      assert.equal(typeof timer.previewPayout, "function");
      assert.equal(typeof timer.previewMysteryBounty, "function");
      return null;
    }
    renderToStaticMarkup(createElement(TimerProbe));
    const unavailable = renderToStaticMarkup(createElement(SettingsPanel, {
      timerSettings: {
        ...defaultTimerSettings,
        alarmSound: "bundled:removed.wav", countdownWarningSound: "bundled:removed.wav",
      },
    }));
    assert.equal((unavailable.match(/Unavailable: removed\.wav/g) ?? []).length, 2);
  } finally {
    await server.close();
  }
});
