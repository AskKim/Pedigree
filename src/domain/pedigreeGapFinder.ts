/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Ranks active animals closest to a full 3-generation pedigree and names
 * only the highest-level missing ancestors so you know which paper pedigrees unlock the most lineage.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * WO-36. Pure domain helper (zero DOM/React imports). Reuses `buildPedigreeSlots` and
 * `buildSpeciesHerdMap` so cycles and dangling/cross-species parent IDs match the pedigree chart.
 */

import {
  collectSampleManagedAnimalIds,
  isAnimalArchived,
  isSameSpecies,
  type Animal,
  type SpeciesProfile,
} from './models';
import { buildPedigreeSlots, buildSpeciesHerdMap } from './pedigreeCalculator';

export const DEFAULT_PEDIGREE_GAP_MAX_RESULTS = 15;
const THREE_GEN_MAX_SLOTS = 14;

export interface PedigreeGapItem {
  animalId: string;
  name: string;
  tattoo: string;
  known3Gen: number;
  missingCount: number;
  missingSlotLabels: string[];
  topMissingRootLabels: string[];
}

export interface PedigreeGapReport {
  items: PedigreeGapItem[];
  totalWithGaps: number;
  completeCount: number;
  blankCount: number;
}

export interface FindPedigreeGapsOptions {
  speciesName: string;
  speciesProfile?: SpeciesProfile;
  herdById?: Map<string, Animal>;
  maxResults?: number;
  includeArchived?: boolean;
  includeSample?: boolean;
}

/**
 * Finds active animals with 1–13 known 3-generation ancestor slots, sorted so the animals
 * closest to a full 14/14 pedigree come first.
 */
export function findBiggestPayoffPedigreeGaps(
  animals: readonly Animal[],
  opts: FindPedigreeGapsOptions
): PedigreeGapReport {
  const herdById = opts.herdById ?? buildSpeciesHerdMap([...animals], opts.speciesName);
  const sampleIds = opts.includeSample ? null : collectSampleManagedAnimalIds([...animals]);
  const maxResults =
    opts.maxResults === undefined
      ? DEFAULT_PEDIGREE_GAP_MAX_RESULTS
      : Number.isFinite(opts.maxResults)
        ? Math.max(0, Math.floor(opts.maxResults))
        : DEFAULT_PEDIGREE_GAP_MAX_RESULTS;

  const allItems: PedigreeGapItem[] = [];
  let completeCount = 0;
  let blankCount = 0;

  for (const animal of animals) {
    if (!isSameSpecies(animal.species, opts.speciesName)) continue;
    if (animal.deletedAtIso) continue;
    if (animal.offloadedColdKey) continue;
    if (!opts.includeArchived && isAnimalArchived(animal)) continue;
    if (sampleIds?.has(animal.id)) continue;

    const slots = buildPedigreeSlots(animal, herdById, 3, opts.speciesProfile).filter(
      (s) => s.generation >= 1 && s.generation <= 3
    );

    const filled = new Set<string>();
    for (const slot of slots) {
      if (slot.animal !== null) {
        filled.add(`${slot.generation}:${slot.slotIndex}`);
      }
    }

    const known3Gen = filled.size;
    if (known3Gen >= THREE_GEN_MAX_SLOTS) {
      completeCount += 1;
      continue;
    }
    if (known3Gen === 0) {
      blankCount += 1;
      continue;
    }

    const missingSlotLabels: string[] = [];
    const topMissingRootLabels: string[] = [];
    for (const slot of slots) {
      const key = `${slot.generation}:${slot.slotIndex}`;
      if (filled.has(key)) continue;
      missingSlotLabels.push(slot.roleLabel);
      const childSlotKey = `${slot.generation - 1}:${Math.floor(slot.slotIndex / 2)}`;
      if (slot.generation === 1 || filled.has(childSlotKey)) {
        topMissingRootLabels.push(slot.roleLabel);
      }
    }

    allItems.push({
      animalId: animal.id,
      name: animal.name,
      tattoo: animal.tattoo,
      known3Gen,
      missingCount: THREE_GEN_MAX_SLOTS - known3Gen,
      missingSlotLabels,
      topMissingRootLabels,
    });
  }

  allItems.sort((a, b) => {
    if (b.known3Gen !== a.known3Gen) return b.known3Gen - a.known3Gen;
    const nameDiff = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    if (nameDiff !== 0) return nameDiff;
    return a.animalId.localeCompare(b.animalId);
  });

  return {
    items: allItems.slice(0, maxResults),
    totalWithGaps: allItems.length,
    completeCount,
    blankCount,
  };
}
