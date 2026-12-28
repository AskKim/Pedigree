/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Remembers an optional per-species tattoo or ear-tag pattern
 * (like WC26-01) and suggests the first unused number in that species.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure TypeScript sequential tattoo/ear-tag helper (`src/domain/sequentialTattooId.ts`).
 * Reuses `findAllSpeciesDuplicateTattooPeers` and `normalizeBreedKey` semantics from
 * `animalConflicts.ts` / `models` so collision checks never diverge.
 * Zero DOM/React imports; `localStorage` is accessed only via an optional guarded adapter.
 */

import { isSameSpecies, normalizeBreedKey, type Animal } from './models';

export interface TattooPatternConfig {
  prefix: string;
  includeYear: boolean;
  separator: '-' | '';
  minDigits: 2 | 3;
}

export const DEFAULT_TATTOO_PATTERN_PREFIX = 'pedigree.tattooPattern.v1.';
export const MAX_TATTOO_PREFIX_LENGTH = 10;
export const MAX_TATTOO_SCAN_EXTRA = 500;

export interface TattooPatternStorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

function getDefaultStorage(): TattooPatternStorageAdapter | null {
  try {
    const ls = (globalThis as { localStorage?: TattooPatternStorageAdapter }).localStorage;
    return ls && typeof ls.getItem === 'function' && typeof ls.setItem === 'function' ? ls : null;
  } catch {
    return null;
  }
}

export function normalizeTattooPatternSpeciesKey(speciesKey: string): string {
  return String(speciesKey || '').trim().toLowerCase();
}

export function getTattooPatternStorageKey(speciesKey: string): string {
  return `${DEFAULT_TATTOO_PATTERN_PREFIX}${normalizeTattooPatternSpeciesKey(speciesKey)}`;
}

/**
 * Validates and clamps a raw tattoo pattern configuration.
 * Returns `null` if the input is not a valid pattern object.
 */
export function sanitizeTattooPatternConfig(raw: unknown): TattooPatternConfig | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const prefix =
    typeof obj.prefix === 'string'
      ? obj.prefix.trim().slice(0, MAX_TATTOO_PREFIX_LENGTH)
      : '';
  const includeYear = typeof obj.includeYear === 'boolean' ? obj.includeYear : true;
  const separator: '-' | '' = obj.separator === '' ? '' : '-';
  const minDigits: 2 | 3 = obj.minDigits === 3 ? 3 : 2;
  if (!prefix && !includeYear) {
    // Still allowed — produces pure numeric padded IDs like 01, 02.
  }
  return { prefix, includeYear, separator, minDigits };
}

export function loadTattooPattern(
  speciesKey: string,
  storage?: TattooPatternStorageAdapter | null
): TattooPatternConfig | null {
  const key = normalizeTattooPatternSpeciesKey(speciesKey);
  if (!key) return null;
  const adapter = storage === undefined ? getDefaultStorage() : storage;
  if (!adapter) return null;
  try {
    const raw = adapter.getItem(getTattooPatternStorageKey(key));
    if (!raw) return null;
    return sanitizeTattooPatternConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveTattooPattern(
  speciesKey: string,
  config: TattooPatternConfig,
  storage?: TattooPatternStorageAdapter | null
): boolean {
  const key = normalizeTattooPatternSpeciesKey(speciesKey);
  if (!key) return false;
  const clean = sanitizeTattooPatternConfig(config);
  if (!clean) return false;
  const adapter = storage === undefined ? getDefaultStorage() : storage;
  if (!adapter) return false;
  try {
    adapter.setItem(getTattooPatternStorageKey(key), JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

export function clearTattooPattern(
  speciesKey: string,
  storage?: TattooPatternStorageAdapter | null
): boolean {
  const key = normalizeTattooPatternSpeciesKey(speciesKey);
  if (!key) return false;
  const adapter = storage === undefined ? getDefaultStorage() : storage;
  if (!adapter) return false;
  try {
    if (typeof adapter.removeItem === 'function') {
      adapter.removeItem(getTattooPatternStorageKey(key));
    } else {
      adapter.setItem(getTattooPatternStorageKey(key), '');
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Formats a sequential candidate literally (no regex interpretation of prefix).
 */
export function formatTattooCandidate(
  config: TattooPatternConfig,
  yearFull: number,
  seq: number
): string {
  const cleanPrefix = (config.prefix ?? '').trim().slice(0, MAX_TATTOO_PREFIX_LENGTH);
  const safeYear = Number.isFinite(yearFull) ? Math.abs(Math.trunc(yearFull)) : new Date().getFullYear();
  const yearPart = config.includeYear ? String(safeYear % 100).padStart(2, '0') : '';
  const safeSeq = Number.isFinite(seq) && seq >= 1 ? Math.trunc(seq) : 1;
  const digits = config.minDigits === 3 ? 3 : 2;
  const sep = config.separator === '' ? '' : '-';
  const head = `${cleanPrefix}${yearPart}`;
  const num = String(safeSeq).padStart(digits, '0');
  return head ? `${head}${sep}${num}` : num;
}

/**
 * Scans from `seq = 1` and returns the first unused candidate (first-gap rule).
 * Case-insensitive and trimmed, matching `normalizeTattooKey` (`normalizeBreedKey`) semantics.
 * Loop-safe: caps scan at `existingSpeciesTattoos.length + 500`.
 */
export function suggestNextAvailableTattoo(
  config: TattooPatternConfig,
  existingSpeciesTattoos: readonly string[],
  yearFull: number
): string {
  const used = new Set<string>();
  for (const tag of existingSpeciesTattoos) {
    const key = normalizeBreedKey(tag);
    if (key) used.add(key);
  }
  const maxSeq = existingSpeciesTattoos.length + MAX_TATTOO_SCAN_EXTRA;
  for (let seq = 1; seq <= maxSeq; seq++) {
    const candidate = formatTattooCandidate(config, yearFull, seq);
    const key = normalizeBreedKey(candidate);
    if (!used.has(key)) {
      return candidate;
    }
  }
  return formatTattooCandidate(config, yearFull, maxSeq + 1);
}

/**
 * Suggests the next unused tattoo/ear-tag for a species using the exact same
 * `isSameSpecies` + `normalizeBreedKey` collision semantics as
 * `findAllSpeciesDuplicateTattooPeers`, automatically including active, archived,
 * and sample animals of that species while isolating other species in O(N + seq).
 */
export function suggestNextAvailableTattooForSpecies(
  config: TattooPatternConfig,
  animals: readonly Animal[],
  species: string,
  yearFull: number
): string {
  const existingSpeciesTattoos: string[] = [];
  for (const animal of animals) {
    if (isSameSpecies(animal.species, species) && animal.tattoo) {
      existingSpeciesTattoos.push(animal.tattoo);
    }
  }
  return suggestNextAvailableTattoo(config, existingSpeciesTattoos, yearFull);
}
