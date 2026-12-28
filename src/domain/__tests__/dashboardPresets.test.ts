/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { describe, expect, it } from 'vitest';
import {
  computeHiddenBlocksForPreset,
  DASHBOARD_PRESET_STORAGE_KEY_PREFIX,
  formatDashboardPresetCaption,
  loadDashboardHiddenBlocks,
  moveVisibleDashboardBlockInOrder,
  resolveActiveDashboardPreset,
  resolveVisibleDashboardBlocks,
  saveDashboardHiddenBlocks,
  type DashboardPresetStorageLike,
} from '../dashboardPresets';
import type { SpeciesHubBlockId } from '../models/primitives';

function makeMemoryStorage(): DashboardPresetStorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

const ALL_BLOCKS: readonly SpeciesHubBlockId[] = ['breedings', 'tasks', 'cages', 'feed', 'shows'];

describe('dashboardPresets', () => {
  it('computes hidden blocks per preset without ever hiding tasks', () => {
    expect(computeHiddenBlocksForPreset('daily-chores', ALL_BLOCKS)).toEqual(['shows']);
    expect(computeHiddenBlocksForPreset('show-season', ALL_BLOCKS)).toEqual(['cages', 'feed']);
    expect(computeHiddenBlocksForPreset('minimal', ALL_BLOCKS)).toEqual([
      'breedings',
      'cages',
      'feed',
      'shows',
    ]);
  });

  it('preserves user block order inside the visible subset and never returns blank', () => {
    const customOrder: readonly SpeciesHubBlockId[] = ['shows', 'cages', 'tasks', 'breedings'];
    expect(resolveVisibleDashboardBlocks(customOrder, new Set(['cages']))).toEqual([
      'shows',
      'tasks',
      'breedings',
    ]);

    // Attempting to hide every enabled block still keeps tasks visible.
    expect(resolveVisibleDashboardBlocks(customOrder, new Set(customOrder))).toEqual(['tasks']);

    // If tasks is absent, falls back to first enabled block.
    expect(resolveVisibleDashboardBlocks(['shows', 'cages'], new Set(['shows', 'cages']))).toEqual([
      'shows',
    ]);
  });

  it('resolves active preset strictly against enabled blocks with deterministic tie-breaking', () => {
    // Only tasks + breedings enabled (shows, feed, cages disabled)
    const reduced: readonly SpeciesHubBlockId[] = ['tasks', 'breedings'];
    expect(resolveActiveDashboardPreset(['tasks', 'breedings'], reduced)).toBe('show-season');
    expect(resolveActiveDashboardPreset(['tasks'], reduced)).toBe('minimal');

    // Only tasks enabled -> tie-break favors 'minimal'.
    expect(resolveActiveDashboardPreset(['tasks'], ['tasks'])).toBe('minimal');

    // Custom subset
    expect(resolveActiveDashboardPreset(['tasks', 'cages'], ALL_BLOCKS)).toBe('custom');
  });

  it('omits disabled module names from all captions', () => {
    const reduced: readonly SpeciesHubBlockId[] = ['tasks', 'breedings'];
    for (const presetId of ['daily-chores', 'show-season', 'minimal'] as const) {
      const caption = formatDashboardPresetCaption(presetId, reduced).toLowerCase();
      expect(caption).not.toContain('shows');
      expect(caption).not.toContain('feed');
      expect(caption).not.toContain('cages');
    }
    expect(formatDashboardPresetCaption('minimal', reduced)).toBe('Tasks only');
    expect(formatDashboardPresetCaption('show-season', reduced)).toBe('Tasks + Breedings');
  });

  it('saves/loads per species key and safely handles corrupt JSON or throwing storage', () => {
    const storage = makeMemoryStorage();
    expect(saveDashboardHiddenBlocks('  Rabbit  ', ['shows', 'shows', 'feed'], storage)).toBe(true);
    expect(storage.map.has(`${DASHBOARD_PRESET_STORAGE_KEY_PREFIX}rabbit`)).toBe(true);
    expect(loadDashboardHiddenBlocks('rabbit', storage)).toEqual(['shows', 'feed']);
    expect(loadDashboardHiddenBlocks('cavy', storage)).toEqual([]);

    // Corrupt JSON and invalid IDs
    storage.setItem(`${DASHBOARD_PRESET_STORAGE_KEY_PREFIX}rabbit`, '{bad-json');
    expect(loadDashboardHiddenBlocks('rabbit', storage)).toEqual([]);

    storage.setItem(
      `${DASHBOARD_PRESET_STORAGE_KEY_PREFIX}rabbit`,
      JSON.stringify(['shows', 'bogus', 123, null, 'shows'])
    );
    expect(loadDashboardHiddenBlocks('rabbit', storage)).toEqual(['shows']);

    const throwingStorage: DashboardPresetStorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadDashboardHiddenBlocks('rabbit', throwingStorage)).toEqual([]);
    expect(saveDashboardHiddenBlocks('rabbit', ['shows'], throwingStorage)).toBe(false);
  });

  it('moves visible blocks past adjacent visible neighbors without disturbing hidden blocks', () => {
    const full: readonly SpeciesHubBlockId[] = ['tasks', 'breedings', 'cages', 'feed', 'shows'];
    const visible: readonly SpeciesHubBlockId[] = ['tasks', 'breedings', 'shows'];
    expect(moveVisibleDashboardBlockInOrder(full, visible, 'shows', 'up')).toEqual([
      'tasks',
      'shows',
      'breedings',
      'cages',
      'feed',
    ]);
    expect(moveVisibleDashboardBlockInOrder(full, visible, 'breedings', 'down')).toEqual([
      'tasks',
      'cages',
      'feed',
      'shows',
      'breedings',
    ]);
    expect(moveVisibleDashboardBlockInOrder(full, visible, 'shows', 'top')).toEqual([
      'shows',
      'tasks',
      'breedings',
      'cages',
      'feed',
    ]);
    expect(moveVisibleDashboardBlockInOrder(full, visible, 'tasks', 'up')).toBeNull();
    expect(moveVisibleDashboardBlockInOrder(full, visible, 'shows', 'down')).toBeNull();
  });
});
