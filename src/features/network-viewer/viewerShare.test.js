/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  getDirectorShareUrl, getRequestedTournamentId, getTournamentPageUrl, getTournamentUrl, getViewerShareUrl,
  openTournamentPageInNewTab,
} from "./viewerShare.js";

test("viewer share URL uses a tournament ID and preserves the network address and port", () => {
  assert.equal(getViewerShareUrl({
    hostname: "192.168.10.25",
    origin: "http://192.168.10.25:60884",
    pathname: "/tournament/one",
  }, "one"), "http://192.168.10.25:60884/tournament/one");
  assert.equal(getViewerShareUrl({
    hostname: "timer.example.test",
    origin: "https://timer.example.test",
    pathname: "/tournament/one",
  }, "one"), "https://timer.example.test/tournament/one");
  assert.equal(getViewerShareUrl({ hostname: "timer.example.test", origin: "https://timer.example.test" }, null), null);
});

test("network timer and director open their scoped pages in separate tabs", () => {
  const opened = [];
  const browser = {
    open(url, target) {
      const tab = { opener: browser };
      opened.push({ url, target, tab });
      return tab;
    },
  };
  openTournamentPageInNewTab(browser, "one/two");
  openTournamentPageInNewTab(browser, "other", true);
  assert.deepEqual(opened.map(({ url, target }) => [url, target]), [
    ["/tournament/one%2Ftwo", "_blank"],
    ["/tournament/other/td", "_blank"],
  ]);
  assert.ok(opened.every(({ tab }) => tab.opener === null));
});

test("a blocked tournament tab reports an error", () => {
  assert.throws(
    () => openTournamentPageInNewTab({ open: () => null }, "one"),
    /blocked the new tab/,
  );
});

test("director QR links target the selected tournament and reject unshareable hosts", () => {
  const location = {
    hostname: "192.168.10.25",
    origin: "http://192.168.10.25:60884",
    pathname: "/td",
  };
  assert.equal(getDirectorShareUrl(location, "one/two three"), "http://192.168.10.25:60884/tournament/one%2Ftwo%20three/td");
  assert.equal(getDirectorShareUrl(location, null), null);
  assert.equal(getDirectorShareUrl({ ...location, hostname: "localhost" }, "one"), null);
});

test("tournament links retain and encode the selected ID", () => {
  const location = {
    hostname: "192.168.10.25",
    origin: "http://192.168.10.25:60884",
    pathname: "/",
  };
  assert.equal(getViewerShareUrl(location, "one/two three"), "http://192.168.10.25:60884/tournament/one%2Ftwo%20three");
  assert.equal(getTournamentPageUrl(location.origin, "one/two three", true), "http://192.168.10.25:60884/tournament/one%2Ftwo%20three/td");
  assert.throws(() => getTournamentPageUrl("", null), /tournament ID is required/);
  assert.throws(() => getTournamentPageUrl("", "", true), /tournament ID is required/);
  assert.equal(getTournamentUrl("/api/td", "one/two three"), "/api/td?tournament=one%2Ftwo+three");
  assert.equal(getTournamentUrl("/api/td", null), "/api/td");
});

test("viewer and director select tournaments from scoped paths only", () => {
  assert.equal(getRequestedTournamentId({ pathname: "/tournament/one%2Ftwo%20three", search: "" }), "one/two three");
  assert.equal(getRequestedTournamentId({ pathname: "/tournament/one%2Ftwo%20three/td", search: "" }), "one/two three");
  assert.equal(getRequestedTournamentId({ pathname: "/td", search: "?tournament=old-id" }), null);
  assert.equal(getRequestedTournamentId({ pathname: "/", search: "?tournament=old-id" }), null);
  assert.equal(getRequestedTournamentId({ pathname: "/tournament/new-id/td", search: "?tournament=old-id" }), "new-id");
  assert.equal(getRequestedTournamentId({ pathname: "/", search: "" }), null);
});

test("viewer share URL rejects loopback and unspecified addresses", () => {
  for (const hostname of ["localhost", "HOST.LOCALHOST", "127.0.0.1", "127.0.0.2", "[::1]", "0.0.0.0", "[::]"]) {
    assert.equal(getViewerShareUrl({ hostname, origin: "http://example.test", pathname: "/" }), null);
  }
});
