import { describe, expect, it } from 'vitest';
import type { Animal } from '../models';
import {
  buildSourceBreederDirectory,
  filterSourceBreeders,
  normalizeSourceBreederKey,
} from '../sourceBreederDirectory';

function makeAnimal(overrides: Partial<Animal> & { id: string; name: string }): Animal {
  return {
    tattoo: '',
    species: 'Rabbit',
    breed: 'New Zealand',
    variety: 'Red',
    sex: 'Female',
    status: 'Active',
    birthDateIso: '2025-01-01',
    weightGrams: 3500,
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
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('sourceBreederDirectory (WO-51)', () => {
  it('normalizes whitespace, case, and trailing punctuation without fuzzy-merging', () => {
    expect(normalizeSourceBreederKey('  Oak   Hill. ')).toBe('oak hill');
    expect(normalizeSourceBreederKey('Oak Hill;,')).toBe('oak hill');
    expect(normalizeSourceBreederKey('Oak Hills')).toBe('oak hills');

    const animals = [
      makeAnimal({ id: 'a1', name: 'Alpha', breederName: 'Oak Hill.' }),
      makeAnimal({ id: 'a2', name: 'Beta', breederName: '  oak   hill ' }),
      makeAnimal({ id: 'a3', name: 'Gamma', breederName: 'Oak Hills' }),
    ];

    const entries = buildSourceBreederDirectory(animals, { includeSample: true });
    expect(entries).toHaveLength(2);
    expect(entries[0].totalCount).toBe(2);
    expect(entries[0].key).toBe('oak hill');
    expect(entries[0].displayName).toBe('Oak Hill.');
    expect(entries[1].key).toBe('oak hills');
    expect(entries[1].totalCount).toBe(1);
  });

  it('picks the most frequent raw trimmed spelling (tie-break first seen)', () => {
    const animals = [
      makeAnimal({ id: 'a1', name: 'One', breederName: 'maple ridge' }),
      makeAnimal({ id: 'a2', name: 'Two', breederName: 'Maple Ridge' }),
      makeAnimal({ id: 'a3', name: 'Three', breederName: 'Maple Ridge' }),
    ];
    const [entry] = buildSourceBreederDirectory(animals, { includeSample: true });
    expect(entry.displayName).toBe('Maple Ridge');
  });

  it('skips blank and placeholder breeder names and ignores ownerName/buyerName', () => {
    const placeholders = ['', '  ', 'Unknown', 'N/A', 'na', 'None', 'self', '-', '?'];
    const animals = placeholders.map((breederName, idx) =>
      makeAnimal({
        id: `p-${idx}`,
        name: `Placeholder ${idx}`,
        breederName,
        ownerName: 'Real Owner Farm',
        buyerName: 'Real Buyer',
      })
    );
    expect(buildSourceBreederDirectory(animals, { includeSample: true })).toEqual([]);
  });

  it('computes active, archived, and ancestor-only counts and scopes species', () => {
    const animals = [
      makeAnimal({
        id: 'sire1',
        name: 'Sire One',
        breederName: 'Cedar Barn',
        archived: true,
        status: 'Retired',
      }),
      makeAnimal({
        id: 'kit1',
        name: 'Kit One',
        breederName: 'Cedar Barn',
        sireId: 'sire1',
        status: 'Active',
      }),
      makeAnimal({
        id: 'goat1',
        name: 'Billy',
        species: 'Goat',
        breederName: 'Cedar Barn',
      }),
      makeAnimal({
        id: 'stub1',
        name: 'Deleted Stub',
        breederName: 'Ghost Farm',
        deletedAtIso: '2025-02-01T00:00:00.000Z',
      }),
    ];

    const entries = buildSourceBreederDirectory(animals, {
      activeSpecies: 'Rabbit',
      includeSample: true,
    });
    expect(entries).toHaveLength(1);
    const cedar = entries[0];
    expect(cedar.totalCount).toBe(2);
    expect(cedar.activeCount).toBe(1);
    expect(cedar.archivedCount).toBe(1);
    expect(cedar.ancestorCount).toBe(1);
    const sireRef = cedar.animals.find((a) => a.id === 'sire1');
    expect(sireRef?.isAncestorOnly).toBe(true);
    const kitRef = cedar.animals.find((a) => a.id === 'kit1');
    expect(kitRef?.isAncestorOnly).toBe(false);
  });

  it('performs literal regex-safe search across displayName, animal name, and tattoo', () => {
    const animals = [
      makeAnimal({ id: 'a1', name: 'Hopper (bar+)', tattoo: 'T[1]', breederName: 'Sunny(acres)+'}),
      makeAnimal({ id: 'a2', name: 'Clover', tattoo: 'C2', breederName: 'Valley' }),
    ];
    const entries = buildSourceBreederDirectory(animals, { includeSample: true });

    expect(filterSourceBreeders(entries, '(bar+)')).toHaveLength(1);
    expect(filterSourceBreeders(entries, 't[1]')).toHaveLength(1);
    expect(filterSourceBreeders(entries, 'sunny(acres)+')).toHaveLength(1);
    expect(filterSourceBreeders(entries, 'zzz')).toHaveLength(0);
  });

  it('preserves >25 animals sorted alphabetically for UI pagination', () => {
    const animals = Array.from({ length: 28 }, (_, i) =>
      makeAnimal({
        id: `a-${i}`,
        name: `Rabbit ${String(i).padStart(2, '0')}`,
        breederName: 'Big Farm',
      })
    );
    const [entry] = buildSourceBreederDirectory(animals, { includeSample: true });
    expect(entry.totalCount).toBe(28);
    expect(entry.animals).toHaveLength(28);
    expect(entry.animals[0].name).toBe('Rabbit 00');
  });
});
