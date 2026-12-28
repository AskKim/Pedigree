/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The three care-log actions — log an entry, save a Bench batch, delete an entry.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Care-log actions, extracted from `useWorkspaceStore` as a sub-hook.
 *
 * These are the only writes that touch `careLogs` and an animal's weight/leg counters together, so
 * the animal cascade stays beside the log write it belongs to. The store keeps ownership of state,
 * persistence wiring, revisions and the outbox; this slice takes the shared ports plus the adapter
 * ref and the render snapshot. Bodies are plain functions so they can be exercised without a React
 * renderer; the sub-hook only supplies `useCallback` identity.
 *
 * `commitBenchEntry` keeps its dynamic `../domain/bench` import: that module is lazy on purpose, and
 * a static import here would pull it into the boot closure.
 */
import { useCallback, useMemo, type MutableRefObject } from 'react';
import type { BenchBatchEntryDraft } from '../../domain/bench';
import {
  type Animal,
  type CareLog,
  generateUuid,
  latestWeighInWeightGrams,
  recordDateRefusalMessage,
  type WorkspaceSnapshot,
} from '../../domain/models';
import {
  createOutboxOperation,
  diffEntityFieldsToOperations,
  STALE_RECORD_SAVE_NOTICE,
  type SyncOperation,
} from '../../domain/syncOutbox';
import { getAdjustedNowIsoUtc } from '../../storage/storageProtection';
import { localSaveNotice } from '../../app/localSaveNotice';
import { runMutation, storageNotReadyError } from './slicePorts';
import { applySnapshotWritePatch, type SnapshotWritePatch } from './snapshotWritePatch';
import { loadPendingKeeperAction } from './pendingKeeperActionLazy';

/**
 * The four persistence calls these actions need. Narrow on purpose: the store passes its full
 * `StorageAdapter` ref (structurally compatible) while a test passes four plain functions.
 */
export interface CareLogAdapterPort {
  saveCareLog(log: CareLog): Promise<void>;
  saveCareLogsBatch?(logs: CareLog[]): Promise<void>;
  /** Optional: one verified write for a care log and the animal weight it changes. */
  saveCareLogWithAnimal?(
    log: CareLog,
    animal?: Animal,
    mirrorSnapshot?: WorkspaceSnapshot
  ): Promise<void>;
  saveAnimal(animal: Animal): Promise<void>;
  deleteCareLog(id: string): Promise<void>;
}

/** Snapshot needed to atomically revert a Bench save only if nothing changed since. */
export interface BenchCommitUndoToken {
  animalId: string;
  animalName: string;
  previousAnimal?: {
    weightGrams: number;
    cageLocation: string;
  };
  animalExpectedRev?: number;
  createdCareLogs: Array<{ id: string; expectedRev: number | undefined }>;
  summaryParts: string[];
}

export interface BenchRevertResult {
  ok: boolean;
  conflict?: boolean;
  reason?: string;
}

/** The outcome a Bench save reports back to its screen. */
export interface BenchCommitResult {
  ok: boolean;
  animalId: string;
  summary: string[];
  reason?: string;
  undoToken?: BenchCommitUndoToken;
}

export interface CareLogActionDeps {
  /** Serializes writes through the store's single write queue. */
  enqueueStoreMutation: <T>(task: () => Promise<T>) => Promise<T>;
  snapshotRef: MutableRefObject<WorkspaceSnapshot | null>;
  /** The render-time snapshot, used when the ref has not been populated yet. */
  snapshot: WorkspaceSnapshot | null;
  adapterRef: MutableRefObject<CareLogAdapterPort | null>;
  deviceId: string;
  nextEntityRev: (entityUuid: string, currentRev?: number) => number;
  allocateNextLogicalCounter: () => number;
  recordOutboxOps: (operations: SyncOperation[]) => Promise<void>;
  reloadFromAdapter: (patch?: SnapshotWritePatch) => Promise<void>;
  notify: (message: string) => void;
  reportPersistenceFailure: (action: string, error: unknown) => void;
}

function outboxMeta(deps: CareLogActionDeps, timestamp: string) {
  return {
    deviceId: deps.deviceId,
    nextCounter: deps.allocateNextLogicalCounter,
    timestamp,
  };
}

export async function addCareLogAction(
  deps: CareLogActionDeps,
  draft: Omit<CareLog, 'id' | 'createdAt' | 'updatedAt'>
): Promise<boolean> {
  return runMutation(deps, async () => {
    const currentSnapshot = deps.snapshotRef.current ?? deps.snapshot;
    const adapter = deps.adapterRef.current;
    if (!currentSnapshot || !adapter) return false;
    const animal = currentSnapshot.animals.find((a) => a.id === draft.animalId);
    if (animal && recordDateRefusalMessage(draft.dateIso, animal.birthDateIso)) {
      return false;
    }
    const ts = getAdjustedNowIsoUtc();
    const log: CareLog = {
      ...draft,
      id: generateUuid(),
      _rev: 1,
      createdAt: ts,
      updatedAt: ts,
    };
    const pending = await loadPendingKeeperAction();
    try {
      await pending.b('save', currentSnapshot);
      let nextAnimal: Animal | undefined;
      if (animal && draft.weightGrams > 0) {
        const animalRev = deps.nextEntityRev(animal.id, animal._rev);
        // A logged show leg stays in its CareLog only: `computeAnimalShowSummary` is the one rule
        // that counts it beside show results, so `Animal.legsCount` is never incremented here.
        // The animal Weight follows the newest dated weigh-in, so a backdated entry never pulls
        // it back to an older weight.
        nextAnimal = {
          ...animal,
          weightGrams: latestWeighInWeightGrams(currentSnapshot.careLogs, animal.id, {
            includeLog: log,
          }),
          _rev: animalRev,
          updatedAt: ts,
        };
      }

      const patch: SnapshotWritePatch = nextAnimal
        ? { careLogs: [log], animals: [nextAnimal] }
        : { careLogs: [log] };
      if (nextAnimal && adapter.saveCareLogWithAnimal) {
        await adapter.saveCareLogWithAnimal(
          log,
          nextAnimal,
          applySnapshotWritePatch(currentSnapshot, patch)
        );
      } else {
        await adapter.saveCareLog(log);
        if (nextAnimal) await adapter.saveAnimal(nextAnimal);
      }

      const ops: SyncOperation[] = diffEntityFieldsToOperations({
        entityType: 'careLog',
        previous: undefined,
        next: log,
        ...outboxMeta(deps, ts),
        recordRev: 1,
      });

      if (animal && nextAnimal) {
        ops.push(
          ...diffEntityFieldsToOperations({
            entityType: 'animal',
            previous: animal,
            next: nextAnimal,
            ...outboxMeta(deps, ts),
            recordRev: nextAnimal._rev ?? 1,
          })
        );
      }

      await deps.recordOutboxOps(ops);
      await deps.reloadFromAdapter(patch);
      deps.notify(localSaveNotice(`${draft.type} logged.`));
      return true;
    } catch (err) {
      deps.reportPersistenceFailure(`save ${draft.type} entry`, err);
      return false;
    } finally {
      await pending.c();
    }
  });
}

export async function updateCareLogAction(
  deps: CareLogActionDeps,
  draft: Omit<CareLog, 'createdAt' | 'updatedAt'>,
  baseRev?: number
): Promise<boolean> {
  return runMutation(deps, async () => {
    const currentSnapshot = deps.snapshotRef.current ?? deps.snapshot;
    const adapter = deps.adapterRef.current;
    if (!currentSnapshot || !adapter) return false;
    const prev = currentSnapshot.careLogs.find((l) => l.id === draft.id);
    if (baseRev != null && prev?._rev !== baseRev) {
      deps.notify(STALE_RECORD_SAVE_NOTICE);
      return false;
    }
    if (!prev) return false;
    const animal = currentSnapshot.animals.find((a) => a.id === draft.animalId);
    if (animal && recordDateRefusalMessage(draft.dateIso, animal.birthDateIso)) {
      return false;
    }
    const ts = getAdjustedNowIsoUtc();
    const log: CareLog = {
      ...draft,
      _rev: deps.nextEntityRev(draft.id, prev._rev),
      createdAt: prev.createdAt,
      updatedAt: ts,
    };
    const pending = await loadPendingKeeperAction();
    try {
      await pending.b('save', currentSnapshot);
      let nextAnimal: Animal | undefined;
      if (animal && (prev.weightGrams > 0 || log.weightGrams > 0)) {
        const nextWeight = latestWeighInWeightGrams(currentSnapshot.careLogs, animal.id, {
          includeLog: log,
        });
        if (nextWeight !== animal.weightGrams) {
          nextAnimal = {
            ...animal,
            weightGrams: nextWeight,
            _rev: deps.nextEntityRev(animal.id, animal._rev),
            updatedAt: ts,
          };
        }
      }
      const patch: SnapshotWritePatch = nextAnimal
        ? { careLogs: [log], animals: [nextAnimal] }
        : { careLogs: [log] };
      if (nextAnimal && adapter.saveCareLogWithAnimal) {
        await adapter.saveCareLogWithAnimal(
          log,
          nextAnimal,
          applySnapshotWritePatch(currentSnapshot, patch)
        );
      } else {
        await adapter.saveCareLog(log);
        if (nextAnimal) await adapter.saveAnimal(nextAnimal);
      }
      const ops: SyncOperation[] = diffEntityFieldsToOperations({
        entityType: 'careLog',
        previous: prev,
        next: log,
        ...outboxMeta(deps, ts),
        recordRev: log._rev ?? 1,
      });
      if (animal && nextAnimal) {
        ops.push(
          ...diffEntityFieldsToOperations({
            entityType: 'animal',
            previous: animal,
            next: nextAnimal,
            ...outboxMeta(deps, ts),
            recordRev: nextAnimal._rev ?? 1,
          })
        );
      }
      await deps.recordOutboxOps(ops);
      await deps.reloadFromAdapter(patch);
      return true;
    } catch (err) {
      deps.reportPersistenceFailure(`save ${draft.type} entry`, err);
      return false;
    } finally {
      await pending.c();
    }
  });
}

export async function commitBenchEntryAction(
  deps: CareLogActionDeps,
  draft: BenchBatchEntryDraft,
  options: { suppressStatusMessage?: boolean } = {}
): Promise<BenchCommitResult> {
  return runMutation(deps, async () => {
    const currentSnapshot = deps.snapshotRef.current ?? deps.snapshot;
    const adapter = deps.adapterRef.current;
    if (!currentSnapshot || !adapter) {
      return { ok: false, animalId: draft.animalId, summary: [] };
    }
    const animal = currentSnapshot.animals.find((a) => a.id === draft.animalId);
    if (!animal || animal.offloadedColdKey) {
      return { ok: false, animalId: draft.animalId, summary: [] };
    }

    const dateRefusal = recordDateRefusalMessage(draft.dateIso, animal.birthDateIso);
    if (dateRefusal) {
      return { ok: false, animalId: animal.id, summary: [], reason: dateRefusal };
    }

    const ts = getAdjustedNowIsoUtc();
    const { buildBenchCommitPlan } = await import('../../domain/bench');
    const plan = buildBenchCommitPlan(animal, draft, ts);
    if (!plan.hasChanges) {
      return { ok: false, animalId: animal.id, summary: [] };
    }

    const pending = await loadPendingKeeperAction();
    try {
      await pending.b('save', currentSnapshot);
      const ops: SyncOperation[] = [];

      if (plan.careLogs.length > 0) {
        if (adapter.saveCareLogsBatch) {
          await adapter.saveCareLogsBatch(plan.careLogs);
        } else {
          for (const log of plan.careLogs) {
            await adapter.saveCareLog(log);
          }
        }
        for (const log of plan.careLogs) {
          ops.push(
            ...diffEntityFieldsToOperations({
              entityType: 'careLog',
              previous: undefined,
              next: log,
              ...outboxMeta(deps, ts),
              recordRev: log._rev ?? 1,
            })
          );
        }
      }

      let updatedAnimalRev: number | undefined;
      if (plan.updatedAnimal) {
        const animalRev = deps.nextEntityRev(animal.id, animal._rev);
        updatedAnimalRev = animalRev;
        const nextAnimal: Animal = {
          ...plan.updatedAnimal,
          _rev: animalRev,
        };
        await adapter.saveAnimal(nextAnimal);
        ops.push(
          ...diffEntityFieldsToOperations({
            entityType: 'animal',
            previous: animal,
            next: nextAnimal,
            ...outboxMeta(deps, ts),
            recordRev: animalRev,
          })
        );
      }

      await deps.recordOutboxOps(ops);
      await deps.reloadFromAdapter();
      if (!options.suppressStatusMessage) {
        deps.notify(
          localSaveNotice(`${animal.name}: ${plan.summaryParts.join(' · ')} saved.`)
        );
      }
      const undoToken: BenchCommitUndoToken = {
        animalId: animal.id,
        animalName: animal.name,
        ...(updatedAnimalRev !== undefined
          ? {
              previousAnimal: {
                weightGrams: animal.weightGrams,
                cageLocation: animal.cageLocation,
              },
              animalExpectedRev: updatedAnimalRev,
            }
          : {}),
        createdCareLogs: plan.careLogs.map((log) => ({
          id: log.id,
          expectedRev: log._rev,
        })),
        summaryParts: plan.summaryParts,
      };
      return { ok: true, animalId: animal.id, summary: plan.summaryParts, undoToken };
    } catch (err) {
      deps.reportPersistenceFailure(`save Bench entry for ${animal.name}`, err);
      return { ok: false, animalId: animal.id, summary: [] };
    } finally {
      await pending.c();
    }
  });
}

export async function deleteCareLogAction(deps: CareLogActionDeps, id: string): Promise<void> {
  return runMutation(deps, async () => {
    const currentSnapshot = deps.snapshotRef.current;
    const target = currentSnapshot?.careLogs.find((l) => l.id === id);
    const animal = target
      ? currentSnapshot?.animals.find((a) => a.id === target.animalId)
      : undefined;
    const ts = getAdjustedNowIsoUtc();
    try {
      const adapter = deps.adapterRef.current;
      if (!adapter) throw storageNotReadyError();
      let nextAnimal: Animal | undefined;
      if (target && animal && target.weightGrams > 0) {
        const nextWeight = latestWeighInWeightGrams(currentSnapshot?.careLogs ?? [], animal.id, {
          excludeLogId: id,
        });
        if (nextWeight !== animal.weightGrams) {
          nextAnimal = {
            ...animal,
            weightGrams: nextWeight,
            _rev: deps.nextEntityRev(animal.id, animal._rev),
            updatedAt: ts,
          };
        }
      }
      await adapter.deleteCareLog(id);
      if (nextAnimal) await adapter.saveAnimal(nextAnimal);
      const ops: SyncOperation[] = [
        createOutboxOperation({
          entityType: 'careLog',
          entityUuid: id,
          deviceId: deps.deviceId,
          logicalCounter: deps.allocateNextLogicalCounter(),
          fieldName: '__delete__',
          newValue: true,
          timestamp: ts,
          recordRev: deps.nextEntityRev(id, target?._rev),
        }),
      ];
      if (animal && nextAnimal) {
        ops.push(
          ...diffEntityFieldsToOperations({
            entityType: 'animal',
            previous: animal,
            next: nextAnimal,
            ...outboxMeta(deps, ts),
            recordRev: nextAnimal._rev ?? 1,
          })
        );
      }
      await deps.recordOutboxOps(ops);
      await deps.reloadFromAdapter();
    } catch (err) {
      deps.reportPersistenceFailure('delete care log entry', err);
    }
  });
}

/** Atomically revert a Bench save only if every created care log and animal rev still match. */
export async function revertBenchEntryAction(
  deps: CareLogActionDeps,
  token: BenchCommitUndoToken
): Promise<BenchRevertResult> {
  return runMutation(deps, async () => {
    const currentSnapshot = deps.snapshotRef.current ?? deps.snapshot;
    const adapter = deps.adapterRef.current;
    if (!currentSnapshot || !adapter) {
      return { ok: false, reason: 'Storage is not ready yet. Nothing was undone.' };
    }
    for (const created of token.createdCareLogs) {
      const currentLog = currentSnapshot.careLogs.find((l) => l.id === created.id);
      if (!currentLog || currentLog._rev !== created.expectedRev) {
        const message =
          'A care log changed or was removed in another tab. Nothing was undone.';
        deps.notify(message);
        return { ok: false, conflict: true, reason: message };
      }
    }
    let currentAnimal: Animal | undefined;
    if (token.previousAnimal && token.animalExpectedRev !== undefined) {
      currentAnimal = currentSnapshot.animals.find((a) => a.id === token.animalId);
      if (!currentAnimal || currentAnimal._rev !== token.animalExpectedRev) {
        const message =
          `${token.animalName} changed or was removed in another tab. Nothing was undone.`;
        deps.notify(message);
        return { ok: false, conflict: true, reason: message };
      }
    }

    const ts = getAdjustedNowIsoUtc();
    try {
      const ops: SyncOperation[] = [];
      for (const created of token.createdCareLogs) {
        await adapter.deleteCareLog(created.id);
        ops.push(
          createOutboxOperation({
            entityType: 'careLog',
            entityUuid: created.id,
            deviceId: deps.deviceId,
            logicalCounter: deps.allocateNextLogicalCounter(),
            fieldName: '__delete__',
            newValue: true,
            timestamp: ts,
            recordRev: deps.nextEntityRev(created.id, created.expectedRev),
          })
        );
      }
      if (currentAnimal && token.previousAnimal) {
        const nextRev = deps.nextEntityRev(currentAnimal.id, currentAnimal._rev);
        const restoredAnimal: Animal = {
          ...currentAnimal,
          weightGrams: token.previousAnimal.weightGrams,
          cageLocation: token.previousAnimal.cageLocation,
          _rev: nextRev,
          updatedAt: ts,
        };
        await adapter.saveAnimal(restoredAnimal);
        ops.push(
          ...diffEntityFieldsToOperations({
            entityType: 'animal',
            previous: currentAnimal,
            next: restoredAnimal,
            ...outboxMeta(deps, ts),
            recordRev: nextRev,
          })
        );
      }
      await deps.recordOutboxOps(ops);
      await deps.reloadFromAdapter();
      return { ok: true };
    } catch (err) {
      deps.reportPersistenceFailure(`undo Bench entry for ${token.animalName}`, err);
      return {
        ok: false,
        reason: `Could not undo the entry for ${token.animalName}. Please check the current record.`,
      };
    }
  });
}

interface CareLogActions {
  addCareLog: (draft: Omit<CareLog, 'id' | 'createdAt' | 'updatedAt'>) => Promise<boolean>;
  updateCareLog: (
    draft: Omit<CareLog, 'createdAt' | 'updatedAt'>,
    baseRev?: number
  ) => Promise<boolean>;
  commitBenchEntry: (
    draft: BenchBatchEntryDraft,
    options?: { suppressStatusMessage?: boolean }
  ) => Promise<BenchCommitResult>;
  revertBenchEntry: (token: BenchCommitUndoToken) => Promise<BenchRevertResult>;
  deleteCareLog: (id: string) => Promise<void>;
}

export function useCareLogActions(deps: CareLogActionDeps): CareLogActions {
  const { enqueueStoreMutation, snapshotRef, snapshot, adapterRef, deviceId } = deps;
  const { nextEntityRev, allocateNextLogicalCounter, recordOutboxOps } = deps;
  const { reloadFromAdapter, notify, reportPersistenceFailure } = deps;

  // One bundle identity for all three actions, so each callback depends on `ports` rather than
  // repeating the whole port list three times.
  const ports = useMemo<CareLogActionDeps>(
    () => ({
      enqueueStoreMutation,
      snapshotRef,
      snapshot,
      adapterRef,
      deviceId,
      nextEntityRev,
      allocateNextLogicalCounter,
      recordOutboxOps,
      reloadFromAdapter,
      notify,
      reportPersistenceFailure,
    }),
    [
      enqueueStoreMutation,
      snapshotRef,
      snapshot,
      adapterRef,
      deviceId,
      nextEntityRev,
      allocateNextLogicalCounter,
      recordOutboxOps,
      reloadFromAdapter,
      notify,
      reportPersistenceFailure,
    ]
  );

  const addCareLog = useCallback(
    (draft: Omit<CareLog, 'id' | 'createdAt' | 'updatedAt'>) => addCareLogAction(ports, draft),
    [ports]
  );

  const updateCareLog = useCallback(
    (draft: Omit<CareLog, 'createdAt' | 'updatedAt'>, baseRev?: number) =>
      updateCareLogAction(ports, draft, baseRev),
    [ports]
  );

  const commitBenchEntry = useCallback(
    (draft: BenchBatchEntryDraft, options?: { suppressStatusMessage?: boolean }) =>
      commitBenchEntryAction(ports, draft, options),
    [ports]
  );

  const revertBenchEntry = useCallback(
    (token: BenchCommitUndoToken) => revertBenchEntryAction(ports, token),
    [ports]
  );

  const deleteCareLog = useCallback((id: string) => deleteCareLogAction(ports, id), [ports]);

  return { addCareLog, updateCareLog, commitBenchEntry, revertBenchEntry, deleteCareLog };
}
