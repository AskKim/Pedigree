/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import {
  createEmptySavedViewsStore,
  deletePresetView,
  loadSavedViews,
  MAX_SAVED_VIEW_NAME_LENGTH,
  MAX_SAVED_VIEWS_PER_SCOPE,
  persistSavedViews,
  resolveSavedViewsScope,
  saveLastView,
  upsertPresetView,
  type SavedViewsStorageAdapter,
} from '../savedViews';
import { sanitizePersistedHerdFilter } from '../../components/herd/useHerdFilterState';

function createMemoryStorage(initial: Record<string, string> = {}): SavedViewsStorageAdapter {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe('savedViews', () => {
  it('returns empty defaults for corrupt JSON, wrong version, or unreadable storage', () => {
    const key = 'test.savedViews.corrupt';
    expect(
      loadSavedViews(key, sanitizePersistedHerdFilter, createMemoryStorage({ [key]: '{bad json' }))
    ).toEqual(createEmptySavedViewsStore());

    expect(
      loadSavedViews(
        key,
        sanitizePersistedHerdFilter,
        createMemoryStorage({ [key]: JSON.stringify({ version: 99, lastByScope: {}, presetsByScope: {} }) })
      )
    ).toEqual(createEmptySavedViewsStore());

    const throwingStorage: SavedViewsStorageAdapter = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
    };
    expect(loadSavedViews(key, sanitizePersistedHerdFilter, throwingStorage)).toEqual(
      createEmptySavedViewsStore()
    );
  });

  it('sanitizes fields individually so one invalid field never drops the whole preset', () => {
    const key = 'test.savedViews.sanitize';
    const raw = {
      version: 1,
      lastByScope: {
        'real:rabbit': {
          statusFilter: 'BOGUS',
          filterKey: 'ForSale',
          sortBy: 'INVALID_SORT',
          carrierFilterMode: 'confirmed',
          carrierTraitQuery: '  dwarf\u0007  ',
          checkedIds: ['a1', 'a2'],
        },
      },
      presetsByScope: {
        'real:rabbit': [
          {
            id: 'p1',
            name: '  For Sale  ',
            createdAt: '2026-12-26T00:00:00.000Z',
            filter: {
              statusFilter: 'Cull',
              filterKey: 'REMOVED_TAB',
              sortBy: 'name',
              carrierFilterMode: 'BOGUS',
              carrierTraitQuery: 'max',
              query: '  blue  ',
              checkedIds: ['should-not-stick'],
            },
          },
        ],
      },
    };

    const loaded = loadSavedViews(
      key,
      (v) => sanitizePersistedHerdFilter(v, 'all', 'default'),
      createMemoryStorage({ [key]: JSON.stringify(raw) })
    );

    expect(loaded.lastByScope['real:rabbit']).toEqual({
      statusFilter: 'Active',
      filterKey: 'ForSale',
      sortBy: 'default',
      carrierFilterMode: 'confirmed',
      carrierTraitQuery: 'dwarf',
      missingPhotoOnly: false,
      pendingPedigreeOnly: false,
    });
    expect('checkedIds' in loaded.lastByScope['real:rabbit']).toBe(false);

    expect(loaded.presetsByScope['real:rabbit']).toHaveLength(1);
    expect(loaded.presetsByScope['real:rabbit'][0].name).toBe('For Sale');
    expect(loaded.presetsByScope['real:rabbit'][0].filter).toEqual({
      statusFilter: 'Cull',
      filterKey: 'all',
      sortBy: 'name',
      carrierFilterMode: 'all',
      carrierTraitQuery: 'max',
      missingPhotoOnly: false,
      pendingPedigreeOnly: false,
      query: 'blue',
    });
    expect('checkedIds' in loaded.presetsByScope['real:rabbit'][0].filter).toBe(false);
  });

  it('isolates species and sample herd namespaces cleanly', () => {
    const rabbitReal = resolveSavedViewsScope('Rabbit', false);
    const rabbitSample = resolveSavedViewsScope('Rabbit', true);
    const cavyReal = resolveSavedViewsScope('Cavy', false);

    expect(rabbitReal).toBe('real:rabbit');
    expect(rabbitSample).toBe('sample:rabbit');
    expect(cavyReal).toBe('real:cavy');
    expect(rabbitReal).not.toBe(rabbitSample);
    expect(rabbitReal).not.toBe(cavyReal);

    let store = createEmptySavedViewsStore<{ filterKey: string }>();
    store = saveLastView(store, rabbitReal, { filterKey: 'ForSale' });
    store = saveLastView(store, rabbitSample, { filterKey: 'Sample' });

    const r1 = upsertPresetView(store, rabbitReal, 'Real View', { filterKey: 'ForSale' });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;

    expect(r1.store.lastByScope[rabbitReal]).toEqual({ filterKey: 'ForSale' });
    expect(r1.store.lastByScope[rabbitSample]).toEqual({ filterKey: 'Sample' });
    expect(r1.store.presetsByScope[rabbitSample]).toBeUndefined();
    expect(r1.store.presetsByScope[cavyReal]).toBeUndefined();
  });

  it('handles upsert validation, 40-char trim, duplicate names, 12-cap, and delete', () => {
    let store = createEmptySavedViewsStore<{ filterKey: string }>();
    const blank = upsertPresetView(store, 'real:rabbit', '   ', { filterKey: 'all' });
    expect(blank.ok).toBe(false);

    const longName = 'A'.repeat(MAX_SAVED_VIEW_NAME_LENGTH + 15);
    const first = upsertPresetView(store, 'real:rabbit', longName, { filterKey: 'ForSale' });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.record.name.length).toBe(MAX_SAVED_VIEW_NAME_LENGTH);
    store = first.store;

    // Update by id
    const updated = upsertPresetView(
      store,
      'real:rabbit',
      'For Sale',
      { filterKey: 'ForSale' },
      first.record.id
    );
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.updated).toBe(true);
    expect(updated.record.name).toBe('For Sale');
    store = updated.store;

    // Duplicate name allowed and disambiguated by id
    const dup = upsertPresetView(store, 'real:rabbit', 'For Sale', { filterKey: 'Withdrawal' });
    expect(dup.ok).toBe(true);
    if (!dup.ok) return;
    expect(dup.record.id).not.toBe(first.record.id);
    store = dup.store;

    // Fill up to 12 cap
    while ((store.presetsByScope['real:rabbit']?.length ?? 0) < MAX_SAVED_VIEWS_PER_SCOPE) {
      const next = upsertPresetView(store, 'real:rabbit', `View ${store.presetsByScope['real:rabbit']?.length ?? 0}`, {
        filterKey: 'all',
      });
      expect(next.ok).toBe(true);
      if (!next.ok) return;
      store = next.store;
    }

    const overCap = upsertPresetView(store, 'real:rabbit', 'One Too Many', { filterKey: 'all' });
    expect(overCap.ok).toBe(false);
    if (!overCap.ok) {
      expect(overCap.reason).toBe('limit_reached');
      expect(overCap.message).toContain('12');
    }

    // Delete frees a slot
    const del = deletePresetView(store, 'real:rabbit', dup.record.id);
    expect(del.deleted?.id).toBe(dup.record.id);
    expect(del.store.presetsByScope['real:rabbit']).toHaveLength(MAX_SAVED_VIEWS_PER_SCOPE - 1);
  });

  it('keeps working in memory and warns once when storage quota is full', () => {
    const key = 'test.savedViews.quota';
    const fullStorage: SavedViewsStorageAdapter = {
      getItem: () => null,
      setItem: () => {
        const err = new Error('Quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      },
    };
    const store = saveLastView(createEmptySavedViewsStore<{ filterKey: string }>(), 'real:rabbit', {
      filterKey: 'ForSale',
    });

    const first = persistSavedViews(key, store, fullStorage);
    expect(first.ok).toBe(false);
    expect(first.quotaExceeded).toBe(true);
    expect(first.warning).toBeTruthy();

    const second = persistSavedViews(key, store, fullStorage);
    expect(second.ok).toBe(false);
    expect(second.warning).toBeUndefined();
  });

  it('ignores prototype-pollution scope keys and prunes empty scope arrays on delete', () => {
    const key = 'test.savedViews.proto';
    const crafted =
      '{"version":1,"lastByScope":{"__proto__":{"filterKey":"ForSale"},"constructor":{"filterKey":"ForSale"},"real:rabbit":{"filterKey":"ForSale"}},"presetsByScope":{"prototype":[{"id":"x","name":"Bad","filter":{}}],"real:rabbit":[{"id":"' +
      'i'.repeat(160) +
      '","name":"Keep","createdAt":"' +
      '2'.repeat(80) +
      '","filter":{"filterKey":"ForSale"}}]}}';

    const loaded = loadSavedViews(
      key,
      sanitizePersistedHerdFilter,
      createMemoryStorage({ [key]: crafted })
    );
    expect(Object.prototype.hasOwnProperty.call(loaded.lastByScope, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(loaded.lastByScope, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(loaded.presetsByScope, 'prototype')).toBe(false);
    expect(loaded.presetsByScope['real:rabbit']).toHaveLength(1);
    expect(loaded.presetsByScope['real:rabbit'][0].id.length).toBe(120);
    expect(loaded.presetsByScope['real:rabbit'][0].createdAt.length).toBe(48);

    const del = deletePresetView(loaded, 'real:rabbit', loaded.presetsByScope['real:rabbit'][0].id);
    expect(del.deleted?.name).toBe('Keep');
    expect('real:rabbit' in del.store.presetsByScope).toBe(false);
  });
});
