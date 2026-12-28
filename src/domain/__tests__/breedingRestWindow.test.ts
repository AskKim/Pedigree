/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_REST_WINDOW_DAYS,
  evaluateDamRestStatus,
  loadRestWindowDays,
  REST_WINDOW_STORAGE_PREFIX,
  saveRestWindowDays,
} from '../breedingRestWindow';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe('WO-29 breedingRestWindow', () => {
  it('handles exact boundary day (minRestDays - 1 vs minRestDays)', () => {
    const breedings = [
      { damId: 'd1', actualBirthDateIso: '2026-12-07', status: 'Born' as const },
    ];
    expect(evaluateDamRestStatus('d1', breedings, '2026-12-27', 21)).toEqual({
      status: 'resting',
      daysSince: 20,
      daysRemaining: 1,
      lastDateIso: '2026-12-07',
    });
    expect(evaluateDamRestStatus('d1', breedings, '2026-12-28', 21)).toEqual({
      status: 'rested',
      daysSince: 21,
      daysRemaining: 0,
      lastDateIso: '2026-12-07',
    });
  });

  it('picks newest valid actualBirthDateIso out of order and ignores invalid/future/planned/missed', () => {
    const breedings = [
      { damId: 'd1', actualBirthDateIso: '2026-10-01', status: 'Weaned' as const },
      { damId: 'd1', actualBirthDateIso: '2026-12-20', status: 'Planned' as const },
      { damId: 'd1', actualBirthDateIso: '2026-12-22', status: 'Missed' as const },
      { damId: 'd1', actualBirthDateIso: '2027-01-05', status: 'Born' as const },
      { damId: 'd1', actualBirthDateIso: '2025-02-30', status: 'Born' as const },
      { damId: 'd1', actualBirthDateIso: '2026-12-10', status: 'Born' as const },
      { damId: 'other', actualBirthDateIso: '2026-12-26', status: 'Born' as const },
    ];
    expect(evaluateDamRestStatus('d1', breedings, '2026-12-27', 21)).toEqual({
      status: 'resting',
      daysSince: 17,
      daysRemaining: 4,
      lastDateIso: '2026-12-10',
    });
    expect(
      evaluateDamRestStatus(
        'd2',
        [{ damId: 'd2', actualBirthDateIso: '', status: 'Bred' as const }],
        '2026-12-27',
        21
      )
    ).toEqual({
      status: 'no-history',
      daysSince: null,
      daysRemaining: 0,
      lastDateIso: null,
    });
  });

  it('computes leap-year and DST spans cleanly in UTC', () => {
    // 2024-02-28 to 2024-03-01 is 2 days (leap year)
    expect(
      evaluateDamRestStatus(
        'd1',
        [{ damId: 'd1', actualBirthDateIso: '2024-02-28', status: 'Born' as const }],
        '2024-03-01',
        14
      ).daysSince
    ).toBe(2);
    // 2024-02-29 is valid leap day
    expect(
      evaluateDamRestStatus(
        'd1',
        [{ damId: 'd1', actualBirthDateIso: '2024-02-29', status: 'Born' as const }],
        '2024-03-14',
        14
      )
    ).toEqual({
      status: 'rested',
      daysSince: 14,
      daysRemaining: 0,
      lastDateIso: '2024-02-29',
    });
  });

  it('persists per species with normalized keys and safe corrupt-storage fallback', () => {
    const store = createMemoryStorage();
    expect(loadRestWindowDays('Rabbit', store)).toBe(DEFAULT_REST_WINDOW_DAYS);
    expect(saveRestWindowDays(' Rabbit ', 14, store)).toBe(true);
    expect(saveRestWindowDays('Goat', 30, store)).toBe(true);
    expect(loadRestWindowDays('rabbit', store)).toBe(14);
    expect(loadRestWindowDays('goat', store)).toBe(30);

    const corrupt = createMemoryStorage({
      [`${REST_WINDOW_STORAGE_PREFIX}rabbit`]: '{bad',
      [`${REST_WINDOW_STORAGE_PREFIX}goat`]: '14.5',
      [`${REST_WINDOW_STORAGE_PREFIX}sheep`]: '-3',
    });
    expect(loadRestWindowDays('Rabbit', corrupt)).toBe(DEFAULT_REST_WINDOW_DAYS);
    expect(loadRestWindowDays('Goat', corrupt)).toBe(DEFAULT_REST_WINDOW_DAYS);
    expect(loadRestWindowDays('Sheep', corrupt)).toBe(DEFAULT_REST_WINDOW_DAYS);

    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadRestWindowDays('Rabbit', throwing)).toBe(DEFAULT_REST_WINDOW_DAYS);
    expect(saveRestWindowDays('Rabbit', 14, throwing)).toBe(false);
  });

  it('excludes edited breeding id, handles same-day kindling, and rejects extreme rest windows', () => {
    const breedings = [
      { id: 'b-old', damId: 'd1', actualBirthDateIso: '2026-11-01', status: 'Weaned' as const },
      { id: 'b-edit', damId: 'd1', actualBirthDateIso: '2026-12-27', status: 'Born' as const },
    ];
    // Without excludeBreedingId: kindled today → 0d since, full 21d left
    expect(evaluateDamRestStatus('d1', breedings, '2026-12-27', 21)).toEqual({
      status: 'resting',
      daysSince: 0,
      daysRemaining: 21,
      lastDateIso: '2026-12-27',
    });
    // Excluding the record currently being edited falls back to prior litter
    expect(evaluateDamRestStatus('d1', breedings, '2026-12-27', 21, 'b-edit')).toEqual({
      status: 'rested',
      daysSince: 56,
      daysRemaining: 0,
      lastDateIso: '2026-11-01',
    });

    const store = createMemoryStorage({
      [`${REST_WINDOW_STORAGE_PREFIX}rabbit`]: '999999999',
    });
    expect(loadRestWindowDays('Rabbit', store)).toBe(DEFAULT_REST_WINDOW_DAYS);
    expect(saveRestWindowDays('Rabbit', 999999999, store)).toBe(false);
    expect(evaluateDamRestStatus('d1', breedings, 'not-a-date', 21).status).toBe('no-history');
  });
});
