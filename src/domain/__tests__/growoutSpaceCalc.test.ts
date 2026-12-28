import { describe, expect, it } from 'vitest';
import {
  calculateSplitSexGrowout,
  countOffspringDraftSexes,
} from '../growoutSpaceCalc';

describe('growoutSpaceCalc (WO-32)', () => {
  it('returns 0 pens for 0 offspring without NaN', () => {
    const result = calculateSplitSexGrowout({
      maleCount: 0,
      femaleCount: 0,
      unknownCount: 0,
      maxPerPen: 4,
    });
    expect(result.totalPens).toBe(0);
    expect(result.summaryText).toContain('0 growout pens needed');
  });

  it('keeps males and females in separate pens (5M + 1F at 4/pen = 3 pens)', () => {
    const result = calculateSplitSexGrowout({
      maleCount: 5,
      femaleCount: 1,
      unknownCount: 0,
      maxPerPen: 4,
    });
    expect(result.malePens).toBe(2);
    expect(result.femalePens).toBe(1);
    expect(result.unknownPens).toBe(0);
    expect(result.totalPens).toBe(3);
    expect(result.summaryText).toBe('5 males, 1 female → 3 pens (2M + 1F, max 4/pen)');
  });

  it('places unknown-sex offspring in separate pens', () => {
    const result = calculateSplitSexGrowout({
      maleCount: 2,
      femaleCount: 2,
      unknownCount: 3,
      maxPerPen: 4,
    });
    expect(result.malePens).toBe(1);
    expect(result.femalePens).toBe(1);
    expect(result.unknownPens).toBe(1);
    expect(result.totalPens).toBe(3);
  });

  it('falls back safely to 4 when maxPerPen is 0, negative, NaN, or Infinity', () => {
    for (const bad of [0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
      const result = calculateSplitSexGrowout({
        maleCount: 5,
        femaleCount: 0,
        unknownCount: 0,
        maxPerPen: bad,
      });
      expect(result.maxPerPen).toBe(4);
      expect(result.malePens).toBe(2);
    }
  });

  it('clamps negative, decimal, and NaN counts safely', () => {
    const result = calculateSplitSexGrowout({
      maleCount: -3,
      femaleCount: 2.9,
      unknownCount: Number.NaN,
      maxPerPen: 2.7,
    });
    expect(result.maleCount).toBe(0);
    expect(result.femaleCount).toBe(2);
    expect(result.unknownCount).toBe(0);
    expect(result.maxPerPen).toBe(2);
    expect(result.totalPens).toBe(1);
  });

  it('buckets unexpected sex values into unknownCount', () => {
    const counts = countOffspringDraftSexes([
      { sex: 'Male' },
      { sex: 'Female' },
      { sex: 'Unknown' },
      { sex: 'Other' },
      {},
      null,
    ]);
    expect(counts).toEqual({ maleCount: 1, femaleCount: 1, unknownCount: 4 });
  });

  it('uses species labels cleanly and falls back when custom labels are whitespace-only', () => {
    const rabbit = calculateSplitSexGrowout(
      { maleCount: 1, femaleCount: 2, unknownCount: 0, maxPerPen: 4 },
      {
        maleSingular: 'Buck',
        malePlural: 'Bucks',
        femaleSingular: 'Doe',
        femalePlural: 'Does',
        offspringPlural: 'Kits',
      }
    );
    expect(rabbit.summaryText).toBe('1 buck, 2 does → 2 pens (1M + 1F, max 4/pen)');

    const blankLabels = calculateSplitSexGrowout(
      { maleCount: 0, femaleCount: 0, unknownCount: 0, maxPerPen: 4 },
      { offspringPlural: '   ' }
    );
    expect(blankLabels.summaryText).toBe('0 offspring — 0 growout pens needed.');
  });
});
