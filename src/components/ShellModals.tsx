/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The four app-level dialogs the shell opens (calendar sync, storage
 * recovery, health library, documentation), each loaded only when it is opened.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * These are shell chrome, not routes, so they live beside `src/App.tsx` rather than in
 * `src/components/routes/`. Keeping their lazy declarations here means a dialog can change without
 * editing the boot-locked shell (and its `BOOT_ENTRY_LOCK_CHECKSUMS` hash); `src/App.tsx` imports
 * the four components and keeps only the Suspense/error-boundary wrappers.
 */

import { type ComponentProps } from 'react';

import { lazyNamedRoute } from '@utils/lazyRoute';
import { StorageWarningBanner } from './StorageWarningBanner';

const CalendarSyncConfirmModal = lazyNamedRoute<
  ComponentProps<typeof import('./CalendarIntegrationModals')['CalendarSyncConfirmModal']>
>(
  () => import('./CalendarIntegrationModals'),
  'CalendarSyncConfirmModal',
  'Calendar Sync'
);

const WipedStorageRecoveryModal = lazyNamedRoute<
  ComponentProps<typeof import('./WipedStorageRecoveryModal')['WipedStorageRecoveryModal']>
>(() => import('./WipedStorageRecoveryModal'), 'WipedStorageRecoveryModal', 'Storage Recovery');

const HealthReferenceModal = lazyNamedRoute<
  ComponentProps<typeof import('./HealthReferencePanel')['HealthReferenceModal']>
>(() => import('./HealthReferencePanel'), 'HealthReferenceModal', 'Health Reference Library');

// Two loaders, one file each: the guides are a hideable module (`documentation`) and a build stub
// replaces a whole module file, so the shortcuts dialog keeps its own chunk and stays in the release.
const HelpDocumentationModal = lazyNamedRoute<
  ComponentProps<typeof import('./HelpDocumentationModal')['HelpDocumentationModal']>
>(() => import('./HelpDocumentationModal'), 'HelpDocumentationModal', 'Documentation & Species Guides');

import { ROUTES } from './routes';
import { normalizeCalendarSyncSettings } from '../domain/models';
import { evaluateSetupState } from '../domain/onboarding';
// Types come through the facade, never the store module: a component that imported it directly
// skipped the seam `verify:facades` exists to keep (and pulled the root shell into the layer check).
import type {
  WorkspaceRoute,
  WorkspaceStore,
  WorkspaceStoreShellOverlayFacade,
} from '../hooks/workspaceStore/storeFacades';
import { RouteErrorBoundary, RouteLoadingFallback } from '@utils/lazyRoute';

import { isAppRouteEnabled } from '@app/ModuleHider';
import { ArrowRight, X } from 'lucide-react';
import { Suspense, useEffect, useState } from 'react';
import { QUICK_JUMP_OPEN_EVENT } from '@utils/quickJumpTrigger';

const MODAL_OVERLAY = 'fixed inset-0 kb-overlay z-(--z-modal) bg-black/60 backdrop-blur-xs flex items-center justify-center';

const ShortcutsHelpDialog = lazyNamedRoute<{
  dialogRef: React.RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onOpenHelpDocs: () => void;
  isRouteEnabled: (route: string) => boolean;
}>(() => import('./ShortcutsHelpDialog'), 'ShortcutsHelpDialog', 'Keyboard Shortcuts');

const QuickJumpDialog = lazyNamedRoute<
  ComponentProps<typeof import('./QuickJumpDialog')['QuickJumpDialog']>
>(() => import('./QuickJumpDialog'), 'QuickJumpDialog', 'Quick-Jump Finder');

/** The App bindings the shell modals read: their visibility state, refs and handlers. */
export interface AppShellModalDeps {
  activeSpeciesName: string;
  calendarModuleEnabled: ReturnType<typeof isAppRouteEnabled>;
  healthReferenceSection: 'all' | 'wikis' | 'pdfs' | null;
  setHealthReferenceSection: React.Dispatch<React.SetStateAction<'all' | 'wikis' | 'pdfs' | null>>;
  herdPickerModalRef: React.RefObject<HTMLDivElement | null>;
  isOnline: boolean;
  openHealthReference: ((section?: 'all' | 'pdfs' | 'wikis') => void) | undefined;
  setRoute: (next: WorkspaceRoute) => void;
  shortcutsModalRef: React.RefObject<HTMLDivElement | null>;
  showHelpDocs: boolean;
  setShowHelpDocs: React.Dispatch<React.SetStateAction<boolean>>;
  showHerdSpeciesPicker: boolean;
  setShowHerdSpeciesPicker: React.Dispatch<React.SetStateAction<boolean>>;
  showShortcutsHelp: boolean;
  setShowShortcutsHelp: React.Dispatch<React.SetStateAction<boolean>>;
  snapshot: NonNullable<WorkspaceStore['snapshot']>;
  store: WorkspaceStoreShellOverlayFacade;
}

/** The app-level overlays, moved out of the boot-locked shell verbatim. */
export function AppShellModals({ deps }: { deps: AppShellModalDeps }) {
  const {
    activeSpeciesName,
    calendarModuleEnabled,
    healthReferenceSection,
    herdPickerModalRef,
    isOnline,
    openHealthReference,
    setHealthReferenceSection,
    setRoute,
    setShowHelpDocs,
    setShowHerdSpeciesPicker,
    setShowShortcutsHelp,
    shortcutsModalRef,
    showHelpDocs,
    showHerdSpeciesPicker,
    showShortcutsHelp,
    snapshot,
    store,
  } = deps;
  const [showQuickJump, setShowQuickJump] = useState(false);

  // C15: before setup finishes, the Getting Started wizard owns the screen. Herd from the phone or
  // desktop nav sets the picker flag; close it at once so the picker never stacks over the setup card.
  const gettingStartedOpen = evaluateSetupState(snapshot).needsGettingStarted;
  useEffect(() => {
    if (gettingStartedOpen && showHerdSpeciesPicker) setShowHerdSpeciesPicker(false);
    if (gettingStartedOpen && showQuickJump) setShowQuickJump(false);
  }, [gettingStartedOpen, showHerdSpeciesPicker, setShowHerdSpeciesPicker, showQuickJump]);

  // Global Quick-Jump Finder triggers: `/` (outside inputs), `Ctrl/Cmd+K`, and Find button event.
  useEffect(() => {
    const canOpenQuickJump = () => {
      if (gettingStartedOpen || store.wipedRecoveryContext?.detected) return false;
      if (
        showHerdSpeciesPicker ||
        showShortcutsHelp ||
        showHelpDocs ||
        showQuickJump ||
        healthReferenceSection !== null ||
        store.pendingCalendarSync
      ) {
        return false;
      }
      if (
        typeof document !== 'undefined' &&
        document.querySelector('[role="dialog"], [aria-modal="true"]')
      ) {
        return false;
      }
      return true;
    };

    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
        return true;
      }
      return Boolean(
        target.closest(
          '[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"], [role="textbox"], [role="combobox"], [role="listbox"], [role="menu"], [role="slider"], [role="application"]'
        )
      );
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented || event.repeat) return;

      const isModK =
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'k';

      // If Quick-Jump is already open, Ctrl/Cmd+K closes it instead of letting the browser hijack focus.
      if (showQuickJump && isModK) {
        event.preventDefault();
        setShowQuickJump(false);
        return;
      }

      if (!canOpenQuickJump()) return;
      if (isEditableTarget(event.target)) return;

      const isSlash =
        event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey;

      if (!isSlash && !isModK) return;
      event.preventDefault();
      setShowQuickJump(true);
    };

    const handleOpenEvent = () => {
      if (!canOpenQuickJump()) return;
      setShowQuickJump(true);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener(QUICK_JUMP_OPEN_EVENT, handleOpenEvent);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener(QUICK_JUMP_OPEN_EVENT, handleOpenEvent);
    };
  }, [
    gettingStartedOpen,
    healthReferenceSection,
    showHelpDocs,
    showHerdSpeciesPicker,
    showQuickJump,
    showShortcutsHelp,
    store.pendingCalendarSync,
    store.wipedRecoveryContext?.detected,
  ]);
  return (
    <>
      <StorageWarningBanner />
{/* Online Google Calendar Confirmation + Automatic Offline .ICS Fallback */}
      {calendarModuleEnabled && store.pendingCalendarSync && (
        <RouteErrorBoundary
          routeKey="calendar-sync-confirm"
          routeLabel="Calendar Sync"
          onNavigateHome={() => store.cancelPendingCalendarSync()}
        >
          <Suspense
            fallback={
              <div className={MODAL_OVERLAY}>
                <div className="w-full max-w-md">
                  <RouteLoadingFallback label="Calendar Sync" />
                </div>
              </div>
            }
          >
            <CalendarSyncConfirmModal
              pending={store.pendingCalendarSync}
              config={normalizeCalendarSyncSettings(snapshot.settings.calendarSync)}
              workspaceName={snapshot.settings.workspaceName}
              context={{
                animals: snapshot.animals,
                breedings: snapshot.breedings,
                speciesProfiles: snapshot.speciesProfiles,
                appBaseUrl:
                  typeof window !== 'undefined'
                    ? `${window.location.origin}${window.location.pathname}`
                    : '',
              }}
              isSignedIn={store.googleAuthConnected}
              userEmail={store.googleUserEmail}
              isBusy={store.googleSyncBusy}
              isOnline={isOnline}
              onSignIn={store.connectGoogleCalendar}
              onConfirmGoogleSync={store.confirmGoogleCalendarSync}
              onFallbackOfflineIcs={store.fallbackPendingCalendarSyncToIcs}
              onCancel={store.cancelPendingCalendarSync}
            />
          </Suspense>
        </RouteErrorBoundary>
      )}

      {/* Blocking Wiped-Browser-Storage Recovery Gate (IMP-018) */}
      {store.wipedRecoveryContext?.detected && (
        <RouteErrorBoundary
          routeKey="wiped-storage-recovery"
          routeLabel="Storage Recovery"
          onNavigateHome={() => setRoute(ROUTES.home)}
        >
          <Suspense
            fallback={
              <div className="fixed inset-0 kb-overlay z-(--z-modal) bg-black/70 backdrop-blur-xs flex items-center justify-center">
                <div className="w-full max-w-md">
                  <RouteLoadingFallback label="Storage Recovery" />
                </div>
              </div>
            }
          >
            <WipedStorageRecoveryModal
              context={store.wipedRecoveryContext}
              coldStoreBundles={store.coldStoreBundles}
              rollingBackups={store.rollingBackups}
              onRestoreLatestOpfs={store.restoreLatestOpfsOnWipedRecovery}
              onRestoreRollingBackup={store.restoreRollingBackupByKey}
              onRestoreColdBundle={(coldKey) =>
                store.restoreColdStoreBundle(coldKey)
              }
              onImportJsonReplace={(jsonText) => store.importJsonBackup(jsonText, 'replace')}
              onImportArchiveReplace={(bytes, fileName) =>
                store.importBackupArchiveBytes(bytes, fileName, 'replace')
              }
              onImportSqlite={store.importSqliteBytes}
              onReloadSampleData={store.startFreshAfterWipedRecovery}
              onStartOverEmpty={store.startOverEmptyAfterWipedRecovery}
            />
          </Suspense>
        </RouteErrorBoundary>
      )}

      {/* Lazy-Loaded Curated Health Reference Wikis & Local Veterinary PDF Folder Modal */}
      {openHealthReference && healthReferenceSection !== null && (
        <RouteErrorBoundary
          routeKey={`health-reference:${activeSpeciesName}`}
          routeLabel="Health Reference Library"
          onNavigateHome={() => setHealthReferenceSection(null)}
        >
          <Suspense
            fallback={
              <div className={MODAL_OVERLAY}>
                <div className="w-full max-w-md">
                  <RouteLoadingFallback label="Health Reference Library" />
                </div>
              </div>
            }
          >
            <HealthReferenceModal
              speciesName={activeSpeciesName}
              initialSection={healthReferenceSection}
              onClose={() => setHealthReferenceSection(null)}
            />
          </Suspense>
        </RouteErrorBoundary>
      )}

      {/* Lazy-Loaded In-App Documentation & Per-Species Guide Modal */}
      {showHelpDocs && (
        <RouteErrorBoundary
          routeKey={`help-docs:${activeSpeciesName}`}
          routeLabel="Documentation & Species Guides"
          onNavigateHome={() => setShowHelpDocs(false)}
        >
          <Suspense
            fallback={
              <div className={MODAL_OVERLAY}>
                <div className="w-full max-w-md">
                  <RouteLoadingFallback label="Documentation & Species Guides" />
                </div>
              </div>
            }
          >
            <HelpDocumentationModal onClose={() => setShowHelpDocs(false)} />
          </Suspense>
        </RouteErrorBoundary>
      )}

      {/* Select Livestock Species Before Entering Herd from Home */}
      {showHerdSpeciesPicker && !gettingStartedOpen && (
        <div
          ref={herdPickerModalRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="herd-species-picker-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowHerdSpeciesPicker(false);
          }}
          className={MODAL_OVERLAY}
        >
          <div className="bg-(--workspace-surface) border border-(--workspace-border) rounded-2xl w-full max-w-lg p-6 space-y-4 focus:outline-none">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="herd-species-picker-title" className="font-display text-xl font-semibold">
                  Select Livestock Herd
                </h2>
                <p className="text-xs text-(--workspace-muted) mt-0.5">
                  Each species keeps its own separate herd, pedigree tree, and records.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHerdSpeciesPicker(false)}
                aria-label="Close species picker"
                className="min-h-[38px] min-w-[38px] rounded-lg hover:bg-(--workspace-subtle) flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[60vh] overflow-y-auto scrollbar-themed">
              {snapshot.speciesProfiles.map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => {
                    setShowHerdSpeciesPicker(false);
                    store.selectSpeciesWorkspace(sp.name, ROUTES.herd);
                  }}
                  className="min-h-12 px-4 py-3 rounded-xl bg-(--workspace-canvas) border border-(--workspace-border) hover:border-(--workspace-sage) hover:bg-(--workspace-subtle) text-left flex items-center justify-between gap-2 transition-colors"
                >
                  <div>
                    <div className="text-sm font-semibold">{sp.name}</div>
                    <div className="text-[11px] text-(--workspace-muted)">
                      {sp.maleLabel}s &amp; {sp.femaleLabel}s
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-(--workspace-sage) shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Keyboard Shortcuts Quick-Reference Modal (lazy: its table stays out of the boot chunk) */}
      {showShortcutsHelp && (
        <RouteErrorBoundary
          routeKey="shortcuts-help"
          routeLabel="Keyboard Shortcuts"
          onNavigateHome={() => setShowShortcutsHelp(false)}
        >
          <Suspense fallback={<RouteLoadingFallback label="Keyboard Shortcuts" />}>
            <ShortcutsHelpDialog
              dialogRef={shortcutsModalRef}
              onClose={() => setShowShortcutsHelp(false)}
              onOpenHelpDocs={() => {
                setShowShortcutsHelp(false);
                setShowHelpDocs(true);
              }}
              isRouteEnabled={isAppRouteEnabled}
            />
          </Suspense>
        </RouteErrorBoundary>
      )}

      {/* Global Quick-Jump Finder Modal (lazy: zero bytes until opened, zero hidden-module imports) */}
      {showQuickJump && !gettingStartedOpen && (
        <RouteErrorBoundary
          routeKey="quick-jump-finder"
          routeLabel="Quick-Jump Finder"
          onNavigateHome={() => setShowQuickJump(false)}
        >
          <Suspense fallback={null}>
            <QuickJumpDialog
              snapshot={snapshot}
              activeSpeciesName={activeSpeciesName}
              isRouteEnabled={isAppRouteEnabled}
              onClose={() => setShowQuickJump(false)}
              onSelectRoute={(nextRoute) => {
                setRoute(nextRoute);
              }}
              onSelectAnimal={(animalId, species, isCrossSpecies) => {
                // Match Herd list navigation path so Back returns to Herd cleanly.
                if (isCrossSpecies || (!activeSpeciesName && species)) {
                  store.selectSpeciesWorkspace(species, ROUTES.herd);
                  store.setSelectedAnimalId(animalId);
                } else {
                  store.setSelectedAnimalId(animalId);
                  setRoute(ROUTES.herd);
                }
                // After the dialog unmounts (and its trigger-focus RAF settles), land focus
                // predictably on the opened animal heading even when already on the Herd route.
                if (typeof window !== 'undefined' && typeof document !== 'undefined') {
                  window.requestAnimationFrame(() => {
                    window.requestAnimationFrame(() => {
                      const heading = document.querySelector<HTMLElement>('main h1,#page-title');
                      if (heading) {
                        if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
                        heading.focus({ preventScroll: true });
                      }
                    });
                  });
                }
              }}
              onSelectTask={(taskId, species, isCrossSpecies) => {
                if (isCrossSpecies || (!activeSpeciesName && species)) {
                  store.selectSpeciesWorkspace(species, ROUTES.tasks);
                  store.setHighlightedTaskId(taskId);
                } else {
                  store.setHighlightedTaskId(taskId);
                  setRoute(ROUTES.tasks);
                }
              }}
              onSelectMemo={(scope, species, isCrossSpecies) => {
                if (scope === 'all') {
                  store.openAllSpeciesMemo();
                } else if ((isCrossSpecies || !activeSpeciesName) && species) {
                  store.selectSpeciesWorkspace(species, ROUTES.memo);
                } else {
                  setRoute(ROUTES.memo);
                }
              }}
            />
          </Suspense>
        </RouteErrorBoundary>
      )}
    </>
  );
}
