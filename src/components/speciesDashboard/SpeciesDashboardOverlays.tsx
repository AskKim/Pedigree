/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The species hub's own settings panel, and the overlays it opens — the facility board, print preview, species editor and migration dialogs, the show editor and the E-Leg certificate — split out so the screen reads as one page.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * The overlay and settings blocks of `src/components/SpeciesDashboardScreen.tsx`, moved unchanged.
 * Every value the JSX reads arrives in one `deps` object typed from the screen (the same treatment the
 * hub block map gets), so the screen keeps all state, handlers and guard conditions, and no JSX line
 * differs from the block it replaced.
 */

import { FacilityPenBoard } from '../FacilityPenBoard';
import { PrintPreviewModal } from '../PrintPreviewModal';
import { SpeciesEditorModal } from '../SpeciesEditorModal';
import { SpeciesMigrationModal } from '../SpeciesMigrationModal';
import { useState, type Dispatch, type RefObject, type SetStateAction } from 'react';
import type { Animal } from '../../domain/models';
import { countSpeciesRecordBreakdown } from '../../domain/models';
import { formatSpeciesRecordBreakdown } from '../../domain/speciesRecordBreakdown';

import { computeBatchPrintPageCount, type BatchPrintOptions } from '../../domain/batchPrint';
import { generateThermalCageCardHtml, type BinderOptions } from '../../domain/syncAndExports';
import {
  loadThermalLabelPreset,
  resolveThermalPresetOptions,
  saveThermalLabelPreset,
  type ThermalLabelPresetId,
} from '../../domain/syncAndExports/thermalLabelPresets';
import { ThermalLabelPresetChips } from '../herd/ThermalLabelPresetChips';
import type { WorkspaceSnapshot } from '../../domain/models';
import type { SpeciesMigrationOptions } from '../../domain/speciesMigration';
import type { ImportExportHubSection } from '../ImportExportHubScreen';
import type { CalendarImportSettings } from '../../domain/calendarImportSettings';
import type { SpeciesDashboardStoreProps } from '../speciesDashboardStoreProps';
import type { buildFacilityBoardModel } from '../../domain/facilityBoard';
import type { todayDateIso } from '../../domain/models';

/** The cage-card preview held while its print dialog is open. */
type CageCardPrintState = {
  animals: Animal[];
  titleContext: string;
  withQr: boolean;
};

/** The generated cage card document (single card or batch). */
type CageCardPreviewDocument = {
  mode: 'single' | 'batch';
  withQr: boolean;
  title: string;
  filename: string;
  html: string;
};

type DialogRef = RefObject<HTMLDivElement | null>;
type SubmitLock = ReturnType<
  typeof import('@utils/useAsyncSubmitLock').useAsyncSubmitLock
>;

/** Every value the extracted settings section and overlays read from the screen. */
type ELegLightboxState = { imageUrl: string; title: string; subtitle?: string } | null;

export interface SpeciesDashboardOverlayDeps {
  activeData: SpeciesDashboardStoreProps['activeData'];
  animals: SpeciesDashboardStoreProps['activeData']['animals'];
  assignableAnimals: Animal[];
  baseId: string;
  cages: SpeciesDashboardStoreProps['activeData']['cages'];
  facilityBoardModel: ReturnType<typeof buildFacilityBoardModel>;
  feedBatches: SpeciesDashboardStoreProps['activeData']['feedBatches'];
  handlePrintCageCardsForAnimals: (
    targetAnimals: Animal[],
    titleContext: string,
    options?: { qr?: boolean },
  ) => void;
  herdById: SpeciesDashboardStoreProps['activeData']['herdById'];
  highlightedCageId: SpeciesDashboardStoreProps['store']['highlightedCageId'];
  onNavigate: SpeciesDashboardStoreProps['onNavigate'];
  onOpenAnimal: SpeciesDashboardStoreProps['onOpenAnimal'];
  setShowFullFacilityBoard: Dispatch<SetStateAction<boolean>>;
  settings: SpeciesDashboardStoreProps['snapshot']['settings'];
  speciesProfile: SpeciesDashboardStoreProps['activeData']['speciesProfile'];
  store: SpeciesDashboardStoreProps['store'];
  today: ReturnType<typeof todayDateIso>;
  binderFileName: string;
  binderOptions: BinderOptions;
  binderPreviewHtml: string;
  cageBatchPrintOptions: BatchPrintOptions;
  cageCardPreviewDoc: CageCardPreviewDocument | null;
  cageCardPrintState: CageCardPrintState | null;
  calendarImportSettings: CalendarImportSettings;
  canRemoveEmptySpecies: boolean;
  existingSpeciesNames: string[];
  hubDeleteConfirm: 'testing' | 'non-testing' | 'all' | 'remove-species' | null;
  includeSingleCardQr: boolean;
  isPinned: boolean;
  nonTestingCount: number;
  onMigrateAnimalsSpecies: (
    animalIds: string[],
    targetSpecies: string,
    options?: SpeciesMigrationOptions,
  ) => Promise<void>;
  onOpenImportExportHub: ((section?: ImportExportHubSection) => void) | undefined;
  onOpenSettings: () => void;
  openBinder: (() => void) | undefined;
  setBinderOptions: Dispatch<SetStateAction<BinderOptions>>;
  setCageBatchPrintOptions: Dispatch<SetStateAction<BatchPrintOptions>>;
  setCageCardPrintState: Dispatch<SetStateAction<CageCardPrintState | null>>;
  setHubDeleteConfirm: Dispatch<
    SetStateAction<'testing' | 'non-testing' | 'all' | 'remove-species' | null>
  >;
  setIncludeSingleCardQr: Dispatch<SetStateAction<boolean>>;
  setShowBinderPreview: Dispatch<SetStateAction<boolean>>;
  setShowBulkMigrateModal: Dispatch<SetStateAction<boolean>>;
  setShowSpeciesConfigModal: Dispatch<SetStateAction<boolean>>;
  showBinderPreview: boolean;
  showBulkMigrateModal: boolean;
  showFullFacilityBoard: boolean;
  showSpeciesConfigModal: boolean;
  snapshot: WorkspaceSnapshot;
  testingRecordCount: number;
  totalRecordCount: number;
  /** True while the hub shows its empty state, which owns the one "Add sample data" button. */
  hubIsEmpty: boolean;
}
import { ArrowLeftRight, ArrowRightLeft, BookOpen, Download, Pin, Plus, Settings, SlidersHorizontal, Trash2 } from 'lucide-react';
import {
  speciesClaimingCode,
  speciesCodeFor,
  withSpeciesCalendarCode,
} from '../../domain/calendarImportSettings';
import { isAppRouteEnabled } from '@app/ModuleHider';
import { SaveFailureNotice } from '../SaveFailureNotice';

const SHARED_CLASS_1 = 'min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--workspace-border)] text-xs font-medium hover:bg-[var(--workspace-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap';
const SHARED_CLASS_2 = 'min-h-[44px] px-3 py-1.5 rounded-xl border border-[var(--workspace-border)] text-xs font-medium hover:bg-[var(--workspace-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap';
const SHARED_CLASS_3 = 'text-[var(--workspace-muted)] disabled:opacity-55 disabled:pointer-events-none';
const SHARED_CLASS_4 = 'w-3.5 h-3.5 text-[var(--workspace-sage)]';
const SHARED_CLASS_5 = 'flex flex-wrap items-center gap-2';
const SHARED_CLASS_6 = 'text-[11px] text-[var(--workspace-muted)]';

export function SpeciesDashboardSettingsSection({
  deps,
}: {
  deps: SpeciesDashboardOverlayDeps;
}) {
  const {
    activeData,
    animals,
    assignableAnimals,
    baseId,
    binderFileName,
    binderOptions,
    binderPreviewHtml,
    cageBatchPrintOptions,
    cageCardPreviewDoc,
    cageCardPrintState,
    calendarImportSettings,
    cages,
    canRemoveEmptySpecies,
    existingSpeciesNames,
    facilityBoardModel,
    feedBatches,
    handlePrintCageCardsForAnimals,
    herdById,
    highlightedCageId,
    hubDeleteConfirm,
    includeSingleCardQr,
    isPinned,
    nonTestingCount,
    onMigrateAnimalsSpecies,
    onNavigate,
    onOpenAnimal,
    onOpenImportExportHub,
    onOpenSettings,
    openBinder,
    setBinderOptions,
    setCageBatchPrintOptions,
    setCageCardPrintState,
    setHubDeleteConfirm,
    setIncludeSingleCardQr,
    setShowBinderPreview,
    setShowBulkMigrateModal,
    setShowFullFacilityBoard,
    setShowSpeciesConfigModal,
    settings,
    showBinderPreview,
    showBulkMigrateModal,
    showFullFacilityBoard,
    showSpeciesConfigModal,
    snapshot,
    speciesProfile,
    store,
    testingRecordCount,
    today,
    totalRecordCount,
  hubIsEmpty,
  } = deps;
  const testingBreakdown = countSpeciesRecordBreakdown(snapshot, speciesProfile.name, 'testing');
  const nonTestingBreakdown = countSpeciesRecordBreakdown(
    snapshot,
    speciesProfile.name,
    'non-testing'
  );
  const testingBreakdownLabel = formatSpeciesRecordBreakdown(testingBreakdown, speciesProfile.name);
  const nonTestingBreakdownLabel = formatSpeciesRecordBreakdown(
    nonTestingBreakdown,
    speciesProfile.name
  );
  const hasTestingData = testingBreakdown.total > 0;
  const hasNonTestingData = nonTestingBreakdown.total > 0;
  return (
    <section
      aria-label={`${speciesProfile.name} Settings`}
      className="bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className={SHARED_CLASS_5}>
            <h2 className="font-display text-lg font-semibold">
              {speciesProfile.name} Hub Settings
            </h2>
            {testingRecordCount > 0 && (
              <span
                title="This species still holds sample records"
                className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded-md bg-[var(--workspace-sage-tint)] text-[var(--workspace-sage)] border border-[var(--workspace-sage)]/40"
              >
                Sample · {testingRecordCount.toLocaleString()}
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--workspace-muted)] mt-0.5">
            Startup pin, sample data toggles, schedule configuration, and safe per-species
            backups
          </p>
        </div>

        <div className={SHARED_CLASS_5}>
          <button
            type="button"
            onClick={onOpenSettings}
            className={SHARED_CLASS_2}
          >
            <Settings className="w-3.5 h-3.5" aria-hidden="true" />
            Settings
          </button>
          {onOpenImportExportHub && (
            <button
              type="button"
              onClick={() => onOpenImportExportHub('all')}
              className={SHARED_CLASS_2}
            >
              <ArrowLeftRight className={SHARED_CLASS_4} aria-hidden="true" />
              Import/Export
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          aria-pressed={isPinned}
          onClick={() => void store.togglePinSpeciesLanding(speciesProfile.name)}
          className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
            isPinned
              ? 'bg-[var(--workspace-accent-fill)] text-[var(--workspace-accent-on-fill)] border-transparent'
              : 'border-[var(--workspace-border)] text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)]'
          }`}
        >
          <Pin className="w-3.5 h-3.5" aria-hidden="true" />
          {isPinned
            ? `Pinned as Startup Page`
            : `Pin ${speciesProfile.name} as Startup Page`}
        </button>

        <button
          type="button"
          onClick={() => setShowSpeciesConfigModal(true)}
          className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--workspace-border)] text-xs font-medium hover:bg-[var(--workspace-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap text-left"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          Edit {speciesProfile.name} Schedule, Weight Unit &amp; Milestones
        </button>

        <button
          type="button"
          disabled={!hasTestingData}
          onClick={() => setHubDeleteConfirm('testing')}
          title={
            hasTestingData
              ? 'Removes only sample records. Your own records stay.'
              : `Unavailable: ${speciesProfile.name} has no sample records to remove.`
          }
          className={`min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--workspace-border)] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
            hasTestingData
              ? 'text-[var(--workspace-danger)] hover:bg-[var(--workspace-subtle)]'
              : SHARED_CLASS_3
          }`}
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          {hasTestingData
            ? `Remove sample data (${testingBreakdownLabel})`
            : 'Remove sample data (unavailable: no sample records)'}
        </button>

        {!hasTestingData && !hubIsEmpty && (
          // A species with nothing logged yet shows the hub's empty state, which carries the one
          // "Add sample data" button; a second one here would name the same action twice on one screen.
          <button
            type="button"
            onClick={() => store.seedSpeciesSampleData(speciesProfile.name)}
            className={SHARED_CLASS_1}
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Add sample data
          </button>
        )}

        {openBinder && (
          <button
            type="button"
            onClick={openBinder}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold hover:opacity-95 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
            Printable {speciesProfile.name} Binder
          </button>
        )}

        {totalRecordCount > 0 && (
          <button
            type="button"
            onClick={() => store.exportTimestampedSpeciesBackup(speciesProfile.name, 'manual')}
            title={
              isAppRouteEnabled('binder-export')
                ? 'Downloads timestamped .ZIP with species JSON, records CSV, organized photos, and a Printable Binder (.HTM)'
                : 'Downloads timestamped .ZIP with species JSON, records CSV, and organized photos'
            }
            className={SHARED_CLASS_1}
          >
            <Download className={SHARED_CLASS_4} aria-hidden="true" />
            Backup {speciesProfile.name} (
            {isAppRouteEnabled('binder-export') ? '.ZIP + Binder' : '.ZIP'})
          </button>
        )}

        {animals.length > 0 && (
          <button
            type="button"
            onClick={() => setShowBulkMigrateModal(true)}
            className={SHARED_CLASS_1}
          >
            <ArrowRightLeft className={SHARED_CLASS_4} aria-hidden="true" />
            Migrate All {speciesProfile.name} Stock
          </button>
        )}

        <button
          type="button"
          disabled={!hasNonTestingData}
          onClick={() => setHubDeleteConfirm('non-testing')}
          title={
            hasNonTestingData
              ? 'Removes your own and imported records. Sample records stay.'
              : `Unavailable: ${speciesProfile.name} has no records of your own to clear yet.`
          }
          className={`min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--workspace-border)] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
            hasNonTestingData
              ? 'text-[var(--workspace-terracotta)] hover:bg-[var(--workspace-subtle)]'
              : SHARED_CLASS_3
          }`}
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          {hasNonTestingData
            ? `Clear Non-Testing Data (${nonTestingBreakdownLabel})`
            : 'Clear Non-Testing Data (unavailable: no records of your own)'}
        </button>

        {totalRecordCount > 0 ? (
          <button
            type="button"
            onClick={() => setHubDeleteConfirm('all')}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--workspace-border)] text-xs font-semibold text-[var(--workspace-danger)] hover:bg-[var(--workspace-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Delete All {speciesProfile.name} Records ({totalRecordCount})
          </button>
        ) : (
          <button
            type="button"
            disabled={!canRemoveEmptySpecies}
            onClick={() => setHubDeleteConfirm('remove-species')}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--workspace-border)] text-xs font-semibold text-[var(--workspace-danger)] hover:bg-[var(--workspace-subtle)] disabled:opacity-45 disabled:pointer-events-none inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Remove Empty {speciesProfile.name} Species
          </button>
        )}
      </div>

      <p className="text-xs text-[var(--workspace-muted)]">
        {totalRecordCount > 0
          ? `Note: Only empty species can be fully removed. Delete or migrate all ${totalRecordCount} ${speciesProfile.name} record${totalRecordCount === 1 ? '' : 's'} first if you want to remove this species.`
          : existingSpeciesNames.length <= 1
          ? `Note: Only empty species can be fully removed, and at least one species must remain in this app.`
          : `Note: Only empty species can be fully removed. ${speciesProfile.name} currently has 0 records, so you can remove it now (and add it back anytime).`}
      </p>

      {hubDeleteConfirm && (
        <div className="p-4 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-danger)]/60 space-y-3 text-xs">
          <div className="font-semibold text-[var(--workspace-ink)]">
            {hubDeleteConfirm === 'testing'
              ? `Remove ${testingBreakdownLabel} of sample data in ${speciesProfile.name}?`
              : hubDeleteConfirm === 'non-testing'
              ? `Recommend Backing Up Before Clearing Non-Testing Data (${nonTestingBreakdownLabel})`
              : hubDeleteConfirm === 'remove-species'
              ? `Remove empty ${speciesProfile.name} species from your species list?`
              : `Recommend Backing Up Before Deleting All ${totalRecordCount} ${speciesProfile.name} Records`}
          </div>
          <p className="text-[var(--workspace-muted)]">
            {hubDeleteConfirm === 'testing'
              ? `Removes ${testingBreakdownLabel} of sample data only. Real and imported ${speciesProfile.name} animals, breedings, and photos stay intact. This cannot be undone.`
              : hubDeleteConfirm === 'non-testing'
              ? `This removes ${nonTestingBreakdownLabel}. Removes your real/imported ${speciesProfile.name} animals, breedings, tasks, and photos while keeping starter sample data intact. Download a timestamped full backup first so prior daily backups are never overwritten — after that, this cannot be undone.`
              : hubDeleteConfirm === 'remove-species'
              ? `${speciesProfile.name} has 0 records left. Removing it deletes this empty species hub and its schedule settings from your species list. This cannot be undone.`
              : `Download a timestamped full backup first so prior backups are not overwritten if something needs recovery later. After that, this cannot be undone. Other species stay untouched.`}
          </p>
          <div className={SHARED_CLASS_5}>
            {(hubDeleteConfirm === 'all' || hubDeleteConfirm === 'non-testing') && (
              <button
                type="button"
                onClick={() =>
                  store.exportTimestampedSpeciesBackup(
                    speciesProfile.name,
                    hubDeleteConfirm === 'non-testing'
                      ? 'pre-remove-non-testing'
                      : 'pre-remove-species'
                  )
                }
                className="min-h-[44px] px-3.5 py-1.5 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Backup {speciesProfile.name} (.ZIP)
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (hubDeleteConfirm === 'testing') {
                  void store.deleteSpeciesTestingData(speciesProfile.name);
                } else if (hubDeleteConfirm === 'non-testing') {
                  void store.deleteSpeciesNonTestingData(speciesProfile.name);
                } else if (hubDeleteConfirm === 'remove-species') {
                  void store.deleteSpeciesProfile(speciesProfile);
                } else {
                  void store.deleteAllSpeciesRecords(speciesProfile.name);
                }
                setHubDeleteConfirm(null);
              }}
              className="min-h-[44px] px-3.5 py-1.5 rounded-lg bg-[var(--workspace-danger)] text-[var(--workspace-on-danger)] text-xs font-semibold whitespace-nowrap"
            >
              {hubDeleteConfirm === 'testing'
                ? `Confirm Delete ${speciesProfile.name} Sample Data`
                : hubDeleteConfirm === 'non-testing'
                ? `Confirm Clear ${speciesProfile.name} Non-Testing Data`
                : hubDeleteConfirm === 'remove-species'
                ? `Confirm Remove ${speciesProfile.name}`
                : `Confirm Delete All ${speciesProfile.name} Records`}
            </button>
            <button
              type="button"
              autoFocus
              onClick={() => setHubDeleteConfirm(null)}
              className="min-h-[44px] px-3 py-1.5 rounded-lg border border-[var(--workspace-border)] text-xs"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {showSpeciesConfigModal && (
        <SpeciesEditorModal
          initialProfile={speciesProfile}
          existingNames={existingSpeciesNames}
          recordCount={totalRecordCount}
          speciesAnimals={animals}
          onSave={store.saveSpeciesProfile}
          onDelete={store.deleteSpeciesProfile}
          onDownloadTimestampedBackup={(name) =>
            store.exportTimestampedSpeciesBackup(name, 'pre-remove-species')
          }
          initialCalendarCode={
            speciesProfile ? speciesCodeFor(calendarImportSettings, speciesProfile.name) : ''
          }
          calendarCodeOwner={(code, speciesName) =>
            speciesClaimingCode(calendarImportSettings, code, speciesName)
          }
          onSaveCalendarCode={(speciesName, code) => {
            void store.updateSettings(
              {
                calendarImport: withSpeciesCalendarCode(
                  settings.calendarImport,
                  speciesName,
                  code
                ),
              },
              { silent: true }
            );
          }}
          onClose={() => setShowSpeciesConfigModal(false)}
        />
      )}

      {showBulkMigrateModal && (
        <SpeciesMigrationModal
          snapshot={snapshot}
          sourceSpecies={speciesProfile.name}
          directAnimalIds={animals.map((a) => a.id)}
          mode="bulk-all"
          onConfirmMigrate={onMigrateAnimalsSpecies}
          onClose={() => setShowBulkMigrateModal(false)}
        />
      )}

      {showBinderPreview && openBinder && (
        <PrintPreviewModal
          title={`${speciesProfile.name} Binder`}
          filename={binderFileName}
          htmlContent={binderPreviewHtml}
          binderPrintOptions={binderOptions}
          onChangeBinderPrintOptions={setBinderOptions}
          binderArchivedCount={activeData.archivedAnimals.length}
          moduleBadgeId="binder"
          headerNotice={
            <p className={SHARED_CLASS_6}>
              White-paper ink-safe layout &middot; Unset species preferences automatically inherit global App Settings ({settings.workspaceName || 'Pedigree'}).
            </p>
          }
          onClose={() => setShowBinderPreview(false)}
        />
      )}
      <SaveFailureNotice scope="settings" />
    </section>
  );
}

export function SpeciesDashboardOverlays({ deps }: { deps: SpeciesDashboardOverlayDeps }) {
  const {
    activeData,
    animals,
    assignableAnimals,
    baseId,
    binderFileName,
    binderOptions,
    binderPreviewHtml,
    cageBatchPrintOptions,
    cageCardPreviewDoc,
    cageCardPrintState,
    calendarImportSettings,
    cages,
    canRemoveEmptySpecies,
    existingSpeciesNames,
    facilityBoardModel,
    feedBatches,
    handlePrintCageCardsForAnimals,
    herdById,
    highlightedCageId,
    hubDeleteConfirm,
    includeSingleCardQr,
    isPinned,
    nonTestingCount,
    onMigrateAnimalsSpecies,
    onNavigate,
    onOpenAnimal,
    onOpenImportExportHub,
    onOpenSettings,
    openBinder,
    setBinderOptions,
    setCageBatchPrintOptions,
    setCageCardPrintState,
    setHubDeleteConfirm,
    setIncludeSingleCardQr,
    setShowBinderPreview,
    setShowBulkMigrateModal,
    setShowFullFacilityBoard,
    setShowSpeciesConfigModal,
    settings,
    showBinderPreview,
    showBulkMigrateModal,
    showFullFacilityBoard,
    showSpeciesConfigModal,
    snapshot,
    speciesProfile,
    store,
    testingRecordCount,
    today,
    totalRecordCount,
  } = deps;
  const [thermalLabelPreset, setThermalLabelPreset] = useState<ThermalLabelPresetId | null>(() =>
    loadThermalLabelPreset()
  );
  const singleCardAppBaseUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
  const qrCodesEnabled = isAppRouteEnabled('qr-codes');
  const singleCardQrAllowed = qrCodesEnabled && Boolean(singleCardAppBaseUrl);
  const handleSelectThermalPreset = (presetId: ThermalLabelPresetId) => {
    setThermalLabelPreset(presetId);
    saveThermalLabelPreset(presetId);
    if (presetId === 'qr-barn-card' && singleCardQrAllowed) {
      setIncludeSingleCardQr(true);
    } else if (presetId !== 'qr-barn-card') {
      setIncludeSingleCardQr(false);
    }
  };
  const handleToggleSingleCardQr = (next: boolean) => {
    setIncludeSingleCardQr(next);
    if (thermalLabelPreset) {
      const presetOpts = resolveThermalPresetOptions(thermalLabelPreset, singleCardQrAllowed);
      if (Boolean(presetOpts.includeQrCode) !== next) {
        setThermalLabelPreset(null);
      }
    }
  };
  return (
    <>
      {/* Full-Screen Hutch-Row & Facility Pen Board Modal */}
      {isAppRouteEnabled('cages') && showFullFacilityBoard && (
        <FacilityPenBoard
          fullScreen
          onCloseFullScreen={() => setShowFullFacilityBoard(false)}
          speciesProfile={speciesProfile}
          cages={cages}
          animals={animals}
          assignableAnimals={assignableAnimals}
          boardModel={facilityBoardModel}
          highlightedCageId={highlightedCageId}
          onClearHighlightedCage={() => store.setHighlightedCageId(null)}
          onOpenAnimal={(animalId) => {
            setShowFullFacilityBoard(false);
            onOpenAnimal(animalId);
          }}
          onSaveCage={store.saveCage}
          onDeleteCage={store.deleteCage}
          onAssignAnimalToCage={store.assignAnimalToCage}
          onSaveTask={store.saveTask}
          onPrintCageCardsForAnimals={handlePrintCageCardsForAnimals}
          feedBatches={feedBatches}
          onOpenFeedLedger={() => {
            setShowFullFacilityBoard(false);
            onNavigate('feed');
          }}
        />
      )}

      {/* Cage Card Print Preview (plain or QR-coded: single thermal card or 8-up batch sheet) */}
      {cageCardPreviewDoc && (
        <PrintPreviewModal
          title={cageCardPreviewDoc.title}
          filename={cageCardPreviewDoc.filename}
          htmlContent={
            cageCardPreviewDoc.mode === 'single' &&
            thermalLabelPreset &&
            cageCardPrintState?.animals[0]
              ? (() => {
                  const presetOpts = resolveThermalPresetOptions(
                    thermalLabelPreset,
                    singleCardQrAllowed
                  );
                  return generateThermalCageCardHtml(
                    cageCardPrintState.animals[0],
                    animals,
                    snapshot.speciesProfiles,
                    settings,
                    {
                      ...presetOpts,
                      includeQrCode:
                        singleCardQrAllowed && Boolean(presetOpts.includeQrCode),
                      appBaseUrl: singleCardAppBaseUrl,
                    }
                  );
                })()
              : cageCardPreviewDoc.html
          }
          includeCageCardQr={
            cageCardPreviewDoc.mode === 'single' && qrCodesEnabled
              ? thermalLabelPreset
                ? singleCardQrAllowed &&
                  Boolean(
                    resolveThermalPresetOptions(thermalLabelPreset, singleCardQrAllowed)
                      .includeQrCode
                  )
                : includeSingleCardQr
              : undefined
          }
          onToggleIncludeCageCardQr={
            cageCardPreviewDoc.mode === 'single' && qrCodesEnabled
              ? handleToggleSingleCardQr
              : undefined
          }
          batchPrintOptions={
            cageCardPreviewDoc.mode === 'batch' ? cageBatchPrintOptions : undefined
          }
          onChangeBatchPrintOptions={
            cageCardPreviewDoc.mode === 'batch' ? setCageBatchPrintOptions : undefined
          }
          batchAnimalCount={
            cageCardPreviewDoc.mode === 'batch' ? cageCardPrintState?.animals.length : undefined
          }
          batchPageCount={
            cageCardPreviewDoc.mode === 'batch'
              ? computeBatchPrintPageCount(
                  cageCardPrintState?.animals.length ?? 0,
                  cageBatchPrintOptions
                )
              : undefined
          }
          extraToolbarContent={
            cageCardPreviewDoc.mode === 'single' ? (
              <ThermalLabelPresetChips
                selectedPreset={thermalLabelPreset}
                qrAllowed={singleCardQrAllowed}
                showQrPreset={qrCodesEnabled}
                onSelectPreset={handleSelectThermalPreset}
              />
            ) : undefined
          }
          headerNotice={
            cageCardPreviewDoc.withQr ? (
              <p className={SHARED_CLASS_6}>
                Scanning any printed QR code with a phone camera opens that animal&apos;s local
                profile directly in this PWA.
              </p>
            ) : undefined
          }
          onClose={() => setCageCardPrintState(null)}
        />
      )}

    </>
  );
}
