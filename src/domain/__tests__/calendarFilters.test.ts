import { describe, expect, it } from 'vitest';
import {
  CALENDAR_FILTERS_STORAGE_KEY,
  filterCalendarEvents,
  loadCalendarFilterPrefs,
  mapCalendarEventKindToCategory,
  saveCalendarFilterPrefs,
  type CalendarCategoryId,
} from '../calendarFilters';
import type { BreedingCalendarEvent } from '../breedingCalendar';

type BreedingCalendarEventKind = BreedingCalendarEvent['kind'];

function makeMemoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    dump: () => Object.fromEntries(data.entries()),
  };
}

describe('calendarFilters', () => {
  it('maps all 7 exact BreedingCalendarEventKind literals', () => {
    const pairs: Array<[BreedingCalendarEventKind, CalendarCategoryId]> = [
      ['show', 'shows'],
      ['show_deadline', 'shows'],
      ['task', 'tasks'],
      ['breeding_bred', 'breedings'],
      ['breeding_due', 'breedings'],
      ['breeding_birth', 'breedings'],
      ['breeding_wean', 'breedings'],
    ];
    for (const [kind, expected] of pairs) {
      expect(mapCalendarEventKindToCategory(kind)).toBe(expected);
    }
  });

  it('filters events cleanly against the active category set', () => {
    const events: Array<{ id: string; kind: BreedingCalendarEventKind }> = [
      { id: '1', kind: 'show' },
      { id: '2', kind: 'show_deadline' },
      { id: '3', kind: 'task' },
      { id: '4', kind: 'breeding_due' },
    ];
    expect(filterCalendarEvents(events, new Set(['shows'])).map((e) => e.id)).toEqual(['1', '2']);
    expect(filterCalendarEvents(events, new Set()).map((e) => e.id)).toEqual([]);
  });

  it('persists disabled IDs so future categories default ON automatically', () => {
    const storage = makeMemoryStorage();
    expect(saveCalendarFilterPrefs(new Set(['tasks']), storage)).toBe(true);
    expect(JSON.parse(storage.dump()[CALENDAR_FILTERS_STORAGE_KEY])).toEqual(['tasks']);

    const active = loadCalendarFilterPrefs(['shows', 'tasks', 'breedings', 'withdrawals', 'pickups'], storage);
    expect(active.has('tasks')).toBe(false);
    expect(active.has('shows')).toBe(true);
    expect(active.has('breedings')).toBe(true);
    expect(active.has('withdrawals')).toBe(true);
    expect(active.has('pickups')).toBe(true);
  });

  it('handles corrupt JSON, non-array payloads, and throwing storage safely', () => {
    const corrupt = makeMemoryStorage({ [CALENDAR_FILTERS_STORAGE_KEY]: '{not-json' });
    expect(Array.from(loadCalendarFilterPrefs(['shows', 'tasks'], corrupt))).toEqual([
      'shows',
      'tasks',
    ]);

    const nonArray = makeMemoryStorage({ [CALENDAR_FILTERS_STORAGE_KEY]: '{"tasks":true}' });
    expect(Array.from(loadCalendarFilterPrefs(['shows', 'tasks'], nonArray))).toEqual([
      'shows',
      'tasks',
    ]);

    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(Array.from(loadCalendarFilterPrefs(['shows', 'tasks'], throwing))).toEqual([
      'shows',
      'tasks',
    ]);
    expect(saveCalendarFilterPrefs(new Set(['tasks']), throwing)).toBe(false);
  });
});
