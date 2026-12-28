/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Pure helpers for the 3-2-1 backup safety check card — vault check date,
 * downloaded file honesty message, and the keeper-logged USB/SD copy date.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * WO-30. Zero DOM/React imports. Strict `YYYY-MM-DD` validation and UTC calendar day math via
 * `parseIsoUtcMs` so DST and invalid dates never drift or lie.
 */

import { parseIsoUtcMs } from './models';

export const EXTERNAL_BACKUP_DATE_KEY = 'pedigree.externalBackupDate.v1';

export type BackupFreshness = 'recent' | 'aging' | 'overdue' | 'none';

export interface SafetyCheckRow {
  id: 'vault' | 'download' | 'external';
  label: string;
  dateIso: string | null;
  daysAgo: number | null;
  freshness: BackupFreshness;
  statusText: string;
}

const LEADING_YMD_REGEX = /^(\d{4}-\d{2}-\d{2})/;

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function resolveStorage(explicit?: StorageLike | null): StorageLike | null {
  if (explicit !== undefined) return explicit;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function extractValidDateIso(raw: string | null | undefined): { iso: string; utc: number } | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = LEADING_YMD_REGEX.exec(trimmed);
  if (!match) return null;
  const utc = parseIsoUtcMs(match[1]);
  if (utc === null) return null;
  return { iso: match[1], utc };
}

/** Classifies how fresh a backup date is in whole days: `<= 14` recent, `<= 30` aging, `> 30` overdue. */
export function classifyFreshness(daysAgo: number | null): BackupFreshness {
  if (daysAgo === null || !Number.isFinite(daysAgo)) return 'none';
  if (daysAgo <= 14) return 'recent';
  if (daysAgo <= 30) return 'aging';
  return 'overdue';
}

function formatFreshnessStatus(daysAgo: number, freshness: BackupFreshness): string {
  if (daysAgo === 0) return 'Saved today';
  const unit = daysAgo === 1 ? 'day' : 'days';
  if (freshness === 'aging') return `Due soon — ${daysAgo} ${unit} ago`;
  if (freshness === 'overdue') return `Overdue — ${daysAgo} ${unit} ago`;
  return `Saved ${daysAgo} ${unit} ago`;
}

function buildRow(
  id: SafetyCheckRow['id'],
  label: string,
  rawDate: string | null | undefined,
  todayUtc: number | null,
  emptyStatus: string
): SafetyCheckRow {
  const parsed = extractValidDateIso(rawDate);
  if (!parsed || todayUtc === null) {
    return {
      id,
      label,
      dateIso: null,
      daysAgo: null,
      freshness: 'none',
      statusText: emptyStatus,
    };
  }
  const rawDays = Math.round((todayUtc - parsed.utc) / 86_400_000);
  const daysAgo = rawDays < 0 ? 0 : rawDays;
  const freshness = classifyFreshness(daysAgo);
  return {
    id,
    label,
    dateIso: parsed.iso,
    daysAgo,
    freshness,
    statusText: formatFreshnessStatus(daysAgo, freshness),
  };
}

/** Builds the three honest 3-2-1 backup safety check rows without fabricating unverified dates. */
export function buildSafetyCheckSummary(input: {
  vaultLastIso?: string | null;
  downloadedLastIso?: string | null;
  externalCopyDateIso?: string | null;
  todayIso: string;
}): SafetyCheckRow[] {
  const todayParsed = extractValidDateIso(input.todayIso);
  const todayUtc = todayParsed?.utc ?? null;
  return [
    buildRow(
      'vault',
      'On this device (vault)',
      input.vaultLastIso,
      todayUtc,
      'Not checked yet'
    ),
    buildRow(
      'download',
      'Downloaded backup file',
      input.downloadedLastIso,
      todayUtc,
      'Check Downloads folder'
    ),
    buildRow(
      'external',
      'USB stick / SD card / 2nd device',
      input.externalCopyDateIso,
      todayUtc,
      'Not logged yet'
    ),
  ];
}

/** Reads the keeper-logged external copy date (`YYYY-MM-DD`) safely, or `null`. */
export function loadExternalBackupDate(storage?: StorageLike | null): string | null {
  const store = resolveStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(EXTERNAL_BACKUP_DATE_KEY);
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
    return parseIsoUtcMs(trimmed) === null ? null : trimmed;
  } catch {
    return null;
  }
}

/** Saves a strict valid `YYYY-MM-DD` external copy date. Returns `false` if invalid or blocked. */
export function saveExternalBackupDate(
  dateIso: string,
  storage?: StorageLike | null
): boolean {
  if (typeof dateIso !== 'string') return false;
  const trimmed = dateIso.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed) || parseIsoUtcMs(trimmed) === null) return false;
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    store.setItem(EXTERNAL_BACKUP_DATE_KEY, trimmed);
    return true;
  } catch {
    return false;
  }
}

/** Clears the keeper-logged external copy date safely. */
export function clearExternalBackupDate(storage?: StorageLike | null): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    store.removeItem(EXTERNAL_BACKUP_DATE_KEY);
    return true;
  } catch {
    return false;
  }
}
