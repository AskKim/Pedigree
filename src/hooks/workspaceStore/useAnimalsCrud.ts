/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Adding, editing, archiving and deleting animals, all written through one queue.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Animal create/update/archive/delete, extracted from `useWorkspaceStore` as a sub-hook.
 *
 * These four actions share one shape: serialize through `enqueueStoreMutation`, read the committed
 * snapshot, build revisioned rows, write rows and outbox operations together, reload, then toast.
 * Keeping them together is what makes the invariants visible — every animal row that changes gets a
 * `_rev` bump and a matching outbox operation, and a destructive delete writes a safety snapshot
 * before it unlinks or removes anything.
 *
 * Ownership split: the store keeps the snapshot ref, the adapter instance, the mutation queue and
 * the selection state; this slice receives them as narrow functions and never reads React state
 * except through the documented fallback.
 */
import { useCallback } from 'react';
import type { AnimalSaveDraft } from '../../domain/animalConflicts';
import {
  ConcurrentEditConflictError,
  getAnimalOverwriteChangedFields,
  STALE_ANIMAL_SAVE_MESSAGE,
  mergeConcurrentAnimalEdit,
} from '../../domain/animalConflicts';
import type { OptimizedImagePayload } from '../../domain/imageOptimizationSpec';
import type {
  Animal,
  AnimalPhoto,
  BreedingRecord,
  WorkspaceSnapshot,
} from '../../domain/models';

import {
  canRestoreToHerd,
  generateUuid,
  isSameSpecies,
  normalizeIgnoredConflicts,
  normalizeRufusLevel,
  reconcileCarrierTraitLists,
  selectOpenTasks,
  YMD_DATE,
} from '../../domain/models';
import { createOutboxOperation, diffEntityFieldsToOperations, type SyncOperation } from '../../domain/syncOutbox';
import { logDiagnosticEvent } from '../../storage/crashLogger';
import { localSaveNotice } from '../../app/localSaveNotice';
import { runMutation } from './slicePorts';
import { syncStaleAndReload } from './useSnapshotReload';
import { loadPendingKeeperAction } from './pendingKeeperActionLazy';

/** The adapter methods animal mutations use. */
export interface AnimalsCrudAdapter {
  saveAnimal(animal: Animal): Promise<void>;
  saveAnimalPhotosBatch(photos: AnimalPhoto[]): Promise<void>;
  saveAnimalsBatch(animals: Animal[]): Promise<void>;
  saveBreeding(breeding: BreedingRecord): Promise<void>;
  deleteAnimalsBatch(ids: string[]): Promise<void>;
  /** One write: stubs replace the rows and their photos/care/wool/reservations go with them. */
  replaceAnimalsWithStubsBatch(stubs: Animal[]): Promise<void>;
  deleteAnimalPhoto?(id: string): Promise<void>;
  deleteAnimalPhotosBatch?(ids: string[]): Promise<void>;
  syncFromPersistedStorageIfStale?: () => Promise<boolean>;
}

export interface AnimalsCrudDeps {
  enqueueStoreMutation: <T>(task: () => Promise<T>) => Promise<T>;
  snapshotRef: { current: WorkspaceSnapshot | null };
  /** React-state snapshot; only a fallback for when `snapshotRef.current` is still empty. */
  fallbackSnapshot: WorkspaceSnapshot | null;
  adapter: AnimalsCrudAdapter;
  deviceId: string;
  nextEntityRev: (entityUuid: string, currentRev?: number) => number;
  allocateNextLogicalCounter: () => number;
  nowIsoUtc: () => string;
  recordOutboxOps: (operations: SyncOperation[]) => Promise<void>;
  reloadFromAdapter: () => Promise<void>;
  reloadFromAdapterSilently: () => Promise<void>;
  notify: (message: string) => void;
  reportPersistenceFailure: (action: string, error: unknown, options?: { partial?: boolean }) => void;
  rememberPhoto: (photoId: string, dataUrl: string) => void;
  forgetPhoto: (photoId: string) => void;
  saveSafetyRollingBackup: (snapshot: WorkspaceSnapshot) => Promise<unknown>;
  selectedAnimalId: string | null;
  pedigreeAnimalId: string | null;
  clearSelectedAnimal: () => void;
  clearPedigreeAnimal: () => void;
  isOpfsSupported: () => boolean;
  /** Late-bound: the offload action is created after this hook, so it is read at call time. */
  getOffloadAnimals: () => ((animalIds: string[]) => Promise<unknown | null>) | null;
}

/** Create or update one animal, optionally linking it as a parent and attaching photos. */
export async function saveAnimalAction(
  deps: AnimalsCrudDeps,
  draft: AnimalSaveDraft,
  linkParentTarget?: { childId: string; asSire: boolean },
  initialPhotos?: Array<OptimizedImagePayload & { caption?: string }>
): Promise<string | null> {
  // Capture the base BEFORE enqueueing: the queue syncs stale storage first, refreshing
  // snapshotRef with another tab's row, so reading it inside the task would make base === remote
  // and a one-click save would silently overwrite that tab's edits (9.1).
  const preSyncBase =
    draft._concurrentBase ??
    (draft.id ? deps.snapshotRef.current?.animals.find((a) => a.id === draft.id) : undefined);
  return runMutation(deps, async () => {
    const { _concurrentBase, _forceConcurrentOverwrite, ...cleanDraft } = draft;
    const adapter = deps.adapter;
    const base = preSyncBase;
    await syncStaleAndReload(adapter, deps.reloadFromAdapterSilently);
    const latestSnapshot = deps.snapshotRef.current ?? deps.fallbackSnapshot;
    const previous = cleanDraft.id
      ? latestSnapshot?.animals.find((a) => a.id === cleanDraft.id)
      : undefined;
    const birthDateIso = cleanDraft.birthDateIso;
    const lateParents =
      !birthDateIso || !YMD_DATE.test(birthDateIso)
        ? []
        : (
            [
              ['Sire', cleanDraft.sireId],
              ['Dam', cleanDraft.damId],
            ] as const
          ).flatMap(([role, id]) => {
            const parent = id ? latestSnapshot?.animals.find((a) => a.id === id) : undefined;
            return parent?.birthDateIso &&
              YMD_DATE.test(parent.birthDateIso) &&
              parent.birthDateIso > birthDateIso
              ? [`${role}${parent.name.trim() ? ` ${parent.name.trim()}` : ''} (born ${parent.birthDateIso})`]
              : [];
          });
    if (lateParents.length > 0) {
      deps.notify(
        `Birth date ${birthDateIso} is before its ${lateParents.join(' and ')}. Fix the birth date or choose another parent.`
      );
      return null;
    }
    const hasExplicitRaw = typeof cleanDraft.genotypeRaw === 'string';
    const trimmedRaw = (cleanDraft.genotypeRaw || '').trim();
    const needsGeneticsEngine =
      (hasExplicitRaw && Boolean(trimmedRaw)) ||
      (!hasExplicitRaw && Boolean(cleanDraft.genotype && cleanDraft.genotype.length > 0));
    let parsedGeno =
      !hasExplicitRaw && cleanDraft.genotype && cleanDraft.genotype.length > 0
        ? cleanDraft.genotype
        : [];
    let normalizedRaw = trimmedRaw;
    if (needsGeneticsEngine) {
      const { formatGenotypeArray, parseGenotypeString } = await import('../../domain/geneticsEngine');
      if (hasExplicitRaw && trimmedRaw) {
        parsedGeno =
          cleanDraft.genotype &&
          cleanDraft.genotype.length > 0 &&
          formatGenotypeArray(cleanDraft.genotype) === trimmedRaw
            ? cleanDraft.genotype
            : parseGenotypeString(trimmedRaw, cleanDraft.species);
      }
      normalizedRaw = trimmedRaw || (hasExplicitRaw ? '' : formatGenotypeArray(parsedGeno));
    }

    const carriers = reconcileCarrierTraitLists(
      cleanDraft.suspectedCarrierOf,
      cleanDraft.confirmedCarrierOf,
      cleanDraft.clearedCarrierOf
    );

    const resolvedIgnored = normalizeIgnoredConflicts(
      cleanDraft.ignoredConflicts ?? previous?.ignoredConflicts
    );

    const animalId = cleanDraft.id || generateUuid();
    const rev = deps.nextEntityRev(animalId, previous?._rev);
    let adjustedTs = deps.nowIsoUtc();
    if (previous?.updatedAt && adjustedTs <= previous.updatedAt) {
      const prevMs = Date.parse(previous.updatedAt);
      if (Number.isFinite(prevMs)) {
        adjustedTs = new Date(prevMs + 1).toISOString();
      }
    }

    const candidateAnimal: Animal = {
      ...cleanDraft,
      id: animalId,
      tattoo: cleanDraft.tattoo.trim(),
      name: cleanDraft.name.trim(),
      // A save that does not carry a status keeps the stored one; a new row starts Active. Only
      // an explicit keeper edit (or a draft that names a status) can move it to Retired/Archived/
      // Sold/Deceased/Culled.
      status: cleanDraft.status || previous?.status || 'Active',
      archived: cleanDraft.archived ?? previous?.archived ?? false,
      needsAttention: cleanDraft.needsAttention ?? previous?.needsAttention ?? false,
      ignoredConflicts: resolvedIgnored,
      genotype: parsedGeno,
      genotypeRaw: normalizedRaw,
      rufusLevel: normalizeRufusLevel(cleanDraft.rufusLevel),
      suspectedCarrierOf: carriers.suspectedCarrierOf,
      confirmedCarrierOf: carriers.confirmedCarrierOf,
      clearedCarrierOf: carriers.clearedCarrierOf,
      _rev: rev,
      createdAt: cleanDraft.createdAt || previous?.createdAt || adjustedTs,
      updatedAt: adjustedTs,
    };

    // An editor save carries the copy the form opened on. If another tab changed the herd state
    // that owns this row (status or archive), offloaded or removed it, or restored the workspace
    // after the form opened, the stale copy is refused instead of written over the newer state.
    if (_concurrentBase) {
      const openedBase = _concurrentBase;
      const openedRestoreAtIso = openedBase._openedAtRestoreIso;
      const currentRestoreAtIso = latestSnapshot?.settings.lastRestoreMeta?.restoredAtIso;
      const restoreChanged =
        (openedRestoreAtIso ?? undefined) !== (currentRestoreAtIso ?? undefined);
      const herdStateChanged =
        !previous ||
        openedBase.status !== previous.status ||
        Boolean(openedBase.archived) !== Boolean(previous.archived) ||
        (openedBase.offloadedColdKey ?? '') !== (previous.offloadedColdKey ?? '') ||
        (openedBase.offloadedAtIso ?? '') !== (previous.offloadedAtIso ?? '');
      if (restoreChanged || herdStateChanged) {
        throw new ConcurrentEditConflictError(
          [],
          previous ?? null,
          STALE_ANIMAL_SAVE_MESSAGE,
          { reloadOnly: true }
        );
      }
    }

    let animal = candidateAnimal;
    let mergedRemoteLabels: string[] = [];
    if (previous && base && !_forceConcurrentOverwrite) {
      const mergeResult = mergeConcurrentAnimalEdit({
        base,
        remote: previous,
        local: candidateAnimal,
      });
      if (mergeResult.status === 'conflict') {
        // The editor catches the error and shows its own warning. A one-click save has no dialog
        // to draw in, so it says the same thing in the toast and writes nothing.
        if (!_concurrentBase) {
          deps.notify(
            'Not saved: another tab changed this record. Reload the page to retry.'
          );
          return null;
        }
        throw new ConcurrentEditConflictError(mergeResult.conflictingFields, previous, undefined, {
          mergedRemoteFields: mergeResult.mergedRemoteFields,
          overwriteFields: getAnimalOverwriteChangedFields(previous, candidateAnimal),
        });
      }
      if (mergeResult.status === 'merged') {
        animal = mergeResult.mergedAnimal;
        mergedRemoteLabels = mergeResult.mergedRemoteFields.map((f) => f.label);
      }
    }

    let primaryWritten = false;
    try {
      const beforeSnapshot = latestSnapshot ?? deps.snapshotRef.current ?? deps.fallbackSnapshot;
      await (await loadPendingKeeperAction()).b('save', beforeSnapshot);
      await adapter.saveAnimal(animal);
      primaryWritten = true;
      await deps.recordOutboxOps(
        diffEntityFieldsToOperations({
          entityType: 'animal',
          previous,
          next: animal,
          deviceId: deps.deviceId,
          nextCounter: deps.allocateNextLogicalCounter,
          timestamp: adjustedTs,
          recordRev: rev,
        })
      );

      if (initialPhotos && initialPhotos.length > 0) {
        const existingPhotos = (latestSnapshot?.animalPhotos ?? []).filter(
          (p) => p.animalId === animal.id
        );
        const hasPrimary = existingPhotos.some((p) => p.isPrimary);
        const newPhotoRecords: AnimalPhoto[] = initialPhotos.map((pay, idx) => ({
          id: generateUuid(),
          species: animal.species,
          animalId: animal.id,
          isPrimary: !hasPrimary && idx === 0,
          sortOrder: existingPhotos.length + idx,
          caption: (pay.caption || '').trim(),
          originalFileName: pay.originalFileName,
          mimeType: pay.mimeType,
          width: pay.width,
          height: pay.height,
          originalBytes: pay.originalBytes,
          storedBytes: pay.storedBytes,
          thumbnailDataUrl: pay.thumbnailDataUrl,
          dataUrl: pay.dataUrl,
          createdAt: adjustedTs,
          updatedAt: adjustedTs,
        }));
        await adapter.saveAnimalPhotosBatch(newPhotoRecords);
        for (const rec of newPhotoRecords) {
          deps.rememberPhoto(rec.id, rec.dataUrl);
        }
      }

      if (linkParentTarget && latestSnapshot) {
        const child = latestSnapshot.animals.find((a) => a.id === linkParentTarget.childId);
        const expectedSex = linkParentTarget.asSire ? 'Male' : 'Female';
        if (child && isSameSpecies(child.species, animal.species) && child.id !== animal.id) {
          if (animal.sex !== expectedSex) {
            logDiagnosticEvent({
              level: 'warn',
              category: 'storage',
              message: `Prevented parent sex mismatch when linking "${animal.name}" (${animal.sex}) as ${
                linkParentTarget.asSire ? 'Sire' : 'Dam'
              } of "${child.name}"`,
            });
          } else {
            const childRev = deps.nextEntityRev(child.id, child._rev);
            const updatedChild: Animal = {
              ...child,
              sireId: linkParentTarget.asSire ? animal.id : child.sireId,
              damId: !linkParentTarget.asSire ? animal.id : child.damId,
              _rev: childRev,
              updatedAt: adjustedTs,
            };
            await adapter.saveAnimal(updatedChild);
            await deps.recordOutboxOps(
              diffEntityFieldsToOperations({
                entityType: 'animal',
                previous: child,
                next: updatedChild,
                deviceId: deps.deviceId,
                nextCounter: deps.allocateNextLogicalCounter,
                timestamp: adjustedTs,
                recordRev: childRev,
              })
            );
          }
        }
      }

      await deps.reloadFromAdapter();
      const baseNotify = localSaveNotice(
        initialPhotos && initialPhotos.length > 0
          ? `${animal.name} saved with ${initialPhotos.length} optimized photo(s).`
          : `${animal.name} (${animal.tattoo || 'No ID'}) saved.`
      );
      deps.notify(
        mergedRemoteLabels.length > 0
          ? `${baseNotify} Merged concurrent updates (${mergedRemoteLabels.join(', ')}).`
          : baseNotify
      );
      return animal.id;
    } catch (err) {
      if (primaryWritten) {
        await deps.reloadFromAdapter().catch(() => undefined);
        deps.reportPersistenceFailure(`save ${animal.name}`, err, { partial: true });
      } else {
        deps.reportPersistenceFailure(`save ${animal.name}`, err);
      }
      return null;
    } finally {
      await (await loadPendingKeeperAction()).c();
    }
  });
}

/** Record captured during archive/restore so Undo can safely revert only unchanged rows. */
export interface ArchiveUndoRecord {
  id: string;
  previousArchived: boolean;
  previousStatus: Animal['status'];
  expectedRev: number | undefined;
}

export interface UndoRestoreResult {
  ok: boolean;
  conflict?: boolean;
  reason?: string;
}

/** Archive or restore a batch of animals, auto-offloading retired stock when configured. */
export async function archiveAnimalsAction(
  deps: AnimalsCrudDeps,
  animalIds: string[],
  archived: boolean,
  onUndoRecords?: (records: ArchiveUndoRecord[]) => void
): Promise<void> {
  if (animalIds.length === 0) return;
  return runMutation(deps, async () => {
    const currentSnapshot = deps.snapshotRef.current;
    if (!currentSnapshot) return;
    const idSet = new Set(animalIds);
    const ts = deps.nowIsoUtc();
    const ops: SyncOperation[] = [];
    const updatedBatch: Animal[] = [];
    const undoRecords: ArchiveUndoRecord[] = [];

    for (const animal of currentSnapshot.animals) {
      if (!idSet.has(animal.id)) continue;
      // A finished hard cull never comes back to breeding stock. Its record stays archived with the
      // hard cull on it; restoring is only correct for a sale, which is the soft kind.
      if (!archived && !canRestoreToHerd(animal)) continue;
      if (!archived && !animal.archived && !['Archived', 'Retired', 'Sold', 'Deceased'].includes(animal.status)) continue;
      const rev = deps.nextEntityRev(animal.id, animal._rev);
      const nextStatus =
        !archived &&
        (animal.status === 'Archived' ||
          animal.status === 'Deceased' ||
          animal.status === 'Sold')
          ? 'Active'
          : archived &&
              (animal.status === 'Active' || animal.status === 'Junior' || animal.status === 'Kit')
          ? 'Archived'
          : animal.status;
      const updated: Animal = {
        ...animal,
        archived,
        status: nextStatus,
        _rev: rev,
        updatedAt: ts,
      };
      updatedBatch.push(updated);
      undoRecords.push({
        id: animal.id,
        previousArchived: Boolean(animal.archived),
        previousStatus: animal.status,
        expectedRev: rev,
      });
      ops.push(
        ...diffEntityFieldsToOperations({
          entityType: 'animal',
          previous: animal,
          next: updated,
          deviceId: deps.deviceId,
          nextCounter: deps.allocateNextLogicalCounter,
          timestamp: ts,
          recordRev: rev,
        })
      );
    }

    if (updatedBatch.length === 0) {
      deps.notify(`Already in ${archived ? 'Archived' : 'Active Herd'}.`);
      return;
    }

    let primaryWritten = false;
    try {
      await deps.adapter.saveAnimalsBatch(updatedBatch);
      primaryWritten = true;
      await deps.recordOutboxOps(ops);
      const autoOffloadIds =
        archived && currentSnapshot.settings.autoOffloadRetiredToOpfs && deps.isOpfsSupported()
          ? updatedBatch
              .filter((a) => a.status === 'Sold' || a.status === 'Deceased')
              .map((a) => a.id)
          : [];
      const offload = deps.getOffloadAnimals();
      if (autoOffloadIds.length > 0 && offload) {
        const offloaded = await offload(autoOffloadIds);
        if (offloaded) return;
      }
      await deps.reloadFromAdapter();
      const openChoresArchived = archived
        ? selectOpenTasks(currentSnapshot.tasks ?? []).filter(
            (task) => Boolean(task.linkedAnimalId) && idSet.has(task.linkedAnimalId)
          ).length
        : 0;
      const choreNote =
        openChoresArchived > 0
          ? ` ${openChoresArchived} open task${openChoresArchived === 1 ? '' : 's'} ${
              openChoresArchived === 1 ? 'stays' : 'stay'
            } in Tasks, marked Sold or Archived.`
          : '';
      onUndoRecords?.(undoRecords);
      deps.notify(
        localSaveNotice(
          archived
            ? `Moved ${updatedBatch.length} animal${updatedBatch.length === 1 ? '' : 's'} to Archived (retained for pedigrees).`
            : `Moved ${updatedBatch.length} animal${updatedBatch.length === 1 ? '' : 's'} back to Active Herd. Details cleared by a delete stay cleared.`
        ) + (archived ? choreNote : '')
      );
    } catch (err) {
      if (primaryWritten) await deps.reloadFromAdapter().catch(() => undefined);
      if (primaryWritten) {
        deps.reportPersistenceFailure(
          archived ? 'archive animal(s)' : 'restore animal(s)',
          err,
          { partial: true }
        );
      } else {
        deps.reportPersistenceFailure(archived ? 'archive animal(s)' : 'restore animal(s)', err);
      }
    }
  });
}

/**
 * The record left in place of a deleted animal (DEF-DEL-INUSE): name, sex, color, tattoo, birth date,
 * registration number, GC number, breed and the parent links a pedigree reads upward. No legs, no show
 * title, no notes, and nothing invented: a value that was never entered stays blank.
 */
function buildAnimalStub(animal: Animal, nowIso: string, rev: number): Animal {
  return {
    ...animal,
    status: 'Archived',
    archived: true,
    notes: '',
    cageLocation: '',
    breederName: '',
    ownerName: '',
    weightGrams: 0,
    genotype: [],
    genotypeRaw: '',
    legsCount: 0,
    deletedAtIso: nowIso,
    importShowName: undefined,
    importShowAward: undefined,
    offloadedColdKey: undefined,
    offloadedAtIso: undefined,
    _rev: rev,
    updatedAt: nowIso,
  };
}

/**
 * Delete animals: safety copy first, then the breeding links cleared, then a pedigree stub left in
 * place of each record (DEF-DEL-INUSE). A failed safety copy stops the delete before any record moves.
 */
/** What a bulk delete says: what moved, what cleared, what still links, what stays, where backups are. */
function describeDeletedAnimals(
  snap: WorkspaceSnapshot,
  doomed: readonly Animal[],
  ids: ReadonlySet<string>
): string {
  const names = doomed.filter((a) => ids.has(a.id)).map((a) => a.name?.trim() || 'unnamed');
  if (names.length === 0) return 'No animals were moved to Deleted.';
  const one = names.length < 2;
  const list =
    names.length > 3
      ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`
      : one
        ? names[0]
        : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  const countText = (count: number, oneLabel: string, manyLabel: string) =>
    count > 0 ? `${count} ${count === 1 ? oneLabel : manyLabel}` : '';
  const clearedCounts: Array<[number, string, string]> = [
    [
      doomed.filter((a) => ids.has(a.id) && (a.weightGrams ?? 0) > 0).length,
      'weight',
      'weights',
    ],
    [(snap.animalPhotos ?? []).filter((p) => ids.has(p.animalId)).length, 'photo', 'photos'],
    [(snap.careLogs ?? []).filter((l) => ids.has(l.animalId)).length, 'care log', 'care logs'],
  ];
  const linkedCounts: Array<[number, string, string]> = [
    [
      (snap.breedings ?? []).filter((b) => ids.has(b.sireId) || ids.has(b.damId)).length,
      'breeding record',
      'breeding records',
    ],
    [
      (snap.ledgerEntries ?? []).filter((e) => !!e.linkedAnimalId && ids.has(e.linkedAnimalId)).length,
      'expense record',
      'expense records',
    ],
  ];
  const cleared = clearedCounts
    .map(([count, oneLabel, manyLabel]) => countText(count, oneLabel, manyLabel))
    .filter(Boolean)
    .join(', ');
  const linked = linkedCounts
    .map(([count, oneLabel, manyLabel]) => countText(count, oneLabel, manyLabel))
    .filter(Boolean)
    .join(', ');
  const openChores = selectOpenTasks(snap.tasks ?? []).filter(
    (task) => Boolean(task.linkedAnimalId) && ids.has(task.linkedAnimalId)
  ).length;
  const choreNote =
    openChores > 0
      ? ` ${openChores} open task${openChores === 1 ? '' : 's'} ${
          openChores === 1 ? 'stays' : 'stay'
        } in Tasks, marked Archived.`
      : '';
  return `${list} moved to Deleted. Restore to Active brings ${one ? 'it' : 'them'} back without ${one ? 'its' : 'their'} cleared details. Cleared with ${one ? 'it' : 'them'}: ${cleared || 'none'}. Linked to ${one ? 'it' : 'them'}: ${linked || 'none'}.${choreNote} Kits keep a marker. Backups: Hub → System Backup.`;
}

export async function deleteAnimalsBatchAction(
  deps: AnimalsCrudDeps,
  animalIds: string[]
): Promise<boolean> {
  if (animalIds.length === 0) return false;
  return runMutation(deps, async () => {
    const snap = deps.snapshotRef.current;
    if (!snap) return false;

    // DEF-DEL-INUSE (delete-animal-backup): the internal copy is taken before anything moves, and a
    // failed copy stops the delete. The keeper is told the copy failed, never that one is automatic.
    try {
      await deps.saveSafetyRollingBackup(snap);
    } catch (err) {
      deps.reportPersistenceFailure('safety copy', err);
      deps.notify('The Backup Copy failed, so nothing was deleted. Export a backup first.');
      return false;
    }

    const ids = new Set(animalIds);
    // Read the rows this delete touches before the adapter clears them: the snapshot object is live,
    // so re-reading it after the delete would find nothing left to stub.
    const doomed = snap.animals;
    const ts = deps.nowIsoUtc();
    const ops: SyncOperation[] = [];
    const opBase = {
      deviceId: deps.deviceId,
      nextCounter: deps.allocateNextLogicalCounter,
      timestamp: ts,
    };

    let primaryWritten = false;
    try {
      // DEF-DEL-INUSE (delete-animal-in-use): the breeding row keeps its sire/dam id. The id still
      // points at a real row, because the stub written below keeps the same id, so no breeding row
      // points at nothing and the certificate still reaches the parent.
      // DEF-DEL-INUSE (delete-keeps-stub): the record goes, a stub stays, so the pedigree of every
      // animal above it still reads by name and GC number. Nothing is invented; a blank stays blank.
      // One atomic replace (9.3): no delete-then-stub gap a crash could strand dangling links in.
      const stubs = doomed
        .filter((a) => ids.has(a.id))
        .map((a) => buildAnimalStub(a, ts, deps.nextEntityRev(a.id, a._rev)));
      await deps.adapter.replaceAnimalsWithStubsBatch(stubs);
      primaryWritten = true;
      for (const stub of stubs) {
        const previous = doomed.find((a) => a.id === stub.id);
        ops.push(...diffEntityFieldsToOperations({ ...opBase, entityType: 'animal', previous, next: stub }));
      }

      // Free photos that are now unused: deleted animals' photos plus any other orphans.
      // Count comes from the pure pruner so the keeper sees one toast only when something was freed.
      let freedPhotoCount = 0;
      const removedPhotoIds: string[] = [];
      try {
        const { removeOrphanPhotosFromSnapshotPure } = await import('../../domain/photoMaintenance');
        const probeAnimals = (snap.animals ?? []).filter((a) => !ids.has(a.id));
        const probe = { ...snap, animals: probeAnimals } as WorkspaceSnapshot;
        const pruneResult = removeOrphanPhotosFromSnapshotPure(probe);
        if (pruneResult.removedCount > 0) {
          freedPhotoCount = pruneResult.removedCount;
          removedPhotoIds.push(...pruneResult.removedPhotoIds);
          if (deps.adapter.deleteAnimalPhotosBatch) {
            await deps.adapter.deleteAnimalPhotosBatch(pruneResult.removedPhotoIds);
          } else if (deps.adapter.deleteAnimalPhoto) {
            for (const pid of pruneResult.removedPhotoIds) {
              await deps.adapter.deleteAnimalPhoto(pid);
            }
          }
          const photosById = new Map((snap.animalPhotos ?? []).map((p) => [p.id, p]));
          for (const pid of pruneResult.removedPhotoIds) {
            deps.forgetPhoto(pid);
            // Sync the removal too, so another device does not keep the deleted photo row.
            ops.push(
              createOutboxOperation({
                entityType: 'photo',
                entityUuid: pid,
                deviceId: deps.deviceId,
                logicalCounter: deps.allocateNextLogicalCounter(),
                fieldName: '__delete__',
                newValue: true,
                timestamp: ts,
                recordRev: deps.nextEntityRev(pid, photosById.get(pid)?._rev),
              })
            );
          }
        }
      } catch {
        // Ignore pruner failure; delete already succeeded.
      }

      if (deps.selectedAnimalId && ids.has(deps.selectedAnimalId)) deps.clearSelectedAnimal();
      if (deps.pedigreeAnimalId && ids.has(deps.pedigreeAnimalId)) deps.clearPedigreeAnimal();
      await deps.recordOutboxOps(ops);
      await deps.reloadFromAdapter();
      const photoNote =
        freedPhotoCount > 0
          ? ` Removed ${freedPhotoCount} unused photo${freedPhotoCount === 1 ? '' : 's'}.`
          : '';
      const deletedMessage = describeDeletedAnimals(snap, doomed, ids) + photoNote;
      deps.notify(
        localSaveNotice(
          deletedMessage,
          `Deleted on this device only. Not sent. ${deletedMessage}`
        )
      );
      return true;
    } catch (err) {
      if (primaryWritten) await deps.reloadFromAdapter().catch(() => undefined);
      if (primaryWritten) {
        deps.reportPersistenceFailure('delete selected animal(s)', err, { partial: true });
      } else {
        deps.reportPersistenceFailure('delete selected animal(s)', err);
      }
      deps.notify(
        'Delete failed; some records may remain. Check the herd list.'
      );
      return false;
    }
  });
}

/** Revert a bulk archive/restore only if every affected animal is still present and unchanged. */
export async function restoreAnimalsForUndoAction(
  deps: AnimalsCrudDeps,
  records: ArchiveUndoRecord[]
): Promise<UndoRestoreResult> {
  if (records.length === 0) return { ok: true };
  return runMutation(deps, async () => {
    const currentSnapshot = deps.snapshotRef.current;
    if (!currentSnapshot) {
      return { ok: false, reason: 'Storage is not ready yet. Nothing was undone.' };
    }
    const ts = deps.nowIsoUtc();
    const updatedBatch: Animal[] = [];
    const ops: SyncOperation[] = [];
    for (const rec of records) {
      const current = currentSnapshot.animals.find((a) => a.id === rec.id);
      if (!current || current._rev !== rec.expectedRev) {
        const message =
          'A record changed or was removed in another tab. Nothing was undone.';
        deps.notify(message);
        return { ok: false, conflict: true, reason: message };
      }
      const nextRev = deps.nextEntityRev(current.id, current._rev);
      const updated: Animal = {
        ...current,
        archived: rec.previousArchived,
        status: rec.previousStatus,
        _rev: nextRev,
        updatedAt: ts,
      };
      updatedBatch.push(updated);
      ops.push(
        ...diffEntityFieldsToOperations({
          entityType: 'animal',
          previous: current,
          next: updated,
          deviceId: deps.deviceId,
          nextCounter: deps.allocateNextLogicalCounter,
          timestamp: ts,
          recordRev: nextRev,
        })
      );
    }
    try {
      await deps.adapter.saveAnimalsBatch(updatedBatch);
      await deps.recordOutboxOps(ops);
      await deps.reloadFromAdapter();
      deps.notify(
        localSaveNotice(
          `Undid change for ${updatedBatch.length} animal${updatedBatch.length === 1 ? '' : 's'}.`
        )
      );
      return { ok: true };
    } catch (err) {
      deps.reportPersistenceFailure('undo archive change', err);
      return { ok: false, reason: 'Could not undo that change. Please check your device storage.' };
    }
  });
}

/** Delete a single animal; a thin wrapper so callers never re-implement the batch path. */
export function deleteAnimalAction(deps: AnimalsCrudDeps, animal: Animal): Promise<boolean> {
  return deleteAnimalsBatchAction(deps, [animal.id]);
}

export interface AnimalsCrud {
  saveAnimal: (
    draft: AnimalSaveDraft,
    linkParentTarget?: { childId: string; asSire: boolean },
    initialPhotos?: Array<OptimizedImagePayload & { caption?: string }>
  ) => Promise<string | null>;
  archiveAnimals: (
    animalIds: string[],
    archived: boolean,
    onUndoRecords?: (records: ArchiveUndoRecord[]) => void
  ) => Promise<void>;
  restoreAnimalsForUndo: (records: ArchiveUndoRecord[]) => Promise<UndoRestoreResult>;
  deleteAnimalsBatch: (animalIds: string[]) => Promise<boolean>;
  deleteAnimal: (animal: Animal) => Promise<boolean>;
}

/** Actions are plain functions, so the hook only supplies stable, dependency-tracked wrappers. */
export function useAnimalsCrud(deps: AnimalsCrudDeps): AnimalsCrud {
  const saveAnimal = useCallback(
    (
      draft: AnimalSaveDraft,
      linkParentTarget?: { childId: string; asSire: boolean },
      initialPhotos?: Array<OptimizedImagePayload & { caption?: string }>
    ) => saveAnimalAction(deps, draft, linkParentTarget, initialPhotos),
    [
      deps.fallbackSnapshot,
      deps.deviceId,
      deps.nextEntityRev,
      deps.enqueueStoreMutation,
      deps.recordOutboxOps,
      deps.reloadFromAdapter,
      deps.reloadFromAdapterSilently,
      deps.notify,
      deps.reportPersistenceFailure,
      deps.adapter,
    ]
  );

  const archiveAnimals = useCallback(
    (
      animalIds: string[],
      archived: boolean,
      onUndoRecords?: (records: ArchiveUndoRecord[]) => void
    ) => archiveAnimalsAction(deps, animalIds, archived, onUndoRecords),
    [deps.enqueueStoreMutation, deps.deviceId, deps.nextEntityRev, deps.recordOutboxOps, deps.reloadFromAdapter, deps.notify, deps.reportPersistenceFailure, deps.adapter, deps.getOffloadAnimals, deps.isOpfsSupported]
  );

  const restoreAnimalsForUndo = useCallback(
    (records: ArchiveUndoRecord[]) => restoreAnimalsForUndoAction(deps, records),
    [deps.enqueueStoreMutation, deps.deviceId, deps.nextEntityRev, deps.recordOutboxOps, deps.reloadFromAdapter, deps.notify, deps.reportPersistenceFailure, deps.adapter]
  );

  const deleteAnimalsBatch = useCallback(
    (animalIds: string[]) => deleteAnimalsBatchAction(deps, animalIds),
    [deps.enqueueStoreMutation, deps.saveSafetyRollingBackup, deps.selectedAnimalId, deps.pedigreeAnimalId, deps.deviceId, deps.nextEntityRev, deps.recordOutboxOps, deps.reloadFromAdapter, deps.notify, deps.reportPersistenceFailure, deps.adapter, deps.forgetPhoto]
  );

  const deleteAnimal = useCallback(
    (animal: Animal) => deleteAnimalAction(deps, animal),
    [deleteAnimalsBatch, deps]
  );

  return { saveAnimal, archiveAnimals, restoreAnimalsForUndo, deleteAnimalsBatch, deleteAnimal };
}
