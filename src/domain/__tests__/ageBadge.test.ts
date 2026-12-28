/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { formatBreederAgeBadge, resolveAnimalAgeBadge } from '../ageBadge';

describe('formatBreederAgeBadge', () => {
  it('returns null for missing, malformed, impossible, and future dates', () => {
    expect(formatBreederAgeBadge('', '2026-06-15')).toBeNull();
    expect(formatBreederAgeBadge(null, '2026-06-15')).toBeNull();
    expect(formatBreederAgeBadge(undefined, '2026-06-15')).toBeNull();
    expect(formatBreederAgeBadge('2026-6-15', '2026-06-15')).toBeNull();
    expect(formatBreederAgeBadge('2026-06-15T00:00:00Z', '2026-06-15')).toBeNull();
    expect(formatBreederAgeBadge('2026-02-29', '2026-06-15')).toBeNull();
    expect(formatBreederAgeBadge('2026-13-01', '2026-06-15')).toBeNull();
    expect(formatBreederAgeBadge('2026-04-31', '2026-06-15')).toBeNull();
    expect(formatBreederAgeBadge('2026-06-16', '2026-06-15')).toBeNull();
    expect(formatBreederAgeBadge('2026-06-01', 'not-a-date')).toBeNull();
    expect(formatBreederAgeBadge('2026-06-01', '2026-02-30')).toBeNull();
  });

  it('handles DOB today, singular/plural days, and the 27d/28d boundary', () => {
    expect(formatBreederAgeBadge('2026-06-15', '2026-06-15')).toEqual({
      shortLabel: '0d',
      spokenLabel: '0 days old',
    });
    expect(formatBreederAgeBadge('2026-06-14', '2026-06-15')).toEqual({
      shortLabel: '1d',
      spokenLabel: '1 day old',
    });
    expect(formatBreederAgeBadge('2026-06-01', '2026-06-15')).toEqual({
      shortLabel: '14d',
      spokenLabel: '14 days old',
    });
    expect(formatBreederAgeBadge('2026-05-19', '2026-06-15')).toEqual({
      shortLabel: '27d',
      spokenLabel: '27 days old',
    });
    expect(formatBreederAgeBadge('2026-05-18', '2026-06-15')).toEqual({
      shortLabel: '4w',
      spokenLabel: '4 weeks old',
    });
  });

  it('handles weeks through 182d and transitions to calendar months/years at 183d', () => {
    expect(formatBreederAgeBadge('2026-04-06', '2026-06-15')).toEqual({
      shortLabel: '10w',
      spokenLabel: '10 weeks old',
    });
    expect(formatBreederAgeBadge('2025-01-01', '2025-07-02')).toEqual({
      shortLabel: '26w',
      spokenLabel: '26 weeks old',
    });
    expect(formatBreederAgeBadge('2025-01-01', '2025-07-03')).toEqual({
      shortLabel: '6m',
      spokenLabel: '6 months old',
    });
    expect(formatBreederAgeBadge('2025-02-15', '2026-06-15')).toEqual({
      shortLabel: '1y 4m',
      spokenLabel: '1 year 4 months old',
    });
    expect(formatBreederAgeBadge('2025-06-15', '2026-06-15')).toEqual({
      shortLabel: '1y',
      spokenLabel: '1 year old',
    });
    expect(formatBreederAgeBadge('2023-05-15', '2026-06-15')).toEqual({
      shortLabel: '3y 1m',
      spokenLabel: '3 years 1 month old',
    });
  });

  it('stays immune to DST transitions and handles leap-day DOBs cleanly', () => {
    // Spring-forward DST window in North America (2026-03-08) must still count exact calendar days.
    expect(formatBreederAgeBadge('2026-03-07', '2026-03-09')).toEqual({
      shortLabel: '2d',
      spokenLabel: '2 days old',
    });
    // Fall-back DST window (2026-11-01)
    expect(formatBreederAgeBadge('2026-10-31', '2026-11-02')).toEqual({
      shortLabel: '2d',
      spokenLabel: '2 days old',
    });
    // Leap-day DOB
    expect(formatBreederAgeBadge('2024-02-29', '2025-02-28')).toEqual({
      shortLabel: '11m',
      spokenLabel: '11 months old',
    });
    expect(formatBreederAgeBadge('2024-02-29', '2025-03-01')).toEqual({
      shortLabel: '1y',
      spokenLabel: '1 year old',
    });
    expect(formatBreederAgeBadge('2024-02-29', '2028-02-29')).toEqual({
      shortLabel: '4y',
      spokenLabel: '4 years old',
    });
  });

  it('prefixes estimated DOB badges cleanly', () => {
    expect(formatBreederAgeBadge('2026-03-30', '2026-06-15', { estimated: true })).toEqual({
      shortLabel: '~11w',
      spokenLabel: 'about 11 weeks old',
    });
  });

  it('omits stageHint unless species thresholds are supplied', () => {
    const withoutThresholds = formatBreederAgeBadge('2026-06-01', '2026-06-15');
    expect(withoutThresholds).not.toBeNull();
    expect('stageHint' in withoutThresholds!).toBe(false);

    const thresholds = { nestboxMaxDays: 28, juniorMaxDays: 180, seniorMinYears: 3 };
    expect(formatBreederAgeBadge('2026-06-01', '2026-06-15', { speciesThresholds: thresholds })?.stageHint).toBe('nestbox');
    expect(formatBreederAgeBadge('2026-04-01', '2026-06-15', { speciesThresholds: thresholds })?.stageHint).toBe('junior');
    expect(formatBreederAgeBadge('2025-02-15', '2026-06-15', { speciesThresholds: thresholds })?.stageHint).toBe('adult');
    expect(formatBreederAgeBadge('2023-06-15', '2026-06-15', { speciesThresholds: thresholds })?.stageHint).toBe('senior');

    // Only nestboxMaxDays supplied: past nestbox must NOT guess junior or adult.
    const partial = formatBreederAgeBadge('2026-04-01', '2026-06-15', {
      speciesThresholds: { nestboxMaxDays: 28 },
    });
    expect(partial?.stageHint).toBeUndefined();
    expect('stageHint' in partial!).toBe(false);
  });
});

describe('resolveAnimalAgeBadge', () => {
  it('freezes deceased animals at deceasedDateIso and omits badge when death date is missing', () => {
    expect(
      resolveAnimalAgeBadge(
        { status: 'Deceased', birthDateIso: '2024-01-01', deceasedDateIso: '2024-06-15' },
        '2026-12-26'
      )
    ).toEqual({
      shortLabel: '23w',
      spokenLabel: '23 weeks old',
    });

    expect(
      resolveAnimalAgeBadge(
        { status: 'Deceased', birthDateIso: '2024-01-01', deceasedDateIso: '' },
        '2026-12-26'
      )
    ).toBeNull();
  });

  it('uses todayIso for living animals and returns null for deleted tombstones', () => {
    expect(
      resolveAnimalAgeBadge(
        { status: 'Active', birthDateIso: '2026-06-01' },
        '2026-06-15'
      )
    ).toEqual({
      shortLabel: '14d',
      spokenLabel: '14 days old',
    });

    expect(
      resolveAnimalAgeBadge(
        { status: 'Active', birthDateIso: '2025-01-01', deletedAtIso: '2026-06-01T00:00:00.000Z' },
        '2026-06-15'
      )
    ).toBeNull();

    // Corrupt deceasedDateIso before DOB or whitespace-only returns null safely
    expect(
      resolveAnimalAgeBadge(
        { status: 'Deceased', birthDateIso: '2025-06-15', deceasedDateIso: '2025-01-01' },
        '2026-06-15'
      )
    ).toBeNull();
    expect(
      resolveAnimalAgeBadge(
        { status: 'Deceased', birthDateIso: '2025-06-15', deceasedDateIso: '   ' },
        '2026-06-15'
      )
    ).toBeNull();

    // Years 0000-0099 must not silently wrap to 1900-1999 via Date.UTC
    expect(formatBreederAgeBadge('0050-01-01', '2026-06-15')).toBeNull();
  });
});
