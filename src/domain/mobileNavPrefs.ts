/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Pure preferences helper for the customizable mobile bottom bar (up to 4
 * pinned route shortcuts) and the More drawer containing every remaining enabled screen.
 * PART 2 — FOR AI / DEVELOPERS: Zero DOM/React imports (WO-46 Slice A). Always backfills disabled
 * slots and never orphans an enabled route.
 */

export const MOBILE_NAV_SLOTS_STORAGE_KEY = 'pedigree.mobileNavSlots.v1';
export const MAX_MOBILE_PINNED_SLOTS = 4;
export const DEFAULT_MOBILE_PINNED_SLOTS = [
  'dashboard',
  'herd',
  'breeding',
  'pedigree',
] as const;

export interface MobileNavStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export interface MobileNavLayout<T extends string> {
  pinnedSlots: T[];
  moreRoutes: T[];
}

/**
 * Resolves pinned slots (max 4, enabled-only, deduped) and places every remaining enabled route
 * into `moreRoutes` so zero enabled routes are ever orphaned.
 */
export function resolveMobileNavLayout<T extends string>(
  savedSlots: unknown,
  enabledRouteIds: readonly T[],
  defaultSlots: readonly T[] = DEFAULT_MOBILE_PINNED_SLOTS as unknown as readonly T[]
): MobileNavLayout<T> {
  if (enabledRouteIds.length === 0) {
    return { pinnedSlots: [], moreRoutes: [] };
  }

  const enabledSet = new Set<string>(enabledRouteIds);
  const pinnedSlots: T[] = [];
  const pinnedSet = new Set<string>();

  const tryAdd = (candidate: unknown) => {
    if (pinnedSlots.length >= MAX_MOBILE_PINNED_SLOTS) return;
    if (typeof candidate !== 'string') return;
    if (!enabledSet.has(candidate) || pinnedSet.has(candidate)) return;
    pinnedSlots.push(candidate as T);
    pinnedSet.add(candidate);
  };

  if (Array.isArray(savedSlots)) {
    for (const item of savedSlots) {
      tryAdd(item);
    }
  }

  for (const item of defaultSlots) {
    tryAdd(item);
  }

  for (const item of enabledRouteIds) {
    tryAdd(item);
  }

  const moreRoutes = enabledRouteIds.filter((id) => !pinnedSet.has(id));
  return { pinnedSlots, moreRoutes };
}

/**
 * Replaces `pinnedSlots[slotIndex]` with `nextRouteId`, or swaps the two positions if
 * `nextRouteId` is already pinned. Out-of-bounds indices return a shallow copy unchanged.
 */
export function swapMobileNavSlot<T extends string>(
  pinnedSlots: readonly T[],
  slotIndex: number,
  nextRouteId: T
): T[] {
  const next = [...pinnedSlots];
  if (slotIndex < 0 || slotIndex >= next.length) return next;
  const existingIndex = next.indexOf(nextRouteId);
  if (existingIndex === slotIndex) return next;
  if (existingIndex !== -1) {
    const temp = next[slotIndex];
    next[slotIndex] = next[existingIndex];
    next[existingIndex] = temp;
    return next;
  }
  next[slotIndex] = nextRouteId;
  return next;
}

function getDefaultStorage(): MobileNavStorageLike | null {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) return null;
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Loads saved mobile nav slot IDs safely; returns `null` when missing, corrupt, or blocked. */
export function loadMobileNavSlots(storage?: MobileNavStorageLike | null): string[] | null {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return null;
  try {
    const raw = target.getItem(MOBILE_NAV_SLOTS_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return null;
  }
}

/** Persists mobile nav slot IDs safely; returns `false` when storage throws or is unavailable. */
export function saveMobileNavSlots(
  slots: readonly string[],
  storage?: MobileNavStorageLike | null
): boolean {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return false;
  try {
    target.setItem(MOBILE_NAV_SLOTS_STORAGE_KEY, JSON.stringify([...slots]));
    return true;
  } catch {
    return false;
  }
}
