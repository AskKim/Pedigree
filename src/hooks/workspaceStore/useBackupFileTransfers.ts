/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Getting whole databases in and out of the browser — a platform export, a
 * SQLite file — without ever letting a bad file replace the live workspace silently.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Backup file transfers and platform import apply, extracted from `useWorkspaceStore`
 * (Q7 slice: backup file transfers).
 *
 * Three rules live here:
 * 1. A SQLite export is refused when the serialized database holds no animals but the live workspace
 *    does. That mismatch is the symptom of a save still in flight, and shipping an empty file over a
 *    full herd is unrecoverable.
 * 2. Every file that replaces the workspace is inspected first (`inspectSqliteRestoreBytes`) and the
 *    import writes a safety rolling backup before the adapter is asked to accept the bytes.
 * 3. A platform import merges instead of replacing: conflicts are resolved by the caller's choices,
 *    imported animals get attention flags, and the merge still takes a safety rolling backup
 *    first, because merged rows can overwrite local ones.
 *
 * The transfer functions are plain actions over ports; `useBackupFileTransfers` is the memoised
 * adapter the store spreads its shared ports into.
 */

import { requireAdapter } from '../../domain/models/helpers';
import { useCallback } from 'react';
import type { AnimalPhoto, WorkspaceSnapshot } from '../../domain/models';
import type { PreRestoreArchiveInspection } from '../../domain/archiveInspector';
import type { ConflictSelectionMap } from '../../domain/importers/conflictResolver';
import type {
  PlatformImportApplySummary,
  PlatformImportPreview,
} from '../../domain/importers/importerTypes';
import {
  createImportBatchId,
  loadImportBatches,
  markBatchUndone,
  planImportBatchRollback,
  recordImportBatch,
  type ImportBatchSummary,
} from '../../domain/importers/importBatchHistory';
import {
  applyImportConflictAttentionFlags,
  describeImportConflictCard,
} from '../../domain/animalConflicts';
import {
  buildRestoreMeta,
  hasWorkspaceDataToProtect,
  stripRestoredBackupBookkeeping,
  countOrphanAnimalPhotos,
  describeOrphanPhotoNote,
} from '../../domain/backupStatus';
import { formatByteSizePure } from '../../domain/imageOptimizationSpec';
import {
  SQLITE_BACKUP_UNSEALED_WARNING,
  checkSqliteBackupSeal,
} from '../../domain/backupIntegrity';
import { clearStorageFullKnown, getAdjustedNowIsoUtc } from '../../storage/storageProtection';
import { logDiagnosticEvent } from '../../storage/crashLogger';
import { invalidateSpeciesSelectorCache } from './speciesSelectors';
import { clearPhotoCache } from './usePhotoCache';
import { nextPaint } from './paintBeforeWrite';
import { loadSampleData, loadSyncAndExports, runMutation } from './slicePorts';
import { loadPendingKeeperAction } from './pendingKeeperActionLazy';

/** The adapter reads and writes a backup file needs; the full `StorageAdapter` satisfies them. */
export interface BackupFileTransferStoragePort {
  replaceSnapshot(snapshot: WorkspaceSnapshot): Promise<void>;
  saveSettings(settings: WorkspaceSnapshot['settings']): Promise<void>;
  exportRawSqliteBytes(): Promise<Uint8Array | null>;
  inspectRawSqliteBytes?(
    bytes: Uint8Array,
    options?: { lightweightPhotos?: boolean }
  ): Promise<WorkspaceSnapshot>;
  importRawSqliteBytes?(
    bytes: Uint8Array,
    options?: { lightweightPhotos?: boolean }
  ): Promise<WorkspaceSnapshot>;
}

/** The banner the store raises when an import left animals that need a human decision. */
interface ImportConflictAlertDetail {
  message: string;
  speciesNames: string[];
  conflictedCount: number;
}

export interface BackupFileTransfersDeps {
  snapshot: WorkspaceSnapshot | null;
  snapshotRef: { current: WorkspaceSnapshot | null };
  adapterRef: { current: BackupFileTransferStoragePort | null };
  writeQueueRef: { current: Promise<unknown> };
  photoCacheRef: Parameters<typeof clearPhotoCache>[0];
  enqueueStoreMutation: <T>(task: () => Promise<T>) => Promise<T>;
  reloadFromAdapter: () => Promise<void>;
  saveSafetyRollingBackup: (targetSnapshot: WorkspaceSnapshot, note?: string) => Promise<unknown>;
  clearLocalSyncAndBackupReminderState: () => Promise<void>;
  refreshStorageStatus: () => void;
  refreshVaultAndColdStore: () => void;
  notify: (message: string) => void;
  reportPersistenceFailure: (actionLabel: string, err: unknown) => void;
  setSnapshot: (snapshot: WorkspaceSnapshot) => void;
  setWipedRecoveryContext: (context: null) => void;
  setImportConflictAlert: (alert: ImportConflictAlertDetail | null) => void;
  setActiveSpeciesName: (name: string) => void;
}

export interface ImportBatchRollbackOutcome {
  ok: boolean;
  removedCount: number;
  keptBecauseReferenced: Array<{ id: string; name: string; reason: string }>;
  alreadyUndone?: boolean;
  error?: string;
}

interface BackupFileTransfers {
  applyPlatformImportPreview: (
    preview: PlatformImportPreview,
    optimizedPhotos?: AnimalPhoto[],
    conflictSelections?: ConflictSelectionMap
  ) => Promise<PlatformImportApplySummary | void>;
  rollbackImportBatch: (batchId: string) => Promise<ImportBatchRollbackOutcome>;
  exportSqliteBytes: () => Promise<Uint8Array | null>;
  inspectSqliteRestoreBytes: (
    bytes: Uint8Array,
    fileName?: string
  ) => Promise<PreRestoreArchiveInspection>;
  importSqliteBytes: (bytes: Uint8Array) => Promise<void>;
}

/**
 * Read the SQLite bytes only after every queued write has settled. A zero-animal file is rejected
 * when the live snapshot still holds animals: that pair means the serialize raced a pending save.
 */
export async function exportSqliteBytesAction(
  deps: Pick<BackupFileTransfersDeps, 'writeQueueRef' | 'snapshotRef' | 'adapterRef'>
): Promise<Uint8Array | null> {
  await deps.writeQueueRef.current.catch(() => undefined);
  const adapter = requireAdapter(deps.adapterRef);
  const bytes = await adapter.exportRawSqliteBytes();
  const liveAnimalCount = deps.snapshotRef.current?.animals.length ?? 0;
  if (bytes && liveAnimalCount > 0 && adapter.inspectRawSqliteBytes) {
    const inspected = await adapter.inspectRawSqliteBytes(bytes, { lightweightPhotos: true });
    if (inspected.animals.length === 0) {
      throw new Error(
        `Blocked empty SQLite export: serialized database has 0 animals while ${liveAnimalCount} animal(s) are loaded in memory. Please wait for pending saves or export a JSON backup.`
      );
    }
  }
  return bytes;
}

/** Compare an incoming file with the live workspace before anything is replaced. */
export async function inspectSqliteRestoreBytesAction(
  deps: Pick<BackupFileTransfersDeps, 'snapshot' | 'snapshotRef' | 'adapterRef'>,
  bytes: Uint8Array,
  fileName = 'backup.sqlite'
): Promise<PreRestoreArchiveInspection> {
  const adapter = requireAdapter(deps.adapterRef);
  if (!adapter.inspectRawSqliteBytes) {
    throw new Error(
      'This browser cannot check this database backup before restore. Restore a JSON or ZIP backup instead.'
    );
  }
  const incomingSnap = await adapter.inspectRawSqliteBytes(bytes, { lightweightPhotos: true });
  const baseSnap = deps.snapshotRef.current ?? deps.snapshot ?? incomingSnap;
  const { inspectSnapshotBeforeRestorePure } = await import('../../domain/archiveInspector');
  const fileWarnings =
    checkSqliteBackupSeal(bytes) === 'unsealed' ? [SQLITE_BACKUP_UNSEALED_WARNING] : [];
  return inspectSnapshotBeforeRestorePure(incomingSnap, baseSnap, {
    fileName,
    sourceFormat: 'sqlite',
    fileWarnings,
  });
}

/**
 * Replace the workspace with a SQLite file. The safety rolling backup is written first, the incoming
 * settings are stripped of the old reminder state, and the sync outbox is cleared so the restored
 * rows are not re-uploaded as edits.
 */
export async function importSqliteBytesAction(
  deps: BackupFileTransfersDeps,
  bytes: Uint8Array
): Promise<void> {
  return runMutation(deps, async () => {
    const currentSnapshot = deps.snapshotRef.current;
    try {
      invalidateSpeciesSelectorCache();
      if (currentSnapshot && hasWorkspaceDataToProtect(currentSnapshot)) {
        await deps.saveSafetyRollingBackup(currentSnapshot, 'Backup Copy before SQLite import');
      }
      clearPhotoCache(deps.photoCacheRef);
      const adapter = requireAdapter(deps.adapterRef);
      if (!adapter.importRawSqliteBytes) {
        throw new Error(
          'This browser cannot load this database backup. Restore a JSON or ZIP backup instead.'
        );
      }
      const snap = await adapter.importRawSqliteBytes(bytes, { lightweightPhotos: true });
      try {
        snap.settings = stripRestoredBackupBookkeeping(
          snap,
          buildRestoreMeta({ format: 'sqlite' })
        ).settings;
        await adapter.saveSettings(snap.settings);
        await deps.clearLocalSyncAndBackupReminderState();
        deps.snapshotRef.current = snap;
        deps.setSnapshot(snap);
        deps.setWipedRecoveryContext(null);
        void deps.refreshStorageStatus();
        void deps.refreshVaultAndColdStore();
        deps.notify(
          `Loaded SQLite database (${snap.animals.length} animal${snap.animals.length === 1 ? '' : 's'}, ${(snap.animalPhotos ?? []).length} photo${(snap.animalPhotos ?? []).length === 1 ? '' : 's'}).`
        );
      } catch (err) {
        if (currentSnapshot) {
          await adapter.replaceSnapshot(currentSnapshot);
          await deps.reloadFromAdapter();
          throw new Error(`${err};put back`);
        }
        throw err;
      }
    } catch (err) {
      deps.reportPersistenceFailure('load SQLite database file', err);
      throw err;
    }
  });
}

export function useBackupFileTransfers(deps: BackupFileTransfersDeps): BackupFileTransfers {
  const {
    snapshot,
    snapshotRef,
    adapterRef,
    writeQueueRef,
    photoCacheRef,
    enqueueStoreMutation,
    reloadFromAdapter,
    saveSafetyRollingBackup,
    clearLocalSyncAndBackupReminderState,
    refreshStorageStatus,
    refreshVaultAndColdStore,
    notify,
    reportPersistenceFailure,
    setSnapshot,
    setWipedRecoveryContext,
    setImportConflictAlert,
    setActiveSpeciesName,
  } = deps;

  const applyPlatformImportPreview = useCallback(
    async (
      preview: PlatformImportPreview,
      optimizedPhotos: AnimalPhoto[] = [],
      conflictSelections: ConflictSelectionMap = {}
    ) => {
      return enqueueStoreMutation(async (): Promise<PlatformImportApplySummary | void> => {
        const currentSnapshot = snapshotRef.current;
        if (!currentSnapshot) return;

        try {
          invalidateSpeciesSelectorCache();
          // This door has no shared installer, so it clears the previous file's sentence itself.
          setImportConflictAlert(null);
          const { resolveAnimalsWithConflictChoices, applySampleParentImportChoice } =
            await import('../../domain/importers/conflictResolver');
          const conflictResolvedAnimals = resolveAnimalsWithConflictChoices(
            preview.animals,
            currentSnapshot,
            conflictSelections,
            preview.conflicts
          );
          // Sample-parent guard (audit #4 finding 1): recomputed here against the live herd, so
          // no door can land an imported animal as sample data, or take a sample record over,
          // without the keeper's choice from the preview. Absent a choice the safe default
          // keeps imported animals as the keeper's and clears the sample link.
          const sampleChoice = applySampleParentImportChoice({
            existingAnimals: currentSnapshot.animals,
            animals: conflictResolvedAnimals,
            breedings: preview.breedings,
            choice: preview.sampleParentChoice ?? 'keep-mine',
          });
          const resolvedAnimals = sampleChoice.animals;
          const remapId = (id: string) => sampleChoice.idRemap.get(id) ?? id;
          const skipped = sampleChoice.skippedAnimalIds;
          const relink = (id: string) => (skipped.has(id) ? '' : remapId(id));
          const adjustedPhotos = optimizedPhotos
            .filter((photo) => !skipped.has(photo.animalId))
            .map((photo) => ({ ...photo, animalId: remapId(photo.animalId) }));
          const unlink = <T extends object>(row: T, key: 'linkedAnimalId' | 'animalId') => ({
            ...row,
            [key]: relink((row as Record<string, string>)[key]),
          });
          const adjustedTasks = preview.tasks.map((task) => unlink(task, 'linkedAnimalId'));
          const adjustedCareLogs = preview.careLogs.map((log) => unlink(log, 'animalId'));
          const adjustedShows = preview.shows.map((show) => ({
            ...show,
            enteredAnimalIds: show.enteredAnimalIds.filter((id) => !skipped.has(id)).map(remapId),
            results: (show.results ?? [])
              .filter((r) => !skipped.has(r.animalId))
              .map((r) => ({ ...r, animalId: remapId(r.animalId) })),
          }));
          const n = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
          const sampleChoiceNote = [
            skipped.size ? ` Skipped ${n(skipped.size, 'flagged animal')}, as you chose.` : '',
            sampleChoice.idRemap.size
              ? ` ${n(sampleChoice.idRemap.size, 'imported animal')} matched a sample animal; now its own record.`
              : '',
            sampleChoice.clearedParentLinks
              ? ` ${n(sampleChoice.clearedParentLinks, 'sample parent link')} cleared; they stay yours.`
              : '',
            sampleChoice.droppedBreedings
              ? ` ${n(sampleChoice.droppedBreedings, 'sample-parent breeding')} left out.`
              : '',
          ].join('');
          let localAdjustedSnapshot = currentSnapshot;
          let incomingSpeciesProfiles = preview.newSpeciesProfiles;
          if (preview.newSpeciesProfiles.length > 0) {
            const ts = getAdjustedNowIsoUtc();
            const offset = preview.newSpeciesProfiles.length;
            incomingSpeciesProfiles = preview.newSpeciesProfiles.map((sp, idx) => ({
              ...sp,
              sortOrder: idx,
              updatedAt: ts,
            }));
            localAdjustedSnapshot = {
              ...currentSnapshot,
              speciesProfiles: currentSnapshot.speciesProfiles.map((sp, idx) => ({
                ...sp,
                sortOrder: idx + offset,
              })),
            };
          }

          const incoming: WorkspaceSnapshot = {
            settings: localAdjustedSnapshot.settings,
            speciesProfiles: incomingSpeciesProfiles,
            animals: resolvedAnimals,
            animalPhotos: adjustedPhotos,
            cages: preview.cages,
            breedings: sampleChoice.breedings,
            tasks: adjustedTasks,
            careLogs: adjustedCareLogs,
            shows: adjustedShows,
            feedBatches: [],
            feedAllocations: [],
            ledgerEntries: [],
            processingLogs: [],
            youthProjectBooks: [],
            clientContacts: [],
            waitlistEntries: [],
            animalReservations: [],
            woolHarvests: [],
            mileageLogs: [],
            journalEntries: [],
            judgeClubs: [],
            judgeAssignments: [],
            judgeExpenses: [],
          };
          const {
            mergeWorkspaceSnapshots,
            countPlatformImportGained,
            countPlatformImportAddedRecords,
            describePlatformImportComplete,
          } = await loadSyncAndExports();
          const merged = mergeWorkspaceSnapshots(localAdjustedSnapshot, incoming);
          const importedIds = new Set(resolvedAnimals.map((a) => a.id));
          const flagRes = applyImportConflictAttentionFlags(merged.snapshot.animals, importedIds);
          let finalSnapshot: WorkspaceSnapshot = {
            ...merged.snapshot,
            animals: flagRes.animals,
          };
          // Importing a species' records removes that species' sample rows in the same single
          // write: merge mode must never leave the sample herd standing beside the real one.
          // Just-imported animals, barn descendants of sample parents, and sample parents the
          // keeper chose to keep are excluded from that purge; the note says what happened to
          // them instead. The loop lives in the sample-data module, so it loads with the purge
          // it runs, not at boot.
          const removedSampleNote = await (async (): Promise<string> => {
            if (preview.speciesDetected.length === 0) return '';
            const { purgeImportedSpeciesSamplesPure } = await loadSampleData();
            const purge = purgeImportedSpeciesSamplesPure(finalSnapshot, preview.speciesDetected, [...importedIds], [...sampleChoice.keepSampleAnimalIds]);
            finalSnapshot = purge.snapshot;
            return purge.note;
          })();
          const preExistingAnimalIds = new Set(
            currentSnapshot.animals.map((a) => a.id)
          );
          const nowIsoForBatch = getAdjustedNowIsoUtc();
          const nowMsForBatch = Date.parse(nowIsoForBatch);
          const usedBatchIds = new Set<string>();
          const batchesBySpecies = new Map<
            string,
            { batchId: string; species: string; addedAnimalIds: string[]; latestUpdatedAtMs: number }
          >();
          const getOrCreateSpeciesBatch = (rawSpecies: string) => {
            const species = rawSpecies.trim() || preview.speciesDetected[0] || '';
            const key = species.toLowerCase();
            let entry = batchesBySpecies.get(key);
            if (!entry) {
              let id = createImportBatchId(nowIsoForBatch);
              while (usedBatchIds.has(id)) {
                id = createImportBatchId(nowIsoForBatch);
              }
              usedBatchIds.add(id);
              entry = {
                batchId: id,
                species,
                addedAnimalIds: [],
                latestUpdatedAtMs: nowMsForBatch,
              };
              batchesBySpecies.set(key, entry);
            }
            return entry;
          };

          const addedAnimalIds: string[] = [];
          finalSnapshot = {
            ...finalSnapshot,
            animals: finalSnapshot.animals.map((animal) => {
              if (
                !animal.deletedAtIso &&
                importedIds.has(animal.id) &&
                !preExistingAnimalIds.has(animal.id)
              ) {
                const spBatch = getOrCreateSpeciesBatch(animal.species);
                spBatch.addedAnimalIds.push(animal.id);
                addedAnimalIds.push(animal.id);
                const parsedMs = animal.updatedAt ? Date.parse(animal.updatedAt) : NaN;
                if (Number.isFinite(parsedMs) && parsedMs > spBatch.latestUpdatedAtMs) {
                  spBatch.latestUpdatedAtMs = parsedMs;
                }
                return {
                  ...animal,
                  importBatchId: spBatch.batchId,
                  ...(preview.markNewAnimalsPedigreePending ? { pedigreePending: true } : {}),
                };
              }
              return animal;
            }),
          };
          const speciesBatchList = Array.from(batchesBySpecies.values());
          const primaryBatchId = speciesBatchList[0]?.batchId;
          if (hasWorkspaceDataToProtect(currentSnapshot)) {
            await saveSafetyRollingBackup(
              currentSnapshot,
              `Backup Copy before ${preview.platformName} merge import`
            );
          }
          notify(`Merging ${resolvedAnimals.length} ${preview.platformName} animals into the local database…`);
          // Paint the note before the write takes the main thread.
          await nextPaint();
          await (await loadPendingKeeperAction()).b('import', currentSnapshot);
          await requireAdapter(adapterRef).replaceSnapshot(finalSnapshot);
          await reloadFromAdapter();
          clearStorageFullKnown();
          if (speciesBatchList.length > 0) {
            const matchedCountBySpecies = new Map<string, number>();
            for (const resolved of resolvedAnimals) {
              if (!preExistingAnimalIds.has(resolved.id)) continue;
              const key = (resolved.species || preview.speciesDetected[0] || '').trim().toLowerCase();
              matchedCountBySpecies.set(key, (matchedCountBySpecies.get(key) ?? 0) + 1);
            }
            for (const spBatch of speciesBatchList) {
              const batchImportedAt = Number.isFinite(spBatch.latestUpdatedAtMs)
                ? new Date(spBatch.latestUpdatedAtMs).toISOString()
                : nowIsoForBatch;
              const rowsMatched =
                speciesBatchList.length === 1
                  ? preview.matchedExistingAnimalsCount
                  : matchedCountBySpecies.get(spBatch.species.toLowerCase()) ?? 0;
              const batchSummary: ImportBatchSummary = {
                batchId: spBatch.batchId,
                species: spBatch.species,
                platformName: preview.platformName,
                importedAt: batchImportedAt,
                addedAnimalIds: spBatch.addedAnimalIds,
                rowsAdded: spBatch.addedAnimalIds.length,
                rowsMatched,
              };
              recordImportBatch(batchSummary);
            }
          }
          const conflictCard = describeImportConflictCard(flagRes);
          if (conflictCard) {
            setImportConflictAlert(conflictCard);
            logDiagnosticEvent({
              level: 'warn',
              category: 'storage',
              message: `${preview.platformName} import conflict alert: ${conflictCard.message}`,
            });
          }
          if (preview.speciesDetected.length === 1) {
            setActiveSpeciesName(preview.speciesDetected[0]);
          } else if (preview.newSpeciesProfiles.length > 0) {
            setActiveSpeciesName(preview.newSpeciesProfiles[0].name);
          }
          const origPhotoBytes = adjustedPhotos.reduce((acc, p) => acc + p.originalBytes, 0);
          const storedPhotoBytes = adjustedPhotos.reduce((acc, p) => acc + p.storedBytes, 0);
          const photoSummary =
            adjustedPhotos.length > 0
              ? `, ${adjustedPhotos.length} optimized photos (${formatByteSizePure(
                  origPhotoBytes
                )} → ${formatByteSizePure(storedPhotoBytes)})`
              : '';
          const newSpSummary =
            preview.newSpeciesProfiles.length > 0
              ? `, +${preview.newSpeciesProfiles.length} custom species (${preview.newSpeciesProfiles
                  .map((s) => s.name)
                  .join(', ')})`
              : '';
          // The same sentences the native restore prints, so neither door loses a value in silence.
          // The sample-parent warning asked for a choice in the review; the choice note above
          // is its outcome, so the toast does not repeat the question after the write.
          const warningNote = preview.warnings
            .filter((warning) => warning !== preview.sampleParentImpact?.warning)
            .join(' ');
          // The counts are read from the two snapshots, so the toast and the hub report what the herd
          // gained rather than what the file offered: a second import of the same file adds nothing
          // and says so, and the weights a spreadsheet stores on the animals get their own number.
          const gained = countPlatformImportGained(currentSnapshot, finalSnapshot);
          const orphanPhotoNote = describeOrphanPhotoNote(countOrphanAnimalPhotos(finalSnapshot));
          notify(
            `${describePlatformImportComplete(
              preview.platformName,
              gained,
              preview.matchedExistingAnimalsCount
            )}${photoSummary}${newSpSummary}.${removedSampleNote}${sampleChoiceNote}${
              warningNote && ` ${warningNote}`
            }${
              flagRes.alertMessage ? ` ${flagRes.alertMessage}` : ''
            }${orphanPhotoNote ? ` ${orphanPhotoNote}` : ''}`
          );
          return {
            platformName: preview.platformName,
            animalCount: gained.animals,
            weightCount: gained.weights,
            recordCount: countPlatformImportAddedRecords(currentSnapshot, finalSnapshot),
            sampleRemovedNote: `${removedSampleNote}${sampleChoiceNote}`,
            ...(primaryBatchId && addedAnimalIds.length > 0
              ? { batchId: primaryBatchId, addedAnimalIds }
              : {}),
          };
        } catch (err) {
          reportPersistenceFailure(`import ${preview.platformName} data`, err);
          throw err;
        } finally {
          await (await loadPendingKeeperAction()).c();
        }
      });
    },
    [enqueueStoreMutation, reloadFromAdapter, notify, reportPersistenceFailure, saveSafetyRollingBackup]
  );

  const rollbackImportBatch = useCallback(
    async (batchId: string): Promise<ImportBatchRollbackOutcome> => {
      return enqueueStoreMutation(async (): Promise<ImportBatchRollbackOutcome> => {
        const currentSnapshot = snapshotRef.current;
        if (!currentSnapshot) {
          return {
            ok: false,
            removedCount: 0,
            keptBecauseReferenced: [],
            error: 'Workspace is not ready yet. Try again in a moment.',
          };
        }
        const batch = loadImportBatches().find((item) => item.batchId === batchId);
        if (!batch || batch.undoneAt) {
          return {
            ok: true,
            removedCount: 0,
            keptBecauseReferenced: [],
            alreadyUndone: true,
          };
        }
        const plan = planImportBatchRollback(currentSnapshot, batch);
        if (plan.removableAnimalIds.length === 0) {
          markBatchUndone(batchId, getAdjustedNowIsoUtc());
          return {
            ok: true,
            removedCount: 0,
            keptBecauseReferenced: plan.keptBecauseReferenced,
          };
        }
        // Mandatory pre-rollback safety copy: abort rollback if it fails.
        try {
          await saveSafetyRollingBackup(
            currentSnapshot,
            `Safety copy before undoing ${batch.platformName} import`
          );
        } catch {
          return {
            ok: false,
            removedCount: 0,
            keptBecauseReferenced: plan.keptBecauseReferenced,
            error: 'Could not save a safety backup copy first, so no imported animals were removed.',
          };
        }
        try {
          const removeSet = new Set(plan.removableAnimalIds);
          const nextSnapshot: WorkspaceSnapshot = {
            ...currentSnapshot,
            animals: currentSnapshot.animals.filter((animal) => !removeSet.has(animal.id)),
            animalPhotos: currentSnapshot.animalPhotos.filter((photo) => !removeSet.has(photo.animalId)),
          };
          await (await loadPendingKeeperAction()).b('save', currentSnapshot);
          await requireAdapter(adapterRef).replaceSnapshot(nextSnapshot);
          await reloadFromAdapter();
          markBatchUndone(batchId, getAdjustedNowIsoUtc());
          const removedCount = plan.removableAnimalIds.length;
          notify(
            `Removed ${removedCount} ${removedCount === 1 ? 'animal' : 'animals'} from ${batch.platformName} import.`
          );
          return {
            ok: true,
            removedCount,
            keptBecauseReferenced: plan.keptBecauseReferenced,
          };
        } catch (err) {
          reportPersistenceFailure(`undo ${batch.platformName} import`, err);
          return {
            ok: false,
            removedCount: 0,
            keptBecauseReferenced: plan.keptBecauseReferenced,
            error: 'Could not finish undoing this import. Your safety backup copy was saved.',
          };
        } finally {
          await (await loadPendingKeeperAction()).c();
        }
      });
    },
    [enqueueStoreMutation, reloadFromAdapter, notify, reportPersistenceFailure, saveSafetyRollingBackup]
  );

  const exportSqliteBytes = useCallback(
    () => exportSqliteBytesAction({ writeQueueRef, snapshotRef, adapterRef }),
    [writeQueueRef, snapshotRef, adapterRef]
  );

  const inspectSqliteRestoreBytes = useCallback(
    (bytes: Uint8Array, fileName = 'backup.sqlite') =>
      inspectSqliteRestoreBytesAction({ snapshot, snapshotRef, adapterRef }, bytes, fileName),
    [snapshot, snapshotRef, adapterRef]
  );

  const importSqliteBytes = useCallback(
    (bytes: Uint8Array) =>
      importSqliteBytesAction(
        {
          snapshot,
          snapshotRef,
          adapterRef,
          writeQueueRef,
          photoCacheRef,
          enqueueStoreMutation,
          reloadFromAdapter,
          saveSafetyRollingBackup,
          clearLocalSyncAndBackupReminderState,
          refreshStorageStatus,
          refreshVaultAndColdStore,
          notify,
          reportPersistenceFailure,
          setSnapshot,
          setWipedRecoveryContext,
          setImportConflictAlert,
          setActiveSpeciesName,
        },
        bytes
      ),
    [
      snapshot,
      snapshotRef,
      adapterRef,
      writeQueueRef,
      photoCacheRef,
      enqueueStoreMutation,
      reloadFromAdapter,
      saveSafetyRollingBackup,
      clearLocalSyncAndBackupReminderState,
      refreshStorageStatus,
      refreshVaultAndColdStore,
      notify,
      reportPersistenceFailure,
      setSnapshot,
      setWipedRecoveryContext,
      setImportConflictAlert,
      setActiveSpeciesName,
    ]
  );

  return { applyPlatformImportPreview, rollbackImportBatch, exportSqliteBytes, inspectSqliteRestoreBytes, importSqliteBytes };
}

