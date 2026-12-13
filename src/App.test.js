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

test("the desktop entry renders only the startup page", async () => {
  const server = await createServer({
    configFile: false, plugins: [react()], define: { APP_VERSION: '"test"' },
    server: { middlewareMode: true }, appType: "custom", logLevel: "silent",
  });
  try {
    const { default: App } = await server.ssrLoadModule("/src/App.jsx");
    const html = renderToStaticMarkup(createElement(App));
    assert.match(html, /Getting the table ready/);
    assert.match(html, /Version test/);
    assert.doesNotMatch(html, /tab-navigation|timer-display|guided-tournament-dialog/);
  } finally {
    await server.close();
  }
});
