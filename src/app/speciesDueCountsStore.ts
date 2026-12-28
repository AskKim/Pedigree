/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Shares live overdue and due-today chore counts across species with the
 * species switcher bar so it updates immediately whenever a task is added or completed.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Tiny external store mirroring `saveFailureNoticeStore.ts`, used so `useWorkspaceStore` can
 * publish memoized `computeDueCountsBySpecies` output to `ActiveSpeciesSwitcher` via
 * `useSyncExternalStore` without editing the boot-locked `src/App.tsx`.
 */

import type { SpeciesDueSummary } from '../domain/speciesDueCounts';

const EMPTY_COUNTS: Readonly<Record<string, SpeciesDueSummary>> = Object.freeze({});

let currentCounts: Readonly<Record<string, SpeciesDueSummary>> = EMPTY_COUNTS;
const listeners = new Set<() => void>();

function areDueCountMapsEqual(
  a: Readonly<Record<string, SpeciesDueSummary>>,
  b: Readonly<Record<string, SpeciesDueSummary>>
): boolean {
  if (a === b) return true;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    const left = a[key];
    const right = b[key];
    if (
      !right ||
      left.dueToday !== right.dueToday ||
      left.overdue !== right.overdue ||
      left.totalAttention !== right.totalAttention
    ) {
      return false;
    }
  }
  return true;
}

export function subscribeSpeciesDueCounts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Current memoized counts map; stable reference until values actually change. */
export function getSpeciesDueCounts(): Readonly<Record<string, SpeciesDueSummary>> {
  return currentCounts;
}

/** Publishes updated per-species due counts only when a count changed. */
export function publishSpeciesDueCounts(
  next: Readonly<Record<string, SpeciesDueSummary>>
): void {
  if (areDueCountMapsEqual(currentCounts, next)) return;
  currentCounts = Object.keys(next).length === 0 ? EMPTY_COUNTS : next;
  for (const listener of listeners) listener();
}

/** Resets the store to empty. Test seam so one test cannot leak into the next. */
export function resetSpeciesDueCountsForTests(): void {
  currentCounts = EMPTY_COUNTS;
  listeners.clear();
}
