/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Pure helper that checks whether a new animal's name or ear/tattoo ID looks like an animal already in your records.
 * PART 2 — FOR AI / DEVELOPERS: Zero DOM/React imports; reuses `findAllSpeciesDuplicateTattooPeers`, `isAnimalArchived`, and `isSameSpecies`.
 */

import { findAllSpeciesDuplicateTattooPeers } from './animalConflicts';
import { isAnimalArchived, isSameSpecies, type Animal } from './models';

export type DuplicateHintReason = 'exact_tattoo' | 'exact_name' | 'similar_name';

export interface DuplicateAnimalSuggestion {
  animal: Animal;
  reason: DuplicateHintReason;
  statusLabel: 'Active' | 'Archived' | 'Offloaded';
  isSample: boolean;
}

const NON_NAME_CHAR_PATTERN = /[^\p{L}\p{N}\s]/gu;
const MULTI_SPACE_PATTERN = /\s+/g;

const REASON_PRIORITY: Record<DuplicateHintReason, number> = {
  exact_tattoo: 0,
  exact_name: 1,
  similar_name: 2,
};

const STATUS_PRIORITY: Record<DuplicateAnimalSuggestion['statusLabel'], number> = {
  Active: 0,
  Archived: 1,
  Offloaded: 2,
};

export function normalizeDuplicateCheckName(raw: string): string {
  return (raw ?? '')
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(NON_NAME_CHAR_PATTERN, '')
    .replace(MULTI_SPACE_PATTERN, ' ')
    .trim();
}

function getMaxFuzzyDistance(normLength: number): number {
  if (normLength >= 7) return 2;
  if (normLength >= 4) return 1;
  return 0;
}

function boundedLevenshtein(a: readonly string[], b: readonly string[], maxDist: number): number {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1;

  let prev = new Array<number>(lenB + 1);
  let curr = new Array<number>(lenB + 1);
  for (let j = 0; j <= lenB; j += 1) {
    prev[j] = j;
  }

  for (let i = 1; i <= lenA; i += 1) {
    curr[0] = i;
    let rowMin = curr[0];
    const chA = a[i - 1];
    for (let j = 1; j <= lenB; j += 1) {
      const cost = chA === b[j - 1] ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const swap = prev;
    prev = curr;
    curr = swap;
  }

  return prev[lenB];
}

function resolveAnimalStatusLabel(animal: Animal): DuplicateAnimalSuggestion['statusLabel'] {
  if (animal.offloadedColdKey?.trim()) return 'Offloaded';
  if (isAnimalArchived(animal)) return 'Archived';
  return 'Active';
}

export function findSimilarExistingAnimals(
  draft: { name: string; tattoo: string; species: string },
  existingAnimals: readonly Animal[],
  opts?: {
    excludeId?: string;
    maxResults?: number;
    sampleManagedIds?: ReadonlySet<string>;
  }
): DuplicateAnimalSuggestion[] {
  const rawMax = opts?.maxResults;
  const maxResults =
    rawMax === undefined
      ? 3
      : Number.isFinite(rawMax)
        ? Math.max(0, Math.floor(rawMax))
        : 3;
  if (maxResults <= 0) return [];

  const excludeId = opts?.excludeId;
  const sameSpeciesActiveAndArchived = existingAnimals.filter(
    (a) => a.id !== excludeId && !a.deletedAtIso && isSameSpecies(a.species, draft.species)
  );
  if (sameSpeciesActiveAndArchived.length === 0) return [];

  const bestReasonById = new Map<string, DuplicateHintReason>();
  const animalById = new Map<string, Animal>();
  for (const animal of sameSpeciesActiveAndArchived) {
    animalById.set(animal.id, animal);
  }

  const recordMatch = (animalId: string, reason: DuplicateHintReason) => {
    const existing = bestReasonById.get(animalId);
    if (!existing || REASON_PRIORITY[reason] < REASON_PRIORITY[existing]) {
      bestReasonById.set(animalId, reason);
    }
  };

  const draftTattoo = (draft.tattoo ?? '').trim();
  if (draftTattoo.length > 0) {
    const tattooPeers = findAllSpeciesDuplicateTattooPeers({
      tattoo: draftTattoo,
      species: draft.species,
      animals: sameSpeciesActiveAndArchived,
      excludeAnimalIds: excludeId ? [excludeId] : [],
    });
    for (const peer of tattooPeers) {
      recordMatch(peer.id, 'exact_tattoo');
    }
  }

  const draftNorm = normalizeDuplicateCheckName(draft.name ?? '');
  const draftCodePoints = Array.from(draftNorm);
  if (draftCodePoints.length >= 3) {
    const maxDist = getMaxFuzzyDistance(draftCodePoints.length);
    for (const animal of sameSpeciesActiveAndArchived) {
      const candidateNorm = normalizeDuplicateCheckName(animal.name ?? '');
      if (candidateNorm === draftNorm) {
        recordMatch(animal.id, 'exact_name');
        continue;
      }
      if (maxDist === 0 || Math.abs(draftNorm.length - candidateNorm.length) > maxDist * 2) {
        continue;
      }
      const candidateCodePoints = Array.from(candidateNorm);
      if (candidateCodePoints.length < 3) continue;
      if (Math.abs(draftCodePoints.length - candidateCodePoints.length) <= maxDist) {
        const dist = boundedLevenshtein(draftCodePoints, candidateCodePoints, maxDist);
        if (dist <= maxDist) {
          recordMatch(animal.id, 'similar_name');
        }
      }
    }
  }

  const suggestions: DuplicateAnimalSuggestion[] = [];
  for (const [id, reason] of bestReasonById.entries()) {
    const animal = animalById.get(id);
    if (!animal) continue;
    suggestions.push({
      animal,
      reason,
      statusLabel: resolveAnimalStatusLabel(animal),
      isSample: opts?.sampleManagedIds?.has(animal.id) ?? false,
    });
  }

  suggestions.sort((a, b) => {
    const reasonDiff = REASON_PRIORITY[a.reason] - REASON_PRIORITY[b.reason];
    if (reasonDiff !== 0) return reasonDiff;
    const statusDiff = STATUS_PRIORITY[a.statusLabel] - STATUS_PRIORITY[b.statusLabel];
    if (statusDiff !== 0) return statusDiff;
    const nameDiff = (a.animal.name ?? '').localeCompare(b.animal.name ?? '', undefined, {
      sensitivity: 'base',
    });
    if (nameDiff !== 0) return nameDiff;
    return a.animal.id.localeCompare(b.animal.id);
  });

  return suggestions.slice(0, maxResults);
}
