/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { describe, expect, it } from 'vitest';
import type { Animal, BreedingRecord } from '../models';
import { canRebreedRow, evaluateRebreedPrefill } from '../rebreedPrefill';

function makeAnimal(overrides: Partial<Animal> & { id: string; name: string; sex: 'Male' | 'Female' }): Animal {
  return {
    tattoo: overrides.id.toUpperCase(),
    species: 'Rabbit',
    breed: 'Rex',
    variety: 'Black',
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

function makeBreeding(overrides: Partial<BreedingRecord> & { id: string }): BreedingRecord {
  return {
    species: 'Rabbit',
    sireId: 's1',
    sireName: 'Thumper',
    damId: 'd1',
    damName: 'Bramble',
    bredDateIso: '2026-04-01',
    expectedDueDateIso: '2026-05-02',
    actualBirthDateIso: '',
    status: 'Weaned',
    projectedCoiPercent: 0,
    liveCount: 6,
    stillbornCount: 0,
    fosteredCount: 0,
    weanedCount: 6,
    offspringCreated: false,
    notes: '',
    createdAt: '2026-04-01T00:00:00.000Z',
    updatedAt: '2026-05-02T00:00:00.000Z',
    ...overrides,
  };
}

describe('rebreedPrefill (WO-17)', () => {
  it('allows Rebreed only on non-open breeding statuses', () => {
    expect(canRebreedRow('Planned')).toBe(false);
    expect(canRebreedRow('Bred')).toBe(false);
    expect(canRebreedRow('Palpated Positive')).toBe(false);
    expect(canRebreedRow('Born')).toBe(true);
    expect(canRebreedRow('Weaned')).toBe(true);
    expect(canRebreedRow('Missed')).toBe(true);
  });

  it('prefills both valid parents and formats a local-date review notice', () => {
    const result = evaluateRebreedPrefill({
      request: { sireId: 's1', damId: 'd1', sireName: 'Thumper', damName: 'Bramble' },
      activeSpecies: 'Rabbit',
      animals: [
        makeAnimal({ id: 's1', name: 'Thumper', sex: 'Male' }),
        makeAnimal({ id: 'd1', name: 'Bramble', sex: 'Female' }),
      ],
      breedings: [],
      todayIso: '2026-06-15',
    });

    expect(result.sireId).toBe('s1');
    expect(result.damId).toBe('d1');
    expect(result.warnings).toEqual([]);
    expect(result.notice).toContain('2026-06-15');
  });

  it('prefills valid dam and warns clearly when previous sire is archived', () => {
    const result = evaluateRebreedPrefill({
      request: { sireId: 's1', damId: 'd1', sireName: 'Old Buck', damName: 'Bramble' },
      activeSpecies: 'Rabbit',
      animals: [
        makeAnimal({ id: 's1', name: 'Old Buck', sex: 'Male', archived: true, status: 'Archived' }),
        makeAnimal({ id: 'd1', name: 'Bramble', sex: 'Female' }),
      ],
      breedings: [],
      todayIso: '2026-06-15',
    });

    expect(result.damId).toBe('d1');
    expect(result.sireId).toBe('');
    expect(result.notice).toBe(
      'Loaded Dam Bramble. Previous sire is archived — please pick a current sire.'
    );
  });

  it('rejects deceased, wrong-species, and sex-changed parents', () => {
    const result = evaluateRebreedPrefill({
      request: { sireId: 's1', damId: 'd1', sireName: 'Rex', damName: 'Doe' },
      activeSpecies: 'Rabbit',
      animals: [
        makeAnimal({ id: 's1', name: 'Rex', sex: 'Female' }), // sex changed
        makeAnimal({ id: 'd1', name: 'Doe', sex: 'Female', status: 'Deceased' }),
      ],
      breedings: [],
      todayIso: '2026-06-15',
    });
    expect(result.sireId).toBe('');
    expect(result.damId).toBe('');

    const crossSpecies = evaluateRebreedPrefill({
      request: { sireId: 's2', damId: 'd2', sireName: 'Buck', damName: 'Doe' },
      activeSpecies: 'Rabbit',
      animals: [
        makeAnimal({ id: 's2', name: 'Buck', sex: 'Male', species: 'Cavy' }),
        makeAnimal({ id: 'd2', name: 'Doe', sex: 'Female', species: 'Rabbit' }),
      ],
      breedings: [],
      todayIso: '2026-06-15',
    });
    expect(crossSpecies.sireId).toBe('');
    expect(crossSpecies.damId).toBe('d2');
  });

  it('warns on sample parents, active duplicate pairings, and dam rest window', () => {
    const result = evaluateRebreedPrefill({
      request: { sireId: 'seed-buck-1', damId: 'd1', sireName: 'Sample Buck', damName: 'Bramble' },
      activeSpecies: 'Rabbit',
      animals: [
        makeAnimal({ id: 'seed-buck-1', name: 'Sample Buck', sex: 'Male' }),
        makeAnimal({ id: 'd1', name: 'Bramble', sex: 'Female' }),
      ],
      breedings: [
        makeBreeding({ id: 'b1', sireId: 'seed-buck-1', status: 'Bred', bredDateIso: '2026-06-10' }),
        makeBreeding({ id: 'b2', sireId: 'seed-buck-1', status: 'Born', actualBirthDateIso: '2026-06-01' }),
      ],
      todayIso: '2026-06-15',
      damRestDays: 30,
    });

    expect(result.hasSampleParent).toBe(true);
    expect(result.hasActiveDuplicate).toBe(true);
    expect(result.restDaysRemaining).toBe(16);
    expect(result.warnings).toHaveLength(3);
  });

  it('rejects retired and soft-deleted parents so hidden animals are never prefilled', () => {
    const result = evaluateRebreedPrefill({
      request: { sireId: 's1', damId: 'd1', sireName: 'Retired Buck', damName: 'Deleted Doe' },
      activeSpecies: 'Rabbit',
      animals: [
        makeAnimal({ id: 's1', name: 'Retired Buck', sex: 'Male', status: 'Retired' }),
        makeAnimal({
          id: 'd1',
          name: 'Deleted Doe',
          sex: 'Female',
          deletedAtIso: '2026-06-01T00:00:00.000Z',
        }),
      ],
      breedings: [],
      todayIso: '2026-06-15',
    });

    expect(result.sireId).toBe('');
    expect(result.damId).toBe('');
    expect(result.notice).toContain('retired');
    expect(result.notice).toContain('missing');
  });

  it('ignores Missed or Planned breedings when computing dam rest window', () => {
    const result = evaluateRebreedPrefill({
      request: { sireId: 's1', damId: 'd1', sireName: 'Thumper', damName: 'Bramble' },
      activeSpecies: 'Rabbit',
      animals: [
        makeAnimal({ id: 's1', name: 'Thumper', sex: 'Male' }),
        makeAnimal({ id: 'd1', name: 'Bramble', sex: 'Female' }),
      ],
      breedings: [
        makeBreeding({
          id: 'b-missed',
          status: 'Missed',
          actualBirthDateIso: '2026-06-10',
        }),
      ],
      todayIso: '2026-06-15',
      damRestDays: 30,
    });

    expect(result.restDaysRemaining).toBeNull();
    expect(result.warnings).toEqual([]);
  });
});
