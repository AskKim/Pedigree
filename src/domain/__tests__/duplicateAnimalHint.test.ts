/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { type Animal } from '../models';
import { findSimilarExistingAnimals } from '../duplicateAnimalHint';

function makeAnimal(overrides: Partial<Animal> & { id: string; name: string }): Animal {
  return {
    tattoo: '',
    species: 'Rabbit',
    breed: 'Holland Lop',
    variety: 'Black',
    sex: 'Female',
    status: 'Active',
    birthDateIso: '2025-05-10',
    weightGrams: 1650,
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
    createdAt: '2025-05-10T12:00:00.000Z',
    updatedAt: '2025-05-10T12:00:00.000Z',
    ...overrides,
  };
}

describe('findSimilarExistingAnimals (WO-42)', () => {
  it('matches similar names, skips short names, punctuation-only names, and huge length gaps', () => {
    const existing = [
      makeAnimal({ id: '1', name: 'Stormy' }),
      makeAnimal({ id: '2', name: 'Jo' }),
      makeAnimal({ id: '3', name: 'Bolt' }),
      makeAnimal({ id: '4', name: 'Thunderbolt' }),
    ];

    expect(
      findSimilarExistingAnimals({ name: 'Stormie', tattoo: '', species: 'Rabbit' }, existing)
    ).toMatchObject([{ animal: { id: '1' }, reason: 'similar_name', statusLabel: 'Active' }]);

    expect(
      findSimilarExistingAnimals({ name: 'Bo', tattoo: '', species: 'Rabbit' }, existing)
    ).toEqual([]);

    expect(
      findSimilarExistingAnimals({ name: '---', tattoo: '', species: 'Rabbit' }, existing)
    ).toEqual([]);

    expect(
      findSimilarExistingAnimals({ name: 'Thunderbolt', tattoo: '', species: 'Rabbit' }, [
        makeAnimal({ id: '3', name: 'Bolt' }),
      ])
    ).toEqual([]);
  });

  it('preserves non-Latin Unicode characters without matching unrelated records', () => {
    const existing = [
      makeAnimal({ id: 'jp', name: 'うさぎ' }),
      makeAnimal({ id: 'en', name: 'Clover' }),
    ];
    const matches = findSimilarExistingAnimals(
      { name: 'うさぎ', tattoo: '', species: 'Rabbit' },
      existing
    );
    expect(matches.map((m) => ({ id: m.animal.id, reason: m.reason }))).toEqual([
      { id: 'jp', reason: 'exact_name' },
    ]);
  });

  it('matches normalized tattoos, dedupes against exact name, includes archived/offloaded, excludes deleted and cross-species', () => {
    const existing = [
      makeAnimal({ id: 'tat', name: 'Maple', tattoo: 'AB-1' }),
      makeAnimal({ id: 'arch', name: 'Clover', archived: true, status: 'Archived' }),
      makeAnimal({ id: 'off', name: 'Clover', offloadedColdKey: 'cold-1' }),
      makeAnimal({ id: 'del', name: 'Clover', deletedAtIso: '2026-01-01T00:00:00.000Z' }),
      makeAnimal({ id: 'goat', name: 'Clover', tattoo: 'AB-1', species: 'Goat' }),
    ];

    const matches = findSimilarExistingAnimals(
      { name: 'Maple', tattoo: '  ab-1  ', species: 'Rabbit' },
      existing,
      { sampleManagedIds: new Set(['tat']) }
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      animal: { id: 'tat' },
      reason: 'exact_tattoo',
      statusLabel: 'Active',
      isSample: true,
    });

    const cloverMatches = findSimilarExistingAnimals(
      { name: 'Clover', tattoo: '', species: 'Rabbit' },
      existing
    );
    expect(cloverMatches.map((m) => ({ id: m.animal.id, statusLabel: m.statusLabel }))).toEqual([
      { id: 'arch', statusLabel: 'Archived' },
      { id: 'off', statusLabel: 'Offloaded' },
    ]);
  });

  it('ignores whitespace-only offloadedColdKey', () => {
    const existing = [makeAnimal({ id: 'ws', name: 'Bramble', offloadedColdKey: '   ' })];
    const matches = findSimilarExistingAnimals(
      { name: 'Bramble', tattoo: '', species: 'Rabbit' },
      existing
    );
    expect(matches[0]?.statusLabel).toBe('Active');
  });

  it('normalizes decomposed Unicode accents and handles NaN/zero maxResults', () => {
    const existing = [
      makeAnimal({ id: 'accent', name: 'Ren\u00e9e' }),
      makeAnimal({ id: 'other', name: 'Renee' }),
    ];
    const nfdMatches = findSimilarExistingAnimals(
      { name: 'Rene\u0301e', tattoo: '', species: 'Rabbit' },
      existing
    );
    expect(nfdMatches[0]?.animal.id).toBe('accent');
    expect(nfdMatches[0]?.reason).toBe('exact_name');

    expect(
      findSimilarExistingAnimals(
        { name: 'Renee', tattoo: '', species: 'Rabbit' },
        existing,
        { maxResults: 0 }
      )
    ).toEqual([]);
    expect(
      findSimilarExistingAnimals(
        { name: 'Renee', tattoo: '', species: 'Rabbit' },
        existing,
        { maxResults: Number.NaN }
      ).length
    ).toBeGreaterThan(0);
  });
});
