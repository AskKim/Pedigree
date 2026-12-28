import { describe, expect, it } from 'vitest';
import {
  buildMonthlyNestboxPlan,
  loadAvailableNestboxes,
  saveAvailableNestboxes,
  type StorageLike,
} from '../nestboxPlanner';

function createMemoryStorage(): StorageLike {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

describe('nestboxPlanner (WO-34)', () => {
  it('excludes Born, Weaned, and Missed breedings and counts active statuses', () => {
    const plan = buildMonthlyNestboxPlan(
      [
        { status: 'Planned', expectedDueDateIso: '2026-03-02' },
        { status: 'Bred', expectedDueDateIso: '2026-03-09' },
        { status: 'Palpated Positive', expectedDueDateIso: '2026-03-10' },
        { status: 'Born', expectedDueDateIso: '2026-03-10' },
        { status: 'Weaned', expectedDueDateIso: '2026-03-10' },
        { status: 'Missed', expectedDueDateIso: '2026-03-10' },
      ],
      '2026-03',
      1
    );
    expect(plan.totalDue).toBe(3);
    expect(plan.weeks[0]?.count).toBe(1);
    expect(plan.weeks[0]?.isShort).toBe(false);
    expect(plan.weeks[1]?.count).toBe(2);
    expect(plan.weeks[1]?.isShort).toBe(true);
    expect(plan.weeks[1]?.shortBy).toBe(1);
  });

  it('handles Feb non-leap (4 weeks) vs leap year (5 weeks with day 29)', () => {
    const nonLeap = buildMonthlyNestboxPlan([], '2025-02', null);
    expect(nonLeap.weeks).toHaveLength(4);

    const leap = buildMonthlyNestboxPlan(
      [{ status: 'Bred', expectedDueDateIso: '2024-02-29' }],
      '2024-02',
      null
    );
    expect(leap.weeks).toHaveLength(5);
    expect(leap.weeks[4]?.dayRange).toBe('29');
    expect(leap.weeks[4]?.count).toBe(1);
  });

  it('ignores impossible dates and wrong months', () => {
    const plan = buildMonthlyNestboxPlan(
      [
        { status: 'Bred', expectedDueDateIso: '2025-02-30' },
        { status: 'Bred', expectedDueDateIso: '2025-03-01' },
      ],
      '2025-02',
      0
    );
    expect(plan.totalDue).toBe(0);
  });

  it('treats unset null differently from explicit 0 available nestboxes', () => {
    const rows = [{ status: 'Bred' as const, expectedDueDateIso: '2026-04-03' }];
    const unset = buildMonthlyNestboxPlan(rows, '2026-04', null);
    expect(unset.weeks[0]?.isShort).toBe(false);

    const zero = buildMonthlyNestboxPlan(rows, '2026-04', 0);
    expect(zero.weeks[0]?.isShort).toBe(true);
    expect(zero.weeks[0]?.shortBy).toBe(1);
  });

  it('persists, clears, and guards corrupt storage safely', () => {
    const storage = createMemoryStorage();
    expect(loadAvailableNestboxes('Rabbit', storage)).toBeNull();
    expect(saveAvailableNestboxes('Rabbit', 3, storage)).toBe(true);
    expect(loadAvailableNestboxes('Rabbit', storage)).toBe(3);
    expect(saveAvailableNestboxes('Rabbit', null, storage)).toBe(true);
    expect(loadAvailableNestboxes('Rabbit', storage)).toBeNull();

    storage.setItem('pedigree.availableNestboxes.v1.rabbit', '-5');
    expect(loadAvailableNestboxes('Rabbit', storage)).toBeNull();
    storage.setItem('pedigree.availableNestboxes.v1.rabbit', 'not-a-number');
    expect(loadAvailableNestboxes('Rabbit', storage)).toBeNull();
    storage.setItem('pedigree.availableNestboxes.v1.rabbit', '-0');
    expect(Object.is(loadAvailableNestboxes('Rabbit', storage), 0)).toBe(true);
  });
});
