/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import {
  countHerdVisibleFacets,
  filterAndSortHerdAnimals,
  isAnimalPhotoStale,
} from '../../components/herd/herdSelectors';
import { sanitizePersistedHerdFilter } from '../../components/herd/useHerdFilterState';
import type { Animal, AnimalPhoto } from '../models';

function makeAnimal(overrides: Partial<Animal> & { id: string }): Animal {
  return {
    species: 'Rabbit',
    name: overrides.id,
    tattoo: '',
    sex: 'Female',
    breed: 'Holland Lop',
    variety: 'Broken',
    status: 'Active',
    birthDateIso: '2025-01-01',
    sireId: '',
    damId: '',
    weightGrams: 1600,
    genotype: [],
    genotypeRaw: '',
    legsCount: 0,
    registrationNumber: '',
    grandChampionNumber: '',
    cageLocation: '',
    breederName: '',
    ownerName: '',
    notes: '',
    createdAt: '2025-01-01T00:00:00Z',
    updatedAt: '2025-01-01T00:00:00Z',
    ...overrides,
  };
}

function makePhoto(id: string, animalId: string, createdAt: string, updatedAt = createdAt): AnimalPhoto {
  return {
    id,
    species: 'Rabbit',
    animalId,
    isPrimary: true,
    sortOrder: 0,
    caption: '',
    originalFileName: `${id}.jpg`,
    mimeType: 'image/jpeg',
    width: 100,
    height: 100,
    originalBytes: 1000,
    storedBytes: 500,
    thumbnailDataUrl: '',
    dataUrl: '',
    createdAt,
    updatedAt,
  };
}

describe('WO-27 missing photo filter & stale photo hint', () => {
  it('sanitizes missingPhotoOnly strictly (old JSON & corrupt values default false)', () => {
    expect(sanitizePersistedHerdFilter({}).missingPhotoOnly).toBe(false);
    expect(sanitizePersistedHerdFilter({ missingPhotoOnly: 'true' }).missingPhotoOnly).toBe(false);
    expect(sanitizePersistedHerdFilter({ missingPhotoOnly: 1 }).missingPhotoOnly).toBe(false);
    expect(sanitizePersistedHerdFilter({ missingPhotoOnly: null }).missingPhotoOnly).toBe(false);
    expect(sanitizePersistedHerdFilter({ missingPhotoOnly: true }).missingPhotoOnly).toBe(true);
  });

  it('enforces exact 183 / 184 day boundary, DST safety, future, and invalid dates', () => {
    // 2026-06-27 to 2026-12-27 is exactly 183 days
    expect(isAnimalPhotoStale([{ createdAt: '2026-06-27T10:00:00Z', updatedAt: '' }], '2026-12-27')).toBe(false);
    // 2026-06-26 to 2026-12-27 is 184 days
    expect(isAnimalPhotoStale([{ createdAt: '2026-06-26T10:00:00Z', updatedAt: '' }], '2026-12-27')).toBe(true);
    // Future photo never stale
    expect(isAnimalPhotoStale([{ createdAt: '2027-01-10', updatedAt: '' }], '2026-12-27')).toBe(false);
    // Invalid date / blanks never crash or mark stale
    expect(isAnimalPhotoStale([{ createdAt: '2025-02-30', updatedAt: '' }], '2026-12-27')).toBe(false);
    expect(isAnimalPhotoStale([{ createdAt: '', updatedAt: '' }], '2026-12-27')).toBe(false);
    expect(isAnimalPhotoStale(undefined, '2026-12-27')).toBe(false);
    // Uses newest photo among multiple
    expect(
      isAnimalPhotoStale(
        [
          { createdAt: '2024-01-01', updatedAt: '' },
          { createdAt: '2026-12-01', updatedAt: '' },
        ],
        '2026-12-27'
      )
    ).toBe(false);
    // Falls back to updatedAt when createdAt empty, whitespace-only, or invalid
    expect(isAnimalPhotoStale([{ createdAt: '', updatedAt: '2026-01-01' }], '2026-12-27')).toBe(true);
    expect(isAnimalPhotoStale([{ createdAt: '   ', updatedAt: '2026-01-01' }], '2026-12-27')).toBe(true);
    expect(isAnimalPhotoStale([{ createdAt: 'not-a-date', updatedAt: '2026-01-01' }], '2026-12-27')).toBe(true);
    expect(isAnimalPhotoStale([{ createdAt: '2025-02-30', updatedAt: '2026-12-20' }], '2026-12-27')).toBe(false);
    expect(isAnimalPhotoStale([{ createdAt: '2020-01-01', updatedAt: '' }], '2026-12-27', Number.NaN)).toBe(false);
    // Crosses US DST fall-back (Nov 1, 2026) and spring-forward (Mar 8, 2026) with exact UTC math
    expect(isAnimalPhotoStale([{ createdAt: '2026-03-01', updatedAt: '' }], '2026-08-31')).toBe(false); // 183d
    expect(isAnimalPhotoStale([{ createdAt: '2026-02-28', updatedAt: '' }], '2026-08-31')).toBe(true); // 184d
  });

  it('excludes offloadedColdKey animals and handles undefined photosByAnimalId safely', () => {
    const withPhoto = makeAnimal({ id: 'a1' });
    const missing = makeAnimal({ id: 'a2' });
    const offloaded = makeAnimal({ id: 'a3', offloadedColdKey: 'cold-key-1' });
    const photosByAnimalId = new Map<string, AnimalPhoto[]>([
      ['a1', [makePhoto('p1', 'a1', '2026-12-01')]],
    ]);

    const baseInputs = {
      animals: [withPhoto, missing, offloaded],
      query: '',
      statusFilter: 'Active' as const,
      filterKey: 'all' as const,
      sortBy: 'default' as const,
      todayIso: '2026-12-27',
      hasCarrierFilter: false,
      carrierFilterMode: 'all' as const,
      carrierTraitQuery: '',
      fullCarrierAnalysisById: new Map(),
      conflictsByAnimalId: new Map(),
      withdrawalByAnimalId: new Map(),
      photosByAnimalId,
    };

    const facets = countHerdVisibleFacets({ ...baseInputs, missingPhotoOnly: true });
    expect(facets.missingPhotoCount).toBe(1);

    const filtered = filterAndSortHerdAnimals({ ...baseInputs, missingPhotoOnly: true });
    expect(filtered.map((a) => a.id)).toEqual(['a2']);

    // Undefined photosByAnimalId never throws
    expect(() =>
      filterAndSortHerdAnimals({
        ...baseInputs,
        photosByAnimalId: undefined,
        missingPhotoOnly: true,
      })
    ).not.toThrow();
  });
});
