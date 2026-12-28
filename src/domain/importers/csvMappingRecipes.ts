/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Saves and re-applies named spreadsheet column-mapping recipes so repeat
 * imports restore every matching column override in one tap.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * WO-37. Pure domain helper (zero DOM/React imports). Validates keys against prototype pollution
 * and values against the exact `CsvColumnMappingSelection` union.
 */

import { isSafeRecordKey } from '../inputSanitization';
import { CSV_TARGET_FIELD_OPTIONS } from './csvColumnMapper';
import type { CsvColumnMappingSelection } from './importerTypes';

export const CSV_MAPPING_RECIPES_STORAGE_KEY = 'pedigree.csvMappingRecipes.v1';
export const MAX_CSV_MAPPING_RECIPES = 15;
export const MAX_RECIPE_NAME_LENGTH = 40;

export interface CsvMappingRecipe {
  id: string;
  name: string;
  mapping: Record<string, CsvColumnMappingSelection>;
  savedAt: string;
}

export type UpsertRecipeResult =
  | { ok: true; recipe: CsvMappingRecipe; recipes: CsvMappingRecipe[]; updated: boolean }
  | { ok: false; error: string; recipes: CsvMappingRecipe[] };

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

const ALLOWED_SELECTIONS = new Set<string>([
  '__ignore__',
  ...CSV_TARGET_FIELD_OPTIONS.map((option) => option.key),
]);

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/g;

function sanitizeRecipeName(raw: string): string {
  return raw.replace(CONTROL_CHAR_PATTERN, '').trim().slice(0, MAX_RECIPE_NAME_LENGTH);
}

function isSafeHeaderKey(key: string): boolean {
  if (!key || !key.trim()) return false;
  if (FORBIDDEN_KEYS.has(key)) return false;
  return isSafeRecordKey(key);
}

function isValidSelection(value: unknown): value is CsvColumnMappingSelection {
  return typeof value === 'string' && ALLOWED_SELECTIONS.has(value);
}

function resolveStorage(explicit?: StorageLike | null): StorageLike | null {
  if (explicit !== undefined) return explicit;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** Strips a known `${entryPath}::` prefix from a scoped override key while leaving plain headers intact. */
export function stripCsvOverrideScope(
  rawKey: string,
  entryPaths?: readonly string[]
): string {
  if (entryPaths && entryPaths.length > 0) {
    for (const entryPath of entryPaths) {
      const prefix = `${entryPath}::`;
      if (entryPath && rawKey.startsWith(prefix)) {
        return rawKey.slice(prefix.length);
      }
    }
  }
  return rawKey;
}

function sanitizeMapping(
  raw: unknown,
  entryPaths?: readonly string[]
): Record<string, CsvColumnMappingSelection> {
  const clean: Record<string, CsvColumnMappingSelection> = Object.create(null) as Record<
    string,
    CsvColumnMappingSelection
  >;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const record = raw as Record<string, unknown>;
  for (const rawKey of Object.keys(record)) {
    if (!Object.prototype.hasOwnProperty.call(record, rawKey)) continue;
    const key = stripCsvOverrideScope(rawKey, entryPaths);
    if (!isSafeHeaderKey(key)) continue;
    const value = record[rawKey];
    if (!isValidSelection(value)) continue;
    clean[key] = value;
  }
  // Return a plain object for JSON serialization compatibility.
  const out: Record<string, CsvColumnMappingSelection> = {};
  for (const k of Object.keys(clean)) {
    out[k] = clean[k];
  }
  return out;
}

function isValidRecipeShape(entry: unknown): entry is CsvMappingRecipe {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
  const candidate = entry as Record<string, unknown>;
  if (typeof candidate.id !== 'string' || !candidate.id.trim()) return false;
  if (typeof candidate.name !== 'string' || !candidate.name.trim()) return false;
  if (typeof candidate.savedAt !== 'string') return false;
  if (!candidate.mapping || typeof candidate.mapping !== 'object' || Array.isArray(candidate.mapping)) {
    return false;
  }
  return true;
}

/** Loads saved CSV mapping recipes from storage, dropping corrupt entries and unsafe keys. */
export function loadMappingRecipes(storage?: StorageLike | null): CsvMappingRecipe[] {
  const store = resolveStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(CSV_MAPPING_RECIPES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: CsvMappingRecipe[] = [];
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    for (const item of parsed) {
      if (!isValidRecipeShape(item)) continue;
      if (seenIds.has(item.id)) continue;
      const mapping = sanitizeMapping(item.mapping);
      if (Object.keys(mapping).length === 0) continue;
      const trimmedName = sanitizeRecipeName(item.name);
      if (!trimmedName) continue;
      const lowerName = trimmedName.toLowerCase();
      if (seenNames.has(lowerName)) continue;
      seenIds.add(item.id);
      seenNames.add(lowerName);
      result.push({
        id: item.id,
        name: trimmedName,
        mapping,
        savedAt: item.savedAt,
      });
      if (result.length >= MAX_CSV_MAPPING_RECIPES) break;
    }
    return result;
  } catch {
    return [];
  }
}

/** Persists CSV mapping recipes safely. Returns `false` if storage is unavailable or full. */
export function saveMappingRecipes(
  recipes: readonly CsvMappingRecipe[],
  storage?: StorageLike | null
): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    store.setItem(
      CSV_MAPPING_RECIPES_STORAGE_KEY,
      JSON.stringify(recipes.slice(0, MAX_CSV_MAPPING_RECIPES))
    );
    return true;
  } catch {
    return false;
  }
}

function makeRecipeId(name: string, nowIso: string, existingIds: ReadonlySet<string>): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20);
  const stamp = nowIso.replace(/[^0-9]/g, '').slice(0, 14) || String(Date.now());
  const base = `recipe-${slug || 'map'}-${stamp}`;
  let suffix = existingIds.size;
  let candidate = `${base}-${suffix}`;
  while (existingIds.has(candidate)) {
    suffix += 1;
    candidate = `${base}-${suffix}`;
  }
  return candidate;
}

/**
 * Adds a new named recipe or updates an existing recipe matching case-insensitively.
 * Enforces `MAX_CSV_MAPPING_RECIPES` (15) and rejects blank names or empty mappings.
 */
export function upsertMappingRecipe(
  recipes: readonly CsvMappingRecipe[],
  name: string,
  mapping: Record<string, CsvColumnMappingSelection>,
  nowIso: string,
  opts?: { entryPaths?: readonly string[] }
): UpsertRecipeResult {
  const trimmedName = sanitizeRecipeName(name);
  if (!trimmedName) {
    return {
      ok: false,
      error: 'Enter a recipe name.',
      recipes: [...recipes],
    };
  }

  const cleanMapping = sanitizeMapping(mapping, opts?.entryPaths);
  if (Object.keys(cleanMapping).length === 0) {
    return {
      ok: false,
      error: 'Change at least one column mapping first.',
      recipes: [...recipes],
    };
  }

  const lower = trimmedName.toLowerCase();
  const existingIndex = recipes.findIndex((r) => r.name.trim().toLowerCase() === lower);

  if (existingIndex >= 0) {
    const existing = recipes[existingIndex];
    const updatedRecipe: CsvMappingRecipe = {
      ...existing,
      name: trimmedName,
      mapping: cleanMapping,
      savedAt: nowIso,
    };
    const next = [...recipes];
    next[existingIndex] = updatedRecipe;
    return { ok: true, recipe: updatedRecipe, recipes: next, updated: true };
  }

  if (recipes.length >= MAX_CSV_MAPPING_RECIPES) {
    return {
      ok: false,
      error: `You can save up to ${MAX_CSV_MAPPING_RECIPES} recipes. Delete one before saving a new one.`,
      recipes: [...recipes],
    };
  }

  const existingIds = new Set(recipes.map((r) => r.id));
  const created: CsvMappingRecipe = {
    id: makeRecipeId(trimmedName, nowIso, existingIds),
    name: trimmedName,
    mapping: cleanMapping,
    savedAt: nowIso,
  };
  return { ok: true, recipe: created, recipes: [...recipes, created], updated: false };
}

/** Removes a recipe by id without mutating the input array. */
export function deleteMappingRecipe(
  recipes: readonly CsvMappingRecipe[],
  id: string
): CsvMappingRecipe[] {
  return recipes.filter((r) => r.id !== id);
}

/**
 * Applies a saved recipe to the currently staged CSV headers only.
 * Unmatched recipe headers are never injected and are returned in `skippedHeaders`.
 */
export function applyMappingRecipe(
  recipe: CsvMappingRecipe,
  availableHeaders: readonly string[]
): {
  nextMapping: Record<string, CsvColumnMappingSelection>;
  matchedCount: number;
  skippedHeaders: string[];
} {
  const byExactTrimmed = new Map<string, string>();
  for (const header of availableHeaders) {
    if (!isSafeHeaderKey(header)) continue;
    const trimmed = header.trim();
    if (!byExactTrimmed.has(trimmed)) {
      byExactTrimmed.set(trimmed, header);
    }
  }

  const nextMapping: Record<string, CsvColumnMappingSelection> = {};
  const matchedActualHeaders = new Set<string>();
  const skippedHeaders: string[] = [];

  for (const recipeHeader of Object.keys(recipe.mapping)) {
    if (!Object.prototype.hasOwnProperty.call(recipe.mapping, recipeHeader)) continue;
    if (!isSafeHeaderKey(recipeHeader)) continue;
    const selection = recipe.mapping[recipeHeader];
    if (!isValidSelection(selection)) continue;

    const matchedActualHeader = byExactTrimmed.get(recipeHeader.trim());
    if (matchedActualHeader !== undefined) {
      if (!matchedActualHeaders.has(matchedActualHeader)) {
        matchedActualHeaders.add(matchedActualHeader);
        nextMapping[matchedActualHeader] = selection;
      }
    } else {
      skippedHeaders.push(recipeHeader);
    }
  }

  return { nextMapping, matchedCount: matchedActualHeaders.size, skippedHeaders };
}
