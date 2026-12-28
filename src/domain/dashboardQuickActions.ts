/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Pure settings and slot-swapping logic for the 4-button quick-action thumb
 * bar on the species dashboard.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure config and storage helpers for WO-26 (`src/domain/dashboardQuickActions.ts`). Zero DOM or
 * React imports. Every `routeId` matches an exact `WorkspaceRoute` string from
 * `src/hooks/workspaceStore/workspaceRoutes.ts`.
 */
import type { WorkspaceRoute } from '../hooks/workspaceStore/workspaceRoutes';

export const DASHBOARD_QUICK_ACTIONS_STORAGE_KEY = 'pedigree.dashboardQuickActions.v1';
export const MAX_QUICK_ACTIONS = 4;

export type DashboardQuickActionId =
  | 'bench'
  | 'herd'
  | 'breeding'
  | 'pedigree'
  | 'tasks'
  | 'memo'
  | 'reports'
  | 'calendar';

export interface DashboardQuickActionDef {
  id: DashboardQuickActionId;
  label: string;
  routeId: WorkspaceRoute;
}

export const ALL_DASHBOARD_QUICK_ACTIONS: readonly DashboardQuickActionDef[] = [
  { id: 'bench', label: 'Bench', routeId: 'bench' },
  { id: 'herd', label: 'Herd', routeId: 'herd' },
  { id: 'breeding', label: 'Breeding', routeId: 'breeding' },
  { id: 'pedigree', label: 'Pedigree', routeId: 'pedigree' },
  { id: 'tasks', label: 'Tasks', routeId: 'tasks' },
  { id: 'memo', label: 'Memo', routeId: 'memo' },
  { id: 'reports', label: 'Reports', routeId: 'reports' },
  { id: 'calendar', label: 'Calendar', routeId: 'calendar' },
];

export const DEFAULT_QUICK_ACTION_IDS: readonly DashboardQuickActionId[] = [
  'bench',
  'herd',
  'breeding',
  'tasks',
];

const QUICK_ACTION_DEF_MAP: Readonly<Record<DashboardQuickActionId, DashboardQuickActionDef>> = {
  bench: ALL_DASHBOARD_QUICK_ACTIONS[0],
  herd: ALL_DASHBOARD_QUICK_ACTIONS[1],
  breeding: ALL_DASHBOARD_QUICK_ACTIONS[2],
  pedigree: ALL_DASHBOARD_QUICK_ACTIONS[3],
  tasks: ALL_DASHBOARD_QUICK_ACTIONS[4],
  memo: ALL_DASHBOARD_QUICK_ACTIONS[5],
  reports: ALL_DASHBOARD_QUICK_ACTIONS[6],
  calendar: ALL_DASHBOARD_QUICK_ACTIONS[7],
};

const VALID_QUICK_ACTION_IDS: ReadonlySet<string> = new Set<string>(
  ALL_DASHBOARD_QUICK_ACTIONS.map((a) => a.id)
);

export interface QuickActionStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function getDashboardQuickActionDef(id: DashboardQuickActionId): DashboardQuickActionDef {
  return QUICK_ACTION_DEF_MAP[id];
}

function isValidQuickActionId(value: unknown): value is DashboardQuickActionId {
  return typeof value === 'string' && VALID_QUICK_ACTION_IDS.has(value);
}

/**
 * Resolves up to `MAX_QUICK_ACTIONS` (4) unique, enabled quick-action IDs.
 * - Non-array or corrupt `savedIds` is treated as `[]`.
 * - Keeps valid saved IDs that exist in `enabledIds`, deduped in order.
 * - Backfills remaining slots from `DEFAULT_QUICK_ACTION_IDS`, then `enabledIds` order.
 */
export function resolveDashboardQuickActions(
  savedIds: unknown,
  enabledIds: readonly DashboardQuickActionId[]
): DashboardQuickActionId[] {
  const enabledSet = new Set<DashboardQuickActionId>(enabledIds);
  if (enabledSet.size === 0) return [];

  const result: DashboardQuickActionId[] = [];
  const seen = new Set<DashboardQuickActionId>();

  const tryPush = (candidate: unknown) => {
    if (result.length >= MAX_QUICK_ACTIONS) return;
    if (!isValidQuickActionId(candidate)) return;
    if (!enabledSet.has(candidate) || seen.has(candidate)) return;
    seen.add(candidate);
    result.push(candidate);
  };

  if (Array.isArray(savedIds)) {
    for (const item of savedIds) tryPush(item);
  }
  for (const fallbackId of DEFAULT_QUICK_ACTION_IDS) tryPush(fallbackId);
  for (const enabledId of enabledIds) tryPush(enabledId);

  return result;
}

/**
 * Updates `slotIndex` to hold `nextId`. If `nextId` already occupies another slot `j`, swaps
 * positions cleanly so duplicates are never introduced.
 */
export function swapQuickActionSlot(
  current: readonly DashboardQuickActionId[],
  slotIndex: number,
  nextId: DashboardQuickActionId
): DashboardQuickActionId[] {
  if (
    !Number.isInteger(slotIndex) ||
    slotIndex < 0 ||
    slotIndex >= current.length ||
    !isValidQuickActionId(nextId)
  ) {
    return [...current];
  }
  const next = [...current];
  const existingIndex = next.indexOf(nextId);
  if (existingIndex === slotIndex) return next;
  if (existingIndex !== -1) {
    next[existingIndex] = next[slotIndex];
    next[slotIndex] = nextId;
    return next;
  }
  next[slotIndex] = nextId;
  return next;
}

function getDefaultStorage(): QuickActionStorageLike | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function loadDashboardQuickActionIds(
  storage: QuickActionStorageLike | null | undefined = getDefaultStorage()
): unknown {
  if (!storage) return [];
  try {
    const raw = storage.getItem(DASHBOARD_QUICK_ACTIONS_STORAGE_KEY);
    if (typeof raw !== 'string' || !raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveDashboardQuickActionIds(
  ids: readonly DashboardQuickActionId[],
  storage: QuickActionStorageLike | null | undefined = getDefaultStorage()
): boolean {
  if (!storage) return false;
  const seen = new Set<DashboardQuickActionId>();
  const sanitized: DashboardQuickActionId[] = [];
  for (const id of ids) {
    if (sanitized.length >= MAX_QUICK_ACTIONS) break;
    if (isValidQuickActionId(id) && !seen.has(id)) {
      seen.add(id);
      sanitized.push(id);
    }
  }
  try {
    storage.setItem(DASHBOARD_QUICK_ACTIONS_STORAGE_KEY, JSON.stringify(sanitized));
    return true;
  } catch {
    return false;
  }
}
