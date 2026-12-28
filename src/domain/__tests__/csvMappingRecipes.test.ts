/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import {
  applyMappingRecipe,
  CSV_MAPPING_RECIPES_STORAGE_KEY,
  deleteMappingRecipe,
  loadMappingRecipes,
  MAX_CSV_MAPPING_RECIPES,
  upsertMappingRecipe,
} from '../importers/csvMappingRecipes';
import type { CsvColumnMappingSelection } from '../importers/importerTypes';

function memoryStorage(initial?: Record<string, string>) {
  const data = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe('csvMappingRecipes (WO-37)', () => {
  it('handles corrupt JSON, non-arrays, prototype keys, and throwing storage safely', () => {
    expect(loadMappingRecipes(memoryStorage({ [CSV_MAPPING_RECIPES_STORAGE_KEY]: '{broken' }))).toEqual([]);
    expect(loadMappingRecipes(memoryStorage({ [CSV_MAPPING_RECIPES_STORAGE_KEY]: '{"not":"array"}' }))).toEqual([]);

    const evilJson =
      '[{"id":"r1","name":"Safe","savedAt":"2026-01-01","mapping":{"__proto__":"name","constructor":"breed","Ear Tag":"tattoo","Bad":"not_a_real_field"}}]';
    const loaded = loadMappingRecipes(memoryStorage({ [CSV_MAPPING_RECIPES_STORAGE_KEY]: evilJson }));
    expect(loaded).toHaveLength(1);
    expect(loaded[0].mapping).toEqual({ 'Ear Tag': 'tattoo' });

    const throwingStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadMappingRecipes(throwingStorage)).toEqual([]);
  });

  it('rejects blank names and empty mappings', () => {
    const blank = upsertMappingRecipe([], '   ', { Tag: 'tattoo' }, '2026-01-01');
    expect(blank.ok).toBe(false);

    const emptyMap = upsertMappingRecipe([], 'My Sheet', {}, '2026-01-01');
    expect(emptyMap.ok).toBe(false);
  });

  it('enforces 15-recipe cap while still allowing updates to an existing name', () => {
    let recipes = [] as ReturnType<typeof loadMappingRecipes>;
    for (let i = 1; i <= MAX_CSV_MAPPING_RECIPES; i += 1) {
      const res = upsertMappingRecipe(recipes, `Recipe ${i}`, { Tag: 'tattoo' }, '2026-01-01');
      expect(res.ok).toBe(true);
      if (res.ok) recipes = res.recipes;
    }
    const sixteenth = upsertMappingRecipe(recipes, 'Recipe 16', { Tag: 'tattoo' }, '2026-01-02');
    expect(sixteenth.ok).toBe(false);

    const updateExisting = upsertMappingRecipe(
      recipes,
      'recipe 1',
      { Tag: 'registrationNumber' },
      '2026-01-03'
    );
    expect(updateExisting.ok).toBe(true);
    if (updateExisting.ok) {
      expect(updateExisting.updated).toBe(true);
      expect(updateExisting.recipes).toHaveLength(MAX_CSV_MAPPING_RECIPES);
      expect(updateExisting.recipe.mapping).toEqual({ Tag: 'registrationNumber' });
    }
  });

  it('applies only matching headers and reports skipped headers honestly', () => {
    const mapping: Record<string, CsvColumnMappingSelection> = {
      'Ear Tag': 'tattoo',
      'Rabbit Name': 'name',
      'Skip Me': '__ignore__',
      'Old Col 1': 'notes',
      'Old Col 2': 'variety',
    };
    const res = upsertMappingRecipe(
      [],
      'Show Sheet',
      { 'file.csv::Ear Tag': 'tattoo', 'Rabbit Name': 'name', 'Skip Me': '__ignore__', 'Old Col 1': 'notes', 'Old Col 2': 'variety' },
      '2026-01-01',
      { entryPaths: ['file.csv'] }
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.recipe.mapping).toEqual(mapping);

    const applied = applyMappingRecipe(res.recipe, ['Ear Tag', ' Rabbit Name ', 'Skip Me', 'Other']);
    expect(applied.matchedCount).toBe(3);
    expect(applied.skippedHeaders).toEqual(['Old Col 1', 'Old Col 2']);
    expect(applied.nextMapping).toEqual({
      'Ear Tag': 'tattoo',
      ' Rabbit Name ': 'name',
      'Skip Me': '__ignore__',
    });

    expect(deleteMappingRecipe(res.recipes, res.recipe.id)).toEqual([]);
  });

  it('prevents ID collisions after deletions, strips control chars, and deduplicates trimmed header aliases and stored duplicates', () => {
    const r1 = upsertMappingRecipe([], 'Sheet\u0000 One\n', { Tag: 'tattoo' }, '2026-01-01T00:00:00Z');
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.recipe.name).toBe('Sheet One');

    const r2 = upsertMappingRecipe(r1.recipes, 'Other', { Name: 'name' }, '2026-01-01T00:00:00Z');
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;

    const afterDelete = deleteMappingRecipe(r2.recipes, r1.recipe.id);
    const r3 = upsertMappingRecipe(afterDelete, 'Third', { Breed: 'breed' }, '2026-01-01T00:00:00Z');
    expect(r3.ok).toBe(true);
    if (!r3.ok) return;
    const ids = new Set(r3.recipes.map((r) => r.id));
    expect(ids.size).toBe(r3.recipes.length);

    const dupAliasRecipe = {
      id: 'dup',
      name: 'Dup',
      savedAt: '2026-01-01T00:00:00Z',
      mapping: { Name: 'name', ' Name ': 'notes' } as Record<string, CsvColumnMappingSelection>,
    };
    const applied = applyMappingRecipe(dupAliasRecipe, ['Name']);
    expect(applied.matchedCount).toBe(1);
    expect(applied.nextMapping).toEqual({ Name: 'name' });

    const dupStored = JSON.stringify([
      { id: 'r1', name: 'Show Sheet', savedAt: '2026-01-01', mapping: { Tag: 'tattoo' } },
      { id: 'r1', name: 'Other', savedAt: '2026-01-02', mapping: { Tag: 'breed' } },
      { id: 'r2', name: 'show sheet', savedAt: '2026-01-03', mapping: { Tag: 'name' } },
    ]);
    const loaded = loadMappingRecipes(memoryStorage({ [CSV_MAPPING_RECIPES_STORAGE_KEY]: dupStored }));
    expect(loaded).toHaveLength(1);
    expect(loaded[0].name).toBe('Show Sheet');
  });
});
