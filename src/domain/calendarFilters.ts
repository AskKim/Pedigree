/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Lets you turn Shows, Tasks, and Breedings on or off on the Calendar, and remembers what you hid.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure TypeScript calendar category filter & preference helpers (`src/domain/calendarFilters.ts`).
 * Persists DISABLED category IDs only so newly added future categories default to ON automatically.
 * Zero DOM or React imports.
 */

import type { BreedingCalendarEvent } from './breedingCalendar';

type BreedingCalendarEventKind = BreedingCalendarEvent['kind'];

export const CALENDAR_FILTERS_STORAGE_KEY = 'pedigree.calendarFilters.v1';

export type CalendarCategoryId = 'shows' | 'tasks' | 'breedings' | 'withdrawals' | 'pickups';

const KNOWN_CATEGORY_IDS = new Set<string>([
  'shows',
  'tasks',
  'breedings',
  'withdrawals',
  'pickups',
]);

export function mapCalendarEventKindToCategory(
  kind: BreedingCalendarEventKind
): CalendarCategoryId {
  switch (kind) {
    case 'show':
    case 'show_deadline':
      return 'shows';
    case 'task':
      return 'tasks';
    case 'breeding_bred':
    case 'breeding_due':
    case 'breeding_birth':
    case 'breeding_wean':
      return 'breedings';
  }
}

export function filterCalendarEvents<T extends { kind: BreedingCalendarEventKind }>(
  events: readonly T[],
  activeCategories: ReadonlySet<CalendarCategoryId>
): T[] {
  return events.filter((event) =>
    activeCategories.has(mapCalendarEventKindToCategory(event.kind))
  );
}

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;

function getDefaultStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** Reads the persisted set of disabled category IDs safely; corrupt or unavailable storage returns empty. */
export function loadDisabledCalendarCategories(
  storage: ReadableStorage | null = getDefaultStorage()
): Set<CalendarCategoryId> {
  const disabled = new Set<CalendarCategoryId>();
  if (!storage) return disabled;
  try {
    const raw = storage.getItem(CALENDAR_FILTERS_STORAGE_KEY);
    if (!raw) return disabled;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return disabled;
    for (const item of parsed) {
      if (typeof item === 'string' && KNOWN_CATEGORY_IDS.has(item)) {
        disabled.add(item as CalendarCategoryId);
      }
    }
  } catch {
    return new Set<CalendarCategoryId>();
  }
  return disabled;
}

/**
 * Returns the set of active categories from `enabledCategories`, excluding any IDs stored as disabled.
 * Any category not listed as disabled defaults to ON.
 */
export function loadCalendarFilterPrefs(
  enabledCategories: readonly CalendarCategoryId[],
  storage: ReadableStorage | null = getDefaultStorage()
): Set<CalendarCategoryId> {
  const disabled = loadDisabledCalendarCategories(storage);
  const active = new Set<CalendarCategoryId>();
  for (const cat of enabledCategories) {
    if (!disabled.has(cat)) {
      active.add(cat);
    }
  }
  return active;
}

/** Saves the disabled category IDs to storage inside try/catch; returns false if persistence fails. */
export function saveCalendarFilterPrefs(
  disabledIds: ReadonlySet<CalendarCategoryId>,
  storage: WritableStorage | null = getDefaultStorage()
): boolean {
  if (!storage) return false;
  try {
    const payload = Array.from(disabledIds).filter((id) => KNOWN_CATEGORY_IDS.has(id));
    storage.setItem(CALENDAR_FILTERS_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}
