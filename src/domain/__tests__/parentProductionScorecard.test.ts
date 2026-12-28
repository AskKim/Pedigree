/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import type { BreedingRecord } from '../models';
import { computeParentScorecard } from '../parentProductionScorecard';

function makeBreeding(overrides: Partial<BreedingRecord> = {}): BreedingRecord {
  return {
    id: 'b-1',
    species: 'Rabbit',
    sireId: 'sire-1',
    damId: 'dam-1',
    sireName: 'Buck',
    damName: 'Doe',
    bredDateIso: '2026-01-01',
    expectedDueDateIso: '2026-02-01',
    actualBirthDateIso: '2026-02-01',
    projectedCoiPercent: 0,
    liveCount: 6,
    stillbornCount: 0,
    fosteredCount: 0,
    weanedCount: 5,
    offspringCreated: false,
    status: 'Weaned',
    notes: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('computeParentScorecard (WO-35)', () => {
  it('returns zeroed scorecard when animal has no confirmed litters', () => {
    const breedings: BreedingRecord[] = [
      makeBreeding({ id: 'p1', status: 'Planned', actualBirthDateIso: '', liveCount: 0, weanedCount: 0 }),
      makeBreeding({ id: 'p2', status: 'Bred', actualBirthDateIso: '', liveCount: 0, weanedCount: 0 }),
      makeBreeding({ id: 'p3', status: 'Palpated Positive', actualBirthDateIso: '', liveCount: 0, weanedCount: 0 }),
      makeBreeding({ id: 'p4', status: 'Missed', actualBirthDateIso: '2026-02-10', liveCount: 0, weanedCount: 0 }),
    ];
    const result = computeParentScorecard('dam-1', 'dam', breedings, '2026-03-01');
    expect(result.litterCount).toBe(0);
    expect(result.survivalPercent).toBeNull();
    expect(result.avgWeanCount).toBeNull();
    expect(result.lastLitterDateIso).toBeNull();
    expect(result.daysSinceLastLitter).toBeNull();
  });

  it('computes totals, survival %, best litter, avg weaned, and days since last litter', () => {
    const breedings: BreedingRecord[] = [
      makeBreeding({
        id: 'l1',
        actualBirthDateIso: '2026-01-10',
        liveCount: 6,
        stillbornCount: 1,
        weanedCount: 5,
        status: 'Weaned',
      }),
      makeBreeding({
        id: 'l2',
        actualBirthDateIso: '2026-02-20',
        liveCount: 4,
        stillbornCount: 0,
        weanedCount: 4,
        status: 'Born',
      }),
      makeBreeding({
        id: 'p1',
        actualBirthDateIso: '',
        liveCount: 0,
        weanedCount: 0,
        status: 'Bred',
      }),
    ];
    const result = computeParentScorecard('dam-1', 'dam', breedings, '2026-03-02');
    expect(result.litterCount).toBe(2);
    expect(result.totalLiveBorn).toBe(10);
    expect(result.totalStillborn).toBe(1);
    expect(result.totalWeaned).toBe(9);
    expect(result.survivalPercent).toBe(90);
    expect(result.bestLitterWeaned).toBe(5);
    expect(result.avgWeanCount).toBe(4.5);
    expect(result.lastLitterDateIso).toBe('2026-02-20');
    expect(result.daysSinceLastLitter).toBe(10);
  });

  it('returns null survivalPercent when liveBorn is 0 (no NaN)', () => {
    const breedings = [
      makeBreeding({ liveCount: 0, stillbornCount: 3, weanedCount: 0, status: 'Born' }),
    ];
    const result = computeParentScorecard('dam-1', 'dam', breedings, '2026-03-01');
    expect(result.litterCount).toBe(1);
    expect(result.totalStillborn).toBe(3);
    expect(result.survivalPercent).toBeNull();
    expect(result.avgWeanCount).toBeNull();
  });

  it('handles fostered kits where weaned exceeds live born safely', () => {
    const breedings = [
      makeBreeding({ liveCount: 4, weanedCount: 6, fosteredCount: 2, status: 'Weaned' }),
    ];
    const result = computeParentScorecard('dam-1', 'dam', breedings, '2026-03-01');
    expect(result.survivalPercent).toBe(150);
    expect(result.bestLitterWeaned).toBe(6);
  });

  it('isolates dam and sire roles strictly', () => {
    const breedings = [
      makeBreeding({ id: 'b1', damId: 'a1', sireId: 'other' }),
      makeBreeding({ id: 'b2', damId: 'other', sireId: 'a1', liveCount: 8, weanedCount: 7 }),
    ];
    const asDam = computeParentScorecard('a1', 'dam', breedings, '2026-03-01');
    const asSire = computeParentScorecard('a1', 'sire', breedings, '2026-03-01');
    expect(asDam.litterCount).toBe(1);
    expect(asDam.totalLiveBorn).toBe(6);
    expect(asSire.litterCount).toBe(1);
    expect(asSire.totalLiveBorn).toBe(8);
  });

  it('returns null daysSinceLastLitter for future or impossible dates', () => {
    const future = computeParentScorecard(
      'dam-1',
      'dam',
      [makeBreeding({ actualBirthDateIso: '2026-04-01' })],
      '2026-03-01'
    );
    expect(future.daysSinceLastLitter).toBeNull();

    const impossible = computeParentScorecard(
      'dam-1',
      'dam',
      [makeBreeding({ actualBirthDateIso: '2026-02-30' })],
      '2026-03-01'
    );
    expect(impossible.lastLitterDateIso).toBeNull();
    expect(impossible.daysSinceLastLitter).toBeNull();
  });

  it('excludes Planned pairings whose actualBirthDateIso is invalid or non-ISO', () => {
    const result = computeParentScorecard(
      'dam-1',
      'dam',
      [
        makeBreeding({ id: 'b-tbd', status: 'Planned', actualBirthDateIso: 'TBD' }),
        makeBreeding({ id: 'b-bad', status: 'Bred', actualBirthDateIso: '2026-02-30' }),
      ],
      '2026-03-01'
    );
    expect(result.litterCount).toBe(0);
  });
});
