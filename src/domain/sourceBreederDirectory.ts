/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Pure read-only aggregator building a Source Breeder directory from `Animal.breederName`.
 * Zero DOM/React imports; never creates CRM contacts or mixes in `ownerName`/`buyerName`.
 */

import {
  collectSampleManagedAnimalIds,
  isAnimalArchived,
  isSameSpecies,
  type Animal,
} from './models';

export interface SourceBreederAnimalRef {
  id: string;
  name: string;
  tattoo: string;
  isArchived: boolean;
  isAncestorOnly: boolean;
}

export interface SourceBreederEntry {
  key: string;
  displayName: string;
  totalCount: number;
  activeCount: number;
  archivedCount: number;
  ancestorCount: number;
  animals: SourceBreederAnimalRef[];
}

export interface BuildSourceBreederDirectoryOptions {
  activeSpecies?: string;
  includeSample?: boolean;
}

const IGNORED_BREEDER_KEYS = new Set([
  '',
  'unknown',
  'n/a',
  'na',
  'none',
  'self',
  '-',
  '?',
]);

function safeString(raw: unknown): string {
  return typeof raw === 'string' ? raw : '';
}

/**
 * Normalizes a breeder name for grouping: trims, collapses internal whitespace,
 * strips trailing punctuation (.,;:), re-trims, and lowercases.
 * Never fuzzy-merges distinct spellings such as "Oak Hill" vs "Oak Hills".
 */
export function normalizeSourceBreederKey(raw: string): string {
  const collapsed = safeString(raw).trim().replace(/\s+/g, ' ');
  return collapsed.replace(/[.,;:]+$/, '').trim().toLowerCase();
}

export function buildSourceBreederDirectory(
  animals: readonly Animal[],
  opts?: BuildSourceBreederDirectoryOptions
): SourceBreederEntry[] {
  const sampleIds = opts?.includeSample
    ? null
    : collectSampleManagedAnimalIds([...animals]);

  const scoped: Animal[] = [];
  for (const animal of animals) {
    if (animal.deletedAtIso) continue;
    if (opts?.activeSpecies && !isSameSpecies(animal.species, opts.activeSpecies)) {
      continue;
    }
    if (sampleIds?.has(animal.id)) continue;
    scoped.push(animal);
  }

  const referencedAsParentIds = new Set<string>();
  for (const animal of scoped) {
    if (animal.sireId) referencedAsParentIds.add(animal.sireId);
    if (animal.damId) referencedAsParentIds.add(animal.damId);
  }

  interface Bucket {
    key: string;
    spellingCounts: Map<string, number>;
    firstDisplay: string;
    activeCount: number;
    archivedCount: number;
    ancestorCount: number;
    animals: SourceBreederAnimalRef[];
  }

  const buckets = new Map<string, Bucket>();

  for (const animal of scoped) {
    const rawTrimmed = safeString(animal.breederName).trim();
    const key = normalizeSourceBreederKey(rawTrimmed);
    if (IGNORED_BREEDER_KEYS.has(key)) continue;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        key,
        spellingCounts: new Map<string, number>(),
        firstDisplay: rawTrimmed,
        activeCount: 0,
        archivedCount: 0,
        ancestorCount: 0,
        animals: [],
      };
      buckets.set(key, bucket);
    }

    bucket.spellingCounts.set(rawTrimmed, (bucket.spellingCounts.get(rawTrimmed) ?? 0) + 1);

    const archived = isAnimalArchived(animal);
    const isParent = referencedAsParentIds.has(animal.id);
    if (!archived && !animal.offloadedColdKey) {
      bucket.activeCount += 1;
    }
    if (archived) {
      bucket.archivedCount += 1;
    }
    if (isParent) {
      bucket.ancestorCount += 1;
    }

    bucket.animals.push({
      id: animal.id,
      name: safeString(animal.name),
      tattoo: safeString(animal.tattoo),
      isArchived: archived,
      isAncestorOnly: archived && isParent,
    });
  }

  const entries: SourceBreederEntry[] = [];
  for (const bucket of buckets.values()) {
    let bestDisplay = bucket.firstDisplay;
    let bestCount = -1;
    for (const [spelling, count] of bucket.spellingCounts.entries()) {
      if (count > bestCount) {
        bestCount = count;
        bestDisplay = spelling;
      }
    }

    bucket.animals.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    );

    entries.push({
      key: bucket.key,
      displayName: bestDisplay,
      totalCount: bucket.animals.length,
      activeCount: bucket.activeCount,
      archivedCount: bucket.archivedCount,
      ancestorCount: bucket.ancestorCount,
      animals: bucket.animals,
    });
  }

  entries.sort((a, b) => {
    if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
    return a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' });
  });

  return entries;
}

/**
 * Literal case-insensitive filter across breeder displayName or any linked animal's name/tattoo.
 * Never constructs a RegExp.
 */
export function filterSourceBreeders(
  entries: readonly SourceBreederEntry[],
  query: string
): SourceBreederEntry[] {
  const needle = safeString(query).trim().toLowerCase();
  if (!needle) return [...entries];
  return entries.filter((entry) => {
    if (safeString(entry.displayName).toLowerCase().includes(needle)) return true;
    return entry.animals.some(
      (animal) =>
        safeString(animal.name).toLowerCase().includes(needle) ||
        safeString(animal.tattoo).toLowerCase().includes(needle)
    );
  });
}
