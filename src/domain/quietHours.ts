/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Optional Quiet Hours window (default 21:00–06:30) and Morning Digest
 * preference for local and exported calendar task reminder times. Never shifts All-Day events.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure TypeScript helper (`src/domain/quietHours.ts`). Zero DOM or React imports.
 * Uses integer minute arithmetic (`h * 60 + m`) with zero `Date` timezone shifting.
 * All `localStorage` access is guarded in `try/catch` via an optional minimal storage adapter.
 */

export const QUIET_HOURS_STORAGE_KEY = 'pedigree.quietHours.v1';

export interface QuietHoursPrefs {
  quietHoursEnabled: boolean;
  quietStartLocal: string;
  quietEndLocal: string;
  morningDigestOnly: boolean;
}

export interface QuietHoursStorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const DEFAULT_QUIET_HOURS_PREFS: QuietHoursPrefs = {
  quietHoursEnabled: false,
  quietStartLocal: '21:00',
  quietEndLocal: '06:30',
  morningDigestOnly: false,
};

const HH_MM_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Parses a strict 24-hour `HH:MM` string into integer minutes since midnight (`0–1439`).
 * Returns `null` for any invalid format or non-string input.
 */
export function parseTimeMinutes(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const match = HH_MM_PATTERN.exec(raw);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Normalizes untrusted input per-field against `DEFAULT_QUIET_HOURS_PREFS`.
 */
export function normalizeQuietHoursPrefs(raw: unknown): QuietHoursPrefs {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_QUIET_HOURS_PREFS };
  }
  const candidate = raw as Record<string, unknown>;
  return {
    quietHoursEnabled:
      typeof candidate.quietHoursEnabled === 'boolean'
        ? candidate.quietHoursEnabled
        : DEFAULT_QUIET_HOURS_PREFS.quietHoursEnabled,
    quietStartLocal:
      parseTimeMinutes(candidate.quietStartLocal) !== null
        ? (candidate.quietStartLocal as string)
        : DEFAULT_QUIET_HOURS_PREFS.quietStartLocal,
    quietEndLocal:
      parseTimeMinutes(candidate.quietEndLocal) !== null
        ? (candidate.quietEndLocal as string)
        : DEFAULT_QUIET_HOURS_PREFS.quietEndLocal,
    morningDigestOnly:
      typeof candidate.morningDigestOnly === 'boolean'
        ? candidate.morningDigestOnly
        : DEFAULT_QUIET_HOURS_PREFS.morningDigestOnly,
  };
}

/**
 * Checks whether a local `HH:MM` reminder falls inside the configured quiet-hours window.
 * Supports overnight wrap (e.g., `21:00`–`06:30`, where `06:30` itself is allowed).
 * Always returns `false` when disabled, for `VALUE=DATE`, invalid times, or equal start/end.
 */
export function isWithinQuietHours(timeLocal: string, prefs: QuietHoursPrefs): boolean {
  if (!prefs.quietHoursEnabled || timeLocal === 'VALUE=DATE') return false;
  const t = parseTimeMinutes(timeLocal);
  const s = parseTimeMinutes(prefs.quietStartLocal);
  const e = parseTimeMinutes(prefs.quietEndLocal);
  if (t === null || s === null || e === null || s === e) return false;
  if (s < e) {
    return t >= s && t < e;
  }
  return t >= s || t < e;
}

/**
 * Resolves the effective reminder time string after applying quiet hours.
 * Always preserves `'VALUE=DATE'` and unrecognized time strings verbatim.
 */
export function resolveEffectiveReminderTime(
  reminderTimeLocal: string,
  prefs: QuietHoursPrefs
): string {
  if (reminderTimeLocal === 'VALUE=DATE') return 'VALUE=DATE';
  if (parseTimeMinutes(reminderTimeLocal) === null) return reminderTimeLocal;
  if (isWithinQuietHours(reminderTimeLocal, prefs)) return prefs.quietEndLocal;
  return reminderTimeLocal;
}

function getDefaultStorage(): QuietHoursStorageAdapter | null {
  try {
    const candidate = (globalThis as { localStorage?: QuietHoursStorageAdapter }).localStorage;
    if (
      candidate &&
      typeof candidate.getItem === 'function' &&
      typeof candidate.setItem === 'function'
    ) {
      return candidate;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Loads quiet-hours preferences safely. Corrupt JSON, missing storage, or throwing adapters
 * fall back cleanly to `DEFAULT_QUIET_HOURS_PREFS`.
 */
export function loadQuietHoursPrefs(storage?: QuietHoursStorageAdapter): QuietHoursPrefs {
  const target = storage ?? getDefaultStorage();
  if (!target) return { ...DEFAULT_QUIET_HOURS_PREFS };
  try {
    const raw = target.getItem(QUIET_HOURS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_QUIET_HOURS_PREFS };
    return normalizeQuietHoursPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_QUIET_HOURS_PREFS };
  }
}

/**
 * Persists normalized quiet-hours preferences safely. Never throws on private mode or quota errors.
 */
export function saveQuietHoursPrefs(
  prefs: QuietHoursPrefs,
  storage?: QuietHoursStorageAdapter
): QuietHoursPrefs {
  const normalized = normalizeQuietHoursPrefs(prefs);
  const target = storage ?? getDefaultStorage();
  if (!target) return normalized;
  try {
    target.setItem(QUIET_HOURS_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Best-effort persistence: caller keeps updated preferences in memory for this session.
  }
  return normalized;
}
