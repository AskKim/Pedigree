/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The system-backup section — the backup card, optional encryption, the redundant full-system ZIP backups and the OPFS vault card.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Section extracted verbatim from `ImportExportHubScreen.tsx` on 2026-12-02 (IMP-572). The screen
 * owns every handler, lock and piece of state; this module renders the same element tree in the
 * same order and keeps the same guards and formatting.
 */
import { CLASSES } from './hubClasses';
import { Archive, Database, Download, Eye, EyeOff, FileSpreadsheet, Images, Info, Loader2, Lock, ShieldCheck } from 'lucide-react';

import type { BackupStatusEvaluation } from '../../domain/backupStatus';
import {
  ColdStoreIndexEntry,
  VaultBackupMetadata,
} from '../../domain/backupVault';
import { AnimalPhoto, todayDateIso, type WorkspaceSettings, type WorkspaceSnapshot, type WorkspaceTask } from '../../domain/models';
import { TidyPanel } from './TidyPanel';
import { BackupSyncStatus } from '../../app/ports/localSyncChannels';
import type { OpfsPruneSyncWarning } from '../../app/ports/opfsStorage';
import { RollingBackupMeta } from '../../app/ports/storageProtection';
import { UnifiedBackupVaultPanel } from '../UnifiedBackupVaultPanel';
import { SaveFailureNotice } from '../SaveFailureNotice';
import { HUB_MUTED_TEXT_CLASS, HUB_SAGE_ICON_CLASS, HUB_SHRINK_ICON_CLASS } from './HubHeader';
import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import type { useAsyncSubmitLock } from '@utils/useAsyncSubmitLock';
import type { DeviceCapabilityTierNumber, HeavyZipExportGate } from '@engine/primitives/deviceCapabilityProfile';

const HUB_CLASS_1 =
  `${CLASSES.H} border ${CLASSES.g} ${CLASSES.v} ${CLASSES.Q} ${CLASSES.p} gap-1.5`;
const HUB_CLASS_4 =
  CLASSES.b;

interface HubBackupPanelProps {
  activeDeviceTier: DeviceCapabilityTierNumber;
  allPhotos: AnimalPhoto[];
  archiveExportLock: ReturnType<typeof useAsyncSubmitLock>;
  coldStoreBundles: ColdStoreIndexEntry[];
  backupError: string | null;
  backupExportPassphrase: string;
  backupFeedback: string | null;
  backupStatus: BackupStatusEvaluation | null;
  backupSyncStatus: BackupSyncStatus | null;
  backupVaultEnabled: boolean;
  /** False when `binder-export` is hidden, so the complete archive button cannot promise binders. */
  binderExportEnabled: boolean;
  /** The keeper's per-backup binder choice; unchecking skips the slow pages (batch 11). */
  includeBindersInBackup: boolean;
  setIncludeBindersInBackup: Dispatch<SetStateAction<boolean>>;
  baseId: string;
  cryptoSupported: boolean;
  encryptBackupExport: boolean;
  excludeSampleDataFromBackups: boolean;
  handleDownloadCompleteZip: (skipCaution?: boolean) => Promise<void>;
  handleDownloadDatabaseOnlyBackup: () => Promise<void>;
  handleDownloadRecordsCsv: () => Promise<void>;
  handleDownloadPhotosOnlyZip: (skipCaution?: boolean) => Promise<void>;
  handleDownloadSqlite: () => Promise<void>;
  handleDownloadTimestampedFullBackup: () => Promise<void>;
  heavyZipGate: HeavyZipExportGate;
  isSqliteUnavailable: boolean;
  onConnectBackupSync: (() => Promise<unknown>) | undefined;
  onCreateVerifiedPreUpgradeBackup: () => Promise<{ verified: boolean; fileName: string; checksumSha256: string; } | null>;
  onDeleteOpfsVaultBackup: (key: string) => Promise<void>;
  onDisconnectBackupSync: (() => Promise<unknown>) | undefined;
  onDismissPruneWarning: (() => void) | undefined;
  onReauthorizeBackupSync: (() => Promise<unknown>) | undefined;
  onRestoreOpfsVaultBackup: (key: string) => Promise<void>;
  onRestoreRollingBackup: (key: string) => Promise<void>;
  onSaveManualOpfsVaultBackup: (note?: string | undefined) => void | Promise<unknown>;
  onSyncVaultToSyncNow: (() => Promise<unknown>) | undefined;
  opfsSupported: boolean;
  opfsVaultBackups: VaultBackupMetadata[];
  pendingHeavyZipExport: "complete" | "photos" | null;
  preUpgradeBackupLock: ReturnType<typeof useAsyncSubmitLock>;
  preUpgradeFeedback: string | null;
  pruneSyncWarning: OpfsPruneSyncWarning | null;
  rollingBackups: RollingBackupMeta[];
  setBackupExportPassphrase: Dispatch<SetStateAction<string>>;
  setEncryptBackupExport: Dispatch<SetStateAction<boolean>>;
  setExcludeSampleDataFromBackups: Dispatch<SetStateAction<boolean>>;
  setPendingHeavyZipExport: Dispatch<SetStateAction<"complete" | "photos" | null>>;
  setPreUpgradeFeedback: Dispatch<SetStateAction<string | null>>;
  setShowColdStoreModal: Dispatch<SetStateAction<boolean>>;
  setShowBackupExportPassphrase: Dispatch<SetStateAction<boolean>>;
  showBackupExportPassphrase: boolean;
  showBackupSection: boolean;
  /** True only while the admin module is on, so this dev-preview note leaves the app with admin. */
  showDevPreviewDownloadNote: boolean;
  sqliteExportLock: ReturnType<typeof useAsyncSubmitLock>;
  zipExportBusy: "complete" | "json" | "json-light" | "photos" | "csv" | null;
  onDeleteRollingBackup?: (key: string) => Promise<void>;
  onDownloadOpfsVaultBackup?: (key: string) => Promise<void>;
  snapshot?: WorkspaceSnapshot;
  activeSpeciesName?: string;
  onDeleteTidyTasks?: ((taskIds: string[]) => Promise<boolean | void> | void) | undefined;
  onSaveTidyTask?:
    | ((
        draft: Omit<WorkspaceTask, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
      ) => Promise<boolean> | void)
    | undefined;
  onUpdateTidySettings?: ((patch: Partial<WorkspaceSettings>) => Promise<boolean> | void) | undefined;
}

export function HubBackupPanel({
  onDeleteRollingBackup,
  onDownloadOpfsVaultBackup,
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
  binderExportEnabled,
  includeBindersInBackup,
  setIncludeBindersInBackup,
  baseId,
  cryptoSupported,
  encryptBackupExport,
  excludeSampleDataFromBackups,
  handleDownloadCompleteZip,
  handleDownloadDatabaseOnlyBackup,
  handleDownloadRecordsCsv,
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
  snapshot,
  activeSpeciesName,
  onDeleteTidyTasks,
  onSaveTidyTask,
  onUpdateTidySettings,
}: HubBackupPanelProps) {
  // Cold-store bundles hold photos the active workspace no longer carries, so the folder archive
  // counts them and stays available while only cold-store photos exist.
  const coldStorePhotoCount = coldStoreBundles.reduce((acc, b) => acc + (b.photoCount || 0), 0);
  const totalArchivePhotos = allPhotos.length + coldStorePhotoCount;
  const backupErrorRef = useRef<HTMLDivElement | null>(null);
  const completeBackupRef = useRef<HTMLButtonElement | null>(null);
  const backupFeedbackRef = useRef<HTMLDivElement | null>(null);
  // The ZIP buttons sit far below the start of the backup card; bring a new error or saved
  // confirmation into view so a phone keeper sees it beside the button pressed.
  useEffect(() => {
    if (!backupError) return;
    backupErrorRef.current?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
  }, [backupError]);
  useEffect(() => {
    if (!backupFeedback || backupError) return;
    backupFeedbackRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [backupFeedback, backupError]);
  return (
    <>
{/* SECTION 01 — SYSTEM BACKUP                                          */}
{/* =================================================================== */}
{showBackupSection && (
  <section
    id="hub-section-backup"
    aria-labelledby={`${baseId}-backup-heading`}
    className={`bg-[var(--workspace-surface)] ${CLASSES.a} rounded-2xl p-5 sm:p-6 space-y-5`}
  >
    <div className={`${CLASSES.L} gap-3 border-b border-[var(--workspace-border)] pb-4`}>
      <div className="space-y-1">
        <div className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--workspace-sage)]">
          Section 01 · Redundant Disaster Protection
        </div>
        <h2 id={`${baseId}-backup-heading`} className="font-display text-xl sm:text-2xl font-semibold">
          System Backup
        </h2>
        <p className={HUB_CLASS_4}>
          Download backup files (.ZIP, .JSON, or raw .SQLITE) and manage redundant local Backup Copies
          across this browser and connected backup folders. Backup files in .JSON, .ZIP, or raw
          .SQLITE can be restored. For the whole workspace or a full copy, use Complete Backup (.ZIP) or
          Timestamped Full Backup (.JSON). Herd (.CSV) is the herd roster for a spreadsheet: it is
          not a backup and cannot be restored. In the Herd (.CSV) file, Tattoo_ID is the Ear Number
          for rabbits; the column names stay the same so saved spreadsheets keep working.
        </p>
        <p className={HUB_CLASS_4}>
          Species Memo Pad notes are automatically included whenever you create a backup in .ZIP,
          .JSON, and .SQLITE formats. Because per-species scratch pads are specific to this app, most
          other pedigree or livestock apps will not import or display these notes if you load a
          backup into another program.
        </p>
      </div>
      <ShieldCheck className={`w-5 h-5 ${CLASSES.n}`} aria-hidden="true" />
    </div>

    {showDevPreviewDownloadNote && (
      <div
        role="note"
        className={`flex items-start gap-2 p-3 ${CLASSES.m} border ${CLASSES.f} text-[var(--workspace-muted)]`}
      >
        <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[var(--workspace-sage)]" aria-hidden="true" />
        <span>
          Downloads can fail inside the dev preview frame. If no file arrives, open the app in a
          real browser tab.
        </span>
      </div>
    )}

    {backupStatus && (
      <div
        className={`p-3.5 rounded-xl border text-base space-y-1 ${
          backupStatus.level === 'up_to_date'
            ? 'bg-[var(--workspace-sage-tint)] border-[var(--workspace-sage)]'
            : 'bg-[var(--workspace-terracotta-tint)] border-[var(--workspace-terracotta)]'
        }`}
      >
        <div className={`${CLASSES.s} ${CLASSES.h}`}>
          <span>{backupStatus.headline}</span>
          {backupStatus.lastExportRelative && (
            <span className={`font-mono ${CLASSES.b}`}>
              {backupStatus.lastExportRelative}
            </span>
          )}
        </div>
        <p className={HUB_MUTED_TEXT_CLASS}>{backupStatus.detailOnHub}</p>
        <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 text-base ${CLASSES.I} pt-0.5`}>
          <span>Last backup: {backupStatus.lastExportLabel}</span>
          <span>Latest change: {backupStatus.latestChangeLabel}</span>
        </div>
      </div>
    )}

    {backupError && (
      <div
        ref={backupErrorRef}
        role="alert"
        className={`p-3 rounded-xl ${CLASSES.c} ${CLASSES.x} font-medium`}
      >
        {backupError}
      </div>
    )}

    <SaveFailureNotice scope="backup" />

    {/* Optional Backup Encryption Toggle & Passphrase */}
    {cryptoSupported && (
      <div className={`p-3.5 ${CLASSES.m} ${CLASSES.a} space-y-2 text-base`}>
        <div className={CLASSES.s}>
          <label
            htmlFor={`${baseId}-backup-encrypt-toggle`}
            className={`flex flex-wrap items-center gap-2 ${CLASSES.R} cursor-pointer`}
          >
            <input
              id={`${baseId}-backup-encrypt-toggle`}
              type="checkbox"
              checked={encryptBackupExport}
              onChange={(e) => setEncryptBackupExport(e.target.checked)}
              className={`shrink-0 ${CLASSES.t}`}
            />
            <Lock className="w-3.5 h-3.5 text-[var(--workspace-sage)]" aria-hidden="true" />
            <span>Protect exported backups with a passphrase</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[var(--workspace-terracotta-tint)] text-[var(--workspace-terracotta)] border border-[var(--workspace-terracotta)]/50">
              Not needed for most keepers
            </span>
          </label>
          <span className={CLASSES.b}>
            Uses a passphrase only you know
          </span>
        </div>
        {encryptBackupExport && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <label htmlFor={`${baseId}-backup-passphrase`} className="sr-only">
                Backup Encryption Passphrase
              </label>
              <input
                id={`${baseId}-backup-passphrase`}
                type={showBackupExportPassphrase ? 'text' : 'password'}
                value={backupExportPassphrase}
                onChange={(e) => setBackupExportPassphrase(e.target.value)}
                placeholder="Passphrase (min 8 chars)"
                autoComplete="new-password"
                className={`flex-1 min-w-0 min-h-[44px] px-3 py-1.5 ${CLASSES.A} border ${CLASSES.f}`}
              />
              <button
                type="button"
                onClick={() => setShowBackupExportPassphrase((v) => !v)}
                aria-label={
                  showBackupExportPassphrase
                    ? 'Hide backup passphrase'
                    : 'Show backup passphrase'
                }
                className={`min-h-[44px] min-w-[44px] px-2.5 rounded-lg border ${CLASSES.d} ${CLASSES.y} justify-center`}
              >
                {showBackupExportPassphrase ? (
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
            <p className={HUB_MUTED_TEXT_CLASS}>
              Write this passphrase down. It stays in memory only while this screen is open, and
              it is never written into a backup file. The passphrase protects the .ZIP and .JSON
              backup downloads only. Raw .SQLITE, CSV, and pre-upgrade downloads are never
              encrypted. Leave unchecked for unencrypted exports.
            </p>
          </div>
        )}
      </div>
    )}

    {/* Downloadable Redundant Full-System Backups */}
    <div className="space-y-3">
      <div className="space-y-2">
        <div className={`${CLASSES.o} text-[var(--workspace-muted)]`}>
          Downloadable Backups
        </div>
        <p
          id={`${baseId}-download-destination`}
          className={HUB_MUTED_TEXT_CLASS}
        >
          Each file goes to your browser&apos;s Downloads folder. On a phone, open Files → Downloads
          to find it. Copy the file to another device or drive for a copy off this phone.
        </p>
        <label
          htmlFor={`${baseId}-backup-exclude-sample`}
          className={`flex items-start gap-2 pt-1 text-base ${CLASSES.R} cursor-pointer`}
        >
          <input
            id={`${baseId}-backup-exclude-sample`}
            type="checkbox"
            checked={excludeSampleDataFromBackups}
            onChange={(e) => setExcludeSampleDataFromBackups(e.target.checked)}
            className={`mt-0.5 shrink-0 ${CLASSES.t}`}
          />
          <span>
            Leave sample animals and sample data out of backups
            <span className="block text-base font-normal text-[var(--workspace-muted)]">
              Applies to .JSON, .ZIP and .CSV downloads. Sample animals and any animal with a
              sample parent are left out. Raw .SQLITE keeps the full database.
            </span>
          </span>
        </label>
        <label
          htmlFor={`${baseId}-backup-include-binders`}
          className="flex items-start gap-2 pt-1 text-base font-medium text-[var(--workspace-ink)] cursor-pointer"
        >
          <input
            id={`${baseId}-backup-include-binders`}
            type="checkbox"
            checked={includeBindersInBackup}
            onChange={(e) => setIncludeBindersInBackup(e.target.checked)}
            className="mt-0.5 shrink-0 rounded border-[var(--workspace-border)] accent-[var(--workspace-sage)]"
          />
          <span>
            Include printable Binder pages in the complete backup
            <span className="block text-base font-normal text-[var(--workspace-muted)]">
              A readable page per animal in the .ZIP. On a big herd this is the slow,
              heavy part — uncheck for a faster backup; records and photos stay.
            </span>
          </span>
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        <button
          ref={completeBackupRef}
          type="button"
          disabled={zipExportBusy !== null || archiveExportLock.isSubmitting}
          aria-busy={zipExportBusy === 'complete'}
          onClick={() =>
            void handleDownloadCompleteZip().finally(() =>
              completeBackupRef.current?.focus({ preventScroll: true })
            )
          }
          title={
            binderExportEnabled
              ? 'Database JSON, records CSV, animal photos, and Binder .HTM per species'
              : 'Database JSON, records CSV, and animal photos'
          }
          className="sticky bottom-20 md:static z-(--z-sticky) self-start min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-base font-semibold shadow-md disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
        >
          <Archive className={HUB_SHRINK_ICON_CLASS} aria-hidden="true" />
          <span>
            {zipExportBusy === 'complete'
              ? 'Building Backup (.ZIP)...'
              : binderExportEnabled
              ? 'Complete Backup + Binders (.ZIP)'
              : 'Complete Backup (.ZIP)'}
          </span>
        </button>

        <button
          type="button"
          disabled={zipExportBusy !== null || archiveExportLock.isSubmitting}
          aria-busy={zipExportBusy === 'json'}
          onClick={() => void handleDownloadTimestampedFullBackup()}
          className={`${CLASSES.H} border ${CLASSES.g} ${CLASSES.o} ${CLASSES.Q} ${CLASSES.p} gap-1.5`}
        >
          <Download className={HUB_SAGE_ICON_CLASS} aria-hidden="true" />
          <span>
            {zipExportBusy === 'json'
              ? 'Preparing Backup (.JSON)...'
              : 'Timestamped Full Backup (.JSON)'}
          </span>
        </button>

        <button
          type="button"
          disabled={zipExportBusy !== null || archiveExportLock.isSubmitting}
          aria-busy={zipExportBusy === 'json-light'}
          onClick={() => void handleDownloadDatabaseOnlyBackup()}
          title="Saves all herd, pedigree, breeding, and care logs as compact .JSON without loading full-resolution photos into memory"
          className={HUB_CLASS_1}
        >
          <Database className={HUB_SAGE_ICON_CLASS} aria-hidden="true" />
          <span>
            {zipExportBusy === 'json-light'
              ? 'Preparing Records (.JSON)...'
              : 'Database Only (.JSON, Skip Photos)'}
          </span>
        </button>

        <button
          type="button"
          disabled={zipExportBusy !== null || archiveExportLock.isSubmitting}
          aria-busy={zipExportBusy === 'csv'}
          onClick={() => void handleDownloadRecordsCsv()}
          title="The herd roster as a UTF-8 CSV for Excel, Sheets or LibreOffice — readable anywhere, not restorable; restore from .JSON or .ZIP"
          className={HUB_CLASS_1}
        >
          <FileSpreadsheet className={HUB_SAGE_ICON_CLASS} aria-hidden="true" />
          <span>
            {zipExportBusy === 'csv'
              ? 'Preparing Herd (.CSV)...'
              : 'Herd (.CSV)'}
          </span>
        </button>

        <button
          type="button"
          disabled={
            totalArchivePhotos === 0 ||
            zipExportBusy !== null ||
            archiveExportLock.isSubmitting
          }
          aria-busy={zipExportBusy === 'photos'}
          onClick={() => void handleDownloadPhotosOnlyZip()}
          title={
            totalArchivePhotos === 0
              ? 'Add photos to any animal first to download a photos folder backup'
              : 'Download all animal images, including offloaded photos, organized into species & animal folders (.ZIP)'
          }
          className={`${CLASSES.H} border ${CLASSES.g} text-base ${CLASSES.B} disabled:opacity-45 disabled:cursor-not-allowed ${CLASSES.p} gap-1.5`}
        >
          <Images className={HUB_SAGE_ICON_CLASS} aria-hidden="true" />
          <span>
            {zipExportBusy === 'photos'
              ? 'Packaging Photos (.ZIP)...'
              : `Photos Folder Backup (${totalArchivePhotos}) (.ZIP)`}
          </span>
        </button>

        <button
          type="button"
          disabled={isSqliteUnavailable || sqliteExportLock.isSubmitting}
          aria-busy={sqliteExportLock.isSubmitting}
          aria-describedby={isSqliteUnavailable ? `${baseId}-sqlite-reason` : undefined}
          onClick={() => void handleDownloadSqlite()}
          className={`${CLASSES.H} border ${CLASSES.f} font-medium ${CLASSES.p} gap-1.5 ${
            isSqliteUnavailable
              ? 'bg-[var(--workspace-canvas)] text-[var(--workspace-muted)] opacity-55 cursor-not-allowed'
              : 'bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] disabled:opacity-60'
          }`}
        >
          {sqliteExportLock.isSubmitting ? (
            <Loader2 className="w-4 h-4 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <Download className={HUB_SHRINK_ICON_CLASS} aria-hidden="true" />
          )}
          <span>
            {sqliteExportLock.isSubmitting ? 'Preparing Database...' : 'Download Database'}
          </span>
        </button>

        {onCreateVerifiedPreUpgradeBackup && (
          <button
            type="button"
            disabled={preUpgradeBackupLock.isSubmitting}
            onClick={() =>
              void preUpgradeBackupLock.runLocked(async () => {
                setPreUpgradeFeedback(null);
                const res = await onCreateVerifiedPreUpgradeBackup();
                if (res?.verified) {
                  setPreUpgradeFeedback(
                    `Verified Pre-Upgrade Backup saved (${res.fileName}, SHA-256 ${res.checksumSha256.slice(
                      0,
                      12
                    )}...).`
                  );
                } else {
                  setPreUpgradeFeedback(
                    'Pre-upgrade backup verification failed — inspect Diagnostics in Settings.'
                  );
                }
              })
            }
            className={`${CLASSES.H} border ${CLASSES.g} hover:bg-[var(--workspace-subtle)] ${CLASSES.v} ${CLASSES.p} gap-1.5 disabled:opacity-60`}
          >
            <ShieldCheck className={HUB_SAGE_ICON_CLASS} aria-hidden="true" />
            <span>
              {preUpgradeBackupLock.isSubmitting
                ? 'Verifying Backup...'
                : 'Verified Pre-Upgrade Backup'}
            </span>
          </button>
        )}
      </div>

      {backupFeedback && !backupError && (
        <div
          ref={backupFeedbackRef}
          role="status"
          aria-live="polite"
          className={`p-3 rounded-xl ${CLASSES.k} text-base`}
        >
          {backupFeedback}
        </div>
      )}

      <p className={HUB_MUTED_TEXT_CLASS}>
        Full .JSON and Complete .ZIP keep photos and archived records. Database Only keeps the
        records without photos.
      </p>

      {snapshot && (
        <TidyPanel
          snapshot={snapshot}
          activeSpeciesName={
            activeSpeciesName || snapshot.settings.defaultSpecies || snapshot.speciesProfiles[0]?.name || 'Rabbit'
          }
          todayIso={todayDateIso()}
          onDeleteTasks={onDeleteTidyTasks}
          onSaveTask={onSaveTidyTask}
          onUpdateSettings={onUpdateTidySettings}
        />
      )}

      {preUpgradeFeedback && (
        <p
          role="status"
          className={`text-base text-[var(--workspace-sage)] ${CLASSES.k} rounded-xl px-3 py-2 font-medium`}
        >
          {preUpgradeFeedback}
        </p>
      )}

      {pendingHeavyZipExport && (
        <div
          role="alert"
          className={`p-3.5 rounded-xl ${CLASSES.c} text-base space-y-2`}
        >
          <div className={CLASSES.h}>{heavyZipGate.title}</div>
          <p className={`${CLASSES.x} leading-relaxed`}>
            {heavyZipGate.body}
          </p>
          <p className={`text-base ${CLASSES.N}`}>
            {heavyZipGate.advice}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              disabled={zipExportBusy !== null || archiveExportLock.isSubmitting}
              onClick={() => {
                const kind = pendingHeavyZipExport;
                setPendingHeavyZipExport(null);
                if (kind === 'complete') {
                  void handleDownloadCompleteZip(true);
                } else {
                  void handleDownloadPhotosOnlyZip(true);
                }
              }}
              className={`${CLASSES.J} bg-[var(--workspace-terracotta-button)] text-white text-base ${CLASSES.S}`}
            >
              Try .ZIP Export Anyway
            </button>
            <button
              type="button"
              disabled={zipExportBusy !== null || archiveExportLock.isSubmitting}
              onClick={() => {
                setPendingHeavyZipExport(null);
                void handleDownloadDatabaseOnlyBackup();
              }}
              className={`${CLASSES.J} ${CLASSES.r} text-base ${CLASSES.S}`}
            >
              Database Only (.JSON, Skip Photos)
            </button>
            <button
              type="button"
              disabled={zipExportBusy !== null || archiveExportLock.isSubmitting}
              onClick={() => {
                setPendingHeavyZipExport(null);
                void handleDownloadTimestampedFullBackup();
              }}
              className={`${CLASSES.J} border ${CLASSES.d} text-base ${CLASSES.S}`}
            >
              Full .JSON Backup (With Photos)
            </button>
            <button
              type="button"
              onClick={() => setPendingHeavyZipExport(null)}
              className={`${CLASSES.J} border ${CLASSES.d} text-base`}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {isSqliteUnavailable && (
        <p id={`${baseId}-sqlite-reason`} className={HUB_MUTED_TEXT_CLASS}>
          Raw <span className="font-mono">.SQLITE</span> export/load is disabled because
          WebAssembly SQLite isn&apos;t available in this browser (your records are safely
          stored in IndexedDB JSON mode). Use <strong>Timestamped Full Backup (.JSON)</strong>{' '}
          instead.
        </p>
      )}
    </div>

    {/* Unified OPFS Backup Vault + IndexedDB Rolling Fallback + Off-App Sync Folder */}
    {backupVaultEnabled && (
    <UnifiedBackupVaultPanel
      opfsSupported={opfsSupported}
      opfsBackups={opfsVaultBackups}
      rollingBackups={rollingBackups}
      coldBundlesCount={coldStoreBundles.length}
      archivedAnimalsCount={coldStoreBundles.reduce(
        (acc, b) => acc + b.animalCount,
        0
      )}
      deviceTier={activeDeviceTier}
      backupSyncStatus={backupSyncStatus}
      pruneSyncWarning={pruneSyncWarning}
      onSaveManualVaultBackup={(note) => onSaveManualOpfsVaultBackup?.(note)}
      onRestoreOpfsBackup={async (key) => {
        if (onRestoreOpfsVaultBackup) await onRestoreOpfsVaultBackup(key);
      }}
      onDownloadOpfsBackup={async (key) => {
        if (onDownloadOpfsVaultBackup) await onDownloadOpfsVaultBackup(key);
      }}
      onDeleteOpfsBackup={async (key) => {
        if (onDeleteOpfsVaultBackup) await onDeleteOpfsVaultBackup(key);
      }}
      onRestoreRollingBackup={onRestoreRollingBackup}
      onDeleteRollingBackup={async (key) => {
        if (onDeleteRollingBackup) await onDeleteRollingBackup(key);
      }}
      onOpenColdStoreModal={() => setShowColdStoreModal(true)}
      onConnectBackupSync={onConnectBackupSync}
      onReauthorizeBackupSync={onReauthorizeBackupSync}
      onDisconnectBackupSync={onDisconnectBackupSync}
      onSyncVaultToSyncNow={onSyncVaultToSyncNow}
      onDismissPruneWarning={onDismissPruneWarning}
      liveSnapshot={snapshot}
    />
    )}
  </section>
)}

    </>
  );
}
