/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { describe, expect, it } from 'vitest';
import type { WorkspaceTask } from './models';
import { isAllowedSyncField } from './inputSanitization';
import { mapTaskRow } from '../storage/sqliteRowMappers';
import { buildTasksScreenPrintHtml } from './tasksScreenPrint';
import {
  collectDistinctZones,
  filterTasksByZone,
  MAX_TASK_ZONE_LENGTH,
  normalizeTaskZone,
  TASK_ZONE_ALL,
  TASK_ZONE_UNASSIGNED,
} from './taskZoneFilter';

function makeTask(id: string, assigneeZone?: string): WorkspaceTask {
  return {
    id,
    species: 'rabbit',
    title: `Task ${id}`,
    category: 'Care',
    priority: 'Normal',
    dueDateIso: '2026-12-27',
    linkedAnimalId: '',
    linkedAnimalName: '',
    linkedBreedingId: '',
    completed: false,
    ...(assigneeZone !== undefined ? { assigneeZone } : {}),
    createdAt: '2026-12-26T00:00:00.000Z',
    updatedAt: '2026-12-26T00:00:00.000Z',
  };
}

describe('taskZoneFilter (WO-45)', () => {
  it('normalizes whitespace, strips control chars, and clamps to 32 chars without trailing spaces', () => {
    expect(normalizeTaskZone('')).toBeUndefined();
    expect(normalizeTaskZone('   \t\n  ')).toBeUndefined();
    expect(normalizeTaskZone('\u0000\u0007')).toBeUndefined();
    expect(normalizeTaskZone(123)).toBeUndefined();
    expect(normalizeTaskZone('  South   Barn\u0007 ')).toBe('South Barn');

    const longInput = 'Alpha Bravo Charlie Delta Echo   Foxtrot';
    const clamped = normalizeTaskZone(longInput);
    expect(clamped).toBeDefined();
    expect(clamped!.length).toBeLessThanOrEqual(MAX_TASK_ZONE_LENGTH);
    expect(clamped!.endsWith(' ')).toBe(false);
  });

  it('dedupes zones case-insensitively preserving first-seen casing and sorts them', () => {
    const tasks = [
      makeTask('1', 'South Barn'),
      makeTask('2', 'south barn'),
      makeTask('3', 'Kids'),
      makeTask('4', '   '),
      makeTask('5'),
    ];
    expect(collectDistinctZones(tasks)).toEqual(['Kids', 'South Barn']);
    expect(filterTasksByZone(tasks, 'south barn').map((t) => t.id)).toEqual(['1', '2']);
    expect(filterTasksByZone(tasks, 'Kids').map((t) => t.id)).toEqual(['3']);
    expect(filterTasksByZone(tasks, TASK_ZONE_UNASSIGNED).map((t) => t.id)).toEqual(['4', '5']);
    expect(filterTasksByZone(tasks, TASK_ZONE_ALL)).toHaveLength(5);
  });

  it('escapes HTML characters in zone filter label on print sheet', () => {
    const doc = buildTasksScreenPrintHtml({
      tasks: [makeTask('1', '<Kids & Co>')],
      speciesName: 'Rabbit',
      workspaceName: 'Cedar Barn',
      filterLabel: 'Open · Zone: <Kids & Co>',
      printedOnIso: '2026-12-26',
    });
    expect(doc.html).toContain('&lt;Kids &amp; Co&gt;');
    expect(doc.html).not.toContain('Zone: <Kids & Co>');
  });

  it('preserves assigneeZone through sync allowlist and SQLite row mapping', () => {
    expect(isAllowedSyncField('task', 'assigneeZone')).toBe(true);

    const mapped = mapTaskRow({
      id: 't1',
      species: 'Rabbit',
      title: 'Water',
      category: 'Care',
      priority: 'Normal',
      start_date_iso: '',
      due_date_iso: '2026-12-27',
      linked_animal_id: '',
      linked_animal_name: '',
      linked_breeding_id: '',
      assignee_zone: '  South   Barn ',
      completed: 0,
      created_at: '2026-12-27T00:00:00.000Z',
      updated_at: '2026-12-27T00:00:00.000Z',
    });
    expect(mapped.assigneeZone).toBe('South Barn');
  });
});
