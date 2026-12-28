/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The animal editor's form state in one reducer — the 41 fields the form edits,
 * with the same initial values and the same setters the modal always had.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * IMP-525. The reducer is action-typed per field, so a setter still takes a plain value or an
 * updater, and every identifier keeps the name and meaning it had as `useState`. Prompt/photo state
 * and the submit lock stay in the modal: they are not form fields.
 */

import { useMemo, useReducer } from 'react';
import { resolveStateUpdate as resolve } from '@utils/browserUiHelpers';
import { getAnimalCarrierDisclosures } from '../../domain/carrierGenetics';
import { VarietyPresetDefinition } from '../../domain/geneticsEngine';
import {
  Animal,
  AnimalStatus,
  BiologicalSex,
  ClearedCarrierRecord,
  CullKind,
  doesAnimalNeedAttention,
  isAnimalArchived,
  normalizeCullKind,
  normalizeOwnershipType,
  normalizeRufusLevel,
  OwnershipType,
  RufusLevel,
  SpeciesProfile,
  WeightUnit,
} from '../../domain/models';
import { formatWeightInputValue } from '../../domain/models/weightInput';

interface AnimalEditorFormState {
  tattoo: string;
  name: string;
  breed: string;
  variety: string;
  sex: BiologicalSex;
  status: AnimalStatus;
  archived: boolean;
  needsAttention: boolean;
  pedigreePending: boolean;
  pedigreeRequestedDate: string;
  includeArchivedParents: boolean;
  birthDateIso: string;
  weightInput: string;
  genotypeRaw: string;
  showLocusBuilder: boolean;
  rufusLevel: RufusLevel;
  stagedPreset: VarietyPresetDefinition | null;
  stagedPresetChecks: Record<string, boolean>;
  suspectedCarrierOf: string[];
  confirmedCarrierOf: string[];
  clearedCarrierOf: ClearedCarrierRecord[];
  registrationNumber: string;
  grandChampionNumber: string;
  legsCount: string;
  cageLocation: string;
  breederName: string;
  ownerName: string;
  ownershipType: OwnershipType;
  culled: boolean;
  cullKind: CullKind;
  cullDateIso: string;
  cullReason: string;
  deceasedDateIso: string;
  deathCause: string;
  soldDateIso: string;
  salePriceInput: string;
  purchaseCostInput: string;
  buyerName: string;
  forSale: boolean;
  askingPriceInput: string;
  saleNotes: string;
  sireId: string;
  damId: string;
  notes: string;
}

interface AnimalEditorFormInit {
  initialAnimal: Animal | null;
  speciesProfile: SpeciesProfile;
  speciesAnimals: Animal[];
  forcedSex?: BiologicalSex;
  defaultPrefix: string;
  defaultBreederName: string;
  defaultOwnerName: string;
  preferredUnit: WeightUnit;
}

function buildIncludeArchivedParents(
  initialAnimal: Animal | null,
  speciesAnimals: Animal[]
): boolean {
  if (!initialAnimal) return false;
  const sireArch = initialAnimal.sireId
    ? isAnimalArchived(speciesAnimals.find((a) => a.id === initialAnimal.sireId))
    : false;
  const damArch = initialAnimal.damId
    ? isAnimalArchived(speciesAnimals.find((a) => a.id === initialAnimal.damId))
    : false;
  return sireArch || damArch;
}

export function buildAnimalEditorFormState(init: AnimalEditorFormInit): AnimalEditorFormState {
  const {
    initialAnimal,
    speciesProfile,
    speciesAnimals,
    forcedSex,
    defaultPrefix,
    defaultBreederName,
    defaultOwnerName,
    preferredUnit,
  } = init;
  return {
    tattoo: initialAnimal?.tattoo || '',
    name: initialAnimal?.name || (defaultPrefix ? `${defaultPrefix} ` : ''),
    breed: initialAnimal?.breed || '',
    variety: initialAnimal?.variety || '',
    sex: forcedSex || initialAnimal?.sex || 'Female',
    status: initialAnimal?.status || 'Active',
    archived: initialAnimal ? isAnimalArchived(initialAnimal) : false,
    needsAttention: initialAnimal ? doesAnimalNeedAttention(initialAnimal) : false,
    pedigreePending: Boolean(initialAnimal?.pedigreePending),
    pedigreeRequestedDate: initialAnimal?.pedigreeRequestedDate || '',
    includeArchivedParents: buildIncludeArchivedParents(initialAnimal, speciesAnimals),
    birthDateIso: initialAnimal?.birthDateIso || '',
    weightInput: formatWeightInputValue(initialAnimal?.weightGrams || 0, preferredUnit),
    genotypeRaw: initialAnimal?.genotypeRaw || '',
    showLocusBuilder: false,
    rufusLevel: normalizeRufusLevel(initialAnimal?.rufusLevel),
    stagedPreset: null,
    stagedPresetChecks: {},
    suspectedCarrierOf: getAnimalCarrierDisclosures(initialAnimal).suspected,
    confirmedCarrierOf: getAnimalCarrierDisclosures(initialAnimal).confirmed,
    clearedCarrierOf: getAnimalCarrierDisclosures(initialAnimal).cleared,
    registrationNumber: initialAnimal?.registrationNumber || '',
    grandChampionNumber: initialAnimal?.grandChampionNumber || '',
    legsCount: String(initialAnimal?.legsCount || 0),
    cageLocation: initialAnimal?.cageLocation || '',
    breederName: initialAnimal?.breederName ?? defaultBreederName,
    ownerName: initialAnimal?.ownerName ?? defaultOwnerName,
    ownershipType: normalizeOwnershipType(initialAnimal?.ownershipType, 'Owned'),
    culled: Boolean(initialAnimal?.culled),
    cullKind: normalizeCullKind(initialAnimal?.cullKind),
    cullDateIso: initialAnimal?.cullDateIso || '',
    cullReason: initialAnimal?.cullReason || '',
    deceasedDateIso: initialAnimal?.deceasedDateIso || '',
    deathCause: initialAnimal?.deathCause || '',
    soldDateIso: initialAnimal?.soldDateIso || '',
    salePriceInput: initialAnimal?.salePriceCents && initialAnimal.salePriceCents > 0 ? (initialAnimal.salePriceCents / 100).toFixed(2) : '',
    purchaseCostInput: initialAnimal?.purchaseCostCents && initialAnimal.purchaseCostCents > 0 ? (initialAnimal.purchaseCostCents / 100).toFixed(2) : '',
    buyerName: initialAnimal?.buyerName || '',
    forSale: Boolean(initialAnimal?.forSale && initialAnimal.status !== 'Sold' && initialAnimal.status !== 'Deceased' && initialAnimal.status !== 'Archived' && !initialAnimal.archived),
    askingPriceInput: initialAnimal?.askingPriceCents && initialAnimal.askingPriceCents > 0 ? (initialAnimal.askingPriceCents / 100).toFixed(2) : '',
    saleNotes: initialAnimal?.saleNotes || '',
    sireId: initialAnimal?.sireId || '',
    damId: initialAnimal?.damId || '',
    notes: initialAnimal?.notes || '',
  };
}

type Setter<T> = (value: T | ((prev: T) => T)) => void;

type AnimalEditorFormSetters = {
  setTattoo: Setter<AnimalEditorFormState['tattoo']>;
  setName: Setter<AnimalEditorFormState['name']>;
  setBreed: Setter<AnimalEditorFormState['breed']>;
  setVariety: Setter<AnimalEditorFormState['variety']>;
  setSex: Setter<AnimalEditorFormState['sex']>;
  setStatus: Setter<AnimalEditorFormState['status']>;
  setArchived: Setter<AnimalEditorFormState['archived']>;
  setNeedsAttention: Setter<AnimalEditorFormState['needsAttention']>;
  setPedigreePending: Setter<AnimalEditorFormState['pedigreePending']>;
  setPedigreeRequestedDate: Setter<AnimalEditorFormState['pedigreeRequestedDate']>;
  setIncludeArchivedParents: Setter<AnimalEditorFormState['includeArchivedParents']>;
  setBirthDateIso: Setter<AnimalEditorFormState['birthDateIso']>;
  setWeightInput: Setter<AnimalEditorFormState['weightInput']>;
  setGenotypeRaw: Setter<AnimalEditorFormState['genotypeRaw']>;
  setShowLocusBuilder: Setter<AnimalEditorFormState['showLocusBuilder']>;
  setRufusLevel: Setter<AnimalEditorFormState['rufusLevel']>;
  setStagedPreset: Setter<AnimalEditorFormState['stagedPreset']>;
  setStagedPresetChecks: Setter<AnimalEditorFormState['stagedPresetChecks']>;
  setSuspectedCarrierOf: Setter<AnimalEditorFormState['suspectedCarrierOf']>;
  setConfirmedCarrierOf: Setter<AnimalEditorFormState['confirmedCarrierOf']>;
  setClearedCarrierOf: Setter<AnimalEditorFormState['clearedCarrierOf']>;
  setRegistrationNumber: Setter<AnimalEditorFormState['registrationNumber']>;
  setGrandChampionNumber: Setter<AnimalEditorFormState['grandChampionNumber']>;
  setLegsCount: Setter<AnimalEditorFormState['legsCount']>;
  setCageLocation: Setter<AnimalEditorFormState['cageLocation']>;
  setBreederName: Setter<AnimalEditorFormState['breederName']>;
  setOwnerName: Setter<AnimalEditorFormState['ownerName']>;
  setOwnershipType: Setter<AnimalEditorFormState['ownershipType']>;
  setCulled: Setter<AnimalEditorFormState['culled']>;
  setCullKind: Setter<AnimalEditorFormState['cullKind']>;
  setCullDateIso: Setter<AnimalEditorFormState['cullDateIso']>;
  setCullReason: Setter<AnimalEditorFormState['cullReason']>;
  setDeceasedDateIso: Setter<AnimalEditorFormState['deceasedDateIso']>;
  setDeathCause: Setter<AnimalEditorFormState['deathCause']>;
  setSoldDateIso: Setter<AnimalEditorFormState['soldDateIso']>;
  setSalePriceInput: Setter<AnimalEditorFormState['salePriceInput']>;
  setPurchaseCostInput: Setter<AnimalEditorFormState['purchaseCostInput']>;
  setBuyerName: Setter<AnimalEditorFormState['buyerName']>;
  setForSale: Setter<AnimalEditorFormState['forSale']>;
  setAskingPriceInput: Setter<AnimalEditorFormState['askingPriceInput']>;
  setSaleNotes: Setter<AnimalEditorFormState['saleNotes']>;
  setSireId: Setter<AnimalEditorFormState['sireId']>;
  setDamId: Setter<AnimalEditorFormState['damId']>;
  setNotes: Setter<AnimalEditorFormState['notes']>;
};

type AnimalEditorFormAction = {
  [K in keyof AnimalEditorFormState]: {
    type: K;
    value: AnimalEditorFormState[K] | ((prev: AnimalEditorFormState[K]) => AnimalEditorFormState[K]);
  };
}[keyof AnimalEditorFormState];

type AnimalEditorFormHandler<K extends keyof AnimalEditorFormState> = (
  state: AnimalEditorFormState,
  action: Extract<AnimalEditorFormAction, { type: K }>
) => AnimalEditorFormState;

function applyAnimalEditorFormField<K extends keyof AnimalEditorFormState>(
  state: AnimalEditorFormState,
  field: K,
  action: Extract<AnimalEditorFormAction, { type: K }>
): AnimalEditorFormState {
  const value = action.value as
    | AnimalEditorFormState[K]
    | ((prev: AnimalEditorFormState[K]) => AnimalEditorFormState[K]);
  return { ...state, [field]: resolve(state[field], value) };
}

const applyAnimalEditorFormTattoo: AnimalEditorFormHandler<'tattoo'> = (state, action) =>
  applyAnimalEditorFormField(state, 'tattoo', action);

const applyAnimalEditorFormName: AnimalEditorFormHandler<'name'> = (state, action) =>
  applyAnimalEditorFormField(state, 'name', action);

const applyAnimalEditorFormBreed: AnimalEditorFormHandler<'breed'> = (state, action) =>
  applyAnimalEditorFormField(state, 'breed', action);

const applyAnimalEditorFormVariety: AnimalEditorFormHandler<'variety'> = (state, action) =>
  applyAnimalEditorFormField(state, 'variety', action);

const applyAnimalEditorFormSex: AnimalEditorFormHandler<'sex'> = (state, action) =>
  applyAnimalEditorFormField(state, 'sex', action);

const applyAnimalEditorFormStatus: AnimalEditorFormHandler<'status'> = (state, action) =>
  applyAnimalEditorFormField(state, 'status', action);

const applyAnimalEditorFormArchived: AnimalEditorFormHandler<'archived'> = (state, action) =>
  applyAnimalEditorFormField(state, 'archived', action);

const applyAnimalEditorFormNeedsAttention: AnimalEditorFormHandler<'needsAttention'> = (state, action) =>
  applyAnimalEditorFormField(state, 'needsAttention', action);

const applyAnimalEditorFormPedigreePending: AnimalEditorFormHandler<'pedigreePending'> = (state, action) =>
  applyAnimalEditorFormField(state, 'pedigreePending', action);

const applyAnimalEditorFormPedigreeRequestedDate: AnimalEditorFormHandler<'pedigreeRequestedDate'> = (state, action) =>
  applyAnimalEditorFormField(state, 'pedigreeRequestedDate', action);

const applyAnimalEditorFormIncludeArchivedParents: AnimalEditorFormHandler<'includeArchivedParents'> = (state, action) =>
  applyAnimalEditorFormField(state, 'includeArchivedParents', action);

const applyAnimalEditorFormBirthDateIso: AnimalEditorFormHandler<'birthDateIso'> = (state, action) =>
  applyAnimalEditorFormField(state, 'birthDateIso', action);

const applyAnimalEditorFormWeightInput: AnimalEditorFormHandler<'weightInput'> = (state, action) =>
  applyAnimalEditorFormField(state, 'weightInput', action);

const applyAnimalEditorFormGenotypeRaw: AnimalEditorFormHandler<'genotypeRaw'> = (state, action) =>
  applyAnimalEditorFormField(state, 'genotypeRaw', action);

const applyAnimalEditorFormShowLocusBuilder: AnimalEditorFormHandler<'showLocusBuilder'> = (state, action) =>
  applyAnimalEditorFormField(state, 'showLocusBuilder', action);

const applyAnimalEditorFormRufusLevel: AnimalEditorFormHandler<'rufusLevel'> = (state, action) =>
  applyAnimalEditorFormField(state, 'rufusLevel', action);

const applyAnimalEditorFormStagedPreset: AnimalEditorFormHandler<'stagedPreset'> = (state, action) =>
  applyAnimalEditorFormField(state, 'stagedPreset', action);

const applyAnimalEditorFormStagedPresetChecks: AnimalEditorFormHandler<'stagedPresetChecks'> = (state, action) =>
  applyAnimalEditorFormField(state, 'stagedPresetChecks', action);

const applyAnimalEditorFormSuspectedCarrierOf: AnimalEditorFormHandler<'suspectedCarrierOf'> = (state, action) =>
  applyAnimalEditorFormField(state, 'suspectedCarrierOf', action);

const applyAnimalEditorFormConfirmedCarrierOf: AnimalEditorFormHandler<'confirmedCarrierOf'> = (state, action) =>
  applyAnimalEditorFormField(state, 'confirmedCarrierOf', action);

const applyAnimalEditorFormClearedCarrierOf: AnimalEditorFormHandler<'clearedCarrierOf'> = (state, action) =>
  applyAnimalEditorFormField(state, 'clearedCarrierOf', action);

const applyAnimalEditorFormRegistrationNumber: AnimalEditorFormHandler<'registrationNumber'> = (state, action) =>
  applyAnimalEditorFormField(state, 'registrationNumber', action);

const applyAnimalEditorFormGrandChampionNumber: AnimalEditorFormHandler<'grandChampionNumber'> = (state, action) =>
  applyAnimalEditorFormField(state, 'grandChampionNumber', action);

const applyAnimalEditorFormLegsCount: AnimalEditorFormHandler<'legsCount'> = (state, action) =>
  applyAnimalEditorFormField(state, 'legsCount', action);

const applyAnimalEditorFormCageLocation: AnimalEditorFormHandler<'cageLocation'> = (state, action) =>
  applyAnimalEditorFormField(state, 'cageLocation', action);

const applyAnimalEditorFormBreederName: AnimalEditorFormHandler<'breederName'> = (state, action) =>
  applyAnimalEditorFormField(state, 'breederName', action);

const applyAnimalEditorFormOwnerName: AnimalEditorFormHandler<'ownerName'> = (state, action) =>
  applyAnimalEditorFormField(state, 'ownerName', action);

const applyAnimalEditorFormOwnershipType: AnimalEditorFormHandler<'ownershipType'> = (state, action) =>
  applyAnimalEditorFormField(state, 'ownershipType', action);

const applyAnimalEditorFormCulled: AnimalEditorFormHandler<'culled'> = (state, action) =>
  applyAnimalEditorFormField(state, 'culled', action);

const applyAnimalEditorFormCullKind: AnimalEditorFormHandler<'cullKind'> = (state, action) =>
  applyAnimalEditorFormField(state, 'cullKind', action);

const applyAnimalEditorFormCullDateIso: AnimalEditorFormHandler<'cullDateIso'> = (state, action) =>
  applyAnimalEditorFormField(state, 'cullDateIso', action);

const applyAnimalEditorFormCullReason: AnimalEditorFormHandler<'cullReason'> = (state, action) =>
  applyAnimalEditorFormField(state, 'cullReason', action);

const applyAnimalEditorFormDeceasedDateIso: AnimalEditorFormHandler<'deceasedDateIso'> = (state, action) =>
  applyAnimalEditorFormField(state, 'deceasedDateIso', action);

const applyAnimalEditorFormDeathCause: AnimalEditorFormHandler<'deathCause'> = (state, action) =>
  applyAnimalEditorFormField(state, 'deathCause', action);

const applyAnimalEditorFormSoldDateIso: AnimalEditorFormHandler<'soldDateIso'> = (state, action) =>
  applyAnimalEditorFormField(state, 'soldDateIso', action);

const applyAnimalEditorFormSalePriceInput: AnimalEditorFormHandler<'salePriceInput'> = (state, action) =>
  applyAnimalEditorFormField(state, 'salePriceInput', action);

const applyAnimalEditorFormPurchaseCostInput: AnimalEditorFormHandler<'purchaseCostInput'> = (state, action) =>
  applyAnimalEditorFormField(state, 'purchaseCostInput', action);

const applyAnimalEditorFormBuyerName: AnimalEditorFormHandler<'buyerName'> = (state, action) =>
  applyAnimalEditorFormField(state, 'buyerName', action);

const applyAnimalEditorFormForSale: AnimalEditorFormHandler<'forSale'> = (state, action) =>
  applyAnimalEditorFormField(state, 'forSale', action);

const applyAnimalEditorFormAskingPriceInput: AnimalEditorFormHandler<'askingPriceInput'> = (state, action) =>
  applyAnimalEditorFormField(state, 'askingPriceInput', action);

const applyAnimalEditorFormSaleNotes: AnimalEditorFormHandler<'saleNotes'> = (state, action) =>
  applyAnimalEditorFormField(state, 'saleNotes', action);

const applyAnimalEditorFormSireId: AnimalEditorFormHandler<'sireId'> = (state, action) =>
  applyAnimalEditorFormField(state, 'sireId', action);

const applyAnimalEditorFormDamId: AnimalEditorFormHandler<'damId'> = (state, action) =>
  applyAnimalEditorFormField(state, 'damId', action);

const applyAnimalEditorFormNotes: AnimalEditorFormHandler<'notes'> = (state, action) =>
  applyAnimalEditorFormField(state, 'notes', action);

const ANIMAL_EDITOR_FORM_HANDLERS: {
  [K in keyof AnimalEditorFormState]: AnimalEditorFormHandler<K>;
} = {
  tattoo: applyAnimalEditorFormTattoo,
  name: applyAnimalEditorFormName,
  breed: applyAnimalEditorFormBreed,
  variety: applyAnimalEditorFormVariety,
  sex: applyAnimalEditorFormSex,
  status: applyAnimalEditorFormStatus,
  archived: applyAnimalEditorFormArchived,
  needsAttention: applyAnimalEditorFormNeedsAttention,
  pedigreePending: applyAnimalEditorFormPedigreePending,
  pedigreeRequestedDate: applyAnimalEditorFormPedigreeRequestedDate,
  includeArchivedParents: applyAnimalEditorFormIncludeArchivedParents,
  birthDateIso: applyAnimalEditorFormBirthDateIso,
  weightInput: applyAnimalEditorFormWeightInput,
  genotypeRaw: applyAnimalEditorFormGenotypeRaw,
  showLocusBuilder: applyAnimalEditorFormShowLocusBuilder,
  rufusLevel: applyAnimalEditorFormRufusLevel,
  stagedPreset: applyAnimalEditorFormStagedPreset,
  stagedPresetChecks: applyAnimalEditorFormStagedPresetChecks,
  suspectedCarrierOf: applyAnimalEditorFormSuspectedCarrierOf,
  confirmedCarrierOf: applyAnimalEditorFormConfirmedCarrierOf,
  clearedCarrierOf: applyAnimalEditorFormClearedCarrierOf,
  registrationNumber: applyAnimalEditorFormRegistrationNumber,
  grandChampionNumber: applyAnimalEditorFormGrandChampionNumber,
  legsCount: applyAnimalEditorFormLegsCount,
  cageLocation: applyAnimalEditorFormCageLocation,
  breederName: applyAnimalEditorFormBreederName,
  ownerName: applyAnimalEditorFormOwnerName,
  ownershipType: applyAnimalEditorFormOwnershipType,
  culled: applyAnimalEditorFormCulled,
  cullKind: applyAnimalEditorFormCullKind,
  cullDateIso: applyAnimalEditorFormCullDateIso,
  cullReason: applyAnimalEditorFormCullReason,
  deceasedDateIso: applyAnimalEditorFormDeceasedDateIso,
  deathCause: applyAnimalEditorFormDeathCause,
  soldDateIso: applyAnimalEditorFormSoldDateIso,
  salePriceInput: applyAnimalEditorFormSalePriceInput,
  purchaseCostInput: applyAnimalEditorFormPurchaseCostInput,
  buyerName: applyAnimalEditorFormBuyerName,
  forSale: applyAnimalEditorFormForSale,
  askingPriceInput: applyAnimalEditorFormAskingPriceInput,
  saleNotes: applyAnimalEditorFormSaleNotes,
  sireId: applyAnimalEditorFormSireId,
  damId: applyAnimalEditorFormDamId,
  notes: applyAnimalEditorFormNotes,
};

function runAnimalEditorFormHandler<K extends keyof AnimalEditorFormState>(
  state: AnimalEditorFormState,
  action: Extract<AnimalEditorFormAction, { type: K }>
): AnimalEditorFormState {
  const handler: AnimalEditorFormHandler<K> = ANIMAL_EDITOR_FORM_HANDLERS[action.type];
  return handler(state, action);
}

function animalEditorFormReducer(
  state: AnimalEditorFormState,
  action: AnimalEditorFormAction
): AnimalEditorFormState {
  return runAnimalEditorFormHandler(state, action);
}

export function useAnimalEditorForm(init: AnimalEditorFormInit): AnimalEditorFormState & AnimalEditorFormSetters {
  const [state, dispatch] = useReducer(
    animalEditorFormReducer,
    init,
    buildAnimalEditorFormState
  );
  const setters = useMemo<AnimalEditorFormSetters>(
    () => ({
    setTattoo: (value) => dispatch({ type: 'tattoo', value }),
    setName: (value) => dispatch({ type: 'name', value }),
    setBreed: (value) => dispatch({ type: 'breed', value }),
    setVariety: (value) => dispatch({ type: 'variety', value }),
    setSex: (value) => dispatch({ type: 'sex', value }),
    setStatus: (value) => dispatch({ type: 'status', value }),
    setArchived: (value) => dispatch({ type: 'archived', value }),
    setNeedsAttention: (value) => dispatch({ type: 'needsAttention', value }),
    setPedigreePending: (value) => dispatch({ type: 'pedigreePending', value }),
    setPedigreeRequestedDate: (value) => dispatch({ type: 'pedigreeRequestedDate', value }),
    setIncludeArchivedParents: (value) => dispatch({ type: 'includeArchivedParents', value }),
    setBirthDateIso: (value) => dispatch({ type: 'birthDateIso', value }),
    setWeightInput: (value) => dispatch({ type: 'weightInput', value }),
    setGenotypeRaw: (value) => dispatch({ type: 'genotypeRaw', value }),
    setShowLocusBuilder: (value) => dispatch({ type: 'showLocusBuilder', value }),
    setRufusLevel: (value) => dispatch({ type: 'rufusLevel', value }),
    setStagedPreset: (value) => dispatch({ type: 'stagedPreset', value }),
    setStagedPresetChecks: (value) => dispatch({ type: 'stagedPresetChecks', value }),
    setSuspectedCarrierOf: (value) => dispatch({ type: 'suspectedCarrierOf', value }),
    setConfirmedCarrierOf: (value) => dispatch({ type: 'confirmedCarrierOf', value }),
    setClearedCarrierOf: (value) => dispatch({ type: 'clearedCarrierOf', value }),
    setRegistrationNumber: (value) => dispatch({ type: 'registrationNumber', value }),
    setGrandChampionNumber: (value) => dispatch({ type: 'grandChampionNumber', value }),
    setLegsCount: (value) => dispatch({ type: 'legsCount', value }),
    setCageLocation: (value) => dispatch({ type: 'cageLocation', value }),
    setBreederName: (value) => dispatch({ type: 'breederName', value }),
    setOwnerName: (value) => dispatch({ type: 'ownerName', value }),
    setOwnershipType: (value) => dispatch({ type: 'ownershipType', value }),
    setCulled: (value) => dispatch({ type: 'culled', value }),
    setCullKind: (value) => dispatch({ type: 'cullKind', value }),
    setCullDateIso: (value) => dispatch({ type: 'cullDateIso', value }),
    setCullReason: (value) => dispatch({ type: 'cullReason', value }),
    setDeceasedDateIso: (value) => dispatch({ type: 'deceasedDateIso', value }),
    setDeathCause: (value) => dispatch({ type: 'deathCause', value }),
    setSoldDateIso: (value) => dispatch({ type: 'soldDateIso', value }),
    setSalePriceInput: (value) => dispatch({ type: 'salePriceInput', value }),
    setPurchaseCostInput: (value) => dispatch({ type: 'purchaseCostInput', value }),
    setBuyerName: (value) => dispatch({ type: 'buyerName', value }),
    setForSale: (value) => dispatch({ type: 'forSale', value }),
    setAskingPriceInput: (value) => dispatch({ type: 'askingPriceInput', value }),
    setSaleNotes: (value) => dispatch({ type: 'saleNotes', value }),
    setSireId: (value) => dispatch({ type: 'sireId', value }),
    setDamId: (value) => dispatch({ type: 'damId', value }),
    setNotes: (value) => dispatch({ type: 'notes', value }),
    }),
    [dispatch]
  );
  return { ...state, ...setters };
}

