/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: the herd list's counting, filtering, sorting and window maths, in one place
 * and free of React state, so the screen is only markup and handlers.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * The derivation half of `src/components/HerdScreen.tsx`, moved verbatim (IMP-557): the filter-tab
 * counts, the carrier-lineage analysis maps, the filter+sort pass, the virtual-window slice and the
 * COI map builder. Each function takes exactly the inputs its `useMemo` dependency array named, and
 * the screen keeps the same `useMemo` wrappers and dependency arrays, so hook order, sort stability
 * and every threshold (page size, window bounds, conflict priority) are unchanged.
 */
import { isAppRouteEnabled } from '../../app/ModuleHider';
import type { Animal, AnimalPhoto, SpeciesProfile } from '../../domain/models';
import {
  animalMatchesCustomFieldQuery,
  type CustomFieldDefinition,
} from '../../domain/customSpeciesFields';
import type { AnimalCarrierLineageAnalysis, HerdCarrierFilterMode } from '../../domain/carrierGenetics';
import { analyzeAnimalCarrierLineage, doesAnimalMatchCarrierFilter } from '../../domain/carrierGenetics';
import type { AnimalWithdrawalEvaluation } from '../../domain/alerts';
import type { ActiveSpeciesData } from '../../hooks/workspaceStore/storeFacades';
import type { HerdFilterTab, HerdStatusFilter, HerdSortOption } from './useHerdFilterState';
import { getConflictSortPriority } from '../../domain/animalConflicts';
import { getSpeciesCoiEvaluator } from '../../domain/pedigreeCalculator';
import {
  doesAnimalNeedAttention,
  isAnimalActive,
  isAnimalArchived,
  isAnimalAvailableForSale,
  isAnimalCullPending,
  collectSampleManagedAnimalIds,
  parseIsoUtcMs,
  resolveAgeStatus,
  todayDateIso,
} from '../../domain/models';

const LEADING_YMD_REGEX = /^(\d{4}-\d{2}-\d{2})/;

function parseLeadingYmdUtcMs(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const match = LEADING_YMD_REGEX.exec(raw.trim());
  if (!match) return null;
  return parseIsoUtcMs(match[1]);
}

/**
 * True when an animal has at least one dated photo and the newest valid photo date is strictly
 * more than `maxDays` calendar days before `todayIso` (using UTC math, DST-safe).
 */
export function isAnimalPhotoStale(
  photos: ReadonlyArray<Pick<AnimalPhoto, 'createdAt' | 'updatedAt'>> | undefined,
  todayIso: string,
  maxDays = 183
): boolean {
  if (!photos || photos.length === 0 || !Number.isFinite(maxDays)) return false;
  const todayUtc = parseLeadingYmdUtcMs(todayIso);
  if (todayUtc === null) return false;
  const effectiveMaxDays = maxDays >= 0 ? maxDays : 183;
  let newestUtc: number | null = null;
  for (const photo of photos) {
    if (!photo || typeof photo !== 'object') continue;
    const ms = parseLeadingYmdUtcMs(photo.createdAt) ?? parseLeadingYmdUtcMs(photo.updatedAt);
    if (ms === null) continue;
    if (newestUtc === null || ms > newestUtc) {
      newestUtc = ms;
    }
  }
  if (newestUtc === null) return false;
  return (todayUtc - newestUtc) / 86_400_000 > effectiveMaxDays;
}

function isAnimalMissingPhoto(
  a: Animal,
  photosByAnimalId: ActiveSpeciesData['photosByAnimalId'] | undefined
): boolean {
  return !a.offloadedColdKey && (photosByAnimalId?.get(a.id)?.length ?? 0) === 0;
}

/** A species' junior-age line and optional custom field defs, or nothing when absent. */
type JuniorAgeProfile = Pick<SpeciesProfile, 'name' | 'juniorAgeMonths'> & {
  customFields?: CustomFieldDefinition[];
};

/**
 * One analysis per unchanged animal, kept across renders. The herd screen derives a carrier map on
 * every render — the search box redraws it three times per keystroke — and
 * `analyzeAnimalCarrierLineage` walks the record's ancestors each time it runs (about 0.03 ms a row
 * on the 427-animal seed at 390 wide). An `Animal` is an immutable snapshot and `herdById` is
 * rebuilt whenever any record changes, so the same object with the same map can only produce the
 * same analysis: a hit is a saved walk, never a stale answer.
 */
const carrierAnalysisCache = new WeakMap<
  Animal,
  { herdById: Map<string, Animal>; analysis: AnimalCarrierLineageAnalysis }
>();

function analyzeCarrierLineageOnce(
  animal: Animal,
  herdById: Map<string, Animal>
): AnimalCarrierLineageAnalysis {
  const cached = carrierAnalysisCache.get(animal);
  if (cached && cached.herdById === herdById) return cached.analysis;
  const analysis = analyzeAnimalCarrierLineage(animal, herdById);
  carrierAnalysisCache.set(animal, { herdById, analysis });
  return analysis;
}

/**
 * The one herd-scope rule: which record belongs in the selected status scope. Every count, the list
 * and the breed chips use it, so the three scopes partition the herd and Active can never quietly
 * keep an animal that another scope also shows.
 */
function animalInHerdScope(
  animal: Pick<Animal, 'archived' | 'status' | 'culled' | 'cullKind'>,
  scope: HerdStatusFilter
): boolean {
  if (scope === 'Archived') return isAnimalArchived(animal);
  if (scope === 'Cull') return isAnimalCullPending(animal);
  return isAnimalActive(animal);
}

/**
 * The age chip an animal belongs to. Exactly one group applies to every animal, so the three age
 * chips add up to the status scope instead of overlapping it. `Junior` is the record's own status;
 * a `Kit` crosses to `Junior` on its species' junior age, the birthday-month line
 * `promoteAgedKits` writes at the next load. A record with no profile or no usable birth date
 * stays the status the keeper gave it.
 */
export type HerdAgeGroup = 'Kit' | 'Junior' | 'Adult';

/** The age dropdown's value: `all` keeps every age bracket in the list. */
export type HerdAgeFilter = 'all' | HerdAgeGroup;

interface HerdAgeBracket {
  key: HerdAgeGroup;
  /** Plural label the age dropdown shows for this bracket. */
  label: string;
}

/**
 * Age brackets in dropdown order, oldest first. A future Intermediate bracket slots into this
 * list between Adults and Juniors; the screen builds its options from this array.
 */
export const HERD_AGE_BRACKETS: readonly HerdAgeBracket[] = [
  { key: 'Adult', label: 'Adults' },
  { key: 'Junior', label: 'Juniors' },
  { key: 'Kit', label: 'Kits' },
];

export function resolveHerdAgeGroup(
  animal: Pick<Animal, 'status' | 'birthDateIso'>,
  speciesProfile?: JuniorAgeProfile | null,
  referenceDateIso: string = todayDateIso()
): HerdAgeGroup {
  if (animal.status === 'Junior') return 'Junior';
  if (animal.status !== 'Kit') return 'Adult';
  if (!speciesProfile) return 'Kit';
  return resolveAgeStatus(animal.birthDateIso, speciesProfile, referenceDateIso) === 'Junior'
    ? 'Junior'
    : 'Kit';
}

/** One breed in a species herd, with how many animals carry it. */
interface HerdBreedOption {
  /** The breed text exactly as the herd spells it, used as the filter value. */
  breed: string;
  count: number;
}

/**
 * The named breeds present in a herd, A–Z, with a count each, so a rabbitry that runs two breeds
 * side by side can pick one. An animal with no breed text is not in this list; the Herd breed view
 * adds the no-breed group separately with `countHerdNoBreedAnimals`.
 */
function normalizeHerdBreedLabel(raw: string): string {
  const t = raw.trim();
  if (!t.includes('×')) return t;
  const parts = t.replace(/[()]/g, '').split('×').map((p) => p.trim()).filter(Boolean);
  return parts.filter((p, i) => parts.findIndex((q) => q.toLowerCase() === p.toLowerCase()) === i).join(' × ');
}

export function listHerdBreeds(animals: Animal[]): HerdBreedOption[] {
  const byKey = new Map<string, { breed: string; count: number }>();
  for (const a of animals) {
    const breed = normalizeHerdBreedLabel(a.breed || '');
    if (!breed) continue;
    const key = breed.toLowerCase();
    const found = byKey.get(key);
    if (found) found.count += 1;
    else byKey.set(key, { breed, count: 1 });
  }
  return [...byKey.values()].sort((a, b) => a.breed.localeCompare(b.breed));
}

/** The breed filter value that scopes the Herd list to animals with no breed text. */
export const HERD_NO_BREED_FILTER = '__herd_no_breed__';

/** Count the animals whose breed text is empty or only spaces. */
export function countHerdNoBreedAnimals(animals: Animal[]): number {
  let count = 0;
  for (const a of animals) {
    if (!(a.breed || '').trim()) count += 1;
  }
  return count;
}

interface HerdFilterTabCounts {
  maleCount: number;
  femaleCount: number;
  kitCount: number;
  juniorCount: number;
  adultCount: number;
  activeCount: number;
  cullCount: number;
  forSaleCount: number;
  archivedCount: number;
  /** The archived kinds, so the Active option can name what it leaves out. */
  retiredCount: number;
  soldCount: number;
  deceasedCount: number;
  needsAttentionCount: number;
  needsFixCount: number;
  withdrawalCount: number;
}

export function countHerdFilterTabCounts(
  animals: Animal[],
  withdrawalByAnimalId: Map<string, AnimalWithdrawalEvaluation>,
  statusFilter: HerdStatusFilter,
  speciesProfile?: JuniorAgeProfile | null,
  todayIso: string = todayDateIso()
): HerdFilterTabCounts {
  let male = 0;
  let female = 0;
  let kit = 0;
  let junior = 0;
  let adult = 0;
  let active = 0;
  let cull = 0;
  let forSale = 0;
  let archived = 0;
  let retired = 0;
  let sold = 0;
  let deceased = 0;
  let needsAttention = 0;
  let needsFix = 0;
  let withdrawal = 0;
  for (const a of animals) {
    // The three status totals label the dropdown, so they always count the whole herd; every
    // category total counts only the records in the selected status.
    if (isAnimalArchived(a)) {
      archived++;
      if (a.status === 'Retired') retired++;
      else if (a.status === 'Sold') sold++;
      else if (a.status === 'Deceased') deceased++;
    } else if (isAnimalCullPending(a)) {
      cull++;
    }
    if (isAnimalActive(a)) active++;
    if (!animalInHerdScope(a, statusFilter)) continue;
    if (a.sex === 'Male') male++;
    else if (a.sex === 'Female') female++;
    const age = resolveHerdAgeGroup(a, speciesProfile, todayIso);
    if (age === 'Kit') kit++;
    else if (age === 'Junior') junior++;
    else adult++;
    if (isAnimalAvailableForSale(a)) forSale++;
    if (doesAnimalNeedAttention(a)) needsAttention++;
    if (a.needsFixLater) needsFix++;
    if (withdrawalByAnimalId.get(a.id)?.isActive) withdrawal++;
  }
  return {
    maleCount: male,
    femaleCount: female,
    kitCount: kit,
    juniorCount: junior,
    adultCount: adult,
    activeCount: active,
    cullCount: cull,
    forSaleCount: forSale,
    archivedCount: archived,
    retiredCount: retired,
    soldCount: sold,
    deceasedCount: deceased,
    needsAttentionCount: needsAttention,
    needsFixCount: needsFix,
    withdrawalCount: withdrawal,
  };
}

export interface HerdVisibleFacetCounts {
  activeCount: number;
  cullCount: number;
  archivedCount: number;
  maleCount: number;
  femaleCount: number;
  allAgesCount: number;
  kitCount: number;
  juniorCount: number;
  adultCount: number;
  forSaleCount: number;
  sampleCount: number;
  withdrawalCount: number;
  needsAttentionCount: number;
  needsFixCount: number;
  conflictsCount: number;
  missingPhotoCount: number;
  pendingPedigreeCount: number;
}

/**
 * The counts a keeper reads beside the filters, each counting the rows the list would show for
 * that choice while every other active filter stays in force. The status choices exclude the
 * status scope, the sex choices exclude the sex scope, the age choices exclude the age scope, and
 * the flag chips exclude the chip scope, so the selected choice and the footer always agree.
 */
export function countHerdVisibleFacets(
  inputs: HerdFilterAndSortInputs
): HerdVisibleFacetCounts {
  // One pass (batch 11): this used to re-run the whole filter fifteen times
  // per keystroke, lowercasing seven fields per animal each time. Each animal
  // is now judged once, dimension by dimension, and every count is the same
  // conjunction the per-choice filter ran — only the named dimension swapped.
  const ctx = prepareHerdFilter(inputs);
  const counts: HerdVisibleFacetCounts = {
    activeCount: 0, cullCount: 0, archivedCount: 0, maleCount: 0, femaleCount: 0,
    allAgesCount: 0, kitCount: 0, juniorCount: 0, adultCount: 0, forSaleCount: 0,
    sampleCount: 0, withdrawalCount: 0, needsAttentionCount: 0, needsFixCount: 0,
    conflictsCount: 0, missingPhotoCount: 0, pendingPedigreeCount: 0,
  };
  for (const a of inputs.animals) {
    const parts = herdFilterParts(ctx, a);
    if (!parts.common) continue;
    const scope = parts.scope[inputs.statusFilter];
    const sex = ctx.sexFilter === 'all' || a.sex === ctx.sexFilter;
    const age = !ctx.ageFilter || ctx.ageFilter === 'all' || parts.ageGroup() === ctx.ageFilter;
    const chip = parts.chip(inputs.filterKey);
    const missing = isAnimalMissingPhoto(a, inputs.photosByAnimalId);
    const photoOk = inputs.missingPhotoOnly !== true || missing;
    const pendingPedigree = a.pedigreePending === true;
    const pendingPedigreeOk = inputs.pendingPedigreeOnly !== true || pendingPedigree;
    if (sex && age && chip && photoOk && pendingPedigreeOk) {
      if (parts.scope.Active) counts.activeCount += 1;
      if (parts.scope.Cull) counts.cullCount += 1;
      if (parts.scope.Archived) counts.archivedCount += 1;
    }
    if (scope && age && chip && photoOk && pendingPedigreeOk) {
      if (a.sex === 'Male') counts.maleCount += 1;
      if (a.sex === 'Female') counts.femaleCount += 1;
    }
    if (scope && sex && chip && photoOk && pendingPedigreeOk) {
      counts.allAgesCount += 1;
      if (parts.ageGroup() === 'Kit') counts.kitCount += 1;
      else if (parts.ageGroup() === 'Junior') counts.juniorCount += 1;
      else counts.adultCount += 1;
    }
    if (scope && sex && age && photoOk && pendingPedigreeOk) {
      if (parts.chip('ForSale')) counts.forSaleCount += 1;
      if (parts.chip('Sample')) counts.sampleCount += 1;
      if (parts.chip('Withdrawal')) counts.withdrawalCount += 1;
      if (parts.chip('NeedsAttention')) counts.needsAttentionCount += 1;
      if (parts.chip('NeedsFix')) counts.needsFixCount += 1;
      if (parts.chip('Conflicts')) counts.conflictsCount += 1;
    }
    if (scope && sex && age && chip && pendingPedigreeOk && missing) {
      counts.missingPhotoCount += 1;
    }
    if (scope && sex && age && chip && photoOk && pendingPedigree) {
      counts.pendingPedigreeCount += 1;
    }
  }
  return counts;
}

export function buildFullCarrierAnalysisById(
  animals: Animal[],
  herdById: Map<string, Animal>,
  hasCarrierFilter: boolean
): Map<string, AnimalCarrierLineageAnalysis> {
    const map = new Map<string, AnimalCarrierLineageAnalysis>();
    if (!hasCarrierFilter) return map;
    for (const a of animals) {
      map.set(a.id, analyzeCarrierLineageOnce(a, herdById));
    }
    return map;
}

export interface HerdFilterAndSortInputs {
  animals: Animal[];
  query: string;
  statusFilter: HerdStatusFilter;
  filterKey: HerdFilterTab;
  sortBy: HerdSortOption;
  /** Exact breed text to scope to, `HERD_NO_BREED_FILTER` for no breed, or `''` for every breed. */
  breedFilter?: string;
  /** Dropdown sex scope: `all` or one sex. */
  sexFilter?: 'all' | 'Male' | 'Female';
  /** Dropdown age scope, or `all`/absent for every age bracket. */
  ageFilter?: HerdAgeFilter;
  /** The species' junior-age line and today, so an age chip's rows match its count. */
  speciesProfile?: JuniorAgeProfile | null;
  todayIso?: string;
  hasCarrierFilter: boolean;
  carrierFilterMode: HerdCarrierFilterMode;
  carrierTraitQuery: string;
  fullCarrierAnalysisById: Map<string, AnimalCarrierLineageAnalysis>;
  conflictsByAnimalId: ActiveSpeciesData['conflictsByAnimalId'];
  withdrawalByAnimalId: Map<string, AnimalWithdrawalEvaluation>;
  sampleManagedIds?: ReadonlySet<string>;
  photosByAnimalId?: ActiveSpeciesData['photosByAnimalId'];
  missingPhotoOnly?: boolean;
  pendingPedigreeOnly?: boolean;
}

/** The filter inputs resolved once per pass, shared by the list and the facet counts. */
interface HerdFilterContext {
  inputs: HerdFilterAndSortInputs;
  sampleManagedIds: ReadonlySet<string>;
  query: string;
  noBreedFilter: boolean;
  breedKey: string;
  sexFilter: 'all' | 'Male' | 'Female';
  ageFilter?: HerdAgeFilter;
  todayIso: string;
}

const sampleManagedCache = new WeakMap<Animal[], ReadonlySet<string>>();

function prepareHerdFilter(inputs: HerdFilterAndSortInputs): HerdFilterContext {
  const rawBreedFilter = (inputs.breedFilter ?? '').trim();
  const noBreedFilter = rawBreedFilter === HERD_NO_BREED_FILTER;
  return {
    inputs,
    sampleManagedIds:
      inputs.sampleManagedIds ??
      (() => {
        let cached = sampleManagedCache.get(inputs.animals);
        if (!cached) {
          cached = collectSampleManagedAnimalIds(inputs.animals);
          sampleManagedCache.set(inputs.animals, cached);
        }
        return cached;
      })(),
    query: inputs.query.trim().toLowerCase(),
    noBreedFilter,
    breedKey: noBreedFilter ? '' : normalizeHerdBreedLabel(rawBreedFilter).toLowerCase(),
    sexFilter: inputs.sexFilter ?? 'all',
    ageFilter: inputs.ageFilter,
    todayIso: inputs.todayIso ?? todayDateIso(),
  };
}

/**
 * Lowercased search fields per unchanged animal (batch 11): typing used to
 * lowercase seven fields per animal per keystroke, times fifteen facet
 * passes. Animals are immutable snapshots, so identity is a sound key; the
 * cage field joins only while the Cages module is on, as before.
 */
const searchFieldsCache = new WeakMap<Animal, { cages: boolean; fields: string[] }>();

function herdSearchFields(a: Animal): string[] {
  const cages = isAppRouteEnabled('cages');
  const cached = searchFieldsCache.get(a);
  if (cached && cached.cages === cages) return cached.fields;
  const fields = [
    a.name, a.tattoo, a.registrationNumber, a.grandChampionNumber,
    a.breed, a.variety, a.notes || '',
    ...(cages ? [a.cageLocation] : []),
  ].map((field) => (field || '').toLowerCase());
  searchFieldsCache.set(a, { cages, fields });
  return fields;
}

interface HerdFilterParts {
  /** Breed, carrier and search: the dimensions no facet count swaps out. */
  common: boolean;
  scope: Record<HerdStatusFilter, boolean>;
  ageGroup: () => HerdAgeGroup;
  chip: (key: HerdFilterTab) => boolean;
}

/** Judges one animal dimension by dimension; the list and every facet count read these. */
function herdFilterParts(ctx: HerdFilterContext, a: Animal): HerdFilterParts {
  const { inputs } = ctx;
  const breedOk = ctx.noBreedFilter
    ? (a.breed || '').trim() === ''
    : !ctx.breedKey || normalizeHerdBreedLabel(a.breed || '').toLowerCase() === ctx.breedKey;
  const carrierOk =
    !inputs.hasCarrierFilter ||
    (() => {
      const analysis = inputs.fullCarrierAnalysisById.get(a.id);
      return !!analysis && doesAnimalMatchCarrierFilter(analysis, inputs.carrierFilterMode, inputs.carrierTraitQuery);
    })();
  const queryOk =
    !ctx.query ||
    herdSearchFields(a).some((field) => field.includes(ctx.query)) ||
    animalMatchesCustomFieldQuery(inputs.speciesProfile?.customFields, a.customFields, ctx.query);
  const common = breedOk && carrierOk && queryOk;
  // Scope, age and chips are only read when the common dimensions pass, so
  // they resolve lazily and memoize: a search that excludes most of the herd
  // pays for the search alone.
  let ageGroupCache: HerdAgeGroup | null = null;
  const ageGroup = (): HerdAgeGroup => {
    ageGroupCache ??= resolveHerdAgeGroup(a, inputs.speciesProfile ?? null, ctx.todayIso);
    return ageGroupCache;
  };
  const chipCache = new Map<HerdFilterTab, boolean>();
  const chip = (key: HerdFilterTab): boolean => {
    const cached = chipCache.get(key);
    if (cached !== undefined) return cached;
    let result: boolean;
    switch (key) {
      case 'Male': result = a.sex === 'Male'; break;
      case 'Female': result = a.sex === 'Female'; break;
      // The three age chips share one rule with their counts, so no two chips
      // hold one animal and no scoped animal sits outside them.
      case 'Kit':
      case 'Junior':
      case 'Adult': result = ageGroup() === key; break;
      case 'ForSale': result = isAnimalAvailableForSale(a); break;
      case 'Withdrawal': result = !!inputs.withdrawalByAnimalId.get(a.id)?.isActive; break;
      case 'NeedsAttention': result = doesAnimalNeedAttention(a); break;
      case 'NeedsFix': result = !!a.needsFixLater; break;
      // The filter matches the chip: built-in sample rows plus sample-managed animals.
      case 'Sample': result = ctx.sampleManagedIds.has(a.id); break;
      case 'Conflicts': result = !!inputs.conflictsByAnimalId.get(a.id)?.hasAnyConflict; break;
      default: result = true;
    }
    chipCache.set(key, result);
    return result;
  };
  return {
    common,
    scope: common
      ? {
          Active: isAnimalActive(a),
          Cull: isAnimalCullPending(a),
          Archived: isAnimalArchived(a),
        }
      : { Active: false, Cull: false, Archived: false },
    ageGroup,
    chip,
  };
}

export function filterAndSortHerdAnimals(inputs: HerdFilterAndSortInputs): Animal[] {
  const { animals, statusFilter, filterKey, sortBy, conflictsByAnimalId, withdrawalByAnimalId } = inputs;
  const ctx = prepareHerdFilter(inputs);
  const filtered = animals.filter((a) => {
    const parts = herdFilterParts(ctx, a);
    return (
      parts.common &&
      parts.scope[statusFilter] &&
      (ctx.sexFilter === 'all' || a.sex === ctx.sexFilter) &&
      (!ctx.ageFilter || ctx.ageFilter === 'all' || parts.ageGroup() === ctx.ageFilter) &&
      parts.chip(filterKey) &&
      (inputs.missingPhotoOnly !== true || isAnimalMissingPhoto(a, inputs.photosByAnimalId)) &&
      (inputs.pendingPedigreeOnly !== true || a.pedigreePending === true)
    );
  });

  if (sortBy === 'default') return filtered;

  return [...filtered].sort((a, b) => {
    if (sortBy === 'conflicts_first') {
      const pa = getConflictSortPriority(conflictsByAnimalId.get(a.id));
      const pb = getConflictSortPriority(conflictsByAnimalId.get(b.id));
      if (pa !== pb) return pa - pb;
      return a.name.localeCompare(b.name);
    }
    if (sortBy === 'withdrawal_soonest') {
      const wa = withdrawalByAnimalId.get(a.id)?.daysRemaining ?? Number.POSITIVE_INFINITY;
      const wb = withdrawalByAnimalId.get(b.id)?.daysRemaining ?? Number.POSITIVE_INFINITY;
      if (wa !== wb) return wa - wb;
      return a.name.localeCompare(b.name);
    }
    if (sortBy === 'breed') {
      const ba = (a.breed || '').trim().toLowerCase();
      const bb = (b.breed || '').trim().toLowerCase();
      // A record with no breed text sorts after the named breeds rather than ahead of them.
      if (!ba !== !bb) return ba ? -1 : 1;
      return ba.localeCompare(bb) || a.name.localeCompare(b.name);
    }
    if (sortBy === 'name') {
      return a.name.localeCompare(b.name);
    }
    if (sortBy === 'tattoo') {
      const ta = (a.tattoo || '').trim();
      const tb = (b.tattoo || '').trim();
      if (!ta !== !tb) return ta ? -1 : 1;
      return ta.localeCompare(tb) || a.name.localeCompare(b.name);
    }
    if (sortBy === 'newest_dob') {
      return (b.birthDateIso || '').localeCompare(a.birthDateIso || '') || a.name.localeCompare(b.name);
    }
    return 0;
  });
}

export function sliceVisibleHerdAnimals(
  filteredAnimals: Animal[],
  startIndex: number,
  endIndex: number
): Animal[] {
  return filteredAnimals.length > 0 && endIndex >= startIndex
    ? filteredAnimals.slice(startIndex, endIndex + 1)
    : [];
}

export function buildCarrierAnalysisById(
  hasCarrierFilter: boolean,
  fullCarrierAnalysisById: Map<string, AnimalCarrierLineageAnalysis>,
  activeAnimal: Animal | null,
  visibleAnimals: Animal[],
  herdById: Map<string, Animal>
): Map<string, AnimalCarrierLineageAnalysis> {
    if (hasCarrierFilter) return fullCarrierAnalysisById;
    const map = new Map<string, AnimalCarrierLineageAnalysis>();
    if (activeAnimal) {
      map.set(activeAnimal.id, analyzeCarrierLineageOnce(activeAnimal, herdById));
    }
    for (const a of visibleAnimals) {
      if (!map.has(a.id)) {
        map.set(a.id, analyzeCarrierLineageOnce(a, herdById));
      }
    }
    return map;
}

export function buildVisibleCoiByAnimalId(
  activeAnimal: Animal | null,
  visibleAnimals: Animal[],
  coiByAnimalId: ActiveSpeciesData['coiByAnimalId'],
  herdById: Map<string, Animal>
): ActiveSpeciesData['coiByAnimalId'] {
    if (!activeAnimal && visibleAnimals.length === 0) return coiByAnimalId;
    const needCompute =
      (activeAnimal && !coiByAnimalId.has(activeAnimal.id)) ||
      visibleAnimals.some((a) => !coiByAnimalId.has(a.id));
    if (!needCompute) return coiByAnimalId;
    const evaluator = getSpeciesCoiEvaluator(herdById);
    const map = new Map(coiByAnimalId);
    if (activeAnimal && !map.has(activeAnimal.id)) {
      map.set(activeAnimal.id, evaluator.calculateAnimalCoi(activeAnimal));
    }
    for (const a of visibleAnimals) {
      if (!map.has(a.id)) {
        map.set(a.id, evaluator.calculateAnimalCoi(a));
      }
    }
    return map;
}
