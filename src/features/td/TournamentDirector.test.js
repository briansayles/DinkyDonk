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

test("director opens its timer with the tournament list's clock icon", async () => {
  const server = await createServer({
    configFile: false, plugins: [react()], server: { middlewareMode: true },
    appType: "custom", logLevel: "silent",
  });
  const previousWindow = globalThis.window;
  try {
    const { default: TournamentDirector } = await server.ssrLoadModule("/src/features/td/TournamentDirector.jsx");
    globalThis.window = { location: { pathname: "/tournament/one/td", hostname: "localhost", origin: "http://localhost" } };
    const markup = renderToStaticMarkup(createElement(TournamentDirector));
    assert.match(markup, /<a class="td-timer-link" href="\/tournament\/one" target="dinkydonk-timer-one"><span class="td-timer-button"><svg[^>]*><circle cx="12" cy="12" r="9"[^>]*><\/circle><path d="M12 7v5l3 2"[^>]*><\/path><\/svg><\/span>Open timer<\/a>/);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    await server.close();
  }
});

test("director summary reflects saved results without exposing future mystery bounties", async () => {
  const server = await createServer({
    configFile: false, plugins: [react()], server: { middlewareMode: true },
    appType: "custom", logLevel: "silent",
  });
  try {
    const { default: DirectorSummary } = await server.ssrLoadModule("/src/features/td/DirectorSummary.jsx");
    const { formatCurrency } = await server.ssrLoadModule("/src/domain/tournament.js");
    const tournament = {
      name: "Championship", buyins: Array.from({ length: 4 }, () => ({})),
      rebuys: [{}], addons: [{}, {}], bounties: [{}, {}], bustouts: [{}],
      buyinCost: 20, startingChipstack: 1000, rebuysAllowed: true, rebuyCost: 10, rebuyChipstack: 500,
      addonsAllowed: false, otherPrizePool: 30, otherChipstack: 1000,
      bountiesEnabled: true, bountyMandatory: false, bountyCost: 5, mysteryBountyEnabled: true,
      mysteryBountyPayouts: [98765], percentPaid: 50, payoutModel: "Standard",
      allowPayoutOverride: true, payoutPlaces: 2, payouts: [70, 50], maxPlayersPerTable: 9,
      levels: [{ duration: 10, smallBlind: 25, bigBlind: 50, ante: 0 }],
      timerIsRunning: true, timerStartedAt: 1000, timerElapsedMs: 30000,
    };
    const html = renderToStaticMarkup(createElement(DirectorSummary, { tournament, hostTime: 11000 }));
    assert.match(html, /Tournament summary/);
    assert.match(html, /<dt>Players remaining<\/dt><dd>3<\/dd>/);
    assert.match(html, /<dt>Average chipstack<\/dt><dd>1,833<\/dd>/);
    assert.match(html, /<dt>Time remaining<\/dt><dd>09:20<\/dd>/);
    assert.ok(html.includes(`<th scope="row">Total</th><td>5</td><td>5,500</td><td>${formatCurrency(120)}</td>`));
    assert.ok(html.includes(`<th scope="row">1</th><td></td><td>${formatCurrency(70)}</td>`));
    assert.match(html, /<dt>Bounty entries<\/dt><dd>2<\/dd>/);
    assert.ok(html.includes(`<dt>Bounty prize pool</dt><dd>${formatCurrency(10)}</dd>`));
    assert.doesNotMatch(html, /Add-ons|98765|Blinds schedule/);
    const mandatory = renderToStaticMarkup(createElement(DirectorSummary, {
      tournament: { ...tournament, bountyMandatory: true, timerIsRunning: false }, hostTime: 11000,
    }));
    assert.match(mandatory, /<dt>Bounty entries<\/dt><dd>4<\/dd>/);
    assert.match(mandatory, /<dt>Timer<\/dt><dd>Paused<\/dd>/);
    const noBounties = renderToStaticMarkup(createElement(DirectorSummary, {
      tournament: { ...tournament, bountiesEnabled: false, levels: [] }, hostTime: 11000,
    }));
    assert.match(noBounties, /Bounties not enabled/);
    assert.match(noBounties, /No timed levels/);
    assert.doesNotMatch(noBounties, /<h2>Revealed mystery bounties<\/h2>/);

    const results = renderToStaticMarkup(createElement(DirectorSummary, {
      tournament: {
        ...tournament,
        levels: [
          { duration: 10, smallBlind: 25, bigBlind: 50, ante: 0 },
          { duration: 5, isBreak: true },
          { duration: 10, smallBlind: 25, bigBlind: 50, ante: 0 },
          { duration: 10, smallBlind: 100, bigBlind: 200, ante: 25 },
        ],
        bustouts: [
          { name: "Winner", place: 2, payout: 50, blindLevel: 7, blinds: { smallBlind: 25, bigBlind: 50, ante: 0 } },
          { name: "Legacy", place: 3, payout: 0, blinds: { smallBlind: 100, bigBlind: 200, ante: 25 } },
          { name: "Ambiguous", place: 4, payout: null, blinds: { smallBlind: 25, bigBlind: 50, ante: 0 } },
        ],
        mysteryBountyPayouts: [9, 17, 33, 98765],
      },
      hostTime: 11000,
    }));
    assert.match(results, /<section class="print-new-page"><h2>Bustouts<\/h2>/);
    assert.ok(results.includes(`<th scope="row">2</th><td>Winner</td><td>${formatCurrency(50)}</td>`));
    assert.ok(results.includes(`<td>2</td><td>Winner</td><td>${formatCurrency(50)}</td><td>7</td><td>25/50</td>`));
    assert.ok(results.includes(`<td>3</td><td>Legacy</td><td>${formatCurrency(0)}</td><td>3*</td><td>100/200 + 25</td>`));
    assert.match(results, /<td>4<\/td><td>Ambiguous<\/td><td>—<\/td><td>—<\/td><td>25\/50<\/td>/);
    assert.match(results, /Level inferred from the current schedule/);
    assert.match(results, /<section class="print-new-page"><h2>Revealed mystery bounties<\/h2>/);
    assert.ok(results.includes(`<td>2</td><td>${formatCurrency(9)}</td>`));
    assert.ok(results.includes(`<td>4</td><td>${formatCurrency(33)}</td>`));
    assert.doesNotMatch(results, /98765/);
    assert.match(html, /No mystery bounties revealed/);
    assert.match(noBounties, /<h2>Bustouts<\/h2>/);
  } finally {
    await server.close();
  }
});

test("director summary leaves unnamed bustout names blank", async () => {
  const server = await createServer({
    configFile: false, plugins: [react()], server: { middlewareMode: true },
    appType: "custom", logLevel: "silent",
  });
  try {
    const { default: DirectorSummary } = await server.ssrLoadModule("/src/features/td/DirectorSummary.jsx");
    const tournament = {
      name: "Test", buyins: [{}, {}, {}, {}], rebuys: [], addons: [], bounties: [],
      bustouts: [
        { place: 1, name: "Unnamed" }, { place: 2, name: "" },
        { place: 3 }, { place: 4, name: "Unnamed Player" },
      ],
      levels: [], otherPrizePool: 0, otherChipstack: 0,
    };
    const html = renderToStaticMarkup(createElement(DirectorSummary, { tournament, hostTime: 0 }));
    assert.match(html, /<table class="print-layout" role="presentation"><thead><tr><td><div class="print-repeating-header">/);
    assert.match(html, /class="print-heading">[\s\S]*?<\/div><h1>Test<\/h1><p>Tournament summary · /);
    assert.match(html, /src="\/qr-buymecoffee\.png" alt="Buy Me a Coffee QR code"/);
    assert.match(html, /DinkyDonk is Free and Open Source Software/);
    for (const place of [1, 2, 3]) {
      assert.ok(html.includes(`<td>${place}</td><td></td>`));
    }
    assert.ok(html.includes("<td>4</td><td>Unnamed Player</td>"));
  } finally {
    await server.close();
  }
});

test("seating chart randomly assigns all remaining players to balanced tables", async () => {
  const server = await createServer({
    configFile: false, plugins: [react()], server: { middlewareMode: true },
    appType: "custom", logLevel: "silent",
  });
  try {
    const { default: SeatingChart, generateSeatingChart, getPersistedSeatingChart } = await server.ssrLoadModule("/src/features/td/SeatingChart.jsx");
    const tables = generateSeatingChart(20, 9, () => 0);
    assert.deepEqual(tables.map((table) => table.length), [7, 7, 6]);
    assert.deepEqual(tables.flat().slice().sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i + 1));
    assert.notDeepEqual(tables, generateSeatingChart(20, 9, () => 0.999));
    assert.deepEqual(generateSeatingChart(18, 9).map((table) => table.length), [9, 9]);
    assert.deepEqual(generateSeatingChart(10, 0).map((table) => table.length), [5, 5]);
    assert.deepEqual(generateSeatingChart(1, 9), [[1]]);
    assert.throws(() => generateSeatingChart(0, 9), /remaining player/);
    const html = renderToStaticMarkup(createElement(SeatingChart, { tournament: { name: "Test" }, tables }));
    assert.match(html, /<table class="print-layout" role="presentation"><thead><tr><td><div class="print-repeating-header">/);
    assert.match(html, /class="print-heading">[\s\S]*?<\/div><h1>Test<\/h1><p>Random seating chart<\/p>/);
    assert.match(html, /Random seating chart/);
    const persisted = getPersistedSeatingChart({
      buyins: [
        { playerId: "a", name: "A", tableNumber: 2, seatNumber: 1 },
        { playerId: "b", name: "B", tableNumber: 1, seatNumber: 1 },
      ],
      bustouts: [],
    });
    assert.deepEqual(persisted.map((table) => table.map((player) => player.name)), [["B"], ["A"]]);
    assert.throws(() => getPersistedSeatingChart({
      buyins: [{ playerId: "a", name: "A" }], bustouts: [],
    }), /Assign a table and seat/);
    assert.match(html, /current assigned table and seat numbers/);
    assert.match(html, /<h2>Table 1<\/h2>/);
    assert.match(html, /<h2>Table 3<\/h2>/);
    assert.match(html, /<th>Player<\/th>/);
    const sevenTableHtml = renderToStaticMarkup(createElement(SeatingChart, {
      tournament: { name: "Test" },
      tables: Array.from({ length: 7 }, () => [[1, 2]]),
    }));
    assert.equal((sevenTableHtml.match(/class="print-seating-grid"/g) ?? []).length, 2);
    assert.match(sevenTableHtml, /<h2>Table 7<\/h2>/);
    assert.match(html, /src="\/qr-buymecoffee\.png" alt="Buy Me a Coffee QR code"/);
    assert.match(html, /<td>1<\/td><td>\d+<\/td>/);
  } finally {
    await server.close();
  }
});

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
    assert.match(html, /<a class="td-home-button" href="\/app\?edit=one%2Ftwo" aria-label="Edit tournament" title="Edit tournament"><svg[^>]*aria-hidden="true"/);
    assert.match(html, /href="http:\/\/192\.168\.10\.25:60884\/tournament\/one%2Ftwo\/td"/);
    assert.match(html, /class="td-brand-icon" src="\/logo\.png" alt="DinkyDonk logo"/);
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
