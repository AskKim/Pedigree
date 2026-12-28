/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { describe, expect, it } from 'vitest';
import type { Animal } from '../models';
import { isValidCalendarIsoDate } from '../animalTimeline';
import {
  countHerdVisibleFacets,
  filterAndSortHerdAnimals,
  type HerdFilterAndSortInputs,
} from '../../components/herd/herdSelectors';
import { sanitizePersistedHerdFilter } from '../../components/herd/useHerdFilterState';

function makeAnimal(id: string, overrides: Partial<Animal> = {}): Animal {
  return {
    id,
    species: 'rabbit',
    name: id,
    tattoo: id,
    sex: 'Female',
    status: 'Active',
    breed: 'Rex',
    variety: 'Black',
    birthDateIso: '2025-05-01',
    weightGrams: 1500,
    genotype: [],
    genotypeRaw: '',
    registrationNumber: '',
    grandChampionNumber: '',
    legsCount: 0,
    cageLocation: '',
    breederName: '',
    ownerName: '',
    sireId: '',
    damId: '',
    notes: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('WO-44 pending pedigree flag & filter', () => {
  it('sanitizes pendingPedigreeOnly strictly (old JSON & corrupt values default false)', () => {
    expect(sanitizePersistedHerdFilter({}).pendingPedigreeOnly).toBe(false);
    expect(sanitizePersistedHerdFilter({ pendingPedigreeOnly: 'yes' }).pendingPedigreeOnly).toBe(false);
    expect(sanitizePersistedHerdFilter({ pendingPedigreeOnly: 1 }).pendingPedigreeOnly).toBe(false);
    expect(sanitizePersistedHerdFilter({ pendingPedigreeOnly: null }).pendingPedigreeOnly).toBe(false);
    expect(sanitizePersistedHerdFilter({ pendingPedigreeOnly: true }).pendingPedigreeOnly).toBe(true);
  });

  it('validates requested date without silent rollover', () => {
    expect(isValidCalendarIsoDate('2026-02-28')).toBe(true);
    expect(isValidCalendarIsoDate('2026-02-30')).toBe(false);
    expect(isValidCalendarIsoDate('2026-02')).toBe(false);
  });

  it('treats animals lacking pedigreePending as not pending and counts facet excluding itself', () => {
    const a1 = makeAnimal('a1'); // no field at all
    const a2 = makeAnimal('a2', { pedigreePending: true, pedigreeRequestedDate: '2026-03-01' });
    const a3 = makeAnimal('a3', { pedigreePending: false });
    const baseInputs: HerdFilterAndSortInputs = {
      animals: [a1, a2, a3],
      query: '',
      statusFilter: 'Active',
      filterKey: 'all',
      sortBy: 'default',
      hasCarrierFilter: false,
      carrierFilterMode: 'all',
      carrierTraitQuery: '',
      fullCarrierAnalysisById: new Map(),
      conflictsByAnimalId: new Map(),
      withdrawalByAnimalId: new Map(),
      todayIso: '2026-12-26',
    };

    const unfilteredFacets = countHerdVisibleFacets(baseInputs);
    expect(unfilteredFacets.pendingPedigreeCount).toBe(1);

    const activeFacets = countHerdVisibleFacets({ ...baseInputs, pendingPedigreeOnly: true });
    expect(activeFacets.pendingPedigreeCount).toBe(1);

    const filtered = filterAndSortHerdAnimals({ ...baseInputs, pendingPedigreeOnly: true });
    expect(filtered.map((a) => a.id)).toEqual(['a2']);

    // When the last pending animal is cleared while filter is active, count drops to 0.
    const clearedFacets = countHerdVisibleFacets({
      ...baseInputs,
      animals: [a1, { ...a2, pedigreePending: undefined, pedigreeRequestedDate: undefined }, a3],
      pendingPedigreeOnly: true,
    });
    expect(clearedFacets.pendingPedigreeCount).toBe(0);
  });
});
