/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Keeps track of the last 10 spreadsheet imports so a keeper can undo a
 * mistaken import without deleting animals that already existed, were edited, or have family or
 * care records tied to them.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * WO-04 pure import batch history & rollback planner. Zero React/DOM imports except an optional
 * storage lookup wrapped in try/catch (private mode / quota errors never crash).
 */

import { collectSampleManagedAnimalIds, type WorkspaceSnapshot } from '../models';

export const IMPORT_BATCH_HISTORY_STORAGE_KEY = 'pedigree.importBatches.v1';
export const MAX_IMPORT_BATCH_HISTORY = 10;

export interface ImportBatchSummary {
  batchId: string;
  species: string;
  platformName: string;
  importedAt: string;
  addedAnimalIds: string[];
  rowsAdded: number;
  rowsMatched: number;
  undoneAt?: string;
}

export interface ImportRollbackPlan {
  removableAnimalIds: string[];
  keptBecauseReferenced: Array<{ id: string; name: string; reason: string }>;
}

export interface ImportBatchStorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface RecordImportBatchResult {
  batches: ImportBatchSummary[];
  persisted: boolean;
  warning?: string;
}

function getDefaultStorage(): ImportBatchStorageAdapter | null {
  try {
    if (typeof globalThis === 'undefined') return null;
    const candidate = (globalThis as { localStorage?: ImportBatchStorageAdapter }).localStorage;
    if (!candidate || typeof candidate.getItem !== 'function' || typeof candidate.setItem !== 'function') {
      return null;
    }
    return candidate;
  } catch {
    return null;
  }
}

export function createImportBatchId(nowIso = new Date().toISOString()): string {
  const compactTime = nowIso.replace(/[^0-9]/g, '').slice(0, 17) || 'batch';
  const rand = Math.random().toString(36).slice(2, 8);
  return `imp_${compactTime}_${rand}`;
}

function sanitizeBatchEntry(raw: unknown): ImportBatchSummary | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const batchId = typeof obj.batchId === 'string' ? obj.batchId.trim() : '';
  const species = typeof obj.species === 'string' ? obj.species.trim() : '';
  const platformName = typeof obj.platformName === 'string' ? obj.platformName.trim() : '';
  const importedAt = typeof obj.importedAt === 'string' ? obj.importedAt.trim() : '';
  if (!batchId || !importedAt) return null;

  const addedAnimalIds = Array.isArray(obj.addedAnimalIds)
    ? Array.from(
        new Set(
          obj.addedAnimalIds
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .map((item) => item.trim())
        )
      )
    : [];

  const rowsAdded =
    typeof obj.rowsAdded === 'number' && Number.isFinite(obj.rowsAdded) && obj.rowsAdded >= 0
      ? Math.floor(obj.rowsAdded)
      : addedAnimalIds.length;
  const rowsMatched =
    typeof obj.rowsMatched === 'number' && Number.isFinite(obj.rowsMatched) && obj.rowsMatched >= 0
      ? Math.floor(obj.rowsMatched)
      : 0;

  const entry: ImportBatchSummary = {
    batchId,
    species,
    platformName: platformName || 'Spreadsheet import',
    importedAt,
    addedAnimalIds,
    rowsAdded,
    rowsMatched,
  };
  if (typeof obj.undoneAt === 'string' && obj.undoneAt.trim().length > 0) {
    entry.undoneAt = obj.undoneAt.trim();
  }
  return entry;
}

/** Loads up to 10 recent import batches; returns [] on missing, corrupt, or unavailable storage. */
export function loadImportBatches(
  storage: ImportBatchStorageAdapter | null = getDefaultStorage()
): ImportBatchSummary[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(IMPORT_BATCH_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const clean: ImportBatchSummary[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      const entry = sanitizeBatchEntry(item);
      if (!entry || seen.has(entry.batchId)) continue;
      seen.add(entry.batchId);
      clean.push(entry);
      if (clean.length >= MAX_IMPORT_BATCH_HISTORY) break;
    }
    return clean;
  } catch {
    return [];
  }
}

function saveImportBatches(
  batches: ImportBatchSummary[],
  storage: ImportBatchStorageAdapter | null
): { persisted: boolean; warning?: string } {
  if (!storage) {
    return {
      persisted: false,
      warning: 'Could not save import undo history in this browser mode.',
    };
  }
  try {
    storage.setItem(
      IMPORT_BATCH_HISTORY_STORAGE_KEY,
      JSON.stringify(batches.slice(0, MAX_IMPORT_BATCH_HISTORY))
    );
    return { persisted: true };
  } catch {
    return {
      persisted: false,
      warning: 'Storage is full, so import undo history could not be saved.',
    };
  }
}

/** Records a new import batch at the front of history (capped at MAX_IMPORT_BATCH_HISTORY). */
export function recordImportBatch(
  batch: ImportBatchSummary,
  storage: ImportBatchStorageAdapter | null = getDefaultStorage()
): RecordImportBatchResult {
  const existing = loadImportBatches(storage);
  const sanitized = sanitizeBatchEntry(batch);
  if (!sanitized) {
    return { batches: existing, persisted: false, warning: 'Import batch summary was invalid.' };
  }
  const next = [sanitized, ...existing.filter((item) => item.batchId !== sanitized.batchId)].slice(
    0,
    MAX_IMPORT_BATCH_HISTORY
  );
  const saved = saveImportBatches(next, storage);
  return {
    batches: next,
    persisted: saved.persisted,
    ...(saved.warning ? { warning: saved.warning } : {}),
  };
}

/** Marks a recorded import batch as undone without dropping it from the 10-item history. */
export function markBatchUndone(
  batchId: string,
  undoneAtIso = new Date().toISOString(),
  storage: ImportBatchStorageAdapter | null = getDefaultStorage()
): RecordImportBatchResult {
  const existing = loadImportBatches(storage);
  let changed = false;
  const next = existing.map((item) => {
    if (item.batchId !== batchId) return item;
    if (item.undoneAt) return item;
    changed = true;
    return { ...item, undoneAt: undoneAtIso };
  });
  if (!changed) {
    return { batches: existing, persisted: true };
  }
  const saved = saveImportBatches(next, storage);
  return {
    batches: next,
    persisted: saved.persisted,
    ...(saved.warning ? { warning: saved.warning } : {}),
  };
}

/**
 * Pure rollback planner. Enforces species isolation, idempotency, and protection for matched,
 * edited, sample-managed, parent-referenced, breeding/litter, show, and care-logged animals.
 */
export function planImportBatchRollback(
  snapshot: WorkspaceSnapshot,
  batch: ImportBatchSummary
): ImportRollbackPlan {
  if (batch.undoneAt || batch.addedAnimalIds.length === 0) {
    return { removableAnimalIds: [], keptBecauseReferenced: [] };
  }

  const batchIdSet = new Set(batch.addedAnimalIds);
  const sampleManagedIds = collectSampleManagedAnimalIds(snapshot.animals);
  const importedAtMs = Date.parse(batch.importedAt);
  const hasImportedAtMs = Number.isFinite(importedAtMs);

  const candidates = snapshot.animals.filter(
    (animal) =>
      !animal.deletedAtIso &&
      batchIdSet.has(animal.id) &&
      (!batch.species || animal.species === batch.species)
  );
  if (candidates.length === 0) {
    return { removableAnimalIds: [], keptBecauseReferenced: [] };
  }
  const candidateIdSet = new Set(candidates.map((animal) => animal.id));

  // Parents referenced by any active animal OUTSIDE this rollback batch are directly protected.
  const externalParentReferencedIds = new Set<string>();
  for (const animal of snapshot.animals) {
    if (animal.deletedAtIso || candidateIdSet.has(animal.id)) continue;
    if (animal.sireId) externalParentReferencedIds.add(animal.sireId);
    if (animal.damId) externalParentReferencedIds.add(animal.damId);
  }

  const breedingAnimalIds = new Set<string>();
  for (const breeding of snapshot.breedings) {
    if (breeding.sireId) breedingAnimalIds.add(breeding.sireId);
    if (breeding.damId) breedingAnimalIds.add(breeding.damId);
  }

  const showAnimalIds = new Set<string>();
  for (const show of snapshot.shows) {
    for (const id of show.enteredAnimalIds) {
      if (id) showAnimalIds.add(id);
    }
    for (const result of show.results ?? []) {
      if (result.animalId) showAnimalIds.add(result.animalId);
    }
  }

  const careLogAnimalIds = new Set<string>();
  for (const log of snapshot.careLogs) {
    if (log.animalId) careLogAnimalIds.add(log.animalId);
  }

  const reasonsById = new Map<string, string[]>();
  for (const animal of candidates) {
    const reasons: string[] = [];

    if (animal.importBatchId && animal.importBatchId !== batch.batchId) {
      reasons.push('Belongs to a different import');
    }
    if (sampleManagedIds.has(animal.id)) {
      reasons.push('Sample-managed record');
    }
    if (externalParentReferencedIds.has(animal.id)) {
      reasons.push('Referenced as a parent');
    }
    if (breedingAnimalIds.has(animal.id)) {
      reasons.push('Has breeding or litter records');
    }
    if (showAnimalIds.has(animal.id)) {
      reasons.push('Has show records');
    }
    if (careLogAnimalIds.has(animal.id)) {
      reasons.push('Has care logs');
    }
    if (hasImportedAtMs && animal.updatedAt) {
      const updatedMs = Date.parse(animal.updatedAt);
      if (Number.isFinite(updatedMs) && updatedMs > importedAtMs) {
        reasons.push('Edited after import');
      }
    }

    reasonsById.set(animal.id, reasons);
  }

  // Fixed-point convergence: if a batch animal is kept for any reason, its same-batch parents
  // must also be kept so the kept animal's pedigree links never dangle.
  let changed = true;
  while (changed) {
    changed = false;
    for (const animal of candidates) {
      const childReasons = reasonsById.get(animal.id);
      if (!childReasons || childReasons.length === 0) continue;
      for (const parentId of [animal.sireId, animal.damId]) {
        if (!parentId || !candidateIdSet.has(parentId)) continue;
        const parentReasons = reasonsById.get(parentId);
        if (parentReasons && !parentReasons.includes('Referenced as a parent')) {
          parentReasons.push('Referenced as a parent');
          changed = true;
        }
      }
    }
  }

  const removableAnimalIds: string[] = [];
  const keptBecauseReferenced: Array<{ id: string; name: string; reason: string }> = [];

  for (const animal of candidates) {
    const reasons = reasonsById.get(animal.id) ?? [];
    if (reasons.length > 0) {
      const displayName = animal.name?.trim() || animal.tattoo?.trim() || animal.id;
      keptBecauseReferenced.push({
        id: animal.id,
        name: displayName,
        reason: reasons.join('; '),
      });
    } else {
      removableAnimalIds.push(animal.id);
    }
  }

  return { removableAnimalIds, keptBecauseReferenced };
}
