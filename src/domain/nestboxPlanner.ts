/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Groups this month's expected births into weekly buckets and compares them
 * to your optional available nestbox count so shortages show clearly in plain words.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure domain helper (zero DOM/React imports) for WO-34. Strictly validates `YYYY-MM` and
 * `YYYY-MM-DD` via `Date.UTC` round-trip checks and excludes `Born`, `Weaned`, and `Missed`.
 */

import type { BreedingRecord } from './models/herdRecords';

export const AVAILABLE_NESTBOXES_STORAGE_PREFIX = 'pedigree.availableNestboxes.v1.';

export interface NestboxWeekBucket {
  weekNumber: 1 | 2 | 3 | 4 | 5;
  label: string;
  dayRange: string;
  count: number;
  shortBy: number;
  isShort: boolean;
}

export interface MonthlyNestboxPlan {
  yearMonth: string;
  totalDue: number;
  availableNestboxes: number | null;
  weeks: NestboxWeekBucket[];
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const YEAR_MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const STRICT_YMD_RE = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function isValidStrictDate(iso: string): boolean {
  const match = STRICT_YMD_RE.exec(iso);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function getDaysInYearMonth(yearMonth: string): number {
  const match = YEAR_MONTH_RE.exec(yearMonth);
  if (!match) return 0;
  const year = Number(match[1]);
  const month = Number(match[2]);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function sanitizeAvailable(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  const floored = Math.floor(value);
  return floored === 0 ? 0 : floored;
}

export function buildMonthlyNestboxPlan(
  breedings: ReadonlyArray<Pick<BreedingRecord, 'expectedDueDateIso' | 'status'>>,
  yearMonth: string,
  availableNestboxes?: number | null
): MonthlyNestboxPlan {
  const cleanYm = typeof yearMonth === 'string' ? yearMonth.trim() : '';
  const avail = sanitizeAvailable(availableNestboxes);
  const daysInMonth = getDaysInYearMonth(cleanYm);
  if (daysInMonth === 0) {
    return {
      yearMonth: cleanYm,
      totalDue: 0,
      availableNestboxes: avail,
      weeks: [],
    };
  }

  const counts = [0, 0, 0, 0, 0];
  let totalDue = 0;
  const monthPrefix = `${cleanYm}-`;

  for (const b of breedings) {
    if (
      b.status !== 'Planned' &&
      b.status !== 'Bred' &&
      b.status !== 'Palpated Positive'
    ) {
      continue;
    }
    const due = typeof b.expectedDueDateIso === 'string' ? b.expectedDueDateIso.trim() : '';
    if (!due.startsWith(monthPrefix) || !isValidStrictDate(due)) {
      continue;
    }
    const day = Number(due.slice(8, 10));
    const idx = day <= 7 ? 0 : day <= 14 ? 1 : day <= 21 ? 2 : day <= 28 ? 3 : 4;
    counts[idx] += 1;
    totalDue += 1;
  }

  const defs: Array<{ weekNumber: 1 | 2 | 3 | 4 | 5; label: string; dayRange: string }> = [
    { weekNumber: 1, label: 'Wk 1', dayRange: '1–7' },
    { weekNumber: 2, label: 'Wk 2', dayRange: '8–14' },
    { weekNumber: 3, label: 'Wk 3', dayRange: '15–21' },
    { weekNumber: 4, label: 'Wk 4', dayRange: '22–28' },
  ];
  if (daysInMonth > 28) {
    defs.push({
      weekNumber: 5,
      label: 'Wk 5',
      dayRange: daysInMonth === 29 ? '29' : `29–${daysInMonth}`,
    });
  }

  const weeks: NestboxWeekBucket[] = defs.map((def, idx) => {
    const count = counts[idx];
    const shortBy = avail !== null && count > avail ? count - avail : 0;
    return {
      weekNumber: def.weekNumber,
      label: def.label,
      dayRange: def.dayRange,
      count,
      shortBy,
      isShort: shortBy > 0,
    };
  });

  return {
    yearMonth: cleanYm,
    totalDue,
    availableNestboxes: avail,
    weeks,
  };
}

function resolveDefaultStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

function storageKeyForSpecies(speciesKey: string): string {
  const safe = speciesKey.trim().toLowerCase().replace(/\s+/g, '-') || 'default';
  return `${AVAILABLE_NESTBOXES_STORAGE_PREFIX}${safe}`;
}

export function loadAvailableNestboxes(
  speciesKey: string,
  storage?: StorageLike
): number | null {
  const target = resolveDefaultStorage(storage);
  if (!target) return null;
  try {
    const raw = target.getItem(storageKeyForSpecies(speciesKey));
    if (raw === null || raw.trim() === '') return null;
    const parsed = Number(raw.trim());
    return sanitizeAvailable(parsed);
  } catch {
    return null;
  }
}

export function saveAvailableNestboxes(
  speciesKey: string,
  value: number | null,
  storage?: StorageLike
): boolean {
  const target = resolveDefaultStorage(storage);
  if (!target) return false;
  try {
    const key = storageKeyForSpecies(speciesKey);
    const clean = sanitizeAvailable(value);
    if (clean === null) {
      target.removeItem(key);
    } else {
      target.setItem(key, String(clean));
    }
    return true;
  } catch {
    return false;
  }
}
