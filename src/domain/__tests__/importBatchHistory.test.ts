/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { describe, expect, it } from 'vitest';
import {
  IMPORT_BATCH_HISTORY_STORAGE_KEY,
  MAX_IMPORT_BATCH_HISTORY,
  createImportBatchId,
  loadImportBatches,
  markBatchUndone,
  planImportBatchRollback,
  recordImportBatch,
  type ImportBatchStorageAdapter,
  type ImportBatchSummary,
} from '../importers/importBatchHistory';
import { buildEmptyShellSnapshot, type Animal, type WorkspaceSnapshot } from '../models';

function createMemoryStorage(initial: Record<string, string> = {}): ImportBatchStorageAdapter {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

function makeAnimal(overrides: Partial<Animal> & { id: string; name: string }): Animal {
  return {
    tattoo: overrides.id.toUpperCase(),
    species: 'Rabbit',
    breed: 'Rex',
    variety: 'Black',
    sex: 'Female',
    status: 'Active',
    birthDateIso: '2026-01-01',
    weightGrams: 3500,
    genotype: [],
    genotypeRaw: '',
    registrationNumber: '',
    grandChampionNumber: '',
    legsCount: 0,
    cageLocation: '',
    breederName: '',
    ownerName: '',
    sireId: '',
    damId: '',
    notes: '',
    createdAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
    ...overrides,
  };
}

function makeSnapshot(animals: Animal[], extra: Partial<WorkspaceSnapshot> = {}): WorkspaceSnapshot {
  return {
    ...buildEmptyShellSnapshot(),
    animals,
    ...extra,
  };
}

describe('importBatchHistory (WO-04)', () => {
  it('caps recorded batches at 10 newest-first and tolerates corrupt JSON', () => {
    const corrupt = createMemoryStorage({ [IMPORT_BATCH_HISTORY_STORAGE_KEY]: '{not-json' });
    expect(loadImportBatches(corrupt)).toEqual([]);

    const storage = createMemoryStorage();
    for (let i = 1; i <= MAX_IMPORT_BATCH_HISTORY + 3; i++) {
      recordImportBatch(
        {
          batchId: `imp_${i}`,
          species: 'Rabbit',
          platformName: `CSV ${i}`,
          importedAt: `2026-12-${String(i).padStart(2, '0')}T12:00:00.000Z`,
          addedAnimalIds: [`a_${i}`],
          rowsAdded: 1,
          rowsMatched: 0,
        },
        storage
      );
    }
    const loaded = loadImportBatches(storage);
    expect(loaded).toHaveLength(MAX_IMPORT_BATCH_HISTORY);
    expect(loaded[0].batchId).toBe(`imp_${MAX_IMPORT_BATCH_HISTORY + 3}`);
    expect(loaded.at(-1)?.batchId).toBe('imp_4');
  });

  it('keeps matched, edited, offspring-parent, breeding, show, care-log, and sample animals safe', () => {
    const importedAt = '2026-12-01T12:00:00.000Z';
    const batch: ImportBatchSummary = {
      batchId: 'imp_safe',
      species: 'Rabbit',
      platformName: 'Test CSV',
      importedAt,
      addedAnimalIds: ['clean', 'parent', 'edited', 'bred', 'shown', 'cared', 'seed-sample-1', 'goat-other'],
      rowsAdded: 8,
      rowsMatched: 1,
    };

    const snapshot = makeSnapshot(
      [
        makeAnimal({ id: 'matched', name: 'Preexisting' }),
        makeAnimal({ id: 'clean', name: 'Clean Import', importBatchId: 'imp_safe' }),
        makeAnimal({ id: 'parent', name: 'Sire Import', sex: 'Male', importBatchId: 'imp_safe' }),
        makeAnimal({ id: 'kid', name: 'Later Kit', sireId: 'parent', updatedAt: '2026-12-02T00:00:00.000Z' }),
        makeAnimal({ id: 'edited', name: 'Edited Import', importBatchId: 'imp_safe', updatedAt: '2026-12-01T12:05:00.000Z' }),
        makeAnimal({ id: 'bred', name: 'Bred Import', importBatchId: 'imp_safe' }),
        makeAnimal({ id: 'shown', name: 'Shown Import', importBatchId: 'imp_safe' }),
        makeAnimal({ id: 'cared', name: 'Cared Import', importBatchId: 'imp_safe' }),
        makeAnimal({ id: 'seed-sample-1', name: 'Sample Import', importBatchId: 'imp_safe' }),
        makeAnimal({ id: 'goat-other', name: 'Wrong Species', species: 'Goat', importBatchId: 'imp_safe' }),
      ],
      {
        breedings: [
          {
            id: 'b1',
            species: 'Rabbit',
            sireId: 'bred',
            damId: 'matched',
            sireName: 'Bred Import',
            damName: 'Preexisting',
            bredDateIso: '2026-12-02',
            expectedDueDateIso: '2027-01-02',
            actualBirthDateIso: '',
            projectedCoiPercent: 0,
            liveCount: 0,
            stillbornCount: 0,
            fosteredCount: 0,
            weanedCount: 0,
            offspringCreated: false,
            status: 'Bred',
            notes: '',
            createdAt: '2026-12-02T00:00:00.000Z',
            updatedAt: '2026-12-02T00:00:00.000Z',
          },
        ],
        shows: [
          {
            id: 's1',
            species: 'Rabbit',
            name: 'Winter Classic',
            location: '',
            sanctioningBody: 'ARBA',
            eventDateIso: '2026-12-03',
            entryDeadlineIso: '',
            enteredAnimalIds: ['shown'],
            results: [],
            notes: '',
            createdAt: '2026-12-03T00:00:00.000Z',
            updatedAt: '2026-12-03T00:00:00.000Z',
          },
        ],
        careLogs: [
          {
            id: 'c1',
            species: 'Rabbit',
            animalId: 'cared',
            dateIso: '2026-12-02',
            type: 'Journal Note',
            title: 'Checked',
            weightGrams: 0,
            showLegEarned: false,
            notes: '',
            createdAt: '2026-12-02T00:00:00.000Z',
            updatedAt: '2026-12-02T00:00:00.000Z',
          },
        ],
      }
    );

    const plan = planImportBatchRollback(snapshot, batch);
    expect(plan.removableAnimalIds).toEqual(['clean']);

    const reasonsById = new Map(plan.keptBecauseReferenced.map((item) => [item.id, item.reason]));
    expect(reasonsById.get('parent')).toContain('parent');
    expect(reasonsById.get('edited')).toContain('Edited');
    expect(reasonsById.get('bred')).toContain('breeding');
    expect(reasonsById.get('shown')).toContain('show');
    expect(reasonsById.get('cared')).toContain('care');
    expect(reasonsById.get('seed-sample-1')).toContain('Sample');
    // Species guard excludes goat-other completely
    expect(reasonsById.has('goat-other')).toBe(false);
    expect(reasonsById.has('matched')).toBe(false);
  });

  it('is idempotent for already undone batches and missing animal IDs', () => {
    const storage = createMemoryStorage();
    const id = createImportBatchId('2026-12-01T12:00:00.000Z');
    recordImportBatch(
      {
        batchId: id,
        species: 'Rabbit',
        platformName: 'CSV',
        importedAt: '2026-12-01T12:00:00.000Z',
        addedAnimalIds: ['missing-id'],
        rowsAdded: 1,
        rowsMatched: 0,
      },
      storage
    );

    const snap = makeSnapshot([]);
    const before = loadImportBatches(storage)[0];
    expect(planImportBatchRollback(snap, before)).toEqual({
      removableAnimalIds: [],
      keptBecauseReferenced: [],
    });

    markBatchUndone(id, '2026-12-01T12:30:00.000Z', storage);
    const after = loadImportBatches(storage)[0];
    expect(after.undoneAt).toBe('2026-12-01T12:30:00.000Z');
    expect(planImportBatchRollback(makeSnapshot([makeAnimal({ id: 'missing-id', name: 'Ghost' })]), after)).toEqual({
      removableAnimalIds: [],
      keptBecauseReferenced: [],
    });
  });

  it('removes a same-batch family together, but transitively keeps batch parents if a batch child is kept', () => {
    const importedAt = '2026-12-01T12:00:00.000Z';
    const batch: ImportBatchSummary = {
      batchId: 'imp_family',
      species: 'Rabbit',
      platformName: 'Pedigree CSV',
      importedAt,
      addedAnimalIds: ['sire1', 'dam1', 'kit1'],
      rowsAdded: 3,
      rowsMatched: 0,
    };

    const cleanFamilySnap = makeSnapshot([
      makeAnimal({ id: 'sire1', name: 'Buck A', sex: 'Male', importBatchId: 'imp_family' }),
      makeAnimal({ id: 'dam1', name: 'Doe A', sex: 'Female', importBatchId: 'imp_family' }),
      makeAnimal({ id: 'kit1', name: 'Kit A', sireId: 'sire1', damId: 'dam1', importBatchId: 'imp_family' }),
    ]);

    const cleanPlan = planImportBatchRollback(cleanFamilySnap, batch);
    expect(cleanPlan.removableAnimalIds).toEqual(['sire1', 'dam1', 'kit1']);
    expect(cleanPlan.keptBecauseReferenced).toEqual([]);

    // Once the kit is edited after import, both the kit and its same-batch parents stay safe.
    const editedKitSnap = makeSnapshot([
      makeAnimal({ id: 'sire1', name: 'Buck A', sex: 'Male', importBatchId: 'imp_family' }),
      makeAnimal({ id: 'dam1', name: 'Doe A', sex: 'Female', importBatchId: 'imp_family' }),
      makeAnimal({
        id: 'kit1',
        name: 'Kit A',
        sireId: 'sire1',
        damId: 'dam1',
        importBatchId: 'imp_family',
        updatedAt: '2026-12-01T12:15:00.000Z',
      }),
    ]);

    const keptPlan = planImportBatchRollback(editedKitSnap, batch);
    expect(keptPlan.removableAnimalIds).toEqual([]);
    const reasonsById = new Map(keptPlan.keptBecauseReferenced.map((item) => [item.id, item.reason]));
    expect(reasonsById.get('kit1')).toContain('Edited');
    expect(reasonsById.get('sire1')).toContain('parent');
    expect(reasonsById.get('dam1')).toContain('parent');
  });
});
