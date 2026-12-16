/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

export async function openTournamentPrintWindow(browser, url, prepare = async () => true) {
  const id = Array.from(browser.crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16)).join("-");
  const channel = new browser.BroadcastChannel(`tournament-print-${id}`);
  let timeout;
  let ready = false;
  try {
    let rejectExpired;
    const expired = new Promise((_, reject) => { rejectExpired = reject; });
    const opened = new Promise((resolve, reject) => {
      channel.onmessage = (event) => {
        if (event.data === "ready") {
          ready = true;
          resolve();
        } else if (event.data === "timeout") {
          rejectExpired(new Error("The print window timed out waiting for the report."));
        }
      };
      timeout = browser.setTimeout(() => reject(new Error("The print window did not open.")), 10000);
    });
    const separator = url.includes("?") ? "&" : "?";
    browser.open(`${url}${separator}printRequest=${id}`, "_blank", "noopener,popup,width=1100,height=800");
    await opened;
    browser.clearTimeout(timeout);
    const prepared = await Promise.race([prepare(), expired]);
    channel.postMessage(prepared ? "start" : "cancel");
    return prepared;
  } catch (error) {
    if (ready) channel.postMessage("cancel");
    throw error;
  } finally {
    browser.clearTimeout(timeout);
    channel.close();
  }
}
