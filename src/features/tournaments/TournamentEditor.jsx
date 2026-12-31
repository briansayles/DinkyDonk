/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { useLayoutEffect, useRef, useState } from "react";
import {
  chipStackMatchesStarting,
  formatChipDenomination,
  formatChipNumber,
  formatChipStackTotal,
  getAggressivenessEvaluation,
  getChipSupportedPlayers,
  getChipColorUpsByLevel,
  getLevelStatistics,
  getMaxChipSupportedPlayers,
  getStartingBigBlindMultiple,
  getStructureSupportedPlayers,
  hasLargeLevelChange,
  hasSmallLevelChange,
  DEFAULT_EDGE_SPOT_QUANTITY,
  DEFAULT_ALLOW_PAYOUT_OVERRIDE,
  DEFAULT_PAYOUT_MODEL,
  DEFAULT_PERCENT_PAID,
  MAX_EDGE_SPOT_QUANTITY,
  MIN_EDGE_SPOT_QUANTITY,
  normalizeEdgeSpotQuantity,
  PAYOUT_MODELS,
} from "../../domain/tournament";
import CurrencyInput from "../../components/CurrencyInput";
import { getMysteryBountyPlan, MYSTERY_BOUNTY_SKEW_DESCRIPTION } from "./tournamentDraft";

const SMALL_LEVEL_CHANGE_WARNING =
  "Small change from previous level. Consider removing this level or the previous one.";
const LARGE_LEVEL_CHANGE_WARNING =
  "Large change from previous level. Consider adding a level between this level and the previous one.";
const CHIP_COLOR_OPTIONS = [
  ["White", "#ffffff"], ["Black", "#000000"], ["Red", "#c62828"],
  ["Blue", "#1565c0"], ["Green", "#2e7d32"], ["Yellow", "#fdd835"],
  ["Orange", "#f57c00"], ["Purple", "#6a1b9a"], ["Pink", "#d81b60"],
  ["Gray", "#757575"], ["Brown", "#6d4c41"],
];

function ColorChoice({ label, value, disabled, onChange }) {
  const preset = CHIP_COLOR_OPTIONS.find(([, color]) =>
    color.toLowerCase() === value?.toLowerCase()
  )?.[0];
  const [custom, setCustom] = useState(false);
  return <div className="tournament-color-choice">
    <select
      value={custom || !preset ? "custom" : preset}
      disabled={disabled}
      aria-label={`${label} named color`}
      onChange={(event) => {
        if (event.target.value === "custom") {
          setCustom(true);
          return;
        }
        setCustom(false);
        const selected = CHIP_COLOR_OPTIONS.find(([name]) => name === event.target.value);
        if (selected) onChange(selected[1]);
      }}
    >
      {CHIP_COLOR_OPTIONS.map(([name]) =>
        <option key={name} value={name}>{name}</option>
      )}
      <option value="custom">Custom</option>
    </select>
    {(custom || !preset) && <input
      type="color"
      value={value}
      disabled={disabled}
      aria-label={`${label} custom color`}
      onChange={(event) => onChange(event.target.value)}
    />}
  </div>;
}

function EditorAccordionSection({ id, title, open, onToggle, children }) {
  return <section className="tournament-editor-accordion-section" id={id}>
    <button
      type="button"
      className="tournament-editor-accordion-toggle"
      aria-expanded={open}
      aria-controls={`${id}-content`}
      onClick={() => onToggle(id)}
    >
      <span>{title}</span>
      <svg
        className={open ? "tournament-editor-accordion-chevron open" : "tournament-editor-accordion-chevron"}
        viewBox="0 0 16 16"
        width="16"
        height="16"
        aria-hidden="true"
      >
        <path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
    </button>
    {open && <div id={`${id}-content`} className="tournament-editor-accordion-content">
      {children}
    </div>}
  </section>;
}

export default function TournamentEditor({
  autoSave = false,
  deleteTournament,
  draft,
  editingId,
  insertLevelAfter,
  insertLevelBefore,
  leaving = false,
  onAutoSave,
  onDone,
  saveTournament,
  saving: isSaving,
  setDraft,
  setEditingId,
  updateLevel,
}) {
  const saving = leaving || (isSaving && !autoSave);
  const [startingChipstackFocused, setStartingChipstackFocused] = useState(false);
  const startingChipstackRef = useRef(null);
  const levelDurationDialogRef = useRef(null);
  const [levelDuration, setLevelDuration] = useState("");
  const [openEditorSection, setOpenEditorSection] = useState(null);
  const toggleEditorSection = (id) =>
    setOpenEditorSection((current) => current === id ? null : id);
  useLayoutEffect(() => {
    const value = draft?.startingChipstack;
    const number = Number(value);
    const invalid = value != null && value !== "" &&
      (!Number.isFinite(number) || !Number.isInteger(number) || number < 0);
    startingChipstackRef.current?.setCustomValidity(
      invalid ? "Buyin chipstack must be a non-negative whole number." : "",
    );
  }, [draft?.startingChipstack, startingChipstackFocused]);

  const startingBigBlindMultiple = draft
    ? getStartingBigBlindMultiple(draft.startingChipstack, draft.levels)
    : null;
  const structureSupportedPlayers = draft
    ? getStructureSupportedPlayers(draft.startingChipstack, draft.levels)
    : null;
  const levelStatistics = draft ? getLevelStatistics(draft.levels) : null;
  const colorUpsByLevel = draft
    ? getChipColorUpsByLevel(draft.chips, draft.levels)
    : new Map();
  const mysteryBountyPlan = draft?.bountiesEnabled && draft.mysteryBountyEnabled
    ? getMysteryBountyPlan(draft)
    : null;
  const percentFormat = new Intl.NumberFormat(undefined, {
    style: "percent",
    maximumFractionDigits: 0,
  });
  const wholeNumberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
  const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  const stackWarning = startingBigBlindMultiple === null
    ? undefined
    : startingBigBlindMultiple < 50
      ? "Short-stack tournament"
      : startingBigBlindMultiple >= 200
        ? "Deep-stack tournament"
        : undefined;

  function applyLevelDuration(event) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("duration");
    if (!Number.isFinite(input.valueAsNumber)) {
      input.setCustomValidity("Enter a valid duration.");
      input.reportValidity();
      return;
    }

    const duration = input.value;
    setDraft((current) => ({
      ...current,
      levels: current.levels.map((level) =>
        level.isBreak ? level : { ...level, duration },
      ),
    }));
    if (autoSave) onAutoSave();
    levelDurationDialogRef.current.close();
  }

  return (
    <>
            {draft && (
              <>
              <form
                className="tournament-form"
                onBlur={(event) => {
                  if (autoSave && ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)) onAutoSave();
                }}
                onClick={(event) => {
                  const button = event.target.closest("button");
                  if (autoSave && button && !button.hasAttribute("data-skip-autosave")) onAutoSave();
                }}
                onSubmit={autoSave
                  ? (event) => event.preventDefault()
                  : saveTournament}
              >
                <h3>{editingId ? "Edit structure" : "New structure"}</h3>
                <EditorAccordionSection id="edit-entry-name" title="Name"
                  open={openEditorSection === "edit-entry-name"} onToggle={toggleEditorSection}>
                  <div className="tournament-entry-row tournament-structure-name-row">
                  <label className="tournament-entry-label" htmlFor="structure-name">Structure name</label>
                  <input
                    id="structure-name"
                    className="tournament-entry-wide"
                    type="number"
                    inputMode="numeric"
                    value={draft.name}
                    disabled={saving}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        name: event.target.value,
                      }))
                    }
                    required
                  />
                  </div>
                </EditorAccordionSection>
                <div className="tournament-editor-accordion">
                  <EditorAccordionSection id="edit-entry-buyin" title="Buy-in"
                    open={openEditorSection === "edit-entry-buyin"} onToggle={toggleEditorSection}>
                  <div className="tournament-cost-field tournament-entry-row">
                    <label className="tournament-entry-label" htmlFor="buyin-cost">Buyin cost</label>
                    <CurrencyInput
                        id="buyin-cost"
                        className="tournament-entry-input"
                        value={draft.buyinCost}
                        disabled={saving}
                        onChange={(value) =>
                          setDraft((current) => ({
                            ...current,
                            buyinCost: value,
                          }))
                        }
                      />
                    <label className="tournament-entry-label" htmlFor="buyin-chipstack">Buyin chips</label>
                    <input
                        id="buyin-chipstack"
                        className="tournament-entry-input"
                        ref={startingChipstackRef}
                        type={startingChipstackFocused ? "number" : "text"}
                        min="0"
                        step="1"
                        inputMode="numeric"
                        value={
                          startingChipstackFocused ||
                          draft.startingChipstack === "" ||
                          draft.startingChipstack == null
                            ? (draft.startingChipstack ?? "")
                            : formatChipNumber(draft.startingChipstack)
                        }
                        disabled={saving}
                        onFocus={() => setStartingChipstackFocused(true)}
                        onBlur={() => setStartingChipstackFocused(false)}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            startingChipstack: event.target.value,
                          }))
                        }
                      />
                    <label className="tournament-entry-label" htmlFor="buyin-description">Description</label>
                    <textarea
                        id="buyin-description"
                        className="tournament-entry-description"
                        rows="2"
                        value={draft.buyinDescription}
                        disabled={saving}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            buyinDescription: event.target.value,
                          }))
                        }
                      />
                  </div>
                  </EditorAccordionSection>
                  <EditorAccordionSection id="edit-entry-addon" title="Add-ons (leave cost empty if none)"
                    open={openEditorSection === "edit-entry-addon"} onToggle={toggleEditorSection}>
                  <div className="tournament-cost-field tournament-entry-row">
                    <label className="tournament-entry-label" htmlFor="addon-cost">Addon cost</label>
                    <CurrencyInput
                        id="addon-cost"
                        className="tournament-entry-input"
                        value={draft.addonCost}
                        disabled={saving}
                        onChange={(value) =>
                          setDraft((current) => ({
                            ...current,
                            addonCost: value,
                          }))
                        }
                      />
                    <label className="tournament-entry-label" htmlFor="addon-chipstack">Addon chips</label>
                    <input
                        id="addon-chipstack"
                        className="tournament-entry-input"
                        type="number"
                        inputMode="numeric"
                        min="0"
                        step="1"
                        value={draft.addonChipstack}
                        disabled={saving}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            addonChipstack: event.target.value,
                          }))
                        }
                      />
                    <label className="tournament-entry-label" htmlFor="addon-description">Description</label>
                    <textarea
                        id="addon-description"
                        className="tournament-entry-description"
                        rows="2"
                        value={draft.addonDescription}
                        disabled={saving}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            addonDescription: event.target.value,
                          }))
                        }
                      />
                  </div>
                  </EditorAccordionSection>
                  <EditorAccordionSection id="edit-entry-rebuy" title="Rebuys (leave cost empty if none)"
                    open={openEditorSection === "edit-entry-rebuy"} onToggle={toggleEditorSection}>
                  <div className="tournament-cost-field tournament-entry-row">
                    <label className="tournament-entry-label" htmlFor="rebuy-cost">Rebuy cost</label>
                    <CurrencyInput
                        id="rebuy-cost"
                        className="tournament-entry-input"
                        value={draft.rebuyCost}
                        disabled={saving}
                        onChange={(value) =>
                          setDraft((current) => ({
                            ...current,
                            rebuyCost: value,
                          }))
                        }
                      />
                    <label className="tournament-entry-label" htmlFor="rebuy-chipstack">Rebuy chips</label>
                    <input
                        id="rebuy-chipstack"
                        className="tournament-entry-input"
                        type="text"
                        min="0"
                        step="1"
                        value={draft.rebuyChipstack}
                        disabled={saving}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            rebuyChipstack: event.target.value,
                          }))
                        }
                      />
                    <label className="tournament-entry-label" htmlFor="rebuy-description">Description</label>
                    <textarea
                        id="rebuy-description"
                        className="tournament-entry-description"
                        rows="2"
                        value={draft.rebuyDescription}
                        disabled={saving}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            rebuyDescription: event.target.value,
                          }))
                        }
                      />
                  </div>
                  </EditorAccordionSection>
                  <EditorAccordionSection id="edit-entry-bounty" title="Bounty (leave cost empty if none)"
                    open={openEditorSection === "edit-entry-bounty"} onToggle={toggleEditorSection}>
                  <div className="tournament-cost-field">
                    <div className="tournament-entry-row tournament-bounty-primary-row">
                    <label className="tournament-entry-label" htmlFor="bounty-cost">Bounty cost</label>
                    <CurrencyInput
                        id="bounty-cost"
                        className="tournament-entry-input"
                        value={draft.bountyCost}
                        min="0"
                        disabled={saving}
                        onChange={(value) => setDraft((current) => ({
                          ...current, bountyCost: value,
                        }))}
                      />
                    <label className="tournament-entry-label" htmlFor="bounty-mandatory">Mandatory</label>
                    <span className="tournament-entry-input">
                      <input
                        id="bounty-mandatory"
                        type="checkbox"
                        checked={draft.bountyMandatory}
                        disabled={saving}
                        onChange={(event) => setDraft((current) => ({
                          ...current, bountyMandatory: event.target.checked,
                        }))}
                      />
                    </span>
                    <label className="tournament-entry-label" htmlFor="bounty-type">Bounty type</label>
                    <select
                        id="bounty-type"
                        className="tournament-entry-input"
                        value={draft.mysteryBountyEnabled
                          ? `mystery:${draft.mysteryBountyTrigger}`
                          : "standard"}
                        disabled={saving}
                        onChange={(event) => {
                          const [kind, trigger] = event.target.value.split(":");
                          const mystery = kind === "mystery";
                          setDraft((current) => ({
                            ...current,
                            mysteryBountyEnabled: mystery,
                            mysteryBountyTrigger: trigger ?? current.mysteryBountyTrigger,
                            mysteryBountySkew:
                              mystery &&
                              Number(current.mysteryBountySkew) === 0 &&
                              current.mysteryBountySkew !== ""
                                ? "0.1"
                                : current.mysteryBountySkew,
                          }));
                        }}
                      >
                        <option value="standard">Standard</option>
                        <option value="mystery:level">Mystery - Triggers at end of level</option>
                        <option value="mystery:players">Mystery - Triggers at remaining player count</option>
                        <option value="mystery:inMoney">Mystery - Triggers at bubble burst</option>
                    </select>
                    </div>
                    {draft.mysteryBountyEnabled && (
                      <div className="tournament-mystery-bounty-fields">
                        {draft.mysteryBountyTrigger === "players" ? (
                          <label className="form-field">
                            Number of players
                            <input type="number" min="1" max="4294967295" step="1"
                              value={draft.mysteryBountyPlayers}
                              disabled={saving}
                              onChange={(event) => setDraft((current) => ({
                                ...current, mysteryBountyPlayers: event.target.value,
                              }))}
                            />
                          </label>
                        ) : draft.mysteryBountyTrigger === "level" && (
                          <label className="form-field">
                            Level number
                            <input type="number" min="1"
                              max={draft.levels.filter((level) => !level.isBreak).length}
                              step="1" required
                              value={draft.mysteryBountyLevel}
                              disabled={saving}
                              onChange={(event) => setDraft((current) => ({
                                ...current, mysteryBountyLevel: event.target.value,
                              }))}
                            />
                          </label>
                        )}
                        <label className="form-field">
                          Minimum bounty
                          <input type="number" min="0" max={Number.MAX_SAFE_INTEGER} step="1" required
                            title="If needed when the mystery bounty is triggered, the program will temporarily override this minimum to calculate valid payouts without changing this saved value."
                            value={draft.mysteryBountyMin}
                            disabled={saving}
                            onChange={(event) => setDraft((current) => ({
                              ...current, mysteryBountyMin: event.target.value,
                            }))}
                          />
                        </label>
                        <label className="form-field">
                          Maximum bounty
                          <input type="number" min="0" max={Number.MAX_SAFE_INTEGER} step="1" required
                            title="If needed when the mystery bounty is triggered, the program will temporarily override this maximum to calculate valid payouts without changing this saved value."
                            value={draft.mysteryBountyMax}
                            disabled={saving}
                            onChange={(event) => setDraft((current) => ({
                              ...current, mysteryBountyMax: event.target.value,
                            }))}
                          />
                        </label>
                        <label className="form-field" title={MYSTERY_BOUNTY_SKEW_DESCRIPTION}>
                          Skew
                          <input type="number" min="0.1" max="4" step="0.1" required
                            title={`${MYSTERY_BOUNTY_SKEW_DESCRIPTION} If needed at trigger time, the program will temporarily override the skew to calculate valid payouts without changing this saved value.`}
                            value={draft.mysteryBountySkew}
                            disabled={saving || !draft.bountiesEnabled}
                            onChange={(event) => setDraft((current) => ({
                              ...current, mysteryBountySkew: event.target.value,
                            }))}
                            onBlur={(event) => {
                              if (event.target.value !== "" && event.target.validity.valid) {
                                setDraft((current) => ({
                                  ...current,
                                  mysteryBountySkew: Number(event.target.value).toFixed(1),
                                }));
                              }
                            }}
                          />
                        </label>
                        {mysteryBountyPlan && <p className="mystery-bounty-plan" role="status">
                          At the trigger, {mysteryBountyPlan.payoutCount} mystery bounties will be paid.
                          {" "}These constraints support between {mysteryBountyPlan.minimumEntries} and{" "}
                          {mysteryBountyPlan.maximumEntries} bounty entries.
                          {mysteryBountyPlan.maximumEntries < mysteryBountyPlan.minimumEntries &&
                            " The current constraints are impossible; lower the minimum, raise the maximum, or change the bounty cost."}
                        </p>}
                      </div>
                    )}
                  </div>
                  </EditorAccordionSection>
                </div>
                <EditorAccordionSection id="edit-entry-payout" title="Payouts (can be over-ridden in tournament director's screen)"
                  open={openEditorSection === "edit-entry-payout"} onToggle={toggleEditorSection}>
                  <div className="tournament-payout-row">
                    <label className="tournament-entry-label" htmlFor="payout-percent">Percent paid</label>
                    <input
                        id="payout-percent"
                        className="tournament-entry-input"
                        type="number"
                        min="0"
                        max="100"
                        step="any"
                        value={draft.percentPaid ?? DEFAULT_PERCENT_PAID}
                        disabled={saving}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            percentPaid: event.target.value,
                          }))
                        }
                      />
                    <label className="tournament-entry-label" htmlFor="payout-model">Payout model</label>
                    <select
                        id="payout-model"
                        className="tournament-entry-wide"
                        value={draft.payoutModel ?? DEFAULT_PAYOUT_MODEL}
                        disabled={saving}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            payoutModel: event.target.value,
                          }))
                        }
                      >
                        {PAYOUT_MODELS.map((model) => (
                          <option key={model} value={model}>
                            {model}
                          </option>
                        ))}
                    </select>
                  </div>
                </EditorAccordionSection>

                <EditorAccordionSection id="edit-entry-chips" title="Chips"
                  open={openEditorSection === "edit-entry-chips"} onToggle={toggleEditorSection}>
                <div className="levels-heading">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      setDraft((current) => ({
                        ...current,
                        chips: [
                          ...current.chips,
                          {
                            color: "#ffffff",
                            denomination: "",
                            edgeSpotQuantity: DEFAULT_EDGE_SPOT_QUANTITY,
                            availableQuantity: "",
                            quantityPerPlayer: "",
                          },
                        ],
                      }))
                    }
                  >
                    Add chip
                  </button>
                </div>
                {draft.chips.length > 0 ? (
                  <div className="tournament-chip-table-wrapper">
                    <table className="tournament-chip-table tournament-chip-editor-table">
                      <thead>
                        <tr>
                          <th className="numeric-column" scope="col">Denom.</th>
                          <th scope="col">Preview</th>
                          <th scope="col">Color</th>
                          <th scope="col">Text Color</th>
                          <th scope="col">Edge Spot Color</th>
                          <th scope="col">Edge Spot Quantity</th>
                          <th className="numeric-column" scope="col">Qty. per Buyin</th>
                          <th className="numeric-column" scope="col">Stack per Buyin</th>
                          <th className="numeric-column" scope="col">Total Available</th>
                          <th className="numeric-column" scope="col">Players Supported</th>
                          <th scope="col">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {draft.chips.map((chip, index) => (
                          <tr key={index}>
                            <td>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={chip.denomination}
                                disabled={saving}
                                aria-label={`Chip ${index + 1} denomination`}
                                onChange={(event) =>
                                  setDraft((current) => ({
                                    ...current,
                                    chips: current.chips.map((item, chipIndex) =>
                                      chipIndex === index
                                        ? { ...item, denomination: event.target.value }
                                        : item,
                                    ),
                                  }))
                                }
                                required
                              />
                            </td>
                            <td className="tournament-chip-preview-cell">
                              <div
                                className="tournament-chip-preview"
                                style={{
                                  "--chip-color": chip.color,
                                  "--chip-edge-spot-color": chip.edgeSpotColor ?? "#ffffff",
                                  "--chip-text-color": chip.textColor ?? "#ffffff",
                                  "--chip-edge-spot-quantity": normalizeEdgeSpotQuantity(chip.edgeSpotQuantity),
                                }}
                                role="img"
                                aria-label={`Preview of ${formatChipNumber(chip.denomination)} chip`}
                              >{formatChipDenomination(chip.denomination)}</div>
                            </td>
                            <td>
                              <ColorChoice
                                label={`Chip ${index + 1} color`}
                                value={chip.color}
                                disabled={saving}
                                onChange={(color) =>
                                  setDraft((current) => ({
                                    ...current,
                                    chips: current.chips.map((item, chipIndex) =>
                                      chipIndex === index
                                        ? { ...item, color }
                                        : item,
                                    ),
                                  }))
                                }
                              />
                            </td>
                            <td>
                              <ColorChoice
                                label={`Chip ${index + 1} text color`}
                                value={chip.textColor}
                                disabled={saving}
                                onChange={(textColor) =>
                                  setDraft((current) => ({
                                    ...current,
                                    chips: current.chips.map((item, chipIndex) =>
                                      chipIndex === index
                                        ? { ...item, textColor }
                                        : item,
                                    ),
                                  }))
                                }
                              />
                            </td>
                            <td>
                              <ColorChoice
                                label={`Chip ${index + 1} edge spot color`}
                                value={chip.edgeSpotColor}
                                disabled={saving}
                                onChange={(edgeSpotColor) =>
                                  setDraft((current) => ({
                                    ...current,
                                    chips: current.chips.map((item, chipIndex) =>
                                      chipIndex === index
                                        ? { ...item, edgeSpotColor }
                                        : item,
                                    ),
                                  }))
                                }
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                min={MIN_EDGE_SPOT_QUANTITY}
                                max={MAX_EDGE_SPOT_QUANTITY}
                                step="1"
                                value={chip.edgeSpotQuantity}
                                disabled={saving}
                                aria-label={`Chip ${index + 1} edge spot quantity`}
                                onChange={(event) =>
                                  setDraft((current) => ({
                                    ...current,
                                    chips: current.chips.map((item, chipIndex) =>
                                      chipIndex === index
                                        ? {
                                            ...item,
                                            edgeSpotQuantity: event.target.value,
                                          }
                                        : item,
                                    ),
                                  }))
                                }
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                min="0"
                                step="1"
                                value={chip.quantityPerPlayer}
                                disabled={saving}
                                aria-label={`Chip ${index + 1} quantity per player`}
                                onChange={(event) =>
                                  setDraft((current) => ({
                                    ...current,
                                    chips: current.chips.map((item, chipIndex) =>
                                      chipIndex === index
                                        ? {
                                            ...item,
                                            quantityPerPlayer: event.target.value,
                                          }
                                        : item,
                                    ),
                                  }))
                                }
                              />
                            </td>
                            <td>
                              <output className="chip-stack-value">
                                {chip.quantityPerPlayer === ""
                                  ? "Not set"
                                  : (
                                      Number(chip.denomination || 0) *
                                      Number(chip.quantityPerPlayer)
                                    ).toLocaleString()}
                              </output>
                            </td>
                            <td>
                              <input
                                type="number"
                                min="0"
                                step="1"
                                value={chip.availableQuantity}
                                disabled={saving}
                                aria-label={`Chip ${index + 1} available quantity`}
                                onChange={(event) =>
                                  setDraft((current) => ({
                                    ...current,
                                    chips: current.chips.map((item, chipIndex) =>
                                      chipIndex === index
                                        ? {
                                            ...item,
                                            availableQuantity: event.target.value,
                                          }
                                        : item,
                                    ),
                                  }))
                                }
                              />
                            </td>
                            <td>
                              <output className="chip-stack-value chip-supported-value">
                                {getChipSupportedPlayers(chip) == null
                                  ? "∞"
                                  : formatChipNumber(
                                      getChipSupportedPlayers(chip),
                                    )}
                              </output>
                            </td>
                            <td>
                              <button
                                className="danger-button"
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  setDraft((current) => ({
                                    ...current,
                                    chips: current.chips.filter(
                                      (_, chipIndex) => chipIndex !== index,
                                    ),
                                  }))
                                }
                                aria-label={`Remove chip ${index + 1}`}
                              >
                                Remove
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <th colSpan="7" scope="row">Totals</th>
                          <td className="numeric-column">
                            <output className="chip-stack-value chip-stack-total">
                              {chipStackMatchesStarting(
                                draft.chips,
                                draft.startingChipstack,
                              ) && (
                                  <span
                                    className="chip-stack-match"
                                    role="img"
                                    aria-label="Per-player chipstack matches starting chipstack"
                                    title="Per-player chipstack matches starting chipstack"
                                  >
                                    ✓
                                  </span>
                                )}
                              {formatChipStackTotal(draft.chips)}
                            </output>
                          </td>
                          <td />
                          <td className="numeric-column">
                            <output className="chip-stack-value chip-supported-value">
                              {getMaxChipSupportedPlayers(draft.chips) == null
                                ? "∞"
                                : formatChipNumber(
                                    getMaxChipSupportedPlayers(draft.chips),
                                  )}
                            </output>
                          </td>
                          <td />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                ) : (
                  <p className="empty-state">No chips defined.</p>
                )}
                </EditorAccordionSection>
                <EditorAccordionSection id="edit-entry-levels" title="Blinds schedule"
                  open={openEditorSection === "edit-entry-levels"} onToggle={toggleEditorSection}>
                <div className="tournament-level-table-wrapper">
                  <table className="tournament-level-table tournament-level-editor-table">
                    <thead>
                      <tr>
                        <th scope="col">Level</th>
                        <th className="numeric-column" scope="col">
                          <button
                            className="level-duration-bulk-button"
                            type="button"
                            disabled={saving || !draft.levels.some((level) => !level.isBreak)}
                            onClick={() => {
                              setLevelDuration("");
                              levelDurationDialogRef.current.showModal();
                            }}
                          >Change all</button>
                          Duration (min)
                        </th>
                        <th className="numeric-column" scope="col">
                          Small Blind
                        </th>
                        <th className="numeric-column" scope="col">
                          Big Blind
                        </th>
                        <th className="numeric-column" scope="col">Ante</th>
                        <th scope="col">Color up</th>
                        <th scope="col">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {draft.levels.map((level, index) => {
                        const warning = [
                          hasSmallLevelChange(draft.levels, index) && SMALL_LEVEL_CHANGE_WARNING,
                          hasLargeLevelChange(draft.levels, index) && LARGE_LEVEL_CHANGE_WARNING,
                        ].filter(Boolean).join(" ") || undefined;
                        return <tr key={index} className={warning ? "level-change-warning" : undefined}>
                          <th scope="row" title={warning}>
                            {level.isBreak
                              ? "Break"
                              : draft.levels
                                  .slice(0, index + 1)
                                  .filter((item) => !item.isBreak).length}
                          </th>
                          <td title={warning}>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={level.duration ?? ""}
                              disabled={saving}
                              aria-description={warning}
                              aria-label={`${
                                level.isBreak
                                  ? "Break"
                                  : `Level ${draft.levels
                                      .slice(0, index + 1)
                                      .filter((item) => !item.isBreak).length}`
                              } duration in minutes`}
                              onChange={(event) =>
                                updateLevel(index, "duration", event.target.value)
                              }
                            />
                          </td>
                          <td title={warning}>
                            {!level.isBreak && (
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={level.smallBlind ?? ""}
                                disabled={saving}
                                aria-description={warning}
                                aria-label={`Level ${draft.levels
                                  .slice(0, index + 1)
                                  .filter((item) => !item.isBreak).length} Small Blind`}
                                onChange={(event) =>
                                  updateLevel(
                                    index,
                                    "smallBlind",
                                    event.target.value,
                                  )
                                }
                              />
                            )}
                          </td>
                          <td title={warning}>
                            {!level.isBreak && (
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={level.bigBlind ?? ""}
                                disabled={saving}
                                aria-description={warning}
                                aria-label={`Level ${draft.levels
                                  .slice(0, index + 1)
                                  .filter((item) => !item.isBreak).length} Big Blind`}
                                onChange={(event) =>
                                  updateLevel(
                                    index,
                                    "bigBlind",
                                    event.target.value,
                                  )
                                }
                              />
                            )}
                          </td>
                          <td title={warning}>
                            {!level.isBreak && (
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={level.ante ?? ""}
                                disabled={saving}
                                aria-description={warning}
                                aria-label={`Level ${draft.levels
                                  .slice(0, index + 1)
                                  .filter((item) => !item.isBreak).length} ante`}
                                onChange={(event) =>
                                  updateLevel(index, "ante", event.target.value)
                                }
                              />
                            )}
                          </td>
                          <td className="tournament-level-color-up">
                            {(colorUpsByLevel.get(index) ?? []).map((chip, chipIndex) =>
                              <div
                                key={`${chip.color}-${chipIndex}`}
                                className="tournament-chip-preview"
                                style={{
                                  "--chip-color": chip.color,
                                  "--chip-edge-spot-color": chip.edgeSpotColor ?? "#ffffff",
                                  "--chip-text-color": chip.textColor ?? "#ffffff",
                                  "--chip-edge-spot-quantity": normalizeEdgeSpotQuantity(chip.edgeSpotQuantity),
                                }}
                                title={`Color up ${formatChipDenomination(chip.denomination)} chips`}
                                aria-label={`Color up ${formatChipDenomination(chip.denomination)} chips`}
                              >{formatChipDenomination(chip.denomination)}</div>
                            )}
                          </td>
                          <td title={warning}>
                            <div className="level-action-buttons">
                              <button
                                className="danger-button"
                                type="button"
                                disabled={saving || draft.levels.length === 1}
                                onClick={() =>
                                  setDraft((current) => ({
                                    ...current,
                                    levels: current.levels.filter(
                                      (_, levelIndex) => levelIndex !== index,
                                    ),
                                  }))
                                }
                                aria-label={`Remove ${
                                  level.isBreak
                                    ? "break"
                                    : `level ${draft.levels
                                        .slice(0, index + 1)
                                        .filter((item) => !item.isBreak).length}`
                                }`}
                              >
                                Remove
                              </button>
                              {!level.isBreak && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() =>
                                    setDraft((current) => ({
                                      ...current,
                                      levels: [
                                        ...current.levels.slice(0, index),
                                        {
                                          duration: "",
                                          smallBlind: 0,
                                          bigBlind: 0,
                                          ante: 0,
                                          isBreak: true,
                                        },
                                        ...current.levels.slice(index),
                                      ],
                                    }))
                                  }
                                  aria-label={`Insert break before level ${draft.levels
                                    .slice(0, index + 1)
                                    .filter((item) => !item.isBreak).length}`}
                                >
                                  Insert break before
                                </button>
                              )}
                              {/* {!level.isBreak &&
                                index < draft.levels.length - 1 &&
                                !draft.levels[index + 1].isBreak && (
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() =>
                                      setDraft((current) => ({
                                        ...current,
                                        levels: [
                                          ...current.levels.slice(0, index + 1),
                                          {
                                            duration: "",
                                            smallBlind: 0,
                                            bigBlind: 0,
                                            ante: 0,
                                            isBreak: true,
                                          },
                                          ...current.levels.slice(index + 1),
                                        ],
                                      }))
                                    }
                                    aria-label={`Insert break after level ${draft.levels
                                      .slice(0, index + 1)
                                      .filter((item) => !item.isBreak).length}`}
                                  >
                                    Break after
                                  </button>
                                )} */}
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => insertLevelBefore(index)}
                                  aria-label={`Insert level before ${
                                    level.isBreak
                                      ? `break ${draft.levels
                                          .slice(0, index + 1)
                                          .filter((item) => item.isBreak).length}`
                                      : `level ${draft.levels
                                          .slice(0, index + 1)
                                          .filter((item) => !item.isBreak).length}`
                                  }`}
                                  title="Insert a level using the curated blind values"
                                >
                                  Insert level before
                                </button>
                              {!level.isBreak && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => insertLevelAfter(index)}
                                  aria-label={`Insert level after level ${draft.levels
                                    .slice(0, index + 1)
                                    .filter((item) => !item.isBreak).length}`}
                                >
                                  Insert level after
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>;
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="tournament-level-statistics">
                  <label className="form-field">
                    Structure Supports
                    <output
                      className="chip-stack-value"
                      title="Minimum buy-ins needed for chips in play to reach 10 times the final big blind, without rebuys or add-ons."
                    >
                      {structureSupportedPlayers === null
                        ? "Not set"
                        : `${wholeNumberFormat.format(structureSupportedPlayers)} ${structureSupportedPlayers === 1 ? "player" : "players"}`}
                    </output>
                  </label>
                  <label className="form-field">
                    Starting Stack in Multiples of First Big Blind
                    <output
                      className={`chip-stack-value starting-blind-multiple${stackWarning ? " starting-blind-multiple-warning" : ""}`}
                      title={stackWarning}
                      aria-description={stackWarning}
                    >
                      {startingBigBlindMultiple === null
                        ? "Not set"
                        : wholeNumberFormat.format(startingBigBlindMultiple)}
                    </output>
                  </label>
                  <label className="form-field">
                    Average Big Blind Growth per Level
                    <output className="chip-stack-value">
                      {levelStatistics.averageGrowth === null
                        ? "Not set"
                        : percentFormat.format(levelStatistics.averageGrowth)}
                    </output>
                  </label>
                  <label className="form-field">
                    Average Time per Level
                    <output className="chip-stack-value">
                      {levelStatistics.averageTime === null
                        ? "Not set"
                        : `${numberFormat.format(levelStatistics.averageTime)} min`}
                    </output>
                  </label>
                  <label className="form-field">
                    Aggressiveness
                    <output
                      className="chip-stack-value aggressiveness-value"
                      title="Average big blind growth divided by average level time."
                    >
                      {levelStatistics.aggressiveness === null
                        ? "Not set"
                        : `${wholeNumberFormat.format(levelStatistics.aggressiveness * 100)}% Big Blind Growth / Minute`}
                    </output>
                  </label>
                  <label className="form-field">
                    Aggressiveness Evaluation
                    <output className="chip-stack-value">
                      {getAggressivenessEvaluation(levelStatistics.aggressiveness) ?? "Not set"}
                    </output>
                  </label>
                </div>
                </EditorAccordionSection>

                <div className="tournament-form-actions">
                  {editingId && (
                    <button
                      className="danger-button"
                      type="button"
                      disabled={saving || isSaving}
                      data-skip-autosave
                      onClick={() => deleteTournament(editingId)}
                    >
                      Delete structure
                    </button>
                  )}
                  <div className="form-actions">
                    {autoSave ? (
                      <>
                        <span className="settings-save-status" role="status">
                          {isSaving ? "Saving changes…" : "Changes save when you leave a field."}
                        </span>
                        <button type="button" disabled={leaving} data-skip-autosave onClick={onDone}>
                          Done
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            setDraft(null);
                            setEditingId(null);
                          }}
                        >
                          Cancel
                        </button>
                        <button type="submit" disabled={saving}>
                          {saving ? "Saving…" : "Save structure"}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </form>
              <dialog
                ref={levelDurationDialogRef}
                className="level-duration-dialog"
                aria-labelledby="level-duration-dialog-heading"
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    levelDurationDialogRef.current.close();
                  }
                }}
              >
                <form onSubmit={applyLevelDuration}>
                  <h3 id="level-duration-dialog-heading">Change all Level Durations</h3>
                  <p>Set the duration for all blind levels. Breaks are not changed.</p>
                  <label className="form-field">
                    Duration (minutes)
                    <input
                      name="duration"
                      type="number"
                      min="0"
                      step="any"
                      value={levelDuration}
                      onChange={(event) => {
                        event.target.setCustomValidity("");
                        setLevelDuration(event.target.value);
                      }}
                      autoFocus
                      required
                    />
                  </label>
                  <div className="level-duration-dialog-actions">
                    <button type="button" onClick={() => levelDurationDialogRef.current.close()}>
                      Cancel
                    </button>
                    <button type="submit">Apply</button>
                  </div>
                </form>
              </dialog>
              </>
            )}
    </>
  );
}
