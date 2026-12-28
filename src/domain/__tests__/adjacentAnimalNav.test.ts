/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { getAdjacentAnimalIds, resolveSwipeDirection } from '../adjacentAnimalNav';

describe('adjacentAnimalNav (WO-40)', () => {
  it('returns empty nav state when orderedIds is empty', () => {
    expect(getAdjacentAnimalIds([], 'a')).toEqual({
      prevId: null,
      nextId: null,
      index: -1,
      total: 0,
    });
  });

  it('handles single item list', () => {
    expect(getAdjacentAnimalIds(['a'], 'a')).toEqual({
      prevId: null,
      nextId: null,
      index: 0,
      total: 1,
    });
  });

  it('handles start, middle, and end bounds without wrapping', () => {
    expect(getAdjacentAnimalIds(['a', 'b', 'c'], 'a')).toEqual({
      prevId: null,
      nextId: 'b',
      index: 0,
      total: 3,
    });
    expect(getAdjacentAnimalIds(['a', 'b', 'c'], 'b')).toEqual({
      prevId: 'a',
      nextId: 'c',
      index: 1,
      total: 3,
    });
    expect(getAdjacentAnimalIds(['a', 'b', 'c'], 'c')).toEqual({
      prevId: 'b',
      nextId: null,
      index: 2,
      total: 3,
    });
  });

  it('returns index -1 and null links when currentId is missing', () => {
    expect(getAdjacentAnimalIds(['a', 'b', 'c'], 'missing')).toEqual({
      prevId: null,
      nextId: null,
      index: -1,
      total: 3,
    });
  });

  it('resolves horizontal swipe gestures and rejects short or diagonal drags', () => {
    expect(resolveSwipeDirection(80, 10)).toBe('prev');
    expect(resolveSwipeDirection(-80, -10)).toBe('next');
    expect(resolveSwipeDirection(71, 0)).toBeNull();
    expect(resolveSwipeDirection(-71, 0)).toBeNull();
    expect(resolveSwipeDirection(90, 60)).toBeNull();
    expect(resolveSwipeDirection(Number.NaN, 0)).toBeNull();
    expect(resolveSwipeDirection(100, Number.NaN)).toBeNull();
    expect(resolveSwipeDirection(Number.POSITIVE_INFINITY, 0)).toBeNull();
    expect(resolveSwipeDirection(100, 0, 0)).toBeNull();
  });
});
