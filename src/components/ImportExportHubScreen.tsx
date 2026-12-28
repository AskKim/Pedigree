/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: One place for backups, imports, device-to-device sync and exports.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Consolidated Import/Export Hub Screen (`ImportExportHubScreen`).
 *
 * Unifies backup, import, multi-worker local sync, and non-native export workflows
 * into three distinct, mobile-responsive workspaces:
 * 1. System Backup — redundant local OPFS/IDB vault snapshots, off-app sync folder,
 *    pre-upgrade verification, and downloadable full/records-only archives (.ZIP/.JSON/.SQLITE).
 * 2. Imports — Native system restore/merge and zero-cloud peer delta sync first,
 *    followed by external format importers (HerdBoss, CSV, JSON).
 * 3. Exporters — Extensible registry of non-native format exporters (.CSV, formal pedigree .HTM,
 *    Printable Binder .HTM, Normalized Report DTO .JSON, .ICS Calendar) ready
 *    for future external platform schemas.
 */

import { Suspense, lazy, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { PreRestoreArchiveInspection } from '../domain/archiveInspector';
import {
  getHeavyZipExportGate,
  getTierStoragePolicy,
} from '../domain/deviceCapability';
import { EncryptedPayloadEnvelope } from '../domain/encryptedExport';
import {
  normalizePedigreeGenerationDepth,
  PedigreeGenerationDepth,
} from '../domain/models';
import { BUILTIN_NON_NATIVE_EXPORTERS } from '../domain/exporters/registry';
import type { ConflictSelectionMap } from '../domain/importers/conflictResolver';
import type {
  PlatformImportApplySummary,
  PlatformImportPreview,
} from '../domain/importers/importerTypes';
import {
  AnimalPhoto,
  WorkspaceSnapshot,
  WorkspaceSettings,
  isAnimalArchived,
  isSameSpecies,
} from '../domain/models';
import type { SyncOperation } from '../domain/syncOutbox';
import { getIncomingFilePort } from '../app/ports/incomingFile';
import {
  detectCurrentBrowserCompatibility,
  DeviceCapabilityController,
} from '../app/ports/deviceCapabilityDetector';
// Development only: the panel reads `?devHarness=1`, so it stays in its own chunk and a normal
// Production visit never downloads it.
const SyncConflictHarnessPanel = lazy(() =>
  import('./SyncConflictHarnessPanel').then((mod) => ({ default: mod.SyncConflictHarnessPanel }))
);
import { supportsDirectoryPicker } from '../app/ports/localSyncChannels';
import { usePlatformBridge } from '@app/PlatformBridgeContext';
import { supportsPassphraseCrypto } from '../app/ports/passphraseCrypto';
import { useAsyncKeyedLock, useAsyncSubmitLock } from '@utils/useAsyncSubmitLock';
import { ExportersSection } from './importExport/ExportersSection';
import { useSyncConflictSlice } from '../hooks/workspaceStore/syncConflictSlice';
import { useSyncStateSlice } from '../hooks/workspaceStore/syncStateSlice';
import { useVaultSlice } from '../hooks/workspaceStore/vaultSlice';
import { isAppRouteEnabled } from '@app/ModuleHider';
import { HubHeader } from './hub/HubHeader';
import { HubSyncPanel } from './hub/HubSyncPanel';
import { HubBackupPanel } from './hub/HubBackupPanel';
import { describeImportApplied, HubImportsPanel } from './hub/HubImportsPanel';
import { RestoreResultCard } from './hub/RestoreResultCard';
import { useHubBackupActions } from './hub/useHubBackupActions';
import { useHubImportActions } from './hub/useHubImportActions';
import { ColdStoreModal } from './ColdStoreModal';
import { CalendarImportModal } from './CalendarImportModal';
import { buildCalendarImportBreedingWriter } from './calendarImportWrite';
import type { WorkspaceStore } from '../hooks/workspaceStore/storeFacades';
import { normalizeCalendarImportSettings } from '../domain/calendarImportSettings';
import { isHerdRosterCsvText } from '../domain/csvExport';
import { readBlobAsText } from '@utils/es2018Shims';
import { SampleDataNudges } from './SampleDataNudges';

/** Shared lock key for the bulk conflict-resolve buttons (never a real conflict id). */
const BULK_RESOLVE_LOCK_KEY = '__bulk_conflict_resolve__';

/**
 * The module that owns each external exporter. One module per logical format family, so hiding a
 * half-finished format drops only its card instead of the whole document group.
 */
const EXPORTER_MODULE_IDS: Readonly<Record<string, string>> = Object.freeze({
  'clean-csv': 'csv-exporter',
  'registry-worksheet-csv': 'csv-exporter',
  'kindling-records-csv': 'csv-exporter',
  'tasks-csv': 'csv-exporter',
  'handover-pack': 'csv-exporter',
  'single-animal-transfer-file': 'csv-exporter',
  'herdboss-transfer-bundle': 'herdboss',
  'evans-xml': 'evans',
  'formal-pedigree-htm': 'pedigree-print',
  'shareable-pedigree-card': 'pedigree-cards',
  'breeder-showcase-html': 'pedigree-cards',
  'binder-htm': 'binder-export',
  'pdf-report-dto-json': 'report-dto',
  'calendar-ics': 'ics-calendar',
});

/**
 * Registered external importers, in the order the panel offers them. HerdBoss imports and exports
 * the same transfer tables, so both directions sit behind its one module; the spreadsheet/JSON
 * importer ships separately so it can be hidden on its own. The Evans XML export sits behind its
 * own hidden module (`evans`): the picker offers it only while that module is on, so the keeper
 * build shows the entry to nobody until a real Evans XML export proves the import.
 */
const IMPORTER_MODULE_FLAGS: ReadonlyArray<{ importerId: string; moduleId: string }> = Object.freeze([
  { importerId: 'herdboss', moduleId: 'herdboss' },
  { importerId: 'universal-pedigree', moduleId: 'csv-importer' },
  { importerId: 'evans-xml', moduleId: 'evans' },
]);

export type ImportExportHubSection = 'all' | 'sync' | 'backup' | 'imports' | 'exporters';

interface ImportExportHubScreenProps {
  snapshot: WorkspaceSnapshot;
  engineName: string;
  activeSpeciesName: string;
  deviceId: string;
  initialSection?: ImportExportHubSection;
  onConsumedInitialSection?: () => void;
  onOpenSettings: () => void;
  onOpenReports?: () => void;
  recordBackupExport: (
    format: 'zip' | 'sqlite' | 'json',
    fileName?: string
  ) => Promise<void> | void;
  onUpdateSettings: (patch: Partial<WorkspaceSettings>, options?: { silent?: boolean }) => void;
  onApplyPlatformImport: (
    preview: PlatformImportPreview,
    optimizedPhotos?: AnimalPhoto[],
    conflictSelections?: ConflictSelectionMap
  ) => Promise<PlatformImportApplySummary | void>;
  onRollbackImportBatch?: (batchId: string) => Promise<{
    ok: boolean;
    removedCount: number;
    keptBecauseReferenced: Array<{ id: string; name: string; reason: string }>;
    alreadyUndone?: boolean;
    error?: string;
  }>;
  /** Resolves with the import summary lines, when the import produced them. */
  onImportJson: (jsonText: string, mode: 'merge' | 'replace') => Promise<string[] | undefined>;
  onImportBackupArchive: (
    bytes: Uint8Array,
    fileName: string,
    mode: 'merge' | 'replace'
  ) => Promise<string[] | undefined>;
  onImportDeltaOperations: (ops: SyncOperation[]) => Promise<void>;
  onBuildLocalDeltaJson: () => { filename: string; content: string; markExported?: () => void };
  onExportSqliteBytes: () => Promise<Uint8Array | null>;
  onInspectSqliteRestoreBytes?: (
    bytes: Uint8Array,
    fileName?: string
  ) => Promise<PreRestoreArchiveInspection>;
  onImportSqliteBytes: (bytes: Uint8Array) => Promise<void>;
  deviceCapability?: DeviceCapabilityController;
  onHydrateSnapshotForExport?: (
    targetSnapshot?: WorkspaceSnapshot,
    filterSpecies?: string
  ) => Promise<WorkspaceSnapshot>;
  onDownloadOpfsVaultBackup?: (key: string) => Promise<void>;
  onDeleteRollingBackup?: (key: string) => Promise<void>;
  onRestoreColdStoreBundle?: (
    coldKey: string,
    options?: { restoreToActiveStatus?: boolean; deleteColdBundleAfterRestore?: boolean }
  ) => Promise<void>;
  onDownloadColdStoreBundle?: (coldKey: string) => Promise<void>;
  onDeleteColdStoreBundle?: (coldKey: string) => Promise<void>;
  /** Removes every sample animal; offered by the pre-export nudge, never required to export. */
  onRemoveAllSampleData?: (() => void | Promise<void>) | undefined;
  /**
   * Saves an animal the calendar title names. With `writeCalendarBreeding` below, the hub's calendar
   * review writes what the keeper confirmed; without either, that review stays read-only.
   */
  saveCalendarAnimal?: WorkspaceStore['saveAnimal'] | undefined;
  /** The store's breeding cascade, so a confirmed row lands as a breeding record. */
  writeCalendarBreeding?: WorkspaceStore['logBreedingWithCascade'] | undefined;
  /** The store's task delete, for the review's Clear outdated tasks button. */
  deleteCalendarTask?: WorkspaceStore['deleteTask'] | undefined;
  /** The store's batch task delete, so a long clear runs in one write. */
  deleteCalendarTasks?: WorkspaceStore['deleteTasks'] | undefined;
  /** The store's task save, for the Tidy step's four-month reminder chore. */
  saveTask?: WorkspaceStore['saveTask'] | undefined;
  /** The store's batch task delete, for the Tidy step's old finished chores. */
  deleteTasks?: WorkspaceStore['deleteTasks'] | undefined;
}

export function ImportExportHubScreen({
  snapshot,
  engineName,
  activeSpeciesName,
  deviceId,
  initialSection = 'all',
  onConsumedInitialSection,
  onOpenSettings,
  onOpenReports,
  recordBackupExport,
  onUpdateSettings,
  onApplyPlatformImport,
  onRollbackImportBatch,
  onImportJson,
  onImportBackupArchive,
  onImportDeltaOperations,
  onBuildLocalDeltaJson,
  onExportSqliteBytes,
  onInspectSqliteRestoreBytes,
  onImportSqliteBytes,
  deviceCapability,
  onHydrateSnapshotForExport,
  onDownloadOpfsVaultBackup,
  onDeleteRollingBackup,
  onRestoreColdStoreBundle,
  onDownloadColdStoreBundle,
  onDeleteColdStoreBundle,
  onRemoveAllSampleData,
  saveCalendarAnimal,
  writeCalendarBreeding,
  deleteCalendarTask,
  deleteCalendarTasks,
  saveTask,
  deleteTasks,
}: ImportExportHubScreenProps) {
  const {
    syncConflicts: syncConflictsProp,
    resolveSyncConflict,
    dismissSyncConflict,
  } = useSyncConflictSlice();
  const {
    opfsSupported,
    opfsVaultBackups,
    rollingBackups,
    coldStoreBundles,
    onSaveManualOpfsVaultBackup,
    onCreateVerifiedPreUpgradeBackup,
    onRestoreOpfsVaultBackup,
    onDeleteOpfsVaultBackup,
    onRestoreRollingBackup,
  } = useVaultSlice();
  const {
    backupStatus,
    syncOperations,
    backupSyncStatus,
    pruneSyncWarning,
    storageStatus,
    cloudSyncState,
    cloudSyncBusy,
    onConnectBackupSync,
    onReauthorizeBackupSync,
    onDisconnectBackupSync,
    onSyncVaultToSyncNow,
    onDismissPruneWarning,
    onUpdateCloudSyncSettings,
    onConnectCloudSyncToken,
    onDisconnectCloudSync,
    onStartCloudSyncPkce,
    onRunManualCloudSyncNow,
    onResetAndRetryCloudSync,
    onDismissCloudCircuitBreakerWarning,
  } = useSyncStateSlice();
  const platformBridge = usePlatformBridge();
  const baseId = useId();
  const [sectionView, setSectionView] = useState<ImportExportHubSection>(initialSection);
  /** The region the section tabs control: the chosen section is brought into view inside it. */
  const sectionPanelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialSection && initialSection !== 'all') {
      setSectionView(initialSection);
      // The header and the telemetry strip push the chosen section's first door below a phone's
      // first screen (the import doors measured y 1155 against an 844 px screen at 390), so the
      // section the keeper asked for is brought into view. No copy and no layout change; the
      // unified view is left at the top (keeper walk finding 5, 2026-12-14).
      sectionPanelRef.current?.scrollIntoView?.({ block: 'start' });
      onConsumedInitialSection?.();
    }
  }, [initialSection, onConsumedInitialSection]);

  // System Backup state
  const [encryptBackupExport, setEncryptBackupExport] = useState(false);
  const [excludeSampleDataFromBackups, setExcludeSampleDataFromBackups] = useState(false);
  // Binder pages are the slow, heavy part of a complete backup at herd scale,
  // so including them is the keeper's per-backup choice (batch 11), on by default.
  const [includeBindersInBackup, setIncludeBindersInBackup] = useState(true);
  const [backupExportPassphrase, setBackupExportPassphrase] = useState('');
  const [showBackupExportPassphrase, setShowBackupExportPassphrase] = useState(false);
  const [zipExportBusy, setZipExportBusy] = useState<
    'complete' | 'photos' | 'json' | 'json-light' | 'csv' | null
  >(null);
  const [pendingHeavyZipExport, setPendingHeavyZipExport] = useState<'complete' | 'photos' | null>(
    null
  );
  const [preUpgradeFeedback, setPreUpgradeFeedback] = useState<string | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [showColdStoreModal, setShowColdStoreModal] = useState(false);

  // Native Imports & Sync state
  const [importError, setImportError] = useState<string | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  // The restore's own summary. It lives here, not in the import panel, so the panel can unmount
  // without taking the keeper's words with it.
  const [restoreResultLines, setRestoreResultLines] = useState<string[] | null>(null);
  const restoreResultRef = useRef<HTMLDivElement | null>(null);
  // The result card sits above the panels; after a restore confirm, bring it into view so the
  // keeper sees what was restored without scrolling back up.
  useEffect(() => {
    if (restoreResultLines && restoreResultLines.length > 0) {
      restoreResultRef.current?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
    }
  }, [restoreResultLines]);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  // Neutral, non-error status: dismissing a directory picker is a normal choice, not a failure.
  const [syncNeutral, setSyncNeutral] = useState<string | null>(null);
  const [folderSyncBusy, setFolderSyncBusy] = useState(false);
  const [encryptOutgoingSync, setEncryptOutgoingSync] = useState(false);
  const [syncPassphrase, setSyncPassphrase] = useState('');
  const [showSyncPassphrase, setShowSyncPassphrase] = useState(false);
  const [pendingLargeRestore, setPendingLargeRestore] = useState<{
    file: File;
    kind: 'archive' | 'sqlite';
    mode?: 'merge' | 'replace';
  } | null>(null);
  const [restoreInspectBusy, setRestoreInspectBusy] = useState(false);
  const [pendingRestorePassphrasePrompt, setPendingRestorePassphrasePrompt] = useState<{
    fileName: string;
    sourceFormat: 'json' | 'zip';
    mode: 'merge' | 'replace';
    envelope: EncryptedPayloadEnvelope;
    passphrase: string;
    error: string | null;
  } | null>(null);
  const [pendingRestoreInspection, setPendingRestoreInspection] = useState<{
    inspection: PreRestoreArchiveInspection;
    mode: 'merge' | 'replace';
    jsonText?: string;
    archiveBytes?: Uint8Array;
    sqliteBytes?: Uint8Array;
  } | null>(null);
  const [stagedOcrPreview, setStagedOcrPreview] = useState<{
    key: string;
    preview: PlatformImportPreview;
  } | null>(null);
  const [nativeCsvSeed, setNativeCsvSeed] = useState<{ key: string; file: File } | null>(null);
  const nativeCsvSeedSeqRef = useRef(0);
  const nativeCsvScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (nativeCsvScrollTimerRef.current !== null) clearTimeout(nativeCsvScrollTimerRef.current);
    },
    []
  );

  // Exporters state (Section 3)
  const [exporterSpeciesScope, setExporterSpeciesScope] = useState<string>(
    activeSpeciesName || snapshot.speciesProfiles[0]?.name || ''
  );
  const [exporterAnimalId, setExporterAnimalId] = useState<string>('');
  const [exporterGenerations, setExporterGenerations] = useState<PedigreeGenerationDepth>(
    normalizePedigreeGenerationDepth(snapshot.settings.defaultGenerations, 3)
  );
  const [binderIncludeArchived, setBinderIncludeArchived] = useState(false);
  const [showCalendarImport, setShowCalendarImport] = useState(false);
  // The hub's calendar review writes through the same writer as the Settings calendar section: the
  // animal the title names is saved first, then the breeding goes through the store's cascade.
  const createCalendarBreedings = useMemo(
    () =>
      buildCalendarImportBreedingWriter({
        saveAnimal: saveCalendarAnimal,
        logBreedingWithCascade: writeCalendarBreeding,
      }),
    [saveCalendarAnimal, writeCalendarBreeding]
  );
  const [exporterFeedback, setExporterFeedback] = useState<{
    message: string;
    warnings: string[];
  } | null>(null);
  const [exporterError, setExporterError] = useState<string | null>(null);

  // Async submit locks
  const archiveExportLock = useAsyncSubmitLock({ postSettleCooldownMs: 300 });
  const sqliteExportLock = useAsyncSubmitLock({ postSettleCooldownMs: 300 });
  const preUpgradeBackupLock = useAsyncSubmitLock({ postSettleCooldownMs: 300 });
  const restoreCommitLock = useAsyncSubmitLock({ postSettleCooldownMs: 300 });
  const deltaShareLock = useAsyncSubmitLock({ postSettleCooldownMs: 300 });
  const deltaUploadLock = useAsyncSubmitLock({ postSettleCooldownMs: 300 });
  const folderSyncLock = useAsyncSubmitLock({ postSettleCooldownMs: 300 });
  const conflictRowLock = useAsyncKeyedLock();
  const exporterActionLock = useAsyncKeyedLock();

  const mergeFileRef = useRef<HTMLInputElement | null>(null);
  const replaceFileRef = useRef<HTMLInputElement | null>(null);
  const sqliteFileRef = useRef<HTMLInputElement | null>(null);
  const deltaImportRef = useRef<HTMLInputElement | null>(null);

  const settings = snapshot.settings;
  // The complete archive writes one Printable Binder per species, so it may only promise one while
  // the binder exporter is switched on. Read here because the backup handlers are built below.
  const binderExportEnabled = isAppRouteEnabled('binder-export');
  // The dev-preview download note belongs to the admin toolkit: turning admin off turns it off.
  const showDevPreviewDownloadNote = import.meta.env.DEV && isAppRouteEnabled('admin');
  const allPhotos = snapshot.animalPhotos ?? [];
  const totalStoredPhotoBytes = useMemo(
    () => allPhotos.reduce((acc, p) => acc + p.storedBytes, 0),
    [allPhotos]
  );

  const activeDeviceTier = deviceCapability?.assessment.tier ?? 5;
  const activeTierPolicy = getTierStoragePolicy(activeDeviceTier);
  const activeBrowserCompat =
    deviceCapability?.browserCompatibility ??
    detectCurrentBrowserCompatibility(deviceCapability?.assessment);
  const heavyZipGate = getHeavyZipExportGate(
    deviceCapability?.assessment ?? { tier: activeDeviceTier },
    activeBrowserCompat
  );

  const cryptoSupported = supportsPassphraseCrypto();
  const isSqliteUnavailable =
    !activeBrowserCompat.signals.wasmSupported || /json fallback/i.test(engineName);
  const dirPickerSupported = supportsDirectoryPicker();
  const webShareSupported = activeBrowserCompat.signals.webShareFilesSupported;
  // Inside the Android/iOS wrapper the delta export shares through the native bridge rather than
  // `navigator.share`, so the shell's own share capability has to count here too.
  const nativeShareSupported = platformBridge.getCapabilities().canShareBinary;
  const unresolvedConflicts = syncConflictsProp.filter((c) => !c.resolved);
  const totalVaultEntries = opfsVaultBackups.length + rollingBackups.length;

  // Keep animal selector synced with exporter species scope
  const scopedExporterAnimals = useMemo(() => {
    const filtered = exporterSpeciesScope
      ? snapshot.animals.filter((a) => isSameSpecies(a.species, exporterSpeciesScope))
      : snapshot.animals;
    return [...filtered].sort((a, b) => {
      const archDiff = (isAnimalArchived(a) ? 1 : 0) - (isAnimalArchived(b) ? 1 : 0);
      if (archDiff !== 0) return archDiff;
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [snapshot.animals, exporterSpeciesScope]);

  useEffect(() => {
    if (scopedExporterAnimals.length === 0) {
      if (exporterAnimalId !== '') setExporterAnimalId('');
      return;
    }
    const stillExists = scopedExporterAnimals.some((a) => a.id === exporterAnimalId);
    if (!stillExists) {
      setExporterAnimalId(scopedExporterAnimals[0].id);
    }
  }, [scopedExporterAnimals, exporterAnimalId]);

  const resolvedBinderSpecies =
    exporterSpeciesScope ||
    activeSpeciesName ||
    settings.defaultSpecies ||
    snapshot.speciesProfiles[0]?.name ||
    'Rabbit';

  // =========================================================================
  // Section 1: System Backup Handlers
  // =========================================================================

  const {
    handleDownloadRecordsCsv,
    handleDownloadTimestampedFullBackup,
    handleDownloadDatabaseOnlyBackup,
    handleDownloadCompleteZip,
    handleDownloadPhotosOnlyZip,
    handleDownloadSqlite,
    handleBackupArchiveUpload,
    handleDecryptAndInspectBackup,
    handleConfirmPendingRestore,
    handleSqliteUpload,
  } = useHubBackupActions({
    activeDeviceTier,
    activeTierPolicy,
    allPhotos,
    archiveExportLock,
    backupExportPassphrase,
    encryptBackupExport,
    excludeSampleDataFromBackups,
    heavyZipGate,
    includeBinders: binderExportEnabled && includeBindersInBackup,
    pendingRestoreInspection,
    pendingRestorePassphrasePrompt,
    restoreCommitLock,
    setBackupError,
    setBackupFeedback,
    setImportError,
    setImportFeedback,
    onRestoreSummary: setRestoreResultLines,
    setPendingHeavyZipExport,
    setPendingLargeRestore,
    setPendingRestoreInspection,
    setPendingRestorePassphrasePrompt,
    setRestoreInspectBusy,
    setZipExportBusy,
    sqliteExportLock,
    onHydrateSnapshotForExport,
    onInspectSqliteRestoreBytes,
    onImportBackupArchive,
    snapshot,
    onImportSqliteBytes,
    onImportJson,
    onExportSqliteBytes,
    recordBackupExport,
  });
  const incomingUploadRef = useRef({
    archive: handleBackupArchiveUpload,
    sqlite: handleSqliteUpload,
  });
  incomingUploadRef.current = { archive: handleBackupArchiveUpload, sqlite: handleSqliteUpload };
  useEffect(() => {
    const port = getIncomingFilePort();
    if (!port.isSupported()) return;
    return port.subscribe((handoff) => {
      void (async () => {
        const file = await port.toFile(handoff);
        if (!file) return;
        const lower = file.name.toLowerCase();
        const isSqlite =
          lower.endsWith('.sqlite') || lower.endsWith('.sqlite3') || lower.endsWith('.db');
        if (isSqlite) {
          await incomingUploadRef.current.sqlite(file);
        } else {
          await incomingUploadRef.current.archive(file, 'replace');
        }
      })();
    });
  }, []);

  const {
    handleDeltaFilesUpload,
    syncContextRef,
    executeResumeDirectorySync,
    handleDirectorySync,
    handleRunExporter,
  } = useHubImportActions({
    activeDeviceTier,
    binderIncludeArchived,
    deltaUploadLock,
    encryptOutgoingSync,
    exporterActionLock,
    exporterAnimalId,
    exporterGenerations,
    exporterSpeciesScope,
    folderSyncLock,
    resolvedBinderSpecies,
    setExporterError,
    setExporterFeedback,
    setFolderSyncBusy,
    setSyncError,
    setSyncFeedback,
    setSyncNeutral,
    settings,
    syncOperations,
    syncPassphrase,
    onHydrateSnapshotForExport,
    onImportDeltaOperations,
    deviceId,
    snapshot,
  });
  // The restore door's refusal belongs to its own attempt: a file picked for the external importer
  // starts a new one, and a finished external import answers with its own sentence and counts.
  const handleExternalImportAttempted = () => {
    setImportError(null);
    setImportFeedback(null);
  };
  const handleExternalImportCommitted = (summary: PlatformImportApplySummary | null) => {
    setImportError(null);
    setImportFeedback(describeImportApplied(summary));
  };
  // The native roster CSV door in 2A accepts only the app's own Herd Records Spreadsheet. Other
  // programs' CSVs are sent to 2B instead of opening the mapping review here.
  const handleNativeCsvFilePicked = async (file: File | undefined) => {
    if (!file) return;
    handleExternalImportAttempted();
    let isOwnRoster = false;
    try {
      isOwnRoster = isHerdRosterCsvText(await readBlobAsText(file));
    } catch {
      // A file that cannot be read as text is not the app's own roster CSV.
    }
    if (!isOwnRoster) {
      setImportError(
        `"${file.name}" belongs in section 2B below if it is the 15-column starter template or another program's spreadsheet. Import Herd (.CSV) in 2A takes only the 41-column Herd export this app writes in 01 · System Backup. Nothing in your records was changed.`
      );
      return;
    }
    nativeCsvSeedSeqRef.current += 1;
    setNativeCsvSeed({
      key: `native-roster-csv-${nativeCsvSeedSeqRef.current}-${file.name}`,
      file,
    });
    if (typeof document !== 'undefined') {
      if (nativeCsvScrollTimerRef.current !== null) clearTimeout(nativeCsvScrollTimerRef.current);
      nativeCsvScrollTimerRef.current = setTimeout(() => {
        nativeCsvScrollTimerRef.current = null;
        document
          .getElementById('external-platform-importer')
          ?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  };

  const csvImportEnabled = isAppRouteEnabled('csv-importer');
  const platformImporterIds = IMPORTER_MODULE_FLAGS.filter((entry) =>
    isAppRouteEnabled(entry.moduleId)
  ).map((entry) => entry.importerId);
  const importerPanelEnabled = platformImporterIds.length > 0;
  // The scanner stages paper pedigrees into the external importer's review queue, so it needs the
  // queue it feeds as well as its own module.
  const ocrScannerEnabled = isAppRouteEnabled('ocr-parser') && importerPanelEnabled;
  const backupVaultEnabled = isAppRouteEnabled('backup-vault');
  const peerSyncEnabled = isAppRouteEnabled('p2p-sync');
  const cloudSyncEnabled = isAppRouteEnabled('cloud-sync');
  const syncEnabled = peerSyncEnabled || cloudSyncEnabled;
  const exporters = BUILTIN_NON_NATIVE_EXPORTERS.filter((exporter) =>
    isAppRouteEnabled(EXPORTER_MODULE_IDS[exporter.id] ?? 'importExport')
  );
  const exportersEnabled = exporters.length > 0;
  const hubSections = [
    { id: 'all', label: 'All Sections', hint: 'Full unified view' },
    ...(syncEnabled
      ? [{ id: 'sync', label: 'Sync / Multi-Device', hint: 'Workers & family' }]
      : []),
    { id: 'backup', label: '01 · System Backup', hint: 'Files & local backups' },
    { id: 'imports', label: '02 · Imports', hint: 'Native first' },
    ...(exportersEnabled
      ? [{ id: 'exporters', label: '03 · Exporters', hint: 'Open formats' }]
      : []),
  ] as Array<{ id: ImportExportHubSection; label: string; hint: string }>;
  // A deep link or Settings jump can name a section whose module is now hidden: fall back to the
  // unified view rather than rendering an empty workspace.
  const activeSection: ImportExportHubSection = hubSections.some((tab) => tab.id === sectionView)
    ? sectionView
    : 'all';

  const showSyncSection = syncEnabled && (activeSection === 'all' || activeSection === 'sync');
  const showBackupSection = activeSection === 'all' || activeSection === 'backup';
  const showImportsSection = activeSection === 'all' || activeSection === 'imports';
  const showExportersSection =
    exportersEnabled && (activeSection === 'all' || activeSection === 'exporters');

  return (
    <div className="import-export-screen space-y-6">
      <HubHeader
        {...{
          allPhotos,
          backupStatus,
          backupVaultEnabled,
          hubSections,
          opfsSupported,
          opfsVaultBackups,
          rollingBackups,
          sectionView,
          setSectionView,
          totalStoredPhotoBytes,
          totalVaultEntries,
          coldStoreAnimalCount: coldStoreBundles.reduce((acc, b) => acc + b.animalCount, 0),
          coldStorePhotoCount: coldStoreBundles.reduce((acc, b) => acc + b.photoCount, 0),
          engineName,
          onOpenReports,
          onOpenSettings,
          snapshot,
        }}
      />
      <div ref={restoreResultRef}>
        <RestoreResultCard lines={restoreResultLines} />
      </div>
      {!excludeSampleDataFromBackups && (
        <SampleDataNudges
          snapshot={snapshot}
          variant="export"
          onRemoveSampleAnimals={onRemoveAllSampleData}
        />
      )}
      {new URLSearchParams(window.location.search).get('devHarness') === '1' && (
        <Suspense fallback={null}>
          <SyncConflictHarnessPanel snapshot={snapshot} />
        </Suspense>
      )}
      {/* One panel region: the section tabs above control it, whichever section (or all of them)
          it holds, and it is named by the tab that is selected. */}
      <div
        ref={sectionPanelRef}
        id="hub-sections-panel"
        role="tabpanel"
        aria-labelledby={`hub-tab-${activeSection}`}
        tabIndex={-1}
        className="space-y-6 scroll-mt-4"
      >
      {/* =================================================================== */}
      <HubSyncPanel
        {...{
          BULK_RESOLVE_LOCK_KEY,
          baseId,
          cloudSyncBusy,
          cloudSyncEnabled,
          cloudSyncState,
          conflictRowLock,
          cryptoSupported,
          deltaImportRef,
          deltaShareLock,
          deltaUploadLock,
          dirPickerSupported,
          dismissSyncConflict,
          encryptOutgoingSync,
          folderSyncBusy,
          folderSyncLock,
          handleDeltaFilesUpload,
          handleDirectorySync,
          nativeShareSupported,
          onConnectCloudSyncToken,
          onDisconnectCloudSync,
          onDismissCloudCircuitBreakerWarning,
          onResetAndRetryCloudSync,
          onRunManualCloudSyncNow,
          onStartCloudSyncPkce,
          onUpdateCloudSyncSettings,
          peerSyncEnabled,
          resolveSyncConflict,
          setEncryptOutgoingSync,
          setShowSyncPassphrase,
          setSyncError,
          setSyncFeedback,
          setSyncPassphrase,
          showSyncPassphrase,
          showSyncSection,
          storageStatus,
          syncConflictsProp,
          syncError,
          syncFeedback,
          syncNeutral,
          syncOperations,
          syncPassphrase,
          unresolvedConflicts,
          webShareSupported,
          deviceCapability,
          deviceId,
          onBuildLocalDeltaJson,
        }}
      />
      {/* =================================================================== */}
      <HubBackupPanel
        {...{
          activeDeviceTier,
          allPhotos,
          archiveExportLock,
          coldStoreBundles,
          backupError,
          backupExportPassphrase,
          backupFeedback,
          backupStatus,
          backupSyncStatus,
          backupVaultEnabled,
          baseId,
          cryptoSupported,
          encryptBackupExport,
          excludeSampleDataFromBackups,
          binderExportEnabled: binderExportEnabled && includeBindersInBackup,
          includeBindersInBackup,
          setIncludeBindersInBackup,
          handleDownloadRecordsCsv,
          handleDownloadCompleteZip,
          handleDownloadDatabaseOnlyBackup,
          handleDownloadPhotosOnlyZip,
          handleDownloadSqlite,
          handleDownloadTimestampedFullBackup,
          heavyZipGate,
          isSqliteUnavailable,
          onConnectBackupSync,
          onCreateVerifiedPreUpgradeBackup,
          onDeleteOpfsVaultBackup,
          onDisconnectBackupSync,
          onDismissPruneWarning,
          onReauthorizeBackupSync,
          onRestoreOpfsVaultBackup,
          onRestoreRollingBackup,
          onSaveManualOpfsVaultBackup,
          onSyncVaultToSyncNow,
          opfsSupported,
          opfsVaultBackups,
          pendingHeavyZipExport,
          preUpgradeBackupLock,
          preUpgradeFeedback,
          pruneSyncWarning,
          rollingBackups,
          setBackupExportPassphrase,
          setEncryptBackupExport,
          setExcludeSampleDataFromBackups,
          setPendingHeavyZipExport,
          setPreUpgradeFeedback,
          setShowColdStoreModal,
          setShowBackupExportPassphrase,
          showBackupExportPassphrase,
          showBackupSection,
          showDevPreviewDownloadNote,
          sqliteExportLock,
          zipExportBusy,
          onDeleteRollingBackup,
          onDownloadOpfsVaultBackup,
          snapshot,
          activeSpeciesName,
          onDeleteTidyTasks: deleteTasks ?? deleteCalendarTasks,
          onSaveTidyTask: saveTask,
          onUpdateTidySettings: onUpdateSettings,
        }}
      />
      {/* =================================================================== */}
      <HubImportsPanel
        {...{
          activeDeviceTier,
          activeTierPolicy,
          baseId,
          csvImportEnabled,
          nativeCsvSeed,
          onNativeCsvFilePicked: handleNativeCsvFilePicked,
          handleBackupArchiveUpload,
          handleConfirmPendingRestore,
          handleDecryptAndInspectBackup,
          handleSqliteUpload,
          importError,
          importFeedback,
          importerPanelEnabled,
          isSqliteUnavailable,
          mergeFileRef,
          ocrScannerEnabled,
          pendingLargeRestore,
          pendingRestoreInspection,
          pendingRestorePassphrasePrompt,
          platformImporterIds,
          replaceFileRef,
          restoreCommitLock,
          restoreInspectBusy,
          setPendingLargeRestore,
          setPendingRestoreInspection,
          setPendingRestorePassphrasePrompt,
          setStagedOcrPreview,
          showImportsSection,
          sqliteFileRef,
          stagedOcrPreview,
          activeSpeciesName,
          deviceCapability,
          onApplyPlatformImport,
          onRollbackImportBatch,
          onExternalImportAttempted: handleExternalImportAttempted,
          onExternalImportCommitted: handleExternalImportCommitted,
          snapshot,
          onOpenCalendarImport: () => setShowCalendarImport(true),
          onOpenBackupSection: () => {
            setSectionView('backup');
            sectionPanelRef.current?.scrollIntoView?.({ block: 'start' });
          },
        }}
      />
      {/* =================================================================== */}
      {/* SECTION 03 — EXPORTERS (EXTENSIBLE NON-NATIVE FORMATS)             */}
      {/* =================================================================== */}
      {showExportersSection && (
        <ExportersSection
          baseId={baseId}
          snapshot={snapshot}
          exporterSpeciesScope={exporterSpeciesScope}
          setExporterSpeciesScope={setExporterSpeciesScope}
          exporterGenerations={exporterGenerations}
          setExporterGenerations={setExporterGenerations}
          binderIncludeArchived={binderIncludeArchived}
          setBinderIncludeArchived={setBinderIncludeArchived}
          exporterError={exporterError}
          exporterFeedback={exporterFeedback}
          exporters={exporters}
          exporterActionLock={exporterActionLock}
          scopedExporterAnimals={scopedExporterAnimals}
          exporterAnimalId={exporterAnimalId}
          setExporterAnimalId={setExporterAnimalId}
          resolvedBinderSpecies={resolvedBinderSpecies}
          handleRunExporter={handleRunExporter}
        />
      )}
      </div>

      {/* Cold store Management Modal */}
      <ColdStoreModal
        isOpen={showColdStoreModal}
        opfsSupported={opfsSupported}
        coldBundles={coldStoreBundles}
        autoOffloadEnabled={Boolean(settings.autoOffloadRetiredToOpfs)}
        onToggleAutoOffload={(enabled) =>
          onUpdateSettings({ autoOffloadRetiredToOpfs: enabled }, { silent: true })
        }
        onRestoreArchive={async (coldKey, opts) => {
          if (onRestoreColdStoreBundle) {
            await onRestoreColdStoreBundle(coldKey, opts);
          }
        }}
        onDownloadArchive={async (coldKey) => {
          if (onDownloadColdStoreBundle) {
            await onDownloadColdStoreBundle(coldKey);
          }
        }}
        onDeleteArchive={async (coldKey) => {
          if (onDeleteColdStoreBundle) {
            await onDeleteColdStoreBundle(coldKey);
          }
        }}
        onPeekArchive={async (coldKey) => {
          const { loadOpfsColdBundle } = await import('../app/ports/opfsStorage');
          const loaded = await loadOpfsColdBundle(coldKey, settings);
          return loaded?.unpacked ?? null;
        }}
        onClose={() => setShowColdStoreModal(false)}
      />

      {/* Calendar review: it writes only the rows the keeper confirmed, through the store's cascade. */}
      <CalendarImportModal
        open={showCalendarImport}
        onClose={() => setShowCalendarImport(false)}
        speciesProfiles={snapshot.speciesProfiles}
        animals={snapshot.animals}
        settings={normalizeCalendarImportSettings(snapshot.settings.calendarImport)}
        onCreateBreedings={createCalendarBreedings}
        tasks={snapshot.tasks}
        breedings={snapshot.breedings}
        onDeleteTask={deleteCalendarTask}
        onDeleteTasks={deleteCalendarTasks}
      />
    </div>
  );
}
