/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The form for adding or editing one animal, with sire and dam choices limited to the same species so a cross-species parent cannot be picked by accident.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Species-Isolated Animal Registry Editor Modal.
 *
 * Strictly filters Sire and Dam candidates to the animal's exact `species` AND validates
 * against pedigree cycles (`wouldCreateCycle`). Includes classic phenotype-to-genotype
 * baseline presets (`New Zealand Red -> A_ B_ C_ D_ ee ww`, etc.) when editing Rabbits.
 */

import { X } from 'lucide-react';
import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  useAnimalEditorModalState,
} from './animalEditor/useAnimalEditorModalState';
import { useAnimalEditorRules } from './animalEditor/useAnimalEditorRules';
import {
  ICON_ACTION_REST,
  MUTED_TEXT_XS_CLASS,
} from './animalEditor/animalEditorClasses';
import { EarNumberCollisionDialog } from './animalEditor/EarNumberCollisionDialog';
import { AnimalEditorOffloadPrompt } from './animalEditor/AnimalEditorOffloadPrompt';
import { AnimalEditorPhotoSection } from './animalEditor/AnimalEditorPhotoSection';
import { AnimalEditorSpeciesFields } from './animalEditor/AnimalEditorSpeciesFields';
import {
  AnimalEditorCustomFieldsSection,
  customFieldsToDraftMap,
  type CustomFieldDraftMap,
} from './animalEditor/AnimalEditorCustomFieldsSection';
import { sanitizeAnimalCustomFields } from '../domain/customSpeciesFields';
import {
  AnimalEditorOptionalDetailsFields,
  AnimalEditorDetailsFields,
} from './animalEditor/AnimalEditorDetailsFields';
import {
  AnimalEditorBasicsFields,
  AnimalEditorParentsFields,
} from './animalEditor/AnimalEditorBasicFields';
import { AnimalEditorFooter } from './animalEditor/AnimalEditorFooter';
import { AnimalEditorSaveFeedback } from './animalEditor/AnimalEditorSaveFeedback';
import {
  resolveHerdBreedSpelling,
} from '../domain/breedSpelling';
import { buildLittermateDraft } from '../domain/cloneLittermateDraft';
import type { ShowEvent, WorkspaceSnapshot } from '../domain/models';
import { isValidCalendarIsoDate } from '../domain/animalTimeline';
import { ModuleOwned } from './ModuleOwned';
import { AdminQuickAddPanel } from './AdminQuickAddPanel';
import {
  deceasedBeforeBirthDateMessage,
  duplicateTattooMessage,
  futureBirthDateMessage,
  parentBirthOrderMessage,
  grandChampionEntryMessage,
  missingIdentityMessage,
  showLegsEntryMessage,
} from '../domain/models/animalEditorGuards';
import { hasShowWithJudgeResult } from '../domain/showResults';
import {
  todayDateIso,
} from '../domain/models/helpers';
import {
  AnimalSaveDraft,
  ConcurrentEditConflictError,
} from '../domain/animalConflicts';
import {
  evaluateWithdrawalDispositionWarning,
} from '../domain/alerts';
import {
  reconcileCarrierTraitLists,
} from '../domain/carrierGenetics';
import {
  parseGenotypeString,
} from '../domain/geneticsEngine';
import {
  ImageOptimizationPresetId,
  OptimizedImagePayload,
} from '../domain/imageOptimizationSpec';
import {
  Animal,
  BiologicalSex,
  CageLocation,
  CareLog,
  SpeciesProfile,
  WeightUnit,
} from '../domain/models';
import {
  parseWeightInputToGrams,
} from '../domain/models/weightInput';
import { clearFormDraft, readFormDraft, writeFormDraft } from '../domain/models/helpers';
import { DialogScrollBody, DialogShell } from './DialogShell';
import {
  AnimalEditorRemoteUpdateBanner,
  AnimalEditorIdentityFields,
  AnimalEditorDuplicateNote,
  AnimalEditorSexAndStatusFields,
} from './herd/AnimalEditorSections';
import { NextTattooChip } from './common/NextTattooChip';
import { DuplicateAnimalHint } from './common/DuplicateAnimalHint';
import { findSimilarExistingAnimals } from '../domain/duplicateAnimalHint';

export const parseMoneyToCents = (raw: string): number => {
  const parsed = Number.parseFloat(raw.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.round(parsed * 100);
};

interface AnimalEditorModalProps {
  initialAnimal: Animal | null;
  /** The workspace restore stamp when the editor opened, so a later restore stops a stale save. */
  workspaceRestoreAtIso?: string;
  speciesProfile: SpeciesProfile;
  speciesAnimals: Animal[];
  speciesCages: CageLocation[];
  animalCareLogs?: CareLog[];
  animalShows?: ShowEvent[];
  preferredUnit: WeightUnit;
  currencyCode?: string;
  optimizationPresetId?: ImageOptimizationPresetId;
  defaultBreederName: string;
  defaultOwnerName: string;
  forcedSex?: BiologicalSex;
  opfsSupported?: boolean;
  autoOffloadRetiredToOpfs?: boolean;
  onSave: (
    draft: AnimalSaveDraft,
    pendingPhotos?: Array<OptimizedImagePayload & { caption?: string }>
  ) => Promise<string | null | void> | string | void;
  onOffloadRetiredAnimal?: (animalId: string) => Promise<void> | void;
  onSetAutoOffloadRetired?: (enabled: boolean) => void;
  onDelete?: (animal: Animal) => Promise<boolean | void> | boolean | void;
  /** The live workspace, so the delete screen counts real records (DEF-DEL-INUSE). */
  deleteSnapshot?: () => WorkspaceSnapshot;
  /** The live workspace, for the admin-owned Quick Add panel on the Add screen only. */
  quickAddSnapshot?: WorkspaceSnapshot;
  /** Refreshes the herd snapshot after Quick Add writes or clears qadd rows directly. */
  onQuickAddRefresh?: () => Promise<void> | void;
  /** Archive instead of deleting: the recommended choice on the delete screen. */
  onArchive?: (animal: Animal) => Promise<void> | void;
  /** Opens this species' settings, where the uniqueness level is changed. */
  onOpenSpeciesSettings?: () => void;
  /**
   * Saves the unit the keeper picked as this species' default, so the next animal opens in it.
   * Called once, after a save that used a different unit from the species default.
   */
  onRememberWeightUnit?: (unit: WeightUnit) => void | Promise<void>;
  /** Opens Recovery & Backups from the save-failure alert while this editor is open. */
  onOpenRecoveryBackups?: () => void;
  /** Opens an existing matching animal record from the duplicate hint (new-animal mode only). */
  onOpenExistingAnimal?: (animalId: string) => void;
  onClose: () => void;
}

export function AnimalEditorModal({
  initialAnimal,
  workspaceRestoreAtIso,
  speciesProfile,
  speciesAnimals,
  speciesCages,
  animalCareLogs,
  animalShows = [],
  preferredUnit,
  currencyCode,
  optimizationPresetId,
  defaultBreederName,
  defaultOwnerName,
  forcedSex,
  opfsSupported = false,
  autoOffloadRetiredToOpfs = false,
  onSave,
  onOffloadRetiredAnimal,
  onSetAutoOffloadRetired,
  onDelete,
  deleteSnapshot,
  quickAddSnapshot,
  onQuickAddRefresh,
  onArchive,
  onOpenSpeciesSettings,
  onRememberWeightUnit,
  onOpenRecoveryBackups,
  onOpenExistingAnimal,
  onClose,
}: AnimalEditorModalProps) {
  const modalState = useAnimalEditorModalState({
    a: initialAnimal,
    b: workspaceRestoreAtIso,
    c: speciesProfile,
    d: speciesAnimals,
    e: animalCareLogs,
    f: preferredUnit,
    g: currencyCode,
    h: optimizationPresetId,
    i: defaultBreederName,
    j: defaultOwnerName,
    k: forcedSex,
    l: onClose,
  });
  const { form, state } = modalState;
  const {
    tattoo, setTattoo, name, setName, breed, setBreed, variety, setVariety, sex, setSex, status, setStatus,
    archived, setArchived, needsAttention, setNeedsAttention, pedigreePending, pedigreeRequestedDate, includeArchivedParents, setIncludeArchivedParents, birthDateIso, setBirthDateIso, weightInput, setWeightInput, genotypeRaw, setGenotypeRaw,
    showLocusBuilder, setShowLocusBuilder, rufusLevel, setRufusLevel, stagedPreset, setStagedPreset, stagedPresetChecks, setStagedPresetChecks, suspectedCarrierOf, setSuspectedCarrierOf, confirmedCarrierOf, setConfirmedCarrierOf,
    clearedCarrierOf, setClearedCarrierOf, registrationNumber, setRegistrationNumber, grandChampionNumber, setGrandChampionNumber, legsCount, setLegsCount, cageLocation, setCageLocation, breederName, setBreederName,
    ownerName, setOwnerName, ownershipType, setOwnershipType, culled, setCulled, cullKind, setCullKind, cullDateIso, setCullDateIso, cullReason, setCullReason, deceasedDateIso, setDeceasedDateIso,
    deathCause, setDeathCause, soldDateIso, setSoldDateIso, salePriceInput, setSalePriceInput, purchaseCostInput, setPurchaseCostInput, buyerName, setBuyerName, forSale, setForSale,
    askingPriceInput, setAskingPriceInput, saleNotes, setSaleNotes, sireId, setSireId, damId, setDamId, notes, setNotes,
  } = form;
  const {
    a: isEditing, b: pendingOffloadPrompt, c: setPendingOffloadPrompt, d: pendingWithdrawalWarning, e: setPendingWithdrawalWarning, f: pendingCapacityWarning, g: setPendingCapacityWarning, h: rememberAutoOffload, i: setRememberAutoOffload, j: offloadingNow, k: setOffloadingNow, l: submitLock, m: activeWithdrawal,
    n: weightUnit, o: setWeightUnit, p: weightMeta, q: weightError, r: birthDateParts, s: setBirthDateParts, t: lastEmittedBirthDateIsoRef, u: birthPickerInputRef, v: birthMonthInputRef, w: birthDayInputRef, x: birthYearInputRef, y: selectBirthDatePart, z: handleBirthDatePartChange, A: openBirthDatePicker,
    B: showsEnabled, C: idLabels, D: resolvedCurrency, E: confirmDelete, F: setConfirmDelete, G: pendingEarNumberCollisions, H: setPendingEarNumberCollisions, I: submitGuardError, J: setSubmitGuardError, K: saveFailureAlertRef, L: concurrentConflict, M: setConcurrentConflict, N: nameInputRef, O: nameFieldError, P: setNameFieldError, Q: grandChampionFieldError, R: setGrandChampionFieldError, S: legsFieldError, T: setLegsFieldError, U: pendingDuplicateTattoo, V: setPendingDuplicateTattoo, W: duplicateTattooAlertRef, X: duplicateTattooSaveAnywayRef, Y: ageWarning,
    Z: openedAnimalBaseRef, a1: openedRestoreAtIsoRef, b1: openedAnimalBaseForSave, c1: remoteUpdatedWhileOpen, d1: sampleManagedIds, e1: applyLatestRemoteAnimalToForm,
    f1: stagedPhotos, g1: setStagedPhotos, h1: photosOffNotice, i1: isOptimizingPhotos, j1: photoError, k1: photoInputRef, l1: activePreset, m1: baseId,
    n1: confirmDiscard, o1: setConfirmDiscard, p1: deletedNotice, q1: setDeletedNotice, r1: confirmDiscardRowRef, s1: lastEditedFieldRef, t1: returnToEditedField, u1: requestClose, v1: dialogRef, w1: handleSelectModalPhotos,
  } = state;

  const speciesCustomFields = speciesProfile.customFields;
  const [customFieldDraft, setCustomFieldDraft] = useState<CustomFieldDraftMap>(() =>
    customFieldsToDraftMap(speciesCustomFields, initialAnimal?.customFields)
  );
  const [customFieldErrors, setCustomFieldErrors] = useState<Record<string, string>>({});
  const [cloneStatusMessage, setCloneStatusMessage] = useState('');
  const cloneAfterSaveRef = useRef(false);
  const editorFormRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    setCustomFieldDraft(customFieldsToDraftMap(speciesCustomFields, initialAnimal?.customFields));
    setCustomFieldErrors({});
  }, [initialAnimal?.id, speciesProfile.name, speciesCustomFields]);

  const handleCustomFieldChange = (fieldId: string, value: string) => {
    setCustomFieldDraft((prev) => ({ ...prev, [fieldId]: value }));
    setCustomFieldErrors((prev) => {
      if (!prev[fieldId]) return prev;
      const next = { ...prev };
      delete next[fieldId];
      return next;
    });
  };

  const rules = useAnimalEditorRules({
    a: form,
    b: initialAnimal,
    c: speciesProfile,
    d: speciesAnimals,
    e: speciesCages,
    f: isEditing,
  });
  const {
    a: herdById, b: cagesEnabled, c: cagesOccupancySummary, d: matchedCageEval, e: wasAlreadyOccupyingTargetCage, f: willOccupyAfterSave, g: liveCageCapacityWarning,
    h: archivedParentCount, i: sireCandidates, j: damCandidates, k: currentSireObj, l: currentDamObj, m: hasMismatchedCurrentSire, n: hasMismatchedCurrentDam,
    o: breedSpellingSuggestion, p: offspringParentConstraints, q: sexChangeMismatchError, r: excludeSelfIds, s: earNumberLevel, t: earNumberCollisions, u: allSameSpeciesTattooPeers, v: projectedCoi,
    w: speciesGeneticsSpec, x: speciesVarietyPresets, y: parsedLocusPairsByCode, z: liveHomozygousClearances, A: carrierTraitSuggestions,
    B: handleSelectVarietyPreset, C: applyAnimalEditorPreset, D: handleClearedTraitsChange, E: updateClearedProof,
  } = rules;

  const deferredName = useDeferredValue(name);
  const deferredTattoo = useDeferredValue(tattoo);
  const duplicateSuggestions = useMemo(() => {
    if (initialAnimal) return [];
    const matches = findSimilarExistingAnimals(
      { name: deferredName, tattoo: deferredTattoo, species: speciesProfile.name },
      speciesAnimals,
      { sampleManagedIds }
    );
    if (allSameSpeciesTattooPeers.length === 0) return matches;
    const shownTattooPeerIds = new Set(allSameSpeciesTattooPeers.map((p) => p.id));
    return matches.filter(
      (s) => !(s.reason === 'exact_tattoo' && shownTattooPeerIds.has(s.animal.id))
    );
  }, [
    initialAnimal,
    deferredName,
    deferredTattoo,
    speciesProfile.name,
    speciesAnimals,
    sampleManagedIds,
    allSameSpeciesTattooPeers,
  ]);

  // Typed birth-date parts that are partial or impossible must be named, never saved as unset.
  const birthDateTouched = Boolean(
    birthDateParts.month || birthDateParts.day || birthDateParts.year
  );
  const birthDateError =
    birthDateTouched && !birthDateIso
      ? 'That birth date could not be read. Type a real date like 03 / 14 / 2026, or clear all three boxes for no birth date.'
      : null;
  // Back and Escape must not throw away typed fields. One snapshot of everything the keeper can type
  // decides whether there is anything to lose, and the warning below names the animal.
  const typedSnapshot = JSON.stringify([
    tattoo, name, breed, variety, sex, status, archived, birthDateIso, weightInput, genotypeRaw,
    registrationNumber, legsCount, cageLocation, breederName, ownerName, culled, cullKind,
    cullDateIso, cullReason, deceasedDateIso, deathCause, soldDateIso, salePriceInput,
    purchaseCostInput, buyerName, forSale, askingPriceInput, saleNotes, sireId, damId, notes,
    pedigreePending, pedigreeRequestedDate,
  ]);
  const openedSnapshotRef = useRef(typedSnapshot);
  // Draft recovery: typed fields persist on this device across a refresh or interruption, and
  // come back with a notice. Saving or discarding clears the draft; photos are not drafted.
  const draftKey = `animal-editor:${speciesProfile.name}:${initialAnimal?.id ?? 'new'}`;
  const [draftRestored, setDraftRestored] = useState(false);
  const draftCheckedRef = useRef(false);
  useEffect(() => {
    if (draftCheckedRef.current) return;
    draftCheckedRef.current = true;
    const draft = readFormDraft<{ fields: unknown[]; weightUnit?: WeightUnit }>(draftKey);
    if (!draft || !Array.isArray(draft.fields) || (draft.fields.length !== 31 && draft.fields.length !== 33)) return;
    if (JSON.stringify(draft.fields) === openedSnapshotRef.current) return;
    const f = draft.fields as never[];
    setTattoo(f[0]); setName(f[1]); setBreed(f[2]); setVariety(f[3]); setSex(f[4]);
    setStatus(f[5]); setArchived(f[6]); setBirthDateIso(f[7]); setWeightInput(f[8]);
    setGenotypeRaw(f[9]); setRegistrationNumber(f[10]); setLegsCount(f[11]);
    setCageLocation(f[12]); setBreederName(f[13]); setOwnerName(f[14]); setCulled(f[15]);
    setCullKind(f[16]); setCullDateIso(f[17]); setCullReason(f[18]); setDeceasedDateIso(f[19]);
    setDeathCause(f[20]); setSoldDateIso(f[21]); setSalePriceInput(f[22]);
    setPurchaseCostInput(f[23]); setBuyerName(f[24]); setForSale(f[25]);
    setAskingPriceInput(f[26]); setSaleNotes(f[27]); setSireId(f[28]); setDamId(f[29]);
    setNotes(f[30]);
    if (f.length >= 33) {
      form.setPedigreePending(Boolean(f[31]));
      form.setPedigreeRequestedDate(typeof f[32] === 'string' ? f[32] : '');
    }
    if (draft.weightUnit) setWeightUnit(draft.weightUnit);
    setDraftRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!draftCheckedRef.current) return;
    if (typedSnapshot === openedSnapshotRef.current) {
      clearFormDraft(draftKey);
      return;
    }
    writeFormDraft(draftKey, { fields: JSON.parse(typedSnapshot), weightUnit });
  }, [typedSnapshot, weightUnit, draftKey]);
  const executeSave = async (forceConcurrentOverwrite = false, markNeedsFixLater = false) => {
    if (!markNeedsFixLater && earNumberCollisions.length > 0) {
      // Never a refused save: the dialog offers Edit, the species settings and Add anyway.
      setPendingEarNumberCollisions(earNumberCollisions);
      return;
    }
    const cleanRequestedDate = pedigreeRequestedDate.trim();
    if (pedigreePending && cleanRequestedDate && !isValidCalendarIsoDate(cleanRequestedDate)) {
      cloneAfterSaveRef.current = false;
      setSubmitGuardError('Enter a valid pedigree requested date (YYYY-MM-DD).');
      return;
    }
    setSubmitGuardError(null);
    setConcurrentConflict(null);
    setPendingWithdrawalWarning(null);
    setPendingCapacityWarning(null);
    await submitLock.runLocked(async () => {
      const reconciled = reconcileCarrierTraitLists(
        suspectedCarrierOf,
        confirmedCarrierOf,
        clearedCarrierOf
      );
      const wasRetired = Boolean(
        initialAnimal && (initialAnimal.status === 'Sold' || initialAnimal.status === 'Deceased')
      );
      const becomingRetired =
        (status === 'Sold' || status === 'Deceased') &&
        !wasRetired &&
        !initialAnimal?.offloadedColdKey;

      const nextCustomFieldErrors: Record<string, string> = {};
      const mergedCustomFieldsRaw: Record<string, string | number | boolean> = {
        ...(initialAnimal?.customFields ?? {}),
      };
      for (const def of speciesCustomFields ?? []) {
        const rawText = (customFieldDraft[def.id] ?? '').trim();
        if (!rawText) {
          delete mergedCustomFieldsRaw[def.id];
          continue;
        }
        if (def.type === 'number') {
          const parsed = /^-?\d+(?:\.\d+)?$/.test(rawText) ? Number(rawText) : NaN;
          if (!Number.isFinite(parsed)) {
            nextCustomFieldErrors[def.id] = rawText.includes('#')
              ? 'Use a plain decimal number (pound#ounce weights are not converted here).'
              : 'Enter a valid number.';
            continue;
          }
          mergedCustomFieldsRaw[def.id] = parsed;
        } else if (def.type === 'yesno') {
          mergedCustomFieldsRaw[def.id] = rawText === 'Yes' || rawText === 'true';
        } else {
          mergedCustomFieldsRaw[def.id] = rawText;
        }
      }
      if (Object.keys(nextCustomFieldErrors).length > 0) {
        cloneAfterSaveRef.current = false;
        setCustomFieldErrors(nextCustomFieldErrors);
        setSubmitGuardError('Fix the highlighted custom field values before saving.');
        return;
      }
      const nextCustomFields = sanitizeAnimalCustomFields(
        speciesCustomFields,
        mergedCustomFieldsRaw
      );

      let savedResult: string | null | void = undefined;
      try {
        savedResult = await onSave(
          {
            id: initialAnimal?.id,
            createdAt: initialAnimal?.createdAt,
            _concurrentBase: openedAnimalBaseForSave(),
            _forceConcurrentOverwrite: forceConcurrentOverwrite || undefined,
            tattoo: tattoo.trim(),
            name: name.trim(),
            species: speciesProfile.name, // Strictly locked to active species
            breed: resolveHerdBreedSpelling(speciesAnimals, breed, initialAnimal?.breed || ''),
            variety: variety.trim(),
            sex,
            status,
            archived,
            needsAttention,
            // Add anyway sets the marker; editing the number is what clears it.
            needsFixLater:
              markNeedsFixLater ||
              (initialAnimal?.needsFixLater && tattoo.trim() === initialAnimal.tattoo)
                ? true
                : undefined,
            pedigreePending: pedigreePending ? true : undefined,
            pedigreeRequestedDate:
              pedigreePending && isValidCalendarIsoDate(pedigreeRequestedDate.trim())
                ? pedigreeRequestedDate.trim()
                : undefined,
            birthDateIso,
            weightGrams: parseWeightInputToGrams(weightInput, weightUnit),
            genotype: parseGenotypeString(genotypeRaw, speciesProfile.name),
            genotypeRaw: genotypeRaw.trim(),
            rufusLevel,
            suspectedCarrierOf: reconciled.suspectedCarrierOf,
            confirmedCarrierOf: reconciled.confirmedCarrierOf,
            clearedCarrierOf: reconciled.clearedCarrierOf,
            registrationNumber: registrationNumber.trim(),
            grandChampionNumber: grandChampionNumber.trim(),
            legsCount: Math.max(0, Number(legsCount) || 0),
            cageLocation: cageLocation.trim(),
            breederName: breederName.trim(),
            ownerName: ownerName.trim(),
            ownershipType,
            culled,
            cullKind: culled ? cullKind : undefined,
            cullDateIso: culled ? cullDateIso : '',
            cullReason: culled ? cullReason.trim() : '',
            deceasedDateIso: status === 'Deceased' ? deceasedDateIso : initialAnimal?.deceasedDateIso || '',
            deathCause: status === 'Deceased' ? deathCause.trim() : initialAnimal?.deathCause || '',
            soldDateIso: status === 'Sold' ? soldDateIso : initialAnimal?.soldDateIso || '',
            salePriceCents: status === 'Sold' ? parseMoneyToCents(salePriceInput) : initialAnimal?.salePriceCents || 0,
            purchaseCostCents: parseMoneyToCents(purchaseCostInput),
            buyerName: status === 'Sold' ? buyerName.trim() : initialAnimal?.buyerName || '',
            forSale:
              forSale &&
              status !== 'Sold' &&
              status !== 'Deceased' &&
              status !== 'Archived' &&
              !archived &&
              ownershipType !== 'Reference',
            askingPriceCents: parseMoneyToCents(askingPriceInput),
            saleNotes: saleNotes.trim(),
            sireId,
            damId,
            notes: notes.trim(),
            deletedAtIso: initialAnimal?.deletedAtIso,
            weanedDateIso: initialAnimal?.weanedDateIso,
            importBatchId: initialAnimal?.importBatchId,
            ...(nextCustomFields ? { customFields: nextCustomFields } : {}),
            offloadedColdKey: initialAnimal?.offloadedColdKey,
            offloadedAtIso: initialAnimal?.offloadedAtIso,
          },
          stagedPhotos.length > 0 ? stagedPhotos : undefined
        );
      } catch (err) {
        // Surfaces concurrent-edit conflict or save error in modal UI.
        if (err instanceof ConcurrentEditConflictError) {
          cloneAfterSaveRef.current = false;
          setConcurrentConflict({
            conflictingFields: err.conflictingFields,
            mergedRemoteFields: err.mergedRemoteFields,
            overwriteFields: err.overwriteFields,
            remoteAnimal: err.remoteAnimal,
            message: err.message,
            reloadOnly: err.reloadOnly,
          });
          return;
        }
        cloneAfterSaveRef.current = false;
        setSubmitGuardError(
          'Could not save this record. Your typed entries are still here. Open Recovery & Backups to export a backup or free space, then try again.'
        );
        return;
      }

      if (savedResult === null) {
        cloneAfterSaveRef.current = false;
        setSubmitGuardError(
          'Could not save record to browser storage — your typed entries have been kept intact. Open Recovery & Backups to export or free space, then try again.'
        );
        return;
      }

      // The keeper picked a unit for this animal: keep it as the species default, so the next
      // animal opens in the same unit. The species settings still change it at any time.
      // A failed preference write never fails the save: the animal is already stored.
      if (weightUnit !== preferredUnit)
        try {
          await onRememberWeightUnit?.(weightUnit);
        } catch {
          // Not worth the keeper's attention: the animal is saved and the unit is already stored.
        }

      const savedId =
        typeof savedResult === 'string' && savedResult.trim()
          ? savedResult.trim()
          : initialAnimal?.id || '';

      if (becomingRetired && opfsSupported && onOffloadRetiredAnimal && savedId) {
        cloneAfterSaveRef.current = false;
        if (autoOffloadRetiredToOpfs) {
          setOffloadingNow(true);
          try {
            await onOffloadRetiredAnimal(savedId);
          } finally {
            setOffloadingNow(false);
          }
          clearFormDraft(draftKey);
          onClose();
          return;
        }
        clearFormDraft(draftKey);
        setPendingOffloadPrompt({
          animalId: savedId,
          animalName: name.trim(),
          status,
        });
        return;
      }

      const shouldClone = cloneAfterSaveRef.current && !isEditing;
      cloneAfterSaveRef.current = false;
      const savedName = name.trim() || tattoo.trim() || speciesProfile.name;

      clearFormDraft(draftKey);
      if (shouldClone) {
        const cloned = buildLittermateDraft({
          species: speciesProfile.name,
          breed: resolveHerdBreedSpelling(speciesAnimals, breed, ''),
          variety: variety.trim(),
          birthDateIso,
          sireId,
          damId,
          cageLocation: cageLocation.trim(),
          breederName: breederName.trim(),
        });
        setName(cloned.name);
        setTattoo(cloned.tattoo);
        setRegistrationNumber(cloned.registrationNumber);
        setGrandChampionNumber('');
        setLegsCount('0');
        setBreed(cloned.breed);
        setVariety(cloned.variety);
        setBirthDateIso(cloned.birthDateIso);
        setSireId(cloned.sireId);
        setDamId(cloned.damId);
        setCageLocation(cloned.cageLocation);
        setBreederName(cloned.breederName);
        setSex('Unknown');
        setStatus('Active');
        setArchived(false);
        setNeedsAttention(false);
        setCulled(false);
        setCullKind('Soft');
        setCullDateIso('');
        setCullReason('');
        setDeceasedDateIso('');
        setDeathCause('');
        setSoldDateIso('');
        setSalePriceInput('');
        setPurchaseCostInput('');
        setBuyerName('');
        setForSale(false);
        setAskingPriceInput('');
        setSaleNotes('');
        setNotes(cloned.notes);
        setWeightInput('');
        setGenotypeRaw('');
        setRufusLevel('');
        setStagedPreset(null);
        setStagedPresetChecks({});
        setSuspectedCarrierOf([]);
        setConfirmedCarrierOf([]);
        setClearedCarrierOf([]);
        setStagedPhotos([]);
        setCustomFieldDraft(customFieldsToDraftMap(speciesCustomFields, undefined));
        setCustomFieldErrors({});
        setNameFieldError(null);
        setGrandChampionFieldError(null);
        setLegsFieldError(null);
        setSubmitGuardError(null);
        setPendingDuplicateTattoo(null);
        setPendingEarNumberCollisions(null);
        setPendingCapacityWarning(null);
        setPendingWithdrawalWarning(null);
        setConcurrentConflict(null);
        setCloneStatusMessage(`Saved ${savedName}. Ready to add littermate.`);
        requestAnimationFrame(() => nameInputRef.current?.focus());
        return;
      }
      onClose();
    });
  };

  const checkCapacityThenSave = async () => {
    setPendingWithdrawalWarning(null);
    if (liveCageCapacityWarning?.wouldExceed) {
      setSubmitGuardError(null);
      setPendingCapacityWarning(liveCageCapacityWarning);
      return;
    }
    await executeSave();
  };

  const submitAnimalForm = async () => {
    const identityError = missingIdentityMessage(name, tattoo);
    setNameFieldError(identityError);
    if (identityError) {
      // `required` passes for whitespace, so name the blank field instead of a silent no-op.
      cloneAfterSaveRef.current = false;
      setSubmitGuardError(null);
      nameInputRef.current?.focus();
      return;
    }
    const futureBirthError = futureBirthDateMessage(birthDateIso, todayDateIso());
    if (futureBirthError || birthDateError) {
      cloneAfterSaveRef.current = false;
      setSubmitGuardError(futureBirthError);
      birthMonthInputRef.current?.focus();
      return;
    }
    const deceasedBeforeBirthError =
      status === 'Deceased'
        ? deceasedBeforeBirthDateMessage(birthDateIso, deceasedDateIso)
        : null;
    if (deceasedBeforeBirthError) {
      cloneAfterSaveRef.current = false;
      setSubmitGuardError(deceasedBeforeBirthError);
      return;
    }
    if (weightError) {
      cloneAfterSaveRef.current = false;
      document.getElementById(`${baseId}-weight`)?.focus();
      document
        .getElementById(`${baseId}-weight-error`)
        ?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
      return;
    }
    const parentOrderError = parentBirthOrderMessage(birthDateIso, speciesAnimals, sireId, damId);
    if (parentOrderError) {
      cloneAfterSaveRef.current = false;
      setSubmitGuardError(parentOrderError);
        setPendingDuplicateTattoo(null);
      return;
    }
    const baseAnimal = openedAnimalBaseRef.current;
    const hasJudgeShow = hasShowWithJudgeResult(baseAnimal?.id ?? '', animalShows);
    const gcChanged =
      grandChampionNumber.trim() !== (baseAnimal?.grandChampionNumber ?? '').trim();
    const gcError = gcChanged
      ? grandChampionEntryMessage(grandChampionNumber, hasJudgeShow)
      : null;
    const nextLegsValue = Math.max(0, Number(legsCount) || 0);
    const legsChanged = nextLegsValue !== (baseAnimal?.legsCount ?? 0);
    const legsError = legsChanged ? showLegsEntryMessage(legsCount, hasJudgeShow) : null;
    setGrandChampionFieldError(gcError);
    setLegsFieldError(legsError);
    if (gcError || legsError) {
      cloneAfterSaveRef.current = false;
      setSubmitGuardError(null);
      document
        .getElementById(`${baseId}-${gcError ? 'gc' : 'legs'}`)
        ?.focus();
      return;
    }
    // A reused number is a warning, never a wall: Save asks and focuses the warning, and the
    // keeper answers with Save anyway. Pressing Save again asks again instead of saving past it.
    // An ear number the species rules already flag keeps its own dialog, so it is asked first.
    if (allSameSpeciesTattooPeers.length > 0 && earNumberCollisions.length === 0) {
      setPendingDuplicateTattoo(
        duplicateTattooMessage(tattoo.trim(), allSameSpeciesTattooPeers[0]?.name || '')
      );
      setSubmitGuardError(null);
      return;
    }
    if (sexChangeMismatchError) {
      cloneAfterSaveRef.current = false;
      setSubmitGuardError(sexChangeMismatchError);
      return;
    }
    const dispositionWarning = evaluateWithdrawalDispositionWarning(activeWithdrawal, {
      animalName: name.trim() || initialAnimal?.name || '',
      isNewlySold: status === 'Sold' && initialAnimal?.status !== 'Sold',
      isNewlyCulled: culled && !initialAnimal?.culled,
    });
    if (dispositionWarning) {
      setSubmitGuardError(null);
      setPendingCapacityWarning(null);
      setPendingWithdrawalWarning(dispositionWarning);
      return;
    }

    await checkCapacityThenSave();
  };

  const submitAnimalEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitAnimalForm();
  };

  const handleSaveAndClone = () => {
    if (isEditing || submitLock.isSubmitting) return;
    cloneAfterSaveRef.current = true;
    editorFormRef.current?.requestSubmit();
  };

  const reloadConflictAnimal = () => {
    if (!concurrentConflict) return;
    if (concurrentConflict.reloadOnly) {
      const live =
        concurrentConflict.remoteAnimal ??
        (initialAnimal
          ? speciesAnimals.find((a) => a.id === initialAnimal.id) ?? null
          : null);
      if (live) applyLatestRemoteAnimalToForm(live);
      else onClose();
      return;
    }
    if (concurrentConflict.remoteAnimal) {
      applyLatestRemoteAnimalToForm(concurrentConflict.remoteAnimal);
    }
  };

  return (
    <>
    <DialogShell
      dialogRef={dialogRef}
      ariaLabel={
        isEditing ? `Edit ${initialAnimal?.name}` : `Add ${speciesProfile.name}`
      }
      className="fixed inset-0 kb-overlay scrollbar-themed aad-ov z-(--z-modal) bg-black/55 backdrop-blur-xs flex items-center justify-center"
    >
      <div className="ap aad-p bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl w-full max-w-3xl kb-sheet-90vh flex flex-col overflow-hidden">
        <div className="aad-h flex flex-wrap items-center gap-1.5 px-2 sm:px-6 py-2 border-b border-[var(--workspace-border)]">
          <div className="aad-t" style={{ flex: 1, minWidth: 0 }}>
            <h2 className="font-display text-base font-semibold">
              {pendingOffloadPrompt
                ? `Offload photos & logs for ${pendingOffloadPrompt.animalName}`
                : isEditing
                ? `Edit ${initialAnimal?.name}`
                : `Add ${speciesProfile.name}`}
            </h2>
            <p className={MUTED_TEXT_XS_CLASS}>
              Species: {speciesProfile.name} · Parents can only be {speciesProfile.name}s in this herd
            </p>
          </div>
          {!isEditing && quickAddSnapshot && !pendingOffloadPrompt && !deletedNotice && (
            <ModuleOwned moduleId="admin" label="Admin Quick Add">
              <AdminQuickAddPanel
                speciesProfile={speciesProfile}
                snapshot={quickAddSnapshot}
                onRefreshWorkspace={onQuickAddRefresh}
              />
            </ModuleOwned>
          )}
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close modal"
            className={`min-h-11 ${ICON_ACTION_REST}`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {pendingOffloadPrompt ? (
          <AnimalEditorOffloadPrompt
            prompt={pendingOffloadPrompt}
            rememberAutoOffload={rememberAutoOffload}
            onRememberAutoOffloadChange={setRememberAutoOffload}
            offloadingNow={offloadingNow}
            onOffloadingChange={setOffloadingNow}
            onSetAutoOffloadRetired={() => onSetAutoOffloadRetired?.(true)}
            onOffloadRetiredAnimal={onOffloadRetiredAnimal ?? (() => undefined)}
            onClose={onClose}
          />
        ) : deletedNotice ? (
          <div className="flex-1 overflow-y-auto p-6 space-y-3 scrollbar-themed">
            <p
              role="status"
              className="text-sm font-medium leading-relaxed text-[var(--workspace-ink)]"
            >
              {deletedNotice}
            </p>
            <button
              type="button"
              autoFocus
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold"
            >
              Close
            </button>
          </div>
        ) : (
        <form
          ref={editorFormRef}
          noValidate
          onSubmit={(e) => void submitAnimalEditor(e)}
          onFocusCapture={(e) => {
            const target = e.target;
            if (
              target instanceof HTMLElement &&
              target.matches(
                'input:not([type="hidden"]):not([aria-hidden="true"]), textarea, select, [role="combobox"]'
              )
            ) {
              lastEditedFieldRef.current = target;
            }
          }}
          className="aad-f flex-1 flex flex-col min-h-0"
        >
          <DialogScrollBody className="aad-b p-6" contentClassName="space-y-5">
          {cloneStatusMessage && (
            <p
              role="status"
              aria-live="polite"
              className="p-3 rounded-xl bg-[var(--workspace-sage-tint)] border border-[var(--workspace-sage)]/60 text-xs font-medium text-[var(--workspace-ink)]"
            >
              {cloneStatusMessage}
            </p>
          )}
          {draftRestored && (
            <p role="status" className="p-3 rounded-xl bg-[var(--workspace-sage-tint)] border border-[var(--workspace-sage)]/50 text-xs font-medium text-[var(--workspace-ink)]">
              Draft restored — your typed entries are back. Save to keep them, or Discard changes to throw them away.
            </p>
          )}
          {remoteUpdatedWhileOpen && initialAnimal && !concurrentConflict && (
<AnimalEditorRemoteUpdateBanner
              initialAnimal={initialAnimal}
              applyLatestRemoteAnimalToForm={applyLatestRemoteAnimalToForm}
            />
          )}
<AnimalEditorIdentityFields
              baseId={baseId}
              name={name}
              setName={setName}
              nameInputRef={nameInputRef}
              idLabels={idLabels}
              tattoo={tattoo}
              setTattoo={setTattoo}
              setSubmitGuardError={setSubmitGuardError}
              nameError={nameFieldError}
              onTattooChange={() => {
                setPendingDuplicateTattoo(null);
                setNameFieldError(null);
              }}
              tattooHelper={
                <NextTattooChip
                  species={speciesProfile.name}
                  animals={speciesAnimals}
                  isNewAnimal={!initialAnimal}
                  tattoo={tattoo}
                  onFillTattoo={(nextValue) => {
                    setTattoo(nextValue);
                    setSubmitGuardError(null);
                    setPendingDuplicateTattoo(null);
                    setNameFieldError(null);
                  }}
                />
              }
            />

          {allSameSpeciesTattooPeers.length > 0 && (
<AnimalEditorDuplicateNote
              tattoo={tattoo}
              allSameSpeciesTattooPeers={allSameSpeciesTattooPeers}
              speciesProfile={speciesProfile}
            />
          )}

          {!initialAnimal && duplicateSuggestions.length > 0 && (
            <DuplicateAnimalHint
              suggestions={duplicateSuggestions}
              onOpenExistingAnimal={onOpenExistingAnimal}
            />
          )}

          {pendingDuplicateTattoo && (
            <div
              ref={duplicateTattooAlertRef}
              role="alert"
              className="p-3 rounded-xl bg-[var(--workspace-terracotta-tint)] border border-[var(--workspace-terracotta)] text-xs font-medium text-[var(--workspace-ink)] flex flex-wrap items-center gap-2"
            >
              <span>{pendingDuplicateTattoo}</span>
              <button
                ref={duplicateTattooSaveAnywayRef}
                type="button"
                disabled={submitLock.isSubmitting}
                onClick={() => void checkCapacityThenSave()}
                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-[11px] font-semibold hover:bg-[var(--workspace-subtle)] disabled:opacity-55"
              >
                Save anyway
              </button>
            </div>
          )}

<AnimalEditorSexAndStatusFields
              {...form}
              baseId={baseId}
              breedingStatusesLocked={Boolean(archived) && cullKind === 'Hard'}
              forcedSex={forcedSex}
              speciesProfile={speciesProfile}
              sexChangeMismatchError={sexChangeMismatchError}
              setSubmitGuardError={setSubmitGuardError}
              setPendingWithdrawalWarning={setPendingWithdrawalWarning}
              setPendingCapacityWarning={setPendingCapacityWarning}
            />

          {/* The basics come first; paperwork a keeper may never need is folded away and labeled
              optional, so nothing is required that was not required before. */}
          <AnimalEditorOptionalDetailsFields f={form} s={state} />

          <AnimalEditorSpeciesFields
            {...form}
            speciesProfile={speciesProfile}
            speciesCages={speciesCages}
            cagesOccupancySummary={cagesOccupancySummary}
            matchedCageEval={matchedCageEval}
            liveCageCapacityWarning={liveCageCapacityWarning}
            baseId={baseId}
            sireVariety={currentSireObj?.variety}
            damVariety={currentDamObj?.variety}
            breedSpellingSuggestion={breedSpellingSuggestion}
            setPendingCapacityWarning={setPendingCapacityWarning}
          />

          <AnimalEditorBasicsFields f={form} s={state} />

          <AnimalEditorParentsFields
            f={form}
            r={rules}
            s={state}
            i={initialAnimal}
            p={speciesProfile}
          />

          <AnimalEditorDetailsFields
            f={form}
            r={rules}
            s={state}
            p={speciesProfile}
            n="Rabbit Note"
          />

          <AnimalEditorCustomFieldsSection
            fields={speciesCustomFields}
            values={customFieldDraft}
            errors={customFieldErrors}
            onChange={handleCustomFieldChange}
          />

          <AnimalEditorPhotoSection
            inputRef={photoInputRef}
            stagedPhotos={stagedPhotos}
            isOptimizingPhotos={isOptimizingPhotos}
            photoError={photoError}
            maxDimension={activePreset.maxDimension}
            onSelectFiles={handleSelectModalPhotos}
            onRemovePhoto={(idx) => setStagedPhotos((prev) => prev.filter((_, i) => i !== idx))}
            photosOff={Boolean(photosOffNotice)}
          />

          <AnimalEditorSaveFeedback
            aw={activeWithdrawal}
            st={status}
            ia={initialAnimal}
            cu={culled}
            pww={pendingWithdrawalWarning}
            pcw={pendingCapacityWarning}
            ce={cagesEnabled}
            is={submitLock.isSubmitting}
            cc={concurrentConflict}
            sge={submitGuardError}
            sfar={saveFailureAlertRef}
            ocww={() => {
              cloneAfterSaveRef.current = false;
              setPendingWithdrawalWarning(null);
            }}
            ocws={() => void checkCapacityThenSave()}
            occw={() => {
              cloneAfterSaveRef.current = false;
              setPendingCapacityWarning(null);
            }}
            occsv={() => void executeSave()}
            orca={reloadConflictAnimal}
            ooca={() => void executeSave(true)}
            oorb={onOpenRecoveryBackups}
          />

          </DialogScrollBody>

          <AnimalEditorFooter
            aw={ageWarning}
            sn={speciesProfile.name}
            nm={name}
            ie={isEditing}
            ia={initialAnimal}
            cd={confirmDelete}
            scd={setConfirmDelete}
            cds={confirmDiscard}
            scds={setConfirmDiscard}
            cdrr={confirmDiscardRowRef}
            rtef={returnToEditedField}
            rc={requestClose}
            oc={() => {
              clearFormDraft(draftKey);
              onClose();
            }}
            sl={submitLock}
            od={onDelete}
            ds={deleteSnapshot}
            oa={onArchive}
            sdn={setDeletedNotice}
            onSaveAndClone={!isEditing ? handleSaveAndClone : undefined}
            onSaveClick={() => {
              cloneAfterSaveRef.current = false;
            }}
          />
        </form>
        )}
      </div>
    </DialogShell>
    {pendingEarNumberCollisions && (
      <EarNumberCollisionDialog
        tattoo={tattoo.trim()}
        level={earNumberLevel}
        collisions={pendingEarNumberCollisions}
        idLabel={idLabels.shortLabel}
        speciesName={speciesProfile.name}
        onEdit={() => {
          cloneAfterSaveRef.current = false;
          setPendingEarNumberCollisions(null);
          const field = document.getElementById(`${baseId}-tattoo`);
          if (field instanceof HTMLInputElement) field.focus();
        }}
        onOpenSpeciesSettings={
          onOpenSpeciesSettings
            ? () => {
                cloneAfterSaveRef.current = false;
                setPendingEarNumberCollisions(null);
                onOpenSpeciesSettings();
              }
            : undefined
        }
        onAddAnyway={() => {
          setPendingEarNumberCollisions(null);
          void executeSave(false, true);
        }}
        onClose={() => {
          cloneAfterSaveRef.current = false;
          setPendingEarNumberCollisions(null);
        }}
      />
    )}
    </>
  );
}
