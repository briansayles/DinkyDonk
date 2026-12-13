/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Joyride, STATUS } from "react-joyride";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { QRCodeSVG } from "qrcode.react";
import { getTournamentPageUrl } from "./features/network-viewer/viewerShare";
import { downloadDir } from "@tauri-apps/api/path";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  createGuidedTournamentStructure,
  createLevelBefore,
  createNextLevel,
  DEFAULT_ALLOW_PAYOUT_OVERRIDE,
  DEFAULT_PAYOUT_MODEL,
  DEFAULT_PERCENT_PAID,
  getBountySummary,
  getEntryContributions,
  getEffectivePayouts,
  isMysteryBountyTriggered,
  normalizeMaxPlayersPerTable,
} from "./domain/tournament";
import {
  createTournamentCsvExports,
  sanitizeTournamentCsvFilename,
} from "./domain/tournamentCsv";
import {
  MAX_PARTICIPANT_COUNT,
  participantFields,
  previewParticipantCount,
} from "./domain/participants";
import TimerPanel from "./features/timer/TimerPanel";
import { useTimer } from "./features/timer/useTimer";
import { getDisplayedTimerMessage, getTimerMessages } from "./features/timer/timerMessages";
import { useTournaments } from "./features/tournaments/useTournaments";
import AboutPanel from "./features/about/AboutPanel";
import { checkForNewRelease, releasesPageUrl } from "./features/about/releaseCheck";
import SettingsPanel from "./features/settings/SettingsPanel";
import { useTimerSettings } from "./features/settings/useTimerSettings";
import TournamentEditor from "./features/tournaments/TournamentEditor";
import TournamentList from "./features/tournaments/TournamentList";
import MysteryBountyDialog from "./features/tournaments/MysteryBountyDialog";
import GuidedTournamentReview from "./features/tournaments/GuidedTournamentReview";
import { createTournamentDraft, getBountyCostError, getMysteryBountySettingsError, getMysteryBountyTriggerError, tournamentFromDraft } from "./features/tournaments/tournamentDraft";
import "./App.css";

const tabs = ["Tournaments", "Settings", "About"];
const userTourStorageKey = "dinkydonk-user-tour-seen";
const guidedTournamentQuestions = [
  {
    key: "smallestChip",
    label: "What is your smallest chip denomination?",
    step: "any",
    min: 0,
  },
  {
    key: "players",
    label: "Approximately how many players will you have?",
    step: 1,
    min: 1,
    max: MAX_PARTICIPANT_COUNT,
  },
  {
    key: "durationHours",
    label: "How long should the tournament last?",
    step: "any",
    min: 0,
  },
];

function App() {
  const [activeTab, setActiveTab] = useState(tabs[0]);
  const [timerCursorHidden, setTimerCursorHidden] = useState(false);
  const [runUserTour, setRunUserTour] = useState(false);
  const [splashVisible, setSplashVisible] = useState(true);
  const [splashExiting, setSplashExiting] = useState(false);
  const [networkAppUrls, setNetworkAppUrls] = useState([]);
  const [networkAppError, setNetworkAppError] = useState("");
  const [networkAppLoading, setNetworkAppLoading] = useState(true);
  const networkAppAutoOpenedRef = useRef(false);
  const [minimumSplashTimeElapsed, setMinimumSplashTimeElapsed] =
    useState(false);
  const [editingId, setEditingId] = useState(null);
  const editingTournamentBaseRef = useRef(null);
  const [creatingStructure, setCreatingStructure] = useState(false);
  const [structureCreationError, setStructureCreationError] = useState("");
  const deleteDialogRef = useRef(null);
  const deletingRef = useRef(false);
  const [pendingDeletion, setPendingDeletion] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const guidedDialogRef = useRef(null);
  const guidedReviewDialogRef = useRef(null);
  const guidedAnswersResolverRef = useRef(null);
  const guidedSavingRef = useRef(false);
  const [guidedPreview, setGuidedPreview] = useState(null);
  const [guidedSaving, setGuidedSaving] = useState(false);
  const [guidedSaveError, setGuidedSaveError] = useState("");
  const [guidedStep, setGuidedStep] = useState(0);
  const [guidedAnswers, setGuidedAnswers] = useState({
    smallestChip: "",
    players: "",
    durationHours: "",
  });
  const [editSectionToActivate, setEditSectionToActivate] = useState(null);
  const [draft, setDraft] = useState(null);
  const [entriesCollapsed, setEntriesCollapsed] = useState(false);
  const [bustoutsCollapsed, setBustoutsCollapsed] = useState(false);
  const [payoutsCollapsed, setPayoutsCollapsed] = useState(false);
  const [tablesCollapsed, setTablesCollapsed] = useState(false);
  const [tournamentExportError, setTournamentExportError] = useState("");
  const [tournamentExportNotice, setTournamentExportNotice] = useState("");
  const [networkPageOpenError, setNetworkPageOpenError] = useState("");
  const [newRelease, setNewRelease] = useState(null);
  const [releaseLinkError, setReleaseLinkError] = useState("");
  const tournamentState = useTournaments({ generateMysteryBounties: true, generateMysteryBountiesOnPoll: true });
  const {
    activeTournament,
    activeTournamentId,
    clearTournamentFieldEdits,
    copyTournament,
    deleteTournament: removeTournament,
    entryCountDrafts,
    expandedTournamentId,
    loadingTournaments,
    mysteryBountyError,
    persistTournamentData,
    payoutDrafts,
    payoutPlaceDrafts,
    saveTournament: saveTournamentData,
    saving,
    setExpandedTournamentId,
    storageError,
    tableMaxDrafts,
    tournaments,
    updateTournamentTimer,
  } = tournamentState;
  const {
    databasePath,
    reloadTimerSettings,
    settingsConflict,
    settingsReloading,
    setTimerSettings,
    setTimerSettingsError,
    timerSettings,
    timerSettingsError,
    timerSettingsLoaded,
  } = useTimerSettings();

  useEffect(() => () => clearTournamentFieldEdits(), [
    activeTab,
    activeTournamentId,
    clearTournamentFieldEdits,
  ]);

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

  useEffect(() => {
    const timeoutId = window.setTimeout(
      () => setMinimumSplashTimeElapsed(true),
      5_000,
    );
    return () => window.clearTimeout(timeoutId);
  }, []);

  const startupReady =
    !loadingTournaments && timerSettingsLoaded && minimumSplashTimeElapsed;

  useEffect(() => {
    if (!startupReady || isTauri()) {
      return undefined;
    }

    setSplashExiting(true);
    const timeoutId = window.setTimeout(() => setSplashVisible(false), 450);
    return () => window.clearTimeout(timeoutId);
  }, [startupReady]);

  async function loadNetworkAppUrls() {
    setNetworkAppError("");
    setNetworkAppLoading(true);
    try {
      const connection = await invoke("get_network_viewer_status");
      if (connection.error) throw new Error(connection.error);
      setNetworkAppUrls(
        connection.urls.map((url) => new URL("app", url).toString()),
      );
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

  async function openSplashBrowserApp(url) {
    try {
      await openUrl(url);
      setNetworkAppError("");
    } catch (error) {
      console.error("Could not open the browser app.", error);
      setNetworkAppError(`Could not open the browser app: ${error}`);
    }
  }

  useEffect(() => {
    if (
      !startupReady ||
      !isTauri() ||
      networkAppLoading ||
      !networkAppUrls.length ||
      networkAppAutoOpenedRef.current
    ) {
      return;
    }

    networkAppAutoOpenedRef.current = true;
    void openSplashBrowserApp(networkAppUrls[0]);
  }, [startupReady, networkAppLoading, networkAppUrls]);

  useEffect(() => {
    if (!loadingTournaments && localStorage.getItem(userTourStorageKey) !== "true") {
      setRunUserTour(true);
    }
  }, [loadingTournaments]);

  const userTourSteps = useMemo(() => [
    {
      target: '[data-tour="app-title"]',
      content:
        "Welcome to Dinky Donk, a tournament timer for managing your structure, entries, and payouts.",
      placement: "bottom",
      skipBeacon: true,
    },
    {
      target: "#tab-tournaments",
      content:
        "Manage your tournament structures here. The Settings and About tabs are available from this navigation.",
      placement: "bottom",
    },
    ...(!draft
      ? [
          {
            target: '[data-tour="create-structure"]',
            content:
              "Create a structure based on your smallest chip denomination, number of players, and desired tournament length, then customize it to suit your needs exactly.",
            placement: "bottom",
          },
          {
            target:
              tournaments.length > 0
                ? '[data-tour="saved-structures"]'
                : '[data-tour="empty-structures"]',
            content:
              "Saved structures appear here. Use the buttons to edit, copy, delete, go to the timer/controller, go to the network-accessible timer, or export setup/results as CSV files.",
            placement: "top",
            before: async () => {
              if (document.fullscreenElement === timer.timerPanelRef.current) {
                await timer.toggleTimerFullscreen();
              }
              setActiveTab("Tournaments");
              await new Promise((resolve) => requestAnimationFrame(resolve));
            },
          },
        ]
      : []),
    ...(activeTournament && !draft
      ? [
          {
            target: '[data-tour="timer-clock-area"]',
            content:
              "The timer displays the time remaining in the current blind level. The timer screen's background and text colors change as the level progresses.",
            placement: "top",
            before: async () => {
              setActiveTab("Timer");
              await new Promise((resolve) => requestAnimationFrame(resolve));
              await timer.enterTimerFullscreen();
              await new Promise((resolve) => requestAnimationFrame(resolve));
            },
          },
          {
            target: '[data-tour="timer-blinds"]',
            content: "See the current and next blind level's small blind, big blind, and ante. Double-click to edit the blinds schedule.",
            placement: "top",
          },
          {
            target: '[data-tour="timer-chips"]',
            content: "See the chips in play for the current level. Chips that aren't in use are removed from this area. " +
              "Chips that won't be in use in the next level fade in and out.",
            placement: "top",
          },
          {
            target: '[data-tour="timer-transport-controls"]',
            content: "Control the tournament clock: play, pause, reset, and navigate between levels. Adjust the alarms volume using the slider.",
            placement: "top",
          },
          {
            target: '[data-tour="timer-entries"]',
            content:
              "Track buy-ins, rebuys, and add-ons here. Only enabled buy types are shown. Use the 'Other' category for any miscellaneous entries. Change a count to update chips in play and the prize pool.",
            placement: "left",
          },
          {
            target: '[data-tour="timer-paid-places"]',
            content:
              "Set how many players get paid. The calculated number is used unless you override it.",
            placement: "left",
          },
          {
            target: '[data-tour="timer-payouts"]',
            content:
              "Review or adjust each payout. Hover over an amount to see its calculated value based on the current settings. Manual editing is allowed if overrides are enabled.",
            placement: "left",
          },
          {
            target: '[data-tour="timer-bustouts"]',
            content:
              "Track or adjust bustouts here. Bustouts are used to calculate the remaining players and average stack.",
            placement: "left",
          },
          {
            target: '[data-tour="timer-tables-max"]',
            content:
              "Set the maximum number of players per table for the tournament. This helps in calculating the distribution of players across tables.",
            placement: "left",
          },
          {
            target: '[data-tour="timer-fullscreen"]',
            content:
              "Click here to exit the timer. Alternately, move your mouse to the top edge of the screen and hold it there to exit.",
            placement: "bottom",
          },
          {
            target: '[data-tour="timer-support"]',
            content:
              "Scan or click to buy the developer a coffee. The timer runs on caffeine!",
            placement: "bottom",
          },
        ]
      : []),
    {
      target: "#tab-settings",
      content:
        "Adjust timer behavior and other app preferences in Settings.",
      placement: "bottom",
      before: async () => {
        if (document.fullscreenElement === timer.timerPanelRef.current) {
          await timer.toggleTimerFullscreen();
        }
        setActiveTab("Settings");
        await new Promise((resolve) => requestAnimationFrame(resolve));
      },
    },
    {
      target: '[data-tour="tour-launcher"]',
      content: "You can restart this tour any time with this button.",
      placement: "bottom",
    },
  ], [activeTournament, draft, tournaments.length]);

  function startUserTour() {
    setActiveTab("Tournaments");
    setRunUserTour(true);
  }

  function handleUserTourCallback({ status }) {
    if (status === STATUS.FINISHED || status === STATUS.SKIPPED) {
      localStorage.setItem(userTourStorageKey, "true");
      setRunUserTour(false);
      setActiveTab("Tournaments");
    }
  }

  useEffect(() => {
    if (!draft || !editingId || !editSectionToActivate) {
      return;
    }

    const section = document.getElementById(editSectionToActivate);
    if (!section) {
      return;
    }

    section.scrollIntoView({ behavior: "smooth", block: "center" });
    section.querySelector("input, textarea, button")?.focus({ preventScroll: true });
    setEditSectionToActivate(null);
  }, [draft, editSectionToActivate, editingId]);

  useEffect(() => {
    if (!guidedPreview || guidedReviewDialogRef.current.open) return;
    try {
      guidedReviewDialogRef.current.showModal();
    } catch (error) {
      console.error("Could not open the guided tournament review.", error);
      setGuidedPreview(null);
      setStructureCreationError("The guided tournament review could not be opened.");
    }
  }, [guidedPreview]);

  useEffect(() => {
    if (!pendingDeletion || deleteDialogRef.current.open) return;
    try {
      deleteDialogRef.current.showModal();
    } catch (error) {
      console.error("Could not open the tournament deletion confirmation.", error);
      setPendingDeletion(null);
      setStructureCreationError("The tournament deletion confirmation could not be opened.");
    }
  }, [pendingDeletion]);

  async function startNewTournament(guidedAnswers) {
    setStructureCreationError("");
    setCreatingStructure(true);
    setEditingId(null);
    try {
      const defaultTournament = await invoke(
        "get_default_tournament_structure",
      );
      const tournament = createGuidedTournamentStructure(defaultTournament, guidedAnswers);
      setGuidedPreview(createTournamentDraft(tournament));
    } catch (error) {
      console.error("Could not create the tournament structure.", error);
      setStructureCreationError(
        error instanceof Error
          ? error.message
          : "The default tournament structure could not be loaded.",
      );
    } finally {
      setCreatingStructure(false);
    }
  }

  async function startNewTournamentGuided() {
    setStructureCreationError("");
    setGuidedSaveError("");
    setGuidedAnswers({ smallestChip: "", players: "", durationHours: "" });
    setGuidedStep(0);
    try {
      guidedDialogRef.current.showModal();
    } catch (error) {
      console.error("Could not open guided tournament setup.", error);
      setStructureCreationError("Guided tournament setup could not be opened.");
      return;
    }

    const answers = await new Promise((resolve) => {
      guidedAnswersResolverRef.current = resolve;
    });
    if (answers === null) return;

    await startNewTournament(answers);
  }

  function finishGuidedTournamentQuestions(answers) {
    const resolve = guidedAnswersResolverRef.current;
    guidedAnswersResolverRef.current = null;
    guidedDialogRef.current.close();
    resolve(answers);
  }

  function finishGuidedTournamentReview(action) {
    if (guidedSavingRef.current) return;
    guidedReviewDialogRef.current.close();
    setGuidedPreview(null);
    setGuidedSaveError("");
    if (action === "restart") {
      startNewTournamentGuided();
    }
  }

  async function acceptGuidedTournament() {
    if (guidedSavingRef.current) return;
    guidedSavingRef.current = true;
    setGuidedSaving(true);
    setGuidedSaveError("");
    let tournament;
    let acceptedDraft;
    try {
      tournament = tournamentFromDraft(guidedPreview, null, null);
      acceptedDraft = createTournamentDraft(tournament);
      if (!(await saveTournamentData(tournament, null))) {
        setGuidedSaveError("The tournament could not be saved. Please try again.");
        return;
      }
    } catch (error) {
      console.error("Could not save the guided tournament.", error);
      setGuidedSaveError("The tournament could not be saved. Please try again.");
      return;
    } finally {
      guidedSavingRef.current = false;
      setGuidedSaving(false);
    }
    guidedReviewDialogRef.current.close();
    setGuidedPreview(null);
    setEditingId(tournament.id);
    setDraft(acceptedDraft);
  }

  function submitGuidedTournamentQuestion(event) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("guided-answer");
    const value = Number(input.value);
    if (!Number.isFinite(value) || value <= 0) {
      input.setCustomValidity("Enter a number greater than zero.");
      input.reportValidity();
      return;
    }

    if (guidedStep < guidedTournamentQuestions.length - 1) {
      setGuidedStep((step) => step + 1);
    } else {
      finishGuidedTournamentQuestions({
        smallestChip: Number(guidedAnswers.smallestChip),
        players: Number(guidedAnswers.players),
        durationHours: value,
      });
    }
  }

  async function exportTournament(tournament) {
    try {
      setTournamentExportError("");
      setTournamentExportNotice("");
      const csvFiles = createTournamentCsvExports(tournament);
      const filename = sanitizeTournamentCsvFilename(tournament.name);
      const files = Object.entries(csvFiles).map(([type, contents]) => ({
        filename: `${filename}-${type}.csv`,
        contents,
      }));
      const filenames = files.map((file) => file.filename);
      const downloadDirectory = await downloadDir();

      for (const file of files) {
        const url = URL.createObjectURL(
          new Blob([file.contents], { type: "text/csv;charset=utf-8" }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = file.filename;
        link.style.display = "none";
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      }
      setTournamentExportNotice(
        `Exported ${filenames.join(" and ")} to ${downloadDirectory}.`,
      );
    } catch (error) {
      console.error("Could not export tournament CSV files.", error);
      setTournamentExportNotice("");
      setTournamentExportError(
        "One or more tournament CSV files could not be exported.",
      );
    }
  }

  function editTournament(tournament) {
    setStructureCreationError("");
    editingTournamentBaseRef.current = tournament;
    setEditingId(tournament.id);
    setDraft(createTournamentDraft(tournament));
  }

  function editTournamentSection(tournamentId, sectionId) {
    const tournament = tournaments.find((item) => item.id === tournamentId);
    if (!tournament) {
      return;
    }

    editTournament(tournament);
    setEditSectionToActivate(sectionId);
    setActiveTab("Tournaments");
  }

  async function activateTournament(tournamentId) {
    timer.enterTimerFullscreen();
    if (await persistTournamentData(tournaments, tournamentId)) {
      setActiveTab("Timer");
    }
  }

  async function openTournamentPage(tournamentId, director = false) {
    setNetworkPageOpenError("");
    if (!director && !await persistTournamentData(tournaments, tournamentId, tournaments, activeTournamentId, true)) {
      return;
    }
    const pageName = director ? "tournament director" : "network viewer";
    try {
      const connection = await invoke("get_network_viewer_status");
      if (connection.error) throw new Error(connection.error);
      if (!connection.urls.length) {
        throw new Error("No network address is available. Connect to a network and try again.");
      }
      await openUrl(getTournamentPageUrl(connection.urls[0], tournamentId, director));
    } catch (error) {
      console.error(`Could not open the ${pageName}.`, error);
      setNetworkPageOpenError(`Could not open the ${pageName}: ${error}`);
    }
  }

  function updateLevel(index, field, value) {
    setDraft((current) => ({
      ...current,
      levels: current.levels.map((level, levelIndex) =>
        levelIndex === index
          ? {
              ...level,
              [field]: value,
              ...(field === "smallBlind" && {
                bigBlind: value === "" ? "" : Number(value) * 2,
              }),
            }
          : level,
      ),
    }));
  }

  function insertLevelBefore(index) {
    setDraft((current) => {
      const levels = current.levels;
      const newLevel = createLevelBefore(levels, index);
      return {
        ...current,
        levels: [...levels.slice(0, index), newLevel, ...levels.slice(index)],
      };
    });
  }

  function insertLevelAfter(index) {
    setDraft((current) => {
      const level = current.levels[index];
      if (!level || level.isBreak) {
        return current;
      }

      const insertedLevel = createNextLevel(level, level.duration ?? "");

      return {
        ...current,
        levels: [
          ...current.levels.slice(0, index + 1),
          insertedLevel,
          ...current.levels.slice(index + 1),
        ],
      };
    });
  }

  async function saveTournament(event) {
    event.preventDefault();
    const draftError = getBountyCostError(draft) || getMysteryBountyTriggerError(draft) || getMysteryBountySettingsError(draft);
    if (draftError) {
      setStructureCreationError(draftError);
      return;
    }
    setStructureCreationError("");
    const existingTournament = editingId
      ? tournaments.find((item) => item.id === editingId)
      : null;
    const tournament = tournamentFromDraft(draft, editingId, existingTournament);
    if (await saveTournamentData(tournament, editingId, editingTournamentBaseRef.current)) {
      setDraft(null);
      setEditingId(null);
      editingTournamentBaseRef.current = null;
    }
  }

  function deleteTournament(id) {
    const tournament = tournaments.find((item) => item.id === id);
    if (!tournament) {
      setStructureCreationError("The tournament could not be found.");
      return;
    }
    setStructureCreationError("");
    setDeleteError("");
    setPendingDeletion({ id: tournament.id, name: tournament.name, tournament });
  }

  function cancelTournamentDeletion() {
    if (deletingRef.current) return;
    deleteDialogRef.current.close();
    setPendingDeletion(null);
    setDeleteError("");
  }

  async function confirmTournamentDeletion() {
    if (deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    setDeleteError("");
    try {
      if (!(await removeTournament(pendingDeletion.id, pendingDeletion.tournament))) {
        setDeleteError("The tournament could not be deleted. It may have changed; close this dialog and review it before trying again.");
        return;
      }
      deleteDialogRef.current.close();
      if (editingId === pendingDeletion.id) {
        setDraft(null);
        setEditingId(null);
      }
      setPendingDeletion(null);
    } catch (error) {
      console.error("Could not delete the tournament.", error);
      setDeleteError("The tournament could not be deleted. Please try again.");
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  }
  const activeEntryCountDrafts = activeTournament
    ? entryCountDrafts[activeTournament.id] ?? {}
    : {};
  const entryRows = activeTournament
    ? [
        {
          label: "Buy-ins",
          countField: "buyinCount",
          cost: activeTournament.buyinCost,
          chipstack: activeTournament.startingChipstack,
          enabled: true,
        },
        {
          label: "Addons",
          countField: "addonCount",
          cost: activeTournament.addonCost,
          chipstack: activeTournament.addonChipstack,
          enabled: activeTournament.addonsAllowed,
        },
        {
          label: "Rebuys",
          countField: "rebuyCount",
          cost: activeTournament.rebuyCost,
          chipstack: activeTournament.rebuyChipstack,
          enabled: activeTournament.rebuysAllowed,
        },
      ]
        .filter((entry) => entry.enabled)
        .map((entry) => {
          const count = previewParticipantCount(
            activeEntryCountDrafts[entry.countField],
            (activeTournament[participantFields[entry.countField]] ?? []).length,
          );
          return {
            ...entry,
            count,
            ...getEntryContributions(count, entry.cost, entry.chipstack),
          };
        })
    : [];
  const bounty = activeTournament ? getBountySummary({
    ...activeTournament,
    buyinCount: previewParticipantCount(activeEntryCountDrafts.buyinCount, activeTournament.buyins?.length ?? 0),
    bountyCount: previewParticipantCount(activeEntryCountDrafts.bountyCount, activeTournament.bounties?.length ?? 0),
  }) : { count: 0, prizePool: 0 };
  const totalEntries = entryRows.reduce(
    (total, entry) => total + Number(entry.count ?? 0),
    0,
  );
  const totalPrizePool = entryRows.reduce(
    (total, entry) => total + entry.contribution,
    0,
  ) +
    Number(
      activeEntryCountDrafts.otherPrizePool ??
        activeTournament?.otherPrizePool ??
        0,
    );
  const totalChipsInPlay = entryRows.reduce(
    (total, entry) => total + entry.chipsInPlay,
    0,
  ) +
    Number(
      activeEntryCountDrafts.otherChipstack ??
        activeTournament?.otherChipstack ??
        0,
    );
  const storedBustoutCount = activeTournament?.bustouts?.length ?? 0;
  const startingPlayers = previewParticipantCount(
    activeEntryCountDrafts.buyinCount,
    activeTournament?.buyins?.length ?? 0,
  );
  const bustoutCount = previewParticipantCount(
    activeEntryCountDrafts.bustoutCount,
    storedBustoutCount,
    Math.min(MAX_PARTICIPANT_COUNT, Math.max(storedBustoutCount, startingPlayers)),
  );
  const remainingPlayers = Math.max(
    0,
    startingPlayers - bustoutCount,
  );
  const maxPlayersPerTable = normalizeMaxPlayersPerTable(
    tableMaxDrafts[activeTournament?.id] ?? activeTournament?.maxPlayersPerTable,
  );
  const requiredTableCount = Math.ceil(remainingPlayers / maxPlayersPerTable);
  const largerTableSize =
    requiredTableCount > 0
      ? Math.ceil(remainingPlayers / requiredTableCount)
      : null;
  const smallerTableSize =
    requiredTableCount > 0
      ? Math.floor(remainingPlayers / requiredTableCount)
      : null;
  const largerTableCount =
    requiredTableCount > 0
      ? remainingPlayers % requiredTableCount || requiredTableCount
      : 0;
  const smallerTableCount = requiredTableCount - largerTableCount;
  const tableRows = [
    {
      playersPerTable: largerTableCount > 0 ? largerTableSize : null,
      count: largerTableCount,
      total: (largerTableSize ?? 0) * largerTableCount,
    },
    {
      playersPerTable: smallerTableCount > 0 ? smallerTableSize : null,
      count: smallerTableCount,
      total: (smallerTableSize ?? 0) * smallerTableCount,
    },
  ];
  const totalPlayersAtTables = tableRows.reduce(
    (total, row) => total + row.total,
    0,
  );
  const totalTableCount = tableRows.reduce(
    (total, row) => total + row.count,
    0,
  );
  const averageChipstack =
    remainingPlayers > 0
      ? Math.round(totalChipsInPlay / remainingPlayers)
      : 0;
  const parsedPayoutPlaces = activeTournament
    ? Number(
        payoutPlaceDrafts[activeTournament.id] ??
          activeTournament.payoutPlaces ??
          0,
      )
    : 0;
  const payoutPlaces = Number.isFinite(parsedPayoutPlaces)
    ? Math.min(1_000, Math.max(0, Math.floor(parsedPayoutPlaces)))
    : 0;
  const percentPaid = Number(
    activeTournament?.percentPaid ?? DEFAULT_PERCENT_PAID,
  );
  const allowPayoutOverride =
    activeTournament?.allowPayoutOverride ?? DEFAULT_ALLOW_PAYOUT_OVERRIDE;
  const payoutValues = [...(activeTournament?.payouts ?? [])];
  if (activeTournament) {
    for (const [index, value] of Object.entries(payoutDrafts[activeTournament.id] ?? [])) {
      if (value != null) {
        payoutValues[index] = value;
      }
    }
  }
  const {
    defaultPayoutPlaces,
    effectivePayoutPlaces,
    defaultPayouts,
    payouts,
  } = getEffectivePayouts({
    playerCount: startingPlayers,
    totalPrizePool,
    percentPaid,
    payoutModel: activeTournament?.payoutModel ?? DEFAULT_PAYOUT_MODEL,
    allowPayoutOverride,
    payoutPlaces,
    payouts: payoutValues,
  });
  const { averageChipstackMessage, messages: timerMessages } = getTimerMessages({
    name: activeTournament?.name,
    startingPlayers,
    totalEntries,
    totalPrizePool,
    effectivePayoutPlaces,
    allowPayoutOverride,
    payoutPlaces,
    payouts: payoutValues,
    remainingPlayers,
    averageChipstack,
  });
  const timer = useTimer({
    activeTab,
    activeTournament,
    timerMessages,
    timerSettings,
    setTimerSettingsError,
    updateTournamentTimer,
    bountyNotification: activeTab === "Timer" ? tournamentState.mysteryBountyNotifications[0] : null,
    onBountyNotificationComplete: tournamentState.dismissMysteryBountyNotification,
  });
  const {
    activeTimerMessage,
    activeTimerMessageIndex,
    currentLevel,
    elapsedMs,
    finishTimerChipAnimation,
    hourProgress,
    jumpToNextLevel,
    currentElapsedMs,
    jumpToPreviousLevel,
    minuteProgress,
    nextLevel,
    previewCountdownWarning,
    previewLevelAlarm,
    progressColor,
    resetTimer,
    restartCurrentLevel,
    secondProgress,
    startedAt,
    timerChips,
    timerFullscreenError,
    timerIsFullscreen,
    timerPanelRef,
    toggleTimer,
    toggleTimerFullscreen,
    totalDurationMs,
  } = timer;
  const displayedTimerMessage = getDisplayedTimerMessage(
    activeTimerMessage, activeTimerMessageIndex, timerMessages,
    averageChipstackMessage, averageChipstack, currentLevel,
  );
  const previousTimerFullscreenRef = useRef(false);

  useEffect(() => {
    if (
      previousTimerFullscreenRef.current &&
      !timerIsFullscreen &&
      activeTab === "Timer"
    ) {
      setActiveTab("Tournaments");
    }
    previousTimerFullscreenRef.current = timerIsFullscreen;
  }, [activeTab, timerIsFullscreen]);

  useEffect(() => {
    const timerPanel = timerPanelRef.current;
    setTimerCursorHidden(false);
    if (activeTab !== "Timer" || !timerPanel) {
      return;
    }

    let hideCursorTimeout;
    const showCursorAndRestartTimeout = () => {
      setTimerCursorHidden(false);
      window.clearTimeout(hideCursorTimeout);
      hideCursorTimeout = window.setTimeout(
        () => setTimerCursorHidden(true),
        5000,
      );
    };

    timerPanel.addEventListener("pointermove", showCursorAndRestartTimeout);
    showCursorAndRestartTimeout();
    return () => {
      timerPanel.removeEventListener("pointermove", showCursorAndRestartTimeout);
      window.clearTimeout(hideCursorTimeout);
    };
  }, [activeTab, timerPanelRef]);

  const payoutTotal = activeTournament
    ? payouts.reduce((total, payout) => total + payout, 0)
    : 0;
  const payoutIncrement =
    totalPrizePool <= 10
      ? 1
      : totalPrizePool <= 100
        ? 5
        : totalPrizePool <= 200
          ? 10
          : totalPrizePool <= 1_000
            ? 25
            : 50;
  return (
    <main className="container">
      <MysteryBountyDialog notifications={activeTab === "Timer" ? [] : tournamentState.mysteryBountyNotifications}
        onDismiss={tournamentState.dismissMysteryBountyNotification} />
      <header className="app-heading">
        <img
          className="app-heading-logo"
          src="/dinkydonk_logo_transparent_edges.png"
          alt="DinkyDonk logo"
        />
        <div className="app-heading-copy">
          <h1 data-tour="app-title">
            DinkyDonk v{APP_VERSION} Poker Tournament Manager and Timer
          </h1>
          <p className="app-heading-tagline">
            DinkyDonk is Free and Open-Source
          </p>
        </div>
        <button
          className="app-tour-button"
          data-tour="tour-launcher"
          type="button"
          onClick={startUserTour}
        >
          Take a tour
        </button>
      </header>

      <dialog
        ref={guidedDialogRef}
        className="guided-tournament-dialog"
        aria-labelledby="guided-tournament-heading"
        onCancel={(event) => {
          event.preventDefault();
          finishGuidedTournamentQuestions(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            finishGuidedTournamentQuestions(null);
          }
        }}
      >
        <form onSubmit={submitGuidedTournamentQuestion}>
          <h3 id="guided-tournament-heading">Guided tournament setup</h3>
          <p>Question {guidedStep + 1} of {guidedTournamentQuestions.length}</p>
          {guidedStep === 2 && (
            <p>
              For approximately {Number(guidedAnswers.players).toLocaleString()} players.
            </p>
          )}
          <label className="form-field">
            {guidedTournamentQuestions[guidedStep].label}
            {guidedStep === 2 && " (hours)"}
            <input
              key={guidedTournamentQuestions[guidedStep].key}
              name="guided-answer"
              type="number"
              inputMode={guidedStep === 1 ? "numeric" : "decimal"}
              min={guidedTournamentQuestions[guidedStep].min}
              max={guidedTournamentQuestions[guidedStep].max}
              step={guidedTournamentQuestions[guidedStep].step}
              value={guidedAnswers[guidedTournamentQuestions[guidedStep].key]}
              onChange={(event) => {
                event.target.setCustomValidity("");
                const { value } = event.target;
                const { key } = guidedTournamentQuestions[guidedStep];
                setGuidedAnswers((answers) => ({
                  ...answers,
                  [key]: value,
                }));
              }}
              autoFocus
              required
            />
          </label>
          <div className="guided-tournament-dialog-actions">
            <button type="button" onClick={() => finishGuidedTournamentQuestions(null)}>
              Cancel
            </button>
            {guidedStep > 0 && (
              <button type="button" onClick={() => setGuidedStep((step) => step - 1)}>
                Back
              </button>
            )}
            <button type="submit">
              {guidedStep === guidedTournamentQuestions.length - 1 ? "Continue" : "Next"}
            </button>
          </div>
        </form>
      </dialog>

      <dialog
        ref={guidedReviewDialogRef}
        className="guided-tournament-dialog"
        aria-labelledby="guided-tournament-review-heading"
        onCancel={(event) => {
          event.preventDefault();
          finishGuidedTournamentReview(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            finishGuidedTournamentReview(null);
          }
        }}
      >
        {guidedPreview && (
          <GuidedTournamentReview
            tournament={guidedPreview}
            onAccept={acceptGuidedTournament}
            onStartOver={() => finishGuidedTournamentReview("restart")}
            saving={guidedSaving}
            error={guidedSaveError}
          />
        )}
      </dialog>

      <dialog
        ref={deleteDialogRef}
        className="delete-tournament-dialog"
        aria-labelledby="delete-tournament-heading"
        aria-describedby="delete-tournament-question"
        onCancel={(event) => {
          event.preventDefault();
          cancelTournamentDeletion();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            cancelTournamentDeletion();
          }
        }}
      >
        <div className="delete-tournament-dialog-content">
          <h3 id="delete-tournament-heading">Delete tournament</h3>
          <p id="delete-tournament-question">
            Are you sure you want to delete {pendingDeletion?.name}?
          </p>
          {deleteError && <p className="storage-error" role="alert">{deleteError}</p>}
          <div className="delete-tournament-dialog-actions">
            <button type="button" onClick={cancelTournamentDeletion} disabled={deleting}>
              Cancel
            </button>
            <button
              className="danger-button"
              type="button"
              onClick={confirmTournamentDeletion}
              disabled={deleting}
            >
              {deleting ? "Deleting…" : "Delete"}
            </button>
          </div>
        </div>
      </dialog>

      {newRelease && (
        <div className="release-notice" role="status">
          <span>
            DinkyDonk v{newRelease} is available.{" "}
            <a
              href={releasesPageUrl}
              target="_blank"
              rel="noreferrer"
              onClick={(event) => {
                if (!isTauri()) return;
                event.preventDefault();
                openUrl(releasesPageUrl).catch((error) => {
                  console.error("Could not open the releases page.", error);
                  setReleaseLinkError("Could not open the releases page. Visit github.com/briansayles/DinkyDonk/releases in your browser.");
                });
              }}
            >
              View downloads
            </a>
            {releaseLinkError && <span role="alert"> {releaseLinkError}</span>}
          </span>
          <button type="button" onClick={() => setNewRelease(null)} aria-label="Dismiss update notification">
            Dismiss
          </button>
        </div>
      )}

      <Joyride
        onEvent={handleUserTourCallback}
        continuous
        portalElement={
          timer.timerIsFullscreen ? timer.timerPanelRef.current : undefined
        }
        run={runUserTour}
        steps={userTourSteps}
        options={{
          buttons: ["back", "primary", "skip"],
          primaryColor: "#396cd8",
          showProgress: true,
          zIndex: 10000,
        }}
        locale={{
          back: "Back",
          close: "Close",
          last: "Finish",
          next: "Next",
          skip: "Skip tour",
        }}
      />

      <nav
        className="tab-navigation"
        role="tablist"
        aria-label="Main navigation"
      >
        {tabs.map((tab) => (
          <button
            key={tab}
            id={`tab-${tab.toLowerCase()}`}
            className={`tab-button${activeTab === tab ? " active" : ""}`}
            type="button"
            role="tab"
            aria-controls="active-panel"
            aria-selected={activeTab === tab}
            onClick={() => {
              setActiveTab(tab);
              if (tab === "Timer") {
                timer.enterTimerFullscreen();
              }
            }}
          >
            {tab}
          </button>
        ))}
      </nav>

      <section
        ref={timerPanelRef}
        id="active-panel"
        className={`tab-panel${activeTab === "Timer" ? ` timer-tab-panel${startedAt !== null ? " timer-tab-panel-active" : ""}${timerCursorHidden ? " timer-cursor-hidden" : ""}` : ""}`}
        role={activeTab === "Timer" ? "region" : "tabpanel"}
        aria-label={activeTab === "Timer" ? "Tournament timer" : undefined}
        style={{ "--timer-color-offset": `-${Math.floor(currentElapsedMs ?? 0) % 240_000}ms` }}
        aria-labelledby={
          activeTab === "Timer"
            ? undefined
            : `tab-${activeTab.toLowerCase()}`
        }
      >
        {activeTab !== "Timer" && <h2>{activeTab}</h2>}
        {activeTab === "Timer" && timerFullscreenError && (
          <p className="timer-fullscreen-error" role="alert">
            {timerFullscreenError}
          </p>
        )}
        {activeTab === "Timer" && storageError && (
          <p className="timer-fullscreen-error" role="alert">
            {storageError}
          </p>
        )}
        {mysteryBountyError && (
          <p className={activeTab === "Timer" ? "timer-fullscreen-error" : "storage-error"} role="alert">
            {mysteryBountyError}
          </p>
        )}
        {activeTab === "Timer" && timerSettingsError && (
          <p className="timer-fullscreen-error" role="alert">
            {timerSettingsError}
          </p>
        )}
        {activeTab === "About" ? (
          <AboutPanel />
        ) : activeTab === "Settings" ? (
          <SettingsPanel
            activeTournamentId={activeTournamentId}
            databasePath={databasePath}
            reloadTimerSettings={reloadTimerSettings}
            settingsConflict={settingsConflict}
            settingsReloading={settingsReloading}
            previewCountdownWarning={previewCountdownWarning}
            previewLevelAlarm={previewLevelAlarm}
            setTimerSettings={setTimerSettings}
            timerSettings={timerSettings}
            timerSettingsError={timerSettingsError}
            timerSettingsLoaded={timerSettingsLoaded}
          />
        ) : activeTab === "Tournaments" ? (
          <div className="tournament-manager">
            {storageError && (
              <p className="storage-error" role="alert">
                {storageError}
              </p>
            )}
            {tournamentExportError && (
              <p className="storage-error" role="alert">
                {tournamentExportError}
              </p>
            )}
            {networkPageOpenError && (
              <p className="storage-error" role="alert">
                {networkPageOpenError}
              </p>
            )}
            {tournamentExportNotice && (
              <div className="storage-success">
                <p role="status" aria-live="polite">
                  {tournamentExportNotice}
                </p>
                <button
                  type="button"
                  className="storage-success-dismiss"
                  onClick={() => setTournamentExportNotice("")}
                  aria-label="Dismiss CSV export notification"
                >
                  Dismiss
                </button>
              </div>
            )}
            {structureCreationError && (
              <p className="storage-error" role="alert">
                {structureCreationError}
              </p>
            )}
            {!draft && (
              <div className="tournament-heading">
                <p>Manage tournament structures and their blind levels.</p>
                <div className="tournament-heading-actions">
                  <button
                    data-tour="create-structure"
                    type="button"
                    onClick={startNewTournamentGuided}
                    disabled={loadingTournaments || saving || creatingStructure}
                  >
                    {creatingStructure ? "Loading template..." : "Create structure"}
                  </button>
                </div>
              </div>
            )}

            {loadingTournaments && <p>Loading saved structures...</p>}

            <TournamentEditor
              deleteTournament={deleteTournament}
              draft={draft}
              editingId={editingId}
              insertLevelAfter={insertLevelAfter}
              insertLevelBefore={insertLevelBefore}
              saveTournament={saveTournament}
              saving={saving}
              setDraft={setDraft}
              setEditingId={setEditingId}
              updateLevel={updateLevel}
            />

            <div data-tour="tournament-structures">
              <TournamentList
                activeTournamentId={activeTournamentId}
                copyTournament={copyTournament}
                deleteTournament={deleteTournament}
                draft={draft}
                editTournament={editTournament}
                expandedTournamentId={expandedTournamentId}
                loadingTournaments={loadingTournaments}
                onExportTournament={exportTournament}
                onOpenDirector={(id) => openTournamentPage(id, true)}
                onOpenViewer={openTournamentPage}
                onSetActive={activateTournament}
                saving={saving}
                setExpandedTournamentId={setExpandedTournamentId}
                tournaments={tournaments}
              />
            </div>
          </div>
        ) : (
          <div
            className={`active-structure-panel${activeTab === "Timer" ? " timer-panel-content" : ""}`}
          >
            {activeTournament ? (
              activeTab === "Timer" ? (
                <TimerPanel
                  bountyNotification={tournamentState.mysteryBountyNotifications[0]}
                  activeTimerMessage={displayedTimerMessage}
                  activeTimerMessageIndex={activeTimerMessageIndex}
                  timerMessageCount={timerMessages.length}
                  currentLevel={currentLevel}
                  elapsedMs={elapsedMs}
                  hourProgress={hourProgress}
                  minuteProgress={minuteProgress}
                  nextLevel={nextLevel}
                  onEditSection={(sectionId) =>
                    editTournamentSection(activeTournament.id, sectionId)
                  }
                  onFinishChipAnimation={finishTimerChipAnimation}
                  onJumpToNextLevel={jumpToNextLevel}
                  onJumpToPreviousLevel={jumpToPreviousLevel}
                  onResetTimer={resetTimer}
                  onRestartCurrentLevel={restartCurrentLevel}
                  onSetTimerSettings={setTimerSettings}
                  onToggleFullscreen={toggleTimerFullscreen}
                  onToggleTimer={toggleTimer}
                  progressColor={progressColor}
                  secondProgress={secondProgress}
                  startedAt={startedAt}
                  timerChips={timerChips}
                  timerIsFullscreen={timerIsFullscreen}
                  timerSettings={timerSettings}
                  totalDurationMs={totalDurationMs}
                  management={{
                    activeEntryCountDrafts,
                    allowPayoutOverride,
                    averageChipstack,
                    bustoutCount,
                    bustoutsCollapsed,
                    defaultPayoutPlaces,
                    defaultPayouts,
                    editTournamentSection,
                    effectivePayoutPlaces,
                    entriesCollapsed,
                    entryRows,
                    bounty,
                    bountyTriggered: isMysteryBountyTriggered({
                      tournament: activeTournament,
                      elapsedMs: currentElapsedMs,
                      startingPlayers,
                      remainingPlayers,
                      effectivePayoutPlaces,
                    }),
                    payoutIncrement,
                    payoutPlaces,
                    payoutTotal,
                    payouts,
                    payoutsCollapsed,
                    remainingPlayers,
                    setBustoutsCollapsed,
                    setEntriesCollapsed,
                    setPayoutsCollapsed,
                    setTablesCollapsed,
                    startingPlayers,
                    tableRows,
                    tablesCollapsed,
                    totalChipsInPlay,
                    totalPlayersAtTables,
                    totalPrizePool,
                    totalTableCount,
                    tournamentState,
                  }}
                />
              ) : (
                <div>
                  <h3>Active structure: {activeTournament.name}</h3>
                  <p>This structure will be used by the tournament timer.</p>
                  <p>
                    Placeholder content for the {activeTab.toLowerCase()} tab.
                  </p>
                </div>
              )
            ) : (
              <>
                <p>No active structure selected.</p>
                <button
                  type="button"
                  onClick={() => setActiveTab("Tournaments")}
                >
                  Choose a tournament structure
                </button>
              </>
            )}
          </div>
        )}
      </section>
      {splashVisible && (
        <div
          className={`app-splash${splashExiting ? " app-splash-exiting" : ""}`}
          role="status"
          aria-live="polite"
          aria-hidden={splashExiting}
        >
          <div className="app-splash-content">
            <img
              className="app-splash-logo"
              src="/dinkydonk_logo_transparent_edges.png"
              alt="DinkyDonk"
            />
            <h1>DinkyDonk</h1>
            <h2>Version {APP_VERSION}</h2>
            <p>DinkyDonk is Free and Open-Source software distributed under the GNU AGPL-3.0-or-later license.</p>
            <p>Copyright © 2026 Brian Sayles</p>
            {!startupReady && (
              <div className="app-splash-loader" aria-hidden="true">
                <span />
              </div>
            )}
            {!startupReady || !isTauri() ? (
              <span className="app-splash-status">Getting the table ready...</span>
            ) : (
              <div className="app-splash-browser">
                <h3>Open DinkyDonk in a browser</h3>
                {networkAppUrls.length ? (
                  <div className="app-splash-browser-links">
                    {networkAppUrls.map((url) => (
                      <a
                        className="app-splash-browser-link"
                        href={url}
                        key={url}
                        onClick={(event) => {
                          event.preventDefault();
                          void openSplashBrowserApp(url);
                        }}
                      >
                        <QRCodeSVG value={url} size={112} marginSize={4} aria-hidden="true" />
                        <span>{url}</span>
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="app-splash-status">
                    {networkAppError ||
                      (networkAppLoading
                        ? "Looking for a network address..."
                        : "No network address found. Connect to a network and retry.")}
                  </p>
                )}
                {networkAppError && networkAppUrls.length > 0 && (
                  <p className="app-splash-status" role="alert">{networkAppError}</p>
                )}
                {!networkAppUrls.length && (
                  <button
                    type="button"
                    onClick={loadNetworkAppUrls}
                    disabled={networkAppLoading}
                  >
                    {networkAppLoading ? "Checking..." : "Retry"}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

export default App;
