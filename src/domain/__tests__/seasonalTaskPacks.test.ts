import { describe, expect, it } from 'vitest';
import {
  SEASONAL_TASK_PACKS,
  planSeasonalPackTasks,
} from '../seasonalTaskPacks';

const VALID_CATEGORIES = new Set([
  'Care',
  'Palpation',
  'Nestbox',
  'Birth Check',
  'Weaning',
  'Rebreed',
  'Health',
]);
const VALID_PRIORITIES = new Set(['High', 'Normal', 'Low']);

describe('seasonalTaskPacks (WO-31)', () => {
  it('defines 4 packs with 5-7 valid items each', () => {
    expect(SEASONAL_TASK_PACKS).toHaveLength(4);
    for (const pack of SEASONAL_TASK_PACKS) {
      expect(pack.items.length).toBeGreaterThanOrEqual(5);
      expect(pack.items.length).toBeLessThanOrEqual(7);
      for (const item of pack.items) {
        expect(item.title.trim().length).toBeGreaterThan(0);
        expect(VALID_CATEGORIES.has(item.category)).toBe(true);
        expect(VALID_PRIORITIES.has(item.priority)).toBe(true);
      }
    }
  });

  it('skips incomplete duplicate titles ignoring case and extra whitespace within same species', () => {
    const plan = planSeasonalPackTasks(
      'winter-freeze',
      [
        {
          title: '  check   WATERERS and heated bowls ',
          species: 'Rabbit',
          completed: false,
        },
      ],
      'rabbit',
      '2026-12-30'
    );
    expect(plan.skippedTitles).toContain('Check waterers and heated bowls');
    expect(
      plan.toCreate.some((item) => item.title === 'Check waterers and heated bowls')
    ).toBe(false);
  });

  it('does not block re-adding when matching task is completed or in another species', () => {
    const plan = planSeasonalPackTasks(
      'winter-freeze',
      [
        { title: 'Check waterers and heated bowls', species: 'Rabbit', completed: true },
        { title: 'Block north drafts and check tarps', species: 'Cavy', completed: false },
      ],
      'Rabbit',
      '2026-12-30'
    );
    expect(plan.skippedTitles).toEqual([]);
    expect(plan.toCreate).toHaveLength(6);
  });

  it('computes dueDateIso across year/month boundaries with strict Date.UTC math', () => {
    const plan = planSeasonalPackTasks('winter-freeze', [], 'Rabbit', '2026-12-30');
    const byOffset2 = plan.toCreate.find((t) => t.title === 'Stock extra dry straw bedding');
    const byOffset5 = plan.toCreate.find((t) => t.title === 'Review winter kindling nestbox liners');
    expect(byOffset2?.dueDateIso).toBe('2027-01-01');
    expect(byOffset5?.dueDateIso).toBe('2027-01-04');
  });

  it('falls back to empty dueDateIso on invalid todayIso and survives non-string fields', () => {
    const plan = planSeasonalPackTasks('winter-freeze', [], 'Rabbit', '2025-02-30');
    expect(plan.toCreate.every((t) => t.dueDateIso === '')).toBe(true);

    const safePlan = planSeasonalPackTasks(
      'winter-freeze',
      [{ title: null as unknown as string, species: 'Rabbit', completed: false }],
      'Rabbit',
      undefined as unknown as string
    );
    expect(safePlan.toCreate.length).toBe(6);
    expect(safePlan.toCreate.every((t) => t.dueDateIso === '')).toBe(true);
  });

  it('survives malformed runtime inputs without throwing', () => {
    const plan = planSeasonalPackTasks(
      'winter-freeze',
      [{ title: null as unknown as string, species: 'Rabbit', completed: false }],
      'Rabbit',
      null as unknown as string
    );
    expect(plan.toCreate).toHaveLength(6);
    expect(plan.toCreate.every((t) => t.dueDateIso === '')).toBe(true);
  });
});
