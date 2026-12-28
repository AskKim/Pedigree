/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The herd screen's filter, sort and bulk-selection state in one place — the
 * search box, the status scope (Active or Archived), the filter tab, the sort order, the carrier
 * filters and the ticked animals.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * IMP-526. One action-typed reducer for the seven pieces of list state that were separate
 * `useState` calls in `HerdScreen`, with the same names, the same initial values and memoised
 * setters that accept a plain value or an updater — the pattern `useAnimalEditorForm` uses.
 */

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { resolveStateUpdate as resolve } from '@utils/browserUiHelpers';
import { HerdCarrierFilterMode } from '../../domain/carrierGenetics';
import {
  deletePresetView,
  HERD_SAVED_VIEWS_STORAGE_KEY,
  loadSavedViews,
  persistSavedViews,
  saveLastView,
  upsertPresetView,
  type SavedViewRecord,
  type ScopedSavedViewsStore,
} from '../../domain/savedViews';

/**
 * Which records the herd list is scoped to; the category tabs filter inside it.
 * `Active` is the working herd, `Cull` is the animals waiting to be sold or finished, and
 * `Archived` keeps retired, sold, deceased and pedigree-only records.
 */
export type HerdStatusFilter = 'Active' | 'Cull' | 'Archived';

/**
 * The category tab: `all` means every type within the chosen status, so a click on the pressed
 * category clears back to it.
 */
export type HerdFilterTab =
  | 'all'
  | 'Male'
  | 'Female'
  | 'Kit'
  | 'Junior'
  | 'Adult'
  | 'ForSale'
  | 'Sample'
  | 'Withdrawal'
  | 'NeedsAttention'
  | 'NeedsFix'
  | 'Conflicts';

export type HerdSortOption =
  | 'default'
  | 'conflicts_first'
  | 'withdrawal_soonest'
  | 'name'
  | 'tattoo'
  | 'newest_dob'
  | 'breed';

export interface PersistedHerdFilter {
  statusFilter: HerdStatusFilter;
  filterKey: HerdFilterTab;
  sortBy: HerdSortOption;
  carrierFilterMode: HerdCarrierFilterMode;
  carrierTraitQuery: string;
  query?: string;
  missingPhotoOnly?: boolean;
  pendingPedigreeOnly?: boolean;
}

const VALID_STATUS_FILTERS: ReadonlySet<string> = new Set<HerdStatusFilter>([
  'Active',
  'Cull',
  'Archived',
]);

const VALID_FILTER_TABS: ReadonlySet<string> = new Set<HerdFilterTab>([
  'all',
  'Male',
  'Female',
  'Kit',
  'Junior',
  'Adult',
  'ForSale',
  'Sample',
  'Withdrawal',
  'NeedsAttention',
  'NeedsFix',
  'Conflicts',
]);

const VALID_SORT_OPTIONS: ReadonlySet<string> = new Set<HerdSortOption>([
  'default',
  'conflicts_first',
  'withdrawal_soonest',
  'name',
  'tattoo',
  'newest_dob',
  'breed',
]);

const VALID_CARRIER_MODES: ReadonlySet<string> = new Set<HerdCarrierFilterMode>([
  'all',
  'any_risk',
  'confirmed',
  'suspected',
  'lineage_potential',
  'cleared',
]);

function sanitizeQueryString(raw: unknown, maxLength = 120): string {
  if (typeof raw !== 'string') return '';
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) out += raw[i];
  }
  return out.trim().slice(0, maxLength);
}

/** Validates each persisted filter field individually so one stale value never drops a whole view. */
export function sanitizePersistedHerdFilter(
  raw: unknown,
  defaultFilterKey: HerdFilterTab = 'all',
  defaultSortBy: HerdSortOption = 'default'
): PersistedHerdFilter {
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const statusFilter: HerdStatusFilter =
    typeof obj.statusFilter === 'string' && VALID_STATUS_FILTERS.has(obj.statusFilter)
      ? (obj.statusFilter as HerdStatusFilter)
      : 'Active';

  const filterKey: HerdFilterTab =
    typeof obj.filterKey === 'string' && VALID_FILTER_TABS.has(obj.filterKey)
      ? (obj.filterKey as HerdFilterTab)
      : defaultFilterKey;

  const sortBy: HerdSortOption =
    typeof obj.sortBy === 'string' && VALID_SORT_OPTIONS.has(obj.sortBy)
      ? (obj.sortBy as HerdSortOption)
      : defaultSortBy;

  const carrierFilterMode: HerdCarrierFilterMode =
    typeof obj.carrierFilterMode === 'string' && VALID_CARRIER_MODES.has(obj.carrierFilterMode)
      ? (obj.carrierFilterMode as HerdCarrierFilterMode)
      : 'all';

  const carrierTraitQuery = sanitizeQueryString(obj.carrierTraitQuery);
  const missingPhotoOnly = obj.missingPhotoOnly === true;
  const pendingPedigreeOnly = obj.pendingPedigreeOnly === true;
  const hasQuery = typeof obj.query === 'string';
  const cleanQuery = hasQuery ? sanitizeQueryString(obj.query) : '';

  const result: PersistedHerdFilter = {
    statusFilter,
    filterKey,
    sortBy,
    carrierFilterMode,
    carrierTraitQuery,
    missingPhotoOnly,
    pendingPedigreeOnly,
  };
  if (hasQuery && cleanQuery) {
    result.query = cleanQuery;
  }
  return result;
}

interface HerdFilterState {
  query: string;
  statusFilter: HerdStatusFilter;
  filterKey: HerdFilterTab;
  sortBy: HerdSortOption;
  carrierFilterMode: HerdCarrierFilterMode;
  carrierTraitQuery: string;
  missingPhotoOnly: boolean;
  pendingPedigreeOnly: boolean;
  checkedIds: string[];
  confirmBatchDelete: boolean;
}

type Setter<T> = (value: T | ((prev: T) => T)) => void;

type HerdFilterSetters = {
  setQuery: Setter<string>;
  setStatusFilter: Setter<HerdStatusFilter>;
  setFilterKey: Setter<HerdFilterTab>;
  setSortBy: Setter<HerdSortOption>;
  setCarrierFilterMode: Setter<HerdCarrierFilterMode>;
  setCarrierTraitQuery: Setter<string>;
  setMissingPhotoOnly: Setter<boolean>;
  setPendingPedigreeOnly: Setter<boolean>;
  setCheckedIds: Setter<string[]>;
  setConfirmBatchDelete: Setter<boolean>;
};

type HerdFilterAction =
  | { type: 'query'; value: string | ((prev: string) => string) }
  | {
      type: 'statusFilter';
      value: HerdStatusFilter | ((prev: HerdStatusFilter) => HerdStatusFilter);
    }
  | { type: 'filterKey'; value: HerdFilterTab | ((prev: HerdFilterTab) => HerdFilterTab) }
  | { type: 'sortBy'; value: HerdSortOption | ((prev: HerdSortOption) => HerdSortOption) }
  | {
      type: 'carrierFilterMode';
      value: HerdCarrierFilterMode | ((prev: HerdCarrierFilterMode) => HerdCarrierFilterMode);
    }
  | { type: 'carrierTraitQuery'; value: string | ((prev: string) => string) }
  | { type: 'missingPhotoOnly'; value: boolean | ((prev: boolean) => boolean) }
  | { type: 'pendingPedigreeOnly'; value: boolean | ((prev: boolean) => boolean) }
  | { type: 'checkedIds'; value: string[] | ((prev: string[]) => string[]) }
  | { type: 'confirmBatchDelete'; value: boolean | ((prev: boolean) => boolean) }
  | {
      type: 'applyFilter';
      filter: PersistedHerdFilter;
      clearSelection?: boolean;
      applyQuery?: boolean;
    };

function herdFilterReducer(state: HerdFilterState, action: HerdFilterAction): HerdFilterState {
  switch (action.type) {
    case 'query':
      return { ...state, query: resolve(state.query, action.value) };
    case 'statusFilter':
      return { ...state, statusFilter: resolve(state.statusFilter, action.value) };
    case 'filterKey':
      return { ...state, filterKey: resolve(state.filterKey, action.value) };
    case 'sortBy':
      return { ...state, sortBy: resolve(state.sortBy, action.value) };
    case 'carrierFilterMode':
      return { ...state, carrierFilterMode: resolve(state.carrierFilterMode, action.value) };
    case 'carrierTraitQuery':
      return { ...state, carrierTraitQuery: resolve(state.carrierTraitQuery, action.value) };
    case 'missingPhotoOnly':
      return { ...state, missingPhotoOnly: resolve(state.missingPhotoOnly, action.value) };
    case 'pendingPedigreeOnly':
      return { ...state, pendingPedigreeOnly: resolve(state.pendingPedigreeOnly, action.value) };
    case 'checkedIds':
      return { ...state, checkedIds: resolve(state.checkedIds, action.value) };
    case 'confirmBatchDelete':
      return { ...state, confirmBatchDelete: resolve(state.confirmBatchDelete, action.value) };
    case 'applyFilter':
      return {
        ...state,
        query: action.applyQuery ? (action.filter.query ?? '') : '',
        statusFilter: action.filter.statusFilter,
        filterKey: action.filter.filterKey,
        sortBy: action.filter.sortBy,
        carrierFilterMode: action.filter.carrierFilterMode,
        carrierTraitQuery: action.filter.carrierTraitQuery,
        missingPhotoOnly: action.filter.missingPhotoOnly === true,
        pendingPedigreeOnly: action.filter.pendingPedigreeOnly === true,
        checkedIds: action.clearSelection ? [] : state.checkedIds,
        confirmBatchDelete: action.clearSelection ? false : state.confirmBatchDelete,
      };
  }
}

const INITIAL: HerdFilterState = {
  query: '',
  statusFilter: 'Active',
  filterKey: 'all',
  sortBy: 'default',
  carrierFilterMode: 'all',
  carrierTraitQuery: '',
  missingPhotoOnly: false,
  pendingPedigreeOnly: false,
  checkedIds: [],
  confirmBatchDelete: false,
};

function toRememberedFilter(state: HerdFilterState): PersistedHerdFilter {
  return {
    statusFilter: state.statusFilter,
    filterKey: state.filterKey,
    sortBy: state.sortBy,
    carrierFilterMode: state.carrierFilterMode,
    carrierTraitQuery: sanitizeQueryString(state.carrierTraitQuery),
    missingPhotoOnly: state.missingPhotoOnly,
    pendingPedigreeOnly: state.pendingPedigreeOnly,
  };
}

function buildInitialState(
  store: ScopedSavedViewsStore<PersistedHerdFilter>,
  scope: string,
  defaultFilterKey: HerdFilterTab,
  defaultSortBy: HerdSortOption
): HerdFilterState {
  const saved = store.lastByScope[scope];
  if (!saved) {
    return { ...INITIAL, filterKey: defaultFilterKey, sortBy: defaultSortBy };
  }
  const clean = sanitizePersistedHerdFilter(saved, defaultFilterKey, defaultSortBy);
  return {
    ...INITIAL,
    statusFilter: clean.statusFilter,
    filterKey: clean.filterKey,
    sortBy: clean.sortBy,
    carrierFilterMode: clean.carrierFilterMode,
    carrierTraitQuery: clean.carrierTraitQuery,
    missingPhotoOnly: clean.missingPhotoOnly === true,
    pendingPedigreeOnly: clean.pendingPedigreeOnly === true,
  };
}

export type SavePresetOutcome =
  | { ok: true; record: SavedViewRecord<PersistedHerdFilter>; updated: boolean }
  | { ok: false; message: string };

function serializeRememberedKey(scope: string, filter: PersistedHerdFilter): string {
  return `${scope}\u0000${filter.statusFilter}\u0000${filter.filterKey}\u0000${filter.sortBy}\u0000${filter.carrierFilterMode}\u0000${filter.carrierTraitQuery}\u0000${filter.missingPhotoOnly ? '1' : '0'}\u0000${filter.pendingPedigreeOnly ? '1' : '0'}`;
}

export function useHerdFilterState(
  defaultFilterKey: HerdFilterTab,
  defaultSortBy: HerdSortOption = 'default',
  speciesScope = 'default'
) {
  const normalizedScope = speciesScope.trim() || 'default';
  const sanitizeRef = useRef((raw: unknown) =>
    sanitizePersistedHerdFilter(raw, defaultFilterKey, defaultSortBy)
  );
  sanitizeRef.current = (raw: unknown) =>
    sanitizePersistedHerdFilter(raw, defaultFilterKey, defaultSortBy);

  const [savedStore, setSavedStore] = useState<ScopedSavedViewsStore<PersistedHerdFilter>>(() =>
    loadSavedViews(HERD_SAVED_VIEWS_STORAGE_KEY, (raw) =>
      sanitizePersistedHerdFilter(raw, defaultFilterKey, defaultSortBy)
    )
  );
  const storeRef = useRef(savedStore);
  storeRef.current = savedStore;

  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [savedViewWarning, setSavedViewWarning] = useState<string | null>(null);

  const [state, dispatch] = useReducer(
    herdFilterReducer,
    null,
    () => buildInitialState(savedStore, normalizedScope, defaultFilterKey, defaultSortBy)
  );
  const stateRef = useRef(state);
  stateRef.current = state;

  const prevScopeRef = useRef(normalizedScope);
  const storageDegradedRef = useRef(false);
  const lastSyncedSigRef = useRef(
    serializeRememberedKey(normalizedScope, toRememberedFilter(state))
  );

  const readLatestStore = useCallback((): ScopedSavedViewsStore<PersistedHerdFilter> => {
    // When device storage is full or unavailable, keep the in-memory store as the source of truth.
    if (storageDegradedRef.current) {
      return storeRef.current;
    }
    const loaded = loadSavedViews(HERD_SAVED_VIEWS_STORAGE_KEY, (raw) =>
      sanitizeRef.current(raw)
    );
    if (
      Object.keys(loaded.lastByScope).length === 0 &&
      Object.keys(loaded.presetsByScope).length === 0 &&
      (Object.keys(storeRef.current.lastByScope).length > 0 ||
        Object.keys(storeRef.current.presetsByScope).length > 0)
    ) {
      return storeRef.current;
    }
    return loaded;
  }, []);

  const commitStore = useCallback(
    (next: ScopedSavedViewsStore<PersistedHerdFilter>) => {
      storeRef.current = next;
      setSavedStore(next);
      const persisted = persistSavedViews(HERD_SAVED_VIEWS_STORAGE_KEY, next);
      storageDegradedRef.current = !persisted.ok;
      if (persisted.warning) {
        setSavedViewWarning(persisted.warning);
      } else if (persisted.ok) {
        setSavedViewWarning(null);
      }
    },
    []
  );

  // Sync saved presets across open tabs without overwriting current filters.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== HERD_SAVED_VIEWS_STORAGE_KEY) return;
      const latest = loadSavedViews(HERD_SAVED_VIEWS_STORAGE_KEY, (raw) =>
        sanitizeRef.current(raw)
      );
      storageDegradedRef.current = false;
      storeRef.current = latest;
      setSavedStore(latest);
    };
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  // Restore last view and clear selection when switching species or sample/real scope.
  useEffect(() => {
    if (prevScopeRef.current === normalizedScope) return;
    prevScopeRef.current = normalizedScope;
    const latest = readLatestStore();
    storeRef.current = latest;
    setSavedStore(latest);
    const saved = latest.lastByScope[normalizedScope];
    const nextFilter: PersistedHerdFilter = saved
      ? sanitizeRef.current(saved)
      : {
          statusFilter: 'Active',
          filterKey: defaultFilterKey,
          sortBy: defaultSortBy,
          carrierFilterMode: 'all',
          carrierTraitQuery: '',
          missingPhotoOnly: false,
          pendingPedigreeOnly: false,
        };
    lastSyncedSigRef.current = serializeRememberedKey(normalizedScope, nextFilter);
    setActivePresetId(null);
    dispatch({ type: 'applyFilter', filter: nextFilter, clearSelection: true, applyQuery: false });
  }, [normalizedScope, defaultFilterKey, defaultSortBy, readLatestStore]);

  // Remember last active filter/sort per scope (never persists checkedIds or search query).
  useEffect(() => {
    if (prevScopeRef.current !== normalizedScope) return;
    const remembered = toRememberedFilter(state);
    const sig = serializeRememberedKey(normalizedScope, remembered);
    if (sig === lastSyncedSigRef.current) return;
    lastSyncedSigRef.current = sig;
    const next = saveLastView(readLatestStore(), normalizedScope, remembered);
    commitStore(next);
  }, [
    normalizedScope,
    state.statusFilter,
    state.filterKey,
    state.sortBy,
    state.carrierFilterMode,
    state.carrierTraitQuery,
    state.missingPhotoOnly,
    state.pendingPedigreeOnly,
    readLatestStore,
    commitStore,
  ]);

  const setters = useMemo<HerdFilterSetters>(
    () => ({
      setQuery: (value) => {
        setActivePresetId(null);
        dispatch({ type: 'query', value });
      },
      setStatusFilter: (value) => {
        setActivePresetId(null);
        dispatch({ type: 'statusFilter', value });
      },
      setFilterKey: (value) => {
        setActivePresetId(null);
        dispatch({ type: 'filterKey', value });
      },
      setSortBy: (value) => {
        setActivePresetId(null);
        dispatch({ type: 'sortBy', value });
      },
      setCarrierFilterMode: (value) => {
        setActivePresetId(null);
        dispatch({ type: 'carrierFilterMode', value });
      },
      setCarrierTraitQuery: (value) => {
        setActivePresetId(null);
        dispatch({ type: 'carrierTraitQuery', value });
      },
      setMissingPhotoOnly: (value) => {
        setActivePresetId(null);
        dispatch({ type: 'missingPhotoOnly', value });
      },
      setPendingPedigreeOnly: (value) => {
        setActivePresetId(null);
        dispatch({ type: 'pendingPedigreeOnly', value });
      },
      setCheckedIds: (value) => dispatch({ type: 'checkedIds', value }),
      setConfirmBatchDelete: (value) => dispatch({ type: 'confirmBatchDelete', value }),
    }),
    [dispatch]
  );

  const savedPresets = useMemo(
    () => savedStore.presetsByScope[normalizedScope] ?? [],
    [savedStore, normalizedScope]
  );

  const saveCurrentAsPreset = useCallback(
    (name: string, includeSearch = false): SavePresetOutcome => {
      const current = stateRef.current;
      const filter = toRememberedFilter(current);
      if (includeSearch) {
        const cleanQuery = sanitizeQueryString(current.query);
        if (cleanQuery) {
          filter.query = cleanQuery;
        }
      }
      const result = upsertPresetView(readLatestStore(), normalizedScope, name, filter);
      if (!result.ok) {
        return { ok: false, message: result.message };
      }
      commitStore(result.store);
      setActivePresetId(result.record.id);
      return { ok: true, record: result.record, updated: result.updated };
    },
    [normalizedScope, readLatestStore, commitStore]
  );

  const applyPreset = useCallback(
    (id: string): SavedViewRecord<PersistedHerdFilter> | null => {
      const latest = readLatestStore();
      const presets = latest.presetsByScope[normalizedScope] ?? [];
      const found = presets.find((item) => item.id === id);
      if (!found) return null;
      const clean = sanitizeRef.current(found.filter);
      setActivePresetId(found.id);
      dispatch({
        type: 'applyFilter',
        filter: clean,
        clearSelection: false,
        applyQuery: clean.query !== undefined,
      });
      return found;
    },
    [normalizedScope, readLatestStore]
  );

  const deletePreset = useCallback(
    (id: string): SavedViewRecord<PersistedHerdFilter> | null => {
      const result = deletePresetView(readLatestStore(), normalizedScope, id);
      if (!result.deleted) return null;
      commitStore(result.store);
      setActivePresetId((prev) => (prev === id ? null : prev));
      return result.deleted;
    },
    [normalizedScope, readLatestStore, commitStore]
  );

  return {
    ...state,
    ...setters,
    savedPresets,
    activePresetId,
    savedViewWarning,
    saveCurrentAsPreset,
    applyPreset,
    deletePreset,
  };
}
