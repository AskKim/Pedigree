/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Keeps your Bench walk-through checkmarks and "Repeat last" template saved across reloads, per species, and computes weight changes since the previous weigh-in.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure helper for WO-08 (Bench Mode Session Upgrades). Zero React/DOM imports; all `localStorage`
 * calls are wrapped in `try/catch` so private browsing or full quota never crashes the screen.
 */

import { isValidYmdIso, type CareLog, type WeightUnit } from './models';

export interface BenchLastEntryTemplate {
  notes?: string;
  weightValue?: string;
  weightUnit?: WeightUnit;
  actionTag?: string;
  savedAt: string;
}

export interface BenchSessionSnapshot {
  version: 1;
  species: string;
  dateKey: string; // Local YYYY-MM-DD
  loggedMap: Record<string, string[]>;
  lastEntry?: BenchLastEntryTemplate;
}

export const BENCH_SESSION_KEY_PREFIX = 'pedigree.benchSession.v1.';
const GRAMS_PER_OUNCE = 28.349523125;
const VALID_WEIGHT_UNITS: ReadonlySet<string> = new Set<WeightUnit>([
  'lbs_oz',
  'lbs_oz_hash',
  'lbs',
  'grams',
  'kg',
]);

function normalizeSpeciesKey(species: string): string {
  return species.trim().toLowerCase().replace(/\s+/g, '_') || 'default';
}

export function getBenchSessionStorageKey(species: string): string {
  return `${BENCH_SESSION_KEY_PREFIX}${normalizeSpeciesKey(species)}`;
}

export function createEmptyBenchSession(species: string, dateKey: string): BenchSessionSnapshot {
  return {
    version: 1,
    species: species.trim(),
    dateKey,
    loggedMap: {},
  };
}

function sanitizeLoggedMap(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string[]> = {};
  for (const [animalId, entries] of Object.entries(raw as Record<string, unknown>)) {
    if (!animalId || !Array.isArray(entries)) continue;
    const clean = entries.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
    if (clean.length > 0) {
      out[animalId] = clean;
    }
  }
  return out;
}

function sanitizeLastEntry(raw: unknown): BenchLastEntryTemplate | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.savedAt !== 'string' || !rec.savedAt.trim()) return undefined;
  const template: BenchLastEntryTemplate = { savedAt: rec.savedAt };
  if (typeof rec.notes === 'string' && rec.notes.trim()) template.notes = rec.notes;
  if (typeof rec.weightValue === 'string' && rec.weightValue.trim()) template.weightValue = rec.weightValue;
  if (typeof rec.weightUnit === 'string' && VALID_WEIGHT_UNITS.has(rec.weightUnit.trim())) {
    template.weightUnit = rec.weightUnit.trim() as WeightUnit;
  }
  if (typeof rec.actionTag === 'string' && rec.actionTag.trim()) template.actionTag = rec.actionTag;
  return template;
}

export interface LoadedBenchSession {
  snapshot: BenchSessionSnapshot;
  isPriorDayPrompt: boolean;
  storedDateKey: string | null;
}

/**
 * Loads the persisted Bench session for a single species.
 * Corrupt JSON or unavailable storage returns a clean empty snapshot.
 * If stored checkmarks are from an earlier dateKey, sets `isPriorDayPrompt: true`
 * so the UI can ask the keeper instead of silently wiping or mixing days.
 */
export function loadBenchSession(species: string, todayKey: string): LoadedBenchSession {
  const empty = createEmptyBenchSession(species, todayKey);
  try {
    if (typeof localStorage === 'undefined') {
      return { snapshot: empty, isPriorDayPrompt: false, storedDateKey: null };
    }
    const raw = localStorage.getItem(getBenchSessionStorageKey(species));
    if (!raw) {
      return { snapshot: empty, isPriorDayPrompt: false, storedDateKey: null };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { snapshot: empty, isPriorDayPrompt: false, storedDateKey: null };
    }
    const rec = parsed as Record<string, unknown>;
    if (rec.version !== 1) {
      return { snapshot: empty, isPriorDayPrompt: false, storedDateKey: null };
    }
    const storedDateKey = typeof rec.dateKey === 'string' && isValidYmdIso(rec.dateKey) ? rec.dateKey : todayKey;
    const loggedMap = sanitizeLoggedMap(rec.loggedMap);
    const lastEntry = sanitizeLastEntry(rec.lastEntry);
    const snapshot: BenchSessionSnapshot = {
      version: 1,
      species: species.trim(),
      dateKey: storedDateKey,
      loggedMap,
      ...(lastEntry ? { lastEntry } : {}),
    };
    const hasChecks = Object.keys(loggedMap).length > 0;
    const isPriorDayPrompt = hasChecks && storedDateKey !== todayKey;
    return {
      snapshot,
      isPriorDayPrompt,
      storedDateKey: isPriorDayPrompt ? storedDateKey : null,
    };
  } catch {
    return { snapshot: empty, isPriorDayPrompt: false, storedDateKey: null };
  }
}

/**
 * Persists a species-isolated Bench session snapshot safely.
 */
export function saveBenchSession(snapshot: BenchSessionSnapshot): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const key = getBenchSessionStorageKey(snapshot.species);
    localStorage.setItem(key, JSON.stringify(snapshot));
  } catch {
    // Private browsing or quota full: keep in-memory session working.
  }
}

/**
 * Clears persisted Bench session checkmarks for a single species only.
 */
export function clearBenchSession(species: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(getBenchSessionStorageKey(species));
  } catch {
    // Ignore storage errors safely.
  }
}

function formatShortMmDd(dateIso: string): string {
  if (!isValidYmdIso(dateIso)) return dateIso;
  const [, mm, dd] = dateIso.split('-');
  return `${mm}/${dd}`;
}

function formatWeightDeltaAmount(deltaGramsAbs: number, displayUnit: WeightUnit): string {
  if (displayUnit === 'grams') {
    return `${Math.round(deltaGramsAbs).toLocaleString('en-US')} g`;
  }
  if (displayUnit === 'kg') {
    return `${(deltaGramsAbs / 1000).toFixed(2)} kg`;
  }
  if (displayUnit === 'lbs') {
    const lbs = deltaGramsAbs / (GRAMS_PER_OUNCE * 16);
    return `${lbs.toFixed(2)} lbs`;
  }
  // lbs_oz and lbs_oz_hash: show oz with 1 decimal (matches "+4.0 oz since 12/01")
  const oz = deltaGramsAbs / GRAMS_PER_OUNCE;
  if (oz >= 16) {
    const lbs = Math.floor(oz / 16);
    const remOz = oz - lbs * 16;
    if (displayUnit === 'lbs_oz_hash') {
      return `${lbs}#${remOz.toFixed(1)}`;
    }
    return `${lbs} lb ${remOz.toFixed(1)} oz`;
  }
  return `${oz.toFixed(1)} oz`;
}

export interface WeightDeltaSummary {
  text: string;
  isDrop: boolean;
  direction: 'up' | 'down' | 'flat';
}

/**
 * Computes a gram-based weight delta badge string formatted in the keeper's display unit.
 * Returns `null` if either weight is missing/invalid (`<= 0` or non-finite).
 */
export function computeWeightDeltaSummary(
  currentGrams: number,
  previousGrams: number,
  previousDate: string,
  displayUnit: WeightUnit,
  options?: { sameDay?: boolean }
): WeightDeltaSummary | null {
  if (
    !Number.isFinite(currentGrams) ||
    !Number.isFinite(previousGrams) ||
    currentGrams <= 0 ||
    previousGrams <= 0
  ) {
    return null;
  }
  if (!previousDate || !isValidYmdIso(previousDate)) {
    return null;
  }
  const diffGrams = currentGrams - previousGrams;
  const absGrams = Math.abs(diffGrams);
  const whenLabel = options?.sameDay
    ? 'earlier today'
    : `since ${formatShortMmDd(previousDate)}`;

  // Treat tiny floating-point rounding noise (< 0.5 g) as flat
  if (absGrams < 0.5) {
    const zeroAmount = formatWeightDeltaAmount(0, displayUnit);
    return {
      text: `→ ${zeroAmount} ${whenLabel}`,
      isDrop: false,
      direction: 'flat',
    };
  }
  const formatted = formatWeightDeltaAmount(absGrams, displayUnit);
  if (diffGrams > 0) {
    return {
      text: `↑ +${formatted} ${whenLabel}`,
      isDrop: false,
      direction: 'up',
    };
  }
  return {
    text: `↓ -${formatted} ${whenLabel}`,
    isDrop: true,
    direction: 'down',
  };
}

export interface PreviousWeightEntry {
  weightGrams: number;
  dateIso: string;
  sameDay: boolean;
}

/**
 * Finds the previous weigh-in for an animal from its care logs so Bench can show a live delta
 * badge beside `Current:` even when a weight is edited or logged earlier the same day.
 */
export function findPreviousWeightEntry(
  careLogs: ReadonlyArray<CareLog>,
  animalId: string,
  currentWeightGrams: number,
  todayKey: string
): PreviousWeightEntry | null {
  if (!animalId || !Number.isFinite(currentWeightGrams) || currentWeightGrams <= 0) {
    return null;
  }
  const weightLogs = careLogs
    .filter(
      (log) =>
        log.animalId === animalId &&
        Number.isFinite(log.weightGrams) &&
        log.weightGrams > 0 &&
        isValidYmdIso(log.dateIso)
    )
    .sort((a, b) => {
      const dateCmp = b.dateIso.localeCompare(a.dateIso);
      if (dateCmp !== 0) return dateCmp;
      return (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '');
    });

  if (weightLogs.length === 0) return null;

  // If the newest log matches the current weight, compare against the one immediately before it
  const newest = weightLogs[0];
  const candidate =
    Math.abs(newest.weightGrams - currentWeightGrams) < 0.5 && weightLogs.length >= 2
      ? weightLogs[1]
      : newest;

  if (!candidate) return null;
  if (weightLogs.length < 2 && Math.abs(candidate.weightGrams - currentWeightGrams) < 0.5) {
    return null;
  }
  return {
    weightGrams: candidate.weightGrams,
    dateIso: candidate.dateIso,
    sameDay: candidate.dateIso === todayKey,
  };
}

/**
 * Formats a concise tag label summarizing the saved last entry for the Repeat last button.
 */
export function describeRepeatLastTemplate(template: BenchLastEntryTemplate): string {
  const parts: string[] = [];
  if (template.weightValue) parts.push(`${template.weightValue}${template.weightUnit ? ` ${template.weightUnit === 'lbs_oz' ? 'lb/oz' : template.weightUnit === 'lbs_oz_hash' ? 'lb#oz' : template.weightUnit}` : ''}`);
  if (template.actionTag) parts.push(template.actionTag);
  if (template.notes) parts.push(template.notes.length > 24 ? `${template.notes.slice(0, 24)}…` : template.notes);
  return parts.length > 0 ? parts.join(' · ') : 'Last entry';
}
