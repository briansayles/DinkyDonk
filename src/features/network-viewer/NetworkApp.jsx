/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { useCallback, useEffect, useState } from "react";
import AboutPanel from "../about/AboutPanel";
import AppTour from "../tours/AppTour";
import { completeAppTour, hasCompletedAppTour } from "../tours/appTourStorage";
import SettingsPanel from "../settings/SettingsPanel";
import { useTimerSettings } from "../settings/useTimerSettings";
import { useTimer } from "../timer/useTimer";
import TournamentManager from "../tournaments/TournamentManager";
import { networkRequest } from "./networkRequest";
import {
  getNetworkAppHistoryState,
  pushNetworkAppHistoryState,
  replaceNetworkAppHistoryState,
} from "./networkAppHistory";

const tabs = ["Tournaments", "Settings", "About"];
const emptyMessages = [];

export default function NetworkApp() {
  const [activeTab, setActiveTab] = useState(() => {
    const navigation = getNetworkAppHistoryState();
    return tabs.includes(navigation?.tab) ? navigation.tab : tabs[0];
  });
  const [activeTournamentId, setActiveTournamentId] = useState(null);
  const [tourOpen, setTourOpen] = useState(() =>
    !hasCompletedAppTour(window.localStorage)
  );
  const invokeCommand = useCallback(async (command, args) => {
    if (command === "load_timer_settings") return networkRequest("/api/app/settings");
    if (command === "save_timer_settings") return networkRequest("/api/app/settings", args);
    if (command === "import_custom_audio") return networkRequest("/api/app/audio", args, 30000);
    if (command === "import_custom_background_image") return networkRequest("/api/app/background", args, 30000);
    if (command === "get_database_path") return (await networkRequest("/api/app/info")).databasePath;
    if (command === "get_network_viewer_status") return (await networkRequest("/api/app/info")).connection;
    throw new Error(`Unsupported app operation: ${command}`);
  }, []);
  const settings = useTimerSettings({ invokeCommand });
  const timer = useTimer({
    activeTab,
    activeTournament: null,
    timerMessages: emptyMessages,
    timerSettings: settings.timerSettings,
    setTimerSettingsError: settings.setTimerSettingsError,
    readOnly: true,
  });

  useEffect(() => {
    const navigation = getNetworkAppHistoryState();
    if (!navigation || navigation.view === "editor") {
      replaceNetworkAppHistoryState(activeTab);
    }

    function handlePopState(event) {
      const previousNavigation = getNetworkAppHistoryState(event.state);
      setActiveTab(
        tabs.includes(previousNavigation?.tab)
          ? previousNavigation.tab
          : tabs[0],
      );
    }

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  function selectTab(tab) {
    if (tab === activeTab) return;
    pushNetworkAppHistoryState(tab);
    setActiveTab(tab);
  }

  function closeTour() {
    completeAppTour(window.localStorage);
    setTourOpen(false);
  }

  return (
    <main className="container network-app">
      <header className="app-heading">
        <img className="app-heading-logo" src="/logo.png" alt="DinkyDonk logo" />
        <div className="app-heading-copy">
          <h1>DinkyDonk v{APP_VERSION} Poker Tournament Manager and Timer</h1>
          <p className="app-heading-tagline">DinkyDonk is Free and Open-Source</p>
        </div>
        <button
          className="app-tour-button"
          type="button"
          onClick={() => setTourOpen(true)}
        >Take tour</button>
      </header>
      <p className="network-app-warning">Anyone who can reach this page can view and change tournaments, participant records, and global settings. There is no password or encryption. Use only on a trusted network.</p>
      <nav className="tab-navigation" role="tablist" aria-label="Main navigation" data-tour="navigation">
        {tabs.map((tab) => (
          <button key={tab} id={`network-tab-${tab.toLowerCase()}`}
            className={`tab-button${activeTab === tab ? " active" : ""}`}
            type="button" role="tab" aria-controls={`network-panel-${tab.toLowerCase()}`}
            aria-selected={activeTab === tab} onClick={() => selectTab(tab)}>
            {tab}
          </button>
        ))}
      </nav>
      <section id="network-panel-tournaments" role="tabpanel" aria-labelledby="network-tab-tournaments" hidden={activeTab !== "Tournaments"} data-tour="tournaments">
        <TournamentManager embedded onActiveTournamentChange={setActiveTournamentId} />
      </section>
      <section id="network-panel-settings" className="tab-panel" role="tabpanel" aria-labelledby="network-tab-settings" hidden={activeTab !== "Settings"} data-tour="settings">
        <h2>Settings</h2>
        {timer.viewerAudioError && <p className="storage-error" role="alert">{timer.viewerAudioError}</p>}
        {!settings.timerSettingsLoaded && <p>Loading settings...</p>}
        {settings.timerSettingsLoaded && !settings.timerSettingsAvailable && (
          <div>
            <p className="storage-error" role="alert">{settings.timerSettingsError}</p>
            <button type="button" onClick={settings.reloadTimerSettings} disabled={settings.settingsReloading}>Retry loading settings</button>
          </div>
        )}
        {settings.timerSettingsAvailable && <SettingsPanel {...settings} activeTournamentId={activeTournamentId}
          previewCountdownWarning={timer.previewCountdownWarning} previewLevelAlarm={timer.previewLevelAlarm}
          previewPayout={timer.previewPayout} previewMysteryBounty={timer.previewMysteryBounty}
          previewTimerStart={timer.previewTimerStart} previewTimerPause={timer.previewTimerPause}
          invokeCommand={invokeCommand} />}
      </section>
      <section id="network-panel-about" className="tab-panel" role="tabpanel" aria-labelledby="network-tab-about" hidden={activeTab !== "About"} data-tour="about">
        <h2>About</h2>
        <AboutPanel />
      </section>
      <AppTour open={tourOpen} onClose={closeTour} onNavigate={selectTab} />
    </main>
  );
}
