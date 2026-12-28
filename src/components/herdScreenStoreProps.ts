/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Everything the herd registry needs from the stored workspace, in one place.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * The second consumer of `src/hooks/workspaceStore/storeFacades.ts`, after the species dashboard.
 *
 * `src/App.tsx` used to wire this screen with 37 attributes: store methods passed straight through,
 * the animal-editor and print paths wrapped in two-line adapters, and a settings patch hidden behind
 * `onToggleIncludePhotoOnPedigree`. The shell should not know which store key answers which prop, so
 * the mapping lives here: the input is a `Pick` intersection of the animal, photo, backup, sync,
 * species and husbandry facades (the herd registry reads no shell key — its snapshot arrives as an
 * argument), and the output is `HerdScreenStoreProps`, which hands the screen the store itself
 * rather than forty flat attributes.
 *
 * The wiring is a verbatim move out of `App.tsx`, `void` prefixes and the `undefined` second argument
 * of `saveAnimal` included: this is a seam, not a behavior change.
 */
import type { WorkspaceSnapshot } from '../domain/models';
import type { SpeciesMigrationOptions } from '../domain/speciesMigration';
import type {
  ActiveSpeciesData,
  WorkspaceStore,
} from '../hooks/workspaceStore/storeFacades';
import type {
  WorkspaceStoreAnimalFacade,
  WorkspaceStoreBackupFacade,
  WorkspaceStoreDataFacade,
  WorkspaceStoreHusbandryFacade,
  WorkspaceStorePhotoFacade,
  WorkspaceStoreSpeciesFacade,
  WorkspaceStoreSyncFacade,
} from '../hooks/workspaceStore/storeFacades';

/** The facade groups the shell hands the herd registry. */
type HerdScreenStoreSources = WorkspaceStoreAnimalFacade &
  WorkspaceStorePhotoFacade &
  WorkspaceStoreBackupFacade &
  WorkspaceStoreDataFacade &
  WorkspaceStoreSyncFacade &
  WorkspaceStoreSpeciesFacade &
  WorkspaceStoreHusbandryFacade;

/**
 * The store keys the herd registry itself may reach: its own door through the facades, narrower
 * than the groups the shell hands over, so the screen cannot reach a shell, calendar or sync key it
 * never shows. A key that fits no facade means the facade groups need the decision, not this screen.
 */
export type HerdScreenStore = Pick<
  WorkspaceStore,
  | 'addCareLog'
  | 'addOptimizedAnimalPhotos'
  | 'archiveAnimals'
  | 'restoreAnimalsForUndo'
  | 'coldStoreBundles'
  | 'deleteAnimal'
  | 'deleteAnimalPhoto'
  | 'deleteAnimalsBatch'
  | 'deleteColdStoreBundle'
  | 'deleteCareLog'
  | 'deleteSpeciesTestingData'
  | 'deleteWoolHarvest'
  | 'downloadColdStoreBundle'
  | 'forgetPhoto'
  | 'ignoreAnimalConflicts'
  | 'loadAnimalPhotoDataUrl'
  | 'loadAnimalPhotoDataUrlsBatch'
  | 'migrateAnimalsSpecies'
  | 'offloadAnimalsToColdStore'
  | 'opfsSupported'
  | 'openGrowthCompareForAnimals'
  | 'requestedHerdConflictNonce'
  | 'resetDatabaseConnection'
  | 'restoreAnimalConflictAlert'
  | 'restoreColdStoreBundle'
  | 'saveAnimal'
  | 'saveSpeciesProfile'
  | 'saveWoolHarvest'
  | 'selectedAnimalId'
  | 'setPrimaryAnimalPhoto'
  | 'setSelectedAnimalId'
  | 'updateAnimalPhotoCaption'
  | 'updateCareLog'
  | 'updateSettings'
>;

/** The store, the snapshot the shell already holds, and the shell's own navigation callbacks. */
interface HerdScreenStorePropsSources {
  store: HerdScreenStoreSources;
  snapshot: WorkspaceSnapshot;
  activeSpeciesData: ActiveSpeciesData;
  openPedigree: (animalId: string) => void;
  openBreeding: (animalId: string) => void;
  requestedWithdrawalFocusNonce: number;
  consumeWithdrawalFocus: () => void;
  openBench: () => void;
  openELegs: () => void;
  isConstrainedDevice: boolean;
  openHealthReference?: ((section?: 'all' | 'wikis' | 'pdfs') => void) | undefined;
  openImportExportHub?: ((section?: import('./ImportExportHubScreen').ImportExportHubSection) => void) | undefined;
}

/** What the herd registry takes: the store door, the loaded snapshot and the shell's callbacks. */
interface HerdScreenStoreProps {
  store: HerdScreenStore;
  snapshot: WorkspaceSnapshot;
  activeData: ActiveSpeciesData;
  onOpenPedigreeForAnimal: (animalId: string) => void;
  onStartBreedingForAnimal: (animalId: string) => void;
  requestedWithdrawalFocusNonce?: number | undefined;
  onConsumeWithdrawalFocus?: (() => void) | undefined;
  onOpenBench: () => void;
  onOpenELegs?: (() => void) | undefined;
  isConstrainedDevice?: boolean | undefined;
  onOpenHealthReference?: ((section?: 'all' | 'wikis' | 'pdfs') => void) | undefined;
  onOpenImportExportHub?: ((section?: import('./ImportExportHubScreen').ImportExportHubSection) => void) | undefined;
}

/** Narrows the shell's facades to the herd registry's door and hands over the shell's callbacks. */
export function buildHerdScreenProps(
  sources: HerdScreenStorePropsSources
): HerdScreenStoreProps {
  const {
    store,
    snapshot,
    activeSpeciesData,
    openPedigree,
    openBreeding,
    requestedWithdrawalFocusNonce,
    consumeWithdrawalFocus,
    openBench,
    openELegs,
    isConstrainedDevice,
    openHealthReference,
    openImportExportHub,
  } = sources;

  return {
    store,
    snapshot,
    activeData: activeSpeciesData,
    onOpenPedigreeForAnimal: openPedigree,
    onStartBreedingForAnimal: openBreeding,
    requestedWithdrawalFocusNonce,
    onConsumeWithdrawalFocus: consumeWithdrawalFocus,
    onOpenBench: openBench,
    onOpenELegs: openELegs,
    isConstrainedDevice,
    onOpenHealthReference: openHealthReference,
    onOpenImportExportHub: openImportExportHub,
  };
}

/**
 * The calls the herd registry cannot take straight from the store: the ones that are not a rename.
 *
 * The animal editor's `undefined` second argument, the four `void` wrappers over results nothing
 * awaits, the migration result its modal cannot see, and the two silent settings patches. They live
 * here once, so no adapter is maintained as a second copy beside the screen.
 */
export function bindHerdScreenActions(store: HerdScreenStore) {
  return {
    onSaveAnimal: (
      draft: Parameters<HerdScreenStore['saveAnimal']>[0],
      pendingPhotos?: Parameters<HerdScreenStore['saveAnimal']>[2]
    ) => store.saveAnimal(draft, undefined, pendingPhotos),
    onDeleteAnimal: (animal: Parameters<HerdScreenStore['deleteAnimal']>[0]) =>
      store.deleteAnimal(animal),
    onDeleteAnimalsBatch: (animalIds: string[]) => {
      void store.deleteAnimalsBatch(animalIds);
    },
    onMigrateAnimalsSpecies: async (
      animalIds: string[],
      targetSpecies: string,
      options?: SpeciesMigrationOptions
    ) => {
      await store.migrateAnimalsSpecies(animalIds, targetSpecies, options);
    },
    onToggleIncludePhotoOnPedigree: (include: boolean) => {
      void store.updateSettings({ includePhotoOnPedigree: include }, { silent: true });
    },
    onDeleteCareLog: (id: string) => {
      void store.deleteCareLog(id);
    },
    onIgnoreConflicts: (
      animalId: string,
      kinds: Parameters<HerdScreenStore['ignoreAnimalConflicts']>[1]
    ) => {
      void store.ignoreAnimalConflicts(animalId, kinds);
    },
    onRestoreConflictAlert: (
      animalId: string,
      kinds?: Parameters<HerdScreenStore['restoreAnimalConflictAlert']>[1]
    ) => {
      void store.restoreAnimalConflictAlert(animalId, kinds);
    },
    onUpdateSettings: (
      patch: Parameters<HerdScreenStore['updateSettings']>[0],
      options?: Parameters<HerdScreenStore['updateSettings']>[1]
    ) => {
      void store.updateSettings(patch, options);
    },
  };
}
