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

test("structure editor groups buyin fields and preserves bounty settings", async () => {
  const server = await createServer({
    configFile: false,
    plugins: [react()],
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const { createTournamentDraft, getBountyCostError, getMysteryBountyPlan, getMysteryBountySettingsError, getMysteryBountyTriggerError, mergeTournamentDraftChanges, tournamentFromDraft } =
      await server.ssrLoadModule("/src/features/tournaments/tournamentDraft.js");
    const { default: TournamentEditor } =
      await server.ssrLoadModule("/src/features/tournaments/TournamentEditor.jsx");
    const original = {
      id: "one", name: "One", levels: [], bounties: [{ name: "Unnamed", timestamp: 1 }],
      mysteryBountyMin: 10, mysteryBountyMax: 100, mysteryBountySkew: 1.1, mysteryBountyPayouts: [10, 20],
      payoutRoundTo: 5,
    };
    const draft = createTournamentDraft(original);
    const editor = renderToStaticMarkup(createElement(TournamentEditor, { draft }));
    const savingEditor = renderToStaticMarkup(createElement(TournamentEditor, {
      draft, autoSave: true, saving: true,
    }));
    assert.match(savingEditor, /Structure name<input type="text" required="" value="One"/);
    assert.match(savingEditor, /Saving changes…/);
    const explicitSavingEditor = renderToStaticMarkup(createElement(TournamentEditor, {
      draft, saving: true,
    }));
    assert.match(explicitSavingEditor, /Structure name<input type="text" disabled/);
    assert.match(editor, /id="edit-entry-buyin"[\s\S]*?Buyin Cost[\s\S]*?Buyin Chipstack[\s\S]*?Buyin description/);
    assert.doesNotMatch(editor, />Starting Chipstack</);
    assert.equal(draft.bountiesEnabled, false);
    assert.equal(draft.bountyMandatory, false);
    assert.equal(draft.bountyCost, "");
    draft.bountiesEnabled = true;
    draft.bountyMandatory = true;
    draft.bountyCost = "7.5";
    const saved = tournamentFromDraft(draft, original.id, original);
    assert.equal(saved.bountyCost, 7.5);
    assert.equal(saved.bountiesEnabled, true);
    assert.equal(saved.bountyMandatory, true);
    assert.deepEqual(saved.bounties, original.bounties);
    assert.equal(saved.mysteryBountyMin, 10);
    assert.equal(saved.mysteryBountyMax, 100);
    assert.equal(saved.mysteryBountySkew, 1.1);
    assert.deepEqual(saved.mysteryBountyPayouts, [10, 20]);
    assert.equal(saved.payoutRoundTo, 5);
    assert.equal(draft.mysteryBountySkew, "1.1");
    assert.equal(getBountyCostError(draft), "");
    assert.match(getBountyCostError({ ...draft, bountyCost: "-1" }), /non-negative/);
    assert.match(getBountyCostError({ ...draft, bountyCost: "invalid" }), /non-negative/);

    assert.equal(draft.mysteryBountyEnabled, false);
    assert.doesNotMatch(editor, /Level number|Number of players/);
    draft.mysteryBountyEnabled = true;
    draft.levels = [
      { isBreak: false }, { isBreak: true }, { isBreak: false },
      { isBreak: false }, { isBreak: false },
    ];
    draft.mysteryBountyLevel = "4";
    draft.mysteryBountyPlayers = "12";
    let markup = renderToStaticMarkup(createElement(TournamentEditor, { draft }));
    assert.match(markup, /Mystery Bounty[\s\S]*Trigger[\s\S]*At the end of a specific level[\s\S]*When down to a specific number of players[\s\S]*When in the money[\s\S]*Level number/);
    assert.match(markup, /Level number<input type="number" min="1" max="4" step="1"/);
    assert.doesNotMatch(markup, /Number of players/);
    assert.match(markup, /Minimum bounty<input type="number" min="0" max="9007199254740991" step="1"/);
    assert.match(markup, /Maximum bounty<input type="number" min="0" max="9007199254740991" step="1"/);
    assert.match(markup, /Skew<input type="number" min="0.1" max="4" step="0.1"/);
    assert.match(markup, /Skew<input[^>]*title="Controls how unevenly the mystery bounty pool is distributed\.[^"]*Lower values[^"]*higher values/);
    assert.equal(getMysteryBountySettingsError(draft), "");
    assert.match(
      getMysteryBountySettingsError({ ...draft, mysteryBountyMin: 100, mysteryBountyMax: 10 }),
      /minimum cannot exceed/,
    );
    assert.deepEqual(getMysteryBountyPlan({
      ...draft,
      mysteryBountyTrigger: "players",
      mysteryBountyPlayers: 12,
      bountyCost: 10,
      mysteryBountyMin: 5,
      mysteryBountyMax: 20,
    }), {
      payoutCount: 11,
      minimumEntries: 6,
      maximumEntries: 22,
    });
    for (const invalid of ["", "-1", "1.5", "9007199254740992"]) {
      assert.match(getMysteryBountySettingsError({ ...draft, mysteryBountyMin: invalid }), /whole numbers/);
      assert.match(getMysteryBountySettingsError({ ...draft, mysteryBountyMax: invalid }), /whole numbers/);
    }
    for (const invalid of ["", "0", "-0.1", "4.1", "1.11"]) {
      assert.match(getMysteryBountySettingsError({ ...draft, mysteryBountySkew: invalid }), /skew/);
    }
    for (const valid of ["0.1", "3.9", "4"]) {
      assert.equal(getMysteryBountySettingsError({ ...draft, mysteryBountySkew: valid }), "");
    }
    assert.equal(getMysteryBountySettingsError({ ...draft, mysteryBountyEnabled: false, mysteryBountySkew: "0" }), "");
    assert.equal(getMysteryBountySettingsError({ ...draft, bountiesEnabled: false, mysteryBountySkew: "0" }), "");
    assert.equal(createTournamentDraft({ name: "New", levels: [] }).mysteryBountySkew, "0.1");
    draft.mysteryBountyMin = "15";
    draft.mysteryBountyMax = "150";
    draft.mysteryBountySkew = "3.9";
    assert.equal(getMysteryBountyTriggerError(draft), "");
    for (const invalid of ["", "0", "1.5", "5"]) {
      assert.match(getMysteryBountyTriggerError({ ...draft, mysteryBountyLevel: invalid }), /blind level/);
    }
    assert.match(getMysteryBountyTriggerError({ ...draft, levels: draft.levels.slice(0, -1) }), /blind level/);
    assert.match(getMysteryBountyTriggerError({ ...draft, levels: [{ isBreak: true }] }), /blind level/);
    draft.mysteryBountyTrigger = "players";
    markup = renderToStaticMarkup(createElement(TournamentEditor, { draft }));
    assert.match(markup, /Number of players/);
    assert.doesNotMatch(markup, /Level number/);
    const mysterySaved = tournamentFromDraft(draft, original.id, original);
    assert.equal(mysterySaved.mysteryBountyEnabled, true);
    assert.equal(mysterySaved.mysteryBountyTrigger, "players");
    assert.equal(mysterySaved.mysteryBountyLevel, 4);
    assert.equal(mysterySaved.mysteryBountyPlayers, 12);
    assert.equal(mysterySaved.mysteryBountyMin, 15);
    assert.equal(mysterySaved.mysteryBountyMax, 150);
    assert.equal(mysterySaved.mysteryBountySkew, 3.9);
    assert.equal(createTournamentDraft(mysterySaved).mysteryBountySkew, "3.9");
    assert.equal(createTournamentDraft(mysterySaved).mysteryBountyLevel, 4);
    assert.equal(createTournamentDraft(mysterySaved).mysteryBountyPlayers, 12);
    for (const invalid of ["", "0", "-1", "1.5", "4294967296"]) {
      assert.match(getMysteryBountyTriggerError({ ...draft, mysteryBountyPlayers: invalid }), /whole number/);
    }
    assert.equal(getMysteryBountyTriggerError({ ...draft, bountiesEnabled: false, mysteryBountyPlayers: "" }), "");
    draft.mysteryBountyTrigger = "inMoney";
    draft.mysteryBountyLevel = "";
    draft.mysteryBountyPlayers = "";
    markup = renderToStaticMarkup(createElement(TournamentEditor, { draft }));
    assert.doesNotMatch(markup, /Level number|Number of players/);
    assert.equal(getMysteryBountyTriggerError(draft), "");
    const moneySaved = tournamentFromDraft(draft, original.id, original);
    assert.equal(createTournamentDraft(moneySaved).mysteryBountyTrigger, "inMoney");

    const base = {
      id: "one", name: "One", levels: [], chips: [], bountyCost: 5,
      mysteryBountyMin: 10, mysteryBountyMax: 100, mysteryBountySkew: 1,
      mysteryBountyPayouts: null, bustouts: [], timerElapsedMs: 1,
    };
    const edited = { ...base, mysteryBountyMin: 15 };
    const current = {
      ...base, bountyCost: 7, mysteryBountyPayouts: [20, 30],
      bustouts: [{ place: 3 }], timerElapsedMs: 500,
    };
    const merged = mergeTournamentDraftChanges(base, edited, current);
    assert.equal(merged.mysteryBountyMin, 15);
    assert.equal(merged.bountyCost, 7);
    assert.deepEqual(merged.mysteryBountyPayouts, [20, 30]);
    assert.deepEqual(merged.bustouts, [{ place: 3 }]);
    assert.equal(merged.timerElapsedMs, 500);
    assert.equal(mergeTournamentDraftChanges(base, edited, { ...current, mysteryBountyMin: 20 }), null);
    assert.equal(mergeTournamentDraftChanges(base, edited, { ...current, mysteryBountyMin: 15 }).mysteryBountyMin, 15);

    const savedStructure = {
      ...base,
      chips: [{
        color: "#ffffff", denomination: 25, availableQuantity: 100, quantityPerPlayer: 8,
        edgeSpotColor: "#000000", edgeSpotQuantity: 4, textColor: "#ffffff",
      }],
      levels: [{ duration: 20, smallBlind: 25, bigBlind: 50, ante: null, isBreak: false }],
    };
    const reorderKeys = (value) => Array.isArray(value)
      ? value.map(reorderKeys)
      : value && typeof value === "object"
        ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, reorderKeys(value[key])]))
        : value;
    const laterRead = reorderKeys(savedStructure);
    const secondDraft = { ...createTournamentDraft(savedStructure), mysteryBountySkew: "1.2" };
    const secondEdit = tournamentFromDraft(secondDraft, savedStructure.id, savedStructure);
    const secondSave = mergeTournamentDraftChanges(savedStructure, secondEdit, laterRead);
    assert.ok(secondSave);
    assert.equal(secondSave.mysteryBountySkew, 1.2);
    assert.deepEqual(secondSave.chips, laterRead.chips);
    assert.deepEqual(secondSave.levels, laterRead.levels);
    const zeroAnte = { ...secondEdit, levels: [{ ...secondEdit.levels[0], ante: 0 }] };
    assert.equal(mergeTournamentDraftChanges(savedStructure, zeroAnte, laterRead).levels[0].ante, 0);
    const remoteChipEdit = { ...laterRead, chips: [{ ...laterRead.chips[0], denomination: 50 }] };
    assert.equal(mergeTournamentDraftChanges(savedStructure, secondEdit, remoteChipEdit).chips[0].denomination, 50);
    const localChipEdit = { ...secondEdit, chips: [{ ...secondEdit.chips[0], denomination: 100 }] };
    assert.equal(mergeTournamentDraftChanges(savedStructure, localChipEdit, remoteChipEdit), null);
  } finally {
    await server.close();
  }
});
