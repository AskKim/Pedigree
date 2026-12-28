/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Remembers your last list filter and lets you save named 1-tap views
 * (like "For Sale" or "Active Withdrawal") per species, keeping sample herd views separate.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure TypeScript scoped saved-views helper with zero livestock or React/DOM imports.
 * Storage is accessed only through an optional adapter (falling back to a guarded
 * `localStorage` lookup when present).
 */

import { randomHexToken } from '@engine/primitives/randomToken';

export const HERD_SAVED_VIEWS_STORAGE_KEY = 'pedigree.herd.savedViews.v1';
export const MAX_SAVED_VIEWS_PER_SCOPE = 12;
export const MAX_SAVED_VIEW_NAME_LENGTH = 40;

export interface SavedViewRecord<TFilter> {
  id: string;
  name: string;
  filter: TFilter;
  createdAt: string;
}

export interface ScopedSavedViewsStore<TFilter> {
  version: 1;
  lastByScope: Record<string, TFilter>;
  presetsByScope: Record<string, SavedViewRecord<TFilter>[]>;
}

export interface SavedViewsStorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface PersistSavedViewsResult {
  ok: boolean;
  quotaExceeded: boolean;
  warning?: string;
}

export type UpsertPresetViewResult<TFilter> =
  | {
      ok: true;
      store: ScopedSavedViewsStore<TFilter>;
      record: SavedViewRecord<TFilter>;
      updated: boolean;
    }
  | {
      ok: false;
      reason: 'empty_name' | 'limit_reached';
      message: string;
      store: ScopedSavedViewsStore<TFilter>;
    };

export interface DeletePresetViewResult<TFilter> {
  store: ScopedSavedViewsStore<TFilter>;
  deleted: SavedViewRecord<TFilter> | null;
}

const warnedStorageKeys = new Set<string>();

function getDefaultStorage(): SavedViewsStorageAdapter | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function makePresetId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `view-${crypto.randomUUID()}`;
    }
  } catch {
    // Fall through to timestamp + random hex token.
  }
  return `view-${Date.now().toString(36)}-${randomHexToken(4)}`;
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as { name?: string; code?: number };
  return (
    candidate.name === 'QuotaExceededError' ||
    candidate.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    candidate.code === 22 ||
    candidate.code === 1014
  );
}

/** Normalizes a scope key and keeps sample-herd views isolated from real-herd views. */
export function resolveSavedViewsScope(
  speciesId?: string | null,
  isSampleHerd = false
): string {
  const normalized = (speciesId ?? '').trim().toLowerCase() || 'default';
  if (normalized.startsWith('sample:')) return normalized;
  if (normalized.startsWith('real:')) {
    return isSampleHerd ? `sample:${normalized.slice(5) || 'default'}` : normalized;
  }
  return isSampleHerd ? `sample:${normalized}` : `real:${normalized}`;
}

export function createEmptySavedViewsStore<TFilter>(): ScopedSavedViewsStore<TFilter> {
  return {
    version: 1,
    lastByScope: {},
    presetsByScope: {},
  };
}

/** Cleans a saved view name: strips control characters, trims, and caps at 40 characters. */
export function normalizeSavedViewName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let cleaned = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      cleaned += raw[i];
    } else if (code === 0x09 || code === 0x0a || code === 0x0d) {
      cleaned += ' ';
    }
  }
  return cleaned.replace(/\s+/g, ' ').trim().slice(0, MAX_SAVED_VIEW_NAME_LENGTH).trim();
}

const FORBIDDEN_SCOPE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isSafeScopeKey(scope: string): boolean {
  const trimmed = scope.trim();
  return Boolean(trimmed) && !FORBIDDEN_SCOPE_KEYS.has(trimmed);
}

export function loadSavedViews<TFilter>(
  key: string,
  sanitize: (raw: unknown) => TFilter,
  storage?: SavedViewsStorageAdapter | null
): ScopedSavedViewsStore<TFilter> {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return createEmptySavedViewsStore<TFilter>();

  let rawText: string | null = null;
  try {
    rawText = target.getItem(key);
  } catch {
    return createEmptySavedViewsStore<TFilter>();
  }
  if (!rawText) return createEmptySavedViewsStore<TFilter>();

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return createEmptySavedViewsStore<TFilter>();
  }

  if (!isPlainObject(parsed) || parsed.version !== 1) {
    return createEmptySavedViewsStore<TFilter>();
  }

  const lastByScope: Record<string, TFilter> = {};
  if (isPlainObject(parsed.lastByScope)) {
    for (const [scope, rawFilter] of Object.entries(parsed.lastByScope)) {
      if (!isSafeScopeKey(scope)) continue;
      lastByScope[scope] = sanitize(rawFilter);
    }
  }

  const presetsByScope: Record<string, SavedViewRecord<TFilter>[]> = {};
  if (isPlainObject(parsed.presetsByScope)) {
    for (const [scope, rawList] of Object.entries(parsed.presetsByScope)) {
      if (!isSafeScopeKey(scope) || !Array.isArray(rawList)) continue;
      const seenIds = new Set<string>();
      const cleanList: SavedViewRecord<TFilter>[] = [];
      for (const item of rawList) {
        if (cleanList.length >= MAX_SAVED_VIEWS_PER_SCOPE) break;
        if (!isPlainObject(item)) continue;
        const name = normalizeSavedViewName(item.name);
        if (!name) continue;
        const rawId = typeof item.id === 'string' ? item.id.trim().slice(0, 120) : '';
        const id = rawId && !seenIds.has(rawId) ? rawId : makePresetId();
        seenIds.add(id);
        const createdAt =
          typeof item.createdAt === 'string' && item.createdAt.trim()
            ? item.createdAt.trim().slice(0, 48)
            : new Date().toISOString();
        cleanList.push({
          id,
          name,
          filter: sanitize(item.filter),
          createdAt,
        });
      }
      if (cleanList.length > 0) {
        presetsByScope[scope] = cleanList;
      }
    }
  }

  return {
    version: 1,
    lastByScope,
    presetsByScope,
  };
}

export function persistSavedViews<TFilter>(
  key: string,
  store: ScopedSavedViewsStore<TFilter>,
  storage?: SavedViewsStorageAdapter | null
): PersistSavedViewsResult {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return { ok: false, quotaExceeded: false };

  try {
    target.setItem(key, JSON.stringify(store));
    warnedStorageKeys.delete(key);
    return { ok: true, quotaExceeded: false };
  } catch (err) {
    const quota = isQuotaError(err);
    const shouldWarn = !warnedStorageKeys.has(key);
    if (shouldWarn) {
      warnedStorageKeys.add(key);
    }
    const warning = shouldWarn
      ? quota
        ? 'Device storage is full. Saved views are kept for this session only.'
        : 'Could not save views to device storage. Changes are kept for this session only.'
      : undefined;
    return { ok: false, quotaExceeded: quota, warning };
  }
}

export function saveLastView<TFilter>(
  store: ScopedSavedViewsStore<TFilter>,
  scope: string,
  filter: TFilter
): ScopedSavedViewsStore<TFilter> {
  if (!isSafeScopeKey(scope)) return store;
  return {
    ...store,
    lastByScope: {
      ...store.lastByScope,
      [scope]: filter,
    },
  };
}

export function upsertPresetView<TFilter>(
  store: ScopedSavedViewsStore<TFilter>,
  scope: string,
  name: string,
  filter: TFilter,
  id?: string,
  nowIso?: string
): UpsertPresetViewResult<TFilter> {
  const cleanName = normalizeSavedViewName(name);
  if (!cleanName) {
    return {
      ok: false,
      reason: 'empty_name',
      message: 'Enter a name for this view.',
      store,
    };
  }
  if (!isSafeScopeKey(scope)) {
    return {
      ok: false,
      reason: 'empty_name',
      message: 'Could not save this view for the current herd.',
      store,
    };
  }

  const existing = store.presetsByScope[scope] ?? [];
  const targetId = id?.trim().slice(0, 120);
  const matchIndex = targetId ? existing.findIndex((item) => item.id === targetId) : -1;

  if (matchIndex >= 0) {
    const prev = existing[matchIndex];
    const record: SavedViewRecord<TFilter> = {
      ...prev,
      name: cleanName,
      filter,
    };
    const nextList = existing.map((item, idx) => (idx === matchIndex ? record : item));
    return {
      ok: true,
      updated: true,
      record,
      store: {
        ...store,
        presetsByScope: {
          ...store.presetsByScope,
          [scope]: nextList,
        },
      },
    };
  }

  if (existing.length >= MAX_SAVED_VIEWS_PER_SCOPE) {
    return {
      ok: false,
      reason: 'limit_reached',
      message: `You can save up to ${MAX_SAVED_VIEWS_PER_SCOPE} views per species. Delete one to add another.`,
      store,
    };
  }

  const record: SavedViewRecord<TFilter> = {
    id: targetId || makePresetId(),
    name: cleanName,
    filter,
    createdAt: nowIso && nowIso.trim() ? nowIso.trim().slice(0, 48) : new Date().toISOString(),
  };

  return {
    ok: true,
    updated: false,
    record,
    store: {
      ...store,
      presetsByScope: {
        ...store.presetsByScope,
        [scope]: [...existing, record],
      },
    },
  };
}

export function deletePresetView<TFilter>(
  store: ScopedSavedViewsStore<TFilter>,
  scope: string,
  id: string
): DeletePresetViewResult<TFilter> {
  const existing = store.presetsByScope[scope] ?? [];
  const deleted = existing.find((item) => item.id === id) ?? null;
  if (!deleted) return { store, deleted: null };

  const nextList = existing.filter((item) => item.id !== id);
  const nextPresetsByScope = { ...store.presetsByScope };
  if (nextList.length > 0) {
    nextPresetsByScope[scope] = nextList;
  } else {
    delete nextPresetsByScope[scope];
  }

  return {
    deleted,
    store: {
      ...store,
      presetsByScope: nextPresetsByScope,
    },
  };
}
