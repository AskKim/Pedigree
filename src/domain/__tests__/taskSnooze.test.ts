/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { describe, expect, it } from 'vitest';
import { addLocalIsoDays, canSnoozeTask, listOverdueTasks } from '../taskSnooze';

describe('taskSnooze (WO-11)', () => {
  it('adds whole calendar days across month, year, leap-year, and DST boundaries', () => {
    expect(addLocalIsoDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addLocalIsoDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addLocalIsoDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addLocalIsoDays('2024-02-29', 1)).toBe('2024-03-01');
    expect(addLocalIsoDays('2026-02-28', 1)).toBe('2026-03-01');
    // Spring-forward and fall-back DST weekends
    expect(addLocalIsoDays('2026-03-07', 3)).toBe('2026-03-10');
    expect(addLocalIsoDays('2026-10-31', 7)).toBe('2026-11-07');
  });

  it('rejects impossible and malformed dates instead of silently rolling over', () => {
    expect(addLocalIsoDays('2026-02-29', 1)).toBeNull();
    expect(addLocalIsoDays('2026-02-30', 1)).toBeNull();
    expect(addLocalIsoDays('2026-04-31', 1)).toBeNull();
    expect(addLocalIsoDays('2026-13-01', 1)).toBeNull();
    expect(addLocalIsoDays('2026-6-1', 1)).toBeNull();
    expect(addLocalIsoDays('2026-06-15T00:00:00Z', 1)).toBeNull();
    expect(addLocalIsoDays('2026-06-15', 1.5)).toBeNull();
  });

  it('lists only incomplete tasks with valid due dates strictly before todayIso', () => {
    const tasks = [
      { id: 'old-1', dueDateIso: '2026-05-01', completed: false },
      { id: 'old-2', dueDateIso: '2026-06-14', completed: false },
      { id: 'today', dueDateIso: '2026-06-15', completed: false },
      { id: 'future', dueDateIso: '2026-06-16', completed: false },
      { id: 'done', dueDateIso: '2026-06-01', completed: true },
      { id: 'bad', dueDateIso: '2026-02-30', completed: false },
      { id: 'missing', completed: false },
    ];
    expect(listOverdueTasks(tasks, '2026-06-15').map((t) => t.id)).toEqual(['old-1', 'old-2']);
    expect(listOverdueTasks(tasks, '2026-02-30')).toEqual([]);
  });

  it('allows snoozing incomplete overdue and due-today tasks only', () => {
    expect(canSnoozeTask({ dueDateIso: '2026-06-01', completed: false }, '2026-06-15')).toBe(true);
    expect(canSnoozeTask({ dueDateIso: '2026-06-15', completed: false }, '2026-06-15')).toBe(true);
    expect(canSnoozeTask({ dueDateIso: '2026-06-16', completed: false }, '2026-06-15')).toBe(false);
    expect(canSnoozeTask({ dueDateIso: '2026-06-14', completed: true }, '2026-06-15')).toBe(false);
    expect(canSnoozeTask({ dueDateIso: '2026-02-30', completed: false }, '2026-06-15')).toBe(false);
  });
});
