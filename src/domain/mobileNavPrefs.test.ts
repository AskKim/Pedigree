/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MOBILE_PINNED_SLOTS,
  loadMobileNavSlots,
  MOBILE_NAV_SLOTS_STORAGE_KEY,
  resolveMobileNavLayout,
  saveMobileNavSlots,
  swapMobileNavSlot,
} from './mobileNavPrefs';

describe('mobileNavPrefs (WO-46)', () => {
  it('backfills when all 4 saved slots are disabled and excludes disabled routes', () => {
    const enabled = ['home', 'tasks', 'calendar', 'reports', 'settings'];
    const saved = ['dashboard', 'herd', 'breeding', 'pedigree'];
    const { pinnedSlots, moreRoutes } = resolveMobileNavLayout(saved, enabled);

    expect(pinnedSlots).toEqual(['home', 'tasks', 'calendar', 'reports']);
    expect(moreRoutes).toEqual(['settings']);
    expect([...pinnedSlots, ...moreRoutes].sort()).toEqual([...enabled].sort());
  });

  it('handles fewer than 4 enabled routes and 0 enabled routes without blank tracks', () => {
    expect(resolveMobileNavLayout(DEFAULT_MOBILE_PINNED_SLOTS, ['herd', 'settings'])).toEqual({
      pinnedSlots: ['herd', 'settings'],
      moreRoutes: [],
    });
    expect(resolveMobileNavLayout(DEFAULT_MOBILE_PINNED_SLOTS, [])).toEqual({
      pinnedSlots: [],
      moreRoutes: [],
    });
  });

  it('ignores corrupt saved data, duplicates, and unknown IDs', () => {
    const enabled = ['home', 'dashboard', 'herd', 'breeding', 'pedigree', 'reports'];
    const { pinnedSlots, moreRoutes } = resolveMobileNavLayout(
      ['unknown', 'herd', 'herd', 42, null, 'reports'],
      enabled
    );
    expect(pinnedSlots).toEqual(['herd', 'reports', 'dashboard', 'breeding']);
    expect(moreRoutes).toEqual(['home', 'pedigree']);

    const nonArray = resolveMobileNavLayout({ bad: true }, enabled);
    expect(nonArray.pinnedSlots).toEqual(['dashboard', 'herd', 'breeding', 'pedigree']);
    expect(nonArray.moreRoutes).toEqual(['home', 'reports']);
  });

  it('swaps cleanly when nextRouteId is already pinned and preserves copy for out-of-bounds index', () => {
    const base = ['dashboard', 'herd', 'breeding', 'pedigree'];
    expect(swapMobileNavSlot(base, 1, 'pedigree')).toEqual([
      'dashboard',
      'pedigree',
      'breeding',
      'herd',
    ]);
    expect(swapMobileNavSlot(base, 2, 'tasks')).toEqual([
      'dashboard',
      'herd',
      'tasks',
      'pedigree',
    ]);
    expect(swapMobileNavSlot(base, -1, 'tasks')).toEqual(base);
    expect(swapMobileNavSlot(base, 9, 'tasks')).toEqual(base);
  });

  it('handles throwing and corrupt storage safely', () => {
    const throwingStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadMobileNavSlots(throwingStorage)).toBeNull();
    expect(saveMobileNavSlots(['herd'], throwingStorage)).toBe(false);

    const store = new Map<string, string>();
    const okStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
    expect(saveMobileNavSlots(['herd', 'tasks'], okStorage)).toBe(true);
    expect(loadMobileNavSlots(okStorage)).toEqual(['herd', 'tasks']);

    store.set(MOBILE_NAV_SLOTS_STORAGE_KEY, '{not-json');
    expect(loadMobileNavSlots(okStorage)).toBeNull();
  });
});
