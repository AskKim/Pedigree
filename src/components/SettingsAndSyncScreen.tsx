/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Preferences, calendar setup, appearance, and the buttons that launch backups and tools.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Workspace Preferences, Calendar Integration, Appearance Studio & Backup/Tool Launchers (`Settings`).
 * Logically organized with a default-open Top Navigation & Status Hub plus 6 collapsible subunits
 * (all defaulting to collapsed until expanded individually or via "Open All"):
 * - Top Unit (Open by default): Title, "Open All / Collapse All" control and the Jump-to-Section
 *   nav. The collapsible quick launchers, troubleshooting tools and live status strip render after
 *   the sections, below the fold.
 * 1. Farm & Breeder Details (Workspace name, Breeder name, Logo, Contact & Address with 100% Local Privacy)
 * 2. Species & Pedigree Standards (Merged Species Setup + Units, Currency & Pedigree)
 * 3. Appearance & Custom Color Studio (Theme mode, Warm presets, Custom color pickers)
 * 4. Calendar Integration & Task Alarms (Destination modes, Google calendar, Automated dispatch, Alarms)
 * 5. Device Storage, Photos & Memory (Storage meter, Compression presets, OPFS auto-offload, Device tier)
 * 6. Backup, Install & Shortcuts (Merged Backup/Sync/Install/Health + Keyboard Shortcuts)
 */

import { useCallback, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { AdminBuildStamp } from './AdminBuildStamp';
import { SaveFailureNotice } from './SaveFailureNotice';
import { SampleDataNotice } from './SampleDataNotice';
import { SpeciesEditorModal } from './SpeciesEditorModal';
import { AboutModal } from './AboutModal';

import { useSettingsSyncBindings } from './settings-sync/useSettingsSyncBindings';
import type {
  SettingsAndSyncScreenProps,
  SettingsSectionId as SettingsSubunitSectionId,
  SettingsSubunitId,
} from './settings-sync/settingsSyncTypes';
export type { SettingsAndSyncScreenProps };
import {
  SettingsOverviewHeader,
  SettingsOverviewTopPanel,
} from './settings-sync/SettingsOverviewPanel';
import { IdentitySection } from './settings-sync/IdentitySection';
import { SpeciesStandardsSection } from './settings-sync/SpeciesStandardsSection';
import { StorageMemorySection } from './settings-sync/StorageMemorySection';
import { FactoryResetPanel } from './FactoryResetPanel';
import { AppearanceSection } from './settings-sync/AppearanceSection';
import { CalendarSection } from './settings-sync/CalendarSection';
import {
  normalizeCalendarImportSettings,
  speciesClaimingCode,
  withSpeciesCalendarCode,
} from '../domain/calendarImportSettings';
import {
  matchSettingsSections,
  matchesSettingsTroubleshootingTools,
  type SettingsSectionId as SearchSettingsSectionId,
} from '../domain/settingsSearchIndex';
import { BackupInstallShortcutsSection } from './settings-sync/BackupInstallShortcutsSection';
import { staticFileHrefFor } from '@domain/routePaths';

const SEARCH_SECTION_TO_SUBUNIT: Record<SearchSettingsSectionId, SettingsSubunitSectionId> = {
  identity: 'identity',
  species: 'species_standards',
  storage: 'storage_memory',
  appearance: 'appearance',
  calendar: 'calendar',
  backup: 'backup_install_shortcuts',
};

const SEARCH_SECTION_IDS_WITH_CALENDAR: readonly SearchSettingsSectionId[] = [
  'identity',
  'species',
  'storage',
  'appearance',
  'calendar',
  'backup',
];

const SEARCH_SECTION_IDS_WITHOUT_CALENDAR: readonly SearchSettingsSectionId[] = [
  'identity',
  'species',
  'storage',
  'appearance',
  'backup',
];

const EMPTY_SEARCH_OVERRIDES: Partial<Record<SettingsSubunitId, boolean>> = {};

export function SettingsAndSyncScreen(props: SettingsAndSyncScreenProps) {
  const bindings = useSettingsSyncBindings(props);
  const privacyHref = staticFileHrefFor('privacy.html', import.meta.env.BASE_URL || '/');
  const {
    googleTokenDraft,
    setGoogleTokenDraft,
    calendarImportOpen,
    setCalendarImportOpen,
    googleEvents,
    setGoogleEvents,
    googleEventsBusy,
    setGoogleEventsBusy,
    googleEventsError,
    setGoogleEventsError,
    subunitOpen,
    setSubunitOpen,
    workspaceName,
    setWorkspaceName,
    breederName,
    setBreederName,
    breederEmail,
    setBreederEmail,
    breederPhone,
    setBreederPhone,
    breederAddress,
    setBreederAddress,
    breederLocation,
    setBreederLocation,
    breederZip,
    setBreederZip,
    breederCountry,
    setBreederCountry,
    breederWebsite,
    setBreederWebsite,
    showcaseTagline,
    setShowcaseTagline,
    preferredUnit,
    setPreferredUnit,
    currencyCode,
    setCurrencyCode,
    defaultSpecies,
    setDefaultSpecies,
    pinnedLandingSpecies,
    setPinnedLandingSpecies,
    defaultGenerations,
    setDefaultGenerations,
    imageOptimizationPreset,
    setImageOptimizationPreset,
    includePhotoOnPedigree,
    setIncludePhotoOnPedigree,
    breederLogoDataUrl,
    setBreederLogoDataUrl,
    logoUploading,
    setLogoUploading,
    logoError,
    setLogoError,
    autoOffloadRetiredToOpfs,
    setAutoOffloadRetiredToOpfs,
    enableJudgeNotebook,
    setEnableJudgeNotebook,
    showCustomSpeciesModal,
    setShowCustomSpeciesModal,
    showInternalAboutModal,
    setShowInternalAboutModal,
    savedNotice,
    setSavedNotice,
    baseId,
    calendarSync,
    shippedGoogleClientId,
    calendarModuleEnabled,
    cloudFoldersEnabled,
    peerSyncModuleEnabled,
    selectedAlarmOffsets,
    updateCalendarSync,
    calendarImport,
    updateCalendarImport,
    toggleAlarmOffset,
    connectGoogleCalendarNow,
    applyGoogleTokenDraft,
    readUpcomingGoogleEvents,
    openDatedTasks,
    toggleSubunit,
    openSectionCount,
    allSettingsSectionsOpen,
    isEverythingOpen,
    handleToggleOpenAll,
    jumpToSection,
    logoInputRef,
    saveNoticeTimerRef,
    platformBridge,
    smartInstallEnv,
    isDark,
    allPhotos,
    totalStoredPhotoBytes,
    totalOriginalPhotoBytes,
    totalPhotoSavingsPct,
    activeColorValue,
    handleColorPick,
    handleApplyPreset,
    handleResetColors,
    triggerSavedFeedback,
    handleSavePreferences,
    handleUploadBreederLogo,
    handleClearBreederLogo,
    totalWorkspaceRecords,
    totalVaultCount,
    openAndroidReleases,
    handleOpenAboutTrigger,
    sectionJumpItems,
    storageQuotaSummary,
    safeBreederLogoDataUrl,
    activeSpeciesName,
    backupStatus,
    cloudSyncBusy,
    cloudSyncState,
    colorPickersForMode,
    deviceCapability,
    googleAuthConnected,
    googleCalendars,
    googleSyncBusy,
    googleUserEmail,
    onDeleteSpecies,
    onDisconnectGoogleCalendar,
    onDownloadTimestampedSpeciesBackup,
    onExportTasksToCalendar,
    onLoadSampleData,
    onOpenAdmin,
    onOpenDevelopment,
    onOpenHealthReference,
    onOpenHelpDocs,
    onOpenImportExportHub,
    onRefreshGoogleCalendars,
    onRemoveAllSampleData,
    onRemoveSpeciesSampleData,
    onResetAndRetryCloudSync,
    onSaveSpecies,
    onUpdateSettings,
    opfsSupported,
    snapshot,
    storageStatus,
    speciesProfiles,
  } = bindings;

  const [searchQuery, setSearchQuery] = useState('');
  const [searchCollapseState, setSearchCollapseState] = useState<{
    query: string;
    overrides: Partial<Record<SettingsSubunitId, boolean>>;
  }>({ query: '', overrides: {} });
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputId = `${baseId}-settings-search`;
  const trimmedSearch = searchQuery.trim();
  const isSearching = trimmedSearch.length > 0;
  const searchCollapseOverrides =
    searchCollapseState.query === trimmedSearch ? searchCollapseState.overrides : EMPTY_SEARCH_OVERRIDES;

  const availableSearchSectionIds = calendarModuleEnabled
    ? SEARCH_SECTION_IDS_WITH_CALENDAR
    : SEARCH_SECTION_IDS_WITHOUT_CALENDAR;

  const matchedSearchIds = useMemo(
    () => matchSettingsSections(trimmedSearch, availableSearchSectionIds),
    [trimmedSearch, availableSearchSectionIds]
  );

  const matchedSubunitSet = useMemo(
    () => new Set(matchedSearchIds.map((id) => SEARCH_SECTION_TO_SUBUNIT[id])),
    [matchedSearchIds]
  );

  const showTroubleshootingMatch = useMemo(
    () => isSearching && matchesSettingsTroubleshootingTools(trimmedSearch),
    [isSearching, trimmedSearch]
  );

  const hasAnySearchMatch = matchedSearchIds.length > 0 || showTroubleshootingMatch;

  const effectiveSubunitOpen = useMemo(() => {
    if (!isSearching) return subunitOpen;
    const resolveOpen = (id: SettingsSubunitId, autoOpen: boolean) =>
      searchCollapseOverrides[id] ?? (autoOpen ? true : subunitOpen[id]);
    return {
      top_overview: resolveOpen('top_overview', showTroubleshootingMatch),
      identity: resolveOpen('identity', matchedSubunitSet.has('identity')),
      species_standards: resolveOpen('species_standards', matchedSubunitSet.has('species_standards')),
      appearance: resolveOpen('appearance', matchedSubunitSet.has('appearance')),
      calendar: resolveOpen('calendar', matchedSubunitSet.has('calendar')),
      storage_memory: resolveOpen('storage_memory', matchedSubunitSet.has('storage_memory')),
      backup_install_shortcuts: resolveOpen(
        'backup_install_shortcuts',
        matchedSubunitSet.has('backup_install_shortcuts')
      ),
    };
  }, [isSearching, subunitOpen, searchCollapseOverrides, showTroubleshootingMatch, matchedSubunitSet]);

  const handleToggleSubunitDuringSearch = useCallback(
    (id: SettingsSubunitId) => {
      if (!isSearching) {
        toggleSubunit(id);
        return;
      }
      setSearchCollapseState((prev) => ({
        query: trimmedSearch,
        overrides: {
          ...(prev.query === trimmedSearch ? prev.overrides : EMPTY_SEARCH_OVERRIDES),
          [id]: !effectiveSubunitOpen[id],
        },
      }));
    },
    [isSearching, toggleSubunit, trimmedSearch, effectiveSubunitOpen]
  );

  const handleJumpToSection = useCallback(
    (sectionId: SettingsSubunitSectionId) => {
      if (isSearching && !matchedSubunitSet.has(sectionId)) {
        setSearchQuery('');
      } else if (isSearching) {
        setSearchCollapseState((prev) => ({
          query: trimmedSearch,
          overrides: {
            ...(prev.query === trimmedSearch ? prev.overrides : EMPTY_SEARCH_OVERRIDES),
            [sectionId]: true,
          },
        }));
      }
      jumpToSection(sectionId);
    },
    [isSearching, matchedSubunitSet, trimmedSearch, jumpToSection]
  );

  const clearSearchAndFocus = useCallback(() => {
    setSearchQuery('');
    searchInputRef.current?.focus();
  }, []);

  const visibleSearchSubunitIds = useMemo<readonly SettingsSubunitId[]>(() => {
    const ids: SettingsSubunitId[] = matchedSearchIds.map((id) => SEARCH_SECTION_TO_SUBUNIT[id]);
    if (showTroubleshootingMatch) ids.push('top_overview');
    return ids;
  }, [matchedSearchIds, showTroubleshootingMatch]);

  const allVisibleSearchOpen =
    isSearching &&
    visibleSearchSubunitIds.length > 0 &&
    visibleSearchSubunitIds.every((id) => effectiveSubunitOpen[id]);

  const handleToggleOpenAllDuringSearch = useCallback(() => {
    if (!isSearching) {
      handleToggleOpenAll();
      return;
    }
    const nextOpen = !allVisibleSearchOpen;
    setSearchCollapseState((prev) => {
      const next = {
        ...(prev.query === trimmedSearch ? prev.overrides : EMPTY_SEARCH_OVERRIDES),
      };
      for (const id of visibleSearchSubunitIds) {
        next[id] = nextOpen;
      }
      return { query: trimmedSearch, overrides: next };
    });
  }, [isSearching, handleToggleOpenAll, allVisibleSearchOpen, trimmedSearch, visibleSearchSubunitIds]);

  const headerBindings = useMemo(
    () =>
      isSearching
        ? {
            ...bindings,
            subunitOpen: effectiveSubunitOpen,
            isEverythingOpen: allVisibleSearchOpen,
            toggleSubunit: handleToggleSubunitDuringSearch,
            handleToggleOpenAll: handleToggleOpenAllDuringSearch,
            jumpToSection: handleJumpToSection,
          }
        : { ...bindings, jumpToSection: handleJumpToSection },
    [
      isSearching,
      bindings,
      effectiveSubunitOpen,
      allVisibleSearchOpen,
      handleToggleSubunitDuringSearch,
      handleToggleOpenAllDuringSearch,
      handleJumpToSection,
    ]
  );

  const sectionBindings = useMemo(
    () =>
      isSearching
        ? {
            ...bindings,
            subunitOpen: effectiveSubunitOpen,
            toggleSubunit: handleToggleSubunitDuringSearch,
          }
        : bindings,
    [isSearching, bindings, effectiveSubunitOpen, handleToggleSubunitDuringSearch]
  );

  const liveSearchAnnouncement = !isSearching
    ? ''
    : matchedSearchIds.length > 0 && showTroubleshootingMatch
    ? `Showing ${matchedSearchIds.length} matching settings ${matchedSearchIds.length === 1 ? 'section' : 'sections'} and troubleshooting tools`
    : matchedSearchIds.length > 0
    ? `Showing ${matchedSearchIds.length} matching settings ${matchedSearchIds.length === 1 ? 'section' : 'sections'}`
    : showTroubleshootingMatch
    ? 'Showing matching troubleshooting tools'
    : 'No matching settings sections';

  const renderSectionById = (sectionId: SearchSettingsSectionId) => {
    switch (sectionId) {
      case 'identity':
        return <IdentitySection key="identity" {...sectionBindings} />;
      case 'species':
        return <SpeciesStandardsSection key="species" {...sectionBindings} />;
      case 'storage':
        return <StorageMemorySection key="storage" {...sectionBindings} />;
      case 'appearance':
        return <AppearanceSection key="appearance" {...sectionBindings} />;
      case 'calendar':
        return calendarModuleEnabled ? <CalendarSection key="calendar" {...sectionBindings} /> : null;
      case 'backup':
        return <BackupInstallShortcutsSection key="backup" {...sectionBindings} />;
    }
  };

  return (
    <div className="settings-screen t space-y-6">
      <AdminBuildStamp />
      <SaveFailureNotice scope="settings" />
      <SettingsOverviewHeader {...headerBindings} />

      {/* Live Settings Search Box (blank query leaves page state 100% identical) */}
      <div className="rounded-2xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] p-3.5 sm:p-4 space-y-2">
        <label
          htmlFor={searchInputId}
          className="block text-xs font-semibold text-[var(--workspace-ink)]"
        >
          Search settings
        </label>
        <div className="flex items-center gap-2 min-w-0">
          <div className="relative flex-1 min-w-0">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--workspace-muted)]"
              aria-hidden="true"
            />
            <input
              id={searchInputId}
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && searchQuery !== '') {
                  e.preventDefault();
                  clearSearchAndFocus();
                }
              }}
              placeholder="Try: backup, color, photo, ARBA, unit"
              autoComplete="off"
              className="w-full min-w-0 min-h-11 pl-9 pr-3 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-sm text-[var(--workspace-ink)] placeholder:text-[var(--workspace-muted)] [&::-webkit-search-cancel-button]:appearance-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--workspace-sage)]"
            />
          </div>
          {searchQuery !== '' && (
            <button
              type="button"
              onClick={clearSearchAndFocus}
              aria-label="Clear settings search"
              className="min-h-11 min-w-11 px-3 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] text-xs font-semibold text-[var(--workspace-ink)] inline-flex items-center justify-center gap-1 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--workspace-sage)]"
            >
              <X className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>
        <div
          role="status"
          aria-live="polite"
          className={isSearching ? 'text-xs text-[var(--workspace-muted)]' : 'sr-only'}
        >
          {liveSearchAnnouncement}
        </div>
      </div>

      {/* Workspace Data: sample-data visibility and its one-click lifecycle */}
      <SampleDataNotice
        snapshot={snapshot}
        onRemoveAllSampleData={onRemoveAllSampleData}
        onRemoveSpeciesSampleData={onRemoveSpeciesSampleData}
        onLoadSampleData={onLoadSampleData}
      />

      {/* Tripped Cloud Sync Quota Alert */}
      {cloudFoldersEnabled && cloudSyncState && cloudSyncState.circuitBreaker.tripped && (
        <div
          role="alert"
          className="p-4 rounded-2xl border border-[var(--workspace-terracotta)] bg-[var(--workspace-terracotta-tint)] text-xs space-y-2"
        >
          <div className="font-semibold text-[var(--workspace-ink)]">
            Optional Cloud Sync Paused (HTTP {cloudSyncState.circuitBreaker.statusCode ?? '403/507'} Quota)
          </div>
          <p className="text-[11px] text-[var(--workspace-muted)] leading-relaxed">
            {cloudSyncState.circuitBreaker.reason} Local IndexedDB saves remain unaffected.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenImportExportHub && (
              <button
                type="button"
                onClick={() => onOpenImportExportHub('sync')}
                className="min-h-[44px] px-3 py-1 rounded-lg bg-[var(--workspace-terracotta-button)] text-white text-[11px] font-semibold"
              >
                Review Sync in Hub
              </button>
            )}
            {onResetAndRetryCloudSync && (
              <button
                type="button"
                disabled={cloudSyncBusy}
                onClick={() => void onResetAndRetryCloudSync()}
                className="min-h-[44px] px-3 py-1 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-[11px] font-semibold disabled:opacity-55"
              >
                Reset Breaker &amp; Retry
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Settings Form enclosing the 6 collapsible preference subunits */}
      <form onSubmit={handleSavePreferences} className="space-y-6">
        {!isSearching ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* =========================================================================
                LEFT COLUMN (6 Columns):
                1. Farm & Breeder Details
                2. Species & Pedigree Standards
                5. Device Storage, Photos & Memory
               ========================================================================= */}
            <div className="lg:col-span-6 space-y-5">
              {/* -----------------------------------------------------------------------
                  SUBUNIT 1: Farm & Breeder Details (Default: Collapsed)
                 ----------------------------------------------------------------------- */}
              <IdentitySection {...sectionBindings} />

              {/* -----------------------------------------------------------------------
                  SUBUNIT 2: Species & Pedigree Standards (Default: Collapsed)
                  Merged: Species & Workspace Setup + Units, Currency & Pedigree Standards
                 ----------------------------------------------------------------------- */}
              <SpeciesStandardsSection {...sectionBindings} />

              {/* -----------------------------------------------------------------------
                  SUBUNIT 5: Device Storage, Photos & Memory (Default: Collapsed)
                 ----------------------------------------------------------------------- */}
              <StorageMemorySection {...sectionBindings} />
            </div>

            {/* =========================================================================
                RIGHT COLUMN (6 Columns):
                3. Appearance & Custom Color Studio
                4. Calendar Integration & Task Alarms
                6. Backup, Install & Shortcuts
               ========================================================================= */}
            <div className="lg:col-span-6 space-y-5">
              {/* -----------------------------------------------------------------------
                  SUBUNIT 3: Appearance & Custom Color Studio (Default: Collapsed)
                 ----------------------------------------------------------------------- */}
              <AppearanceSection {...sectionBindings} />

              {/* -----------------------------------------------------------------------
                  SUBUNIT 4: Calendar Integration & Task Alarms (Default: Collapsed)
                 ----------------------------------------------------------------------- */}
              {calendarModuleEnabled && (
                <CalendarSection {...sectionBindings} />
              )}

              {/* -----------------------------------------------------------------------
                  SUBUNIT 6: Backup, Install & Shortcuts (Default: Collapsed)
                  Merged: Backup/Sync/Install + Keyboard Navigation Shortcuts
                  (Duplicate Prompts/About/Developer/Help cards removed — unified in Top Unit)
                 ----------------------------------------------------------------------- */}
              <BackupInstallShortcutsSection {...sectionBindings} />
            </div>
          </div>
        ) : !hasAnySearchMatch ? (
          <div className="rounded-2xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] p-6 text-center space-y-3">
            <p className="text-sm text-[var(--workspace-ink)]">
              No settings matched &lsquo;{trimmedSearch}&rsquo;. Try &lsquo;backup&rsquo;, &lsquo;theme&rsquo;, or &lsquo;unit&rsquo;.
            </p>
            <button
              type="button"
              onClick={clearSearchAndFocus}
              className="min-h-11 px-4 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] text-xs font-semibold text-[var(--workspace-ink)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--workspace-sage)]"
            >
              Clear search
            </button>
          </div>
        ) : matchedSearchIds.length > 0 ? (
          <div className="space-y-5">
            {matchedSearchIds.map((sectionId) => renderSectionById(sectionId))}
          </div>
        ) : null}
      </form>

      {/* Quick launchers, troubleshooting tools and the live status ribbon sit below the sections. */}
      {(!isSearching || showTroubleshootingMatch) && (
        <SettingsOverviewTopPanel {...sectionBindings} />
      )}

      {/* The factory reset: wipe every store in this browser, then open the first-run screen.
          One shared action, also on the Storage Stress page; it is not the developer
          console's sample-herd restore. It sits at the bottom of Settings, below both
          columns, so a keeper finds it last. */}
      {(!isSearching || showTroubleshootingMatch || matchedSubunitSet.has('storage_memory')) && (
        <FactoryResetPanel snapshot={snapshot} testId="settings-factory-reset" />
      )}

      {/* Privacy Policy box — visible on mobile too; tidy into Settings cleanup later. */}
      {(!isSearching || matchedSubunitSet.has('identity')) && (
        <div className="rounded-2xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] p-4">
          <h3 className="text-sm font-bold text-[var(--workspace-ink)]">Privacy Policy</h3>
          <p className="mt-1 text-xs text-[var(--workspace-muted)]">
            Your records stay on your device. What we do with data, in plain language.
          </p>
          <a
            href={privacyHref}
            className="mt-2 inline-flex items-center min-h-[44px] text-sm font-semibold text-[var(--workspace-ink)] underline underline-offset-2"
          >
            Read the Privacy Policy
          </a>
        </div>
      )}

      {/* Custom Species Editor Modal */}
      {showCustomSpeciesModal && (
        <SpeciesEditorModal
          initialProfile={null}
          existingNames={speciesProfiles.map((sp) => sp.name)}
          onSave={onSaveSpecies}
          onDelete={onDeleteSpecies}
          onDownloadTimestampedBackup={onDownloadTimestampedSpeciesBackup}
          calendarCodeOwner={(code, speciesName) =>
            speciesClaimingCode(
              normalizeCalendarImportSettings(snapshot.settings.calendarImport),
              code,
              speciesName
            )
          }
          onSaveCalendarCode={(speciesName, code) =>
            onUpdateSettings(
              {
                calendarImport: withSpeciesCalendarCode(
                  snapshot.settings.calendarImport,
                  speciesName,
                  code
                ),
              },
              { silent: true }
            )
          }
          onClose={() => setShowCustomSpeciesModal(false)}
        />
      )}

      {/* Internal About The Free Pedigree Project Modal */}
      {showInternalAboutModal && (
        <AboutModal
          isOpen={showInternalAboutModal}
          onClose={() => setShowInternalAboutModal(false)}
          onOpenHelpDocs={onOpenHelpDocs}
          onOpenDevelopment={onOpenDevelopment}
          onOpenImportExportHub={onOpenImportExportHub ? () => onOpenImportExportHub('all') : undefined}
        />
      )}

    </div>
  );
}

