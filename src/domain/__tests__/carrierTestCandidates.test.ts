import { describe, expect, it } from 'vitest';
import {
  rankCarrierTestCandidates,
  type CarrierAnalysisSubset,
} from '../carrierTestCandidates';
import type { Animal } from '../models';

function makeAnimal(overrides: Partial<Animal> & { id: string; name: string }): Animal {
  return {
    tattoo: '',
    species: 'Rabbit',
    breed: 'Holland Lop',
    variety: 'Tort',
    sex: 'Female',
    status: 'Active',
    birthDateIso: '2025-01-01',
    weightGrams: 1600,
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

function makeAnalysis(overrides: Partial<CarrierAnalysisSubset> = {}): CarrierAnalysisSubset {
  return {
    confirmed: [],
    suspected: [],
    cleared: [],
    genotypeCleared: [],
    ...overrides,
  };
}

describe('carrierTestCandidates (WO-52)', () => {
  it('excludes suspected traits already in confirmed, cleared, or genotypeCleared (case/trim insensitive)', () => {
    const animals = [
      makeAnimal({ id: 'a1', name: 'One' }),
      makeAnimal({ id: 'a2', name: 'Two' }),
    ];
    const analysisById = new Map<string, CarrierAnalysisSubset>([
      [
        'a1',
        makeAnalysis({
          suspected: ['  Vienna  ', 'REW', 'Harlequin', 'harlequin', 'Max Factor'],
          confirmed: ['vienna'],
          cleared: [{ trait: ' rew ', proofType: 'dna_tested', note: '', recordedAt: '2025-01-01' }],
          genotypeCleared: [{ trait: 'MAX FACTOR', locus: 'M', pair: 'MM' }],
        }),
      ],
      ['a2', makeAnalysis({ suspected: ['   '] })],
    ]);

    const result = rankCarrierTestCandidates(animals, analysisById);
    expect(result).toEqual([
      {
        animalId: 'a1',
        name: 'One',
        tattoo: '',
        offspringCount: 0,
        suspectedTraits: ['Harlequin'],
      },
    ]);
  });

  it('excludes archived, deceased, offloaded, and deleted candidates', () => {
    const animals = [
      makeAnimal({ id: 'archived', name: 'Archived', archived: true }),
      makeAnimal({ id: 'deceased', name: 'Deceased', status: 'Deceased' }),
      makeAnimal({ id: 'offloaded', name: 'Offloaded', offloadedColdKey: 'cold-1' }),
      makeAnimal({ id: 'deleted', name: 'Deleted', deletedAtIso: '2025-02-01T00:00:00.000Z' }),
      makeAnimal({ id: 'active', name: 'Active' }),
    ];
    const analysisById = new Map<string, CarrierAnalysisSubset>(
      animals.map((a) => [a.id, makeAnalysis({ suspected: ['Vienna'] })])
    );

    const result = rankCarrierTestCandidates(animals, analysisById);
    expect(result.map((c) => c.animalId)).toEqual(['active']);
  });

  it('ranks by offspringCount desc, then name, then animalId; handles self-breed and deleted stubs', () => {
    const animals = [
      makeAnimal({ id: 'p-zero', name: 'Zara' }),
      makeAnimal({ id: 'p-high', name: 'Beta' }),
      makeAnimal({ id: 'p-tie-b', name: 'Alpha' }),
      makeAnimal({ id: 'p-tie-a', name: 'alpha' }),
      makeAnimal({ id: 'k1', name: 'Kit 1', sireId: 'p-high', damId: 'p-high' }), // self-breed counts once
      makeAnimal({ id: 'k2', name: 'Kit 2', sireId: 'p-high', damId: 'p-tie-a' }),
      makeAnimal({ id: 'k3', name: 'Kit 3', sireId: 'p-tie-b' }),
      makeAnimal({
        id: 'k-deleted',
        name: 'Ghost Kit',
        sireId: 'p-zero',
        deletedAtIso: '2025-03-01T00:00:00.000Z',
      }),
    ];

    const analysisById = new Map<string, CarrierAnalysisSubset>([
      ['p-zero', makeAnalysis({ suspected: ['REW'] })],
      ['p-high', makeAnalysis({ suspected: ['REW'] })],
      ['p-tie-b', makeAnalysis({ suspected: ['REW'] })],
      ['p-tie-a', makeAnalysis({ suspected: ['REW'] })],
    ]);

    const result = rankCarrierTestCandidates(animals, analysisById);
    expect(result.map((c) => [c.animalId, c.offspringCount])).toEqual([
      ['p-high', 2],
      ['p-tie-a', 1],
      ['p-tie-b', 1],
      ['p-zero', 0],
    ]);
  });

  it('skips animals missing from analysisById without throwing', () => {
    const animals = [makeAnimal({ id: 'missing', name: 'No Analysis' })];
    expect(rankCarrierTestCandidates(animals, new Map())).toEqual([]);
  });

  it('handles nullish name/tattoo and non-string traits without throwing', () => {
    const malformed = makeAnimal({
      id: 'bad-1',
      name: undefined as unknown as string,
      tattoo: undefined as unknown as string,
    });
    const analysisById = new Map<string, CarrierAnalysisSubset>([
      [
        'bad-1',
        makeAnalysis({
          confirmed: [undefined as unknown as string],
          suspected: [null as unknown as string, '  REW  '],
          cleared: [{ trait: undefined as unknown as string, proofType: 'dna_tested', note: '', recordedAt: '2025-01-01' }],
        }),
      ],
    ]);
    expect(rankCarrierTestCandidates([malformed], analysisById)).toEqual([
      {
        animalId: 'bad-1',
        name: '',
        tattoo: '',
        offspringCount: 0,
        suspectedTraits: ['REW'],
      },
    ]);
  });
});
