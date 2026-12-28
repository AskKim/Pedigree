/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { describe, expect, it } from 'vitest';
import {
  ALL_DASHBOARD_QUICK_ACTIONS,
  DASHBOARD_QUICK_ACTIONS_STORAGE_KEY,
  DEFAULT_QUICK_ACTION_IDS,
  loadDashboardQuickActionIds,
  resolveDashboardQuickActions,
  saveDashboardQuickActionIds,
  swapQuickActionSlot,
  type DashboardQuickActionId,
  type QuickActionStorageLike,
} from '../dashboardQuickActions';

function makeMemoryStorage(): QuickActionStorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

const ALL_IDS: readonly DashboardQuickActionId[] = ALL_DASHBOARD_QUICK_ACTIONS.map((a) => a.id);

describe('dashboardQuickActions', () => {
  it('uses defaults when saved data is empty or corrupt', () => {
    expect(resolveDashboardQuickActions([], ALL_IDS)).toEqual([...DEFAULT_QUICK_ACTION_IDS]);
    expect(resolveDashboardQuickActions(null, ALL_IDS)).toEqual([...DEFAULT_QUICK_ACTION_IDS]);
    expect(resolveDashboardQuickActions('bad', ALL_IDS)).toEqual([...DEFAULT_QUICK_ACTION_IDS]);
    expect(resolveDashboardQuickActions(['unknown', 'herd', 'herd', 42], ALL_IDS)).toEqual([
      'herd',
      'bench',
      'breeding',
      'tasks',
    ]);
  });

  it('backfills from enabled actions when saved actions are disabled and returns exact count when < 4', () => {
    const saved = ['bench', 'herd', 'breeding', 'tasks'];
    expect(resolveDashboardQuickActions(saved, ['pedigree', 'memo', 'reports', 'calendar'])).toEqual(
      ['pedigree', 'memo', 'reports', 'calendar']
    );
    expect(resolveDashboardQuickActions(saved, ['tasks', 'memo'])).toEqual(['tasks', 'memo']);
    expect(resolveDashboardQuickActions(saved, [])).toEqual([]);
  });

  it('swaps positions cleanly when selecting an action already in another slot', () => {
    const start: readonly DashboardQuickActionId[] = ['bench', 'herd', 'breeding', 'tasks'];
    expect(swapQuickActionSlot(start, 0, 'breeding')).toEqual([
      'breeding',
      'herd',
      'bench',
      'tasks',
    ]);
    expect(swapQuickActionSlot(start, 1, 'memo')).toEqual(['bench', 'memo', 'breeding', 'tasks']);
    expect(swapQuickActionSlot(start, 2, 'breeding')).toEqual(start);
    expect(swapQuickActionSlot(start, Number.NaN, 'memo')).toEqual(start);
    expect(swapQuickActionSlot(start, 1.5, 'memo')).toEqual(start);
    expect(swapQuickActionSlot(start, 0, 'invalid' as DashboardQuickActionId)).toEqual(start);
    expect(swapQuickActionSlot(start, -1, 'memo')).toEqual(start);
    expect(swapQuickActionSlot(start, 4, 'memo')).toEqual(start);
    expect(swapQuickActionSlot(start, 0, 'bogus' as DashboardQuickActionId)).toEqual(start);
  });

  it('handles storage roundtrip and throwing storage safely', () => {
    const storage = makeMemoryStorage();
    expect(saveDashboardQuickActionIds(['tasks', 'memo', 'tasks', 'calendar'], storage)).toBe(true);
    expect(JSON.parse(storage.map.get(DASHBOARD_QUICK_ACTIONS_STORAGE_KEY) ?? '[]')).toEqual([
      'tasks',
      'memo',
      'calendar',
    ]);
    expect(loadDashboardQuickActionIds(storage)).toEqual(['tasks', 'memo', 'calendar']);

    storage.setItem(DASHBOARD_QUICK_ACTIONS_STORAGE_KEY, '{corrupt');
    expect(loadDashboardQuickActionIds(storage)).toEqual([]);

    const throwing: QuickActionStorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadDashboardQuickActionIds(throwing)).toEqual([]);
    expect(saveDashboardQuickActionIds(['tasks'], throwing)).toBe(false);
  });
});
