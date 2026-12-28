/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Pure helper for optional Zone / Person tags on barn chores so helpers can
 * filter and print just their own building or assignment sheet.
 * PART 2 — FOR AI / DEVELOPERS: Zero DOM/React imports (WO-45).
 */
import type { WorkspaceTask } from './models';

export const TASK_ZONE_ALL = '__all__';
export const TASK_ZONE_UNASSIGNED = '__unassigned__';
export const MAX_TASK_ZONE_LENGTH = 32;

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/g;
const WHITESPACE_RUN_RE = /\s+/g;

/** Normalizes a Zone / Person label: strips control chars, collapses spaces, trims, clamps to 32 chars. */
export function normalizeTaskZone(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw
    .replace(CONTROL_CHARS_RE, '')
    .replace(WHITESPACE_RUN_RE, ' ')
    .trim()
    .slice(0, MAX_TASK_ZONE_LENGTH)
    .trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

/** Collects distinct zones case-insensitively (preserving first-seen casing), sorted naturally. */
export function collectDistinctZones(
  tasks: ReadonlyArray<Pick<WorkspaceTask, 'assigneeZone'>>
): string[] {
  const byLower = new Map<string, string>();
  for (const task of tasks) {
    const normalized = normalizeTaskZone(task.assigneeZone);
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (!byLower.has(key)) {
      byLower.set(key, normalized);
    }
  }
  return Array.from(byLower.values()).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' })
  );
}

/** Filters tasks by zone sentinel or case-insensitive zone match. */
export function filterTasksByZone<T extends Pick<WorkspaceTask, 'assigneeZone'>>(
  tasks: readonly T[],
  zoneKey: string
): T[] {
  if (zoneKey === TASK_ZONE_ALL) return [...tasks];
  if (zoneKey === TASK_ZONE_UNASSIGNED) {
    return tasks.filter((task) => !normalizeTaskZone(task.assigneeZone));
  }
  const target = normalizeTaskZone(zoneKey)?.toLowerCase();
  if (!target) return [...tasks];
  return tasks.filter((task) => normalizeTaskZone(task.assigneeZone)?.toLowerCase() === target);
}
