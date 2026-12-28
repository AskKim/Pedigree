/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Pure date helpers for snoozing tasks by whole calendar days and listing
 * overdue tasks accurately across month, year, and leap-year boundaries.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure helper for WO-11 (Task Snooze & Push Overdue). Zero DOM/React imports.
 * All date math uses `Date.UTC(y, m - 1, d + days)` and rejects impossible calendar dates
 * (e.g. `2026-02-29`, `2026-04-31`, `2026-13-01`) instead of silently rolling them over.
 */

const YMD_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseStrictYmd(iso: string): { year: number; month: number; day: number } | null {
  if (typeof iso !== 'string') return null;
  const match = YMD_PATTERN.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function formatUtcYmd(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, '0');
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Validates YYYY-MM-DD (rejects impossible dates) and adds whole calendar days via Date.UTC. */
export function addLocalIsoDays(baseIso: string, days: number): string | null {
  const parsed = parseStrictYmd(baseIso);
  if (!parsed || !Number.isInteger(days)) return null;
  return formatUtcYmd(new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + days)));
}

/** Returns incomplete tasks with a valid calendar dueDateIso strictly earlier than todayIso. */
export function listOverdueTasks<T extends { dueDateIso?: string; completed?: boolean }>(
  tasks: readonly T[],
  todayIso: string
): T[] {
  if (!parseStrictYmd(todayIso)) return [];
  return tasks.filter((task) => {
    if (task.completed) return false;
    if (!task.dueDateIso || !parseStrictYmd(task.dueDateIso)) return false;
    return task.dueDateIso < todayIso;
  });
}

/** True when an incomplete task has a valid dueDateIso on or before todayIso (eligible for snooze). */
export function canSnoozeTask(
  task: { dueDateIso?: string; completed?: boolean },
  todayIso: string
): boolean {
  if (task.completed) return false;
  if (!parseStrictYmd(todayIso)) return false;
  if (!task.dueDateIso || !parseStrictYmd(task.dueDateIso)) return false;
  return task.dueDateIso <= todayIso;
}
