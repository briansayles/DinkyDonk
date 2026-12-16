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
import { webcrypto } from "node:crypto";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import { openTournamentPrintWindow } from "./printWindow.js";

test("print sheet includes tournament configuration without live results", async () => {
  const server = await createServer({
    configFile: false, plugins: [react()], server: { middlewareMode: true },
    appType: "custom", logLevel: "silent",
  });
  try {
    const { default: PrintButton, TournamentPrintSheet, openTournamentPrintPage } = await server.ssrLoadModule(
      "/src/features/tournaments/TournamentPrint.jsx",
    );
    const tournament = {
      name: "<Championship>", buyinCost: 25, startingChipstack: 5000,
      buyinDescription: "One entry", rebuysAllowed: true, rebuyCost: 10,
      rebuyChipstack: 2000, addonsAllowed: false,
      bountiesEnabled: true, bountyCost: 5, bountyMandatory: true,
      mysteryBountyEnabled: true, mysteryBountyTrigger: "players", mysteryBountyPlayers: 8,
      mysteryBountyMin: 10, mysteryBountyMax: 100, mysteryBountySkew: 1.2,
      percentPaid: 20, payoutModel: "Standard", allowPayoutOverride: true,
      payoutRoundTo: 5, maxPlayersPerTable: 8,
      chips: [{ color: "#ff0000", textColor: "#ffffff", edgeSpotColor: "#00ff00", edgeSpotQuantity: 4, denomination: 25, quantityPerPlayer: 10, availableQuantity: 100 },
        { color: "#008800", denomination: 50, quantityPerPlayer: 0, availableQuantity: 0 },
        { color: "#000000", denomination: 100, quantityPerPlayer: 0, availableQuantity: 0 }],
      levels: [
        { duration: 10, smallBlind: 25, bigBlind: 50, ante: 0 },
        { duration: 5, isBreak: true },
        { duration: 20, smallBlind: 100, bigBlind: 200, ante: 100 },
      ],
      buyins: [{ name: "Private player" }], payouts: [500],
    };
    const markup = renderToStaticMarkup(createElement(TournamentPrintSheet, { tournament }));
    assert.match(markup, /<table class="print-layout" role="presentation"><thead><tr><td><div class="print-repeating-header">/);
    assert.match(markup, /&lt;Championship&gt;/);
    assert.match(markup, /<img[^>]*src="\/dinkydonk_logo_transparent_edges\.png"[^>]*\/><strong>DinkyDonk<\/strong>/);
    assert.match(markup, /class="print-heading">[\s\S]*?<\/div><h1>&lt;Championship&gt;<\/h1><p>Tournament setup<\/p><\/div>/);
    assert.equal((markup.match(/&lt;Championship&gt;/g) ?? []).length, 1);
    assert.match(markup, /DinkyDonk is Free and Open Source Software\. Buy the Devloper a Coffee to say Thanks/);
    assert.match(markup, /src="\/qr-code\.png" alt="Buy Me a Coffee QR code"/);
    for (const section of ["Entries", "Bounties", "Payouts and tables", "Chips", "Blinds schedule"]) {
      assert.ok(markup.includes(`<h2>${section}</h2>`));
    }
    assert.match(markup, /<section class="print-new-page"><h2>Blinds schedule<\/h2>/);
    assert.match(markup, /<dt>Rebuys allowed<\/dt><dd>Yes<\/dd>/);
    assert.match(markup, /<dt>Add-ons allowed<\/dt><dd>No<\/dd>/);
    assert.doesNotMatch(markup, /<dt>Add-on cost<\/dt>/);
    assert.match(markup, /When down to 8 players/);
    assert.match(markup, /<dt>Skew<\/dt><dd>1.2<\/dd>/);
    assert.match(markup, /<dt>Payout rounding<\/dt><dd>[^<]*5/);
    assert.match(markup, /<th>Color<\/th><th>Denomination<\/th><th>Per player<\/th><th>Available<\/th>/);
    assert.match(markup, /class="print-chip-swatch"[^>]*background-color:#ff0000[^>]*><\/span><\/td><td>25<\/td><td>10<\/td><td>100/);
    assert.doesNotMatch(markup, /Text color|Edge color|Spots|#00ff00/);
    assert.doesNotMatch(markup, /<footer/);
    assert.match(markup, /<th scope="row">Break<\/th>/);
    assert.match(markup, /<th scope="row">2<\/th><td>20<\/td>/);
    assert.match(markup, /<th scope="row">1<\/th><td>10<\/td><td>25<\/td><td>50<\/td><td>0<\/td><td><span class="print-chip-swatch" style="background-color:#ff0000" aria-label="Color up 25 chip \(#ff0000\)"><\/span><span class="print-chip-swatch" style="background-color:#008800" aria-label="Color up 50 chip \(#008800\)"><\/span><\/td>/);
    assert.match(markup, /<th scope="row">Break<\/th><td>5<\/td><td>—<\/td><td>—<\/td><td>—<\/td><td>—<\/td>/);
    assert.doesNotMatch(markup, /Private player/);

    const disabled = renderToStaticMarkup(createElement(TournamentPrintSheet, {
      tournament: { name: "Empty", levels: [], bountiesEnabled: false },
    }));
    assert.match(disabled, /No chips defined/);
    assert.match(disabled, /No levels defined/);
    assert.doesNotMatch(disabled, /<dt>Mystery bounty<\/dt>/);
    const button = renderToStaticMarkup(createElement(PrintButton, { tournament, disabled: true }));
    assert.match(button, /aria-label="Print setup for &lt;Championship&gt;"/);
    assert.match(button, /disabled=""/);
    assert.throws(() => openTournamentPrintPage({}, ""), /ID is required/);
  } finally {
    await server.close();
  }
});

test("isolated print window waits for preparation and reports blocked windows", async () => {
  let child;
  let received;
  let opened;
  const browser = {
    crypto: webcrypto, BroadcastChannel, setTimeout, clearTimeout,
    open: (...args) => {
      opened = args;
      const requestId = new URL(args[0], "http://localhost").searchParams.get("printRequest");
      child = new BroadcastChannel(`tournament-print-${requestId}`);
      received = new Promise((resolve) => { child.onmessage = (event) => resolve(event.data); });
      child.postMessage("ready");
      return null;
    },
  };
  let finishPreparation;
  const preparation = new Promise((resolve) => { finishPreparation = resolve; });
  const opening = openTournamentPrintWindow(browser, "/tournament-print.html?tournament=one&report=summary", () => preparation);
  assert.match(opened[0], /^\/tournament-print\.html\?tournament=one&report=summary&printRequest=/);
  assert.deepEqual(opened.slice(1), ["_blank", "noopener,popup,width=1100,height=800"]);
  finishPreparation(true);
  assert.equal(await opening, true);
  assert.equal(await received, "start");
  child.close();

  assert.equal(await openTournamentPrintWindow(browser, "/tournament-print.html?tournament=one", async () => false), false);
  assert.equal(await received, "cancel");
  child.close();

  const slow = openTournamentPrintWindow(browser, "/tournament-print.html?tournament=one", () => new Promise(() => {}));
  child.postMessage("timeout");
  await assert.rejects(slow, /timed out/);
  child.close();

  const blocked = { ...browser, open: () => null, setTimeout: (callback) => setTimeout(callback, 1) };
  await assert.rejects(openTournamentPrintWindow(blocked, "/tournament-print.html?tournament=one"), /did not open/);
});
