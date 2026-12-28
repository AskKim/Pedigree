/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Everything the Import / Export Hub needs from the stored workspace, in one place.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * The hub's store seam, after the species dashboard, the herd registry, the developer console and the
 * settings screen — the last builder the facade plan asked for.
 *
 * The route module used to wire 25 attributes by hand: store calls passed straight through, the
 * settings patch wrapped in a `void`, and four shell values the hub cannot read itself (the snapshot,
 * the engine name, the active species, the device capability controller). The mapping lives here now,
 * so the route hands over the store, the snapshot it already resolved, and its own navigation
 * callbacks.
 *
 * `ImportExportHubStore` is a `Pick` of the store — the hub's own door — so the screen cannot reach a
 * key it has no business with, and a key that fits no facade sends the decision back to the facade
 * groups. The output is `ComponentProps<typeof ImportExportHubScreen>`, so the screen's prop type
 * stays the single source of truth.
 *
 * The three slice providers (`SyncConflictSliceProvider`, `VaultSliceProvider`,
 * `SyncStateSliceProvider`) stay in the route: they are JSX wrappers around store state, not hub props.
 */
import type { ComponentProps } from 'react';
import type { DeviceCapabilityController } from '../app/ports/deviceCapabilityDetector';
import type { WorkspaceSnapshot } from '../domain/models';
import type { WorkspaceStore } from '../hooks/workspaceStore/storeFacades';
import type { ImportExportHubScreen, ImportExportHubSection } from './ImportExportHubScreen';

/** The store keys the hub itself may reach. */
type ImportExportHubStore = Pick<
  WorkspaceStore,
  | 'applyPlatformImportPreview'
  | 'rollbackImportBatch'
  | 'buildLocalDeltaJsonPayload'
  | 'deleteColdStoreBundle'
  | 'deleteRollingIdbBackupByKey'
  | 'deleteTask'
  | 'deleteTasks'
  | 'deviceId'
  | 'downloadColdStoreBundle'
  | 'downloadOpfsVaultBackupByKey'
  | 'engineName'
  | 'exportSqliteBytes'
  | 'hydrateSnapshotForExport'
  | 'importBackupArchiveBytes'
  | 'importDeltaOperations'
  | 'importJsonBackup'
  | 'importSqliteBytes'
  | 'inspectSqliteRestoreBytes'
  | 'logBreedingWithCascade'
  | 'recordBackupExport'
  | 'removeAllSampleData'
  | 'restoreColdStoreBundle'
  | 'saveAnimal'
  | 'saveTask'
  | 'updateSettings'
>;

/** The store, the snapshot the shell already holds, and the shell's own navigation callbacks. */
interface ImportExportHubStorePropsSources {
  store: ImportExportHubStore;
  snapshot: WorkspaceSnapshot;
  activeSpeciesName: string;
  deviceCapability: DeviceCapabilityController;
  initialSection?: ImportExportHubSection | undefined;
  onConsumedInitialSection: () => void;
  navigateToSettings: () => void;
  navigateToReports: () => void;
}

type ImportExportHubStoreProps = ComponentProps<typeof ImportExportHubScreen>;

/** Builds the hub's props from the store door plus the shell callbacks. */
export function buildImportExportHubStoreProps(
  sources: ImportExportHubStorePropsSources
): ImportExportHubStoreProps {
  const {
    store,
    snapshot,
    activeSpeciesName,
    deviceCapability,
    initialSection,
    onConsumedInitialSection,
    navigateToSettings,
    navigateToReports,
  } = sources;

  return {
    snapshot,
    engineName: store.engineName,
    activeSpeciesName,
    deviceId: store.deviceId,
    initialSection,
    onConsumedInitialSection,
    onOpenSettings: navigateToSettings,
    onOpenReports: navigateToReports,
    recordBackupExport: store.recordBackupExport,
    onUpdateSettings: (patch, options) => {
      void store.updateSettings(patch, options);
    },
    onApplyPlatformImport: store.applyPlatformImportPreview,
    onRollbackImportBatch: store.rollbackImportBatch,
    onImportJson: store.importJsonBackup,
    onImportBackupArchive: store.importBackupArchiveBytes,
    onImportDeltaOperations: store.importDeltaOperations,
    onBuildLocalDeltaJson: store.buildLocalDeltaJsonPayload,
    onExportSqliteBytes: store.exportSqliteBytes,
    onInspectSqliteRestoreBytes: store.inspectSqliteRestoreBytes,
    onImportSqliteBytes: store.importSqliteBytes,
    deviceCapability,
    onHydrateSnapshotForExport: store.hydrateSnapshotForExport,
    onDownloadOpfsVaultBackup: store.downloadOpfsVaultBackupByKey,
    onDeleteRollingBackup: store.deleteRollingIdbBackupByKey,
    onRestoreColdStoreBundle: store.restoreColdStoreBundle,
    onDownloadColdStoreBundle: store.downloadColdStoreBundle,
    onDeleteColdStoreBundle: store.deleteColdStoreBundle,
    onRemoveAllSampleData: () => store.removeAllSampleData(),
    saveCalendarAnimal: store.saveAnimal,
    writeCalendarBreeding: store.logBreedingWithCascade,
    deleteCalendarTask: store.deleteTask,
    deleteCalendarTasks: store.deleteTasks,
    saveTask: store.saveTask,
    deleteTasks: store.deleteTasks,
  };
}
