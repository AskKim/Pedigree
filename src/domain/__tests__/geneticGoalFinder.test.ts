import { describe, expect, it, vi } from 'vitest';
import type { Animal } from '../models';
import {
  createDefaultGoalPairEvaluator,
  findBestPairsForGoal,
  parseMaxCoiPercentInput,
} from '../geneticGoalFinder';
import * as pairingSimulation from '../genetics/pairingSimulation';

function makeAnimal(overrides: Partial<Animal> & { id: string; name: string; sex: Animal['sex'] }): Animal {
  return {
    species: 'Rabbit',
    tattoo: overrides.id,
    breed: 'Holland Lop',
    variety: 'Black',
    status: 'Active',
    birthDateIso: '2024-01-01',
    sireId: '',
    damId: '',
    notes: '',
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  } as Animal;
}

describe('geneticGoalFinder', () => {
  it('validates maxCoiPercent input safely', () => {
    expect(parseMaxCoiPercentInput('')).toBeNull();
    expect(parseMaxCoiPercentInput('abc')).toBeNull();
    expect(parseMaxCoiPercentInput('-5')).toBe(0);
    expect(parseMaxCoiPercentInput('6.25')).toBe(6.25);
  });

  it('excludes archived, deleted, offloaded, deceased, cross-species, and self pairs', () => {
    const shared = makeAnimal({ id: 'same', name: 'Same', sex: 'Male' });
    const males = [
      shared,
      makeAnimal({ id: 'm1', name: 'Alpha', sex: 'Male' }),
      makeAnimal({ id: 'm2', name: 'Arch', sex: 'Male', archived: true } as Partial<Animal> & { id: string; name: string; sex: Animal['sex'] }),
      makeAnimal({ id: 'm3', name: 'Del', sex: 'Male', deletedAtIso: '2025-01-01T00:00:00Z' }),
      makeAnimal({ id: 'm4', name: 'Cold', sex: 'Male', offloadedColdKey: 'bundle-1' }),
      makeAnimal({ id: 'm5', name: 'Dead', sex: 'Male', status: 'Deceased' }),
      makeAnimal({ id: 'm6', name: 'Cat', sex: 'Male', species: 'Cat' }),
    ];
    const females = [
      shared,
      makeAnimal({ id: 'f1', name: 'Belle', sex: 'Female' }),
    ];

    const result = findBestPairsForGoal({
      males,
      females,
      speciesName: 'Rabbit',
      evaluatePair: () => ({ coiPercent: 0, targetProbabilityPercent: 50 }),
    });

    expect(result.totalEligiblePairs).toBe(3);
    expect(result.rankedPairs.map((p) => p.pairKey)).toEqual([
      'm1::f1',
      'm1::same',
      'same::f1',
    ]);
  });

  it('drops cycles under maxCoiPercent and sorts cycles after valid pairs otherwise', () => {
    const males = [
      makeAnimal({ id: 'm1', name: 'CycleBuck', sex: 'Male' }),
      makeAnimal({ id: 'm2', name: 'CleanBuck', sex: 'Male' }),
    ];
    const females = [makeAnimal({ id: 'f1', name: 'Doe', sex: 'Female' })];
    const evaluatePair = (sire: Animal) =>
      sire.id === 'm1'
        ? { coiPercent: 0, hasPedigreeCycle: true, targetProbabilityPercent: 50 }
        : { coiPercent: 6.25, hasPedigreeCycle: false, targetProbabilityPercent: 50 };

    const capped = findBestPairsForGoal({
      males,
      females,
      speciesName: 'Rabbit',
      maxCoiPercent: 10,
      evaluatePair,
    });
    expect(capped.rankedPairs.map((p) => p.sire.id)).toEqual(['m2']);

    const uncapped = findBestPairsForGoal({
      males,
      females,
      speciesName: 'Rabbit',
      evaluatePair,
    });
    expect(uncapped.rankedPairs.map((p) => p.sire.id)).toEqual(['m2', 'm1']);
  });

  it('caps evaluation deterministically at 500 eligible pairs and sets truncated flag', () => {
    const males = Array.from({ length: 25 }, (_, i) =>
      makeAnimal({ id: `m${String(i).padStart(2, '0')}`, name: `Buck ${String(i).padStart(2, '0')}`, sex: 'Male' })
    );
    const females = Array.from({ length: 25 }, (_, i) =>
      makeAnimal({ id: `f${String(i).padStart(2, '0')}`, name: `Doe ${String(i).padStart(2, '0')}`, sex: 'Female' })
    );

    const evaluatePair = vi.fn(() => ({ coiPercent: 2, targetProbabilityPercent: 25 }));
    const res = findBestPairsForGoal({
      males,
      females,
      speciesName: 'Rabbit',
      targetVariety: 'Black',
      evaluatePair,
    });

    expect(res.totalEligiblePairs).toBe(625);
    expect(res.evaluatedCount).toBe(500);
    expect(res.truncated).toBe(true);
    expect(evaluatePair).toHaveBeenCalledTimes(500);
  });

  it('ranks by COI ascending when targetVariety is blank', () => {
    const males = [
      makeAnimal({ id: 'm1', name: 'HighCoi', sex: 'Male' }),
      makeAnimal({ id: 'm2', name: 'LowCoi', sex: 'Male' }),
    ];
    const females = [makeAnimal({ id: 'f1', name: 'Doe', sex: 'Female' })];
    const res = findBestPairsForGoal({
      males,
      females,
      speciesName: 'Rabbit',
      targetVariety: '   ',
      evaluatePair: (sire) => ({
        coiPercent: sire.id === 'm1' ? 12.5 : 1.5,
        targetProbabilityPercent: 0,
      }),
    });
    expect(res.rankedPairs.map((p) => p.sire.id)).toEqual(['m2', 'm1']);
  });

  it('ignores Other (all remaining varieties) bucket and flags custom species fallback', () => {
    const spy = vi.spyOn(pairingSimulation, 'simulatePairingGenetics').mockReturnValue({
      speciesName: 'Rabbit',
      isCustomSpeciesFallback: false,
      locusBreakdowns: [],
      predictedPhenotypes: [
        { label: 'Other (all remaining varieties)', genotypeSummary: '', probabilityPercent: 40, hasUnknownCarrier: false },
        { label: 'Blue', genotypeSummary: '', probabilityPercent: 60, hasUnknownCarrier: false },
      ],
      hasUnknownAlleles: false,
      lethalOrHealthAlerts: [],
      uncertainLociNotes: [],
    });

    const sire = makeAnimal({ id: 'm1', name: 'Buck', sex: 'Male' });
    const dam = makeAnimal({ id: 'f1', name: 'Doe', sex: 'Female' });
    const herdById = new Map<string, Animal>([
      [sire.id, sire],
      [dam.id, dam],
    ]);

    const otherEval = createDefaultGoalPairEvaluator(
      herdById,
      'Rabbit',
      'Other (all remaining varieties)'
    )(sire, dam);
    expect(otherEval.targetProbabilityPercent).toBe(0);
    expect(otherEval.isIncompleteZeroOutcross).toBe(true);

    const blueEval = createDefaultGoalPairEvaluator(herdById, 'Rabbit', '  blue ')(sire, dam);
    expect(blueEval.targetProbabilityPercent).toBe(60);

    spy.mockReturnValueOnce({
      speciesName: 'Alpaca',
      isCustomSpeciesFallback: true,
      locusBreakdowns: [],
      predictedPhenotypes: [],
      hasUnknownAlleles: false,
      lethalOrHealthAlerts: [],
      uncertainLociNotes: [],
    });
    const customRes = findBestPairsForGoal({
      males: [sire],
      females: [dam],
      speciesName: 'Rabbit',
      evaluatePair: createDefaultGoalPairEvaluator(herdById, 'Rabbit', 'blue'),
    });
    expect(customRes.hasCustomSpeciesFallback).toBe(true);
    spy.mockRestore();
  });

  it('drops non-finite COI and treats non-finite targetProbabilityPercent as 0', () => {
    const m1 = makeAnimal({ id: 'm1', name: 'Buck', sex: 'Male' });
    const f1 = makeAnimal({ id: 'f1', name: 'Doe', sex: 'Female' });

    const res = findBestPairsForGoal({
      males: [m1],
      females: [f1],
      speciesName: 'Rabbit',
      targetVariety: 'Black',
      maxCoiPercent: 5,
      evaluatePair: () => ({
        coiPercent: Number.NaN,
        targetProbabilityPercent: Number.NaN,
      }),
    });

    expect(res.rankedPairs).toEqual([]);
  });

  it('skips simulatePairingGenetics when targetVariety is blank', () => {
    const spy = vi.spyOn(pairingSimulation, 'simulatePairingGenetics');
    const sire = makeAnimal({ id: 'm1', name: 'Buck', sex: 'Male' });
    const dam = makeAnimal({ id: 'f1', name: 'Doe', sex: 'Female' });
    const herdById = new Map<string, Animal>([
      [sire.id, sire],
      [dam.id, dam],
    ]);

    const res = findBestPairsForGoal({
      males: [sire],
      females: [dam],
      speciesName: 'Rabbit',
      targetVariety: '   ',
      evaluatePair: createDefaultGoalPairEvaluator(herdById, 'Rabbit', '   '),
    });

    expect(res.rankedPairs).toHaveLength(1);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
