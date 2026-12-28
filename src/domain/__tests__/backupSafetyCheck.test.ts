/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import {
  buildSafetyCheckSummary,
  classifyFreshness,
  clearExternalBackupDate,
  EXTERNAL_BACKUP_DATE_KEY,
  loadExternalBackupDate,
  saveExternalBackupDate,
} from '../backupSafetyCheck';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
}

describe('WO-30 backupSafetyCheck', () => {
  it('classifies exact 14 / 15 / 30 / 31 freshness boundaries', () => {
    expect(classifyFreshness(null)).toBe('none');
    expect(classifyFreshness(0)).toBe('recent');
    expect(classifyFreshness(14)).toBe('recent');
    expect(classifyFreshness(15)).toBe('aging');
    expect(classifyFreshness(30)).toBe('aging');
    expect(classifyFreshness(31)).toBe('overdue');
  });

  it('builds honest rows without faking downloads, clamps future dates, and rejects invalid dates', () => {
    const rows = buildSafetyCheckSummary({
      vaultLastIso: '2026-12-24T12:00:00Z',
      downloadedLastIso: null,
      externalCopyDateIso: '2025-02-30',
      todayIso: '2026-12-27',
    });
    expect(rows[0]).toMatchObject({
      id: 'vault',
      dateIso: '2026-12-24',
      daysAgo: 3,
      freshness: 'recent',
      statusText: 'Saved 3 days ago',
    });
    expect(rows[1]).toMatchObject({
      id: 'download',
      dateIso: null,
      daysAgo: null,
      freshness: 'none',
      statusText: 'Check Downloads folder',
    });
    expect(rows[2]).toMatchObject({
      id: 'external',
      dateIso: null,
      daysAgo: null,
      freshness: 'none',
      statusText: 'Not logged yet',
    });

    // Future clock-skew date clamps to 0 days / recent
    const skewed = buildSafetyCheckSummary({
      vaultLastIso: '2026-12-30',
      externalCopyDateIso: '2026-11-26',
      todayIso: '2026-12-27',
    });
    expect(skewed[0]).toMatchObject({
      daysAgo: 0,
      freshness: 'recent',
      statusText: 'Saved today',
    });
    expect(skewed[2]).toMatchObject({
      daysAgo: 31,
      freshness: 'overdue',
      statusText: 'Overdue — 31 days ago',
    });
  });

  it('saves/loads/clears external date safely and survives throwing or corrupt storage', () => {
    const store = createMemoryStorage();
    expect(loadExternalBackupDate(store)).toBeNull();
    expect(saveExternalBackupDate('2025-02-30', store)).toBe(false);
    expect(saveExternalBackupDate(null as unknown as string, store)).toBe(false);
    expect(saveExternalBackupDate('2026-12-27', store)).toBe(true);
    expect(loadExternalBackupDate(store)).toBe('2026-12-27');
    expect(clearExternalBackupDate(store)).toBe(true);
    expect(loadExternalBackupDate(store)).toBeNull();

    const corrupt = createMemoryStorage({ [EXTERNAL_BACKUP_DATE_KEY]: 'not-a-date' });
    expect(loadExternalBackupDate(corrupt)).toBeNull();

    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadExternalBackupDate(throwing)).toBeNull();
    expect(saveExternalBackupDate('2026-12-27', throwing)).toBe(false);
    expect(clearExternalBackupDate(throwing)).toBe(false);
  });
});
