/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { createGuidedTournamentStructure, createLevelBefore, createNextLevel } from "../../domain/tournament";
import { MAX_PARTICIPANT_COUNT } from "../../domain/participants";
import {
  createTournamentCsvExports,
  parseTournamentStructureCsv,
  sanitizeTournamentCsvFilename,
} from "../../domain/tournamentCsv";
import { openTournamentPageInNewTab } from "../network-viewer/viewerShare";
import { networkRequest as request } from "../network-viewer/networkRequest";
import {
  getNetworkAppHistoryState,
  pushNetworkAppHistoryState,
  replaceNetworkAppHistoryState,
} from "../network-viewer/networkAppHistory";
import GuidedTournamentReview from "./GuidedTournamentReview";
import TournamentEditor from "./TournamentEditor";
import TournamentList from "./TournamentList";
import { BOUNTY_COST_ERROR, MYSTERY_BOUNTY_AMOUNTS_ERROR, MYSTERY_BOUNTY_LEVEL_ERROR, MYSTERY_BOUNTY_SKEW_ERROR, MYSTERY_BOUNTY_TRIGGER_ERROR, createTournamentDraft, draftValuesEqual, getBountyCostError, getMysteryBountySettingsError, getMysteryBountyTriggerError, tournamentFromDraft } from "./tournamentDraft";
import { useTournaments } from "./useTournaments";

const questions = [
  { key: "smallestChip", label: "What is your smallest chip denomination?", step: "any", min: 0 },
  { key: "players", label: "Approximately how many players will you have?", step: 1, min: 1, max: MAX_PARTICIPANT_COUNT },
  { key: "durationHours", label: "How long should the tournament last? (hours)", step: "any", min: 0 },
];
const draftErrors = [BOUNTY_COST_ERROR, MYSTERY_BOUNTY_AMOUNTS_ERROR, MYSTERY_BOUNTY_LEVEL_ERROR, MYSTERY_BOUNTY_SKEW_ERROR, MYSTERY_BOUNTY_TRIGGER_ERROR];

export default function TournamentManager({ embedded = false, onActiveTournamentChange }) {
  const invokeCommand = useCallback((command, args) => {
    if (command === "load_tournaments") return request("/api/tournaments");
    if (command === "apply_tournament_changes") return request("/api/tournaments", args);
    if (command === "reconcile_bustout_payouts") return request("/api/tournaments/reconcile", args);
    throw new Error(`Unsupported tournament operation: ${command}`);
  }, []);
  const controls = useTournaments({ invokeCommand });
  useEffect(() => {
    onActiveTournamentChange?.(controls.activeTournamentId);
  }, [controls.activeTournamentId, onActiveTournamentChange]);
  const [draft, setDraft] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const editingBase = useRef(null);
  const lastSavedDraft = useRef(null);
  const lastAttemptedDraft = useRef(null);
  const pendingAutoSave = useRef(null);
  const inFlightAutoSave = useRef(null);
  const handledAutoSave = useRef(0);
  const finishingEditor = useRef(false);
  const [leavingEditor, setLeavingEditor] = useState(false);
  const [autoSaveRevision, setAutoSaveRevision] = useState(0);
  const ignoreNextHistoryPop = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState(null);
  const dialogRef = useRef(null);
  const [pendingDeletion, setPendingDeletion] = useState(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState({ smallestChip: "", players: "", durationHours: "" });
  const [preview, setPreview] = useState(null);
  const requestedEditHandled = useRef(false);
  const importInputRef = useRef(null);

  useEffect(() => {
    if (!getNetworkAppHistoryState()) {
      replaceNetworkAppHistoryState("Tournaments");
    }
  }, []);

  useEffect(() => {
    const element = dialogRef.current;
    if (!element) return;
    if (!dialog && element.open) element.close();
    if (dialog && !element.open) {
      try {
        element.showModal();
      } catch (failure) {
        console.error("Could not open tournament dialog.", failure);
        setError("The tournament dialog could not be opened.");
        setDialog(null);
      }
    }
  }, [dialog]);

  function startGuided() {
    setError("");
    setAnswers({ smallestChip: "", players: "", durationHours: "" });
    setStep(0);
    setPreview(null);
    setDialog("questions");
  }

  async function submitQuestion(event) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("guided-answer");
    if (!Number.isFinite(input.valueAsNumber) || input.valueAsNumber <= 0) {
      input.setCustomValidity("Enter a number greater than zero.");
      input.reportValidity();
      return;
    }
    if (step < questions.length - 1) {
      setStep(step + 1);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const template = await request("/api/tournaments/default");
      const tournament = createGuidedTournamentStructure(template, {
        smallestChip: Number(answers.smallestChip),
        players: Number(answers.players),
        durationHours: input.valueAsNumber,
      });
      setPreview(createTournamentDraft(tournament));
      setDialog("review");
    } catch (failure) {
      console.error("Could not create the tournament structure.", failure);
      setError(failure instanceof Error ? failure.message : "The default tournament structure could not be loaded.");
    } finally {
      setBusy(false);
    }
  }

  async function acceptPreview() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const tournament = tournamentFromDraft(preview, null, null);
      if (!await controls.saveTournament(tournament, null)) {
        setError("The tournament could not be saved. Please try again.");
        return;
      }
      editingBase.current = tournament;
      pushNetworkAppHistoryState("Tournaments", "editor", tournament.id);
      setEditingId(tournament.id);
      const nextDraft = createTournamentDraft(tournament);
      setDraftBaseline(nextDraft);
      setPreview(null);
      setDialog(null);
    } catch (failure) {
      console.error("Could not save the guided tournament.", failure);
      setError("The tournament could not be saved. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function editTournament(tournament) {
    setError("");
    editingBase.current = tournament;
    pushNetworkAppHistoryState("Tournaments", "editor", tournament.id);
    setEditingId(tournament.id);
    setDraftBaseline(createTournamentDraft(tournament));
  }

  useEffect(() => {
    if (requestedEditHandled.current || controls.loadingTournaments) return;
    requestedEditHandled.current = true;
    const requestedId = new URLSearchParams(window.location.search).get("edit");
    if (!requestedId) return;
    const tournament = controls.tournaments.find((item) => item.id === requestedId);
    if (tournament) editTournament(tournament);
  }, [controls.loadingTournaments, controls.tournaments]);

  function setDraftBaseline(nextDraft) {
    const snapshot = JSON.stringify(nextDraft);
    pendingAutoSave.current = null;
    handledAutoSave.current = autoSaveRevision;
    finishingEditor.current = false;
    lastSavedDraft.current = snapshot;
    lastAttemptedDraft.current = snapshot;
    setDraft(nextDraft);
  }

  async function saveDraftChanges(draftToSave, id, force = false) {
    if (!draftToSave || !id) return false;
    const snapshot = JSON.stringify(draftToSave);
    const draftError = getBountyCostError(draftToSave) || getMysteryBountyTriggerError(draftToSave) || getMysteryBountySettingsError(draftToSave);
    if (draftError) {
      lastAttemptedDraft.current = snapshot;
      setError(draftError);
      return false;
    }
    setError((current) => draftErrors.includes(current) ? "" : current);
    if (snapshot === lastSavedDraft.current) return true;
    if (!force && snapshot === lastAttemptedDraft.current) return false;

    lastAttemptedDraft.current = snapshot;
    const existing = controls.getLatestTournament(id);
    const tournament = tournamentFromDraft(draftToSave, id, existing);
    const saved = await controls.saveTournament(tournament, id, editingBase.current);
    if (saved) {
      const savedTournament = controls.getLatestTournament(id);
      if (!savedTournament) {
        setError("The saved tournament could not be found. Reload the latest data.");
        return false;
      }
      const baseDraft = createTournamentDraft(editingBase.current ?? tournament);
      const submittedDraft = createTournamentDraft(tournament);
      const savedDraft = createTournamentDraft(savedTournament);
      const rebasedDraft = { ...draftToSave };
      for (const field of Object.keys(savedDraft)) {
        if (draftValuesEqual(submittedDraft[field], baseDraft[field]) &&
            !draftValuesEqual(savedDraft[field], baseDraft[field])) {
          rebasedDraft[field] = savedDraft[field];
        }
      }
      if (pendingAutoSave.current) {
        const pending = { ...pendingAutoSave.current };
        for (const field of Object.keys(rebasedDraft)) {
          if (draftValuesEqual(pending[field], draftToSave[field])) {
            pending[field] = rebasedDraft[field];
          }
        }
        pendingAutoSave.current = pending;
      }
      editingBase.current = savedTournament;
      lastSavedDraft.current = JSON.stringify(rebasedDraft);
      lastAttemptedDraft.current = lastSavedDraft.current;
      setDraft((current) => {
        if (!current) return current;
        const next = { ...current };
        for (const field of Object.keys(rebasedDraft)) {
          if (draftValuesEqual(current[field], draftToSave[field])) {
            next[field] = rebasedDraft[field];
          }
        }
        return next;
      });
    }
    return saved;
  }

  function requestAutoSave() {
    setAutoSaveRevision((revision) => revision + 1);
  }

  useEffect(() => {
    if (!draft || !editingId || finishingEditor.current) return;
    if (handledAutoSave.current !== autoSaveRevision) {
      handledAutoSave.current = autoSaveRevision;
      pendingAutoSave.current = draft;
    }
    if (controls.saving || inFlightAutoSave.current || !pendingAutoSave.current) return;
    const drainPendingSaves = async () => {
      while (pendingAutoSave.current && !finishingEditor.current) {
        const draftToSave = pendingAutoSave.current;
        pendingAutoSave.current = null;
        await saveDraftChanges(draftToSave, editingId);
      }
    };
    const operation = drainPendingSaves();
    inFlightAutoSave.current = operation;
    void operation.finally(() => {
      inFlightAutoSave.current = null;
    });
  }, [draft, editingId, controls.saving, autoSaveRevision]);

  async function saveBeforeLeaving(draftToSave, id) {
    finishingEditor.current = true;
    setLeavingEditor(true);
    pendingAutoSave.current = draftToSave;
    handledAutoSave.current = autoSaveRevision;
    if (inFlightAutoSave.current) await inFlightAutoSave.current;
    const flushed = await controls.flushTournamentFieldUpdates({ checkQueuedResult: true });
    const snapshot = pendingAutoSave.current;
    pendingAutoSave.current = null;
    if (!flushed || !(await saveDraftChanges(snapshot, id, true))) {
      finishingEditor.current = false;
      setLeavingEditor(false);
      return false;
    }
    return true;
  }

  async function finishEditing() {
    if (finishingEditor.current) return;
    if (!(await saveBeforeLeaving(draft, editingId))) return;
    const navigation = getNetworkAppHistoryState();
    closeEditorState();
    if (navigation?.view === "editor") {
      ignoreNextHistoryPop.current = true;
      window.history.back();
    }
  }

  function closeEditorState() {
    finishingEditor.current = false;
    setLeavingEditor(false);
    pendingAutoSave.current = null;
    handledAutoSave.current = autoSaveRevision;
    setDraft(null);
    setEditingId(null);
    editingBase.current = null;
    lastSavedDraft.current = null;
    lastAttemptedDraft.current = null;
  }

  async function leaveEditorAfterHistoryBack() {
    if (!draft || !editingId) {
      closeEditorState();
      return;
    }
    if (finishingEditor.current || !(await saveBeforeLeaving(draft, editingId))) {
      pushNetworkAppHistoryState("Tournaments", "editor", editingId);
      return;
    }
    closeEditorState();
  }

  useEffect(() => {
    function handlePopState(event) {
      if (ignoreNextHistoryPop.current) {
        ignoreNextHistoryPop.current = false;
        return;
      }
      const navigation = getNetworkAppHistoryState(event.state);
      if (
        navigation?.tab !== "Tournaments" ||
        navigation.view !== "tab" ||
        !draft ||
        !editingId
      ) {
        return;
      }

      if (finishingEditor.current) {
        pushNetworkAppHistoryState("Tournaments", "editor", editingId);
      } else {
        void leaveEditorAfterHistoryBack();
      }
    }

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [draft, editingId, controls.saving]);

  async function saveTournament(event) {
    event.preventDefault();
    const draftError = getBountyCostError(draft) || getMysteryBountyTriggerError(draft) || getMysteryBountySettingsError(draft);
    if (draftError) {
      setError(draftError);
      return;
    }
    setError("");
    const existing = editingId ? controls.tournaments.find((item) => item.id === editingId) : null;
    const tournament = tournamentFromDraft(draft, editingId, existing);
    if (await controls.saveTournament(tournament, editingId, editingBase.current)) {
      setDraft(null);
      setEditingId(null);
      editingBase.current = null;
      lastSavedDraft.current = null;
      lastAttemptedDraft.current = null;
    }
  }

  function updateLevel(index, field, value) {
    setDraft((current) => ({
      ...current,
      levels: current.levels.map((level, i) => i === index ? {
        ...level, [field]: value,
        ...(field === "smallBlind" && { bigBlind: value === "" ? "" : Number(value) * 2 }),
      } : level),
    }));
  }

  function insertLevelBefore(index) {
    setDraft((current) => ({
      ...current,
      levels: [...current.levels.slice(0, index), createLevelBefore(current.levels, index), ...current.levels.slice(index)],
    }));
  }

  function insertLevelAfter(index) {
    setDraft((current) => {
      const level = current.levels[index];
      if (!level || level.isBreak) return current;
      return {
        ...current,
        levels: [...current.levels.slice(0, index + 1), createNextLevel(level, level.duration ?? ""), ...current.levels.slice(index + 1)],
      };
    });
  }

  function deleteTournament(id) {
    const tournament = controls.tournaments.find((item) => item.id === id);
    if (!tournament) {
      setError("The tournament could not be found.");
      return;
    }
    setError("");
    setPendingDeletion(tournament);
    setDialog("delete");
  }

  async function confirmDeletion() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (!await controls.deleteTournament(pendingDeletion.id, pendingDeletion)) {
        setError("The tournament could not be deleted. It may have changed; close this dialog and review it before trying again.");
        return;
      }
      if (editingId === pendingDeletion.id) {
        const navigation = getNetworkAppHistoryState();
        closeEditorState();
        if (navigation?.view === "editor") {
          ignoreNextHistoryPop.current = true;
          window.history.back();
        }
      }
      setPendingDeletion(null);
      setDialog(null);
    } catch (failure) {
      console.error("Could not delete the tournament.", failure);
      setError("The tournament could not be deleted. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function openNetworkPage(id, director = false) {
    setError("");
    try {
      openTournamentPageInNewTab(window, id, director);
    } catch (failure) {
      console.error("Could not open the tournament page.", failure);
      setError("Could not open the tournament page in a new tab. Check your browser's pop-up settings and try again.");
    }
  }

  function exportTournament(tournament) {
    setError("");
    setNotice("");
    try {
      const { structure } = createTournamentCsvExports(tournament);
      const filename = sanitizeTournamentCsvFilename(tournament.name);
      const url = URL.createObjectURL(new Blob([structure], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${filename}-structure.csv`;
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      setNotice("Tournament structure exported.");
    } catch (failure) {
      console.error("Could not export tournament structure CSV.", failure);
      setError("The tournament structure CSV could not be exported.");
    }
  }

  async function importTournament(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setNotice("");
    try {
      const imported = parseTournamentStructureCsv(await file.text());
      const draftToSave = createTournamentDraft(imported);
      const draftError = getBountyCostError(draftToSave) ||
        getMysteryBountyTriggerError(draftToSave) ||
        getMysteryBountySettingsError(draftToSave);
      if (draftError) throw new Error(draftError);
      const tournament = tournamentFromDraft(draftToSave, null, null);
      if (!await controls.saveTournament(tournament, null)) {
        throw new Error("The imported tournament could not be saved.");
      }
      setNotice(`Imported "${tournament.name}" as a new tournament structure.`);
    } catch (failure) {
      console.error("Could not import tournament structure.", failure);
      setError(
        failure instanceof Error
          ? `Could not import tournament structure: ${failure.message}`
          : "Could not import tournament structure.",
      );
    }
  }

  const Container = embedded ? "div" : "main";
  return <Container className={embedded ? "network-tournaments-embedded" : "container network-tournaments"}>
    {!embedded && <header className="network-tournaments-header">
      <h1>Tournament structures</h1>
      <a href="/td">Tournament director</a>
      <a href="/app">App settings</a>
    </header>}
    <section className="tab-panel tournament-manager">
      {controls.storageError && <div className="storage-error" role="alert">
        <p>{controls.storageError}</p>
        <button
          className="storage-message-dismiss"
          type="button"
          aria-label="Dismiss storage error"
          onClick={() => controls.setStorageError("")}
        >Dismiss</button>
      </div>}
      {error && !dialog && <div className="storage-error" role="alert">
        <p>{error}</p>
        <button
          className="storage-message-dismiss"
          type="button"
          aria-label="Dismiss error"
          onClick={() => setError("")}
        >Dismiss</button>
      </div>}
      {notice && <div className="storage-success" role="status">
        <p>{notice}</p>
        <button
          className="storage-message-dismiss"
          type="button"
          aria-label="Dismiss notification"
          onClick={() => setNotice("")}
        >Dismiss</button>
      </div>}
      {controls.connectionNotice && <div className="storage-success" role="status">
        <p>{controls.connectionNotice}</p>
        <button
          className="storage-message-dismiss"
          type="button"
          aria-label="Dismiss connection notification"
          onClick={() => controls.setConnectionNotice("")}
        >Dismiss</button>
      </div>}
      {!draft && <div className="tournament-heading">
        <p>Manage tournament structures and their blind levels.</p>
        <div className="tournament-heading-actions">
          <button type="button" onClick={startGuided} disabled={controls.loadingTournaments || controls.saving}>Create structure</button>
          <button type="button" onClick={() => importInputRef.current?.click()} disabled={controls.loadingTournaments || controls.saving}>Import structure</button>
          <input
            ref={importInputRef}
            type="file"
            accept=".csv,text/csv"
            hidden
            onChange={importTournament}
          />
        </div>
      </div>}
      {controls.loadingTournaments && <p>Loading saved structures...</p>}
      <TournamentEditor
        autoSave
        deleteTournament={deleteTournament} draft={draft} editingId={editingId}
        insertLevelAfter={insertLevelAfter} insertLevelBefore={insertLevelBefore}
        onAutoSave={requestAutoSave} onDone={finishEditing} saveTournament={saveTournament}
        saving={controls.saving} leaving={leavingEditor} setDraft={setDraft}
        setEditingId={setEditingId} updateLevel={updateLevel}
      />
      <TournamentList
        activeTournamentId={controls.activeTournamentId} copyTournament={controls.copyTournament}
        deleteTournament={deleteTournament} draft={draft} editTournament={editTournament}
        expandedTournamentId={controls.expandedTournamentId} loadingTournaments={controls.loadingTournaments}
        onExportTournament={exportTournament}
        onOpenDirector={(id) => openNetworkPage(id, true)}
        onOpenViewer={openNetworkPage} saving={controls.saving}
        setExpandedTournamentId={controls.setExpandedTournamentId} tournaments={controls.tournaments}
      />
    </section>
    <dialog ref={dialogRef} className={dialog === "delete" ? "delete-tournament-dialog" : "guided-tournament-dialog"}
      aria-label={dialog === "delete" ? "Delete tournament" : "Guided tournament setup"}
      onCancel={(event) => { event.preventDefault(); if (!busy) { setDialog(null); setError(""); } }}>
      {dialog === "questions" && <form onSubmit={submitQuestion}>
        <h3>Guided tournament setup</h3>
        <p>Question {step + 1} of {questions.length}</p>
        {step === 2 && <p>For approximately {Number(answers.players).toLocaleString()} players.</p>}
        <label className="form-field">{questions[step].label}
          <input key={questions[step].key} name="guided-answer" type="number" inputMode={step === 1 ? "numeric" : "decimal"}
            min={questions[step].min} max={questions[step].max} step={questions[step].step}
            value={answers[questions[step].key]} required autoFocus
            onChange={(event) => {
              event.target.setCustomValidity("");
              setAnswers((current) => ({ ...current, [questions[step].key]: event.target.value }));
            }} />
        </label>
        {error && <p className="storage-error" role="alert">{error}</p>}
        <div className="guided-tournament-dialog-actions">
          <button type="button" disabled={busy} onClick={() => setDialog(null)}>Cancel</button>
          {step > 0 && <button type="button" disabled={busy} onClick={() => setStep(step - 1)}>Back</button>}
          <button type="submit" disabled={busy}>{step === questions.length - 1 ? "Continue" : "Next"}</button>
        </div>
      </form>}
      {dialog === "review" && preview && <GuidedTournamentReview tournament={preview} onAccept={acceptPreview}
        onStartOver={startGuided} saving={busy || controls.saving} error={error} />}
      {dialog === "delete" && <div className="delete-tournament-dialog-content">
        <h3>Delete tournament</h3>
        <p>Are you sure you want to delete {pendingDeletion?.name}?</p>
        {error && <p className="storage-error" role="alert">{error}</p>}
        <div className="delete-tournament-dialog-actions">
          <button type="button" disabled={busy} onClick={() => setDialog(null)}>Cancel</button>
          <button className="danger-button" type="button" disabled={busy} onClick={confirmDeletion}>{busy ? "Deleting…" : "Delete"}</button>
        </div>
      </div>}
    </dialog>
  </Container>;
}
