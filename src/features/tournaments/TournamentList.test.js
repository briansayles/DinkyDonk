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

test("each tournament director button opens its own tournament and is disabled while saving", async () => {
  const server = await createServer({
    configFile: false,
    plugins: [react()],
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  test("expanded tournaments show the applicable bounty settings", async () => {
    const server = await createServer({
      configFile: false,
      plugins: [react()],
      server: { middlewareMode: true },
      appType: "custom",
      logLevel: "silent",
    });
    try {
      const { default: TournamentList } = await server.ssrLoadModule(
        "/src/features/tournaments/TournamentList.jsx",
      );
      const { formatCurrency } = await server.ssrLoadModule("/src/domain/tournament.js");
      const tournament = {
        id: "one", name: "First", levels: [], chips: [],
        bountiesEnabled: true, bountyCost: 0, bountyMandatory: true,
        mysteryBountyEnabled: true, mysteryBountyTrigger: "level", mysteryBountyLevel: 4,
        mysteryBountyPlayers: 12, mysteryBountyMin: 0, mysteryBountyMax: 100,
        mysteryBountySkew: 1.2,
      };
      const render = (changes = {}, expanded = true) => renderToStaticMarkup(createElement(TournamentList, {
        tournaments: [{ ...tournament, ...changes }],
        expandedTournamentId: expanded ? "one" : null,
      }));

      assert.doesNotMatch(render({}, false), /Bounty Settings/);
      const disabled = render({ bountiesEnabled: false });
      assert.match(disabled, /<dt>Bounties Enabled\?<\/dt><dd>No<\/dd>/);
      assert.doesNotMatch(disabled, /<dt>Bounty Cost<\/dt>|<dt>Mystery Bounty<\/dt>/);
      const regular = render({ mysteryBountyEnabled: false, bountyMandatory: false });
      assert.match(regular, /<dt>Mandatory for each buy-in\?<\/dt><dd>No<\/dd>/);
      assert.match(regular, /<dt>Mystery Bounty<\/dt><dd>No<\/dd>/);
      assert.doesNotMatch(regular, /<dt>Trigger<\/dt>/);

      const level = render();
      assert.ok(level.includes(`<dt>Bounty Cost</dt><dd>${formatCurrency(0)}</dd>`));
      assert.match(level, /<dt>Mandatory for each buy-in\?<\/dt><dd>Yes<\/dd>/);
      assert.match(level, /<dt>Mystery Bounty<\/dt><dd>Yes<\/dd>/);
      assert.match(level, /At the end of level 4/);
      assert.ok(level.includes(`<dt>Minimum bounty</dt><dd>${formatCurrency(0)}</dd>`));
      assert.ok(level.includes(`<dt>Maximum bounty</dt><dd>${formatCurrency(100)}</dd>`));
      assert.match(level, /title="Controls how unevenly the mystery bounty pool is distributed\.[^"]*Lower values[^"]*higher values[^"]*"><dt>Skew<\/dt>/);
      assert.match(level, /<dt>Skew<\/dt><dd>1.2<\/dd>/);
      assert.match(render({ mysteryBountyTrigger: "players" }), /When down to 12 players/);
      assert.match(render({ mysteryBountyTrigger: "inMoney" }), /When in the money/);
      assert.match(render({ bountyCost: null }), /<dt>Bounty Cost<\/dt><dd><\/dd>/);
    } finally {
      await server.close();
    }
  });
  try {
    const { default: TournamentList } = await server.ssrLoadModule(
      "/src/features/tournaments/TournamentList.jsx",
    );
    const opened = [];
    const props = {
      tournaments: [
        { id: "one", name: "First", levels: [], chips: [] },
        { id: "two", name: "Second", levels: [], chips: [] },
      ],
      onOpenDirector: (id) => opened.push(id),
    };
    function findButtons(node, result = []) {
      if (Array.isArray(node)) {
        node.forEach((child) => findButtons(child, result));
      } else if (node?.props) {
        if (node.type === "button" && node.props.title === "Open tournament director") {
          result.push(node);
        }
        findButtons(node.props.children, result);
      }
      return result;
    }

    const list = TournamentList(props);
    const buttons = findButtons(list);
    const markup = renderToStaticMarkup(createElement(TournamentList, props));
    assert.deepEqual(buttons.map((button) => button.props["aria-label"]), [
      "Open tournament director for First",
      "Open tournament director for Second",
    ]);
    assert.match(markup, /class="tournament-card-action tournament-card-director-action"/);
    assert.match(markup, /title="Open tournament director"[^>]*>.*?d="M4 10h16v10H4z/s);
    assert.doesNotMatch(markup, /title="Go to Timer"/);
    assert.match(markup, /title="Open tournament timer"[^>]*>.*?d="M12 7v5l3 2"/s);
    assert.match(markup, /title="Open tournament timer"[^>]*>.*?<\/button><button[^>]*title="Copy"/s);
    buttons.forEach((button) => button.props.onClick());
    assert.deepEqual(opened, ["one", "two"]);
    assert.ok(findButtons(TournamentList({ ...props, saving: true }))
      .every((button) => button.props.disabled));
  } finally {
    await server.close();
  }
});
