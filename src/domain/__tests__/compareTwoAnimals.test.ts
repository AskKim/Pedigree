/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { type Animal } from '../models';
import { buildAnimalComparisonRows, COMPARE_NOTES_MAX_CODEPOINTS } from '../compareTwoAnimals';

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

describe('buildAnimalComparisonRows (WO-38)', () => {
  it('returns rows in exact order and treats blanks/whitespace as em-dash with no diff', () => {
    const a = makeAnimal({ id: 'a', name: 'A', breed: '  ', variety: '' });
    const b = makeAnimal({ id: 'b', name: 'B', breed: '', variety: '   ' });
    const rows = buildAnimalComparisonRows(a, b);
    expect(rows.map((r) => r.label)).toEqual([
      'Sex',
      'Breed',
      'Variety',
      'Tattoo / Ear #',
      'Age',
      'Latest Weight',
      'Status',
      'Sire',
      'Dam',
      'Pedigree (3G)',
      'Photos',
      'Notes',
    ]);
    const breedRow = rows.find((r) => r.label === 'Breed');
    expect(breedRow).toEqual({ label: 'Breed', left: '—', right: '—', isDifferent: false });
  });

  it('ignores case-only differences', () => {
    const a = makeAnimal({ id: 'a', name: 'A', variety: 'Black' });
    const b = makeAnimal({ id: 'b', name: 'B', variety: 'black' });
    const rows = buildAnimalComparisonRows(a, b);
    expect(rows.find((r) => r.label === 'Variety')?.isDifferent).toBe(false);
  });

  it('truncates long notes cleanly at 120 codepoints without splitting emoji', () => {
    const longNotes = `${'a'.repeat(119)}🐇${'b'.repeat(400)}`;
    const a = makeAnimal({ id: 'a', name: 'A', notes: longNotes });
    const b = makeAnimal({ id: 'b', name: 'B', notes: 'Short' });
    const notesRow = buildAnimalComparisonRows(a, b).find((r) => r.label === 'Notes');
    expect(notesRow).toBeDefined();
    expect(notesRow?.isDifferent).toBe(true);
    expect(notesRow?.left.endsWith('…')).toBe(true);
    expect(Array.from(notesRow!.left.slice(0, -1))).toHaveLength(COMPARE_NOTES_MAX_CODEPOINTS);
    expect(notesRow?.left).toContain('🐇');
  });

  it('marks notes as different even when the first 120 characters match and sanitizes photo counts', () => {
    const sharedPrefix = 'x'.repeat(130);
    const a = makeAnimal({ id: 'a', name: 'A', notes: `${sharedPrefix} alpha` });
    const b = makeAnimal({ id: 'b', name: 'B', notes: `${sharedPrefix} beta` });
    const rows = buildAnimalComparisonRows(a, b, { photosA: -3, photosB: Number.NaN });
    const notesRow = rows.find((r) => r.label === 'Notes');
    const photosRow = rows.find((r) => r.label === 'Photos');
    expect(notesRow?.left).toBe(notesRow?.right);
    expect(notesRow?.isDifferent).toBe(true);
    expect(photosRow).toEqual({ label: 'Photos', left: '0', right: '0', isDifferent: false });
  });
});
