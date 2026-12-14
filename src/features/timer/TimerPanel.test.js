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
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";

test("optional timer header actions precede fullscreen without affecting other timers", async () => {
  const server = await createServer({
    configFile: false,
    plugins: [react()],
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });
  try {
    const { default: TimerPanel } = await server.ssrLoadModule("/src/features/timer/TimerPanel.jsx");
    const { default: MysteryBountyDialog } = await server.ssrLoadModule("/src/features/tournaments/MysteryBountyDialog.jsx");
    const props = { timerChips: [], totalDurationMs: 0 };
    const action = createElement("button", { "aria-label": "Enable sound" });
    const html = renderToStaticMarkup(createElement(TimerPanel, { ...props, headerActions: action }));
    assert.match(html, /timer-current-blinds-row-extra-actions/);
    assert.match(html, /aria-label="Enable sound"[\s\S]*aria-label="Enter fullscreen"/);
    const defaultHtml = renderToStaticMarkup(createElement(TimerPanel, props));
    assert.doesNotMatch(defaultHtml, /timer-current-blinds-row-extra-actions|aria-label="Enable sound"/);
    assert.doesNotMatch(defaultHtml, /aria-label="(?:Play|Pause|Reset) timer"/);
    for (const [amount, expected, place, ordinal] of [
      [5, "5.00", 2, "2nd"], [5.1, "5.10", 3, "3rd"],
      [5.12, "5.12", 4, "4th"], [5, "5.00", 11, "11th"],
      [5, "5.00", 12, "12th"], [5, "5.00", 13, "13th"],
      [5, "5.00", 21, "21st"],
    ]) {
      const banner = renderToStaticMarkup(createElement(TimerPanel, {
        ...props, payoutNotification: { amount, place, kind: "bounty" },
      }));
      assert.match(banner, /Tournament complete|This structure has no timed levels/);
      assert.match(banner, /timer-bounty-notification/);
      assert.ok(banner.includes(expected));
      assert.ok(banner.includes(`for ${ordinal} place knockout`));
      const dialog = renderToStaticMarkup(createElement(MysteryBountyDialog, {
        notifications: [{ amount, place, kind: "bounty" }], onDismiss() {},
      }));
      const timerText = /class="timer-message-text[^"]*">([^<]+)<\/span>/.exec(banner)?.[1];
      const dialogText = /class="mystery-bounty-amount">([^<]+)<\/p>/.exec(dialog)?.[1];
      assert.ok(timerText);
      assert.equal(dialogText, timerText);
      const prize = { amount, place, kind: "prize" };
      const prizeBanner = renderToStaticMarkup(createElement(TimerPanel, {
        ...props, payoutNotification: prize,
      }));
      const prizeDialog = renderToStaticMarkup(createElement(MysteryBountyDialog, {
        notifications: [prize], onDismiss() {},
      }));
      const prizeText = /class="timer-message-text[^"]*">([^<]+)<\/span>/.exec(prizeBanner)?.[1];
      assert.match(prizeText, new RegExp(`^Prize Won: .*${expected} for ${ordinal} place$`));
      assert.equal(/class="mystery-bounty-amount">([^<]+)<\/p>/.exec(prizeDialog)?.[1], prizeText);
    }

  } finally {
    await server.close();
  }
});
