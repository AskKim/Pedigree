/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The animal editor modal's own state: warnings, photo picker, unsaved-changes guard, remote update banner and the form fields it wraps.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Moved verbatim out of `AnimalEditorModal`; the modal still owns the save path and the JSX, and calls this hook once before its derived memos so hook order is unchanged.
 */

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Animal,
  AnimalStatus,
  BiologicalSex,
  CareLog,
  doesAnimalNeedAttention,
  getSpeciesIdentifierLabels,
  isAnimalArchived,
  normalizeCullKind,
  normalizeOwnershipType,
  normalizeRufusLevel,
  normalizeCurrencyCode,
  SpeciesProfile,
  speciesAgeWarning,
  WeightUnit,
} from '../../domain/models';
import { AnimalConcurrentConflictField, AnimalSaveDraft } from '../../domain/animalConflicts';
import { getAnimalCarrierDisclosures } from '../../domain/carrierGenetics';
import {
  formatWeightInputValue,
  getWeightInputError,
  getWeightInputMeta,
} from '../../domain/models/weightInput';
import {
  evaluateAnimalActiveWithdrawal,
  CageAssignmentCapacityWarning,
  WithdrawalDispositionWarning,
} from '../../domain/alerts';
import {
  collectSampleManagedAnimalIds,
  todayDateIso,
} from '../../domain/models/helpers';
import {
  ImageOptimizationPresetId,
  OptimizedImagePayload,
  resolveImageOptimizationPreset,
} from '../../domain/imageOptimizationSpec';
import {
  MAX_PHOTO_BATCH_COUNT,
  MAX_PHOTO_UPLOAD_BYTES,
  validateUploadFileSize,
} from '../../domain/inputSanitization';
import { isAppRouteEnabled } from '../../app/ModuleHider';
import {
  detectCurrentDeviceTierForPhotos,
  getImageOptimizerPort,
  photoOffNoticeForAssessment,
} from '../../app/ports/imageOptimizer';
import { onBeforeUnload } from '@utils/browserUiHelpers';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import { useAsyncSubmitLock } from '@utils/useAsyncSubmitLock';
import { useAnimalEditorForm } from './useAnimalEditorForm';

// Short option keys keep the bundle budget; the hook destructures them back to the full names.
interface AnimalEditorModalStateOptions {
  a: Animal | null;
  b?: string;
  c: SpeciesProfile;
  d: Animal[];
  e?: CareLog[];
  f: WeightUnit;
  g?: string;
  h?: ImageOptimizationPresetId;
  i: string;
  j: string;
  k?: BiologicalSex;
  l: () => void;
}

export function splitIsoDateParts(value: string): { month: string; day: string; year: string } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return { month: '', day: '', year: '' };
  return { year: match[1], month: match[2], day: match[3] };
}

function joinIsoDateParts(parts: { month: string; day: string; year: string }): string {
  const month = parts.month.trim();
  const day = parts.day.trim();
  const year = parts.year.trim();
  if (!/^\d{4}$/.test(year) || !/^\d{1,2}$/.test(month) || !/^\d{1,2}$/.test(day)) return '';
  const mm = month.padStart(2, '0');
  const dd = day.padStart(2, '0');
  const parsed = new Date(`${year}-${mm}-${dd}T00:00:00Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== Number(year) ||
    parsed.getUTCMonth() + 1 !== Number(mm) ||
    parsed.getUTCDate() !== Number(dd)
  ) {
    return '';
  }
  return `${year}-${mm}-${dd}`;
}

export function useAnimalEditorModalState({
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
}: AnimalEditorModalStateOptions) {
  const isEditing = Boolean(initialAnimal?.id);
  const defaultPrefix = (speciesProfile.defaultAnimalPrefix || '').trim();
  const [pendingOffloadPrompt, setPendingOffloadPrompt] = useState<{
    animalId: string;
    animalName: string;
    status: AnimalStatus;
  } | null>(null);
  const [pendingWithdrawalWarning, setPendingWithdrawalWarning] =
    useState<WithdrawalDispositionWarning | null>(null);
  const [pendingCapacityWarning, setPendingCapacityWarning] =
    useState<CageAssignmentCapacityWarning | null>(null);
  const [rememberAutoOffload, setRememberAutoOffload] = useState(false);
  const [offloadingNow, setOffloadingNow] = useState(false);
  const submitLock = useAsyncSubmitLock({ postSettleCooldownMs: 250 });

  const activeWithdrawal = useMemo(
    () =>
      initialAnimal?.id && animalCareLogs && animalCareLogs.length > 0
        ? evaluateAnimalActiveWithdrawal(animalCareLogs, initialAnimal.id)
        : null,
    [initialAnimal?.id, animalCareLogs]
  );

  const form = useAnimalEditorForm({
    initialAnimal,
    speciesProfile,
    speciesAnimals,
    forcedSex,
    defaultPrefix,
    defaultBreederName,
    defaultOwnerName,
    preferredUnit,
  });
  const { tattoo, name, breed, variety, sex, status, archived, birthDateIso, setBirthDateIso, genotypeRaw } = form;

  // The form's own weight unit. It starts on the species' unit and the keeper can change it here,
  // because a record typed from a scale that reads kilograms should not need a Settings trip first.
  const [weightUnit, setWeightUnit] = useState<WeightUnit>(preferredUnit);
  const weightMeta = getWeightInputMeta(weightUnit);
  const weightError = getWeightInputError(form.weightInput, weightUnit);
  const [birthDateParts, setBirthDateParts] = useState(() => splitIsoDateParts(birthDateIso));
  const lastEmittedBirthDateIsoRef = useRef(birthDateIso);
  const birthPickerInputRef = useRef<HTMLInputElement | null>(null);
  const birthMonthInputRef = useRef<HTMLInputElement | null>(null);
  const birthDayInputRef = useRef<HTMLInputElement | null>(null);
  const birthYearInputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (birthDateIso === lastEmittedBirthDateIsoRef.current) return;
    lastEmittedBirthDateIsoRef.current = birthDateIso;
    setBirthDateParts(splitIsoDateParts(birthDateIso));
  }, [birthDateIso]);
  // Tap/focus prehighlights the existing text in the part, so typing a new date replaces it.
  const selectBirthDatePart = (event: React.FocusEvent<HTMLInputElement>) => {
    event.currentTarget.select();
  };
  const handleBirthDatePartChange = (part: 'month' | 'day' | 'year', value: string) => {
    const next = { ...birthDateParts, [part]: value.replace(/[^\d]/g, '') };
    setBirthDateParts(next);
    const iso = joinIsoDateParts(next);
    lastEmittedBirthDateIsoRef.current = iso;
    setBirthDateIso(iso);
    const partLimit = part === 'year' ? 4 : 2;
    if (next[part].length === partLimit && birthDateParts[part].length < partLimit) {
      if (part === 'month') birthDayInputRef.current?.focus();
      else if (part === 'day') birthYearInputRef.current?.focus();
    }
  };
  const openBirthDatePicker = () => {
    const picker = birthPickerInputRef.current;
    if (!picker) return;
    const pickerWithSupport = picker as HTMLInputElement & { showPicker?: () => void };
    if (typeof pickerWithSupport.showPicker === 'function') {
      pickerWithSupport.showPicker();
    } else {
      picker.focus();
    }
  };
  const showsEnabled = isAppRouteEnabled('shows');
  const idLabels = getSpeciesIdentifierLabels(speciesProfile.name);
  const resolvedCurrency = normalizeCurrencyCode(currencyCode, 'USD');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pendingEarNumberCollisions, setPendingEarNumberCollisions] = useState<Animal[] | null>(
    null
  );
  const [submitGuardError, setSubmitGuardError] = useState<string | null>(null);
  const saveFailureAlertRef = useRef<HTMLDivElement | null>(null);
  // A failed save shows its message at the end of the long form; bring it into view when it appears
  // so a phone keeper sees the kept-entries sentence without hunting for it.
  useEffect(() => {
    if (!submitGuardError) return;
    saveFailureAlertRef.current?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
  }, [submitGuardError]);
  const [concurrentConflict, setConcurrentConflict] = useState<{
    conflictingFields: AnimalConcurrentConflictField[];
    mergedRemoteFields: AnimalConcurrentConflictField[];
    overwriteFields: AnimalConcurrentConflictField[];
    remoteAnimal: Animal | null;
    message: string;
    reloadOnly: boolean;
  } | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  // Field-level refusals, shown next to the field that is wrong (see `animalEditorGuards`).
  const [nameFieldError, setNameFieldError] = useState<string | null>(null);
  const [grandChampionFieldError, setGrandChampionFieldError] = useState<string | null>(null);
  const [legsFieldError, setLegsFieldError] = useState<string | null>(null);
  const [pendingDuplicateTattoo, setPendingDuplicateTattoo] = useState<string | null>(null);
  const duplicateTattooAlertRef = useRef<HTMLDivElement | null>(null);
  const duplicateTattooSaveAnywayRef = useRef<HTMLButtonElement | null>(null);
  // The duplicate ear-number warning shows near the top of the form, away from Save Rabbit;
  // bring it into view and put focus on its Save anyway choice when it appears.
  useEffect(() => {
    if (!pendingDuplicateTattoo) return;
    duplicateTattooAlertRef.current?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
    duplicateTattooSaveAnywayRef.current?.focus({ preventScroll: true });
  }, [pendingDuplicateTattoo]);
  const ageWarning = speciesAgeWarning(birthDateIso, speciesProfile.name, archived ? undefined : status, todayDateIso());

  const openedAnimalBaseRef = useRef<Animal | null>(initialAnimal);
  const openedRestoreAtIsoRef = useRef<string | undefined>(workspaceRestoreAtIso);
  const prevInitialAnimalIdRef = useRef<string | undefined>(initialAnimal?.id);
  if (prevInitialAnimalIdRef.current !== initialAnimal?.id) {
    prevInitialAnimalIdRef.current = initialAnimal?.id;
    openedAnimalBaseRef.current = initialAnimal;
    openedRestoreAtIsoRef.current = workspaceRestoreAtIso;
  }
  const openedAnimalBaseForSave = (): AnimalSaveDraft['_concurrentBase'] => {
    const base = openedAnimalBaseRef.current;
    return base
      ? { ...base, _openedAtRestoreIso: openedRestoreAtIsoRef.current }
      : undefined;
  };

  const remoteUpdatedWhileOpen = useMemo(() => {
    const base = openedAnimalBaseRef.current;
    if (!base || !initialAnimal || base.id !== initialAnimal.id) return false;
    return (
      initialAnimal.updatedAt !== base.updatedAt ||
      (typeof base._rev === 'number' &&
        typeof initialAnimal._rev === 'number' &&
        initialAnimal._rev !== base._rev)
    );
  }, [initialAnimal]);

  const sampleManagedIds = useMemo(
    () => collectSampleManagedAnimalIds(speciesAnimals),
    [speciesAnimals]
  );

  const applyLatestRemoteAnimalToForm = (remote: Animal) => {
    openedAnimalBaseRef.current = remote;
    openedRestoreAtIsoRef.current = workspaceRestoreAtIso;
    form.setTattoo(remote.tattoo || '');
    form.setName(remote.name || '');
    form.setBreed(remote.breed || '');
    form.setVariety(remote.variety || '');
    form.setSex(forcedSex || remote.sex || 'Female');
    form.setStatus(remote.status || 'Active');
    form.setArchived(isAnimalArchived(remote));
    form.setNeedsAttention(doesAnimalNeedAttention(remote));
    form.setBirthDateIso(remote.birthDateIso || '');
    form.setWeightInput(formatWeightInputValue(remote.weightGrams || 0, preferredUnit));
    form.setGenotypeRaw(remote.genotypeRaw || '');
    form.setRufusLevel(normalizeRufusLevel(remote.rufusLevel));
    const latestCarriers = getAnimalCarrierDisclosures(remote);
    form.setSuspectedCarrierOf(latestCarriers.suspected);
    form.setConfirmedCarrierOf(latestCarriers.confirmed);
    form.setClearedCarrierOf(latestCarriers.cleared);
    form.setRegistrationNumber(remote.registrationNumber || '');
    form.setGrandChampionNumber(remote.grandChampionNumber || '');
    form.setLegsCount(String(remote.legsCount || 0));
    form.setCageLocation(remote.cageLocation || '');
    form.setBreederName(remote.breederName ?? defaultBreederName);
    form.setOwnerName(remote.ownerName ?? defaultOwnerName);
    form.setOwnershipType(normalizeOwnershipType(remote.ownershipType, 'Owned'));
    form.setCulled(Boolean(remote.culled));
    form.setCullKind(normalizeCullKind(remote.cullKind));
    form.setCullDateIso(remote.cullDateIso || '');
    form.setCullReason(remote.cullReason || '');
    form.setDeceasedDateIso(remote.deceasedDateIso || '');
    form.setDeathCause(remote.deathCause || '');
    form.setSoldDateIso(remote.soldDateIso || '');
    form.setSalePriceInput(
      remote.salePriceCents && remote.salePriceCents > 0
        ? (remote.salePriceCents / 100).toFixed(2)
        : ''
    );
    form.setPurchaseCostInput(
      remote.purchaseCostCents && remote.purchaseCostCents > 0
        ? (remote.purchaseCostCents / 100).toFixed(2)
        : ''
    );
    form.setBuyerName(remote.buyerName || '');
    form.setForSale(
      Boolean(
        remote.forSale &&
          remote.status !== 'Sold' &&
          remote.status !== 'Deceased' &&
          remote.status !== 'Archived' &&
          !remote.archived
      )
    );
    form.setAskingPriceInput(
      remote.askingPriceCents && remote.askingPriceCents > 0
        ? (remote.askingPriceCents / 100).toFixed(2)
        : ''
    );
    form.setSaleNotes(remote.saleNotes || '');
    form.setSireId(remote.sireId || '');
    form.setDamId(remote.damId || '');
    form.setNotes(remote.notes || '');
    setConcurrentConflict(null);
    setSubmitGuardError(null);
  };

  const [stagedPhotos, setStagedPhotos] = useState<OptimizedImagePayload[]>([]);
  const photosOffNotice = photoOffNoticeForAssessment({ tier: detectCurrentDeviceTierForPhotos() });
  const [isOptimizingPhotos, setIsOptimizingPhotos] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const activePreset = resolveImageOptimizationPreset(optimizationPresetId);
  const baseId = useId();
  // Back and Escape must not throw away typed fields. One snapshot of everything the keeper can type
  // decides whether there is anything to lose, and the warning below names the animal.
  const typedSnapshot = JSON.stringify([
    tattoo, name, breed, variety, sex, status, archived, birthDateIso, form.weightInput, genotypeRaw,
    form.registrationNumber, form.legsCount, form.cageLocation, form.breederName, form.ownerName, form.culled, form.cullKind,
    form.cullDateIso, form.cullReason, form.deceasedDateIso, form.deathCause, form.soldDateIso, form.salePriceInput,
    form.purchaseCostInput, form.buyerName, form.forSale, form.askingPriceInput, form.saleNotes, form.sireId, form.damId, form.notes,
    form.pedigreePending, form.pedigreeRequestedDate,
  ]);
  const openedSnapshotRef = useRef(typedSnapshot);
  const hasUnsavedTypedFields = typedSnapshot !== openedSnapshotRef.current;
  useEffect(() => {
    if (!hasUnsavedTypedFields) return;
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedTypedFields]);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [deletedNotice, setDeletedNotice] = useState<string | null>(null);
  const confirmDiscardRowRef = useRef<HTMLDivElement | null>(null);
  const lastEditedFieldRef = useRef<HTMLElement | null>(null);
  // The unsaved-changes ask joins the footer outside the form order; move focus into the ask row.
  useEffect(() => {
    if (!confirmDiscard) return;
    confirmDiscardRowRef.current?.focus();
  }, [confirmDiscard]);
  const returnToEditedField = () => {
    const field = lastEditedFieldRef.current;
    if (field && field.isConnected) field.focus();
  };

  const requestClose = () => {
    if (deletedNotice) {
      onClose();
      return;
    }
    if (confirmDiscard) {
      setConfirmDiscard(false);
      returnToEditedField();
      return;
    }
    if (typedSnapshot !== openedSnapshotRef.current) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  };
  const dialogRef = useAccessibleDialog({
    isOpen: true,
    onClose: requestClose,
    initialFocusRef: nameInputRef,
  });

  const handleSelectModalPhotos = async (files: FileList | null) => {
    if (photosOffNotice) return;
    // The file input clears its live FileList right after this call, so keep the chosen files
    // before the first await; otherwise the next loop pass reads `undefined.name`.
    const selectedFiles = Array.from(files ?? []).filter((file): file is File => Boolean(file));
    if (selectedFiles.length === 0) return;
    setIsOptimizingPhotos(true);
    setPhotoError(null);
    try {
      const next: OptimizedImagePayload[] = [];
      const failures: string[] = [];
      const countToProcess = Math.min(selectedFiles.length, MAX_PHOTO_BATCH_COUNT);
      if (selectedFiles.length > MAX_PHOTO_BATCH_COUNT) {
        failures.push(
          `Selected ${selectedFiles.length} photos; processing the first ${MAX_PHOTO_BATCH_COUNT} per batch.`
        );
      }
      for (let i = 0; i < countToProcess; i++) {
        const file = selectedFiles[i];
        if (!file) continue;
        const sizeCheck = validateUploadFileSize(
          file.name,
          file.size,
          MAX_PHOTO_UPLOAD_BYTES,
          'an animal photo'
        );
        if (!sizeCheck.ok) {
          failures.push(sizeCheck.error);
          continue;
        }
        try {
          const opt = await getImageOptimizerPort().optimizeImageFile(file, activePreset.id);
          next.push(opt);
        } catch (err) {
          // Recorded in failures list surfaced to user after batch completes.
          // A pixel-limit refusal already names the real problem; keep its words.
          const reason = err instanceof Error ? err.message : '';
          failures.push(
            reason.includes('too large to add')
              ? reason
              : `Could not prepare "${file.name}" as a photo. Choose a JPG, PNG, or WebP image and try again.`
          );
        }
      }
      if (next.length > 0) {
        setStagedPhotos((prev) => [...prev, ...next]);
      }
      if (failures.length > 0) {
        setPhotoError(failures[0]);
      }
    } catch {
      // Shown beside the photo controls; the animal stays open for another try.
      setPhotoError(
        'Could not prepare the selected photos. Choose a JPG, PNG, or WebP image and try again.'
      );
    } finally {
      setIsOptimizingPhotos(false);
    }
  };

  // Short keys keep the bundle budget: every caller aliases them back to the full names.
  const state = {
    a: isEditing,
    b: pendingOffloadPrompt,
    c: setPendingOffloadPrompt,
    d: pendingWithdrawalWarning,
    e: setPendingWithdrawalWarning,
    f: pendingCapacityWarning,
    g: setPendingCapacityWarning,
    h: rememberAutoOffload,
    i: setRememberAutoOffload,
    j: offloadingNow,
    k: setOffloadingNow,
    l: submitLock,
    m: activeWithdrawal,
    n: weightUnit,
    o: setWeightUnit,
    p: weightMeta,
    q: weightError,
    r: birthDateParts,
    s: setBirthDateParts,
    t: lastEmittedBirthDateIsoRef,
    u: birthPickerInputRef,
    v: birthMonthInputRef,
    w: birthDayInputRef,
    x: birthYearInputRef,
    y: selectBirthDatePart,
    z: handleBirthDatePartChange,
    A: openBirthDatePicker,
    B: showsEnabled,
    C: idLabels,
    D: resolvedCurrency,
    E: confirmDelete,
    F: setConfirmDelete,
    G: pendingEarNumberCollisions,
    H: setPendingEarNumberCollisions,
    I: submitGuardError,
    J: setSubmitGuardError,
    K: saveFailureAlertRef,
    L: concurrentConflict,
    M: setConcurrentConflict,
    N: nameInputRef,
    O: nameFieldError,
    P: setNameFieldError,
    Q: grandChampionFieldError,
    R: setGrandChampionFieldError,
    S: legsFieldError,
    T: setLegsFieldError,
    U: pendingDuplicateTattoo,
    V: setPendingDuplicateTattoo,
    W: duplicateTattooAlertRef,
    X: duplicateTattooSaveAnywayRef,
    Y: ageWarning,
    Z: openedAnimalBaseRef,
    a1: openedRestoreAtIsoRef,
    b1: openedAnimalBaseForSave,
    c1: remoteUpdatedWhileOpen,
    d1: sampleManagedIds,
    e1: applyLatestRemoteAnimalToForm,
    f1: stagedPhotos,
    g1: setStagedPhotos,
    h1: photosOffNotice,
    i1: isOptimizingPhotos,
    j1: photoError,
    k1: photoInputRef,
    l1: activePreset,
    m1: baseId,
    n1: confirmDiscard,
    o1: setConfirmDiscard,
    p1: deletedNotice,
    q1: setDeletedNotice,
    r1: confirmDiscardRowRef,
    s1: lastEditedFieldRef,
    t1: returnToEditedField,
    u1: requestClose,
    v1: dialogRef,
    w1: handleSelectModalPhotos,
  };

  return { form, state };
}
