/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The breeding workspace's state, handlers and locks: parent selection, the pairing form, the litter outcome dialog, the ledger filters and the certificate preview.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Moved verbatim out of `BreedingScreen` so the screen can stay a composition shell. Every hook,
 * handler, effect, probe, lock and override gate lives here and is returned as one typed bindings
 * object; the extracted panels take `Pick<BreedingBindings, …>` slices of it, so none of them owns
 * state and the behavior stays in one place. Nothing here changed behavior when it moved.
 */

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

import { parseMoneyToCents } from '../AnimalEditorModal';
import { useBreedingLoggerForm } from './useBreedingLoggerForm';
import { useBreedingOutcomeModal } from './useBreedingOutcomeModal';
import { useBreedingPairingPreview } from './useBreedingPairingPreview';
import { clearFormDraft, readFormDraft, writeFormDraft } from '../../domain/models/helpers';
import { LitterOffspringDraft } from '../../domain/animalConflicts';
import {
  evaluateRebreedPrefill,
  type RebreedPairRequest,
} from '../../domain/rebreedPrefill';
import { resolveEffectiveSpeciesProfileForBreeding } from '../../domain/taskMaster';
import {
  Animal,
  BreedingRecord,
  BreedingStatus,
  EDIT_PAIRING_SESSION_KEY,
  isAnimalArchived,
  isAnimalNonAdult,
  LitterWeightMilestone,
  normalizeCurrencyCode,
  normalizeServiceFeeDirection,
  ServiceFeeDirection,
  TargetWeightPoint,
  todayDateIso,
  UltrasoundResult,
  WorkspaceSettings,
} from '../../domain/models';
import { getSafeSessionStorage } from '../../app/ports/storageProbes';
import type { ActiveSpeciesData } from '../../hooks/workspaceStore/storeFacades';
import { useSpeciesReset } from '../../hooks/useSpeciesReset';
import { useAsyncKeyedLock, useAsyncSubmitLock } from '@utils/useAsyncSubmitLock';
import { useVirtualWindow } from '@utils/useVirtualWindow';

interface BreedingPairingSubmitParams {
  sire?: Animal;
  quickSireName?: string;
  dam?: Animal;
  quickDamName?: string;
  bredDateIso: string;
  status: BreedingStatus;
  serviceFeeCents?: number;
  serviceFeeDirection?: ServiceFeeDirection;
  notes: string;
  autoScheduleChores: boolean;
  suppressStatusMessage?: boolean;
  editBreedingBaseRev?: number;
}

export interface BreedingScreenProps {
  activeData: ActiveSpeciesData;
  settings?: WorkspaceSettings;
  onLogBreeding: (params: {
    sire?: Animal;
    quickSireName?: string;
    dam?: Animal;
    quickDamName?: string;
    bredDateIso: string;
    status: BreedingStatus;
    serviceFeeCents?: number;
    serviceFeeDirection?: ServiceFeeDirection;
    notes: string;
    autoScheduleChores: boolean;
    suppressStatusMessage?: boolean;
    editBreeding?: BreedingRecord;
    editBreedingBaseRev?: number;
  }) => Promise<boolean | void> | void;
  onSaveImportedBreedings?: (records: import('../../domain/models').BreedingRecord[]) => Promise<void>;
  onUpdateOutcome: (
    existing: BreedingRecord,
    patch: {
      status: BreedingStatus;
      actualBirthDateIso: string;
      liveCount: number;
      stillbornCount: number;
      fosteredCount: number;
      weanedCount: number;
      weanedDateIso?: string;
      serviceFeeCents?: number;
      serviceFeeDirection?: ServiceFeeDirection;
      ultrasoundDateIso?: string;
      ultrasoundResult?: UltrasoundResult;
      ultrasoundFetalCount?: number;
      ultrasoundProjectedDueIso?: string;
      litterWeightMilestones?: LitterWeightMilestone[];
      notes: string;
      registerJuniorCount: number;
      registerWeanedKitCount?: number;
      offspringDrafts?: Array<Pick<LitterOffspringDraft, 'name' | 'tattoo' | 'sex'>>;
      shiftPostBirthTasksToActualDate?: boolean;
    }
  ) => Promise<boolean | void> | void;
  onGoToHerd?: () => void;
  onRecalculatePostBirthTasks?: (breedingId: string) => Promise<boolean | void> | void;
  onDeleteBreeding: (id: string) => void;
  preselectedGrowthAnimalIds?: string[] | null;
  onConsumePreselectedGrowthAnimalIds?: () => void;
  onSaveTargetWeightCurve?: (
    speciesId: string,
    curve: TargetWeightPoint[]
  ) => Promise<boolean> | boolean;
  onOpenGrowthLab?: () => void;
  onUpdateSettings?: (
    patch: Partial<WorkspaceSettings>,
    options?: { silent?: boolean }
  ) => Promise<void> | void;
}

export type BreedingScreenDeps = ReturnType<typeof useBreedingBindings>;
export type BreedingBindings = BreedingScreenDeps;

export function useBreedingBindings(props: BreedingScreenProps) {
  const {
    activeData,
    settings,
    onGoToHerd,
    onLogBreeding,
    onUpdateOutcome,
    onRecalculatePostBirthTasks,
    onDeleteBreeding,
    preselectedGrowthAnimalIds,
    onConsumePreselectedGrowthAnimalIds,
    onSaveImportedBreedings,
    onSaveTargetWeightCurve,
    onUpdateSettings,
  } = props;

  const { speciesProfile, animals, herdById, breedings, tasks, shows } = activeData;
  const baseId = useId();
  const loggerSectionRef = useRef<HTMLElement | null>(null);
  const [rebreedNotice, setRebreedNotice] = useState<string>('');
  const scrollLoggerIntoView = () => {
    const el = loggerSectionRef.current;
    if (el && typeof el.scrollIntoView === 'function') {
      const reduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    }
  };
  const [editingPairingId, setEditingPairingId] = useState<string | null>(null);
  const editingPairingBaseRevRef = useRef<number | null>(null);
  const editingPairing = useMemo(
    () => (editingPairingId ? breedings.find((b) => b.id === editingPairingId) ?? null : null),
    [breedings, editingPairingId]
  );
  const [includeArchivedParents, setIncludeArchivedParents] = useState(false);
  const [ledgerQuery, setLedgerQuery] = useState('');
  const [ledgerStatusFilter, setLedgerStatusFilter] = useState<'all' | BreedingStatus>('all');
  /** Two-press delete: the first press arms, the second removes. A mis-tap must not lose a litter. */
  const [pendingDeleteBreedingId, setPendingDeleteBreedingId] = useState<string | null>(null);
  const [breedingCertPreview, setBreedingCertPreview] = useState<{
    breeding: BreedingRecord;
    customNotes: string;
  } | null>(null);

  const archivedCount = useMemo(
    () => animals.filter((a) => isAnimalArchived(a)).length,
    [animals]
  );

  // Only a retired animal is out of breeding, and only an archived one is out of the herd. A cull
  // flag alone keeps the animal in the pool until the cull is done: breeders keep using an animal
  // they have flagged for sale, and sometimes one flagged for a terminal cull. A per-user setting
  // for whether cull-flagged animals are offered may come later; today they always are.
  // An animal too young to breed is not offered at all (DEFECT "A KIT COULD BE A PARENT", keeper
  // walk 2026-12-13): a kit from the last litter was listed as a buck and as a doe, so a keeper could
  // record a litter's own sibling as its parent. This is a picker filter, not a submit block: an
  // early breeding that a keeper types in around the app still only warns.
  const isParentCandidate = useCallback(
    (a: (typeof animals)[number]) =>
      a.status !== 'Retired' &&
      (!isAnimalArchived(a) || includeArchivedParents) &&
      !isAnimalNonAdult(a, speciesProfile),
    [includeArchivedParents, speciesProfile]
  );

  const parentCandidates = (sex: 'Male' | 'Female') =>
    animals.filter((a) => a.sex === sex && isParentCandidate(a));

  const males = useMemo(() => parentCandidates('Male'), [animals, isParentCandidate]);
  const females = useMemo(() => parentCandidates('Female'), [animals, isParentCandidate]);

  // No silent default: a blank pair is the honest first-run state, because a wrong sire writes the
  // wrong father into the record and its chores. `canSubmitBreeding` keeps the submit button
  // disabled until the user picks both parents.
  const [
    sireId, setSireId, damId, setDamId, quickAddSire, setQuickAddSire, quickSireName,
    setQuickSireName, quickAddDam, setQuickAddDam, quickDamName, setQuickDamName, bredDateIso,
    setBredDateIso, status, setStatus, serviceFeeDirection, setServiceFeeDirection,
    serviceFeeInput, setServiceFeeInput, autoCascade, setAutoCascade, notes, setNotes,
  ] = useBreedingLoggerForm(males.length === 0, females.length === 0);
  const resolvedCurrency = normalizeCurrencyCode(settings?.currencyCode, 'USD');
  // Draft recovery for a half-typed pairing (not for editing a saved record).
  const breedingDraftKey = `breeding-logger:${speciesProfile.name}`;
  const [breedingDraftRestored, setBreedingDraftRestored] = useState(false);
  const breedingDraftCheckedRef = useRef(false);
  useEffect(() => {
    if (breedingDraftCheckedRef.current) return;
    breedingDraftCheckedRef.current = true;
    const draft = readFormDraft<{
      sireId: string; damId: string; quickSireName: string; quickDamName: string;
      bredDateIso: string; status: BreedingStatus; notes: string;
      serviceFeeDirection: ServiceFeeDirection; serviceFeeInput: string; autoCascade: boolean;
    }>(breedingDraftKey);
    if (!draft || (!draft.sireId && !draft.damId && !draft.quickSireName && !draft.quickDamName && !draft.notes)) return;
    setSireId(draft.sireId || '');
    setDamId(draft.damId || '');
    setQuickAddSire(Boolean(draft.quickSireName));
    setQuickSireName(draft.quickSireName || '');
    setQuickAddDam(Boolean(draft.quickDamName));
    setQuickDamName(draft.quickDamName || '');
    if (draft.bredDateIso) setBredDateIso(draft.bredDateIso);
    if (draft.status) setStatus(draft.status);
    setNotes(draft.notes || '');
    setServiceFeeDirection(draft.serviceFeeDirection ?? 'none');
    setServiceFeeInput(draft.serviceFeeInput || '');
    setAutoCascade(draft.autoCascade !== false);
    setBreedingDraftRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!breedingDraftCheckedRef.current || editingPairingId) return;
    if (!sireId && !damId && !quickSireName && !quickDamName && !notes) {
      clearFormDraft(breedingDraftKey);
      return;
    }
    writeFormDraft(breedingDraftKey, {
      sireId, damId, quickSireName, quickDamName, bredDateIso, status, notes,
      serviceFeeDirection, serviceFeeInput, autoCascade,
    });
  }, [breedingDraftKey, editingPairingId, sireId, damId, quickSireName, quickDamName, bredDateIso, status, notes, serviceFeeDirection, serviceFeeInput, autoCascade]);

  // A parent picked while "Include Archived" was on stays selected (and labeled) after the
  // toggle goes off. Dropping it would silently re-point the form at a different animal.
  const archivedSelection = (id: string, sex: 'Male' | 'Female', candidates: Animal[]): Animal | null =>
    animals.find((a) => a.id === id && a.sex === sex && !candidates.some((c) => c.id === a.id)) ?? null;

  const archivedSireSelection = useMemo(
    () => archivedSelection(sireId, 'Male', males),
    [animals, males, sireId]
  );
  const archivedDamSelection = useMemo(
    () => archivedSelection(damId, 'Female', females),
    [animals, females, damId]
  );

  // Clear a parent that left the candidate list (species switch, Include Archived off) instead of
  // re-pointing the form at the first animal: only a choice the user made may fill a select.
  useEffect(() => {
    if (sireId && !males.some((m) => m.id === sireId) && !archivedSireSelection) {
      setSireId('');
    }
    if (males.length === 0 && !sireId) {
      setQuickAddSire(true);
    }
    if (damId && !females.some((f) => f.id === damId) && !archivedDamSelection) {
      setDamId('');
    }
    if (females.length === 0 && !damId) {
      setQuickAddDam(true);
    }
  }, [males, females, sireId, damId, archivedSireSelection, archivedDamSelection]);

  const clearParentSelection = (clearQuickSire: boolean, clearQuickDam: boolean) => {
    setSireId('');
    setDamId('');
    setQuickAddSire(males.length === 0);
    if (clearQuickSire) setQuickSireName('');
    setQuickAddDam(females.length === 0);
    if (clearQuickDam) setQuickDamName('');
  };

  useSpeciesReset(speciesProfile.name, () => {
    setEditingPairingId(null);
    clearParentSelection(true, true);
    setLedgerQuery('');
    setLedgerStatusFilter('all');
    setRebreedNotice('');
  });

  // A doe's record hands her here so the keeper does not pick her again from the dropdown.
  useEffect(() => {
    if (!preselectedGrowthAnimalIds || preselectedGrowthAnimalIds.length !== 1) return;
    const target = herdById.get(preselectedGrowthAnimalIds[0]);
    if (target && target.sex === 'Female') {
      if (!females.some((f) => f.id === target.id)) setIncludeArchivedParents(true);
      setQuickAddDam(false);
      setDamId(target.id);
      scrollLoggerIntoView();
    }
    onConsumePreselectedGrowthAnimalIds?.();
  }, [preselectedGrowthAnimalIds, herdById, females, onConsumePreselectedGrowthAnimalIds]);

  const loadPairingIntoLogger = useCallback((rec: BreedingRecord) => {
    setEditingPairingId(rec.id);
    editingPairingBaseRevRef.current = typeof rec._rev === 'number' ? rec._rev : null;
    setQuickAddSire(false);
    setQuickSireName('');
    setSireId(rec.sireId);
    setQuickAddDam(false);
    setQuickDamName('');
    setDamId(rec.damId);
    setBredDateIso(rec.bredDateIso);
    setStatus(rec.status);
    setServiceFeeDirection(normalizeServiceFeeDirection(rec.serviceFeeDirection));
    setServiceFeeInput(
      rec.serviceFeeCents && rec.serviceFeeCents > 0
        ? (rec.serviceFeeCents / 100).toFixed(2)
        : ''
    );
    setNotes(rec.notes || '');
    setAutoCascade(true);
  }, []);

  const cancelEditPairing = useCallback(() => {
    setEditingPairingId(null);
    clearParentSelection(true, true);
    setBredDateIso(todayDateIso());
    setStatus('Bred');
    setServiceFeeDirection('none');
    setServiceFeeInput('');
    setNotes('');
    setRebreedNotice('');
    setAutoCascade(true);
  }, [males.length, females.length]);

  const consumedPreselectedBreedingRef = useRef(false);
  useEffect(() => {
    if (consumedPreselectedBreedingRef.current) return;
    consumedPreselectedBreedingRef.current = true;
    let targetId: string | null = null;
    try {
      const ss = getSafeSessionStorage();
      targetId = ss?.getItem(EDIT_PAIRING_SESSION_KEY) ?? null;
      if (targetId) ss?.removeItem(EDIT_PAIRING_SESSION_KEY);
    } catch {
      // Blocked storage: no pairing target; the breeding page opens at the top as before.
      targetId = null;
    }
    if (!targetId) return;
    const target = breedings.find((b) => b.id === targetId);
    if (!target) return;
    loadPairingIntoLogger(target);
    scrollLoggerIntoView()
  }, [breedings, loadPairingIntoLogger]);

  useEffect(() => {
    if (editingPairingId && !breedings.some((b) => b.id === editingPairingId)) {
      setEditingPairingId(null);
    }
  }, [breedings, editingPairingId]);

  const filteredBreedings = useMemo(() => {
    const q = ledgerQuery.trim().toLowerCase();
    return breedings.filter((b) => {
      if (ledgerStatusFilter !== 'all' && b.status !== ledgerStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        b.damName.toLowerCase().includes(q) ||
        b.sireName.toLowerCase().includes(q) ||
        b.status.toLowerCase().includes(q) ||
        b.bredDateIso.toLowerCase().includes(q) ||
        (b.notes || '').toLowerCase().includes(q)
      );
    });
  }, [breedings, ledgerStatusFilter, ledgerQuery]);

  const breedingVirtual = useVirtualWindow({
    itemCount: filteredBreedings.length,
    estimateSize: 96,
    overscan: 6,
    initialFallbackCount: 25,
    resetKey: `${speciesProfile.name}::${ledgerStatusFilter}::${ledgerQuery}`,
  });
  const windowedBreedings = useMemo(
    () =>
      filteredBreedings.length > 0 &&
      breedingVirtual.windowRange.endIndex >= breedingVirtual.windowRange.startIndex
        ? filteredBreedings.slice(
            breedingVirtual.windowRange.startIndex,
            breedingVirtual.windowRange.endIndex + 1
          )
        : [],
    [
      filteredBreedings,
      breedingVirtual.windowRange.startIndex,
      breedingVirtual.windowRange.endIndex,
    ]
  );

  const [
    effectiveWeightUnit,
    weightInputMeta,
    idLabels,
    usingQuickSire,
    usingQuickDam,
    selectedSire,
    selectedDam,
    effectiveSire,
    effectiveDam,
    coiAnalysis,
    geneticsPreview,
    sireProvenance,
    damProvenance,
    pairingCarrierRisks,
    resolvedSchedule,
    previewTasks,
    stalePostBirthByBreedingId,
    canSubmitBreeding,
  ] = useBreedingPairingPreview(
    speciesProfile, settings, animals, herdById, breedings, tasks, males, females,
    sireId, damId, quickAddSire, quickSireName, quickAddDam, quickDamName,
    bredDateIso, status, editingPairing
  );

  const [
    editingRecord,
    closeOutcomeModal,
    outcomeDialogRef,
    outcomeSubmitLock,
    outStatus,
    setOutStatus,
    outBirthIso,
    setOutBirthIso,
    outLive,
    setOutLive,
    outStillborn,
    setOutStillborn,
    outFostered,
    setOutFostered,
    outWeaned,
    setOutWeaned,
    outWeanedDateIso,
    setOutWeanedDateIso,
    outRegisterCount,
    setOutRegisterCount,
    outAddKitsToHerd,
    setOutAddKitsToHerd,
    outUltrasoundDateIso,
    setOutUltrasoundDateIso,
    outUltrasoundResult,
    setOutUltrasoundResult,
    outUltrasoundFetalCount,
    setOutUltrasoundFetalCount,
    outUltrasoundProjectedDueIso,
    setOutUltrasoundProjectedDueIso,
    outNotes,
    setOutNotes,
    outMilestones,
    setOutMilestones,
    outOffspringDrafts,
    setOutOffspringDrafts,
    outOverrideInput,
    setOutOverrideInput,
    outConflictError,
    setOutConflictError,
    outShiftPostBirthTasks,
    setOutShiftPostBirthTasks,
    weanedKitBusyId,
    weanedKitsResultByBreedingId,
    kindlingKitsResultByBreedingId,
    existingLitterKits,
    outKitInheritance,
    addWeanedKitsToHerd,
    litterTattooConflicts,
    hasLitterTattooConflict,
    outcomeStalePostBirth,
    outcomeMissedCleanupCount,
    openOutcomeModal,
    outKitCount,
    syncOffspringDraftCount,
    submitOutcome,
  ] = useBreedingOutcomeModal(
    animals, herdById, speciesProfile, idLabels, effectiveWeightUnit, damId, tasks, onUpdateOutcome
  );

  const breedingSubmitLock = useAsyncSubmitLock({ postSettleCooldownMs: 300 });
  const recalcTasksLock = useAsyncKeyedLock();


  const handleLogSubmit = async (e: React.FormEvent): Promise<boolean | null> => {
    e.preventDefault();
    if (!canSubmitBreeding) return null;
    let result: boolean | null = null;
    await breedingSubmitLock.runLocked(async () => {
      const params: BreedingPairingSubmitParams = {
        sire: usingQuickSire ? undefined : selectedSire,
        quickSireName: usingQuickSire ? quickSireName.trim() : undefined,
        dam: usingQuickDam ? undefined : selectedDam,
        quickDamName: usingQuickDam ? quickDamName.trim() : undefined,
        bredDateIso,
        status,
        serviceFeeDirection,
        serviceFeeCents: serviceFeeDirection === 'none' ? 0 : parseMoneyToCents(serviceFeeInput),
        notes,
        autoScheduleChores: autoCascade,
        suppressStatusMessage: true,
      };
      if (editingPairing) {
        const updated = await onLogBreeding({
          ...params,
          editBreeding: editingPairing,
          editBreedingBaseRev: editingPairingBaseRevRef.current ?? undefined,
        });
        result = updated !== false;
        if (result) editingPairingBaseRevRef.current = null;
        return;
      }
      const ok = await onLogBreeding(params);
      if (ok === false) {
        result = false;
        return;
      }
      result = true;
      clearFormDraft(breedingDraftKey);
      setBreedingDraftRestored(false);
      setNotes('');
      setServiceFeeDirection('none');
      setServiceFeeInput('');
      // Clear the logged pair, date and status too, so the next tap logs a new pairing instead of
      // a duplicate of the one just saved.
      clearParentSelection(usingQuickSire, usingQuickDam);
      setBredDateIso(todayDateIso());
      setStatus('Bred');
      setRebreedNotice('');
    });
    return result;
  };

  const handleLoadPairingFromMatrix = useCallback(
    (nextSireId: string, nextDamId: string) => {
      setQuickAddSire(false);
      setQuickAddDam(false);
      setRebreedNotice('');
      setSireId(nextSireId);
      setDamId(nextDamId);
      scrollLoggerIntoView()
    },
    []
  );

  const handleRebreedPair = useCallback(
    (request: RebreedPairRequest) => {
      const localToday = todayDateIso();
      const targetDam = request.damId ? herdById.get(request.damId) : undefined;
      const targetSire = request.sireId ? herdById.get(request.sireId) : undefined;
      const effectiveSchedule = resolveEffectiveSpeciesProfileForBreeding(
        speciesProfile,
        targetDam,
        targetSire
      );
      const result = evaluateRebreedPrefill({
        request,
        activeSpecies: speciesProfile.name,
        animals,
        breedings,
        todayIso: localToday,
        damRestDays: effectiveSchedule.profile.rebreedDaysAfterBirth,
      });
      // Always clear editing mode and leftover fields so saving creates a clean NEW record.
      setEditingPairingId(null);
      editingPairingBaseRevRef.current = null;
      setBreedingDraftRestored(false);
      setNotes('');
      setServiceFeeDirection('none');
      setServiceFeeInput('');
      setQuickAddSire(false);
      setQuickAddDam(false);
      setQuickSireName('');
      setQuickDamName('');
      setSireId(result.sireId);
      setDamId(result.damId);
      setBredDateIso(localToday);
      setStatus('Bred');
      setRebreedNotice(result.notice);
      scrollLoggerIntoView();
      if (typeof document !== 'undefined') {
        const heading = document.getElementById('pairing-logger-heading');
        if (heading instanceof HTMLElement) {
          heading.focus({ preventScroll: true });
        }
      }
    },
    [animals, breedings, herdById, speciesProfile]
  );

  return {
    activeData,
    addWeanedKitsToHerd,
    animals,
    archivedCount,
    autoCascade,
    baseId,
    bredDateIso,
    breedingCertPreview,
    breedingDraftRestored,
    breedingSubmitLock,
    breedingVirtual,
    breedings,
    canSubmitBreeding,
    closeOutcomeModal,
    coiAnalysis,
    damId,
    damProvenance,
    cancelEditPairing,
    editingPairing,
    editingRecord,
    effectiveWeightUnit,
    females,
    filteredBreedings,
    geneticsPreview,
    handleLoadPairingFromMatrix,
    handleRebreedPair,
    handleLogSubmit,
    hasLitterTattooConflict,
    herdById,
    idLabels,
    includeArchivedParents,
    kindlingKitsResultByBreedingId,
    ledgerQuery,
    ledgerStatusFilter,
    litterTattooConflicts,
    loggerSectionRef,
    males,
    notes,
    onConsumePreselectedGrowthAnimalIds,
    onDeleteBreeding,
    onGoToHerd,
    onLogBreeding,
    onRecalculatePostBirthTasks,
    onSaveImportedBreedings,
    onSaveTargetWeightCurve,
    onUpdateOutcome,
    onUpdateSettings,
    openOutcomeModal,
    outKitCount,
    outAddKitsToHerd,
    setAddKitsToHerd: setOutAddKitsToHerd,
    outBirthIso,
    outExistingLitterKitCount: existingLitterKits.length,
    outKitInheritance,
    outConflictError,
    outFostered,
    outLive,
    outMilestones,
    outNotes,
    outOffspringDrafts,
    outOverrideInput,
    outRegisterCount,
    outShiftPostBirthTasks,
    outStatus,
    outStillborn,
    outUltrasoundDateIso,
    outUltrasoundFetalCount,
    outUltrasoundProjectedDueIso,
    outUltrasoundResult,
    outWeaned,
    outWeanedDateIso,
    outcomeDialogRef,
    outcomeMissedCleanupCount,
    outcomeStalePostBirth,
    outcomeSubmitLock,
    pairingCarrierRisks,
    pendingDeleteBreedingId,
    preselectedGrowthAnimalIds,
    previewTasks,
    quickDamName,
    quickSireName,
    recalcTasksLock,
    rebreedNotice,
    resolvedCurrency,
    resolvedSchedule,
    selectedDam,
    selectedSire,
    serviceFeeDirection,
    serviceFeeInput,
    setAutoCascade,
    setBredDateIso,
    setBreedingCertPreview,
    setDamId,
    setIncludeArchivedParents,
    setLedgerQuery,
    setLedgerStatusFilter,
    setNotes,
    setOutBirthIso,
    setOutConflictError,
    setOutFostered,
    setOutLive,
    setOutMilestones,
    setOutNotes,
    setOutOffspringDrafts,
    setOutOverrideInput,
    setOutShiftPostBirthTasks,
    setOutStatus,
    setOutStillborn,
    setOutUltrasoundDateIso,
    setOutUltrasoundFetalCount,
    setOutUltrasoundProjectedDueIso,
    setOutUltrasoundResult,
    setOutWeaned,
    setOutWeanedDateIso,
    setPendingDeleteBreedingId,
    setQuickAddDam,
    setQuickAddSire,
    setQuickDamName,
    setQuickSireName,
    setServiceFeeDirection,
    setServiceFeeInput,
    setSireId,
    setStatus,
    settings,
    shows,
    sireId,
    archivedSireSelection,
    archivedDamSelection,
    sireProvenance,
    speciesProfile,
    stalePostBirthByBreedingId,
    status,
    submitOutcome,
    syncOffspringDraftCount,
    tasks,
    usingQuickDam,
    usingQuickSire,
    weanedKitBusyId,
    weanedKitsResultByBreedingId,
    weightInputMeta,
    windowedBreedings,
  };
}
