import { useCallback, useState } from "react";
import AboutPanel from "../about/AboutPanel";
import SettingsPanel from "../settings/SettingsPanel";
import { useTimerSettings } from "../settings/useTimerSettings";
import { useTimer } from "../timer/useTimer";
import TournamentManager from "../tournaments/TournamentManager";
import { networkRequest } from "./networkRequest";

const tabs = ["Tournaments", "Settings", "About"];
const emptyMessages = [];

export default function NetworkApp() {
  const [activeTab, setActiveTab] = useState("Tournaments");
  const [activeTournamentId, setActiveTournamentId] = useState(null);
  const invokeCommand = useCallback(async (command, args) => {
    if (command === "load_timer_settings") return networkRequest("/api/app/settings");
    if (command === "save_timer_settings") return networkRequest("/api/app/settings", args);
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

  return (
    <main className="container network-app">
      <header className="app-heading">
        <img className="app-heading-logo" src="/dinkydonk_logo_transparent_edges.png" alt="DinkyDonk logo" />
        <div className="app-heading-copy">
          <h1>DinkyDonk v{APP_VERSION} Poker Tournament Manager and Timer</h1>
          <p className="app-heading-tagline">DinkyDonk is Free and Open-Source</p>
        </div>
      </header>
      <p className="network-app-warning">Anyone who can reach this page can view and change tournaments, participant records, and global settings. There is no password or encryption. Use only on a trusted network.</p>
      <nav className="tab-navigation" role="tablist" aria-label="Main navigation">
        {tabs.map((tab) => (
          <button key={tab} id={`network-tab-${tab.toLowerCase()}`}
            className={`tab-button${activeTab === tab ? " active" : ""}`}
            type="button" role="tab" aria-controls={`network-panel-${tab.toLowerCase()}`}
            aria-selected={activeTab === tab} onClick={() => setActiveTab(tab)}>
            {tab}
          </button>
        ))}
      </nav>
      <section id="network-panel-tournaments" role="tabpanel" aria-labelledby="network-tab-tournaments" hidden={activeTab !== "Tournaments"}>
        <TournamentManager embedded onActiveTournamentChange={setActiveTournamentId} />
      </section>
      <section id="network-panel-settings" className="tab-panel" role="tabpanel" aria-labelledby="network-tab-settings" hidden={activeTab !== "Settings"}>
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
          invokeCommand={invokeCommand} />}
      </section>
      <section id="network-panel-about" className="tab-panel" role="tabpanel" aria-labelledby="network-tab-about" hidden={activeTab !== "About"}>
        <h2>About</h2>
        <AboutPanel />
      </section>
    </main>
  );
}
