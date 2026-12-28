/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The labeled blocks of the animal editor form — who the animal is, how it is classified, its sale, loss and cull details, and its parents — split out so the modal reads as one page.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Presentational sections of `src/components/AnimalEditorModal.tsx`, moved unchanged: each takes the
 * values and setters the modal already holds, under the same names, so the JSX here is identical to
 * the block it replaced. No state, no storage access and no behavior lives in this file; the modal
 * keeps every `data-testid`, ARIA label and focus ref, and passes them through unchanged.
 */

import type { ReactNode, RefObject } from 'react';
import { AlertCircle, AlertTriangle, ShieldAlert } from 'lucide-react';
import type {
  AnimalWithdrawalEvaluation,
  CageAssignmentCapacityWarning,
  WithdrawalDispositionWarning,
} from '../../domain/alerts';
import {
  ANIMAL_STATUSES,
  Animal,
  AnimalStatus,
  BiologicalSex,
  CullKind,
  OWNERSHIP_TYPES,
  SpeciesProfile,
  formatReadableDate,
  formatSexForSpecies,
  getSpeciesIdentifierLabels,
  getSpeciesParentLabels,
  normalizeOwnershipType,
  todayDateIso,
} from '../../domain/models';
import type { calculatePairingCoi } from '../../domain/pedigreeCalculator';
import { getPedigreeCompletenessSummary } from '../../domain/pedigreeCalculator';
import { ParentPicker } from '../SearchableParentPicker';
import { SampleParentWarning, isSampleParentId } from '../SampleParentWarning';
import { ModuleOwned } from '../ModuleOwned';
import { RecordField } from '../RecordField';
import { BASIC_GRID_CLASS, CARD_BODY_CLASS, CHECKBOX_CLASS, FIELD_ERROR_CLASS, FIELD_HINT_BLOCK_CLASS, FIELD_INPUT_CLASS, FIELD_INPUT_MONO_CLASS, FIELD_LABEL_CLASS, INK_XS_SEMIBOLD_CLASS, MUTED_TEXT_XS_MEDIUM_CLASS, ROW_BETWEEN_CLASS, SECTION_DIVIDER_CLASS, TEXT_INK_CLASS, WARNING_BOX_CLASS } from '../animalEditor/animalEditorClasses';

type IdLabels = ReturnType<typeof getSpeciesIdentifierLabels>;
type OwnershipType = ReturnType<typeof normalizeOwnershipType>;
type CoiProjection = ReturnType<typeof calculatePairingCoi>;

const EDITOR_ALERT_ICON_CLASS = 'w-4 h-4 text-[var(--workspace-terracotta)] shrink-0 mt-0.5';
const EDITOR_MUTED_HINT_CLASS = FIELD_HINT_BLOCK_CLASS;
const EDITOR_INPUT40_MONO_CLASS = 'w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-sm font-mono';
const EDITOR_INPUT40_CLASS = 'w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-sm';
const EDITOR_INPUT38_CLASS = 'w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-sm';
const EDITOR_SEGMENT_GROUP_CLASS = 'grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)]';
const EDITOR_SECTION_CARD_CLASS = CARD_BODY_CLASS;
const EDITOR_CHECK_ACCENT_CLASS = 'mt-0.5 min-w-11 min-h-11 rounded border-[var(--workspace-border)] accent-[var(--workspace-terracotta)]';
const EDITOR_CHECK_SAGE_CLASS = CHECKBOX_CLASS;
const EDITOR_ACTIVE_FILL_CLASS = 'bg-[var(--workspace-accent-fill)] text-[var(--workspace-accent-on-fill)]';
const EDITOR_ERROR_TEXT_CLASS = 'text-[11px] text-[var(--workspace-terracotta)] font-medium mt-1';
const EDITOR_CARD_TITLE_CLASS = INK_XS_SEMIBOLD_CLASS;
const EDITOR_CHECK_ROW_CLASS = 'flex items-start gap-2.5 cursor-pointer';
const EDITOR_CANVAS_FRAME_CLASS = 'bg-[var(--workspace-canvas)] border-[var(--workspace-border)]';
const EDITOR_FORM_GRID_4_CLASS = 'grid grid-cols-1 sm:grid-cols-2 gap-4';
const EDITOR_FORM_GRID_3_CLASS = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
const EDITOR_FORM_GRID_3COL_CLASS = 'grid grid-cols-1 sm:grid-cols-3 gap-3';

export function AnimalEditorRemoteUpdateBanner({
  initialAnimal,
  applyLatestRemoteAnimalToForm,
}: {
  initialAnimal: Animal;
  applyLatestRemoteAnimalToForm: (animal: Animal) => void;
}) {
  return (
            <div
              role="status"
              className="p-3 rounded-xl bg-[var(--workspace-terracotta-tint)]/75 border border-[var(--workspace-terracotta)]/70 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle
                  className={EDITOR_ALERT_ICON_CLASS}
                  aria-hidden="true"
                />
                <span>
                  Another tab saved newer changes to <strong>{initialAnimal.name}</strong> while
                  this editor was open. Disjoint edits will merge automatically on save.
                </span>
              </div>
              <button
                type="button"
                onClick={() => applyLatestRemoteAnimalToForm(initialAnimal)}
                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-[11px] font-semibold hover:bg-[var(--workspace-subtle)] shrink-0"
              >
                Load Latest From Other Tab
              </button>
            </div>
  );
}

export function AnimalEditorIdentityFields({
  baseId,
  name,
  setName,
  nameInputRef,
  idLabels,
  tattoo,
  setTattoo,
  setSubmitGuardError,
  nameError,
  onTattooChange,
  tattooHelper,
}: {
  baseId: string;
  name: string;
  setName: (value: string) => void;
  nameInputRef: RefObject<HTMLInputElement | null>;
  idLabels: IdLabels;
  tattoo: string;
  setTattoo: (value: string) => void;
  setSubmitGuardError: (value: string | null) => void;
  /** Refusal for the identity fields, rendered under the Name field and read by a screen reader. */
  nameError?: string | null;
  /** Re-arms the duplicate-tattoo warning when the number changes. */
  onTattooChange?: () => void;
  /** Optional inline helper below the tattoo input (e.g. sequential ID chip for new animals). */
  tattooHelper?: ReactNode;
}) {
  return (
          <div className={BASIC_GRID_CLASS}>
            <RecordField
              className="sm:col-span-2"
              htmlFor={`${baseId}-name`}
              labelClassName={FIELD_LABEL_CLASS}
              label={<>Animal Name *</>}
            >
              <input
                id={`${baseId}-name`}
                ref={nameInputRef}
                type="text"
                required
                placeholder="e.g. Copper Creek Ruby Rose"
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={nameError ? true : undefined}
                aria-describedby={nameError ? `${baseId}-name-error` : undefined}
                className={FIELD_INPUT_CLASS}
              />
              {nameError && (
                <p
                  id={`${baseId}-name-error`}
                  role="alert"
                  className={FIELD_ERROR_CLASS}
                >
                  {nameError}
                </p>
              )}
            </RecordField>

            <RecordField
              htmlFor={`${baseId}-tattoo`}
              labelClassName={FIELD_LABEL_CLASS}
              label={<>{idLabels.fieldLabel}</>}
            >
              <input
                id={`${baseId}-tattoo`}
                type="text"
                placeholder={idLabels.placeholder}
                value={tattoo}
                onChange={(e) => {
                  setTattoo(e.target.value);
                  setSubmitGuardError(null);
                  onTattooChange?.();
                }}
                className={FIELD_INPUT_MONO_CLASS}
              />
              {tattooHelper}
            </RecordField>
          </div>
  );
}

export function AnimalEditorDuplicateNote({
  tattoo,
  allSameSpeciesTattooPeers,
  speciesProfile,
}: {
  tattoo: string;
  allSameSpeciesTattooPeers: Animal[];
  speciesProfile: SpeciesProfile;
}) {
  return (
            <div className="p-2.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-terracotta)]/50 text-xs text-[var(--workspace-muted)] flex items-start gap-2">
              <AlertTriangle
                className={EDITOR_ALERT_ICON_CLASS}
                aria-hidden="true"
              />
              <span>
                Note: <span className="font-mono text-[var(--workspace-ink)]">{tattoo.trim()}</span> also
                appears on {allSameSpeciesTattooPeers.length} other {speciesProfile.name.toLowerCase()}{' '}
                record(s):{' '}
                {allSameSpeciesTattooPeers
                  .slice(0, 3)
                  .map((p) => `${p.name} (${formatSexForSpecies(p.sex, speciesProfile)})`)
                  .join(', ')}
                .
              </span>
            </div>
  );
}

/** The only statuses a finished hard cull may keep: the animal cannot return to breeding. */
const ARCHIVED_FINAL_STATUSES: AnimalStatus[] = ['Archived', 'Deceased'];

export function AnimalEditorSexAndStatusFields({
  baseId,
  sex,
  setSex,
  forcedSex,
  speciesProfile,
  sexChangeMismatchError,
  setSubmitGuardError,
  status,
  setStatus,
  breedingStatusesLocked = false,
  setArchived,
  setForSale,
  setPendingWithdrawalWarning,
  setPendingCapacityWarning,
  soldDateIso,
  setSoldDateIso,
  deceasedDateIso,
  setDeceasedDateIso,
}: {
  baseId: string;
  sex: BiologicalSex;
  setSex: (value: BiologicalSex) => void;
  forcedSex: BiologicalSex | undefined;
  speciesProfile: SpeciesProfile;
  sexChangeMismatchError: string | null;
  setSubmitGuardError: (value: string | null) => void;
  status: AnimalStatus;
  setStatus: (value: AnimalStatus) => void;
  /** A finished hard cull is done: no breeding status can be picked for it again. */
  breedingStatusesLocked?: boolean;
  setArchived: (value: boolean) => void;
  setForSale: (value: boolean) => void;
  setPendingWithdrawalWarning: (value: WithdrawalDispositionWarning | null) => void;
  setPendingCapacityWarning: (value: CageAssignmentCapacityWarning | null) => void;
  soldDateIso: string;
  setSoldDateIso: (value: string) => void;
  deceasedDateIso: string;
  setDeceasedDateIso: (value: string) => void;
}) {
  return (
          <div className={EDITOR_FORM_GRID_4_CLASS}>
            <div>
              {/* The visible label is the group's name, not a second copy of it: a group with its own
                  aria-label and a label above it says "Sex" twice to a screen reader. */}
              <span
                id={`${baseId}-sex-label`}
                className={FIELD_LABEL_CLASS}
              >
                Sex{forcedSex ? ` (Locked to ${forcedSex} for pedigree slot)` : ''}
              </span>
              <div
                role="group"
                aria-labelledby={`${baseId}-sex-label`}
                aria-describedby={sexChangeMismatchError ? `${baseId}-sex-error` : undefined}
                className={EDITOR_SEGMENT_GROUP_CLASS}
              >
                {(
                  [
                    ['Male', speciesProfile.maleLabel],
                    ['Female', speciesProfile.femaleLabel],
                    ['Unknown', 'Unknown'],
                  ] as const
                ).map(([val, label]) => {
                  const lockedOut = Boolean(forcedSex && forcedSex !== val);
                  return (
                    <button
                      key={val}
                      type="button"
                      disabled={lockedOut}
                      aria-pressed={sex === val}
                      onClick={() => {
                        setSex(val);
                        setSubmitGuardError(null);
                      }}
                      className={`min-h-11 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                        sex === val
                          ? EDITOR_ACTIVE_FILL_CLASS
                          : lockedOut
                          ? 'opacity-40 cursor-not-allowed'
                          : 'hover:bg-[var(--workspace-subtle)]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {sexChangeMismatchError && (
                <p
                  id={`${baseId}-sex-error`}
                  role="alert"
                  className="text-[11px] text-[var(--workspace-danger)] font-medium mt-1"
                >
                  {sexChangeMismatchError}
                </p>
              )}
            </div>

            <RecordField
              htmlFor={`${baseId}-status`}
              labelClassName={FIELD_LABEL_CLASS}
              label={<>Herd Status</>}
            >
              <select
                id={`${baseId}-status`}
                value={status}
                onChange={(e) => {
                  const next = e.target.value as AnimalStatus;
                  setStatus(next);
                  setPendingWithdrawalWarning(null);
                  setPendingCapacityWarning(null);
                  if (next === 'Deceased' || next === 'Sold' || next === 'Archived') {
                    setArchived(true);
                    setForSale(false);
                  }
                  if (next === 'Sold' && !soldDateIso) {
                    setSoldDateIso(todayDateIso());
                  }
                  if (next === 'Deceased' && !deceasedDateIso) {
                    setDeceasedDateIso(todayDateIso());
                  }
                }}
                className="w-full min-h-11 px-3 py-2 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-sm"
              >
                {(breedingStatusesLocked ? ARCHIVED_FINAL_STATUSES : ANIMAL_STATUSES).map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-[var(--workspace-muted)]">
                Age is computed from Birth Date when set; Kit/Junior here apply only without one.
              </p>
            </RecordField>
          </div>
  );
}

export function AnimalEditorOwnershipFields({
  baseId,
  ownershipType,
  setOwnershipType,
  purchaseCostInput,
  setPurchaseCostInput,
  resolvedCurrency,
}: {
  baseId: string;
  ownershipType: OwnershipType;
  setOwnershipType: (value: OwnershipType) => void;
  purchaseCostInput: string;
  setPurchaseCostInput: (value: string) => void;
  resolvedCurrency: string;
}) {
  return (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div className="sm:col-span-2">
              <span
                id={`${baseId}-ownership-label`}
                className={FIELD_LABEL_CLASS}
              >
                Ownership Classification
              </span>
              <div
                role="group"
                aria-labelledby={`${baseId}-ownership-label`}
                className={EDITOR_SEGMENT_GROUP_CLASS}
              >
                {OWNERSHIP_TYPES.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={ownershipType === opt.value}
                    onClick={() => setOwnershipType(opt.value)}
                    className={`min-h-11 px-2 py-1 rounded-md text-xs font-medium transition-colors truncate ${
                      ownershipType === opt.value
                        ? EDITOR_ACTIVE_FILL_CLASS
                        : 'hover:bg-[var(--workspace-subtle)]'
                    }`}
                  >
                    {opt.value === 'Owned'
                      ? 'Owned'
                      : opt.value === 'Reference'
                      ? 'Reference'
                      : 'Outside'}
                  </button>
                ))}
              </div>
            </div>

            {/* The acquisition cost belongs to Economics, which is hidden today. A hidden module
                must not keep collecting: the input disappears, and the value the animal already
                holds is carried through untouched because the form starts from that value. */}
            <ModuleOwned moduleId="economics" label="Acquisition Cost">
              <RecordField
                htmlFor={`${baseId}-purchase-cost`}
                labelClassName={FIELD_LABEL_CLASS}
                label={<>Acquisition Cost ({resolvedCurrency}, opt.)</>}
              >
                <input
                  id={`${baseId}-purchase-cost`}
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={purchaseCostInput}
                  onChange={(e) => setPurchaseCostInput(e.target.value)}
                  className="w-full min-h-11 px-3 py-2 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-sm font-mono tabular-nums"
                />
              </RecordField>
            </ModuleOwned>
          </div>
  );
}

export function AnimalEditorSaleDetails({
  baseId,
  soldDateIso,
  setSoldDateIso,
  resolvedCurrency,
  salePriceInput,
  setSalePriceInput,
  buyerName,
  setBuyerName,
}: {
  baseId: string;
  soldDateIso: string;
  setSoldDateIso: (value: string) => void;
  resolvedCurrency: string;
  salePriceInput: string;
  setSalePriceInput: (value: string) => void;
  buyerName: string;
  setBuyerName: (value: string) => void;
}) {
  return (
            <div className={EDITOR_SECTION_CARD_CLASS}>
              <div className={EDITOR_CARD_TITLE_CLASS}>Sold Stock Details</div>
              <div className={EDITOR_FORM_GRID_3COL_CLASS}>
                <RecordField
                  htmlFor={`${baseId}-sold-date`}
                  labelClassName={FIELD_LABEL_CLASS}
                  label={<>Sold Date</>}
                >
                  <input
                    id={`${baseId}-sold-date`}
                    type="date"
                    value={soldDateIso}
                    onChange={(e) => setSoldDateIso(e.target.value)}
                    className={EDITOR_INPUT40_MONO_CLASS}
                  />
                </RecordField>
                <RecordField
                  htmlFor={`${baseId}-sale-price`}
                  labelClassName={FIELD_LABEL_CLASS}
                  label={<>Sale Price ({resolvedCurrency})</>}
                >
                  <input
                    id={`${baseId}-sale-price`}
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={salePriceInput}
                    onChange={(e) => setSalePriceInput(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-sm font-mono tabular-nums"
                  />
                </RecordField>
                <RecordField
                  htmlFor={`${baseId}-buyer-name`}
                  labelClassName={FIELD_LABEL_CLASS}
                  label={<>Buyer Name</>}
                >
                  <input
                    id={`${baseId}-buyer-name`}
                    type="text"
                    placeholder="Buyer / Farm name"
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    className={EDITOR_INPUT40_CLASS}
                  />
                </RecordField>
              </div>
            </div>
  );
}

export function AnimalEditorLossDetails({
  baseId,
  deceasedDateIso,
  setDeceasedDateIso,
  deathCause,
  setDeathCause,
}: {
  baseId: string;
  deceasedDateIso: string;
  setDeceasedDateIso: (value: string) => void;
  deathCause: string;
  setDeathCause: (value: string) => void;
}) {
  return (
            <div className={EDITOR_SECTION_CARD_CLASS}>
              <div className={EDITOR_CARD_TITLE_CLASS}>
                Mortality / Loss Details
              </div>
              <div className={EDITOR_FORM_GRID_3_CLASS}>
                <RecordField
                  htmlFor={`${baseId}-deceased-date`}
                  labelClassName={FIELD_LABEL_CLASS}
                  label={<>Date Deceased</>}
                >
                  <input
                    id={`${baseId}-deceased-date`}
                    type="date"
                    value={deceasedDateIso}
                    onChange={(e) => setDeceasedDateIso(e.target.value)}
                    className={EDITOR_INPUT40_MONO_CLASS}
                  />
                </RecordField>
                <RecordField
                  htmlFor={`${baseId}-death-cause`}
                  labelClassName={FIELD_LABEL_CLASS}
                  label={<>Cause / Category</>}
                >
                  <input
                    id={`${baseId}-death-cause`}
                    type="text"
                    list="death-cause-suggestions"
                    placeholder="e.g. Illness or Predator"
                    value={deathCause}
                    onChange={(e) => setDeathCause(e.target.value)}
                    className={EDITOR_INPUT40_CLASS}
                  />
                  <datalist id="death-cause-suggestions">
                    <option value="Illness" />
                    <option value="Birth Complication" />
                    <option value="Predator" />
                    <option value="Injury" />
                    <option value="Heat / Weather Stress" />
                    <option value="Old Age" />
                    <option value="Unknown" />
                  </datalist>
                </RecordField>
              </div>
            </div>
  );
}

export function AnimalEditorVisibilityToggles({
  archived,
  setArchived,
  setForSale,
  setPendingCapacityWarning,
  needsAttention,
  setNeedsAttention,
  pedigreePending = false,
  setPedigreePending,
  pedigreeRequestedDate = '',
  setPedigreeRequestedDate,
  pedigreeRequestedDateError,
  baseId = 'animal-editor',
  idLabels,
}: {
  archived: boolean;
  setArchived: (value: boolean) => void;
  setForSale: (value: boolean) => void;
  setPendingCapacityWarning: (value: CageAssignmentCapacityWarning | null) => void;
  needsAttention: boolean;
  setNeedsAttention: (value: boolean) => void;
  pedigreePending?: boolean;
  setPedigreePending?: (value: boolean) => void;
  pedigreeRequestedDate?: string;
  setPedigreeRequestedDate?: (value: string) => void;
  pedigreeRequestedDateError?: string | null;
  baseId?: string;
  idLabels: IdLabels;
}) {
  const pendingInputId = `${baseId}-pedigree-pending`;
  const requestedDateId = `${baseId}-pedigree-requested-date`;
  const requestedDateErrorId = `${baseId}-pedigree-requested-date-error`;
  return (
          <div className={EDITOR_FORM_GRID_3_CLASS}>
            <label className={WARNING_BOX_CLASS}>
              <input
                type="checkbox"
                checked={archived}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setArchived(checked);
                  if (checked) setForSale(false);
                  setPendingCapacityWarning(null);
                }}
                className={EDITOR_CHECK_SAGE_CLASS}
              />
              <span>
                <strong className={TEXT_INK_CLASS}>
                  Archived (storage box for records)
                </strong>
                <span className={EDITOR_MUTED_HINT_CLASS}>
                  Moves this animal's records to the Archived storage box and out of the working
                  herd while keeping its lineage available when linking pedigrees. Archived is the
                  storage box; Retired stays only as a flag on an active animal.
                </span>
              </span>
            </label>

            <label
              className={`flex items-start gap-2.5 p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                needsAttention
                  ? 'bg-[var(--workspace-terracotta-tint)] border-[var(--workspace-terracotta)]'
                  : {EDITOR_CANVAS_FRAME_CLASS}
              }`}
            >
              <input
                type="checkbox"
                checked={needsAttention}
                onChange={(e) => setNeedsAttention(e.target.checked)}
                className={EDITOR_CHECK_ACCENT_CLASS}
              />
              <span>
                <strong className="text-[var(--workspace-ink)] inline-flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 text-[var(--workspace-terracotta)]" aria-hidden="true" />
                  Needs review (finish record details)
                </strong>
                <span className={EDITOR_MUTED_HINT_CLASS}>
                  Shows a reminder on Home &amp; Species Hub until details ({idLabels.shortLabel.toLowerCase()}, pedigree, breed)
                  are finished. Uncheck once resolved.
                </span>
              </span>
            </label>

            {setPedigreePending && (
              <div
                className={`p-3 rounded-xl border text-xs space-y-2 transition-colors ${
                  pedigreePending
                    ? 'bg-[var(--workspace-sage-tint)] border-[var(--workspace-sage)]'
                    : 'bg-[var(--workspace-canvas)] border-[var(--workspace-border)]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    id={pendingInputId}
                    type="checkbox"
                    checked={pedigreePending}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setPedigreePending(checked);
                      if (!checked && setPedigreeRequestedDate) {
                        setPedigreeRequestedDate('');
                      }
                    }}
                    className={EDITOR_CHECK_SAGE_CLASS}
                  />
                  <label htmlFor={pendingInputId} className="cursor-pointer min-h-11 flex flex-col justify-center">
                    <strong className={TEXT_INK_CLASS}>Waiting on paper pedigree</strong>
                    <span className={EDITOR_MUTED_HINT_CLASS}>
                      Flags this animal under Pending Pedigree in Herd until the paperwork arrives.
                    </span>
                  </label>
                </div>
                {pedigreePending && setPedigreeRequestedDate && (
                  <div className="space-y-1">
                    <label
                      htmlFor={requestedDateId}
                      className="block text-xs font-medium text-[var(--workspace-ink)]"
                    >
                      Requested date (optional)
                    </label>
                    <input
                      id={requestedDateId}
                      type="date"
                      value={pedigreeRequestedDate}
                      onChange={(e) => setPedigreeRequestedDate(e.target.value)}
                      aria-invalid={pedigreeRequestedDateError ? true : undefined}
                      aria-describedby={pedigreeRequestedDateError ? requestedDateErrorId : undefined}
                      className="w-full min-h-11 px-2.5 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs text-[var(--workspace-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
                    />
                    {pedigreeRequestedDateError && (
                      <p
                        id={requestedDateErrorId}
                        role="alert"
                        className="text-xs text-[var(--workspace-terracotta)] font-medium"
                      >
                        {pedigreeRequestedDateError}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
  );
}

export function AnimalEditorShowcasePanel({
  forSale,
  setForSale,
  activeWithdrawal,
  baseId,
  resolvedCurrency,
  askingPriceInput,
  setAskingPriceInput,
  saleNotes,
  setSaleNotes,
}: {
  forSale: boolean;
  setForSale: (value: boolean) => void;
  activeWithdrawal: AnimalWithdrawalEvaluation | null;
  baseId: string;
  resolvedCurrency: string;
  askingPriceInput: string;
  setAskingPriceInput: (value: string) => void;
  saleNotes: string;
  setSaleNotes: (value: string) => void;
}) {
  return (
              <div
                className={`rounded-xl border p-3.5 space-y-3 text-xs transition-colors ${
                  forSale
                    ? 'bg-[var(--workspace-sage-tint)]/45 border-[var(--workspace-sage)]'
                    : {EDITOR_CANVAS_FRAME_CLASS}
                }`}
              >
                <label className={EDITOR_CHECK_ROW_CLASS}>
                  <input
                    type="checkbox"
                    checked={forSale}
                    onChange={(e) => setForSale(e.target.checked)}
                    className={EDITOR_CHECK_SAGE_CLASS}
                  />
                  <span>
                    <strong className={TEXT_INK_CLASS}>
                      Mark Available For Sale (Include in Breeder Showcase Catalog)
                    </strong>
                    <span className={EDITOR_MUTED_HINT_CLASS}>
                      Lists this animal with photo, asking price, and summarized pedigree in your
                      zero-server For-Sale Showcase HTML &amp; printable buyer stock sheet.
                    </span>
                  </span>
                </label>

                {forSale && (
                  <div className="space-y-3 pt-1">
                    {activeWithdrawal?.isActive && (
                      <div
                        role="status"
                        className="p-2.5 rounded-lg bg-[var(--workspace-terracotta-tint)]/75 border border-[var(--workspace-terracotta)]/70 flex items-start gap-2 text-[11px]"
                      >
                        <ShieldAlert
                          className="w-3.5 h-3.5 text-[var(--workspace-terracotta)] mt-0.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          <strong>Active Withdrawal Advisory:</strong> Medication withdrawal clears{' '}
                          {formatReadableDate(activeWithdrawal.clearDateIso)}. Showcase exports will
                          display a withdrawal hold notice until cleared.
                        </span>
                      </div>
                    )}
                    <div className={EDITOR_FORM_GRID_3COL_CLASS}>
                      <RecordField
                        htmlFor={`${baseId}-asking-price`}
                        labelClassName={FIELD_LABEL_CLASS}
                        label={<>Asking Price ({resolvedCurrency}, opt.)</>}
                      >
                        <input
                          id={`${baseId}-asking-price`}
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="Leave blank for Inquire"
                          value={askingPriceInput}
                          onChange={(e) => setAskingPriceInput(e.target.value)}
                          className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-sm font-mono tabular-nums"
                        />
                      </RecordField>
                      <RecordField
                        className="sm:col-span-2"
                        htmlFor={`${baseId}-sale-notes`}
                        labelClassName={FIELD_LABEL_CLASS}
                        label={<>Buyer / Showcase Description (opt.)</>}
                      >
                        <input
                          id={`${baseId}-sale-notes`}
                          type="text"
                          placeholder="e.g. Show prospect, sweet temperament, ready for pickup after weaning"
                          value={saleNotes}
                          onChange={(e) => setSaleNotes(e.target.value)}
                          className={EDITOR_INPUT38_CLASS}
                        />
                      </RecordField>
                    </div>
                  </div>
                )}
              </div>
  );
}

export function AnimalEditorCullPanel({
  baseId,
  culled,
  setCulled,
  cullKind,
  setCullKind,
  setPendingWithdrawalWarning,
  cullDateIso,
  setCullDateIso,
  cullReason,
  setCullReason,
}: {
  baseId: string;
  culled: boolean;
  setCulled: (value: boolean) => void;
  cullKind: CullKind;
  setCullKind: (value: CullKind) => void;
  setPendingWithdrawalWarning: (value: WithdrawalDispositionWarning | null) => void;
  cullDateIso: string;
  setCullDateIso: (value: string) => void;
  cullReason: string;
  setCullReason: (value: string) => void;
}) {
  return (
          <div className="rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] p-3 space-y-3 text-xs">
            <label className={EDITOR_CHECK_ROW_CLASS}>
              <input
                type="checkbox"
                checked={culled}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setCulled(checked);
                  setPendingWithdrawalWarning(null);
                  if (checked && !cullDateIso) {
                    setCullDateIso(todayDateIso());
                  }
                }}
                className={EDITOR_CHECK_ACCENT_CLASS}
              />
              <span>
                <strong className={TEXT_INK_CLASS}>
                  Cull flag — remove from breeding
                </strong>
                <span className={EDITOR_MUTED_HINT_CLASS}>
                  A flag on the animal. The animal leaves the working herd and the breeding pickers.
                  Choose soft (sell) or hard (terminal), with an optional date and reason.
                </span>
              </span>
            </label>

            {culled && (
              <fieldset className="space-y-2">
                <legend className="text-[11px] font-medium text-[var(--workspace-muted)] mb-1">
                  Cull kind
                </legend>
                {(
                  [
                    ['Soft', 'Soft cull — sell or retire from breeding'],
                    ['Hard', 'Hard cull — terminal, butcher'],
                  ] as const
                ).map(([kind, label]) => (
                  <label
                    key={kind}
                    className="flex items-start gap-2.5 cursor-pointer min-h-[32px]"
                  >
                    <input
                      type="radio"
                      name={`${baseId}-cull-kind`}
                      value={kind}
                      checked={cullKind === kind}
                      onChange={() => setCullKind(kind)}
                      className="mt-0.5 accent-[var(--workspace-terracotta)]"
                    />
                    <span>
                      <span className={TEXT_INK_CLASS}>{label}</span>
                      <span className={EDITOR_MUTED_HINT_CLASS}>
                        {kind === 'Soft'
                          ? 'Waits in the Cull list until it is sold. Nothing is archived yet.'
                          : 'Waits in the Cull list until the cull is finished; finishing archives the animal.'}
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>
            )}

            {culled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <RecordField
                  htmlFor={`${baseId}-cull-date`}
                  labelClassName={FIELD_LABEL_CLASS}
                  label={<>Cull / Decision Date</>}
                >
                  <input
                    id={`${baseId}-cull-date`}
                    type="date"
                    value={cullDateIso}
                    onChange={(e) => setCullDateIso(e.target.value)}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-sm font-mono"
                  />
                </RecordField>
                <RecordField
                  htmlFor={`${baseId}-cull-reason`}
                  labelClassName={FIELD_LABEL_CLASS}
                  label={<>Cull Reason</>}
                >
                  <input
                    id={`${baseId}-cull-reason`}
                    type="text"
                    list="cull-reason-suggestions"
                    placeholder="e.g. Poor conformation"
                    value={cullReason}
                    onChange={(e) => setCullReason(e.target.value)}
                    className={EDITOR_INPUT38_CLASS}
                  />
                  <datalist id="cull-reason-suggestions">
                    <option value="Conformation" />
                    <option value="Low Production" />
                    <option value="Mothering / Fertility" />
                    <option value="Disposition" />
                    <option value="Chronic Health" />
                    <option value="Herd Size Reduction" />
                  </datalist>
                </RecordField>
              </div>
            )}
          </div>
  );
}

export function AnimalEditorLineageParents({
  baseId,
  speciesProfile,
  archivedParentCount,
  includeArchivedParents,
  setIncludeArchivedParents,
  projectedCoi,
  sireId,
  setSireId,
  sireCandidates,
  currentSireObj,
  hasMismatchedCurrentSire,
  damId,
  setDamId,
  damCandidates,
  currentDamObj,
  hasMismatchedCurrentDam,
  editingSampleAnimal,
  sampleManagedIds,
}: {
  baseId: string;
  speciesProfile: SpeciesProfile;
  archivedParentCount: number;
  includeArchivedParents: boolean;
  setIncludeArchivedParents: (value: boolean) => void;
  projectedCoi: CoiProjection | null;
  sireId: string;
  setSireId: (value: string) => void;
  sireCandidates: Animal[];
  currentSireObj: Animal | undefined;
  hasMismatchedCurrentSire: boolean;
  damId: string;
  setDamId: (value: string) => void;
  damCandidates: Animal[];
  currentDamObj: Animal | undefined;
  hasMismatchedCurrentDam: boolean;
  editingSampleAnimal: boolean;
  sampleManagedIds: ReadonlySet<string>;
}) {
  const parentLabels = getSpeciesParentLabels(speciesProfile);
  const sampleSireSelected = isSampleParentId(sireId, sampleManagedIds);
  const sampleDamSelected = isSampleParentId(damId, sampleManagedIds);
  const showSampleParentWarning = !editingSampleAnimal && (sampleSireSelected || sampleDamSelected);
  return (
          <div className={SECTION_DIVIDER_CLASS}>
            <div className={ROW_BETWEEN_CLASS}>
              <div className="flex flex-wrap items-center gap-3">
                <span className={MUTED_TEXT_XS_MEDIUM_CLASS}>
                  Parents ({speciesProfile.name} only)
                </span>
                {archivedParentCount > 0 && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-[var(--workspace-ink)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeArchivedParents}
                      onChange={(e) => setIncludeArchivedParents(e.target.checked)}
                      className="min-w-11 min-h-11 rounded border-[var(--workspace-border)] accent-[var(--workspace-sage)]"
                    />
                    Include Archived ({archivedParentCount})
                  </label>
                )}
              </div>
              {projectedCoi && (() => {
                const comp = getPedigreeCompletenessSummary(projectedCoi);
                return (
                  <span className="text-xs font-mono tabular-nums text-[var(--workspace-sage)]">
                    Projected COI: {projectedCoi.coiPercent.toFixed(2)}% ({projectedCoi.risk.label}) ·{' '}
                    {comp.known3Gen}/{comp.max3Gen} 3-gen
                    {comp.isIncompleteZeroOutcross ? ' (incomplete pedigree)' : ''}
                  </span>
                );
              })()}
            </div>

            <div className={EDITOR_FORM_GRID_4_CLASS}>
              <RecordField
                htmlFor={`${baseId}-sire`}
                labelClassName={FIELD_LABEL_CLASS}
                label={<>{parentLabels.sire}</>}
              >
                <ParentPicker
                  id={`${baseId}-sire`}
                  label={parentLabels.sire}
                  value={sireId}
                  candidates={sireCandidates}
                  includeArchivedParents={includeArchivedParents}
                  unknownLabel={`Unknown or outside herd ${speciesProfile.maleLabel}`}
                  placeholder={`Search ${speciesProfile.maleLabel}s...`}
                  emptyOptionLabel={`Unknown or outside herd ${speciesProfile.maleLabel}`}
                  currentParent={currentSireObj}
                  missingIdLabel="Sire"
                  onChange={(id) => setSireId(id)}
                />
                {hasMismatchedCurrentSire && currentSireObj && (
                  <p className={EDITOR_ERROR_TEXT_CLASS}>
                    Warning: Linked sire &ldquo;{currentSireObj.name}&rdquo; is recorded as{' '}
                    {currentSireObj.sex}. Select a {speciesProfile.maleLabel} or Unknown to resolve.
                  </p>
                )}
              </RecordField>

              <RecordField
                htmlFor={`${baseId}-dam`}
                labelClassName={FIELD_LABEL_CLASS}
                label={<>{parentLabels.dam}</>}
              >
                <ParentPicker
                  id={`${baseId}-dam`}
                  label={parentLabels.dam}
                  value={damId}
                  candidates={damCandidates}
                  includeArchivedParents={includeArchivedParents}
                  unknownLabel={`Unknown or outside herd ${speciesProfile.femaleLabel}`}
                  placeholder={`Search ${speciesProfile.femaleLabel}s...`}
                  emptyOptionLabel={`Unknown or outside herd ${speciesProfile.femaleLabel}`}
                  currentParent={currentDamObj}
                  missingIdLabel="Dam"
                  onChange={(id) => setDamId(id)}
                />
                {hasMismatchedCurrentDam && currentDamObj && (
                  <p className={EDITOR_ERROR_TEXT_CLASS}>
                    Warning: Linked dam &ldquo;{currentDamObj.name}&rdquo; is recorded as{' '}
                    {currentDamObj.sex}. Select a {speciesProfile.femaleLabel} or Unknown to resolve.
                  </p>
                )}
              </RecordField>
            </div>

            {showSampleParentWarning && <SampleParentWarning />}

          </div>
  );
}
