/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { describe, expect, it, vi } from 'vitest';
import {
  buildEmptyShellSnapshot,
  type Animal,
  type CareLog,
  type WorkspaceSnapshot,
} from '../../../domain/models';
import {
  restoreAnimalsForUndoAction,
  type AnimalsCrudAdapter,
  type AnimalsCrudDeps,
} from '../useAnimalsCrud';
import {
  revertBenchEntryAction,
  type CareLogActionDeps,
  type CareLogAdapterPort,
} from '../useCareLogActions';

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
    cageLocation: 'R-01',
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

function makeCareLog(overrides: Partial<CareLog> & { id: string; animalId: string }): CareLog {
  return {
    species: 'Rabbit',
    dateIso: '2026-12-01',
    type: 'Weight Check',
    title: 'Bench Weight',
    weightGrams: 3600,
    showLegEarned: false,
    notes: '',
    _rev: 1,
    createdAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
    ...overrides,
  };
}

function makeSnapshot(animals: Animal[], careLogs: CareLog[] = []): WorkspaceSnapshot {
  return {
    ...buildEmptyShellSnapshot(),
    animals,
    careLogs,
  };
}

function makeAnimalsDeps(snapshot: WorkspaceSnapshot) {
  const savedBatches: Animal[][] = [];
  const notifications: string[] = [];
  const adapter: AnimalsCrudAdapter = {
    saveAnimal: vi.fn(async () => undefined),
    saveAnimalPhotosBatch: vi.fn(async () => undefined),
    saveAnimalsBatch: vi.fn(async (batch) => {
      savedBatches.push(batch);
    }),
    saveBreeding: vi.fn(async () => undefined),
    deleteAnimalsBatch: vi.fn(async () => undefined),
    replaceAnimalsWithStubsBatch: vi.fn(async () => undefined),
  };
  let revCounter = 10;
  const deps: AnimalsCrudDeps = {
    enqueueStoreMutation: (task) => task(),
    snapshotRef: { current: snapshot },
    fallbackSnapshot: snapshot,
    adapter,
    deviceId: 'dev-1',
    nextEntityRev: () => ++revCounter,
    allocateNextLogicalCounter: () => 1,
    nowIsoUtc: () => '2026-12-01T12:05:00.000Z',
    recordOutboxOps: vi.fn(async () => undefined),
    reloadFromAdapter: vi.fn(async () => undefined),
    reloadFromAdapterSilently: vi.fn(async () => undefined),
    notify: (msg) => {
      notifications.push(msg);
    },
    reportPersistenceFailure: vi.fn(),
    rememberPhoto: vi.fn(),
    forgetPhoto: vi.fn(),
    saveSafetyRollingBackup: vi.fn(async () => undefined),
    selectedAnimalId: null,
    pedigreeAnimalId: null,
    clearSelectedAnimal: vi.fn(),
    clearPedigreeAnimal: vi.fn(),
    isOpfsSupported: () => false,
    getOffloadAnimals: () => null,
  };
  return { deps, adapter, savedBatches, notifications };
}

function makeCareDeps(snapshot: WorkspaceSnapshot) {
  const deletedLogs: string[] = [];
  const savedAnimals: Animal[] = [];
  const notifications: string[] = [];
  const adapter: CareLogAdapterPort = {
    saveCareLog: vi.fn(async () => undefined),
    saveAnimal: vi.fn(async (animal) => {
      savedAnimals.push(animal);
    }),
    deleteCareLog: vi.fn(async (id) => {
      deletedLogs.push(id);
    }),
  };
  let revCounter = 20;
  const deps: CareLogActionDeps = {
    enqueueStoreMutation: (task) => task(),
    snapshotRef: { current: snapshot },
    snapshot,
    adapterRef: { current: adapter },
    deviceId: 'dev-1',
    nextEntityRev: () => ++revCounter,
    allocateNextLogicalCounter: () => 1,
    recordOutboxOps: vi.fn(async () => undefined),
    reloadFromAdapter: vi.fn(async () => undefined),
    notify: (msg) => {
      notifications.push(msg);
    },
    reportPersistenceFailure: vi.fn(),
  };
  return { deps, adapter, deletedLogs, savedAnimals, notifications };
}

describe('WO-02 guarded Undo writes', () => {
  it('reverts archived animals when revisions still match', async () => {
    const snapshot = makeSnapshot([
      makeAnimal({ id: 'a1', name: 'Clover', archived: true, status: 'Archived', _rev: 5 }),
    ]);
    const { deps, savedBatches } = makeAnimalsDeps(snapshot);

    const res = await restoreAnimalsForUndoAction(deps, [
      { id: 'a1', previousArchived: false, previousStatus: 'Active', expectedRev: 5 },
    ]);

    expect(res).toEqual({ ok: true });
    expect(savedBatches).toHaveLength(1);
    expect(savedBatches[0][0].archived).toBe(false);
    expect(savedBatches[0][0].status).toBe('Active');
  });

  it('refuses archive undo on conflict without overwriting newer edits', async () => {
    const snapshot = makeSnapshot([
      makeAnimal({ id: 'a1', name: 'Clover', archived: true, status: 'Archived', _rev: 9 }),
    ]);
    const { deps, savedBatches, notifications } = makeAnimalsDeps(snapshot);

    const res = await restoreAnimalsForUndoAction(deps, [
      { id: 'a1', previousArchived: false, previousStatus: 'Active', expectedRev: 5 },
    ]);

    expect(res.ok).toBe(false);
    expect(res.conflict).toBe(true);
    expect(savedBatches).toHaveLength(0);
    expect(notifications[0]).toMatch(/changed or was removed/i);
  });

  it('atomically reverts Bench care logs and animal fields when revisions match', async () => {
    const snapshot = makeSnapshot(
      [makeAnimal({ id: 'a1', name: 'Bramble', weightGrams: 3600, cageLocation: 'R-02', _rev: 4 })],
      [makeCareLog({ id: 'c1', animalId: 'a1', _rev: 1 })]
    );
    const { deps, deletedLogs, savedAnimals } = makeCareDeps(snapshot);

    const res = await revertBenchEntryAction(deps, {
      animalId: 'a1',
      animalName: 'Bramble',
      previousAnimal: { weightGrams: 3500, cageLocation: 'R-01' },
      animalExpectedRev: 4,
      createdCareLogs: [{ id: 'c1', expectedRev: 1 }],
      summaryParts: ['Weight', 'Moved → R-02'],
    });

    expect(res).toEqual({ ok: true });
    expect(deletedLogs).toEqual(['c1']);
    expect(savedAnimals).toHaveLength(1);
    expect(savedAnimals[0].weightGrams).toBe(3500);
    expect(savedAnimals[0].cageLocation).toBe('R-01');
  });

  it('refuses Bench undo without deleting logs when the animal was edited in another tab', async () => {
    const snapshot = makeSnapshot(
      [makeAnimal({ id: 'a1', name: 'Bramble', weightGrams: 3750, cageLocation: 'R-03', _rev: 6 })],
      [makeCareLog({ id: 'c1', animalId: 'a1', _rev: 1 })]
    );
    const { deps, deletedLogs, savedAnimals } = makeCareDeps(snapshot);

    const res = await revertBenchEntryAction(deps, {
      animalId: 'a1',
      animalName: 'Bramble',
      previousAnimal: { weightGrams: 3500, cageLocation: 'R-01' },
      animalExpectedRev: 4,
      createdCareLogs: [{ id: 'c1', expectedRev: 1 }],
      summaryParts: ['Weight'],
    });

    expect(res.ok).toBe(false);
    expect(res.conflict).toBe(true);
    expect(deletedLogs).toEqual([]);
    expect(savedAnimals).toEqual([]);
  });
});
