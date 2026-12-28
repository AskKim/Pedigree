/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Pure selector ranking active breeding stock with unconfirmed (`suspected`) carrier traits
 * by direct offspring count. Zero DOM/React imports; never mutates animal/genotype records.
 */

import type { AnimalCarrierLineageAnalysis } from './carrierGenetics';
import { isAnimalArchived, type Animal } from './models';

export interface CarrierTestCandidate {
  animalId: string;
  name: string;
  tattoo: string;
  offspringCount: number;
  suspectedTraits: string[];
}

export type CarrierAnalysisSubset = Pick<
  AnimalCarrierLineageAnalysis,
  'confirmed' | 'suspected' | 'cleared' | 'genotypeCleared'
>;

const normTrait = (value: unknown): string =>
  typeof value === 'string' ? value.trim().toLowerCase() : '';

export function rankCarrierTestCandidates(
  animals: readonly Animal[],
  analysisById: ReadonlyMap<string, CarrierAnalysisSubset>
): CarrierTestCandidate[] {
  const offspringCountByParentId = new Map<string, number>();

  for (const child of animals) {
    if (child.deletedAtIso) continue;
    const sireId = (child.sireId || '').trim();
    const damId = (child.damId || '').trim();
    if (sireId) {
      offspringCountByParentId.set(sireId, (offspringCountByParentId.get(sireId) ?? 0) + 1);
    }
    if (damId && damId !== sireId) {
      offspringCountByParentId.set(damId, (offspringCountByParentId.get(damId) ?? 0) + 1);
    }
  }

  const candidates: CarrierTestCandidate[] = [];

  for (const animal of animals) {
    if (
      isAnimalArchived(animal) ||
      animal.deletedAtIso ||
      animal.offloadedColdKey ||
      animal.status === 'Deceased'
    ) {
      continue;
    }

    const analysis = analysisById.get(animal.id);
    if (!analysis || analysis.suspected.length === 0) continue;

    const resolved = new Set<string>();
    for (const trait of analysis.confirmed) {
      const norm = normTrait(trait);
      if (norm) resolved.add(norm);
    }
    for (const entry of analysis.cleared) {
      const norm = normTrait(entry?.trait);
      if (norm) resolved.add(norm);
    }
    for (const entry of analysis.genotypeCleared) {
      const norm = normTrait(entry?.trait);
      if (norm) resolved.add(norm);
    }

    const seenSuspected = new Set<string>();
    const suspectedTraits: string[] = [];
    for (const rawTrait of analysis.suspected) {
      if (typeof rawTrait !== 'string') continue;
      const trimmed = rawTrait.trim();
      const norm = trimmed.toLowerCase();
      if (!norm || resolved.has(norm) || seenSuspected.has(norm)) continue;
      seenSuspected.add(norm);
      suspectedTraits.push(trimmed);
    }

    if (suspectedTraits.length === 0) continue;

    candidates.push({
      animalId: animal.id,
      name: animal.name || '',
      tattoo: animal.tattoo || '',
      offspringCount: offspringCountByParentId.get(animal.id) ?? 0,
      suspectedTraits,
    });
  }

  candidates.sort((a, b) => {
    if (b.offspringCount !== a.offspringCount) return b.offspringCount - a.offspringCount;
    const byName = (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
    if (byName !== 0) return byName;
    return (a.animalId || '').localeCompare(b.animalId || '');
  });

  return candidates;
}
