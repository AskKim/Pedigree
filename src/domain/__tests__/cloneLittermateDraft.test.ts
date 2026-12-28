import { describe, expect, it } from 'vitest';
import { buildLittermateDraft } from '../cloneLittermateDraft';

describe('cloneLittermateDraft (WO-33)', () => {
  it('keeps only the 8 allowlisted shared fields and clears unique identity fields', () => {
    const dirtySource = {
      id: 'animal-123',
      species: 'Rabbit',
      breed: 'Holland Lop',
      variety: 'Broken Tort',
      birthDateIso: '2026-04-01',
      sireId: 'sire-1',
      damId: 'dam-1',
      cageLocation: 'Rack A-2',
      breederName: 'Meadow Rabbitry',
      name: 'Clover',
      tattoo: 'HL-101',
      registrationNumber: 'REG-999',
      grandChampionNumber: 'GC-55',
      sex: 'Female',
      notes: 'Keep for show',
      photos: [{ id: 'p1' }],
      importBatchId: 'batch-9',
      earTag: 'ET-1',
    };

    const cloned = buildLittermateDraft(dirtySource);
    expect(cloned).toEqual({
      species: 'Rabbit',
      breed: 'Holland Lop',
      variety: 'Broken Tort',
      birthDateIso: '2026-04-01',
      sireId: 'sire-1',
      damId: 'dam-1',
      cageLocation: 'Rack A-2',
      breederName: 'Meadow Rabbitry',
      name: '',
      tattoo: '',
      registrationNumber: '',
      sex: 'Unknown',
      notes: '',
    });
    expect('id' in cloned).toBe(false);
    expect('photos' in cloned).toBe(false);
    expect('importBatchId' in cloned).toBe(false);
    expect('grandChampionNumber' in cloned).toBe(false);
    expect('earTag' in cloned).toBe(false);
  });

  it('defaults missing shared fields to empty strings', () => {
    expect(buildLittermateDraft({})).toEqual({
      species: '',
      breed: '',
      variety: '',
      birthDateIso: '',
      sireId: '',
      damId: '',
      cageLocation: '',
      breederName: '',
      name: '',
      tattoo: '',
      registrationNumber: '',
      sex: 'Unknown',
      notes: '',
    });
  });
});
