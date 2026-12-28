/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The litter and birth outcome dialog: status, counts, ultrasound, milestones, offspring drafts, tattoo-conflict override and post-birth task shifting.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Moved verbatim out of `BreedingScreen`; every hook, handler, lock and gate stays in the screen's
 * bindings hook, and this panel takes a `Pick<BreedingBindings, …>` slice. Its one piece of local
 * state is the ultrasound disclosure's open flag, derived from the record it opens on.
 */

import { useEffect, useMemo, useRef, useState, type FocusEvent } from 'react';
import { AlertTriangle, ChevronDown, FileText, Loader2, Plus, Trash2, X } from 'lucide-react';
import {
  dueBeforeBredError,
  kindlingAfterTodayError,
  kindlingBeforeBreedingError,
  weaningBeforeKindlingError,
} from '../../domain/models/breedingDateRules';
import { litterKitCountMessage } from '../../domain/litterKitCount';
import {
  calculateSplitSexGrowout,
  countOffspringDraftSexes,
  sanitizeMaxPerPen,
} from '../../domain/growoutSpaceCalc';
import {
  LITTER_ALPHABET,
  LITTER_NAME_THEMES,
  collectExistingSpeciesAnimalNames,
  fillBlankLitterNames,
  isFillableLitterDraftName,
  sanitizeCustomLitterPrefix,
} from '../../domain/litterNameThemes';
import { formatPairingLabel } from '../../domain/pairingLabel';
import {
  BiologicalSex,
  collectSampleManagedAnimalIds,
  BREEDING_STATUSES,
  BreedingStatus,
  formatBreedingStatusForSpecies,
  formatReadableDate,
  formatSexForSpecies,
  formatWeight,
  normalizeUltrasoundResult,
  pluralizeSpeciesLabel,
  todayDateIso,
  ULTRASOUND_RESULTS,
  UltrasoundResult,
} from '../../domain/models';
import { getWeightInputMeta, parseWeightInputToGrams } from '../../domain/models/weightInput';

import { isAppRouteEnabled } from '../../app/ModuleHider';
import { DialogScrollBody, DialogShell } from '../DialogShell';
import { WeightField } from '../WeightUnitSelect';
import { ModuleOwned } from '../ModuleOwned';
import { SampleParentWarning } from '../SampleParentWarning';

import type { BreedingBindings } from './useBreedingBindings';
import {
  applyAnimalNamePrefix,
  juniorAgeMonthsForSpecies,
  nowEpochMs,
} from '../../domain/models/helpers';
import { keeperBreedingStatus as keeperKindlingStatus } from './BreedingLedgerSection';
import { RecordField } from '../RecordField';

const mutedLabel = 'block text-[var(--workspace-muted)] mb-1';
const numInputCanvas =
  'w-full min-h-[40px] px-2 py-1 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] font-mono tabular-nums';
const inkSemibold = 'font-semibold text-[var(--workspace-ink)]';
const colNumInput =
  'col-span-2 min-h-[34px] px-2 py-1 rounded-md bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] font-mono tabular-nums';
const inputSurface =
  'w-full min-w-0 min-h-[38px] px-2.5 py-1 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] font-mono';
const errorText = 'mt-1 text-[11px] font-semibold text-[var(--workspace-danger)]';
const hintRelaxed = 'text-[11px] leading-relaxed text-[var(--workspace-muted)]';
const panelCanvas =
  'p-3 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] space-y-2.5 text-xs';
const mutedSmall = 'text-[11px] text-[var(--workspace-muted)]';

type LitterOutcomeModalProps = Pick<
  BreedingBindings,
  | 'animals'
  | 'baseId'
  | 'closeOutcomeModal'
  | 'editingRecord'
  | 'effectiveWeightUnit'
  | 'hasLitterTattooConflict'
  | 'idLabels'
  | 'litterTattooConflicts'
  | 'notes'
  | 'outBirthIso'
  | 'outConflictError'
  | 'onGoToHerd'
  | 'outExistingLitterKitCount'
  | 'outFostered'
  | 'outKitCount'
  | 'outKitInheritance'
  | 'outLive'
  | 'outAddKitsToHerd'
  | 'setAddKitsToHerd'
  | 'outMilestones'
  | 'outNotes'
  | 'outOffspringDrafts'
  | 'outOverrideInput'
  | 'outRegisterCount'
  | 'outShiftPostBirthTasks'
  | 'outStatus'
  | 'outStillborn'
  | 'outUltrasoundDateIso'
  | 'outUltrasoundFetalCount'
  | 'outUltrasoundProjectedDueIso'
  | 'outUltrasoundResult'
  | 'outWeaned'
  | 'outWeanedDateIso'
  | 'outcomeDialogRef'
  | 'outcomeMissedCleanupCount'
  | 'outcomeStalePostBirth'
  | 'outcomeSubmitLock'
  | 'setBreedingCertPreview'
  | 'setOutBirthIso'
  | 'setOutConflictError'
  | 'setOutFostered'
  | 'setOutLive'
  | 'setOutMilestones'
  | 'setOutNotes'
  | 'setOutOffspringDrafts'
  | 'setOutOverrideInput'
  | 'setOutShiftPostBirthTasks'
  | 'setOutStatus'
  | 'setOutStillborn'
  | 'setOutUltrasoundDateIso'
  | 'setOutUltrasoundFetalCount'
  | 'setOutUltrasoundProjectedDueIso'
  | 'setOutUltrasoundResult'
  | 'setOutWeaned'
  | 'setOutWeanedDateIso'
  | 'speciesProfile'
  | 'status'
  | 'submitOutcome'
  | 'syncOffspringDraftCount'
  | 'weightInputMeta'
>;

// A numeric box should let the keeper type straight over the old number on a tap.
const selectAllOnFocus = (event: FocusEvent<HTMLInputElement>) => {
  event.currentTarget.select();
};

interface LitterMilestonesPanelProps {
  outMilestones: LitterOutcomeModalProps['outMilestones'];
  setOutMilestones: LitterOutcomeModalProps['setOutMilestones'];
  outLive: LitterOutcomeModalProps['outLive'];
  effectiveWeightUnit: LitterOutcomeModalProps['effectiveWeightUnit'];
  weightInputMeta: LitterOutcomeModalProps['weightInputMeta'];
  speciesProfile: LitterOutcomeModalProps['speciesProfile'];
  baseId: LitterOutcomeModalProps['baseId'];
}

function LitterMilestonesPanel({
  outMilestones,
  setOutMilestones,
  outLive,
  effectiveWeightUnit,
  weightInputMeta,
  speciesProfile,
  baseId,
}: LitterMilestonesPanelProps) {
  const updateMilestone = (
    id: string,
    patch: Partial<LitterOutcomeModalProps['outMilestones'][number]>
  ) => setOutMilestones((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  const young = pluralizeSpeciesLabel(speciesProfile.offspringLabel).toLowerCase();
  const newMilestoneRow = (id: string, ageDaysInput: string, label: string): LitterOutcomeModalProps['outMilestones'][number] => ({
    id,
    ageDaysInput,
    label,
    liveCountInput: outLive || '1',
    weightInput: '',
    weightUnit: effectiveWeightUnit,
    entryMode: 'total',
  });
  return (
    <ModuleOwned moduleId="growth" label="Litter Weight-Gain Milestones">
    <div className={panelCanvas}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className={inkSemibold}>
          Litter Weight-Gain Milestones ({weightInputMeta.shortUnit})
        </div>
        <div className="flex flex-wrap gap-1">
          {[
            { age: 21, label: '3-Week (21d)' },
            { age: 42, label: '6-Week (42d)' },
            { age: 56, label: '8-Week Weaning' },
          ].map((preset) => (
            <button
              key={preset.age}
              type="button"
              onClick={() =>
                setOutMilestones((prev) => [
                  ...prev,
                  newMilestoneRow(`lwm-${preset.age}-${nowEpochMs()}`, String(preset.age), preset.label),
                ])
              }
              className="min-h-[28px] px-2 py-0.5 rounded-md border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-[11px] hover:bg-[var(--workspace-subtle)]"
            >
              +{preset.age}d
            </button>
          ))}
          <button
            type="button"
            onClick={() =>
              setOutMilestones((prev) => [
                ...prev,
                newMilestoneRow(`lwm-custom-${nowEpochMs()}`, '', 'Custom Check'),
              ])
            }
            className="min-h-[28px] px-2 py-0.5 rounded-md border border-[var(--workspace-sage)]/60 bg-[var(--workspace-sage-tint)] text-[11px] font-medium inline-flex items-center gap-0.5"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            Custom
          </button>
        </div>
      </div>

      {outMilestones.length === 0 ? (
        <p className={mutedSmall}>
          Track litter totals at 21d, 42d, or 56d weaning to chart maternal milking &amp;
          sire growth curves across seasons.
        </p>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-12 gap-1.5 text-[11px] text-[var(--workspace-muted)]" aria-hidden="true">
            <span className="col-span-2">Age (days)</span>
            <span className="col-span-7">Label</span>
            <span className="col-span-2">Count ({young})</span>
            <span className="col-span-1" />
          </div>
          {outMilestones.map((row, idx) => {
            const rowWeightMeta = getWeightInputMeta(row.weightUnit);
            const parsedGrams = parseWeightInputToGrams(row.weightInput, row.weightUnit);
            const countNum = Math.max(1, Number(row.liveCountInput) || Number(outLive) || 1);
            const avgGrams =
              parsedGrams > 0
                ? row.entryMode === 'avg'
                  ? parsedGrams
                  : Math.round(parsedGrams / countNum)
                : 0;
            return (
              <div
                key={row.id}
                className="p-1 sm:p-2 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] space-y-1.5"
              >
                <div className="grid grid-cols-12 gap-1.5 items-center">
                  <input
                    type="number"
                    min={0}
                    max={365}
                    placeholder="Days"
                    aria-label={`Milestone ${idx + 1} age in days`}
                    value={row.ageDaysInput}
                    onChange={(e) => updateMilestone(row.id, { ageDaysInput: e.target.value })}
                    onFocus={selectAllOnFocus}
                    className={colNumInput}
                  />
                  <input
                    type="text"
                    placeholder="Label"
                    aria-label={`Milestone ${idx + 1} label`}
                    value={row.label}
                    onChange={(e) => updateMilestone(row.id, { label: e.target.value })}
                    className="col-span-7 min-h-[34px] px-2 py-1 rounded-md bg-[var(--workspace-canvas)] border border-[var(--workspace-border)]"
                  />
                  <input
                    type="number"
                    min={1}
                    max={50}
                    placeholder="Count"
                    aria-label={`Milestone ${idx + 1} live offspring weighed`}
                    value={row.liveCountInput}
                    onChange={(e) => updateMilestone(row.id, { liveCountInput: e.target.value })}
                    onFocus={selectAllOnFocus}
                    className={colNumInput}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setOutMilestones((prev) => prev.filter((m) => m.id !== row.id))
                    }
                    aria-label={`Remove milestone ${idx + 1}`}
                    className="col-span-1 min-h-[34px] flex items-center justify-center rounded-md text-[var(--workspace-muted)] hover:text-[var(--workspace-danger)]"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
                <WeightField
                  id={`${baseId}-out-milestone-${row.id}`}
                  value={row.weightInput}
                  unit={row.weightUnit}
                  placeholder={rowWeightMeta.placeholder}
                  ariaLabel={`Milestone ${idx + 1} weight in ${rowWeightMeta.shortUnit}`}
                  onValueChange={(val) => updateMilestone(row.id, { weightInput: val })}
                  onUnitChange={(unit) => updateMilestone(row.id, { weightUnit: unit })}
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--workspace-muted)]">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setOutMilestones((prev) =>
                          prev.map((m) =>
                            m.id === row.id
                              ? { ...m, entryMode: m.entryMode === 'total' ? 'avg' : 'total' }
                              : m
                          )
                        )
                      }
                      className="underline hover:text-[var(--workspace-ink)]"
                    >
                      Input: {row.entryMode === 'total' ? 'Total Litter' : `Avg per ${speciesProfile.offspringLabel}`}
                    </button>
                  </div>
                  {avgGrams > 0 && (
                    <span className="font-mono tabular-nums">
                      Avg/{speciesProfile.offspringLabel}:{' '}
                      {formatWeight(avgGrams, row.weightUnit)}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
    </ModuleOwned>
  );
}

export function LitterOutcomeModal(props: LitterOutcomeModalProps) {
  const { animals, onGoToHerd, outAddKitsToHerd, setAddKitsToHerd, baseId, closeOutcomeModal, editingRecord, effectiveWeightUnit, hasLitterTattooConflict, idLabels, litterTattooConflicts, outBirthIso, outConflictError, outExistingLitterKitCount, outFostered, outKitCount, outKitInheritance, outLive, outMilestones, outNotes, outOffspringDrafts, outOverrideInput, outShiftPostBirthTasks, outStatus, outStillborn, outUltrasoundDateIso, outUltrasoundFetalCount, outUltrasoundProjectedDueIso, outUltrasoundResult, outWeaned, outWeanedDateIso, outcomeDialogRef, outcomeMissedCleanupCount, outcomeStalePostBirth, outcomeSubmitLock, setBreedingCertPreview, setOutBirthIso, setOutConflictError, setOutFostered, setOutLive, setOutMilestones, setOutNotes, setOutOffspringDrafts, setOutOverrideInput, setOutShiftPostBirthTasks, setOutStatus, setOutStillborn, setOutUltrasoundDateIso, setOutUltrasoundFetalCount, setOutUltrasoundProjectedDueIso, setOutUltrasoundResult, setOutWeaned, setOutWeanedDateIso, speciesProfile, submitOutcome, weightInputMeta } = props;
  const sampleManagedIds = collectSampleManagedAnimalIds(animals);
  const sampleParentLitter = Boolean(
    editingRecord &&
      (sampleManagedIds.has(editingRecord.sireId) || sampleManagedIds.has(editingRecord.damId))
  );
  // The counts are animals, not grams: each label names the species' own word for its young
  // (Kit for a rabbit), so no field can be read as a weight.
  const young = pluralizeSpeciesLabel(speciesProfile.offspringLabel).toLowerCase();
  const editingRecordId = editingRecord?.id ?? '';
  const [outcomeTriedToSave, setOutcomeTriedToSave] = useState(false);
  const [birthDateTouched, setBirthDateTouched] = useState(false);
  const [themeHelperOpen, setThemeHelperOpen] = useState(false);
  const [selectedThemeId, setSelectedThemeId] = useState<string>('herbs');
  const [selectedThemeLetter, setSelectedThemeLetter] = useState<string>('A');
  const [customThemePrefix, setCustomThemePrefix] = useState<string>('');
  const [themeFillStatus, setThemeFillStatus] = useState<string>('');
  const themePanelId = `${baseId}-name-theme-panel`;
  const themeSelectId = `${baseId}-name-theme-select`;
  const themeLetterId = `${baseId}-name-theme-letter`;
  const themeCustomId = `${baseId}-name-theme-custom`;
  const [growoutMaxPerPenInput, setGrowoutMaxPerPenInput] = useState<string>('4');
  const [previewMaleInput, setPreviewMaleInput] = useState<string>('0');
  const [previewFemaleInput, setPreviewFemaleInput] = useState<string>('0');
  const [previewUnknownInput, setPreviewUnknownInput] = useState<string>('0');
  const growoutMaxPerPenId = `${baseId}-growout-max-per-pen`;
  const growoutPreviewMaleId = `${baseId}-growout-preview-male`;
  const growoutPreviewFemaleId = `${baseId}-growout-preview-female`;
  const growoutPreviewUnknownId = `${baseId}-growout-preview-unknown`;
  const parsePreviewCount = (raw: string): number => {
    const trimmed = raw.trim();
    if (!trimmed) return 0;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(999, Math.floor(parsed)) : 0;
  };
  const parsedMaxPerPen = growoutMaxPerPenInput.trim()
    ? Math.min(999, sanitizeMaxPerPen(Number(growoutMaxPerPenInput)))
    : 4;
  const parsedPreviewMale = parsePreviewCount(previewMaleInput);
  const parsedPreviewFemale = parsePreviewCount(previewFemaleInput);
  const parsedPreviewUnknown = parsePreviewCount(previewUnknownInput);
  const usingDraftSexes = outOffspringDrafts.length > 0;
  const growoutResult = useMemo(() => {
    const counts = usingDraftSexes
      ? countOffspringDraftSexes(outOffspringDrafts)
      : {
          maleCount: parsedPreviewMale,
          femaleCount: parsedPreviewFemale,
          unknownCount: parsedPreviewUnknown,
        };
    return calculateSplitSexGrowout(
      {
        ...counts,
        maxPerPen: parsedMaxPerPen,
      },
      {
        maleSingular: speciesProfile.maleLabel,
        malePlural: pluralizeSpeciesLabel(speciesProfile.maleLabel),
        femaleSingular: speciesProfile.femaleLabel,
        femalePlural: pluralizeSpeciesLabel(speciesProfile.femaleLabel),
        offspringPlural: pluralizeSpeciesLabel(speciesProfile.offspringLabel),
      }
    );
  }, [
    usingDraftSexes,
    outOffspringDrafts,
    parsedPreviewMale,
    parsedPreviewFemale,
    parsedPreviewUnknown,
    parsedMaxPerPen,
    speciesProfile.maleLabel,
    speciesProfile.femaleLabel,
    speciesProfile.offspringLabel,
  ]);
  // A birth far from the projected due date is usually a typo in one of the two dates. It is a
  // warning, never a block: a keeper with a genuinely early or late litter keeps their date.
  const dueDateIso = editingRecord?.expectedDueDateIso ?? '';
  const birthGapDays =
    dueDateIso && outBirthIso
      ? Math.round((Date.parse(outBirthIso) - Date.parse(dueDateIso)) / 86_400_000)
      : Number.NaN;
  const gapDays = Math.abs(birthGapDays);
  const birthGapWarning =
    gapDays > 7
      ? `${formatReadableDate(outBirthIso)} is ${gapDays} days ${
          birthGapDays > 0 ? 'after' : 'before'
        } the due date (${formatReadableDate(dueDateIso)}). Check both dates.`
      : null;
  const needsBirthDate = outStatus === 'Born' || outStatus === 'Weaned';
  // The dates that cannot be true, named once next to the field they belong to rather than in a
  // paragraph at the top of the form. `submitOutcome` refuses on the same sentences.
  const bredDateIso = editingRecord?.bredDateIso ?? '';
  const kindlingDateMessage = kindlingBeforeBreedingError(bredDateIso, outBirthIso);
  const kindlingFutureMessage = kindlingAfterTodayError(outBirthIso, todayDateIso());
  const emptyBirthDateMessage =
    needsBirthDate && !outBirthIso && (outcomeTriedToSave || birthDateTouched)
      ? `Pick the actual ${speciesProfile.birthEventLabel.toLowerCase()} date before saving.`
      : null;
  const birthDateFieldMessage =
    kindlingDateMessage || kindlingFutureMessage || emptyBirthDateMessage;
  const birthDateMessageIsError = Boolean(
    kindlingDateMessage ||
      kindlingFutureMessage ||
      (emptyBirthDateMessage && outConflictError === emptyBirthDateMessage)
  );
  const usDueDateMessage = dueBeforeBredError(bredDateIso, outUltrasoundProjectedDueIso);
  const weaningDateMessage = weaningBeforeKindlingError(outBirthIso, outWeanedDateIso);
  const weaningDateErrorId = `${baseId}-out-weaned-date-error`;
  const offeredKitsForCopy = Math.min(16, outKitCount.recordCount ?? 0);
  const kitCountPrompt = outKitCount.needsAnswer
    ? litterKitCountMessage(outKitCount, speciesProfile.offspringLabel.toLowerCase() || 'kit')
    : null;
  const keptKitsForCopy = Math.min(outExistingLitterKitCount, offeredKitsForCopy);
  const addedKitsForCopy = Math.max(0, offeredKitsForCopy - outExistingLitterKitCount);
  const birthDateErrorId = `${baseId}-out-birth-error`;
  const usDueErrorId = `${baseId}-out-us-due-error`;
  const ultrasoundPanelId = `${baseId}-out-us-panel`;
  // Folded closed for a rabbit workspace, open for every other species, and always open when the
  // record already carries a scan so a saved ultrasound is never hidden. Keyed on the record id so
  // opening a second record never inherits the first one's fold state.
  const [ultrasoundOpen, setUltrasoundOpen] = useState(false);
  // Zero live and zero stillborn is a real outcome for some litters and a slipped key for others.
  // The save waits for the keeper's word, and a count that changes asks again.
  const zeroKits =
    (outStatus === 'Born' || outStatus === 'Weaned') &&
    Math.max(0, Math.round(Number(outLive) || 0)) === 0 &&
    Math.max(0, Math.round(Number(outStillborn) || 0)) === 0;
  const [zeroKitsAsk, setZeroKitsAsk] = useState(false);
  const zeroKitsConfirmedRef = useRef(false);
  const editingRecordRef = useRef(editingRecord);
  editingRecordRef.current = editingRecord;
  const outcomeFormRef = useRef<HTMLFormElement | null>(null);
  useEffect(() => {
    setOutcomeTriedToSave(false);
    setBirthDateTouched(false);
    setThemeHelperOpen(false);
    setThemeFillStatus('');
    setGrowoutMaxPerPenInput('4');
    setPreviewMaleInput('0');
    setPreviewFemaleInput('0');
    setPreviewUnknownInput('0');
  }, [editingRecordId]);
  useEffect(() => {
    zeroKitsConfirmedRef.current = false;
    setZeroKitsAsk(false);
  }, [editingRecordId, outLive, outStillborn, outStatus]);
  useEffect(() => {
    const record = editingRecordRef.current;
    if (!editingRecordId || !record) return;
    const recordHasUltrasound = Boolean(
      record.ultrasoundDateIso ||
        normalizeUltrasoundResult(record.ultrasoundResult) ||
        (record.ultrasoundFetalCount ?? 0) > 0 ||
        record.ultrasoundProjectedDueIso
    );
    const isRabbitWorkspace = speciesProfile.name.trim().toLowerCase() === 'rabbit';
    setUltrasoundOpen(recordHasUltrasound || !isRabbitWorkspace);
    // `editingRecord` is read fresh through the ref; only the record identity may re-seed the fold state.
  }, [editingRecordId, speciesProfile.name]);
  const updateOutcomeDraft = (idx: number, patch: Partial<LitterOutcomeModalProps['outOffspringDrafts'][number]>) => {
    setOutOffspringDrafts((prev) =>
      prev.map((r, rIdx) => (rIdx === idx ? { ...r, ...patch } : r))
    );
  };
  const handleFillBlankNames = () => {
    if (!editingRecord) return;
    // Dedupe against all active and archived names for this species (skip tombstones).
    const existingSpeciesNames = collectExistingSpeciesAnimalNames(animals, speciesProfile.name);
    const result = fillBlankLitterNames({
      rows: outOffspringDrafts,
      isSlotFillable: (row) =>
        isFillableLitterDraftName({
          currentName: row.name,
          defaultPlaceholderName: applyAnimalNamePrefix(
            `${editingRecord.damName} ${speciesProfile.offspringLabel} #${row.index + 1}`,
            speciesProfile.defaultAnimalPrefix
          ),
          isExistingSavedKit: row.index < outExistingLitterKitCount,
        }),
      existingNames: existingSpeciesNames,
      themeId: selectedThemeId,
      letter: selectedThemeLetter,
      customPrefix: customThemePrefix,
    });
    if (result.filledCount > 0) {
      setOutOffspringDrafts(result.rows);
    }
    const offspringSingular = speciesProfile.offspringLabel.toLowerCase() || 'kit';
    const nameNoun =
      result.filledCount === 1
        ? `${offspringSingular} name`
        : `${offspringSingular} names`;
    setThemeFillStatus(
      result.filledCount > 0
        ? `Filled ${result.filledCount} blank ${nameNoun}.`
        : `Filled 0 blank ${offspringSingular} names — typed and saved names stayed untouched.`
    );
  };

  return (
    <>
    {/* Litter / Birth Outcome Modal */}
    {editingRecord && (
      <DialogShell
        dialogRef={outcomeDialogRef}
        ariaLabel={`Update ${speciesProfile.birthEventLabel}`}
        onBackdropDismiss={closeOutcomeModal}
        className="fixed inset-0 kb-overlay z-(--z-modal) bg-black/55 backdrop-blur-xs flex items-center justify-center"
      >
        <form
          ref={outcomeFormRef}
          onSubmit={(event) => {
            setOutcomeTriedToSave(true);
            if (zeroKits && !zeroKitsConfirmedRef.current) {
              event.preventDefault();
              setZeroKitsAsk(true);
              return;
            }
            void submitOutcome(event);
          }}
          className="bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl w-full max-w-lg kb-sheet-90vh flex flex-col overflow-hidden"
        >
          <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-[var(--workspace-border)] shrink-0">
            <h3 className="font-display text-lg font-semibold">
              Update {speciesProfile.birthEventLabel}:{' '}
              {formatPairingLabel(editingRecord.damName, editingRecord.sireName)}
            </h3>
            <button
              type="button"
              disabled={outcomeSubmitLock.isSubmitting}
              onClick={closeOutcomeModal}
              aria-label="Close Update Kindling dialog"
              className="min-h-[40px] min-w-[40px] rounded-lg hover:bg-[var(--workspace-subtle)] flex items-center justify-center shrink-0 disabled:opacity-55"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          <DialogScrollBody className="p-2 sm:p-6" contentClassName="space-y-4">

          <div className="grid grid-cols-2 gap-3 text-xs">
            <RecordField
              htmlFor={`${baseId}-out-status`}
              labelClassName={mutedLabel}
              label={<>Status</>}
            >
              <select
                id={`${baseId}-out-status`}
                value={outStatus}
                onChange={(e) => {
                  const next = e.target.value as BreedingStatus;
                  setOutStatus(next);
                  // Fill today, never the future due date: the due date is a projection, not a fact.
                  if ((next === 'Born' || next === 'Weaned') && !outBirthIso) {
                    setOutBirthIso(editingRecord.actualBirthDateIso || todayDateIso());
                    setOutConflictError(null);
                  }
                }}
                className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)]"
              >
                {BREEDING_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {keeperKindlingStatus(st, speciesProfile)}
                  </option>
                ))}
              </select>
            </RecordField>
            <RecordField
              htmlFor={`${baseId}-out-birth`}
              labelClassName={mutedLabel}
              label={<>{speciesProfile.birthEventLabel} date</>}
            >
              <input
                id={`${baseId}-out-birth`}
                type="date"
                value={outBirthIso}
                onChange={(e) => {
                  setOutBirthIso(e.target.value);
                  setBirthDateTouched(true);
                  setOutConflictError(null);
                }}
                aria-invalid={birthDateFieldMessage ? true : undefined}
                aria-describedby={birthDateFieldMessage ? birthDateErrorId : undefined}
                className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] font-mono"
              />
              {birthDateFieldMessage && (
                <p
                  id={birthDateErrorId}
                  role={birthDateMessageIsError ? 'alert' : undefined}
                  className={`mt-1 text-[11px] ${
                    birthDateMessageIsError
                      ? 'font-semibold text-[var(--workspace-danger)]'
                      : 'text-[var(--workspace-muted)]'
                  }`}
                >
                  {birthDateFieldMessage}
                </p>
              )}
              {birthGapWarning && !kindlingFutureMessage && !kindlingDateMessage && (
                <p role="status" className="mt-1 text-[11px] text-[var(--workspace-terracotta)]">
                  {birthGapWarning}
                </p>
              )}
              {outConflictError &&
                outConflictError !== emptyBirthDateMessage &&
                outConflictError !== kindlingDateMessage &&
                outConflictError !== kindlingFutureMessage &&
                outConflictError !== weaningDateMessage &&
                !(outOffspringDrafts.length > 0 && hasLitterTattooConflict) && (
                  <p
                    role="alert"
                    className={errorText}
                  >
                    {outConflictError}
                  </p>
                )}
            </RecordField>
            <RecordField
              className="col-span-2 min-w-0 sm:col-span-1"
              htmlFor={`${baseId}-out-weaned-date`}
              labelClassName={mutedLabel}
              label={<>Weaning Date</>}
            >
              <input
                id={`${baseId}-out-weaned-date`}
                type="date"
                value={outWeanedDateIso}
                onChange={(e) => {
                  setOutWeanedDateIso(e.target.value);
                  setOutConflictError(null);
                }}
                aria-invalid={weaningDateMessage ? true : undefined}
                aria-describedby={weaningDateMessage ? weaningDateErrorId : undefined}
                className="w-full min-w-0 min-h-[40px] px-2.5 py-1.5 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] font-mono"
              />
              {weaningDateMessage && (
                <p
                  id={weaningDateErrorId}
                  role="alert"
                  className={errorText}
                >
                  {weaningDateMessage}
                </p>
              )}
            </RecordField>
          </div>

          {outcomeStalePostBirth.staleEntries.length > 0 && (
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--workspace-sage-tint)] border border-[var(--workspace-sage)]/50 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={outShiftPostBirthTasks}
                onChange={(e) => setOutShiftPostBirthTasks(e.target.checked)}
                className="mt-0.5 accent-[var(--workspace-sage)]"
              />
              <span>
                <strong>
                  Shift {outcomeStalePostBirth.staleEntries.length} uncompleted post-birth task
                  {outcomeStalePostBirth.staleEntries.length === 1 ? '' : 's'}
                </strong>{' '}
                (weaning, rebreed &amp; post-birth milestones) to{' '}
                <span className="font-mono font-semibold">
                  {formatReadableDate(outBirthIso)}
                </span>
              </span>
            </label>
          )}

          {outStatus === 'Missed' && outcomeMissedCleanupCount > 0 && (
            <div className="p-3 rounded-xl bg-[var(--workspace-terracotta-tint)] border border-[var(--workspace-terracotta)]/70 text-xs text-[var(--workspace-ink)]">
              Saving as <strong>Missed</strong> will automatically clear{' '}
              <strong className="font-mono">{outcomeMissedCleanupCount}</strong> pending
              nestbox, {speciesProfile.birthEventLabel.toLowerCase()}, weaning, and rebreed
              task{outcomeMissedCleanupCount === 1 ? '' : 's'} linked to this pairing.
            </div>
          )}

          <div className="grid grid-cols-4 gap-2 text-xs">
            <RecordField
              htmlFor={`${baseId}-out-live`}
              labelClassName={mutedLabel}
              label={<>Born ({young})</>}
            >
              <input
                id={`${baseId}-out-live`}
                type="number"
                min={0}
                value={outLive}
                onChange={(e) => setOutLive(e.target.value)}
                onFocus={selectAllOnFocus}
                className={numInputCanvas}
              />
            </RecordField>
            <RecordField
              htmlFor={`${baseId}-out-stillborn`}
              labelClassName={mutedLabel}
              label={<>Stillborn ({young})</>}
            >
              <input
                id={`${baseId}-out-stillborn`}
                type="number"
                min={0}
                value={outStillborn}
                onChange={(e) => setOutStillborn(e.target.value)}
                onFocus={selectAllOnFocus}
                className={numInputCanvas}
              />
            </RecordField>
            <RecordField
              htmlFor={`${baseId}-out-fostered`}
              labelClassName={mutedLabel}
              label={<>Fostered {young} (use + for in, − for out)</>}
            >
              <input
                id={`${baseId}-out-fostered`}
                type="number"
                inputMode="numeric"
                value={outFostered}
                onChange={(e) => setOutFostered(e.target.value)}
                onFocus={selectAllOnFocus}
                className={numInputCanvas}
              />
            </RecordField>
            <RecordField
              htmlFor={`${baseId}-out-weaned`}
              labelClassName={mutedLabel}
              label={<>Weaned ({young})</>}
            >
              <input
                id={`${baseId}-out-weaned`}
                type="number"
                min={0}
                value={outWeaned}
                onChange={(e) => setOutWeaned(e.target.value)}
                onFocus={selectAllOnFocus}
                className={numInputCanvas}
              />
            </RecordField>
          </div>

          <div className={panelCanvas}>
            <button
              type="button"
              onClick={() => setUltrasoundOpen(!ultrasoundOpen)}
              aria-expanded={ultrasoundOpen}
              aria-controls={ultrasoundPanelId}
              className="w-full min-h-[44px] flex items-center justify-between gap-2 text-left font-semibold text-[var(--workspace-ink)] rounded-lg hover:bg-[var(--workspace-subtle)]"
            >
              <span>Pregnancy scan confirmed (optional)</span>
              <ChevronDown
                className={`w-4 h-4 shrink-0 transition-transform ${
                  ultrasoundOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            <div id={ultrasoundPanelId} hidden={!ultrasoundOpen} className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <RecordField
                className="min-w-0"
                htmlFor={`${baseId}-out-us-date`}
                labelClassName={mutedLabel}
                label={<>Scan Date</>}
              >
                <input
                  id={`${baseId}-out-us-date`}
                  type="date"
                  value={outUltrasoundDateIso}
                  onChange={(e) => setOutUltrasoundDateIso(e.target.value)}
                  className={inputSurface}
                />
              </RecordField>
              <RecordField
                className="min-w-0"
                htmlFor={`${baseId}-out-us-result`}
                labelClassName={mutedLabel}
                label={<>Scan Result</>}
              >
                <select
                  id={`${baseId}-out-us-result`}
                  value={outUltrasoundResult}
                  onChange={(e) => setOutUltrasoundResult(e.target.value as UltrasoundResult)}
                  className="w-full min-w-0 min-h-[38px] px-2.5 py-1 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)]"
                >
                  {ULTRASOUND_RESULTS.map((opt) => (
                    <option key={opt.value || 'none'} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </RecordField>
              <RecordField
                className="min-w-0"
                htmlFor={`${baseId}-out-us-fetal`}
                labelClassName={mutedLabel}
                label={<>Est. Fetal Count</>}
              >
                <input
                  id={`${baseId}-out-us-fetal`}
                  type="number"
                  min={0}
                  max={30}
                  placeholder="Optional"
                  value={outUltrasoundFetalCount}
                  onChange={(e) => setOutUltrasoundFetalCount(e.target.value)}
                  onFocus={selectAllOnFocus}
                  className="w-full min-w-0 min-h-[38px] px-2.5 py-1 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] font-mono tabular-nums"
                />
              </RecordField>
              <RecordField
                className="min-w-0"
                htmlFor={`${baseId}-out-us-due`}
                labelClassName={mutedLabel}
                label={<>Ultrasound Due Date Override</>}
              >
                <input
                  id={`${baseId}-out-us-due`}
                  type="date"
                  value={outUltrasoundProjectedDueIso}
                  onChange={(e) => setOutUltrasoundProjectedDueIso(e.target.value)}
                  aria-invalid={usDueDateMessage ? true : undefined}
                  aria-describedby={usDueDateMessage ? usDueErrorId : undefined}
                  className={inputSurface}
                />
                {usDueDateMessage && (
                  <p
                    id={usDueErrorId}
                    role="alert"
                    className={errorText}
                  >
                    {usDueDateMessage}
                  </p>
                )}
              </RecordField>
            </div>
          </div>

          {/* Litter Weight-Gain Milestones (3-week, 6-week, 8-week / Weaning) — Growth owns this
              data collection: hidden, the dialog stops collecting milestones for the lab. */}
          <LitterMilestonesPanel
            outMilestones={outMilestones}
            setOutMilestones={setOutMilestones}
            outLive={outLive}
            effectiveWeightUnit={effectiveWeightUnit}
            weightInputMeta={weightInputMeta}
            speciesProfile={speciesProfile}
            baseId={baseId}
          />

          <div className="space-y-2.5 text-xs">
            <div>
              {/* No second number to read: the box says in words what the save will create. */}
              <label className="flex w-full min-h-[56px] items-center gap-3 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] px-4 py-4 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={outAddKitsToHerd}
                  onChange={(e) => setAddKitsToHerd(e.target.checked)}
                  className="h-6 w-6 shrink-0 accent-[var(--workspace-sage)] rounded"
                />
                <span className="text-base font-semibold leading-snug text-[var(--workspace-ink)]">
                  {outExistingLitterKitCount > 0
                    ? 'Keep these kits in the herd as animals'
                    : 'Add these kits to the herd'}
                </span>
              </label>
              <p
                role={kitCountPrompt ? 'alert' : undefined}
                className={`mt-1 text-[11px] ${kitCountPrompt ? 'font-semibold text-[var(--workspace-terracotta)]' : 'text-[var(--workspace-muted)]'}`}
              >
                {kitCountPrompt ??
                  (outAddKitsToHerd
                    ? outExistingLitterKitCount > 0
                      ? keptKitsForCopy === 0
                        ? 'No kit records will be changed. The counts are kept on the litter.'
                        : addedKitsForCopy > 0
                          ? `${keptKitsForCopy} kit record${keptKitsForCopy === 1 ? '' : 's'} in your herd will be updated and ${addedKitsForCopy} added.`
                          : `${keptKitsForCopy} kit record${keptKitsForCopy === 1 ? '' : 's'} in your herd will be updated.`
                      : `${offeredKitsForCopy} kit record${
                          offeredKitsForCopy === 1 ? '' : 's'
                        } will be added to your herd.`
                    : outExistingLitterKitCount > 0
                      ? 'No animal records will be changed. The counts are kept on the litter.'
                      : 'No animal records will be added. The counts are kept on the litter.')}
              </p>
              {outExistingLitterKitCount > 0 && (
                <p className="mt-1 text-[11px] text-[var(--workspace-muted)]">
                  {outExistingLitterKitCount} kit record{outExistingLitterKitCount === 1 ? '' : 's'}{' '}
                  already in the herd — kept, nothing deleted.
                </p>
              )}
            </div>

            {outAddKitsToHerd && sampleParentLitter && <SampleParentWarning subject="kits" />}

            {outOffspringDrafts.length > 0 && (
              <div className="p-3 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] space-y-2.5">
                <div className={inkSemibold}>
                  Review {speciesProfile.offspringLabel} Names, {idLabels.shortLabel}s &amp; Sex
                </div>
                <p className={hintRelaxed}>
                  These are quick placeholder {pluralizeSpeciesLabel(speciesProfile.offspringLabel).toLowerCase()}.
                  Finish names, breeds, colors and details on the Herd page.
                </p>
                {outKitInheritance && (
                  <p className={hintRelaxed}>
                    {outKitInheritance}
                  </p>
                )}
                {onGoToHerd && (
                  <button
                    type="button"
                    onClick={() => {
                      closeOutcomeModal();
                      onGoToHerd();
                    }}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-semibold hover:bg-[var(--workspace-subtle)]"
                  >
                    Go to the Herd page
                  </button>
                )}
                <div className="rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] p-2.5 space-y-2">
                  <button
                    type="button"
                    onClick={() => setThemeHelperOpen((open) => !open)}
                    aria-expanded={themeHelperOpen}
                    aria-controls={themePanelId}
                    className="w-full min-h-11 px-2 flex items-center justify-between gap-2 text-left text-xs font-semibold text-[var(--workspace-ink)] rounded-md hover:bg-[var(--workspace-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                  >
                    <span>Name Theme Helper (optional)</span>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 motion-safe:transition-transform ${
                        themeHelperOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  <div id={themePanelId} hidden={!themeHelperOpen} className="space-y-2.5 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <RecordField
                        className="min-w-0"
                        htmlFor={themeSelectId}
                        labelClassName={mutedLabel}
                        label={<>Name Theme</>}
                      >
                        <select
                          id={themeSelectId}
                          value={selectedThemeId}
                          onChange={(e) => {
                            setSelectedThemeId(e.target.value);
                            setThemeFillStatus('');
                          }}
                          className="w-full min-w-0 min-h-11 px-2.5 py-2 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                        >
                          {LITTER_NAME_THEMES.map((theme) => (
                            <option key={theme.id} value={theme.id}>
                              {theme.label}
                            </option>
                          ))}
                        </select>
                      </RecordField>

                      {selectedThemeId === 'letter' && (
                        <RecordField
                          className="min-w-0"
                          htmlFor={themeLetterId}
                          labelClassName={mutedLabel}
                          label={<>Starting Letter</>}
                        >
                          <select
                            id={themeLetterId}
                            value={selectedThemeLetter}
                            onChange={(e) => {
                              setSelectedThemeLetter(e.target.value);
                              setThemeFillStatus('');
                            }}
                            className="w-full min-w-0 min-h-11 px-2.5 py-2 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                          >
                            {LITTER_ALPHABET.map((letter) => (
                              <option key={letter} value={letter}>
                                {letter}-Litter
                              </option>
                            ))}
                          </select>
                        </RecordField>
                      )}

                      {selectedThemeId === 'custom' && (
                        <RecordField
                          className="min-w-0"
                          htmlFor={themeCustomId}
                          labelClassName={mutedLabel}
                          label={<>Custom Prefix</>}
                        >
                          <input
                            id={themeCustomId}
                            type="text"
                            maxLength={32}
                            placeholder="e.g., Meadow or OR-"
                            value={customThemePrefix}
                            onChange={(e) => {
                              setCustomThemePrefix(e.target.value);
                              setThemeFillStatus('');
                            }}
                            className="w-full min-w-0 min-h-11 px-2.5 py-2 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                          />
                        </RecordField>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleFillBlankNames}
                        disabled={selectedThemeId === 'custom' && !sanitizeCustomLitterPrefix(customThemePrefix)}
                        className="min-h-11 px-4 py-2 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold hover:opacity-95 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-[var(--workspace-sage)]"
                      >
                        Fill blank names
                      </button>
                      <span className={mutedSmall}>
                        {selectedThemeId === 'custom' && !sanitizeCustomLitterPrefix(customThemePrefix)
                          ? 'Type a prefix above to fill blank names.'
                          : 'Existing typed and saved names stay untouched.'}
                      </span>
                    </div>

                    <p
                      role="status"
                      aria-live="polite"
                      className="text-[11px] font-medium text-[var(--workspace-ink)] min-h-4"
                    >
                      {themeFillStatus}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5 scrollbar-themed">
                  {outOffspringDrafts.map((row, idx) => {
                    const rowConflict = litterTattooConflicts.find((c) => c.rowIndex === idx);
                    return (
                      <div
                        key={row.index}
                        className={`grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center p-2 rounded-lg border ${
                          rowConflict
                            ? 'bg-[var(--workspace-terracotta-tint)]/70 border-[var(--workspace-terracotta)]'
                            : 'bg-[var(--workspace-surface)] border-[var(--workspace-border)]'
                        }`}
                      >
                        <textarea
                          rows={3}
                          aria-label={`${speciesProfile.offspringLabel} #${idx + 1} name`}
                          placeholder="Name"
                          value={row.name}
                          onChange={(e) => updateOutcomeDraft(idx, { name: e.target.value })}
                          className="sm:col-span-5 min-h-[44px] px-2 py-2 rounded-md bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs"
                        />
                        <input
                          type="text"
                          aria-label={`${speciesProfile.offspringLabel} #${idx + 1} ${idLabels.shortLabel}`}
                          placeholder={idLabels.shortLabel}
                          value={row.tattoo}
                          onChange={(e) => {
                            setOutConflictError(null);
                            updateOutcomeDraft(idx, { tattoo: e.target.value });
                          }}
                          className={`sm:col-span-4 min-h-[34px] px-2 py-1 rounded-md bg-[var(--workspace-canvas)] border font-mono text-xs ${
                            rowConflict
                              ? 'border-[var(--workspace-terracotta)]'
                              : 'border-[var(--workspace-border)]'
                          }`}
                        />
                        <select
                          aria-label={`${speciesProfile.offspringLabel} #${idx + 1} sex`}
                          value={row.sex}
                          onChange={(e) => {
                            setOutConflictError(null);
                            updateOutcomeDraft(idx, { sex: e.target.value as BiologicalSex });
                          }}
                          className="sm:col-span-3 min-h-[34px] px-2 py-1 rounded-md bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs"
                        >
                          <option value="Female">
                            {formatSexForSpecies('Female', speciesProfile)}
                          </option>
                          <option value="Male">
                            {formatSexForSpecies('Male', speciesProfile)}
                          </option>
                          <option value="Unknown">Unknown</option>
                        </select>
                      </div>
                    );
                  })}
                </div>

                <p className={hintRelaxed}>
                  Each {speciesProfile.offspringLabel.toLowerCase()} joins the Herd as{' '}
                  <strong className={inkSemibold}>Kit</strong> on the
                  birth date
                  {isAppRouteEnabled('cages')
                    ? ", in the dam's cage or pen when one is recorded"
                    : ''}
                  , and becomes{' '}
                  <strong className={inkSemibold}>Junior</strong> at{' '}
                  {juniorAgeMonthsForSpecies(speciesProfile)} months for{' '}
                  {speciesProfile.name} (set per species in Settings).
                </p>

                {hasLitterTattooConflict && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-[var(--workspace-terracotta-tint)] border border-[var(--workspace-terracotta)] space-y-2"
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle
                        className="w-4 h-4 text-[var(--workspace-terracotta)] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div className="space-y-1 text-[11px]">
                        <div className={inkSemibold}>
                          Duplicate {idLabels.shortLabel} detected for same sex within{' '}
                          {speciesProfile.name}
                        </div>
                        <ul className="list-disc pl-4 space-y-0.5 text-[var(--workspace-muted)]">
                          {litterTattooConflicts.map((c) => {
                            const existingNames = c.existingMatches
                              .map((m) => `${m.name} (${m.tattoo})`)
                              .join(', ');
                            const peerNums = c.batchPeerIndices.map((pi) => `#${pi + 1}`).join(', ');
                            return (
                              <li key={c.rowIndex}>
                                Row #{c.rowIndex + 1} (
                                <span className="font-mono font-semibold text-[var(--workspace-ink)]">
                                  {c.tattoo}
                                </span>
                                , {formatSexForSpecies(c.sex, speciesProfile)}):
                                {existingNames ? ` matches existing ${existingNames}` : ''}
                                {existingNames && peerNums ? ' and' : ''}
                                {peerNums ? ` duplicates litter row ${peerNums}` : ''}.
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    </div>

                    <RecordField
                      className="space-y-1 pt-1"
                      htmlFor={`${baseId}-litter-override`}
                      labelClassName="block text-[11px] font-medium text-[var(--workspace-ink)]"
                      label={<>Type <span className="font-mono font-bold">override</span> to allow duplicate {idLabels.shortLabel}(s), or change the IDs above:</>}
                    >
                      <input
                        id={`${baseId}-litter-override`}
                        type="text"
                        value={outOverrideInput}
                        onChange={(e) => {
                          setOutOverrideInput(e.target.value);
                          setOutConflictError(null);
                        }}
                        placeholder="Type override to confirm"
                        className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] font-mono text-xs"
                      />
                    </RecordField>
                  </div>
                )}

                {outConflictError &&
                  outConflictError !== emptyBirthDateMessage &&
                  outConflictError !== kindlingDateMessage &&
                  outConflictError !== kindlingFutureMessage &&
                  outConflictError !== weaningDateMessage && (
                  <div
                    role="alert"
                    className="text-[11px] font-semibold text-[var(--workspace-danger)]"
                  >
                    {outConflictError}
                  </div>
                )}
              </div>
            )}
          </div>

          {outStatus !== 'Missed' && (
          <section
            aria-label="Growout Space Estimate"
            className="rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] p-3 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className={inkSemibold}>Growout Space Estimate</div>
              <div className="flex items-center gap-2">
                <label
                  htmlFor={growoutMaxPerPenId}
                  className="text-xs font-medium text-[var(--workspace-ink)] whitespace-nowrap"
                >
                  Max per pen
                </label>
                <input
                  id={growoutMaxPerPenId}
                  type="number"
                  min={1}
                  max={999}
                  step={1}
                  inputMode="numeric"
                  value={growoutMaxPerPenInput}
                  onChange={(e) => setGrowoutMaxPerPenInput(e.target.value)}
                  onBlur={() => setGrowoutMaxPerPenInput(String(parsedMaxPerPen))}
                  className="w-20 min-h-11 px-2.5 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm text-[var(--workspace-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                />
              </div>
            </div>
            <p
              role="status"
              aria-live="polite"
              className="text-sm font-medium text-[var(--workspace-ink)]"
            >
              {growoutResult.summaryText}
            </p>
            <p className="text-xs text-[var(--workspace-muted)]">
              {usingDraftSexes
                ? `Counts come from the ${pluralizeSpeciesLabel(speciesProfile.offspringLabel).toLowerCase()} above. Known ${pluralizeSpeciesLabel(speciesProfile.maleLabel).toLowerCase()}, ${pluralizeSpeciesLabel(speciesProfile.femaleLabel).toLowerCase()}, and unknown-sex ${pluralizeSpeciesLabel(speciesProfile.offspringLabel).toLowerCase()} are counted in separate pens.`
                : 'Optional preview only — nothing here is saved with the litter.'}
            </p>
            {!usingDraftSexes && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label
                    htmlFor={growoutPreviewMaleId}
                    className="block text-xs font-medium text-[var(--workspace-ink)] mb-1"
                  >
                    {pluralizeSpeciesLabel(speciesProfile.maleLabel)}
                  </label>
                  <input
                    id={growoutPreviewMaleId}
                    type="number"
                    min={0}
                    max={999}
                    step={1}
                    inputMode="numeric"
                    value={previewMaleInput}
                    onChange={(e) => setPreviewMaleInput(e.target.value)}
                    onBlur={() => setPreviewMaleInput(String(parsedPreviewMale))}
                    className="w-full min-h-11 px-2.5 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm text-[var(--workspace-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                  />
                </div>
                <div>
                  <label
                    htmlFor={growoutPreviewFemaleId}
                    className="block text-xs font-medium text-[var(--workspace-ink)] mb-1"
                  >
                    {pluralizeSpeciesLabel(speciesProfile.femaleLabel)}
                  </label>
                  <input
                    id={growoutPreviewFemaleId}
                    type="number"
                    min={0}
                    max={999}
                    step={1}
                    inputMode="numeric"
                    value={previewFemaleInput}
                    onChange={(e) => setPreviewFemaleInput(e.target.value)}
                    onBlur={() => setPreviewFemaleInput(String(parsedPreviewFemale))}
                    className="w-full min-h-11 px-2.5 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm text-[var(--workspace-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                  />
                </div>
                <div>
                  <label
                    htmlFor={growoutPreviewUnknownId}
                    className="block text-xs font-medium text-[var(--workspace-ink)] mb-1"
                  >
                    Unknown sex
                  </label>
                  <input
                    id={growoutPreviewUnknownId}
                    type="number"
                    min={0}
                    max={999}
                    step={1}
                    inputMode="numeric"
                    value={previewUnknownInput}
                    onChange={(e) => setPreviewUnknownInput(e.target.value)}
                    onBlur={() => setPreviewUnknownInput(String(parsedPreviewUnknown))}
                    className="w-full min-h-11 px-2.5 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm text-[var(--workspace-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                  />
                </div>
              </div>
            )}
          </section>
          )}

          <textarea
            rows={4}
            aria-label="Litter outcome notes"
            placeholder="Litter outcome notes (fostering details, nest quality, weights)"
            value={outNotes}
            onChange={(e) => setOutNotes(e.target.value)}
            className="w-full max-h-48 overflow-y-auto px-3 py-1.5 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs"
          />

          {zeroKitsAsk && zeroKits && (
            <div
              role="alertdialog"
              aria-label="No kits at all?"
              className="rounded-xl border border-[var(--workspace-terracotta)] bg-[var(--workspace-terracotta-tint)]/40 p-3 space-y-2 text-xs"
            >
              <p className={inkSemibold}>
                0 live and 0 stillborn means no {young} at all. Is that what happened?
              </p>
              <p className={mutedSmall}>
                Nothing has been saved yet. It will be recorded as{' '}
                {formatBreedingStatusForSpecies('Born', speciesProfile)} with 0 live and 0 stillborn. If
                that is wrong, go back and type the counts.
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setZeroKitsAsk(false)}
                  className="min-h-[36px] px-3 py-1 rounded-lg border border-[var(--workspace-border)] text-xs font-medium"
                >
                  Go back and fix the counts
                </button>
                <button
                  type="button"
                  onClick={() => {
                    zeroKitsConfirmedRef.current = true;
                    setZeroKitsAsk(false);
                    outcomeFormRef.current?.requestSubmit();
                  }}
                  className="min-h-[36px] px-3 py-1 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold"
                >
                  Yes, no {young} — save it
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            {editingRecord ? (
              <button
                type="button"
                onClick={() =>
                  setBreedingCertPreview({ breeding: editingRecord, customNotes: outNotes })
                }
                className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[var(--workspace-border)] text-xs font-medium hover:bg-[var(--workspace-subtle)] inline-flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5 text-[var(--workspace-sage)]" aria-hidden="true" />
                Breeding Certificate
              </button>
            ) : (
              <span />
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={outcomeSubmitLock.isSubmitting}
                onClick={closeOutcomeModal}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-[var(--workspace-border)] text-xs font-medium disabled:opacity-55"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={outcomeSubmitLock.isSubmitting}
                aria-busy={outcomeSubmitLock.isSubmitting}
                className="min-h-[40px] px-5 py-2 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
              >
                {outcomeSubmitLock.isSubmitting && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                )}
                {outcomeSubmitLock.isSubmitting
                  ? `Saving ${speciesProfile.birthEventLabel.toLowerCase()} outcome...`
                  : `Save ${speciesProfile.birthEventLabel.toLowerCase()} outcome`}
              </button>
            </div>
          </div>
          </DialogScrollBody>
        </form>
      </DialogShell>
    )}

    </>
  );
}
