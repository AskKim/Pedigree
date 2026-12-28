/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Pure helpers for tagging offloaded animal bundles with short personal notes and searching inside a bundle before restoring.
 * PART 2 — FOR AI / DEVELOPERS: Zero DOM/React/fflate imports (never imports backupVaultMerge.ts). Prototype-safe tag map backed by localStorage try/catch.
 */

export const COLD_STORE_TAGS_STORAGE_KEY = 'pedigree.coldStoreTags.v1';
export const MAX_COLD_STORE_TAG_LENGTH = 40;
export const MAX_COLD_STORE_PEEK_ROWS = 50;

const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/g;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function sanitizeColdStoreTag(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(CONTROL_CHAR_PATTERN, '').trim().slice(0, MAX_COLD_STORE_TAG_LENGTH);
}

function createEmptyTagMap(): Record<string, string> {
  return Object.create(null) as Record<string, string>;
}

function isSafeTagKey(key: string): boolean {
  return key.length > 0 && !FORBIDDEN_KEYS.has(key);
}

export function parseColdStoreTagMap(rawJson: string | null): Record<string, string> {
  const result = createEmptyTagMap();
  if (!rawJson) return result;
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return result;
    }
    for (const [rawKey, rawVal] of Object.entries(parsed as Record<string, unknown>)) {
      const key = rawKey.trim();
      if (!isSafeTagKey(key)) continue;
      const tag = sanitizeColdStoreTag(rawVal);
      if (tag) {
        result[key] = tag;
      }
    }
    return result;
  } catch {
    return result;
  }
}

function getDefaultStorage(): Pick<Storage, 'getItem' | 'setItem'> | undefined {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : undefined;
  } catch {
    return undefined;
  }
}

export function loadColdStoreTags(
  storage: Pick<Storage, 'getItem'> | undefined = getDefaultStorage()
): Record<string, string> {
  if (!storage) return createEmptyTagMap();
  try {
    return parseColdStoreTagMap(storage.getItem(COLD_STORE_TAGS_STORAGE_KEY));
  } catch {
    return createEmptyTagMap();
  }
}

export function saveColdStoreTag(
  coldKey: string,
  rawTag: string,
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = getDefaultStorage()
): { ok: boolean; tags: Record<string, string> } {
  const current = loadColdStoreTags(storage);
  const key = coldKey.trim();
  if (!isSafeTagKey(key)) {
    return { ok: false, tags: current };
  }
  const tag = sanitizeColdStoreTag(rawTag);
  const next = createEmptyTagMap();
  for (const [k, v] of Object.entries(current)) {
    if (isSafeTagKey(k) && k !== key) {
      next[k] = v;
    }
  }
  if (tag) {
    next[key] = tag;
  }
  if (!storage) {
    return { ok: false, tags: next };
  }
  try {
    storage.setItem(COLD_STORE_TAGS_STORAGE_KEY, JSON.stringify(next));
    return { ok: true, tags: next };
  } catch {
    return { ok: false, tags: next };
  }
}

function safeLower(raw: unknown): string {
  return typeof raw === 'string' ? raw.toLowerCase() : '';
}

export function filterColdStorePreviewAnimals<
  T extends {
    name?: string;
    tattoo?: string;
    species?: string;
    breed?: string;
    variety?: string;
  },
>(
  animals: readonly T[],
  query: string,
  limit: number = MAX_COLD_STORE_PEEK_ROWS
): { items: T[]; totalMatches: number; hiddenCount: number } {
  const q = safeLower(query).trim();
  const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : MAX_COLD_STORE_PEEK_ROWS;
  const items: T[] = [];
  let totalMatches = 0;

  for (const animal of animals) {
    if (!animal || typeof animal !== 'object') continue;
    const matches =
      !q ||
      safeLower(animal.name).includes(q) ||
      safeLower(animal.tattoo).includes(q) ||
      safeLower(animal.species).includes(q) ||
      safeLower(animal.breed).includes(q) ||
      safeLower(animal.variety).includes(q);
    if (matches) {
      totalMatches += 1;
      if (items.length < safeLimit) {
        items.push(animal);
      }
    }
  }

  return {
    items,
    totalMatches,
    hiddenCount: Math.max(0, totalMatches - items.length),
  };
}
