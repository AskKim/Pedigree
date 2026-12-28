/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Counts overdue and due-today chores for each species so the species
 * switcher shows which barn needs attention first, with zero clutter when nothing is due.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure helper for WO-15 (`ActiveSpeciesSwitcher` due badges). Zero React/DOM imports.
 * Reuses `isTaskOpen` and `isValidYmdIso` from `./models/helpers` so open-task filtering and
 * pure `YYYY-MM-DD` validation stay anchored to the one canonical definition.
 */

import { isTaskOpen, isValidYmdIso } from './models/helpers';

export interface SpeciesDueSummary {
  dueToday: number;
  overdue: number;
  totalAttention: number;
}

export interface SpeciesDueTaskLike {
  readonly speciesId?: string;
  readonly species?: string;
  readonly dueDateIso?: string;
  readonly completed?: boolean;
}

function normalizeKey(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

/**
 * Computes overdue and due-today counts per species in a single pass over `tasks`.
 *
 * Rename-safe: keys by `speciesId` when present, falling back to trimmed lowercase `species` name.
 * Skips completed tasks, tasks with no species, and tasks with missing/invalid `YYYY-MM-DD` dates.
 */
export function computeDueCountsBySpecies(
  tasks: ReadonlyArray<SpeciesDueTaskLike>,
  todayIso: string
): Record<string, SpeciesDueSummary> {
  const counts: Record<string, SpeciesDueSummary> = Object.create(null);
  if (!isValidYmdIso(todayIso)) return counts;

  for (const task of tasks) {
    if (!isTaskOpen({ completed: Boolean(task.completed) })) continue;

    const rawId = (task.speciesId ?? '').trim();
    const key = rawId || normalizeKey(task.species);
    if (!key) continue;

    const dueIso = (task.dueDateIso ?? '').trim();
    if (!isValidYmdIso(dueIso)) continue;

    let bucket = counts[key];
    if (dueIso < todayIso) {
      if (!bucket) {
        bucket = { dueToday: 0, overdue: 0, totalAttention: 0 };
        counts[key] = bucket;
      }
      bucket.overdue += 1;
      bucket.totalAttention += 1;
    } else if (dueIso === todayIso) {
      if (!bucket) {
        bucket = { dueToday: 0, overdue: 0, totalAttention: 0 };
        counts[key] = bucket;
      }
      bucket.dueToday += 1;
      bucket.totalAttention += 1;
    }
  }

  return counts;
}

/** Formats one `<option>` label for the native species switcher `<select>`. */
export function formatSpeciesOptionLabel(
  speciesName: string,
  summary?: SpeciesDueSummary
): string {
  if (!summary || summary.totalAttention <= 0) return speciesName;

  const parts: string[] = [];
  if (summary.overdue > 0) parts.push(`${summary.overdue} overdue`);
  if (summary.dueToday > 0) parts.push(`${summary.dueToday} due`);
  if (parts.length === 0) return speciesName;

  return `${speciesName} (${parts.join(', ')})`;
}

function getOwnSummary(
  map: Readonly<Record<string, SpeciesDueSummary>>,
  key: string
): SpeciesDueSummary | undefined {
  if (!key) return undefined;
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;
}

/** Resolves the due-count summary for one species profile, combining rename-safe `id` and legacy name buckets. */
export function lookupSpeciesDueSummary(
  species: { readonly id: string; readonly name: string },
  dueCountsBySpecies?: Readonly<Record<string, SpeciesDueSummary>>
): SpeciesDueSummary | undefined {
  if (!dueCountsBySpecies) return undefined;
  const trimmedId = species.id.trim();
  const byId = getOwnSummary(dueCountsBySpecies, trimmedId);
  const normName = normalizeKey(species.name);
  const byName = normName && normName !== trimmedId
    ? getOwnSummary(dueCountsBySpecies, normName)
    : undefined;
  if (byId && byName) {
    return {
      dueToday: byId.dueToday + byName.dueToday,
      overdue: byId.overdue + byName.overdue,
      totalAttention: byId.totalAttention + byName.totalAttention,
    };
  }
  return byId ?? byName;
}

/**
 * Formats a quiet summary line for attention owed in species OTHER than the active workspace.
 * Returns `''` when no other species has overdue or due-today chores.
 */
export function formatOtherSpeciesAttentionNote(
  speciesProfiles: ReadonlyArray<{ readonly id: string; readonly name: string }>,
  activeSpeciesName: string,
  dueCountsBySpecies?: Readonly<Record<string, SpeciesDueSummary>>
): string {
  if (!dueCountsBySpecies) return '';

  const activeNorm = normalizeKey(activeSpeciesName);
  let otherOverdue = 0;
  let otherDueToday = 0;

  for (const sp of speciesProfiles) {
    if (normalizeKey(sp.name) === activeNorm) continue;
    const summary = lookupSpeciesDueSummary(sp, dueCountsBySpecies);
    if (!summary || summary.totalAttention <= 0) continue;
    otherOverdue += summary.overdue;
    otherDueToday += summary.dueToday;
  }

  const parts: string[] = [];
  if (otherOverdue > 0) parts.push(`${otherOverdue} overdue`);
  if (otherDueToday > 0) parts.push(`${otherDueToday} due`);
  if (parts.length === 0) return '';

  return `Other species: ${parts.join(', ')}`;
}
