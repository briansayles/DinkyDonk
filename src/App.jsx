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
import { invoke, isTauri } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { QRCodeSVG } from "qrcode.react";
import { checkForNewRelease, releasesPageUrl } from "./features/about/releaseCheck";
import { useTournaments } from "./features/tournaments/useTournaments";
import "./App.css";

export default function App() {
  const [networkAppUrls, setNetworkAppUrls] = useState([]);
  const [networkAppError, setNetworkAppError] = useState("");
  const [networkAppLoading, setNetworkAppLoading] = useState(true);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  const [minimumSplashTimeElapsed, setMinimumSplashTimeElapsed] = useState(false);
  const [newRelease, setNewRelease] = useState(null);
  const [releaseLinkError, setReleaseLinkError] = useState("");
  const networkAppAutoOpenedRef = useRef(false);
  const { loadingTournaments, storageError, mysteryBountyError } = useTournaments({
    generateMysteryBounties: true,
    generateMysteryBountiesOnPoll: true,
    notifyMysteryBounties: false,
  });
  const startupReady = !loadingTournaments && settingsLoaded && minimumSplashTimeElapsed;

  useEffect(() => {
    let active = true;
    invoke("load_timer_settings")
      .catch((error) => {
        console.error("Could not load timer settings.", error);
        if (active) setSettingsError("Timer settings could not be loaded.");
      })
      .finally(() => {
        if (active) setSettingsLoaded(true);
      });
    const timeoutId = window.setTimeout(() => setMinimumSplashTimeElapsed(true), 5_000);
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeoutId = window.setTimeout(() => controller.abort(), 10_000);
    checkForNewRelease(APP_VERSION, controller.signal)
      .then((version) => {
        if (active) setNewRelease(version);
      })
      .catch((error) => {
        if (active) console.error("Could not check for a new version.", error);
      })
      .finally(() => window.clearTimeout(timeoutId));
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, []);

  async function loadNetworkAppUrls() {
    setNetworkAppError("");
    setNetworkAppLoading(true);
    try {
      const connection = await invoke("get_network_viewer_status");
      if (connection.error) throw new Error(connection.error);
      setNetworkAppUrls(connection.urls.map((url) => new URL("app", url).toString()));
    } catch (error) {
      console.error("Could not get the browser app address.", error);
      setNetworkAppError(`Could not get the browser app address: ${error}`);
      setNetworkAppUrls([]);
    } finally {
      setNetworkAppLoading(false);
    }
  }

  useEffect(() => {
    if (isTauri()) void loadNetworkAppUrls();
  }, []);

  async function openBrowserApp(url) {
    try {
      await openUrl(url);
      setNetworkAppError("");
    } catch (error) {
      console.error("Could not open the browser app.", error);
      setNetworkAppError(`Could not open the browser app: ${error}`);
    }
  }

  useEffect(() => {
    if (!startupReady || !isTauri() || networkAppLoading ||
        !networkAppUrls.length || networkAppAutoOpenedRef.current) return;
    networkAppAutoOpenedRef.current = true;
    void openBrowserApp(networkAppUrls[0]);
  }, [startupReady, networkAppLoading, networkAppUrls]);

  async function openReleases(event) {
    event.preventDefault();
    try {
      await openUrl(releasesPageUrl);
      setReleaseLinkError("");
    } catch (error) {
      console.error("Could not open the releases page.", error);
      setReleaseLinkError("Could not open the releases page. Visit github.com/briansayles/DinkyDonk/releases in your browser.");
    }
  }

  return (
    <main className="app-splash">
      <div className="app-splash-content">
        <img className="app-splash-logo" src="/dinkydonk_logo_transparent_edges.png" alt="DinkyDonk" />
        <h1>DinkyDonk</h1>
        <h2>Version {APP_VERSION}</h2>
        <p>DinkyDonk is Free and Open-Source software distributed under the GNU AGPL-3.0-or-later license.</p>
        <p>Copyright © 2026 Brian Sayles</p>
        {newRelease && <div className="release-notice" role="status">
          <span>DinkyDonk v{newRelease} is available. <a href={releasesPageUrl} onClick={openReleases}>View downloads</a></span>
          <button type="button" onClick={() => setNewRelease(null)} aria-label="Dismiss update notification">Dismiss</button>
          {releaseLinkError && <span role="alert">{releaseLinkError}</span>}
        </div>}
        {(storageError || settingsError || mysteryBountyError) &&
          <p className="app-splash-status" role="alert">{storageError || settingsError || mysteryBountyError}</p>}
        {!startupReady && <div className="app-splash-loader" aria-hidden="true"><span /></div>}
        {!startupReady ? (
          <span className="app-splash-status">Getting the table ready...</span>
        ) : !isTauri() ? (
          <span className="app-splash-status">Start the DinkyDonk desktop app to open the browser interface.</span>
        ) : (
          <div className="app-splash-browser">
            <h3>Open DinkyDonk in a browser</h3>
            {networkAppUrls.length ? (
              <div className="app-splash-browser-links">
                {networkAppUrls.map((url) => (
                  <a className="app-splash-browser-link" href={url} key={url} onClick={(event) => {
                    event.preventDefault();
                    void openBrowserApp(url);
                  }}>
                    <QRCodeSVG value={url} size={112} marginSize={4} aria-hidden="true" />
                    <span>{url}</span>
                  </a>
                ))}
              </div>
            ) : (
              <p className="app-splash-status">{networkAppError ||
                (networkAppLoading ? "Looking for a network address..." : "No network address found. Connect to a network and retry.")}</p>
            )}
            {networkAppError && networkAppUrls.length > 0 && <p className="app-splash-status" role="alert">{networkAppError}</p>}
            {!networkAppUrls.length && <button type="button" onClick={loadNetworkAppUrls} disabled={networkAppLoading}>
              {networkAppLoading ? "Checking..." : "Retry"}
            </button>}
          </div>
        )}
      </div>
    </main>
  );
}
