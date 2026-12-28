/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { type QuickJumpItem, rankQuickJumpItems } from '../quickJumpIndex';

const SAMPLE_ITEMS: readonly QuickJumpItem[] = [
  {
    id: 'screen:home',
    group: 'screen',
    title: 'All Species',
    keywords: 'home workspace hub',
  },
  {
    id: 'screen:herd',
    group: 'screen',
    title: 'Herd',
    keywords: 'animals roster registry',
  },
  {
    id: 'animal:sub',
    group: 'animal',
    title: 'Bella 14B2',
    subtitle: 'Rabbit · Active · Ear #14B2',
    keywords: 'rabbit active 14b2 #14b2 doe',
    species: 'Rabbit',
  },
  {
    id: 'animal:exact-ear',
    group: 'animal',
    title: 'Clover',
    subtitle: 'Rabbit · Active · Ear #4B',
    keywords: 'rabbit active 4b #4b doe',
    species: 'Rabbit',
  },
  {
    id: 'animal:keyword-sub',
    group: 'animal',
    title: 'Willow',
    subtitle: 'Rabbit · Active · Ear #24BX',
    keywords: 'rabbit active 24bx #24bx doe',
    species: 'Rabbit',
  },
  {
    id: 'animal:prefix',
    group: 'animal',
    title: '4B Star',
    subtitle: 'Rabbit · Active · Ear #9Z',
    keywords: 'rabbit active 9z buck',
    species: 'Rabbit',
  },
  {
    id: 'task:1',
    group: 'task',
    title: 'Weigh kit [A+1] (litter?)',
    subtitle: 'Rabbit · Due 2026-12-28',
    keywords: 'weigh kit 9#5 (litter?) [a+1] .*^$',
    species: 'Rabbit',
  },
  {
    id: 'note:1',
    group: 'note',
    title: 'Rabbit Memo',
    subtitle: 'Species memo pad',
    keywords: 'memo note barn check 9#5',
    species: 'Rabbit',
  },
];

describe('rankQuickJumpItems', () => {
  it('returns active screens first for blank or whitespace queries', () => {
    const result = rankQuickJumpItems(SAMPLE_ITEMS, '   ');
    expect(result.slice(0, 2).map((item) => item.id)).toEqual(['screen:home', 'screen:herd']);
    expect(result.length).toBe(SAMPLE_ITEMS.length);
  });

  it('scores exact ear # / word-boundary keyword match (70) above title substring (50) and keyword substring (25)', () => {
    const result = rankQuickJumpItems(SAMPLE_ITEMS, '4B');
    expect(result.map((item) => item.id)).toEqual([
      'animal:prefix', // title prefix = 100
      'animal:exact-ear', // word-boundary/tattoo keyword = 70
      'animal:sub', // title substring = 50
      'animal:keyword-sub', // keyword substring = 25
    ]);
  });

  it('treats # and regex metacharacters literally and matches case-insensitively', () => {
    expect(rankQuickJumpItems(SAMPLE_ITEMS, '#4b').map((i) => i.id)).toEqual(['animal:exact-ear']);
    expect(rankQuickJumpItems(SAMPLE_ITEMS, '9#5').map((i) => i.id)).toEqual(['task:1', 'note:1']);
    expect(rankQuickJumpItems(SAMPLE_ITEMS, '[a+1]').map((i) => i.id)).toEqual(['task:1']);
    expect(rankQuickJumpItems(SAMPLE_ITEMS, '(litter?)').map((i) => i.id)).toEqual(['task:1']);
    expect(rankQuickJumpItems(SAMPLE_ITEMS, '.*^$').map((i) => i.id)).toEqual(['task:1']);
  });

  it('caps results at 25 by default and honors custom limits', () => {
    const many: QuickJumpItem[] = Array.from({ length: 40 }, (_, i) => ({
      id: `animal:${i}`,
      group: 'animal',
      title: `Bunny ${i}`,
      keywords: `bunny ${i} rabbit`,
      species: 'Rabbit',
    }));

    expect(rankQuickJumpItems(many, 'bunny')).toHaveLength(25);
    expect(rankQuickJumpItems(many, '')).toHaveLength(25);
    expect(rankQuickJumpItems(many, 'bunny', 5)).toHaveLength(5);
    expect(rankQuickJumpItems(many, 'bunny', 0)).toEqual([]);
  });

  it('returns empty array when no items match', () => {
    expect(rankQuickJumpItems(SAMPLE_ITEMS, 'nonexistent-xyz-999')).toEqual([]);
  });

  it('handles 25k items cleanly on blank and exact-tattoo queries while honoring the 25-item cap', () => {
    const huge: QuickJumpItem[] = [
      { id: 'screen:home', group: 'screen', title: 'All Species', keywords: 'home' },
      { id: 'screen:herd', group: 'screen', title: 'Herd', keywords: 'herd' },
    ];
    for (let i = 0; i < 25_000; i += 1) {
      huge.push({
        id: `animal:${i}`,
        group: 'animal',
        title: `Animal ${i}`,
        keywords: `rabbit active e${i} #e${i}`,
        species: 'Rabbit',
      });
    }

    const blank = rankQuickJumpItems(huge, '');
    expect(blank).toHaveLength(25);
    expect(blank[0]!.id).toBe('screen:home');
    expect(blank[1]!.id).toBe('screen:herd');

    const hit = rankQuickJumpItems(huge, '#e24999');
    expect(hit).toHaveLength(1);
    expect(hit[0]!.id).toBe('animal:24999');
  });

  it('produces identical deterministic tie-breaking across top-K and large-limit paths and handles invalid limits', () => {
    const items: QuickJumpItem[] = Array.from({ length: 120 }, (_, i) => ({
      id: `animal:${String(120 - i).padStart(3, '0')}`,
      group: 'animal',
      title: i % 3 === 0 ? `Clover` : `Clover ${i}`,
      keywords: `rabbit clover #c${i}`,
      species: 'Rabbit',
    }));

    const top25 = rankQuickJumpItems(items, 'clover', 25);
    const full120 = rankQuickJumpItems(items, 'clover', 120);
    expect(top25.map((x) => x.id)).toEqual(full120.slice(0, 25).map((x) => x.id));

    expect(rankQuickJumpItems(items, 'clover', -5)).toEqual([]);
    expect(rankQuickJumpItems(items, 'clover', Number.NaN)).toEqual([]);
    expect(rankQuickJumpItems(items, 'clover', Number.POSITIVE_INFINITY)).toEqual([]);
  });
});
