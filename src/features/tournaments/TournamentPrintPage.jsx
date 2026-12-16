/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { useEffect, useRef, useState } from "react";
import { networkRequest } from "../network-viewer/networkRequest";
import { getTournamentUrl } from "../network-viewer/viewerShare";
import { TournamentPrintSheet } from "./TournamentPrint";
import DirectorSummary from "../td/DirectorSummary";
import SeatingChart, { generateSeatingChart } from "../td/SeatingChart";

export default function TournamentPrintPage() {
  const [tournament, setTournament] = useState(null);
  const [hostTime, setHostTime] = useState(null);
  const [seating, setSeating] = useState(null);
  const [error, setError] = useState("");
  const [printing, setPrinting] = useState(false);
  const logoRef = useRef(null);
  const qrRef = useRef(null);
  const autoPrintStarted = useRef(false);
  const report = new URLSearchParams(window.location.search).get("report");
  const isSummary = report === "summary";
  const isSeating = report === "seating";

  useEffect(() => {
    let active = true;
    let channel;
    let timeout;
    let readyTimeout;
    const params = new URLSearchParams(window.location.search);
    const ids = params.getAll("tournament");
    if (ids.length !== 1 || !ids[0]) {
      setError("A tournament ID is required.");
      return () => { active = false; };
    }
    function loadTournament() {
      networkRequest(getTournamentUrl("/api/td", ids[0]))
      .then(({ data, hostTime: time }) => {
        const selected = data.tournaments.find((item) => item.id === ids[0]);
        if (!selected) throw new Error("Tournament not found. It may have been deleted.");
        if (isSummary && !Number.isFinite(time)) throw new Error("Could not determine the tournament snapshot time.");
        if (active) {
          if (isSeating) {
            const remaining = Math.max(0, selected.buyins.length - selected.bustouts.length);
            setSeating(generateSeatingChart(remaining, selected.maxPlayersPerTable));
          }
          document.title = `${selected.name} - DinkyDonk`;
          setHostTime(time);
          setTournament(selected);
        }
      })
      .catch((failure) => {
        console.error("Could not load the tournament print page.", failure);
        if (active) setError(failure instanceof Error ? failure.message : "Could not load the tournament.");
      });
    }

    const requestId = params.get("printRequest");
    if (requestId) {
      channel = new BroadcastChannel(`tournament-print-${requestId}`);
      channel.onmessage = (event) => {
        if (event.data === "start") {
          window.clearTimeout(timeout);
          channel.close();
          params.delete("printRequest");
          window.history.replaceState(null, "", `${window.location.pathname}?${params}${window.location.hash}`);
          loadTournament();
        } else if (event.data === "cancel") {
          window.clearTimeout(timeout);
          channel.close();
          setError("Could not prepare the report. Return to the app and try again.");
        }
      };
      timeout = window.setTimeout(() => {
        channel.postMessage("timeout");
        channel.close();
        setError("Timed out waiting for the app. Return to the app and try again.");
      }, 60000);
      // Avoid sending readiness from the discarded StrictMode effect.
      readyTimeout = window.setTimeout(() => channel.postMessage("ready"), 0);
    } else {
      loadTournament();
    }
    return () => {
      active = false;
      window.clearTimeout(timeout);
      window.clearTimeout(readyTimeout);
      channel?.close();
    };
  }, []);

  async function print() {
    setError("");
    setPrinting(true);
    try {
      await Promise.all([logoRef.current.decode(), qrRef.current.decode()]);
      window.print();
    } catch (failure) {
      console.error("Could not print the tournament report.", failure);
      setError("Could not load the header images or open the print dialog. Please try again.");
    } finally {
      setPrinting(false);
    }
  }

  useEffect(() => {
    if (tournament && !autoPrintStarted.current) {
      autoPrintStarted.current = true;
      void print();
    }
  }, [tournament]);

  return <main className="print-page">
    <div className="print-page-controls">
      <button type="button" disabled={!tournament || printing} onClick={print}>Print / Save as PDF</button>
      {error && <p role="alert">{error}</p>}
      {!tournament && !error && <p>Loading tournament {isSeating ? "seating chart" : isSummary ? "summary" : "setup"}...</p>}
    </div>
    {tournament && (isSeating
      ? <SeatingChart tournament={tournament} tables={seating} logoRef={logoRef} qrRef={qrRef} />
      : isSummary
      ? <DirectorSummary tournament={tournament} hostTime={hostTime} logoRef={logoRef} qrRef={qrRef} />
      : <TournamentPrintSheet tournament={tournament} logoRef={logoRef} qrRef={qrRef} />)}
  </main>;
}
