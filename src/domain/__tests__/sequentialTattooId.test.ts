/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import type { Animal } from '../models';
import {
  DEFAULT_TATTOO_PATTERN_PREFIX,
  formatTattooCandidate,
  loadTattooPattern,
  saveTattooPattern,
  suggestNextAvailableTattoo,
  suggestNextAvailableTattooForSpecies,
  type TattooPatternConfig,
  type TattooPatternStorageAdapter,
} from '../sequentialTattooId';

function makeAnimal(overrides: Partial<Animal> & { id: string; tattoo: string }): Animal {
  return {
    name: overrides.id,
    species: 'Rabbit',
    breed: '',
    variety: '',
    sex: 'Female',
    status: 'Active',
    birthDateIso: '',
    weightGrams: 0,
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

function createMemoryStorage(): TattooPatternStorageAdapter & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe('sequentialTattooId (WO-13)', () => {
  const wcPattern: TattooPatternConfig = {
    prefix: 'WC',
    includeYear: true,
    separator: '-',
    minDigits: 2,
  };

  it('formats candidates with year, separator, and zero-padding', () => {
    expect(formatTattooCandidate(wcPattern, 2026, 1)).toBe('WC26-01');
    expect(
      formatTattooCandidate(
        { prefix: 'AB', includeYear: false, separator: '', minDigits: 3 },
        2026,
        7
      )
    ).toBe('AB007');
  });

  it('handles empty prefix cleanly', () => {
    expect(
      formatTattooCandidate(
        { prefix: '', includeYear: false, separator: '-', minDigits: 2 },
        2026,
        3
      )
    ).toBe('03');
    expect(
      formatTattooCandidate(
        { prefix: '', includeYear: true, separator: '-', minDigits: 2 },
        2026,
        3
      )
    ).toBe('26-03');
  });

  it('treats regex/special characters in prefix literally', () => {
    const special: TattooPatternConfig = {
      prefix: 'A+B[1].*',
      includeYear: true,
      separator: '-',
      minDigits: 2,
    };
    const next = suggestNextAvailableTattoo(special, ['a+b[1].*26-01'], 2026);
    expect(next).toBe('A+B[1].*26-02');
  });

  it('picks the first available gap and compares case-insensitively with trimming', () => {
    const next = suggestNextAvailableTattoo(
      wcPattern,
      ['  wc26-01 ', 'WC26-03', 'Wc26-04'],
      2026
    );
    expect(next).toBe('WC26-02');
  });

  it('rolls over cleanly from December 2026 to January 2027', () => {
    const existing = ['WC26-01', 'WC26-02', 'WC26-03'];
    expect(suggestNextAvailableTattoo(wcPattern, existing, 2026)).toBe('WC26-04');
    expect(suggestNextAvailableTattoo(wcPattern, existing, 2027)).toBe('WC27-01');
  });

  it('skips archived and sample animals of the same species while isolating other species', () => {
    const animals: Animal[] = [
      makeAnimal({ id: 'a1', tattoo: 'wc26-01', species: 'Rabbit', archived: true }),
      makeAnimal({ id: 'seed-sample-1', tattoo: 'WC26-02', species: 'Rabbit' }),
      makeAnimal({ id: 'g1', tattoo: 'WC26-03', species: 'Goat' }),
    ];
    expect(suggestNextAvailableTattooForSpecies(wcPattern, animals, 'Rabbit', 2026)).toBe(
      'WC26-03'
    );
    expect(suggestNextAvailableTattooForSpecies(wcPattern, animals, 'Goat', 2026)).toBe(
      'WC26-01'
    );
  });

  it('finds the first gap quickly in a large same-species herd (O(N) path)', () => {
    const animals: Animal[] = [];
    for (let i = 1; i <= 1500; i++) {
      if (i === 742) continue;
      animals.push(
        makeAnimal({ id: `r-${i}`, tattoo: formatTattooCandidate(wcPattern, 2026, i), species: 'Rabbit' })
      );
    }
    expect(suggestNextAvailableTattooForSpecies(wcPattern, animals, 'Rabbit', 2026)).toBe(
      'WC26-742'
    );
  });

  it('caps scanning safely at existing.length + 500', () => {
    const saturated = Array.from({ length: 502 }, (_, idx) =>
      formatTattooCandidate(wcPattern, 2026, idx + 1)
    );
    expect(suggestNextAvailableTattoo(wcPattern, saturated, 2026)).toBe('WC26-503');
  });

  it('returns null when unset and isolates stored patterns by species', () => {
    const storage = createMemoryStorage();
    expect(loadTattooPattern('Rabbit', storage)).toBeNull();
    expect(saveTattooPattern('Rabbit', wcPattern, storage)).toBe(true);
    expect(storage.data.has(`${DEFAULT_TATTOO_PATTERN_PREFIX}rabbit`)).toBe(true);
    expect(loadTattooPattern('Rabbit', storage)).toEqual(wcPattern);
    expect(loadTattooPattern('Goat', storage)).toBeNull();

    const broken: TattooPatternStorageAdapter = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadTattooPattern('Rabbit', broken)).toBeNull();
    expect(saveTattooPattern('Rabbit', wcPattern, broken)).toBe(false);
  });

  it('preserves empty separator, handles corrupt storage, and guards non-finite inputs', () => {
    const storage = createMemoryStorage();
    const noSep: TattooPatternConfig = {
      prefix: 'AB',
      includeYear: true,
      separator: '',
      minDigits: 3,
    };
    expect(saveTattooPattern('Rabbit', noSep, storage)).toBe(true);
    expect(loadTattooPattern('Rabbit', storage)).toEqual(noSep);
    expect(suggestNextAvailableTattoo(noSep, ['AB26001'], 2026)).toBe('AB26002');

    storage.data.set(`${DEFAULT_TATTOO_PATTERN_PREFIX}goat`, '{corrupt');
    expect(loadTattooPattern('Goat', storage)).toBeNull();
    storage.data.set(`${DEFAULT_TATTOO_PATTERN_PREFIX}sheep`, '[]');
    expect(loadTattooPattern('Sheep', storage)).toBeNull();

    expect(formatTattooCandidate(wcPattern, 2026, 0)).toBe('WC26-01');
    expect(formatTattooCandidate(wcPattern, 2026, -5)).toBe('WC26-01');
    expect(formatTattooCandidate(wcPattern, 2026, 3.9)).toBe('WC26-03');
  });
});
