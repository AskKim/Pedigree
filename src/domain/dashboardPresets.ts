/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Saved dashboard layout presets ("Daily Chores", "Show Season", "Minimal")
 * that temporarily hide quiet hub blocks without deleting any records or changing your block order.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure layout preset helpers for WO-25 (`src/domain/dashboardPresets.ts`). Zero DOM/React imports.
 * Uses only the real `SpeciesHubBlockId` union from `./models/primitives`. All preset captions are
 * computed strictly from `allEnabledIds` so disabled module names are never leaked into the UI.
 */
import type { SpeciesHubBlockId } from './models/primitives';

export const DASHBOARD_PRESET_STORAGE_KEY_PREFIX = 'pedigree.dashboardPreset.v1.';

export type DashboardPresetId = 'daily-chores' | 'show-season' | 'minimal' | 'custom';
export type SelectableDashboardPresetId = Exclude<DashboardPresetId, 'custom'>;

export interface DashboardPresetDefinition {
  id: SelectableDashboardPresetId;
  label: string;
  blocks: readonly SpeciesHubBlockId[];
}

export const ALL_SPECIES_HUB_BLOCK_IDS: readonly SpeciesHubBlockId[] = [
  'tasks',
  'breedings',
  'cages',
  'feed',
  'shows',
];

const VALID_BLOCK_ID_SET: ReadonlySet<string> = new Set<string>(ALL_SPECIES_HUB_BLOCK_IDS);

export const DASHBOARD_BLOCK_LABELS: Readonly<Record<SpeciesHubBlockId, string>> = {
  tasks: 'Tasks',
  breedings: 'Breedings',
  cages: 'Cages',
  feed: 'Feed',
  shows: 'Shows',
};

export const DASHBOARD_PRESETS: readonly DashboardPresetDefinition[] = [
  {
    id: 'daily-chores',
    label: 'Daily Chores',
    blocks: ['tasks', 'breedings', 'feed', 'cages'],
  },
  {
    id: 'show-season',
    label: 'Show Season',
    blocks: ['tasks', 'shows', 'breedings'],
  },
  {
    id: 'minimal',
    label: 'Minimal',
    blocks: ['tasks'],
  },
];

/** Tie-break order when multiple presets resolve to the same visible set on a build. */
const PRESET_MATCH_ORDER: readonly SelectableDashboardPresetId[] = [
  'minimal',
  'show-season',
  'daily-chores',
];

const PRESET_MAP: Readonly<Record<SelectableDashboardPresetId, DashboardPresetDefinition>> = {
  'daily-chores': DASHBOARD_PRESETS[0],
  'show-season': DASHBOARD_PRESETS[1],
  minimal: DASHBOARD_PRESETS[2],
};

const PRESET_BLOCK_SETS: Readonly<
  Record<SelectableDashboardPresetId, ReadonlySet<SpeciesHubBlockId>>
> = {
  'daily-chores': new Set<SpeciesHubBlockId>(DASHBOARD_PRESETS[0].blocks),
  'show-season': new Set<SpeciesHubBlockId>(DASHBOARD_PRESETS[1].blocks),
  minimal: new Set<SpeciesHubBlockId>(DASHBOARD_PRESETS[2].blocks),
};

export interface DashboardPresetStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function normalizeSpeciesKey(speciesKey: string): string {
  return typeof speciesKey === 'string' ? speciesKey.trim().toLowerCase() : '';
}

export function getDashboardPresetStorageKey(speciesKey: string): string {
  return `${DASHBOARD_PRESET_STORAGE_KEY_PREFIX}${normalizeSpeciesKey(speciesKey)}`;
}

function isValidHubBlockId(value: unknown): value is SpeciesHubBlockId {
  return typeof value === 'string' && VALID_BLOCK_ID_SET.has(value);
}

/**
 * Reorders `blockId` inside `fullOrder` relative to `visibleOrder` so every up/down/top tap moves
 * the block past its adjacent visible neighbor on the first press while preserving all hidden or
 * disabled blocks' relative positions. Returns `null` if no move is possible.
 */
export function moveVisibleDashboardBlockInOrder(
  fullOrder: readonly SpeciesHubBlockId[],
  visibleOrder: readonly SpeciesHubBlockId[],
  blockId: SpeciesHubBlockId,
  direction: 'up' | 'down' | 'top'
): SpeciesHubBlockId[] | null {
  const visIdx = visibleOrder.indexOf(blockId);
  if (visIdx === -1) return null;

  let targetNeighbor: SpeciesHubBlockId | null = null;
  if (direction === 'top') {
    if (visIdx === 0) return null;
    targetNeighbor = visibleOrder[0];
  } else if (direction === 'up') {
    if (visIdx === 0) return null;
    targetNeighbor = visibleOrder[visIdx - 1];
  } else {
    if (visIdx >= visibleOrder.length - 1) return null;
    targetNeighbor = visibleOrder[visIdx + 1];
  }

  const fromFull = fullOrder.indexOf(blockId);
  const toFull = fullOrder.indexOf(targetNeighbor);
  if (fromFull === -1 || toFull === -1 || fromFull === toFull) return null;

  const next = [...fullOrder];
  const [moved] = next.splice(fromFull, 1);
  next.splice(toFull, 0, moved);
  return next;
}

function fallbackVisibleBlock(
  enabledIds: readonly SpeciesHubBlockId[]
): SpeciesHubBlockId | null {
  if (enabledIds.length === 0) return null;
  return enabledIds.includes('tasks') ? 'tasks' : enabledIds[0];
}

function getEffectivePresetSet(
  presetId: SelectableDashboardPresetId,
  allEnabledIds: readonly SpeciesHubBlockId[]
): Set<SpeciesHubBlockId> {
  const allowed = PRESET_BLOCK_SETS[presetId];
  const result = new Set<SpeciesHubBlockId>();
  if (allowed) {
    for (const id of allEnabledIds) {
      if (allowed.has(id)) result.add(id);
    }
  }
  if (result.size === 0) {
    const fallback = fallbackVisibleBlock(allEnabledIds);
    if (fallback) result.add(fallback);
  }
  return result;
}

function sameBlockSet(
  a: ReadonlySet<SpeciesHubBlockId>,
  b: ReadonlySet<SpeciesHubBlockId>
): boolean {
  if (a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

/**
 * Preserves `enabledOrderedIds` order while removing blocks in `hiddenIds`.
 * Never returns an empty list when `enabledOrderedIds` is non-empty: falls back to `'tasks'`
 * (if enabled) or the first enabled block.
 */
export function resolveVisibleDashboardBlocks(
  enabledOrderedIds: readonly SpeciesHubBlockId[],
  hiddenIds: ReadonlySet<SpeciesHubBlockId>
): SpeciesHubBlockId[] {
  if (enabledOrderedIds.length === 0) return [];
  const visible = enabledOrderedIds.filter((id) => !hiddenIds.has(id));
  if (visible.length > 0) return visible;
  const fallback = fallbackVisibleBlock(enabledOrderedIds);
  return fallback ? [fallback] : [];
}

/**
 * Returns enabled block IDs that should be hidden when applying `presetId`.
 * Never hides `'tasks'`.
 */
export function computeHiddenBlocksForPreset(
  presetId: SelectableDashboardPresetId,
  allEnabledIds: readonly SpeciesHubBlockId[]
): SpeciesHubBlockId[] {
  const visibleSet = getEffectivePresetSet(presetId, allEnabledIds);
  const hidden: SpeciesHubBlockId[] = [];
  for (const id of allEnabledIds) {
    if (id === 'tasks') continue;
    if (!visibleSet.has(id)) hidden.push(id);
  }
  return hidden;
}

/**
 * Matches the current visible set against the 3 presets intersected with `allEnabledIds`, so
 * disabled modules never force `'custom'`. Tie-break order: `'minimal'`, `'show-season'`,
 * `'daily-chores'`.
 */
export function resolveActiveDashboardPreset(
  visibleIds: readonly SpeciesHubBlockId[],
  allEnabledIds: readonly SpeciesHubBlockId[]
): DashboardPresetId {
  if (allEnabledIds.length === 0) return 'custom';
  const enabledSet = new Set<SpeciesHubBlockId>(allEnabledIds);
  const visibleSet = new Set<SpeciesHubBlockId>();
  for (const id of visibleIds) {
    if (enabledSet.has(id)) visibleSet.add(id);
  }

  for (const presetId of PRESET_MATCH_ORDER) {
    const presetSet = getEffectivePresetSet(presetId, allEnabledIds);
    if (sameBlockSet(visibleSet, presetSet)) {
      return presetId;
    }
  }
  return 'custom';
}

/**
 * Builds a short plain-English caption for a preset strictly from `allEnabledIds` so disabled
 * module names never appear in the UI.
 */
export function formatDashboardPresetCaption(
  presetId: SelectableDashboardPresetId,
  allEnabledIds: readonly SpeciesHubBlockId[]
): string {
  const effectiveSet = getEffectivePresetSet(presetId, allEnabledIds);
  const presetBlocks = PRESET_MAP[presetId]?.blocks ?? [];
  const presetSet = PRESET_BLOCK_SETS[presetId];
  const orderedLabels: string[] = [];
  for (const id of presetBlocks) {
    if (effectiveSet.has(id)) orderedLabels.push(DASHBOARD_BLOCK_LABELS[id]);
  }
  for (const id of allEnabledIds) {
    if (effectiveSet.has(id) && (!presetSet || !presetSet.has(id))) {
      orderedLabels.push(DASHBOARD_BLOCK_LABELS[id]);
    }
  }
  if (orderedLabels.length === 0) return 'No blocks enabled';
  if (orderedLabels.length === 1) return `${orderedLabels[0]} only`;
  return orderedLabels.join(' + ');
}

function getDefaultStorage(): DashboardPresetStorageLike | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function loadDashboardHiddenBlocks(
  speciesKey: string,
  storage: DashboardPresetStorageLike | null | undefined = getDefaultStorage()
): SpeciesHubBlockId[] {
  if (!storage) return [];
  const normalized = normalizeSpeciesKey(speciesKey);
  if (!normalized) return [];
  try {
    const raw = storage.getItem(getDashboardPresetStorageKey(normalized));
    if (typeof raw !== 'string' || !raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<SpeciesHubBlockId>();
    const valid: SpeciesHubBlockId[] = [];
    for (const item of parsed) {
      if (isValidHubBlockId(item) && !seen.has(item)) {
        seen.add(item);
        valid.push(item);
      }
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveDashboardHiddenBlocks(
  speciesKey: string,
  hiddenIds: readonly SpeciesHubBlockId[],
  storage: DashboardPresetStorageLike | null | undefined = getDefaultStorage()
): boolean {
  if (!storage) return false;
  const normalized = normalizeSpeciesKey(speciesKey);
  if (!normalized) return false;
  const seen = new Set<SpeciesHubBlockId>();
  const sanitized: SpeciesHubBlockId[] = [];
  for (const id of hiddenIds) {
    if (isValidHubBlockId(id) && !seen.has(id)) {
      seen.add(id);
      sanitized.push(id);
    }
  }
  try {
    storage.setItem(getDashboardPresetStorageKey(normalized), JSON.stringify(sanitized));
    return true;
  } catch {
    return false;
  }
}
