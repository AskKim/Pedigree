/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import {
  LITTER_NAME_THEMES,
  collectExistingSpeciesAnimalNames,
  fillBlankLitterNames,
  generateLitterThemeNames,
  isFillableLitterDraftName,
} from '../litterNameThemes';

describe('litterNameThemes (WO-21)', () => {
  it('returns empty array for zero, negative, or non-finite counts', () => {
    expect(generateLitterThemeNames({ themeId: 'herbs', count: 0, existingNames: [] })).toEqual([]);
    expect(generateLitterThemeNames({ themeId: 'herbs', count: -3, existingNames: [] })).toEqual([]);
    expect(generateLitterThemeNames({ themeId: 'herbs', count: Number.NaN, existingNames: [] })).toEqual([]);
  });

  it('generates unique curated theme names and deduplicates case-insensitively', () => {
    const names = generateLitterThemeNames({
      themeId: 'herbs',
      count: 4,
      existingNames: ['  basil ', 'SAGE', 'thyme'],
    });
    expect(names).toEqual(['Mint', 'Rosemary', 'Dill', 'Chive']);
  });

  it('falls back to numbered suffixes when a theme pool overflows', () => {
    const herbs = LITTER_NAME_THEMES.find((t) => t.id === 'herbs');
    const poolSize = herbs?.names?.length ?? 0;
    const names = generateLitterThemeNames({
      themeId: 'herbs',
      count: poolSize + 3,
      existingNames: ['Herb 1'],
    });
    expect(names).toHaveLength(poolSize + 3);
    expect(names.slice(poolSize)).toEqual(['Herb 2', 'Herb 3', 'Herb 4']);
    expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(poolSize + 3);
  });

  it('supports letter prefix A–Z with matching curated names and numbered fallback', () => {
    const names = generateLitterThemeNames({
      themeId: 'letter',
      letter: 'q',
      count: 3,
      existingNames: ['Q 1'],
    });
    expect(names).toEqual(['Q 2', 'Q 3', 'Q 4']);

    const aNames = generateLitterThemeNames({
      themeId: 'letter',
      letter: 'a',
      count: 3,
      existingNames: ['aspen'],
    });
    expect(aNames.every((n) => n.toUpperCase().startsWith('A'))).toBe(true);
    expect(aNames.map((n) => n.toLowerCase())).not.toContain('aspen');
  });

  it('supports custom prefix with delimiter awareness and case-insensitive dedupe', () => {
    expect(
      generateLitterThemeNames({
        themeId: 'custom',
        customPrefix: 'Meadow',
        count: 3,
        existingNames: ['meadow 1'],
      })
    ).toEqual(['Meadow 2', 'Meadow 3', 'Meadow 4']);

    expect(
      generateLitterThemeNames({
        themeId: 'custom',
        customPrefix: 'OR-',
        count: 2,
        existingNames: ['or-1'],
      })
    ).toEqual(['OR-2', 'OR-3']);
  });

  it('fills blank or untouched placeholder slots while leaving typed and saved names untouched', () => {
    expect(
      isFillableLitterDraftName({
        currentName: '   ',
        defaultPlaceholderName: 'Clover Kit #1',
        isExistingSavedKit: true,
      })
    ).toBe(true);

    expect(
      isFillableLitterDraftName({
        currentName: 'Clover Kit #1',
        defaultPlaceholderName: 'Clover Kit #1',
        isExistingSavedKit: true,
      })
    ).toBe(false);

    expect(
      isFillableLitterDraftName({
        currentName: 'Clover Kit #2',
        defaultPlaceholderName: 'Clover Kit #2',
        isExistingSavedKit: false,
      })
    ).toBe(true);

    expect(
      isFillableLitterDraftName({
        currentName: 'Basil',
        defaultPlaceholderName: 'Clover Kit #2',
        isExistingSavedKit: false,
      })
    ).toBe(false);

    const rows = [
      { id: 1, name: 'Basil' },
      { id: 2, name: '' },
      { id: 3, name: 'Clover Kit #3' },
      { id: 4, name: 'Ruby' },
    ];
    const result = fillBlankLitterNames({
      rows,
      isSlotFillable: (row, idx) =>
        isFillableLitterDraftName({
          currentName: row.name,
          defaultPlaceholderName: `Clover Kit #${idx + 1}`,
          isExistingSavedKit: false,
        }),
      existingNames: ['sage'],
      themeId: 'herbs',
    });

    expect(result.filledCount).toBe(2);
    expect(result.rows.map((r) => r.name)).toEqual(['Basil', 'Thyme', 'Mint', 'Ruby']);
  });

  it('collapses internal whitespace when deduplicating existing names', () => {
    expect(
      generateLitterThemeNames({
        themeId: 'custom',
        customPrefix: 'Meadow',
        count: 2,
        existingNames: ['Meadow  1', 'meadow\t  2'],
      })
    ).toEqual(['Meadow 3', 'Meadow 4']);
  });

  it('clamps huge count requests at 200 without hanging', () => {
    const names = generateLitterThemeNames({
      themeId: 'herbs',
      count: 1_000_000,
      existingNames: [],
    });
    expect(names).toHaveLength(200);
    expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(200);
  });

  it('strips control characters and clamps customPrefix to 32 characters', () => {
    const longPrefix = `Mea\u0000dow\u001f${'x'.repeat(40)}`;
    const names = generateLitterThemeNames({
      themeId: 'custom',
      customPrefix: longPrefix,
      count: 1,
      existingNames: [],
    });
    expect(names).toHaveLength(1);
    expect(names[0]).toBe(`Meadow${'x'.repeat(26)} 1`);
    expect(/[\u0000-\u001f\u007f]/.test(names[0])).toBe(false);
  });

  it('falls back deterministically to Herbs for an unknown themeId', () => {
    const names = generateLitterThemeNames({
      themeId: 'nonexistent-theme',
      count: 2,
      existingNames: [],
    });
    expect(names).toEqual(LITTER_NAME_THEMES[0].names?.slice(0, 2));
  });

  it('never overwrites an existing saved kit matching the default placeholder in fillBlankLitterNames', () => {
    const rows = [
      { index: 0, name: 'Clover Kit #1' },
      { index: 2, name: 'Clover Kit #3' },
    ];
    const result = fillBlankLitterNames({
      rows,
      isSlotFillable: (row) =>
        isFillableLitterDraftName({
          currentName: row.name,
          defaultPlaceholderName: `Clover Kit #${row.index + 1}`,
          isExistingSavedKit: row.index === 0,
        }),
      existingNames: [],
      themeId: 'herbs',
    });
    expect(result.filledCount).toBe(1);
    expect(result.rows.map((r) => r.name)).toEqual(['Clover Kit #1', 'Basil']);
  });

  it('ignores deletedAtIso tombstones and other species when collecting existing names', () => {
    const existingNames = collectExistingSpeciesAnimalNames(
      [
        { name: 'Basil', species: 'Rabbit' },
        { name: 'Sage', species: 'Rabbit', deletedAtIso: '2026-12-01T00:00:00Z' },
        { name: 'Sage', species: 'Cavy' },
        { name: 'Thyme', species: 'rabbit' },
      ],
      'Rabbit'
    );
    expect(existingNames).toEqual(['Basil', 'Thyme']);
    expect(
      generateLitterThemeNames({
        themeId: 'herbs',
        count: 1,
        existingNames,
      })
    ).toEqual(['Sage']);
  });
});
