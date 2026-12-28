// @vitest-environment jsdom
/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LastBackupMeta } from '../../../domain/backupStatus';
import {
  buildEmptyShellSnapshot,
  type Animal,
  type WorkspaceSnapshot,
} from '../../../domain/models';
import {
  evaluateFirstRunBackupEligibility,
  FIRST_RUN_BACKUP_STORAGE_KEY,
  FirstRunBackupCard,
} from '../FirstRunBackupCard';
import {
  filterActiveSampleTourSteps,
  SAMPLE_TOUR_STORAGE_KEY,
  SampleHerdTourCard,
} from '../SampleHerdTourCard';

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
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeSnapshot(animals: Animal[], lastBackupMeta?: LastBackupMeta): WorkspaceSnapshot {
  const base = buildEmptyShellSnapshot();
  return {
    ...base,
    animals,
    settings: {
      ...base.settings,
      ...(lastBackupMeta ? { lastBackupMeta } : {}),
    },
  };
}

describe('WO-14 SampleHerdTourCard & WO-19 FirstRunBackupCard', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('filters out hidden module routes in the sample tour', () => {
    const filtered = filterActiveSampleTourSteps((route) => route !== 'bench');
    expect(filtered.some((s) => s.route === 'bench')).toBe(false);
    expect(filtered.some((s) => s.route === 'herd')).toBe(true);
    expect(filtered.some((s) => s.route === 'breeding')).toBe(true);
    expect(filtered[filtered.length - 1].id).toBe('ready');
  });

  it('persists dismissal across sample herd reload and hides when sample mode ends', () => {
    const onNavigate = vi.fn();
    const { rerender } = render(
      <SampleHerdTourCard
        isSampleMode={true}
        onNavigate={onNavigate}
        isRouteEnabled={() => true}
      />
    );
    expect(screen.getByRole('region', { name: 'Sample herd quick tour' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Walk the barn with Bench')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss quick tour' }));
    expect(screen.queryByRole('region', { name: 'Sample herd quick tour' })).toBeNull();
    expect(JSON.parse(localStorage.getItem(SAMPLE_TOUR_STORAGE_KEY) ?? '{}').dismissed).toBe(true);

    // Reloading sample mode keeps the tour dismissed.
    rerender(
      <SampleHerdTourCard
        isSampleMode={true}
        onNavigate={onNavigate}
        isRouteEnabled={() => true}
      />
    );
    expect(screen.queryByRole('region', { name: 'Sample herd quick tour' })).toBeNull();
  });

  it('evaluates FirstRunBackupCard eligibility strictly', () => {
    const fourReal = [1, 2, 3, 4].map((i) => makeAnimal({ id: `r${i}`, name: `Real ${i}` }));
    const fiveReal = [...fourReal, makeAnimal({ id: 'r5', name: 'Real 5' })];
    const withSample = [...fiveReal, makeAnimal({ id: 'seed-sample-1', name: 'Sample' })];

    expect(
      evaluateFirstRunBackupEligibility({ snapshot: makeSnapshot(fourReal), dismissed: false }).show
    ).toBe(false);
    expect(
      evaluateFirstRunBackupEligibility({ snapshot: makeSnapshot(withSample), dismissed: false }).show
    ).toBe(false);
    expect(
      evaluateFirstRunBackupEligibility({ snapshot: makeSnapshot(fiveReal), dismissed: false })
    ).toMatchObject({ show: true, variant: 'none', totalRealAnimals: 5 });

    // Deleted tombstones do not count toward the 5 real animals threshold.
    const withTombstone = [
      ...fourReal,
      makeAnimal({ id: 'r5-del', name: 'Deleted', deletedAtIso: '2026-02-01T00:00:00.000Z' }),
    ];
    expect(
      evaluateFirstRunBackupEligibility({ snapshot: makeSnapshot(withTombstone), dismissed: false })
        .show
    ).toBe(false);

    // Malformed exportedAtIso is treated as no backup recorded.
    expect(
      evaluateFirstRunBackupEligibility({
        snapshot: makeSnapshot(fiveReal, {
          exportedAtIso: 'invalid-date',
          format: 'zip',
          contentFingerprint: 'abc123',
        }),
        dismissed: false,
      })
    ).toMatchObject({ show: true, variant: 'none', hasVerifiedGoodBackup: false });

    // Legacy backup without contentFingerprint stays unverified.
    expect(
      evaluateFirstRunBackupEligibility({
        snapshot: makeSnapshot(fiveReal, {
          exportedAtIso: '2026-05-01T00:00:00.000Z',
          format: 'zip',
        }),
        dismissed: false,
      })
    ).toMatchObject({ show: true, variant: 'unverified' });

    // Failed backup sync does NOT silence the reminder.
    expect(
      evaluateFirstRunBackupEligibility({
        snapshot: makeSnapshot(fiveReal, {
          exportedAtIso: '2026-05-01T00:00:00.000Z',
          format: 'zip',
          contentFingerprint: 'abc123',
        }),
        backupSyncStatus: {
          supported: true,
          configured: true,
          folderName: 'Backups',
          configuredAtIso: '2026-05-01T00:00:00.000Z',
          lastPushAtIso: '2026-05-01T00:00:00.000Z',
          lastPushFileName: 'backup.zip',
          permissionState: 'granted',
          lastPushError: 'disk full',
        },
        dismissed: false,
      })
    ).toMatchObject({ show: true, variant: 'unverified' });

    // A newer verified manual backup supersedes an older folder-sync push error.
    expect(
      evaluateFirstRunBackupEligibility({
        snapshot: makeSnapshot(fiveReal, {
          exportedAtIso: '2026-06-01T00:00:00.000Z',
          format: 'zip',
          contentFingerprint: 'abc123',
        }),
        backupSyncStatus: {
          supported: true,
          configured: true,
          folderName: 'Backups',
          configuredAtIso: '2026-05-01T00:00:00.000Z',
          lastPushAtIso: '2026-05-01T00:00:00.000Z',
          lastPushFileName: 'backup.zip',
          permissionState: 'granted',
          lastPushError: 'old disk full',
        },
        dismissed: false,
      }).show
    ).toBe(false);

    // Verified backup hides the reminder.
    expect(
      evaluateFirstRunBackupEligibility({
        snapshot: makeSnapshot(fiveReal, {
          exportedAtIso: '2026-05-01T00:00:00.000Z',
          format: 'zip',
          contentFingerprint: 'abc123',
        }),
        dismissed: false,
      }).show
    ).toBe(false);

    // Restored older snapshot (no lastBackupMeta) stays eligible even if device folder sync has an old file name.
    expect(
      evaluateFirstRunBackupEligibility({
        snapshot: makeSnapshot(fiveReal),
        backupSyncStatus: {
          supported: true,
          configured: true,
          folderName: 'Backups',
          configuredAtIso: '2026-05-01T00:00:00.000Z',
          lastPushAtIso: '2026-05-01T00:00:00.000Z',
          lastPushFileName: 'stale-device-copy.zip',
          permissionState: 'granted',
          lastPushError: '',
        },
        dismissed: false,
      }).show
    ).toBe(true);
  });

  it('permanently dismisses FirstRunBackupCard on Not now', () => {
    const fiveReal = [1, 2, 3, 4, 5].map((i) => makeAnimal({ id: `r${i}`, name: `Real ${i}` }));
    const onOpenBackup = vi.fn();
    render(
      <FirstRunBackupCard
        snapshot={makeSnapshot(fiveReal)}
        onOpenBackup={onOpenBackup}
      />
    );
    expect(screen.getByText('Save a safety copy of your herd')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByRole('region', { name: 'Backup setup reminder' })).toBeNull();
    expect(JSON.parse(localStorage.getItem(FIRST_RUN_BACKUP_STORAGE_KEY) ?? '{}').dismissed).toBe(true);
  });

  it('compares backup and push timestamps numerically and handles blank fingerprints and failed sync with no prior copy', () => {
    const fiveReal = [1, 2, 3, 4, 5].map((i) => makeAnimal({ id: `r${i}`, name: `Real ${i}` }));

    // Lexicographically 'Z' > '.' would falsely mark 12:00:00Z newer than 12:00:00.500Z.
    expect(
      evaluateFirstRunBackupEligibility({
        snapshot: makeSnapshot(fiveReal, {
          exportedAtIso: '2026-05-01T12:00:00Z',
          format: 'zip',
          contentFingerprint: 'abc123',
        }),
        backupSyncStatus: {
          supported: true,
          configured: true,
          folderName: 'Backups',
          configuredAtIso: '2026-05-01T00:00:00.000Z',
          lastPushAtIso: '2026-05-01T12:00:00.500Z',
          lastPushFileName: 'backup.zip',
          permissionState: 'granted',
          lastPushError: 'disk full',
        },
        dismissed: false,
      })
    ).toMatchObject({ show: true, variant: 'unverified', hasVerifiedGoodBackup: false });

    // Whitespace-only contentFingerprint is not a verified copy.
    expect(
      evaluateFirstRunBackupEligibility({
        snapshot: makeSnapshot(fiveReal, {
          exportedAtIso: '2026-05-01T12:00:00Z',
          format: 'zip',
          contentFingerprint: '   ',
        }),
        dismissed: false,
      })
    ).toMatchObject({ show: true, variant: 'unverified', hasVerifiedGoodBackup: false });

    // Failed automatic push with no prior backup uses 'failed' copy, not 'older backup on file'.
    const failedResult = evaluateFirstRunBackupEligibility({
      snapshot: makeSnapshot(fiveReal),
      backupSyncStatus: {
        supported: true,
        configured: true,
        folderName: 'Backups',
        configuredAtIso: '2026-05-01T00:00:00.000Z',
        lastPushAtIso: '2026-05-01T12:00:00.000Z',
        lastPushFileName: 'backup.zip',
        permissionState: 'granted',
        lastPushError: 'permission denied',
      },
      dismissed: false,
    });
    expect(failedResult).toMatchObject({ show: true, variant: 'failed' });

    // Deleted sample parent still marks its living offspring as sample-managed.
    const withDeletedSampleParent = [
      ...fiveReal,
      makeAnimal({
        id: 'seed-parent-1',
        name: 'Sample Parent',
        deletedAtIso: '2026-02-01T00:00:00.000Z',
      }),
      makeAnimal({
        id: 'kid-of-sample',
        name: 'Offspring',
        sireId: 'seed-parent-1',
      }),
    ];
    expect(
      evaluateFirstRunBackupEligibility({
        snapshot: makeSnapshot(withDeletedSampleParent),
        dismissed: false,
      })
    ).toMatchObject({ show: false, isSampleMode: true });
  });
});
