/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Simpler, safer views of the stored workspace, so a screen calls only the parts it needs.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Typed facades over the workspace-store return object.
 *
 * The store still returns one flat object with its full public surface — that shape is a contract
 * pinned by `storeContract.keys.json` and must not change. What was missing was a way to talk
 * about *parts* of it: components destructured whatever they happened to need, and nothing stopped a
 * screen from reaching across domains (a photo dialog calling a sync action).
 *
 * These types are `Pick`s of `WorkspaceStore`, so they cannot invent or rename a key: a typo fails to
 * compile and a removed store key breaks every facade that claims it. `assertStoreFacadesCoverAllKeys`
 * additionally proves the groups jointly cover the whole surface, so adding a store key forces a
 * decision about which facade owns it.
 *
 * Runtime cost is zero: everything here is erased except the identity selectors, which return the
 * store unchanged.
 */
import type { WorkspaceStore } from '../useWorkspaceStore';

// The shapes a screen renders are part of the facade door too: a component that needs them must not
// import the 2,500-line store module just to name a type.
export type {
  ActiveSpeciesData,
  BreedingTaskCheckoffAction,
} from '../useWorkspaceStore';
export type { WorkspaceStore } from '../useWorkspaceStore';
export type { WorkspaceRoute } from './workspaceRoutes';

/** App shell: identity, loaded snapshot, routing, status and backup banner state. */
export type WorkspaceStoreShellFacade = Pick<
  WorkspaceStore,
  | 'appConfig'
  | 'deviceId'
  | 'isLoading'
  | 'engineName'
  | 'snapshot'
  | 'activeSpeciesName'
  | 'activeSpeciesData'
  | 'route'
  | 'memoScope'
  | 'openAllSpeciesMemo'
  | 'setRoute'
  | 'goBack'
  | 'statusMessage'
  | 'clearStatusMessage'
  | 'errorMessage'
  | 'clearErrorMessage'
  | 'backupStatus'
  | 'recordBackupExport'
  | 'snoozeBackupReminder'
>;

/**
 * Shell overlays: the calendar-sync confirmation and the recovery, health-library and
 * documentation dialogs `AppShellModals` renders beside the routed screen, not inside it.
 */
export type WorkspaceStoreShellOverlayFacade = Pick<
  WorkspaceStore,
  | 'pendingCalendarSync'
  | 'cancelPendingCalendarSync'
  | 'googleAuthConnected'
  | 'googleUserEmail'
  | 'googleSyncBusy'
  | 'connectGoogleCalendar'
  | 'confirmGoogleCalendarSync'
  | 'fallbackPendingCalendarSyncToIcs'
  | 'wipedRecoveryContext'
  | 'coldStoreBundles'
  | 'rollingBackups'
  | 'restoreLatestOpfsOnWipedRecovery'
  | 'restoreRollingBackupByKey'
  | 'restoreColdStoreBundle'
  | 'importJsonBackup'
  | 'importBackupArchiveBytes'
  | 'importSqliteBytes'
  | 'startFreshAfterWipedRecovery'
  | 'startOverEmptyAfterWipedRecovery'
  | 'selectSpeciesWorkspace'
  | 'setSelectedAnimalId'
  | 'setHighlightedTaskId'
  | 'openAllSpeciesMemo'
>;

/** Animal records: selection, pedigree reads, saves and the archive/delete paths. */
export type WorkspaceStoreAnimalFacade = Pick<
  WorkspaceStore,
  | 'selectedAnimalId'
  | 'setSelectedAnimalId'
  | 'pedigreeAnimalId'
  | 'setPedigreeAnimalId'
  | 'pedigreeGenerations'
  | 'setPedigreeGenerations'
  | 'saveAnimal'
  | 'deleteAnimal'
  | 'archiveAnimals'
  | 'restoreAnimalsForUndo'
  | 'deleteAnimalsBatch'
  | 'migrateAnimalsSpecies'
  | 'ignoreAnimalConflicts'
  | 'restoreAnimalConflictAlert'
  | 'loadPedigreeNeighborhood'
  | 'checkPedigreeBranchesHaveAncestors'
>;

/** Photo payloads: optimized uploads, lazy data-url loads and storage maintenance. */
export type WorkspaceStorePhotoFacade = Pick<
  WorkspaceStore,
  | 'addOptimizedAnimalPhotos'
  | 'loadAnimalPhotoDataUrl'
  | 'loadAnimalPhotoDataUrlsBatch'
  | 'forgetPhoto'
  | 'loadFeedBatchTagPhotoDataUrl'
  | 'loadLedgerEntryReceiptPhotoDataUrl'
  | 'setPrimaryAnimalPhoto'
  | 'updateAnimalPhotoCaption'
  | 'deleteAnimalPhoto'
  | 'analyzePhotoStorageFootprint'
  | 'pruneOrphanAnimalPhotos'
  | 'reoptimizeOversizedAnimalPhotos'
  | 'pruneFullResPhotoPayloadsKeepingThumbnails'
  | 'hydrateSnapshotForExport'
>;

/** Backup, vault and recovery: every path that can overwrite or trim the live workspace. */
export type WorkspaceStoreBackupFacade = Pick<
  WorkspaceStore,
  | 'storageStatus'
  | 'refreshStorageStatus'
  | 'triggerPersistentStorageRequest'
  | 'opfsSupported'
  | 'opfsVaultBackups'
  | 'rollingBackups'
  | 'coldStoreBundles'
  | 'refreshVaultAndColdStore'
  | 'saveManualOpfsVaultBackup'
  | 'createAndVerifyPreUpgradeBackup'
  | 'restoreOpfsVaultBackup'
  | 'downloadOpfsVaultBackupByKey'
  | 'deleteOpfsVaultBackupByKey'
  | 'deleteRollingIdbBackupByKey'
  | 'restoreRollingBackupByKey'
  | 'offloadAnimalsToColdStore'
  | 'restoreColdStoreBundle'
  | 'downloadColdStoreBundle'
  | 'deleteColdStoreBundle'
  | 'wipedRecoveryContext'
  | 'restoreLatestOpfsOnWipedRecovery'
  | 'startFreshAfterWipedRecovery'
  | 'startOverEmptyAfterWipedRecovery'
  | 'exportCanaryWarning'
  | 'dismissExportCanaryWarning'
  | 'backupSyncStatus'
  | 'pruneSyncWarning'
  | 'connectBackupSyncFolder'
  | 'reauthorizeBackupSyncFolder'
  | 'disconnectBackupSyncFolder'
  | 'syncVaultBackupsToSyncNow'
  | 'dismissPruneSyncWarning'
  | 'clearLocalSyncAndBackupReminderState'
>;

/** LAN/P2P and cloud sync: operation log, conflicts, cloud app-folder state. */
export type WorkspaceStoreSyncFacade = Pick<
  WorkspaceStore,
  | 'syncOperations'
  | 'syncConflicts'
  | 'buildLocalDeltaJsonPayload'
  | 'importDeltaOperations'
  | 'reconcileP2pOutboxOps'
  | 'resolveSyncConflict'
  | 'dismissSyncConflict'
  | 'importConflictAlert'
  | 'dismissImportConflictAlert'
  | 'requestedHerdConflictNonce'
  | 'locateConflictsInHerd'
  | 'cloudSyncState'
  | 'cloudSyncBusy'
  | 'updateCloudSyncSettings'
  | 'connectCloudSyncAccessToken'
  | 'disconnectCloudSync'
  | 'startCloudSyncPkce'
  | 'runManualCloudSyncNow'
  | 'resetAndRetryCloudSync'
  | 'dismissCloudCircuitBreakerWarning'
>;

/** Species workspaces and their settings, ordering and destructive resets. */
export type WorkspaceStoreSpeciesFacade = Pick<
  WorkspaceStore,
  | 'selectSpeciesWorkspace'
  | 'openAddSpeciesInSettings'
  | 'setOpenAddSpeciesInSettings'
  | 'updateSettings'
  | 'ignoreTaskAlertsPermanently'
  | 'clearTaskAlertGroup'
  | 'dismissSpeciesMemoAlert'
  | 'togglePinSpeciesLanding'
  | 'saveSpeciesProfile'
  | 'updateSpeciesTargetWeightCurve'
  | 'saveSpeciesMemo'
  | 'preselectedGrowthAnimalIds'
  | 'setPreselectedGrowthAnimalIds'
  | 'openGrowthCompareForAnimals'
  | 'reorderSpeciesCards'
  | 'moveSpeciesCard'
  | 'reorderSpeciesHubBlocks'
  | 'moveSpeciesHubBlock'
  | 'deleteSpeciesProfile'
  | 'exportTimestampedSpeciesBackup'
  | 'seedSpeciesSampleData'
  | 'seedAllPredefinedSpecies'
  | 'addSampleData'
  | 'removeAllSampleData'
  | 'completeGettingStarted'
  | 'deleteSpeciesTestingData'
  | 'deleteSpeciesNonTestingData'
  | 'deleteAllSpeciesRecords'
  | 'clearAllRecordsKeepSpecies'
  | 'restoreFactoryDefaults'
>;

/** Calendar connection plus task scheduling. */
export type WorkspaceStoreCalendarFacade = Pick<
  WorkspaceStore,
  | 'googleUserEmail'
  | 'googleAuthConnected'
  | 'googleCalendars'
  | 'googleSyncBusy'
  | 'pendingCalendarSync'
  | 'setPendingCalendarSync'
  | 'connectGoogleCalendar'
  | 'disconnectGoogleCalendar'
  | 'refreshGoogleCalendars'
  | 'confirmGoogleCalendarSync'
  | 'fallbackPendingCalendarSyncToIcs'
  | 'cancelPendingCalendarSync'
  | 'exportTasksToCalendar'
  | 'copyTaskAppLink'
  | 'highlightedTaskId'
  | 'setHighlightedTaskId'
  | 'highlightedCageId'
  | 'setHighlightedCageId'
  | 'saveTask'
  | 'deleteTask'
  | 'deleteTasks'
  | 'toggleTaskCompleted'
  | 'rescheduleTask'
  | 'applySmartTaskEscalations'
>;

/** Day-to-day husbandry records: housing, breeding, care, shows, feed and ledgers. */
export type WorkspaceStoreHusbandryFacade = Pick<
  WorkspaceStore,
  | 'saveCage'
  | 'deleteCage'
  | 'assignAnimalToCage'
  | 'logBreedingWithCascade'
  | 'updateBreedingOutcome'
  | 'saveImportedBreedings'
  | 'recalculateBreedingPostBirthTasks'
  | 'completeBreedingTaskWithOutcome'
  | 'deleteBreeding'
  | 'addCareLog'
  | 'updateCareLog'
  | 'commitBenchEntry'
  | 'revertBenchEntry'
  | 'deleteCareLog'
  | 'saveShow'
  | 'deleteShow'
  | 'saveFeedBatch'
  | 'deleteFeedBatch'
  | 'logFeedAllocation'
  | 'deleteFeedAllocation'
  | 'runFeedTagBiosecurityAutoPurge'
  | 'saveLedgerEntry'
  | 'deleteLedgerEntry'
  | 'saveProcessingLog'
  | 'deleteProcessingLog'
  | 'saveYouthProjectBook'
  | 'deleteYouthProjectBook'
  | 'saveClientContact'
  | 'deleteClientContact'
  | 'saveWaitlistEntry'
  | 'deleteWaitlistEntry'
  | 'saveAnimalReservation'
  | 'deleteAnimalReservation'
  | 'completeReservationSale'
  | 'createCrmReminderTask'
  | 'saveWoolHarvest'
  | 'deleteWoolHarvest'
  | 'saveMileageLog'
  | 'deleteMileageLog'
  | 'saveJournalEntry'
  | 'deleteJournalEntry'
  | 'saveJudgeClub'
  | 'deleteJudgeClub'
  | 'saveJudgeAssignment'
  | 'deleteJudgeAssignment'
  | 'saveJudgeExpense'
  | 'deleteJudgeExpense'
>;

/** Import/export and database health: the escape hatches and repair tools. */
export type WorkspaceStoreDataFacade = Pick<
  WorkspaceStore,
  | 'importJsonBackup'
  | 'importBackupArchiveBytes'
  | 'applyPlatformImportPreview'
  | 'rollbackImportBatch'
  | 'exportSqliteBytes'
  | 'inspectSqliteRestoreBytes'
  | 'importSqliteBytes'
  | 'scanDatabaseHealth'
  | 'runHealthCheckAndRepair'
  | 'resetDatabaseConnection'
  | 'purgeCorruptedCachesAndRecover'
  | 'purgeOpfsTempWorkspace'
>;

/** Every key any facade claims. */
type WorkspaceStoreFacadeKeys =
  | keyof WorkspaceStoreShellFacade
  | keyof WorkspaceStoreShellOverlayFacade
  | keyof WorkspaceStoreAnimalFacade
  | keyof WorkspaceStorePhotoFacade
  | keyof WorkspaceStoreBackupFacade
  | keyof WorkspaceStoreSyncFacade
  | keyof WorkspaceStoreSpeciesFacade
  | keyof WorkspaceStoreCalendarFacade
  | keyof WorkspaceStoreHusbandryFacade
  | keyof WorkspaceStoreDataFacade;

/**
 * Compile-time proof that the facades cover the whole surface. If the store gains a key and no
 * facade claims it, this resolves to that key instead of `never` and the build fails here.
 */
type WorkspaceStoreUnfacetedKeys = Exclude<
  keyof WorkspaceStore,
  WorkspaceStoreFacadeKeys
>;
type AssertNever<T extends never> = T;

