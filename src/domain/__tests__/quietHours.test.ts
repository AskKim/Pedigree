/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_QUIET_HOURS_PREFS,
  QUIET_HOURS_STORAGE_KEY,
  isWithinQuietHours,
  loadQuietHoursPrefs,
  parseTimeMinutes,
  resolveEffectiveReminderTime,
  saveQuietHoursPrefs,
  type QuietHoursPrefs,
  type QuietHoursStorageAdapter,
} from '../quietHours';
import {
  buildExternalCalendarWebUrls,
  buildGoogleCalendarEventPayload,
  buildIcsCalendarForTasks,
} from '../calendarExport';
import type { WorkspaceTask } from '../models';

describe('quietHours (WO-23)', () => {
  it('defines exact storage key and default prefs', () => {
    expect(QUIET_HOURS_STORAGE_KEY).toBe('pedigree.quietHours.v1');
    expect(DEFAULT_QUIET_HOURS_PREFS).toEqual({
      quietHoursEnabled: false,
      quietStartLocal: '21:00',
      quietEndLocal: '06:30',
      morningDigestOnly: false,
    });
  });

  it('parses strict HH:MM strings into minutes and rejects invalid formats', () => {
    expect(parseTimeMinutes('00:00')).toBe(0);
    expect(parseTimeMinutes('06:30')).toBe(390);
    expect(parseTimeMinutes('23:59')).toBe(1439);
    for (const bad of ['24:00', '25:00', '7:5', '07:60', '', null, undefined, 123, 'VALUE=DATE']) {
      expect(parseTimeMinutes(bad)).toBeNull();
    }
  });

  it('handles overnight wrap boundaries (21:00–06:30) where quietEndLocal is allowed', () => {
    const prefs: QuietHoursPrefs = {
      quietHoursEnabled: true,
      quietStartLocal: '21:00',
      quietEndLocal: '06:30',
      morningDigestOnly: false,
    };
    expect(isWithinQuietHours('20:59', prefs)).toBe(false);
    expect(isWithinQuietHours('21:00', prefs)).toBe(true);
    expect(isWithinQuietHours('00:00', prefs)).toBe(true);
    expect(isWithinQuietHours('06:29', prefs)).toBe(true);
    expect(isWithinQuietHours('06:30', prefs)).toBe(false);
    expect(resolveEffectiveReminderTime('22:00', prefs)).toBe('06:30');
    expect(resolveEffectiveReminderTime('06:30', prefs)).toBe('06:30');
    expect(resolveEffectiveReminderTime('08:00', prefs)).toBe('08:00');
  });

  it('handles same-day window boundaries (13:00–15:00)', () => {
    const prefs: QuietHoursPrefs = {
      quietHoursEnabled: true,
      quietStartLocal: '13:00',
      quietEndLocal: '15:00',
      morningDigestOnly: false,
    };
    expect(isWithinQuietHours('12:59', prefs)).toBe(false);
    expect(isWithinQuietHours('13:00', prefs)).toBe(true);
    expect(isWithinQuietHours('14:59', prefs)).toBe(true);
    expect(isWithinQuietHours('15:00', prefs)).toBe(false);
    expect(resolveEffectiveReminderTime('13:30', prefs)).toBe('15:00');
  });

  it('treats equal start and end as disabled quiet hours', () => {
    const prefs: QuietHoursPrefs = {
      quietHoursEnabled: true,
      quietStartLocal: '07:00',
      quietEndLocal: '07:00',
      morningDigestOnly: false,
    };
    expect(isWithinQuietHours('07:00', prefs)).toBe(false);
    expect(isWithinQuietHours('03:00', prefs)).toBe(false);
    expect(resolveEffectiveReminderTime('07:00', prefs)).toBe('07:00');
  });

  it('always preserves VALUE=DATE and invalid reminder strings verbatim', () => {
    const prefs: QuietHoursPrefs = {
      quietHoursEnabled: true,
      quietStartLocal: '21:00',
      quietEndLocal: '06:30',
      morningDigestOnly: true,
    };
    expect(isWithinQuietHours('VALUE=DATE', prefs)).toBe(false);
    expect(resolveEffectiveReminderTime('VALUE=DATE', prefs)).toBe('VALUE=DATE');
    expect(resolveEffectiveReminderTime('25:00', prefs)).toBe('25:00');
    expect(resolveEffectiveReminderTime('', prefs)).toBe('');
  });

  it('falls back per-field on corrupt JSON and never throws when storage fails', () => {
    const map = new Map<string, string>();
    const memoryStorage: QuietHoursStorageAdapter = {
      getItem: (key) => map.get(key) ?? null,
      setItem: (key, value) => {
        map.set(key, value);
      },
    };

    expect(loadQuietHoursPrefs(memoryStorage)).toEqual(DEFAULT_QUIET_HOURS_PREFS);

    saveQuietHoursPrefs(
      {
        quietHoursEnabled: true,
        quietStartLocal: '22:15',
        quietEndLocal: '07:00',
        morningDigestOnly: true,
      },
      memoryStorage
    );
    expect(loadQuietHoursPrefs(memoryStorage)).toEqual({
      quietHoursEnabled: true,
      quietStartLocal: '22:15',
      quietEndLocal: '07:00',
      morningDigestOnly: true,
    });

    map.set(
      QUIET_HOURS_STORAGE_KEY,
      JSON.stringify({
        quietHoursEnabled: true,
        quietStartLocal: '25:00',
        quietEndLocal: '7:5',
        morningDigestOnly: 'yes',
      })
    );
    expect(loadQuietHoursPrefs(memoryStorage)).toEqual({
      quietHoursEnabled: true,
      quietStartLocal: '21:00',
      quietEndLocal: '06:30',
      morningDigestOnly: false,
    });

    map.set(QUIET_HOURS_STORAGE_KEY, '{broken');
    expect(loadQuietHoursPrefs(memoryStorage)).toEqual(DEFAULT_QUIET_HOURS_PREFS);

    const throwingStorage: QuietHoursStorageAdapter = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadQuietHoursPrefs(throwingStorage)).toEqual(DEFAULT_QUIET_HOURS_PREFS);
    expect(
      saveQuietHoursPrefs(
        {
          quietHoursEnabled: true,
          quietStartLocal: '20:00',
          quietEndLocal: '06:00',
          morningDigestOnly: true,
        },
        throwingStorage
      )
    ).toEqual({
      quietHoursEnabled: true,
      quietStartLocal: '20:00',
      quietEndLocal: '06:00',
      morningDigestOnly: true,
    });
  });

  it('shifts exported .ics and Google Calendar event times out of quiet hours while preserving VALUE=DATE', () => {
    const sampleTask: WorkspaceTask = {
      id: 'task-qh-1',
      title: 'Check nestbox',
      species: 'Rabbit',
      category: 'Nestbox',
      priority: 'Normal',
      dueDateIso: '2026-12-28',
      linkedAnimalId: '',
      linkedAnimalName: '',
      linkedBreedingId: '',
      completed: false,
      createdAt: '2026-12-27T00:00:00Z',
      updatedAt: '2026-12-27T00:00:00Z',
    };
    const quietPrefs: QuietHoursPrefs = {
      quietHoursEnabled: true,
      quietStartLocal: '21:00',
      quietEndLocal: '06:30',
      morningDigestOnly: false,
    };

    const ics = buildIcsCalendarForTasks(
      [sampleTask],
      { reminderTimeLocal: '22:15' },
      'pedigree',
      undefined,
      { quietHours: quietPrefs }
    );
    expect(ics?.icsContent).toContain('DTSTART:20261228T063000');
    expect(ics?.icsContent).toContain('DTEND:20261228T070000');

    const gPayload = buildGoogleCalendarEventPayload(
      sampleTask,
      { reminderTimeLocal: '22:15' },
      'pedigree',
      'America/Chicago',
      { quietHours: quietPrefs }
    );
    expect(gPayload?.start.dateTime).toBe('2026-12-28T06:30:00');
    expect(gPayload?.end.dateTime).toBe('2026-12-28T07:00:00');

    const webUrls = buildExternalCalendarWebUrls(
      sampleTask,
      { reminderTimeLocal: '22:15' },
      'pedigree',
      { quietHours: quietPrefs }
    );
    expect(webUrls?.googleWebUrl).toContain('dates=20261228T063000/20261228T070000');
    expect(webUrls?.outlookWebUrl).toContain('2026-12-28T06%3A30%3A00');

    const allDayIcs = buildIcsCalendarForTasks(
      [sampleTask],
      { reminderTimeLocal: 'VALUE=DATE' },
      'pedigree',
      undefined,
      { quietHours: quietPrefs }
    );
    expect(allDayIcs?.icsContent).toContain('DTSTART;VALUE=DATE:20261228');
  });
});
