/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import {
  COLD_STORE_TAGS_STORAGE_KEY,
  MAX_COLD_STORE_PEEK_ROWS,
  MAX_COLD_STORE_TAG_LENGTH,
  filterColdStorePreviewAnimals,
  loadColdStoreTags,
  parseColdStoreTagMap,
  sanitizeColdStoreTag,
  saveColdStoreTag,
} from '../coldStorePeek';

function createMemoryStorage(initial?: Record<string, string>) {
  const data = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    dump: () => data,
  };
}

describe('coldStorePeek (WO-41)', () => {
  it('sanitizes control chars, trims whitespace, and enforces max length', () => {
    expect(sanitizeColdStoreTag(null)).toBe('');
    expect(sanitizeColdStoreTag('  2025\u0000\nLine\u007f  ')).toBe('2025Line');
    expect(sanitizeColdStoreTag('x'.repeat(MAX_COLD_STORE_TAG_LENGTH + 15))).toHaveLength(
      MAX_COLD_STORE_TAG_LENGTH
    );
  });

  it('rejects corrupt JSON, arrays, primitives, and prototype pollution keys', () => {
    expect(Object.keys(parseColdStoreTagMap(null))).toEqual([]);
    expect(Object.keys(parseColdStoreTagMap('{broken'))).toEqual([]);
    expect(Object.keys(parseColdStoreTagMap('["a"]'))).toEqual([]);
    expect(Object.keys(parseColdStoreTagMap('"str"'))).toEqual([]);

    const parsed = parseColdStoreTagMap(
      '{"__proto__":"evil","constructor":"evil","prototype":"evil","k1":"  Keep me  "," ":"drop","k2":"   "}'
    );
    expect(Object.getPrototypeOf(parsed)).toBeNull();
    expect(parsed['k1']).toBe('Keep me');
    expect('__proto__' in parsed).toBe(false);
    expect('constructor' in parsed).toBe(false);
    expect('prototype' in parsed).toBe(false);
    expect(Object.keys(parsed)).toEqual(['k1']);
  });

  it('saves, clears whitespace-only tags, and survives throwing storage', () => {
    const store = createMemoryStorage();
    const saved = saveColdStoreTag('cold-1', 'Foundation Line', store);
    expect(saved.ok).toBe(true);
    expect(loadColdStoreTags(store)['cold-1']).toBe('Foundation Line');

    const cleared = saveColdStoreTag('cold-1', '   \u0000  ', store);
    expect(cleared.ok).toBe(true);
    expect(cleared.tags['cold-1']).toBeUndefined();
    expect(loadColdStoreTags(store)['cold-1']).toBeUndefined();

    const throwingStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(Object.keys(loadColdStoreTags(throwingStore))).toEqual([]);
    expect(saveColdStoreTag('cold-1', 'Note', throwingStore).ok).toBe(false);
    expect(COLD_STORE_TAGS_STORAGE_KEY).toBe('pedigree.coldStoreTags.v1');
  });

  it('matches regex metacharacters literally and caps rows at 50', () => {
    const animals = [
      { name: 'Alpha (a+b)[1]*', tattoo: 'A-1', species: 'Rabbit', breed: 'Lop', variety: 'Black' },
      ...Array.from({ length: 55 }, (_, i) => ({
        name: `Rabbit ${i}`,
        tattoo: `R-${i}`,
        species: 'Rabbit',
        breed: 'Rex',
        variety: 'Castor',
      })),
    ];

    const literal = filterColdStorePreviewAnimals(animals, '(a+b)[1]*');
    expect(literal.totalMatches).toBe(1);
    expect(literal.items[0]?.tattoo).toBe('A-1');
    expect(literal.hiddenCount).toBe(0);

    const capped = filterColdStorePreviewAnimals(animals, 'rabbit');
    expect(capped.totalMatches).toBe(56);
    expect(capped.items).toHaveLength(MAX_COLD_STORE_PEEK_ROWS);
    expect(capped.hiddenCount).toBe(6);
  });

  it('survives non-string fields inside corrupt or legacy bundle records', () => {
    const dirty = [
      { name: 42 as unknown as string, tattoo: null as unknown as string, species: 'Rabbit' },
      { name: 'Safe Bunny', tattoo: 'SB-1', species: 'Rabbit' },
    ];
    const res = filterColdStorePreviewAnimals(dirty, 'safe');
    expect(res.totalMatches).toBe(1);
    expect(res.items[0]?.tattoo).toBe('SB-1');
  });
});
