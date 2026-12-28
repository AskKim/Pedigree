/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Pure helper for stepping to the previous or next animal in the current herd list without going back to the list screen.
 * PART 2 — FOR AI / DEVELOPERS: Zero DOM/React imports; computes adjacent IDs and swipe threshold direction cleanly.
 */

export interface AdjacentAnimalNav {
  prevId: string | null;
  nextId: string | null;
  index: number;
  total: number;
}

export const SWIPE_NAV_MIN_DX_PX = 72;
export const SWIPE_NAV_HORIZONTAL_RATIO = 1.8;

export function getAdjacentAnimalIds(
  orderedIds: readonly string[],
  currentId: string
): AdjacentAnimalNav {
  const total = orderedIds.length;
  const index = orderedIds.indexOf(currentId);
  if (index === -1) {
    return { prevId: null, nextId: null, index: -1, total };
  }
  return {
    prevId: index > 0 ? orderedIds[index - 1] : null,
    nextId: index < total - 1 ? orderedIds[index + 1] : null,
    index,
    total,
  };
}

/**
 * Resolves a horizontal swipe delta to navigation direction.
 * Positive `dx` (swipe right) steps to `'prev'`; negative `dx` (swipe left) steps to `'next'`.
 */
export function resolveSwipeDirection(
  dx: number,
  dy: number,
  minDx: number = SWIPE_NAV_MIN_DX_PX,
  horizontalRatio: number = SWIPE_NAV_HORIZONTAL_RATIO
): 'prev' | 'next' | null {
  if (
    !Number.isFinite(dx) ||
    !Number.isFinite(dy) ||
    !Number.isFinite(minDx) ||
    !Number.isFinite(horizontalRatio) ||
    minDx <= 0
  ) {
    return null;
  }
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < minDx || absX <= horizontalRatio * absY) {
    return null;
  }
  return dx > 0 ? 'prev' : 'next';
}
