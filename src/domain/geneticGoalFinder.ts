/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Ranks active male × female pairings to help you work backward from a target coat variety, COI limit, and carrier-free filter.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure TypeScript Genetic Goal Finder (`src/domain/geneticGoalFinder.ts`).
 * Reuses `createSpeciesCoiEvaluator`, `analyzeAnimalCarrierLineage`,
 * `analyzePairingCarrierRisksFromAnalyses`, `simulatePairingGenetics`, and
 * `getPedigreeCompletenessSummary` with O(M+F) carrier caching and a 500-pair cap.
 */

import {
  analyzeAnimalCarrierLineage,
  analyzePairingCarrierRisksFromAnalyses,
  type AnimalCarrierLineageAnalysis,
} from './carrierGenetics';
import { simulatePairingGenetics } from './genetics/pairingSimulation';
import { Animal, isAnimalArchived, isSameSpecies } from './models';
import {
  createSpeciesCoiEvaluator,
  getPedigreeCompletenessSummary,
} from './pedigreeCalculator';

export const DEFAULT_MAX_GOAL_PAIRS_EVALUATED = 500;
export const DEFAULT_GOAL_RESULTS_LIMIT = 15;

const OTHER_BUCKET_LABEL = 'other (all remaining varieties)';

export interface GeneticGoalEvaluation {
  coiPercent: number;
  hasPedigreeCycle?: boolean;
  isIncompleteZeroOutcross?: boolean;
  hasCarrierRisk?: boolean;
  targetProbabilityPercent: number;
  hasUnknownAlleles?: boolean;
  isCustomSpeciesFallback?: boolean;
}

export interface GeneticGoalRankedPair {
  pairKey: string;
  sire: Animal;
  dam: Animal;
  evaluation: GeneticGoalEvaluation;
}

export interface GeneticGoalFinderResult {
  rankedPairs: GeneticGoalRankedPair[];
  totalEligiblePairs: number;
  evaluatedCount: number;
  truncated: boolean;
  hasCustomSpeciesFallback: boolean;
}

/** Validates a user-entered Max COI % string: blank/non-finite becomes null, negative clamps to 0. */
export function parseMaxCoiPercentInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;
  return Math.max(0, parsed);
}

function normalizeVarietyLabel(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function isEligibleGoalAnimal(animal: Animal, speciesName: string): boolean {
  return (
    !isAnimalArchived(animal) &&
    !animal.deletedAtIso &&
    !animal.offloadedColdKey &&
    animal.status !== 'Deceased' &&
    isSameSpecies(animal.species, speciesName)
  );
}

function compareAnimalDeterministic(a: Animal, b: Animal): number {
  const nameCmp = (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
  if (nameCmp !== 0) return nameCmp;
  return (a.id || '').localeCompare(b.id || '');
}

/**
 * Builds the default pair evaluator matching `pairingMatrix.ts` verbatim:
 * - One shared `createSpeciesCoiEvaluator` instance per search run.
 * - Per-animal carrier lineage cache (`O(M+F)` instead of `O(M×F)`).
 * - Exact normalized trimmed lowercase match on `predictedPhenotypes[].label`, explicitly ignoring
 *   the `"Other (all remaining varieties)"` summary bucket row from `pairingSimulation.ts`.
 */
export function createDefaultGoalPairEvaluator(
  herdById: Map<string, Animal>,
  speciesName: string,
  targetVariety?: string
): (sire: Animal, dam: Animal) => GeneticGoalEvaluation {
  const coiEvaluator = createSpeciesCoiEvaluator(herdById);
  const carrierCache = new Map<string, AnimalCarrierLineageAnalysis>();
  const normalizedTarget = normalizeVarietyLabel(targetVariety || '');

  const getCarrierAnalysis = (animal: Animal): AnimalCarrierLineageAnalysis => {
    const existing = carrierCache.get(animal.id);
    if (existing) return existing;
    const analysis = analyzeAnimalCarrierLineage(animal, herdById);
    carrierCache.set(animal.id, analysis);
    return analysis;
  };

  return (sire: Animal, dam: Animal): GeneticGoalEvaluation => {
    const coi = coiEvaluator.calculatePairingCoi(sire.id, dam.id);
    const completeness = getPedigreeCompletenessSummary(coi);
    const carrierRisks = analyzePairingCarrierRisksFromAnalyses(
      getCarrierAnalysis(sire),
      getCarrierAnalysis(dam)
    );
    const hasCarrierRisk = carrierRisks.some(
      (r) => r.severity === 'danger' || r.severity === 'warning'
    );

    let targetProbabilityPercent = 0;
    let hasUnknownAlleles = false;
    let isCustomSpeciesFallback = false;

    if (normalizedTarget) {
      const genetics = simulatePairingGenetics(sire, dam, speciesName);
      hasUnknownAlleles = genetics.hasUnknownAlleles;
      isCustomSpeciesFallback = genetics.isCustomSpeciesFallback;
      if (!genetics.isCustomSpeciesFallback) {
        for (const row of genetics.predictedPhenotypes) {
          const label = normalizeVarietyLabel(row.label || '');
          if (!label || label === OTHER_BUCKET_LABEL) continue;
          if (label === normalizedTarget) {
            targetProbabilityPercent += Number.isFinite(row.probabilityPercent)
              ? row.probabilityPercent
              : 0;
          }
        }
      }
    }

    return {
      coiPercent: Number.isFinite(coi.coiPercent) ? coi.coiPercent : 0,
      hasPedigreeCycle: coi.hasPedigreeCycle === true,
      isIncompleteZeroOutcross: completeness.isIncompleteZeroOutcross,
      hasCarrierRisk,
      targetProbabilityPercent: Math.round(targetProbabilityPercent * 10) / 10,
      hasUnknownAlleles,
      isCustomSpeciesFallback,
    };
  };
}

export interface FindBestPairsParams {
  males: readonly Animal[];
  females: readonly Animal[];
  speciesName: string;
  targetVariety?: string;
  maxCoiPercent?: number | null;
  excludeCarriers?: boolean;
  evaluatePair: (sire: Animal, dam: Animal) => GeneticGoalEvaluation;
  maxPairsEvaluated?: number;
  limit?: number;
}

/**
 * Ranks active same-species male × female pairings by target variety probability (DESC),
 * non-cycle before cycle, COI (ASC), then deterministic names/keys.
 */
export function findBestPairsForGoal({
  males,
  females,
  speciesName,
  targetVariety = '',
  maxCoiPercent = null,
  excludeCarriers = false,
  evaluatePair,
  maxPairsEvaluated = DEFAULT_MAX_GOAL_PAIRS_EVALUATED,
  limit = DEFAULT_GOAL_RESULTS_LIMIT,
}: FindBestPairsParams): GeneticGoalFinderResult {
  const eligibleMales = males
    .filter((a) => isEligibleGoalAnimal(a, speciesName))
    .slice()
    .sort(compareAnimalDeterministic);
  const eligibleFemales = females
    .filter((a) => isEligibleGoalAnimal(a, speciesName))
    .slice()
    .sort(compareAnimalDeterministic);

  const normalizedTarget = normalizeVarietyLabel(targetVariety);
  const normalizedMaxCoi =
    maxCoiPercent != null && Number.isFinite(maxCoiPercent)
      ? Math.max(0, maxCoiPercent)
      : null;
  const evalCap =
    Number.isFinite(maxPairsEvaluated) && maxPairsEvaluated > 0
      ? Math.floor(maxPairsEvaluated)
      : DEFAULT_MAX_GOAL_PAIRS_EVALUATED;
  const resultLimit =
    Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : DEFAULT_GOAL_RESULTS_LIMIT;

  let totalEligiblePairs = 0;
  let evaluatedCount = 0;
  let hasCustomSpeciesFallback = false;
  const matches: GeneticGoalRankedPair[] = [];

  for (const sire of eligibleMales) {
    for (const dam of eligibleFemales) {
      if (sire.id === dam.id) continue;
      totalEligiblePairs += 1;
      if (evaluatedCount >= evalCap) continue;

      evaluatedCount += 1;
      const rawEvaluation = evaluatePair(sire, dam);
      const evaluation: GeneticGoalEvaluation = {
        ...rawEvaluation,
        coiPercent: Number.isFinite(rawEvaluation.coiPercent) ? rawEvaluation.coiPercent : Number.POSITIVE_INFINITY,
        targetProbabilityPercent: Number.isFinite(rawEvaluation.targetProbabilityPercent)
          ? rawEvaluation.targetProbabilityPercent
          : 0,
      };
      if (evaluation.isCustomSpeciesFallback) {
        hasCustomSpeciesFallback = true;
      }

      if (normalizedMaxCoi != null) {
        if (
          evaluation.hasPedigreeCycle === true ||
          !Number.isFinite(evaluation.coiPercent) ||
          evaluation.coiPercent > normalizedMaxCoi
        ) {
          continue;
        }
      }
      if (excludeCarriers && evaluation.hasCarrierRisk === true) {
        continue;
      }
      if (normalizedTarget && evaluation.targetProbabilityPercent <= 0) {
        continue;
      }

      matches.push({
        pairKey: `${sire.id}::${dam.id}`,
        sire,
        dam,
        evaluation,
      });
    }
  }

  matches.sort((a, b) => {
    const probDiff = b.evaluation.targetProbabilityPercent - a.evaluation.targetProbabilityPercent;
    if (Math.abs(probDiff) > 0.0001) return probDiff;
    const cycleA = a.evaluation.hasPedigreeCycle ? 1 : 0;
    const cycleB = b.evaluation.hasPedigreeCycle ? 1 : 0;
    if (cycleA !== cycleB) return cycleA - cycleB;
    const coiDiff = a.evaluation.coiPercent - b.evaluation.coiPercent;
    if (Math.abs(coiDiff) > 0.0001) return coiDiff;
    const sireCmp = compareAnimalDeterministic(a.sire, b.sire);
    if (sireCmp !== 0) return sireCmp;
    const damCmp = compareAnimalDeterministic(a.dam, b.dam);
    if (damCmp !== 0) return damCmp;
    return a.pairKey.localeCompare(b.pairKey);
  });

  return {
    rankedPairs: matches.slice(0, resultLimit),
    totalEligiblePairs,
    evaluatedCount,
    truncated: totalEligiblePairs > evaluatedCount,
    hasCustomSpeciesFallback,
  };
}
