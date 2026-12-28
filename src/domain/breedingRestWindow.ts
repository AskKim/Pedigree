/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Pure helpers for a species' minimum breeding rest window (14 / 21 / 30 days)
 * and the soft advisory status shown under the dam picker when logging a pairing.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * WO-29. Pure domain logic (zero DOM/React imports). Calendar math goes through `parseIsoUtcMs`
 * (`Date.UTC` round-trip validated) so DST and leap years never drift.
 */

import type { BreedingRecord } from './models';
import { parseIsoUtcMs } from './models';

export const REST_WINDOW_PRESETS = [14, 21, 30] as const;
export const DEFAULT_REST_WINDOW_DAYS = 21;
export const REST_WINDOW_STORAGE_PREFIX = 'pedigree.breedingRestDays.v1.';

export type DamRestStatusKind = 'rested' | 'resting' | 'no-history';

export interface DamRestStatus {
  status: DamRestStatusKind;
  daysSince: number | null;
  daysRemaining: number;
  lastDateIso: string | null;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function resolveStorage(explicit?: StorageLike | null): StorageLike | null {
  if (explicit !== undefined) return explicit;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function storageKeyForSpecies(speciesKey: string): string {
  const normalized = String(speciesKey ?? '').trim().toLowerCase() || 'default';
  return `${REST_WINDOW_STORAGE_PREFIX}${normalized}`;
}

function sanitizeRestDays(raw: unknown): number | null {
  let num: number;
  if (typeof raw === 'number') {
    num = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (typeof parsed !== 'number') return null;
      num = parsed;
    } catch {
      return null;
    }
  } else {
    return null;
  }
  if (!Number.isFinite(num) || !Number.isInteger(num) || num <= 0 || num > 3650) return null;
  return num;
}

/** Loads the per-species minimum rest window (defaults to 21 on missing or corrupt storage). */
export function loadRestWindowDays(
  speciesKey: string,
  storage?: StorageLike | null
): number {
  const store = resolveStorage(storage);
  if (!store) return DEFAULT_REST_WINDOW_DAYS;
  try {
    const raw = store.getItem(storageKeyForSpecies(speciesKey));
    return sanitizeRestDays(raw) ?? DEFAULT_REST_WINDOW_DAYS;
  } catch {
    return DEFAULT_REST_WINDOW_DAYS;
  }
}

/** Persists a positive integer rest window for one species. Returns `false` if invalid or blocked. */
export function saveRestWindowDays(
  speciesKey: string,
  days: number,
  storage?: StorageLike | null
): boolean {
  const clean = sanitizeRestDays(days);
  if (clean === null) return false;
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    store.setItem(storageKeyForSpecies(speciesKey), String(clean));
    return true;
  } catch {
    return false;
  }
}

/**
 * Evaluates a dam's rest status against confirmed `actualBirthDateIso` values only.
 * Ignores `Planned`/`Missed` rows, impossible dates, future birth dates, and an optional
 * `excludeBreedingId` (used when editing an existing pairing so it does not self-collide).
 */
export function evaluateDamRestStatus(
  damId: string,
  breedings: ReadonlyArray<Pick<BreedingRecord, 'damId' | 'actualBirthDateIso' | 'status'> & { id?: string }>,
  todayIso: string,
  minRestDays: number,
  excludeBreedingId?: string
): DamRestStatus {
  const noHistory: DamRestStatus = {
    status: 'no-history',
    daysSince: null,
    daysRemaining: 0,
    lastDateIso: null,
  };
  if (!damId) return noHistory;
  const todayUtc = parseIsoUtcMs(todayIso);
  if (todayUtc === null) return noHistory;

  const effectiveMin = sanitizeRestDays(minRestDays) ?? DEFAULT_REST_WINDOW_DAYS;
  let newestUtc: number | null = null;
  let newestIso: string | null = null;

  for (const record of breedings) {
    if (excludeBreedingId && record.id === excludeBreedingId) continue;
    if (record.damId !== damId) continue;
    if (record.status === 'Missed' || record.status === 'Planned') continue;
    const birthIso = (record.actualBirthDateIso ?? '').trim();
    const birthUtc = parseIsoUtcMs(birthIso);
    if (birthUtc === null) continue;
    if (birthUtc > todayUtc) continue;
    if (newestUtc === null || birthUtc > newestUtc) {
      newestUtc = birthUtc;
      newestIso = birthIso;
    }
  }

  if (newestUtc === null || newestIso === null) return noHistory;
  const daysSince = Math.round((todayUtc - newestUtc) / 86_400_000);
  if (daysSince >= effectiveMin) {
    return {
      status: 'rested',
      daysSince,
      daysRemaining: 0,
      lastDateIso: newestIso,
    };
  }
  return {
    status: 'resting',
    daysSince,
    daysRemaining: effectiveMin - daysSince,
    lastDateIso: newestIso,
  };
}
