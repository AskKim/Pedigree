/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The animal, photo and cage writes, plus the two conflict-alert acknowledgments.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Entity adapters and the shared CRUD actions, extracted from `useWorkspaceStore` as a sub-hook.
 *
 * This is the one place the store's `StorageAdapter` is narrowed into the three facades the write
 * paths use: `animalsCrudAdapter`, `photoMutationAdapter` and the generic `entityCrudPorts`. Keeping
 * the facades next to the actions they serve is what makes their `useMemo(() => …, [])` safe — they
 * only forward to `adapterRef.current`, so their identity must not move when the adapter instance
 * changes on a reload.
 *
 * The two conflict-alert actions (`ignoreAnimalConflicts`, `restoreAnimalConflictAlert`) live here
 * because they are ordinary animal writes that also recompute the conflict summary for the row, so
 * they share the same adapter and outbox path. Cage save/delete go through `entityCrudController`;
 * assigning an animal to a location is a plain animal write like the conflict ones.
 *
 * Ownership split: the store keeps the snapshot ref, the adapter instance, the mutation queue, the
 * selection state and the photo cache; this slice receives them as ports and returns the callbacks.
 */

import { requireAdapter } from '../../domain/models/helpers';
import { useCallback, useMemo, type MutableRefObject } from 'react';
import { analyzeWorkspaceAnimalConflicts } from '../../domain/animalConflicts';
import {
  type Animal,
  type AnimalConflictKind,
  type AnimalPhoto,
  type BreedingRecord,
  type CageLocation,
  type WorkspaceSnapshot,
  generateUuid,
  normalizeIgnoredConflicts,
} from '../../domain/models';
import {
  buildDiffEnvelope,
  diffEntityFieldsToOperations,
  STALE_RECORD_SAVE_NOTICE,
} from '../../domain/syncOutbox';
import { localSaveNotice } from '../../app/localSaveNotice';
import {
  deleteEntityRecord,
  saveEntityRecord,
  type EntityCrudPorts,
} from './entityCrudController';
import { runMutation, storageNotReadyError, type SliceCorePorts } from './slicePorts';
import {
  useAnimalsCrud,
  type AnimalsCrud,
  type AnimalsCrudAdapter,
} from './useAnimalsCrud';
import {
  usePhotoMutations,
  type PhotoMutationAdapter,
  type PhotoMutations,
} from './usePhotoMutations';

/**
 * The adapter methods the animal, photo and cage writes call. Narrow on purpose: the store passes
 * its full `StorageAdapter` ref (structurally compatible) while a test passes plain functions.
 */
export interface EntityAdaptersStoragePort {
  saveAnimal(animal: Animal): Promise<void>;
  saveAnimalPhotosBatch(photos: AnimalPhoto[]): Promise<void>;
  saveAnimalsBatch(animals: Animal[]): Promise<void>;
  saveBreeding(breeding: BreedingRecord): Promise<void>;
  deleteAnimalsBatch(ids: string[]): Promise<void>;
  replaceAnimalsWithStubsBatch(stubs: Animal[]): Promise<void>;
  deleteAnimalPhotosBatch?(ids: string[]): Promise<void>;
  syncFromPersistedStorageIfStale?: () => Promise<boolean>;
  saveAnimalPhoto(photo: AnimalPhoto): Promise<void>;
  deleteAnimalPhoto(photoId: string): Promise<void>;
  saveCage(cage: CageLocation): Promise<void>;
  deleteCage(id: string): Promise<void>;
}

/** What the single-row animal writes need: the shared bundle, the adapter and the render snapshot. */
export interface EntityWriteDeps extends SliceCorePorts {
  adapterRef: MutableRefObject<EntityAdaptersStoragePort | null>;
  /** Reactive snapshot, used when the ref has not been filled yet. */
  snapshot: WorkspaceSnapshot | null;
}

export interface EntityAdaptersDeps extends EntityWriteDeps {
  reloadFromAdapterSilently: () => Promise<void>;
  rememberPhoto: (photoId: string, dataUrl: string) => void;
  forgetPhoto: (photoId: string) => void;
  saveSafetyRollingBackup: (snapshot: WorkspaceSnapshot) => Promise<unknown>;
  selectedAnimalId: string | null;
  pedigreeAnimalId: string | null;
  setSelectedAnimalId: (animalId: string | null) => void;
  setPedigreeAnimalId: (animalId: string | null) => void;
  isOpfsSupported: () => boolean;
  /** Late-bound: the offload action is created after this hook, so it is read at call time. */
  getOffloadAnimals: () => ((animalIds: string[]) => Promise<unknown | null>) | null;
}

/** Acknowledge conflict kinds on one animal and clear its attention flag when nothing is left. */
export async function ignoreAnimalConflictsAction(
  deps: EntityWriteDeps,
  animalId: string,
  kinds: AnimalConflictKind[]
): Promise<void> {
  if (kinds.length === 0) return;
  return runMutation(deps, async () => {
    const currentSnapshot = deps.snapshotRef.current;
    if (!currentSnapshot) return;
    const target = currentSnapshot.animals.find((a) => a.id === animalId);
    if (!target) return;
    const ts = deps.nowIsoUtc();
    const rev = deps.nextEntityRev(target.id, target._rev);
    const nextIgnored = normalizeIgnoredConflicts([
      ...(target.ignoredConflicts || []),
      ...kinds,
    ]);
    const summariesAfter = analyzeWorkspaceAnimalConflicts(
      currentSnapshot.animals.map((a) =>
        a.id === animalId ? { ...a, ignoredConflicts: nextIgnored } : a
      )
    );
    const stillHasActive = Boolean(summariesAfter.get(animalId)?.hasActiveConflict);
    const updated: Animal = {
      ...target,
      ignoredConflicts: nextIgnored,
      needsAttention: stillHasActive ? target.needsAttention : false,
      _rev: rev,
      updatedAt: ts,
    };
    try {
      const adapter = deps.adapterRef.current;
      if (!adapter) throw storageNotReadyError();
      await adapter.saveAnimal(updated);
      await deps.recordOutboxOps(
        diffEntityFieldsToOperations(
          buildDiffEnvelope(deps, 'animal', target, updated, ts, rev)
        )
      );
      await deps.reloadFromAdapter();
      deps.notify(
        localSaveNotice(
          `Conflict alert ignored for ${target.name}. A soft warning remains visible until the underlying issue is resolved.`
        )
      );
    } catch (err) {
      deps.reportPersistenceFailure(`ignore conflict for ${target.name}`, err);
    }
  });
}

/** Drop ignored conflict kinds (or all of them) and re-raise the attention flag when active. */
export async function restoreAnimalConflictAlertAction(
  deps: EntityWriteDeps,
  animalId: string,
  kinds?: AnimalConflictKind[]
): Promise<void> {
  return runMutation(deps, async () => {
    const currentSnapshot = deps.snapshotRef.current;
    if (!currentSnapshot) return;
    const target = currentSnapshot.animals.find((a) => a.id === animalId);
    if (!target) return;
    const ts = deps.nowIsoUtc();
    const rev = deps.nextEntityRev(target.id, target._rev);
    const currentIgnored = normalizeIgnoredConflicts(target.ignoredConflicts);
    const nextIgnored =
      kinds && kinds.length > 0 ? currentIgnored.filter((k) => !kinds.includes(k)) : [];
    const summariesAfter = analyzeWorkspaceAnimalConflicts(
      currentSnapshot.animals.map((a) =>
        a.id === animalId ? { ...a, ignoredConflicts: nextIgnored } : a
      )
    );
    const hasActive = Boolean(summariesAfter.get(animalId)?.hasActiveConflict);
    const updated: Animal = {
      ...target,
      ignoredConflicts: nextIgnored,
      needsAttention: hasActive ? true : target.needsAttention,
      _rev: rev,
      updatedAt: ts,
    };
    try {
      const adapter = deps.adapterRef.current;
      if (!adapter) throw storageNotReadyError();
      await adapter.saveAnimal(updated);
      await deps.recordOutboxOps(
        diffEntityFieldsToOperations(
          buildDiffEnvelope(deps, 'animal', target, updated, ts, rev)
        )
      );
      await deps.reloadFromAdapter();
      deps.notify(localSaveNotice(`Conflict alert re-enabled for ${target.name}.`));
    } catch (err) {
      deps.reportPersistenceFailure(`restore conflict alert for ${target.name}`, err);
    }
  });
}

/** Point one animal at a cage label (or clear it) as a plain revisioned animal write. */
export async function assignAnimalToCageAction(
  deps: EntityWriteDeps,
  animalId: string,
  nextCageLabel: string
): Promise<boolean> {
  return runMutation(deps, async () => {
    const currentSnapshot = deps.snapshotRef.current ?? deps.snapshot;
    const target = currentSnapshot?.animals.find((a) => a.id === animalId);
    if (!target || target.offloadedColdKey) return false;
    const cleanLabel = nextCageLabel.trim();
    if (target.cageLocation.trim() === cleanLabel) return true;
    const ts = deps.nowIsoUtc();
    const rev = deps.nextEntityRev(target.id, target._rev);
    const updated: Animal = {
      ...target,
      cageLocation: cleanLabel,
      _rev: rev,
      updatedAt: ts,
    };
    try {
      const adapter = deps.adapterRef.current;
      if (!adapter) throw storageNotReadyError();
      await adapter.saveAnimal(updated);
      await deps.recordOutboxOps(
        diffEntityFieldsToOperations(
          buildDiffEnvelope(deps, 'animal', target, updated, ts, rev)
        )
      );
      await deps.reloadFromAdapter();
      deps.notify(
        localSaveNotice(
          cleanLabel
            ? `Assigned ${target.name} to ${cleanLabel}.`
            : `Removed ${target.name} from cage assignment.`
        )
      );
      return true;
    } catch (err) {
      deps.reportPersistenceFailure(`assign ${target.name} to cage`, err);
      return false;
    }
  });
}

interface EntityAdapters extends AnimalsCrud, PhotoMutations, AnimalConflictActions {
  animalsCrudAdapter: AnimalsCrudAdapter;
  photoMutationAdapter: PhotoMutationAdapter;
  entityCrudPorts: EntityCrudPorts;
  /** The cage collection: one save and one delete through the shared CRUD controller. */
  saveCage: (
    cageDraft: Omit<CageLocation, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    baseRev?: number
  ) => Promise<boolean>;
  deleteCage: (id: string) => Promise<void>;
  assignAnimalToCage: (animalId: string, nextCageLabel: string) => Promise<boolean>;
}

/** The two conflict-alert acknowledgments the animal screens call. */
interface AnimalConflictActions {
  ignoreAnimalConflicts: (animalId: string, kinds: AnimalConflictKind[]) => Promise<void>;
  restoreAnimalConflictAlert: (animalId: string, kinds?: AnimalConflictKind[]) => Promise<void>;
}

export function useEntityAdapters(deps: EntityAdaptersDeps): EntityAdapters {
  const { adapterRef, snapshot, setSelectedAnimalId, setPedigreeAnimalId } = deps;
  const { reloadFromAdapterSilently, rememberPhoto, forgetPhoto } = deps;
  const { saveSafetyRollingBackup, selectedAnimalId, pedigreeAnimalId } = deps;
  const { isOpfsSupported, getOffloadAnimals } = deps;

  // One bundle identity for every returned action, so each callback depends on `ports` rather than
  // repeating the whole port list four times.
  const ports = useMemo<EntityAdaptersDeps>(
    () => ({
      enqueueStoreMutation: deps.enqueueStoreMutation,
      snapshotRef: deps.snapshotRef,
      deviceId: deps.deviceId,
      nextEntityRev: deps.nextEntityRev,
      allocateNextLogicalCounter: deps.allocateNextLogicalCounter,
      nowIsoUtc: deps.nowIsoUtc,
      recordOutboxOps: deps.recordOutboxOps,
      reloadFromAdapter: deps.reloadFromAdapter,
      notify: deps.notify,
      reportPersistenceFailure: deps.reportPersistenceFailure,
      adapterRef,
      snapshot,
      reloadFromAdapterSilently,
      rememberPhoto,
      forgetPhoto,
      saveSafetyRollingBackup,
      selectedAnimalId,
      pedigreeAnimalId,
      setSelectedAnimalId,
      setPedigreeAnimalId,
      isOpfsSupported,
      getOffloadAnimals,
    }),
    [
      deps.enqueueStoreMutation,
      deps.snapshotRef,
      deps.deviceId,
      deps.nextEntityRev,
      deps.allocateNextLogicalCounter,
      deps.nowIsoUtc,
      deps.recordOutboxOps,
      deps.reloadFromAdapter,
      deps.notify,
      deps.reportPersistenceFailure,
      adapterRef,
      snapshot,
      reloadFromAdapterSilently,
      rememberPhoto,
      forgetPhoto,
      saveSafetyRollingBackup,
      selectedAnimalId,
      pedigreeAnimalId,
      setSelectedAnimalId,
      setPedigreeAnimalId,
      isOpfsSupported,
      getOffloadAnimals,
    ]
  );

  // Stable adapter façades so the CRUD callbacks keep their identity across renders.
  const animalsCrudAdapter = useMemo<AnimalsCrudAdapter>(
    () => ({
      saveAnimal: (animal) => requireAdapter(adapterRef).saveAnimal(animal),
      saveAnimalPhotosBatch: (photos) => requireAdapter(adapterRef).saveAnimalPhotosBatch(photos),
      saveAnimalsBatch: (animals) => requireAdapter(adapterRef).saveAnimalsBatch(animals),
      saveBreeding: (breeding) => requireAdapter(adapterRef).saveBreeding(breeding),
      deleteAnimalsBatch: (ids) => requireAdapter(adapterRef).deleteAnimalsBatch(ids),
      replaceAnimalsWithStubsBatch: (stubs) =>
        requireAdapter(adapterRef).replaceAnimalsWithStubsBatch(stubs),
      deleteAnimalPhotosBatch: (ids) =>
        requireAdapter(adapterRef).deleteAnimalPhotosBatch?.(ids) ?? Promise.resolve(),
      syncFromPersistedStorageIfStale: () =>
        adapterRef.current?.syncFromPersistedStorageIfStale?.() ?? Promise.resolve(false),
    }),
    [adapterRef]
  );

  const photoMutationAdapter = useMemo<PhotoMutationAdapter>(
    () => ({
      saveAnimalPhotosBatch: (photos) => requireAdapter(adapterRef).saveAnimalPhotosBatch(photos),
      saveAnimalPhoto: (photo) => requireAdapter(adapterRef).saveAnimalPhoto(photo),
      deleteAnimalPhoto: (photoId) => requireAdapter(adapterRef).deleteAnimalPhoto(photoId),
    }),
    [adapterRef]
  );

  const { saveAnimal, archiveAnimals, restoreAnimalsForUndo, deleteAnimalsBatch, deleteAnimal } = useAnimalsCrud({
    ...ports,
    fallbackSnapshot: snapshot,
    adapter: animalsCrudAdapter,
    clearSelectedAnimal: () => setSelectedAnimalId(null),
    clearPedigreeAnimal: () => setPedigreeAnimalId(null),
    reloadFromAdapterSilently,
    rememberPhoto,
    forgetPhoto,
    saveSafetyRollingBackup,
    selectedAnimalId,
    pedigreeAnimalId,
    isOpfsSupported,
    getOffloadAnimals,
  });

  const {
    addOptimizedAnimalPhotos,
    setPrimaryAnimalPhoto,
    updateAnimalPhotoCaption,
    deleteAnimalPhoto,
  } = usePhotoMutations({
    ...ports,
    adapter: photoMutationAdapter,
    rememberPhoto,
    forgetPhoto,
  });

  /**
   * Shared entity write path: the collections below differ only in their builder, adapter method
   * and copy, so the queue/revision/outbox/reload order lives in `entityCrudController`.
   */
  const entityCrudPorts = useMemo<EntityCrudPorts>(
    () => ({ ...ports, fallbackSnapshot: () => snapshot, generateId: generateUuid }),
    [ports, snapshot]
  );

  const saveCage = useCallback(
    async (
      cageDraft: Omit<CageLocation, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
      baseRev?: number
    ): Promise<boolean> => {
      const saved = await saveEntityRecord(
        entityCrudPorts,
        {
          entityType: 'cage',
          readRows: (snap) => snap?.cages,
          build: (draft, base, _snapshot, prev) => {
            if (baseRev != null && prev?._rev !== baseRev) {
              entityCrudPorts.notify(STALE_RECORD_SAVE_NOTICE);
              return null;
            }
            return { ...draft, ...base, label: draft.label.trim() };
          },
          persist: (cage) => requireAdapter(adapterRef).saveCage(cage),
          describe: (cage) => `Location ${cage.label} saved.`,
          failureLabel: (cage) => `save location ${cage.label}`,
        },
        cageDraft
      );
      return saved !== null;
    },
    [entityCrudPorts, adapterRef]
  );

  const deleteCage = useCallback(
    async (id: string) =>
      deleteEntityRecord(
        entityCrudPorts,
        {
          entityType: 'cage',
          readRows: (snap) => snap?.cages,
          remove: (cageId) => requireAdapter(adapterRef).deleteCage(cageId),
          message: 'Cage/location removed.',
          failureLabel: 'delete cage location',
        },
        id
      ),
    [entityCrudPorts, adapterRef]
  );

  const ignoreAnimalConflicts = useCallback(
    (animalId: string, kinds: AnimalConflictKind[]) =>
      ignoreAnimalConflictsAction(ports, animalId, kinds),
    [ports]
  );

  const restoreAnimalConflictAlert = useCallback(
    (animalId: string, kinds?: AnimalConflictKind[]) =>
      restoreAnimalConflictAlertAction(ports, animalId, kinds),
    [ports]
  );

  const assignAnimalToCage = useCallback(
    (animalId: string, nextCageLabel: string) =>
      assignAnimalToCageAction(ports, animalId, nextCageLabel),
    [ports]
  );

  return {
    animalsCrudAdapter,
    photoMutationAdapter,
    entityCrudPorts,
    saveAnimal,
    archiveAnimals,
    restoreAnimalsForUndo,
    deleteAnimalsBatch,
    deleteAnimal,
    addOptimizedAnimalPhotos,
    setPrimaryAnimalPhoto,
    updateAnimalPhotoCaption,
    deleteAnimalPhoto,
    saveCage,
    deleteCage,
    assignAnimalToCage,
    ignoreAnimalConflicts,
    restoreAnimalConflictAlert,
  };
}

