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

test("director displays a mobile QR link for its tournament", async () => {
  const server = await createServer({
    configFile: false,
    plugins: [react()],
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });
  const previousWindow = globalThis.window;
  try {
    const { default: TournamentDirector } = await server.ssrLoadModule(
      "/src/features/td/TournamentDirector.jsx",
    );
    globalThis.window = {
      location: {
        hostname: "192.168.10.25",
        origin: "http://192.168.10.25:60884",
        pathname: "/tournament/one%2Ftwo/td",
        search: "",
      },
    };
    const html = renderToStaticMarkup(createElement(TournamentDirector));
    assert.match(html, /href="http:\/\/192\.168\.10\.25:60884\/tournament\/one%2Ftwo\/td"/);
    assert.match(html, /class="td-brand-icon" src="\/dinkydonk_logo_transparent_edges\.png" alt="DinkyDonk logo"/);
    assert.match(html, /<svg[^>]*aria-hidden="true"/);
    assert.match(html, />Open on Mobile</);

    globalThis.window.location.hostname = "localhost";
    const localHtml = renderToStaticMarkup(createElement(TournamentDirector));
    assert.match(localHtml, /Open using a network address to share on mobile/);
    assert.doesNotMatch(localHtml, />Open on Mobile</);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    await server.close();
  }
});
