/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: A compact barn-side modal to quickly add an animal from Bench without leaving the screen.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Quick Add Animal modal for `BenchScreen` (`src/components/bench/BenchQuickAddModal.tsx`).
 * Selecting a Dam queries up to her 6 most recent litters/breedings, highlights any litter
 * matching the entered birth date, and lets a single tap auto-fill Sire and Birth Date.
 */

import React, { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, Plus, Sparkles, X } from 'lucide-react';
import type { AnimalSaveDraft } from '../../domain/animalConflicts';
import {
  formatReadableDate,
  formatSexForSpecies,
  getSpeciesIdentifierLabels,
  getSpeciesParentLabels,
  isSameSpecies,
  YMD_DATE,
  collectSampleManagedAnimalIds,
  type Animal,
  type BiologicalSex,
  type BreedingRecord,
  type CageLocation,
  type SpeciesProfile,
  type WeightUnit,
} from '../../domain/models';
import { buildLittermateDraft } from '../../domain/cloneLittermateDraft';
import {
  getWeightInputError,
  getWeightInputMeta,
  parseWeightInputToGrams,
} from '../../domain/models/weightInput';
import { WeightField } from '../WeightUnitSelect';
import { useAsyncSubmitLock } from '@utils/useAsyncSubmitLock';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import { breedSuggestionsForSpecies } from '../../domain/arbaBreeds';
import { BreedPicker } from '../BreedPicker';
import { NextTattooChip } from '../common/NextTattooChip';
import { DuplicateAnimalHint } from '../common/DuplicateAnimalHint';
import { findSimilarExistingAnimals } from '../../domain/duplicateAnimalHint';
import { SampleParentWarning, isSampleParentId } from '../SampleParentWarning';

const FIELD_LABEL_CLASS = 'block text-xs font-medium text-[var(--workspace-muted)] mb-1';
const FIELD_INPUT_CLASS = 'w-full min-h-[48px] px-3 py-2 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-sm';
const FIELD_INPUT_MONO_CLASS = 'w-full min-h-[48px] px-3 py-2 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-sm font-mono';
const FIELD_GRID_CLASS = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
/** Last unit picked in Quick Add this session; cleared when the page reloads. */
let quickAddSessionWeightUnit: WeightUnit | null = null;

function parentBirthError(
  birthDateIso: string,
  animals: readonly Animal[],
  sireId: string,
  damId: string
): string | null {
  if (!YMD_DATE.test(birthDateIso)) return null;
  const late = (
    [
      ['Sire', sireId],
      ['Dam', damId],
    ] as const
  ).flatMap(([role, id]) => {
    const parent = id ? animals.find((a) => a.id === id) : undefined;
    return parent?.birthDateIso &&
      YMD_DATE.test(parent.birthDateIso) &&
      parent.birthDateIso > birthDateIso
      ? [`${role}${parent.name.trim() ? ` ${parent.name.trim()}` : ''} (born ${parent.birthDateIso})`]
      : [];
  });
  return late.length > 0
    ? `Birth date ${birthDateIso} is before its ${late.join(' and ')}. Fix the birth date or choose another parent.`
    : null;
}

interface BenchQuickAddModalProps {
  open: boolean;
  onClose: () => void;
  speciesProfile: SpeciesProfile;
  animals: readonly Animal[];
  breedings: readonly BreedingRecord[];
  cages: readonly CageLocation[];
  weightUnit: WeightUnit;
  onSaveAnimal: (draft: AnimalSaveDraft) => Promise<string | null>;
  onCreated: (animalId: string) => void;
  onOpenExistingAnimal?: (animalId: string) => void;
}

export function BenchQuickAddModal({
  open,
  onClose,
  speciesProfile,
  animals,
  breedings,
  cages,
  weightUnit,
  onSaveAnimal,
  onCreated,
  onOpenExistingAnimal,
}: BenchQuickAddModalProps) {
  const baseId = useId();
  const submitLock = useAsyncSubmitLock();
  const parentLabels = getSpeciesParentLabels(speciesProfile);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useAccessibleDialog<HTMLDivElement>({
    isOpen: open,
    onClose,
    initialFocusRef: nameInputRef,
  });

  const [name, setName] = useState('');
  const [tattoo, setTattoo] = useState('');
  const [breed, setBreed] = useState('');
  const [sex, setSex] = useState<BiologicalSex>('Female');
  const [birthDateIso, setBirthDateIso] = useState('');
  const [damId, setDamId] = useState('');
  const [sireId, setSireId] = useState('');
  const [selectedLitterId, setSelectedLitterId] = useState('');
  const [weightInput, setWeightInput] = useState('');
  const [entryWeightUnit, setEntryWeightUnit] = useState<WeightUnit>(
    quickAddSessionWeightUnit ?? weightUnit
  );
  const [cageLocation, setCageLocation] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [cloneStatusMessage, setCloneStatusMessage] = useState('');
  const cloneAfterSaveRef = useRef(false);
  const formRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setEntryWeightUnit(quickAddSessionWeightUnit ?? weightUnit);
    setName('');
    setTattoo('');
    setBreed('');
    setSex('Female');
    setBirthDateIso('');
    setDamId('');
    setSireId('');
    setSelectedLitterId('');
    setWeightInput('');
    setCageLocation('');
    setErrorMessage('');
    setCloneStatusMessage('');
    cloneAfterSaveRef.current = false;
  }, [open, weightUnit]);

  const idLabels = useMemo(
    () => getSpeciesIdentifierLabels(speciesProfile.name),
    [speciesProfile.name]
  );
  const weightMeta = getWeightInputMeta(entryWeightUnit);
  const breedSuggestions = useMemo(
    () => breedSuggestionsForSpecies(speciesProfile.name, speciesProfile.exampleBreeds),
    [speciesProfile.name, speciesProfile.exampleBreeds]
  );

  const speciesAnimals = useMemo(
    () =>
      animals
        .filter((a) => !a.archived && !a.offloadedColdKey && isSameSpecies(a.species, speciesProfile.name))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [animals, speciesProfile.name]
  );

  const damCandidates = useMemo(
    () => speciesAnimals.filter((a) => a.sex === 'Female'),
    [speciesAnimals]
  );
  const sireCandidates = useMemo(
    () => speciesAnimals.filter((a) => a.sex === 'Male'),
    [speciesAnimals]
  );
  const sampleManagedIds = useMemo(
    () => collectSampleManagedAnimalIds(animals),
    [animals]
  );
  const deferredName = useDeferredValue(name);
  const deferredTattoo = useDeferredValue(tattoo);
  const duplicateSuggestions = useMemo(
    () =>
      findSimilarExistingAnimals(
        { name: deferredName, tattoo: deferredTattoo, species: speciesProfile.name },
        animals,
        { sampleManagedIds }
      ),
    [deferredName, deferredTattoo, speciesProfile.name, animals, sampleManagedIds]
  );
  const sampleParentSelected =
    isSampleParentId(damId, sampleManagedIds) || isSampleParentId(sireId, sampleManagedIds);

  const recentDamLitters = useMemo(() => {
    if (!damId) return [];
    return breedings
      .filter((b) => b.damId === damId && isSameSpecies(b.species, speciesProfile.name))
      .sort((a, b) => {
        const dateA = a.actualBirthDateIso || a.expectedDueDateIso || a.bredDateIso || '';
        const dateB = b.actualBirthDateIso || b.expectedDueDateIso || b.bredDateIso || '';
        return dateB.localeCompare(dateA);
      })
      .slice(0, 6);
  }, [breedings, damId, speciesProfile.name]);

  const animalNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of speciesAnimals) map.set(a.id, a.name);
    return map;
  }, [speciesAnimals]);

  if (!open) return null;

  const parsedWeightGrams = parseWeightInputToGrams(weightInput, entryWeightUnit);
  const weightError = getWeightInputError(weightInput, entryWeightUnit);

  const handleSelectLitter = (litter: BreedingRecord) => {
    setSelectedLitterId(litter.id);
    if (litter.sireId) setSireId(litter.sireId);
    const litterDate = litter.actualBirthDateIso || litter.expectedDueDateIso;
    if (litterDate) setBirthDateIso(litterDate);
  };

  const submitBenchQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const shouldClone = cloneAfterSaveRef.current;
    cloneAfterSaveRef.current = false;
    const cleanName = name.trim();
    const cleanTattoo = tattoo.trim();
    if (!cleanName && !cleanTattoo) {
      setErrorMessage('Enter a name or ID/tattoo.');
      return;
    }
    if (weightError) {
      setErrorMessage(weightError);
      return;
    }
    const parentOrderError = parentBirthError(birthDateIso, animals, sireId, damId);
    if (parentOrderError) {
      setErrorMessage(parentOrderError);
      return;
    }
    setErrorMessage('');

    const draft: AnimalSaveDraft = {
      species: speciesProfile.name,
      name: cleanName || cleanTattoo,
      tattoo: cleanTattoo,
      breed: breed.trim(),
      variety: '',
      sex,
      status: 'Active',
      birthDateIso: birthDateIso.trim(),
      weightGrams: parsedWeightGrams > 0 ? parsedWeightGrams : 0,
      genotype: [],
      genotypeRaw: '',
      registrationNumber: '',
      grandChampionNumber: '',
      legsCount: 0,
      cageLocation: cageLocation.trim(),
      breederName: '',
      ownerName: '',
      sireId,
      damId,
      notes: '',
    };

    const result = await submitLock.runLocked(() => onSaveAnimal(draft));
    if (result.skipped) return;
    if (!result.value) {
      setErrorMessage('Could not save animal. Please try again.');
      return;
    }
    if (shouldClone) {
      const cloned = buildLittermateDraft({
        species: speciesProfile.name,
        breed: draft.breed,
        variety: draft.variety,
        birthDateIso: draft.birthDateIso,
        sireId: draft.sireId,
        damId: draft.damId,
        cageLocation: draft.cageLocation,
        breederName: draft.breederName,
      });
      setName(cloned.name);
      setTattoo(cloned.tattoo);
      setBreed(cloned.breed);
      setSex('Unknown');
      setBirthDateIso(cloned.birthDateIso);
      setSireId(cloned.sireId);
      setDamId(cloned.damId);
      setCageLocation(cloned.cageLocation);
      setWeightInput('');
      setErrorMessage('');
      setCloneStatusMessage(`Saved ${draft.name}. Ready to add littermate.`);
      requestAnimationFrame(() => nameInputRef.current?.focus());
      return;
    }
    onCreated(result.value);
    onClose();
  };

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 kb-overlay z-(--z-modal) bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${baseId}-title`}
    >
      <div className="w-full max-w-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl shadow-xl overflow-hidden flex flex-col kb-sheet-88">
        <div className="px-4 py-3 border-b border-[var(--workspace-border)] flex items-center justify-between gap-2">
          <h2 id={`${baseId}-title`} className="font-display text-lg font-semibold flex items-center gap-2">
            <Plus className="w-4 h-4 text-[var(--workspace-sage)]" aria-hidden="true" />
            <span>Quick Add {speciesProfile.name}</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick add animal"
            className="min-h-[44px] min-w-[44px] rounded-xl border border-[var(--workspace-border)] hover:bg-[var(--workspace-subtle)] flex items-center justify-center"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form ref={formRef} onSubmit={(e) => void submitBenchQuickAdd(e)} className="p-4 space-y-3.5 overflow-y-auto scrollbar-themed">
          {errorMessage && (
            <div
              role="alert"
              className="px-3 py-2 rounded-xl bg-[var(--workspace-terracotta-tint)] border border-[var(--workspace-terracotta)] text-xs font-medium text-[var(--workspace-terracotta)]"
            >
              {errorMessage}
            </div>
          )}

          <div className={FIELD_GRID_CLASS}>
            <div>
              <label htmlFor={`${baseId}-name`} className={FIELD_LABEL_CLASS}>
                Name
              </label>
              <input
                ref={nameInputRef}
                id={`${baseId}-name`}
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Clover"
                className={FIELD_INPUT_CLASS}
              />
            </div>

            <div>
              <label htmlFor={`${baseId}-tattoo`} className={FIELD_LABEL_CLASS}>
                {idLabels.shortLabel}
              </label>
              <input
                id={`${baseId}-tattoo`}
                type="text"
                value={tattoo}
                onChange={(e) => setTattoo(e.target.value)}
                placeholder={idLabels.placeholder}
                className={FIELD_INPUT_MONO_CLASS}
              />
              <NextTattooChip
                species={speciesProfile.name}
                animals={animals}
                isNewAnimal
                tattoo={tattoo}
                onFillTattoo={(nextValue) => setTattoo(nextValue)}
              />
            </div>
          </div>

          {duplicateSuggestions.length > 0 && (
            <DuplicateAnimalHint
              suggestions={duplicateSuggestions}
              onOpenExistingAnimal={onOpenExistingAnimal}
            />
          )}

          <div className={FIELD_GRID_CLASS}>
            <div className="sm:col-span-2">
              <BreedPicker
                baseId={`${baseId}-animal`}
                label="Breed"
                value={breed}
                onChange={setBreed}
                suggestions={breedSuggestions}
              />
            </div>

            <div>
              <label htmlFor={`${baseId}-sex`} className={FIELD_LABEL_CLASS}>
                Sex
              </label>
              <select
                id={`${baseId}-sex`}
                value={sex}
                onChange={(e) => setSex(e.target.value as BiologicalSex)}
                className={FIELD_INPUT_CLASS}
              >
                <option value="Female">{formatSexForSpecies('Female', speciesProfile)}</option>
                <option value="Male">{formatSexForSpecies('Male', speciesProfile)}</option>
                <option value="Unknown">{formatSexForSpecies('Unknown', speciesProfile)}</option>
              </select>
            </div>

            <div>
              <label htmlFor={`${baseId}-dob`} className={FIELD_LABEL_CLASS}>
                Birth Date
              </label>
              <input
                id={`${baseId}-dob`}
                type="date"
                value={birthDateIso}
                onChange={(e) => setBirthDateIso(e.target.value)}
                className={FIELD_INPUT_MONO_CLASS}
              />
            </div>
          </div>

          <div className={FIELD_GRID_CLASS}>
            <div>
              <label htmlFor={`${baseId}-dam`} className={FIELD_LABEL_CLASS}>
                {parentLabels.dam}
              </label>
              <select
                id={`${baseId}-dam`}
                value={damId}
                onChange={(e) => {
                  setDamId(e.target.value);
                  setSelectedLitterId('');
                }}
                className={FIELD_INPUT_CLASS}
              >
                <option value="">Unknown / Unset</option>
                {damCandidates.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} {d.tattoo ? `(${d.tattoo})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor={`${baseId}-sire`} className={FIELD_LABEL_CLASS}>
                {parentLabels.sire}
              </label>
              <select
                id={`${baseId}-sire`}
                value={sireId}
                onChange={(e) => setSireId(e.target.value)}
                className={FIELD_INPUT_CLASS}
              >
                <option value="">Unknown / Unset</option>
                {sireCandidates.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.tattoo ? `(${s.tattoo})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {sampleParentSelected && <SampleParentWarning />}

          {damId && recentDamLitters.length > 0 && (
            <div className="bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] rounded-xl p-3 space-y-2">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[var(--workspace-sage)]" aria-hidden="true" />
                <span>Recent Litters for Dam (tap to link Sire &amp; Birth Date)</span>
              </div>
              <div className="space-y-1.5">
                {recentDamLitters.map((litter) => {
                  const litterDate = litter.actualBirthDateIso || litter.expectedDueDateIso;
                  const matchesBirthDate = Boolean(birthDateIso && litterDate && litterDate === birthDateIso);
                  const isPicked = selectedLitterId === litter.id;
                  const sireLabel =
                    animalNameById.get(litter.sireId) || litter.sireName || 'Unknown Sire';
                  const bornCount = (litter.liveCount || 0) + (litter.stillbornCount || 0);
                  return (
                    <button
                      key={litter.id}
                      type="button"
                      onClick={() => handleSelectLitter(litter)}
                      className={`w-full min-h-[44px] px-3 py-2 rounded-lg border text-left text-xs flex flex-wrap items-center justify-between gap-2 transition-colors ${
                        isPicked
                          ? 'bg-[var(--workspace-sage-tint)] border-[var(--workspace-sage)] font-semibold'
                          : matchesBirthDate
                            ? 'bg-[var(--workspace-sage-tint)]/55 border-[var(--workspace-sage)]/60'
                            : 'bg-[var(--workspace-surface)] border-[var(--workspace-border)] hover:border-[var(--workspace-sage)]'
                      }`}
                    >
                      <span className="truncate">
                        {litterDate ? formatReadableDate(litterDate) : `Bred ${formatReadableDate(litter.bredDateIso)}`}
                        {' · '}Sire: {sireLabel}
                        {bornCount > 0 ? ` · ${bornCount} born` : ''}
                      </span>
                      <span className="flex items-center gap-1 text-[11px] font-semibold text-[var(--workspace-sage)] shrink-0">
                        {matchesBirthDate && <span>Matches date</span>}
                        {isPicked && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className={FIELD_GRID_CLASS}>
            <div>
              <label htmlFor={`${baseId}-weight`} className={FIELD_LABEL_CLASS}>
                Weight
              </label>
              <WeightField
                id={`${baseId}-weight`}
                value={weightInput}
                unit={entryWeightUnit}
                onValueChange={setWeightInput}
                onUnitChange={(nextUnit) => {
                  setEntryWeightUnit(nextUnit);
                  quickAddSessionWeightUnit = nextUnit;
                }}
                placeholder={weightMeta.placeholder}
              />
            </div>

            {cages.length > 0 && (
              <div>
                <label htmlFor={`${baseId}-cage`} className={FIELD_LABEL_CLASS}>
                  Cage / Pen (optional)
                </label>
                <select
                  id={`${baseId}-cage`}
                  value={cageLocation}
                  onChange={(e) => setCageLocation(e.target.value)}
                  className={FIELD_INPUT_CLASS}
                >
                  <option value="">Unassigned</option>
                  {cages.map((c) => (
                    <option key={c.id} value={c.label}>
                      {c.section ? `${c.section} · ` : ''}
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {cloneStatusMessage && (
            <p
              role="status"
              aria-live="polite"
              className="px-3 py-2 rounded-lg bg-[var(--workspace-sage-tint)] border border-[var(--workspace-sage)] text-xs font-medium text-[var(--workspace-ink)]"
            >
              {cloneStatusMessage}
            </p>
          )}

          <div
            data-dialog-footer=""
            className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[var(--workspace-border)]"
          >
            <button
              type="button"
              disabled={submitLock.isSubmitting}
              onClick={onClose}
              className="min-h-11 px-4 py-2.5 rounded-xl border border-[var(--workspace-border)] hover:bg-[var(--workspace-subtle)] text-xs font-semibold disabled:opacity-45"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitLock.isSubmitting}
              onClick={() => {
                if (submitLock.isSubmitting) return;
                cloneAfterSaveRef.current = true;
                formRef.current?.requestSubmit();
              }}
              className="min-h-11 px-4 py-2.5 rounded-xl border border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)] text-xs font-semibold hover:bg-[var(--workspace-subtle)] disabled:opacity-45"
            >
              Save &amp; Add Littermate
            </button>
            <button
              type="submit"
              disabled={submitLock.isSubmitting}
              onClick={() => {
                cloneAfterSaveRef.current = false;
              }}
              className="min-h-11 px-5 py-2.5 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-45"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>{submitLock.isSubmitting ? 'Adding...' : 'Add & Open in Bench'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
