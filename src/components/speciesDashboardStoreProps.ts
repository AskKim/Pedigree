/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Everything the Species Dashboard needs from the stored workspace, in one place.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * The dashboard's store seam: one narrow door onto the facades, and the few adapter calls its panels
 * take.
 *
 * The hub used to be wired field by field inside the boot-locked `src/App.tsx`: 46 attributes, each
 * one either a direct store method or a two-line adapter closing over the active species. The shell
 * therefore had to know which store key fed which callback, and the mapping was invisible to
 * everything except that one file.
 *
 * `SpeciesDashboardStore` is the screen's own `Pick` of the store — not the whole surface — so a panel
 * cannot reach a key the hub has no business with, and a key that fits no facade sends the decision
 * back to the facade groups. `buildSpeciesDashboardScreenProps` narrows the shell's facades to that
 * door and hands over the shell's own callbacks; the screen takes the store itself rather than forty
 * flat attributes.
 *
 * `bindSpeciesDashboardActions` is the other half: the few calls that are not a rename at all — the
 * `activeSpeciesName` first argument, the migration result its modal cannot take, the `.ICS` title
 * built from the snapshot and the silent summary-grid patch. Everything else is a plain `store.*`
 * call at its use site, so the hub keeps no flat action list of its own.
 */
import type {
  SpeciesHubBlockId,
  WorkspaceSnapshot,
  WorkspaceTask,
} from '../domain/models';
import type { SpeciesMigrationOptions } from '../domain/speciesMigration';
import type { ActiveSpeciesData, WorkspaceStore } from '../hooks/workspaceStore/storeFacades';
import type { ImportExportHubSection } from './ImportExportHubScreen';
import type { WorkspaceRoute } from '../hooks/workspaceStore/workspaceRoutes';
import type {
  WorkspaceStoreAnimalFacade,
  WorkspaceStoreBackupFacade,
  WorkspaceStoreCalendarFacade,
  WorkspaceStoreHusbandryFacade,
  WorkspaceStorePhotoFacade,
  WorkspaceStoreShellFacade,
  WorkspaceStoreSpeciesFacade,
  WorkspaceStoreSyncFacade,
} from '../hooks/workspaceStore/storeFacades';

/** The facade groups the shell hands the dashboard. */
type SpeciesDashboardStoreSources =
  Omit<WorkspaceStoreShellFacade, 'snapshot' | 'activeSpeciesData'> &
    WorkspaceStoreAnimalFacade &
    WorkspaceStorePhotoFacade &
    WorkspaceStoreBackupFacade &
    WorkspaceStoreSyncFacade &
    WorkspaceStoreSpeciesFacade &
    WorkspaceStoreCalendarFacade &
    WorkspaceStoreHusbandryFacade;

/**
 * The store keys the dashboard itself may reach: its own door through the facades, narrower than the
 * groups the shell hands over, so a panel cannot pick up a store key the hub has no business with.
 * A key that fits no facade means the facade groups need the decision, not this screen.
 */
export type SpeciesDashboardStore = Pick<
  WorkspaceStore,
  | 'activeSpeciesName'
  | 'updateSettings'
  | 'applySmartTaskEscalations'
  | 'assignAnimalToCage'
  | 'backupSyncStatus'
  | 'buildLocalDeltaJsonPayload'
  | 'completeBreedingTaskWithOutcome'
  | 'copyTaskAppLink'
  | 'deleteAllSpeciesRecords'
  | 'deleteCage'
  | 'deleteShow'
  | 'deleteSpeciesNonTestingData'
  | 'deleteSpeciesProfile'
  | 'deleteSpeciesTestingData'
  | 'deleteTask'
  | 'deviceId'
  | 'exportTasksToCalendar'
  | 'exportTimestampedSpeciesBackup'
  | 'highlightedCageId'
  | 'highlightedTaskId'
  | 'hydrateSnapshotForExport'
  | 'locateConflictsInHerd'
  | 'migrateAnimalsSpecies'
  | 'moveSpeciesHubBlock'
  | 'recalculateBreedingPostBirthTasks'
  | 'reconcileP2pOutboxOps'
  | 'reorderSpeciesHubBlocks'
  | 'rescheduleTask'
  | 'saveAnimal'
  | 'saveCage'
  | 'saveShow'
  | 'saveSpeciesProfile'
  | 'saveTask'
  | 'seedSpeciesSampleData'
  | 'setHighlightedCageId'
  | 'setHighlightedTaskId'
  | 'syncOperations'
  | 'togglePinSpeciesLanding'
  | 'toggleTaskCompleted'
  | 'updateSettings'
>;

/** The store, the snapshot the shell already holds, and the shell's own callbacks. */
interface SpeciesDashboardStorePropsSources {
  store: SpeciesDashboardStoreSources;
  snapshot: WorkspaceSnapshot;
  activeSpeciesData: ActiveSpeciesData;
  isPinned: boolean;
  navigate: (route: WorkspaceRoute) => void;
  openAnimal: (animalId: string) => void;
  openSettings: () => void;
  openImportExportHub?: ((section?: ImportExportHubSection) => void) | undefined;
  openHealthReference?: ((section?: 'all' | 'wikis' | 'pdfs') => void) | undefined;
}

/** What the dashboard screen takes: the facade door, the loaded snapshot and the shell's callbacks. */
export interface SpeciesDashboardStoreProps {
  store: SpeciesDashboardStore;
  snapshot: WorkspaceSnapshot;
  activeData: ActiveSpeciesData;
  isPinned: boolean;
  onNavigate: (route: WorkspaceRoute) => void;
  onOpenAnimal: (animalId: string) => void;
  onOpenSettings: () => void;
  onOpenImportExportHub?: ((section?: ImportExportHubSection) => void) | undefined;
  onOpenHealthReference?: ((section?: 'all' | 'wikis' | 'pdfs') => void) | undefined;
}

/** Narrows the shell's facades to the dashboard's door and hands over the shell's own callbacks. */
export function buildSpeciesDashboardScreenProps(
  sources: SpeciesDashboardStorePropsSources
): SpeciesDashboardStoreProps {
  const {
    store,
    snapshot,
    activeSpeciesData,
    isPinned,
    navigate,
    openAnimal,
    openSettings,
    openImportExportHub,
    openHealthReference,
  } = sources;

  return {
    store,
    snapshot,
    activeData: activeSpeciesData,
    isPinned,
    onNavigate: navigate,
    onOpenAnimal: openAnimal,
    onOpenSettings: openSettings,
    onOpenImportExportHub: openImportExportHub,
    onOpenHealthReference: openHealthReference,
  };
}

/**
 * The calls the dashboard's panels cannot take straight from the store: the ones that are not a
 * rename.
 *
 * The species the hub is on (moved and reordered blocks, conflict location), the migration whose
 * result the modal must not see, the `.ICS` title built from the snapshot, and the silent
 * summary-grid patch. They live here once, so no action is maintained as two copies.
 */
export function bindSpeciesDashboardActions(
  store: SpeciesDashboardStore,
  snapshot: WorkspaceSnapshot
) {
  const { activeSpeciesName } = store;

  return {
    onMigrateAnimalsSpecies: async (
      animalIds: string[],
      targetSpecies: string,
      options?: SpeciesMigrationOptions
    ) => {
      await store.migrateAnimalsSpecies(animalIds, targetSpecies, options);
    },
    onMoveHubBlock: (blockId: SpeciesHubBlockId, direction: 'up' | 'down' | 'top') => {
      void store.moveSpeciesHubBlock(activeSpeciesName, blockId, direction);
    },
    onReorderHubBlocks: (orderedIds: SpeciesHubBlockId[]) => {
      void store.reorderSpeciesHubBlocks(activeSpeciesName, orderedIds);
    },
    onExportTaskToCalendar: (task: WorkspaceTask) => {
      void import('../domain/calendarExport').then((calendarExport) =>
        store.exportTasksToCalendar(
          [task],
          calendarExport.formatSystemTaskTitle(task, snapshot.settings.calendarSync, snapshot)
        )
      );
    },
    onLocateConflicts: () => store.locateConflictsInHerd(activeSpeciesName),
  };
}
