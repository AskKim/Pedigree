/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Ready-made seasonal barn-prep chore packs (Winter Freeze, Summer Heat,
 * Show Season Kickoff, Spring Sanitize) that preview before adding and skip open duplicates.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure domain helper (zero DOM/React imports) for WO-31. Uses exact `TaskCategory` and
 * `TaskPriority` unions from `src/domain/models/primitives.ts` and strict `Date.UTC` date math.
 */

import { isSameSpecies } from './models/helpers';
import type { WorkspaceTask } from './models/herdRecords';
import type { TaskCategory, TaskPriority } from './models/primitives';

export type SeasonalPackId =
  | 'winter-freeze'
  | 'summer-heat'
  | 'show-season'
  | 'spring-sanitize';

export interface SeasonalPackItem {
  title: string;
  category: TaskCategory;
  priority: TaskPriority;
  offsetDays: number;
}

export interface SeasonalPackDef {
  id: SeasonalPackId;
  label: string;
  description: string;
  items: readonly SeasonalPackItem[];
}

export interface PlannedSeasonalTask {
  title: string;
  category: TaskCategory;
  priority: TaskPriority;
  dueDateIso: string;
  species: string;
}

export interface SeasonalPackPlan {
  toCreate: PlannedSeasonalTask[];
  skippedTitles: string[];
}

export const SEASONAL_TASK_PACKS: readonly SeasonalPackDef[] = [
  {
    id: 'winter-freeze',
    label: 'Winter Freeze Prep',
    description: 'Water lines, draft blocks, bedding, and cold-snap checks.',
    items: [
      { title: 'Check waterers and heated bowls', category: 'Care', priority: 'High', offsetDays: 0 },
      { title: 'Block north drafts and check tarps', category: 'Care', priority: 'High', offsetDays: 0 },
      { title: 'Stock extra dry straw bedding', category: 'Nestbox', priority: 'Normal', offsetDays: 2 },
      { title: 'Inspect latches and cords for frost wear', category: 'Health', priority: 'Normal', offsetDays: 3 },
      { title: 'Stage backup water jugs above freezing', category: 'Care', priority: 'High', offsetDays: 1 },
      { title: 'Review winter kindling nestbox liners', category: 'Nestbox', priority: 'Normal', offsetDays: 5 },
    ],
  },
  {
    id: 'summer-heat',
    label: 'Summer Heat Prep',
    description: 'Airflow, shade cloth, cooling bottles, and heat-stress checks.',
    items: [
      { title: 'Hang shade cloth on sunny barn side', category: 'Care', priority: 'High', offsetDays: 0 },
      { title: 'Test barn fans and clean dust guards', category: 'Care', priority: 'High', offsetDays: 0 },
      { title: 'Freeze cooling bottles for hot afternoons', category: 'Health', priority: 'High', offsetDays: 0 },
      { title: 'Scrub water crocks for algae buildup', category: 'Health', priority: 'Normal', offsetDays: 1 },
      { title: 'Check afternoon vent airflow', category: 'Care', priority: 'Normal', offsetDays: 2 },
      { title: 'Move spare water jugs closer to pens', category: 'Care', priority: 'Low', offsetDays: 3 },
    ],
  },
  {
    id: 'show-season',
    label: 'Show Season Kickoff',
    description: 'Carrier cleanup, ID checks, nails, and coat prep before travel.',
    items: [
      { title: 'Sanitize travel carriers and trays', category: 'Health', priority: 'High', offsetDays: 0 },
      { title: 'Check ear tags and tattoos for readability', category: 'Care', priority: 'High', offsetDays: 2 },
      { title: 'Trim nails on travel entries', category: 'Care', priority: 'Normal', offsetDays: 3 },
      { title: 'Pack travel water crocks and feed bags', category: 'Care', priority: 'Normal', offsetDays: 5 },
      { title: 'Double-check health and travel kit supplies', category: 'Health', priority: 'High', offsetDays: 4 },
      { title: 'Inspect coat condition on entries', category: 'Care', priority: 'Low', offsetDays: 7 },
    ],
  },
  {
    id: 'spring-sanitize',
    label: 'Spring Sanitize',
    description: 'Deep scrub pens, nestboxes, feeders, and pest-entry checks.',
    items: [
      { title: 'Deep scrub and disinfect empty pens', category: 'Health', priority: 'High', offsetDays: 0 },
      { title: 'Wash and sun-dry spare nestboxes', category: 'Nestbox', priority: 'Normal', offsetDays: 2 },
      { title: 'Clear dust and cobwebs from feed storage', category: 'Care', priority: 'Normal', offsetDays: 3 },
      { title: 'Check screens and seals for spring pests', category: 'Health', priority: 'Normal', offsetDays: 4 },
      { title: 'Rotate and rinse feed bins and scoops', category: 'Care', priority: 'Low', offsetDays: 5 },
      { title: 'Restock first-aid kit and check dates', category: 'Health', priority: 'Normal', offsetDays: 7 },
    ],
  },
];

const STRICT_YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

function normalizeTitle(title: string): string {
  return typeof title === 'string' ? title.trim().toLowerCase().replace(/\s+/g, ' ') : '';
}

function parseStrictYmd(todayIso: string): { year: number; month: number; day: number } | null {
  if (typeof todayIso !== 'string') return null;
  const match = STRICT_YMD.exec(todayIso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const base = new Date(Date.UTC(year, month - 1, day));
  if (
    base.getUTCFullYear() !== year ||
    base.getUTCMonth() !== month - 1 ||
    base.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function formatOffsetUtcDate(
  base: { year: number; month: number; day: number } | null,
  offsetDays: number
): string {
  if (!base) return '';
  const safeOffset = Number.isFinite(offsetDays) ? Math.trunc(offsetDays) : 0;
  const target = new Date(Date.UTC(base.year, base.month - 1, base.day + safeOffset));
  const y = String(target.getUTCFullYear()).padStart(4, '0');
  const m = String(target.getUTCMonth() + 1).padStart(2, '0');
  const d = String(target.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getSeasonalTaskPack(packId: SeasonalPackId): SeasonalPackDef | undefined {
  return SEASONAL_TASK_PACKS.find((pack) => pack.id === packId);
}

export function planSeasonalPackTasks(
  packId: SeasonalPackId,
  existingTasks: ReadonlyArray<Pick<WorkspaceTask, 'title' | 'species' | 'completed'>>,
  activeSpecies: string,
  todayIso: string
): SeasonalPackPlan {
  const pack = getSeasonalTaskPack(packId);
  if (!pack || typeof activeSpecies !== 'string') return { toCreate: [], skippedTitles: [] };

  const existingTitles = new Set<string>();
  if (Array.isArray(existingTasks)) {
    for (const task of existingTasks) {
      if (task && !task.completed && isSameSpecies(task.species, activeSpecies)) {
        const key = normalizeTitle(task.title);
        if (key) existingTitles.add(key);
      }
    }
  }

  const parsedToday = parseStrictYmd(todayIso);
  const toCreate: PlannedSeasonalTask[] = [];
  const skippedTitles: string[] = [];

  for (const item of pack.items) {
    const key = normalizeTitle(item.title);
    if (!key) continue;
    if (existingTitles.has(key)) {
      skippedTitles.push(item.title);
      continue;
    }
    existingTitles.add(key);
    toCreate.push({
      title: item.title,
      category: item.category,
      priority: item.priority,
      dueDateIso: formatOffsetUtcDate(parsedToday, item.offsetDays),
      species: activeSpecies,
    });
  }

  return { toCreate, skippedTitles };
}
