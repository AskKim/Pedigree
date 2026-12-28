/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import {
  buildBackupHealthDrillSummary,
  compareWorkspaceSnapshots,
  formatSignedAnimalDelta,
} from '../snapshotCompare';
import {
  CURRENT_BACKUP_SCHEMA_VERSION,
  buildEmptyFallbackSettings,
  type Animal,
  type WorkspaceSnapshot,
} from '../models';

function makeAnimal(overrides: Partial<Animal> & { id: string }): Animal {
  return {
    tattoo: '',
    name: overrides.id,
    species: 'Rabbit',
    breed: 'Rex',
    variety: 'Black',
    sex: 'Female',
    status: 'Active',
    birthDateIso: '2025-01-10',
    weightGrams: 1800,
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
    createdAt: '2025-01-10T00:00:00.000Z',
    updatedAt: '2025-01-10T00:00:00.000Z',
    ...overrides,
  };
}

function makeSnapshot(animals: Animal[], overrides?: Partial<WorkspaceSnapshot>): WorkspaceSnapshot {
  return {
    settings: buildEmptyFallbackSettings(),
    speciesProfiles: [],
    animals,
    breedings: [],
    cages: [],
    tasks: [],
    careLogs: [],
    shows: [],
    animalPhotos: [],
    feedBatches: [],
    feedAllocations: [],
    ...overrides,
  };
}

describe('snapshotCompare (WO-06)', () => {
  it('reports zero delta for identical snapshots and never mutates inputs', () => {
    const a1 = Object.freeze(makeAnimal({ id: 'r1', name: 'Bramble' }));
    const live = Object.freeze(makeSnapshot([a1]));
    const backup = Object.freeze(makeSnapshot([a1]));

    const diff = compareWorkspaceSnapshots(live, backup);
    expect(diff.liveAnimalCount).toBe(1);
    expect(diff.backupAnimalCount).toBe(1);
    expect(diff.deltaCount).toBe(0);
    expect(diff.onlyInLive).toEqual([]);
    expect(diff.onlyInBackup).toEqual([]);
    expect(diff.unreadableWarning).toBeUndefined();
    expect(formatSignedAnimalDelta(0)).toBe('0 net change');
  });

  it('compares strictly by id (never loose name match) and sorts by species then name', () => {
    const live = makeSnapshot([
      makeAnimal({ id: 'live-1', name: 'Clover', species: 'Rabbit', updatedAt: '2025-05-01T12:00:00.000Z' }),
      makeAnimal({ id: 'goat-1', name: 'Willow', species: 'Goat' }),
      makeAnimal({ id: 'shared-1', name: 'Oak', species: 'Rabbit' }),
    ]);
    const backup = makeSnapshot([
      makeAnimal({ id: 'bak-1', name: 'Clover', species: 'Rabbit', updatedAt: '2025-04-01T08:00:00.000Z' }),
      makeAnimal({ id: 'shared-1', name: 'Oak', species: 'Rabbit' }),
      makeAnimal({ id: 'alp-1', name: 'Ash', species: 'Alpaca' }),
    ]);

    const diff = compareWorkspaceSnapshots(live, backup);
    expect(diff.onlyInLive.map((a) => `${a.species}:${a.name}`)).toEqual(['Goat:Willow', 'Rabbit:Clover']);
    expect(diff.onlyInBackup.map((a) => `${a.species}:${a.name}`)).toEqual(['Alpaca:Ash', 'Rabbit:Clover']);
    expect(diff.liveNewestEditIso).toBe('2025-05-01T12:00:00.000Z');
    expect(diff.backupNewestEditIso).toBe('2025-04-01T08:00:00.000Z');
    expect(diff.speciesDeltas).toEqual([
      { species: 'Alpaca', live: 0, backup: 1 },
      { species: 'Goat', live: 1, backup: 0 },
      { species: 'Rabbit', live: 2, backup: 2 },
    ]);
  });

  it('handles missing timestamps gracefully', () => {
    const live = makeSnapshot([makeAnimal({ id: 'a1', createdAt: '', updatedAt: '' })]);
    const backup = makeSnapshot([]);
    const diff = compareWorkspaceSnapshots(live, backup);
    expect(diff.liveNewestEditIso).toBeNull();
    expect(diff.backupNewestEditIso).toBeNull();
    expect(diff.deltaCount).toBe(-1);
    expect(formatSignedAnimalDelta(diff.deltaCount)).toBe('-1 would be removed');
  });

  it('refuses newer-schema, photos-only, and corrupt backups with plain warnings', () => {
    const live = makeSnapshot([makeAnimal({ id: 'a1' })]);

    const futureBackup = { ...makeSnapshot([]), _schemaVersion: CURRENT_BACKUP_SCHEMA_VERSION + 5 };
    expect(compareWorkspaceSnapshots(live, futureBackup).unreadableWarning).toMatch(/newer version/i);

    const photosOnly = { _schemaVersion: CURRENT_BACKUP_SCHEMA_VERSION, animalPhotos: [] } as unknown as WorkspaceSnapshot;
    expect(compareWorkspaceSnapshots(live, photosOnly).unreadableWarning).toMatch(/photos-only/i);

    const corrupt = null as unknown as WorkspaceSnapshot;
    expect(compareWorkspaceSnapshots(live, corrupt).unreadableWarning).toMatch(/damaged|valid/i);
  });

  it('keeps exact counts at 25,000-record scale', () => {
    const total = 25000;
    const liveAnimals: Animal[] = [];
    for (let i = 0; i < total; i += 1) {
      liveAnimals.push(makeAnimal({ id: `r-${i}`, name: `Rabbit ${i}` }));
    }
    const backupAnimals = liveAnimals.slice(0, total - 25);
    const diff = compareWorkspaceSnapshots(makeSnapshot(liveAnimals), makeSnapshot(backupAnimals));
    expect(diff.liveAnimalCount).toBe(25000);
    expect(diff.backupAnimalCount).toBe(24975);
    expect(diff.deltaCount).toBe(-25);
    expect(diff.onlyInLive.length).toBe(25);
    expect(diff.onlyInBackup.length).toBe(0);
  });

  it('never labels legacy or unsealed backups as Verified OK', () => {
    const snap = makeSnapshot([makeAnimal({ id: 'a1' })]);
    const unsealed = buildBackupHealthDrillSummary({
      backupKey: 'idb:1',
      fileName: 'legacy.json',
      snapshot: snap,
      schemaVersion: 1,
      migratedFromVersion: 1,
      checksumValid: null,
      sealState: 'unsealed',
      checkedAtIso: '2026-12-26T12:00:00.000Z',
    });
    expect(unsealed.status).toBe('legacy_unsealed');
    expect(unsealed.headline).not.toMatch(/Verified OK/i);
    expect(unsealed.verifiedOnIso).toBeNull();

    const sealed = buildBackupHealthDrillSummary({
      backupKey: 'opfs:1',
      fileName: 'sealed.zip',
      snapshot: snap,
      schemaVersion: CURRENT_BACKUP_SCHEMA_VERSION,
      migratedFromVersion: CURRENT_BACKUP_SCHEMA_VERSION,
      checksumValid: true,
      sealState: 'sealed',
      checkedAtIso: '2026-12-26T12:00:00.000Z',
    });
    expect(sealed.status).toBe('verified');
    expect(sealed.headline).toMatch(/Verified OK/i);
    expect(sealed.verifiedOnIso).toBe('2026-12-26T12:00:00.000Z');

    const mismatch = buildBackupHealthDrillSummary({
      backupKey: 'opfs:2',
      fileName: 'bad.zip',
      snapshot: snap,
      schemaVersion: CURRENT_BACKUP_SCHEMA_VERSION,
      migratedFromVersion: CURRENT_BACKUP_SCHEMA_VERSION,
      checksumValid: false,
      sealState: 'mismatch',
      checkedAtIso: '2026-12-26T12:00:00.000Z',
    });
    expect(mismatch.status).toBe('mismatch');
    expect(mismatch.headline).not.toMatch(/Verified OK/i);
  });

  it('unwraps vault-envelope snapshot objects instead of reporting 0 animals', () => {
    const live = makeSnapshot([makeAnimal({ id: 'a1', name: 'Bramble' })]);
    const wrappedBackup = {
      _schemaVersion: CURRENT_BACKUP_SCHEMA_VERSION,
      snapshot: makeSnapshot([
        makeAnimal({ id: 'a1', name: 'Bramble' }),
        makeAnimal({ id: 'a2', name: 'Clover' }),
      ]),
    } as unknown as WorkspaceSnapshot;

    const diff = compareWorkspaceSnapshots(live, wrappedBackup);
    expect(diff.unreadableWarning).toBeUndefined();
    expect(diff.liveAnimalCount).toBe(1);
    expect(diff.backupAnimalCount).toBe(2);
    expect(diff.deltaCount).toBe(1);
    expect(diff.onlyInBackup.map((a) => a.id)).toEqual(['a2']);
  });
});
