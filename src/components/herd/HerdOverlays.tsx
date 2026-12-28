/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Everything the herd page opens over itself — the sample-data question, the
 * animal editor, cold store, the print preview, species migration, wool harvests and the E-Leg
 * certificate lightbox.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Section extracted verbatim from `HerdScreen.tsx` on 2026-12-02 (IMP-559). The screen owns every
 * modal's open state and callbacks; this module only renders the same overlays, in the same order.
 */

import type { Dispatch, RefObject, SetStateAction } from 'react';
import { DialogShell } from '../DialogShell';
import { lazyNamedRoute } from '@utils/lazyRoute';
import type { ComponentProps } from 'react';
import type {
  Animal,
  CareLog,
  PedigreeGenerationDepth,
  SpeciesProfile,
  WeightUnit,
  WorkspaceSettings,
  WorkspaceSnapshot,
} from '../../domain/models';
import type { AnimalSaveDraft } from '../../domain/animalConflicts';
import type { BatchPrintOptions } from '../../domain/batchPrint';
import type { BreederShowcaseLayoutMode } from '../../domain/breederShowcase';
import { generateBreederShowcaseHtml } from '../../domain/breederShowcase';

type BreederShowcaseOptions = NonNullable<Parameters<typeof generateBreederShowcaseHtml>[1]>;
import { isAppRouteEnabled } from '../../app/ModuleHider';
import { isModulePanelOn } from '../../app/moduleHiderIds';
import { cleanWorkspacePersonName } from '../../domain/models';
import type { OptimizedImagePayload } from '../../domain/imageOptimizationSpec';
import type { PedigreePrintOptions } from '../../domain/syncAndExports';
import { buildEffectivePedigreePrintOptions } from '../../domain/syncAndExports';
import type { ShareablePedigreeCardOptions } from '../../domain/shareablePedigreeCard';
import type { SpeciesMigrationOptions } from '../../domain/speciesMigration';
import type { ThermalCageCardOptions } from '../../domain/syncAndExports/thermalCageCard';
import { generatePetBirthCertificateHtml } from '../../domain/alternativeCertificates';

type PetBirthCertificateOptions = NonNullable<Parameters<typeof generatePetBirthCertificateHtml>[4]>;
type Setter<T> = (value: T | ((prev: T) => T)) => void;
import { ColorGeneticsNotice } from '../ColorGeneticsNotice';
import { HerdBatchPrintPreview } from './HerdBatchPrintPreview';
import type { HerdScreenStore } from '../herdScreenStoreProps';
import { HerdLegLightbox } from './HerdLegLightbox';
import { HerdModalSuspenseBoundary } from './HerdModalSuspenseBoundary';
import { useRef, useState } from 'react';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import {
  loadThermalLabelPreset,
  resolveThermalPresetOptions,
  saveThermalLabelPreset,
  type ThermalLabelPresetId,
} from '../../domain/syncAndExports/thermalLabelPresets';
import { ThermalLabelPresetChips } from './ThermalLabelPresetChips';

const AnimalEditorModal = lazyNamedRoute<ComponentProps<typeof import('../AnimalEditorModal')['AnimalEditorModal']>>(() => import('../AnimalEditorModal'), 'AnimalEditorModal', 'Animal Editor');
const PrintPreviewModal = lazyNamedRoute<ComponentProps<typeof import('../PrintPreviewModal')['PrintPreviewModal']>>(() => import('../PrintPreviewModal'), 'PrintPreviewModal', 'Print Preview');
const ColdStoreModal = lazyNamedRoute<ComponentProps<typeof import('../ColdStoreModal')['ColdStoreModal']>>(() => import('../ColdStoreModal'), 'ColdStoreModal', 'Offloaded animals');
const SpeciesMigrationModal = lazyNamedRoute<ComponentProps<typeof import('../SpeciesMigrationModal')['SpeciesMigrationModal']>>(() => import('../SpeciesMigrationModal'), 'SpeciesMigrationModal', 'Species Migration');
const SpeciesEditorModal = lazyNamedRoute<ComponentProps<typeof import('../SpeciesEditorModal')['SpeciesEditorModal']>>(() => import('../SpeciesEditorModal'), 'SpeciesEditorModal', 'Species Settings');

export type PreviewDocument = {
  title: string;
  filename: string;
  html: string;
  isPedigree?: boolean | undefined;
  isShowcase?: boolean | undefined;
  hasGenetics?: boolean | undefined;
  pedigreeSubject?: Animal | undefined;
  cageCardSubject?: Animal | undefined;
  birthCertSubject?: Animal | undefined;
};

export interface HerdOverlaysDeps {
  allAnimals: Animal[];
  animals: Animal[];
  cages: import('../../hooks/workspaceStore/storeFacades').ActiveSpeciesData['cages'];
  shows: import('../../hooks/workspaceStore/storeFacades').ActiveSpeciesData['shows'];
  careLogs: import('../../hooks/workspaceStore/storeFacades').ActiveSpeciesData['careLogs'];
  woolHarvests: import('../../hooks/workspaceStore/storeFacades').ActiveSpeciesData['woolHarvests'];
  speciesProfile: import('../../hooks/workspaceStore/storeFacades').ActiveSpeciesData['speciesProfile'];
  primaryPhotoByAnimalId: import('../../hooks/workspaceStore/storeFacades').ActiveSpeciesData['primaryPhotoByAnimalId'];
  isConstrainedDevice: boolean;
  appBaseUrl: string;
  batchHydratedPhotos: Record<string, string>;
  batchPhotoHydrating: boolean;
  batchPrintOptions: BatchPrintOptions;
  batchPrintSubjects: Animal[] | null;
  birthCertOptions: { companionFamilyName: string; keepsakeMessage: string; includePrimaryPhoto: boolean; };
  buildBreederShowcaseFileName: (workspaceName: string | undefined, speciesName?: string | undefined, dateIso?: string) => string;
  buildShareablePedigreeCardFileName: (subject: Animal) => string;
  closeELegLightbox: () => void;
  eLegLightbox: { imageUrl: string; title: string; subtitle?: string | undefined; } | null;
  eLegLightboxRef: RefObject<HTMLDivElement | null>;
  editingAnimal: Animal | null;
  editingAnimalCareLogs: CareLog[];
  effectiveWeightUnit: WeightUnit;
  familyPortraitPhotosByAnimalId: Record<string, string>;
  finishSampleAsk: (removeFirst: boolean) => Promise<void>;
  generateBreederShowcaseHtml: (snapshot: WorkspaceSnapshot, options?: BreederShowcaseOptions) => string;
  generateFormalPedigreeHtml: (subject: Animal, allAnimals: Animal[], speciesProfiles: SpeciesProfile[], settings: WorkspaceSettings, generations?: PedigreeGenerationDepth, primaryPhotoDataUrl?: string | undefined, printOptions?: PedigreePrintOptions | undefined) => string;
  generatePetBirthCertificateHtml: (animal: Animal, allAnimals: Animal[], speciesProfiles: SpeciesProfile[], settings: WorkspaceSettings, options?: PetBirthCertificateOptions | undefined) => string;
  generateShareablePedigreeCardHtml: (subject: Animal, allAnimals: Animal[], speciesProfiles: SpeciesProfile[], settings: WorkspaceSettings, generations?: PedigreeGenerationDepth, primaryPhotoDataUrl?: string | undefined, options?: ShareablePedigreeCardOptions | undefined) => string;
  generateThermalCageCardHtml: (animal: Animal, allAnimals: Animal[], speciesProfiles: SpeciesProfile[], settings: WorkspaceSettings, options?: ThermalCageCardOptions | undefined) => string;
  hydratedPedigreePhoto: { photoId: string; dataUrl: string; } | null;
  includeThermalCageCardQr: boolean;
  migrationModalState: { mode: "multi-select" | "single"; animalIds: string[]; } | null;
  onDeleteAnimal: (animal: Animal) => void;
  onDismissSampleBeforeAdd: () => void;
  onMigrateAnimalsSpecies: (animalIds: string[], targetSpecies: string, options?: SpeciesMigrationOptions | undefined) => Promise<void>;
  onOpenImportExportHub?: ((section?: import('../ImportExportHubScreen').ImportExportHubSection) => void) | undefined;
  onSaveAnimal: (draft: AnimalSaveDraft, pendingPhotos?: (OptimizedImagePayload & { caption?: string | undefined; })[] | undefined) => Promise<string | null>;
  onUpdateSettings: (patch: Partial<WorkspaceSettings>, options?: { silent?: boolean | undefined; } | undefined) => void;
  pedigreeDocMode: "formal_certificate" | "shareable_card";
  pedigreeIncludePhotoOverride: boolean;
  pedigreePrintOptions: PedigreePrintOptions;
  previewDoc: PreviewDocument | null;
  setBatchHydratedPhotos: Dispatch<SetStateAction<Record<string, string>>>;
  setBatchPhotoHydrating: Dispatch<SetStateAction<boolean>>;
  setBatchPrintOptions: Dispatch<SetStateAction<BatchPrintOptions>>;
  setBatchPrintSubjects: Dispatch<SetStateAction<Animal[] | null>>;
  setBirthCertOptions: Dispatch<SetStateAction<{ companionFamilyName: string; keepsakeMessage: string; includePrimaryPhoto: boolean; }>>;
  setCheckedIds: Setter<string[]>;
  setFamilyPortraitPhotosByAnimalId: Dispatch<SetStateAction<Record<string, string>>>;
  setHydratedPedigreePhoto: Dispatch<SetStateAction<{ photoId: string; dataUrl: string; } | null>>;
  setIncludeThermalCageCardQr: Dispatch<SetStateAction<boolean>>;
  setMigrationModalState: Dispatch<SetStateAction<{ mode: "multi-select" | "single"; animalIds: string[]; } | null>>;
  setPedigreeDocMode: Dispatch<SetStateAction<"formal_certificate" | "shareable_card">>;
  setPedigreeIncludePhotoOverride: Dispatch<SetStateAction<boolean>>;
  setPedigreePrintOptions: Dispatch<SetStateAction<PedigreePrintOptions>>;
  setPreviewDoc: Dispatch<SetStateAction<PreviewDocument | null>>;
  setShowAnimalModal: Dispatch<SetStateAction<boolean>>;
  setShowColdStoreModal: Dispatch<SetStateAction<boolean>>;
  setShowcaseOptions: Dispatch<SetStateAction<{ scopeAllSpecies: boolean; includePhotos: boolean; includeGenotypes: boolean; layoutMode: BreederShowcaseLayoutMode; }>>;
  settings: WorkspaceSettings;
  showAnimalModal: boolean;
  showColdStoreModal: boolean;
  showSampleBeforeAdd: boolean;
  showSpeciesSettings: boolean;
  setShowSpeciesSettings: Dispatch<SetStateAction<boolean>>;
  showcaseHydratedPhotos: Record<string, string>;
  showcaseOptions: { scopeAllSpecies: boolean; includePhotos: boolean; includeGenotypes: boolean; layoutMode: BreederShowcaseLayoutMode; };
  snapshot: WorkspaceSnapshot;
  speciesProfiles: SpeciesProfile[];
  speciesSampleRecordCount: number;
  store: HerdScreenStore;
}

export type HerdOverlaysProps = HerdOverlaysDeps;

export function HerdOverlays({ deps }: { deps: HerdOverlaysDeps }) {
  const {
    previewDoc,
    settings,
    showcaseOptions,
    birthCertOptions,
    speciesProfiles,
    speciesProfile,
    store,
    setShowAnimalModal,
    speciesSampleRecordCount,
    onUpdateSettings,
    allAnimals,
    setShowcaseOptions,
    appBaseUrl,
    setShowSpeciesSettings,
    setBirthCertOptions,
    migrationModalState,
    batchPrintSubjects,
    snapshot,
    setFamilyPortraitPhotosByAnimalId,
    pedigreeIncludePhotoOverride,
    setHydratedPedigreePhoto,
    includeThermalCageCardQr,
    showcaseHydratedPhotos,
    setMigrationModalState,
    primaryPhotoByAnimalId,
  } = deps;
  const { setShowColdStoreModal, onOpenImportExportHub, hydratedPedigreePhoto, pedigreePrintOptions, showSampleBeforeAdd, showColdStoreModal, pedigreeDocMode, finishSampleAsk, animals, setPreviewDoc, eLegLightbox, shows } = deps;
  // The sample question is a real dialog, so it takes the same trap, `inert` background, scroll lock
  // and focus restore as the Add Rabbit editor behind it. Escape closes the question and returns
  // focus to Add Rabbit, leaving the sample records in place. The hook returns early while closed.
  // Safe first focus: a stray Enter must keep both, never remove the sample herd.
  const keepBothRef = useRef<HTMLButtonElement | null>(null);
  const sampleBeforeAddDialogRef = useAccessibleDialog({
    isOpen: showSampleBeforeAdd,
    onClose: deps.onDismissSampleBeforeAdd,
    initialFocusRef: keepBothRef,
  });
  const [thermalLabelPreset, setThermalLabelPreset] = useState<ThermalLabelPresetId | null>(() =>
    loadThermalLabelPreset()
  );
  const qrCodesEnabled = isAppRouteEnabled('qr-codes');
  const thermalQrAllowed = qrCodesEnabled && Boolean(appBaseUrl);
  const handleSelectThermalPreset = (presetId: ThermalLabelPresetId) => {
    setThermalLabelPreset(presetId);
    saveThermalLabelPreset(presetId);
    if (presetId === 'qr-barn-card' && thermalQrAllowed) {
      deps.setIncludeThermalCageCardQr(true);
    } else if (presetId !== 'qr-barn-card') {
      deps.setIncludeThermalCageCardQr(false);
    }
  };
  const handleToggleThermalQr = (next: boolean) => {
    deps.setIncludeThermalCageCardQr(next);
    if (thermalLabelPreset) {
      const presetOpts = resolveThermalPresetOptions(thermalLabelPreset, thermalQrAllowed);
      if (Boolean(presetOpts.includeQrCode) !== next) {
        setThermalLabelPreset(null);
      }
    }
  };
  return (
    <>
{showSampleBeforeAdd && (
  <div className="fixed inset-0 kb-overlay z-(--z-modal) flex items-center justify-center bg-black/50">
    <DialogShell
      dialogRef={sampleBeforeAddDialogRef}
      ariaLabelledBy="sample-before-add-title"
      tabIndex={undefined}
      className="w-full max-w-md rounded-2xl bg-[var(--workspace-surface)] border border-[var(--workspace-border)] p-5 space-y-3"
    >
      <h2 id="sample-before-add-title" className="font-display text-lg font-semibold">
        Sample {speciesProfile.name.toLowerCase()} data is still here
      </h2>
      <p className="text-xs text-[var(--workspace-muted)]">
        This species holds {speciesSampleRecordCount.toLocaleString()} sample{' '}
        {speciesSampleRecordCount === 1 ? 'record' : 'records'}. Remove them before you add your
        own {speciesProfile.name.toLowerCase()}, or keep both? Only records that came with the
        sample herd are removed — your own are never touched.
      </p>
      <div className="flex flex-col gap-2 pt-1">
        <button
          type="button"
          onClick={() => void finishSampleAsk(true)}
          className="min-h-[44px] rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold"
        >
          Remove {speciesSampleRecordCount.toLocaleString()} sample{' '}
          {speciesSampleRecordCount === 1 ? 'record' : 'records'}, then add
        </button>
        <button
          ref={keepBothRef}
          type="button"
          onClick={() => void finishSampleAsk(false)}
          className="min-h-[44px] rounded-xl border border-[var(--workspace-border)] text-xs font-medium"
        >
          Keep both
        </button>
      </div>
    </DialogShell>
  </div>
)}

{deps.showAnimalModal && (
  <HerdModalSuspenseBoundary
    routeKey="herd-animal-editor"
    label="Animal Editor"
    onClose={() => setShowAnimalModal(false)}
  >
    <AnimalEditorModal
      initialAnimal={deps.editingAnimal}
      workspaceRestoreAtIso={settings.lastRestoreMeta?.restoredAtIso}
      speciesProfile={speciesProfile}
      speciesAnimals={animals}
      speciesCages={deps.cages}
      animalCareLogs={deps.editingAnimalCareLogs}
      animalShows={shows}
      preferredUnit={deps.effectiveWeightUnit}
      currencyCode={settings.currencyCode}
      optimizationPresetId={settings.imageOptimizationPreset}
      defaultBreederName={settings.breederName}
      defaultOwnerName={cleanWorkspacePersonName(settings.workspaceName)}
      opfsSupported={Boolean(store.opfsSupported)}
      autoOffloadRetiredToOpfs={Boolean(settings.autoOffloadRetiredToOpfs)}
      onSave={deps.onSaveAnimal}
      onOffloadRetiredAnimal={
        store.offloadAnimalsToColdStore
          ? async (animalId) => {
              await store.offloadAnimalsToColdStore([animalId]);
            }
          : undefined
      }
      onSetAutoOffloadRetired={
        onUpdateSettings
          ? (enabled) => onUpdateSettings({ autoOffloadRetiredToOpfs: enabled }, { silent: true })
          : undefined
      }
      onDelete={deps.onDeleteAnimal}
      deleteSnapshot={() => snapshot}
      quickAddSnapshot={snapshot}
      onQuickAddRefresh={() => store.resetDatabaseConnection()}
      onArchive={async (animal) => {
        setShowAnimalModal(false);
        await store.archiveAnimals([animal.id], true);
      }}
      onRememberWeightUnit={
        store.saveSpeciesProfile
          ? async (unit) => {
              const saveSpeciesProfile = store.saveSpeciesProfile;
              if (saveSpeciesProfile) {
                await saveSpeciesProfile({ ...speciesProfile, preferredUnit: unit });
              }
            }
          : undefined
      }
      onOpenSpeciesSettings={() => {
        setShowAnimalModal(false);
        setShowSpeciesSettings(true);
      }}
      onOpenRecoveryBackups={
        onOpenImportExportHub
          ? () => {
              setShowAnimalModal(false);
              onOpenImportExportHub?.('backup');
            }
          : undefined
      }
      onOpenExistingAnimal={(animalId) => {
        setShowAnimalModal(false);
        store.setSelectedAnimalId(animalId);
      }}
      onClose={() => setShowAnimalModal(false)}
    />
  </HerdModalSuspenseBoundary>
)}

{deps.showSpeciesSettings && (
  <HerdModalSuspenseBoundary
    routeKey="herd-species-settings"
    label="Species Settings"
    onClose={() => setShowSpeciesSettings(false)}
  >
    <SpeciesEditorModal
      initialProfile={speciesProfile}
      existingNames={speciesProfiles.map((profile) => profile.name)}
      recordCount={animals.length}
      speciesAnimals={animals}
      onSave={store.saveSpeciesProfile}
      onClose={() => setShowSpeciesSettings(false)}
    />
  </HerdModalSuspenseBoundary>
)}

{showColdStoreModal && (
  <HerdModalSuspenseBoundary
    routeKey="herd-archived-herds"
    label="Offloaded animals"
    onClose={() => setShowColdStoreModal(false)}
  >
    <ColdStoreModal
      isOpen={showColdStoreModal}
      opfsSupported={Boolean(store.opfsSupported)}
      coldBundles={store.coldStoreBundles ?? []}
      autoOffloadEnabled={Boolean(settings.autoOffloadRetiredToOpfs)}
      onToggleAutoOffload={(enabled) =>
        onUpdateSettings?.({ autoOffloadRetiredToOpfs: enabled }, { silent: true })
      }
      onRestoreArchive={async (coldKey, opts) => {
        if (store.restoreColdStoreBundle) {
          await store.restoreColdStoreBundle(coldKey, opts);
        }
      }}
      onDownloadArchive={async (coldKey) => {
        if (store.downloadColdStoreBundle) {
          await store.downloadColdStoreBundle(coldKey);
        }
      }}
      onDeleteArchive={async (coldKey) => {
        if (store.deleteColdStoreBundle) {
          await store.deleteColdStoreBundle(coldKey);
        }
      }}
      onPeekArchive={async (coldKey) => {
        const { loadOpfsColdBundle } = await import('../../app/ports/opfsStorage');
        const loaded = await loadOpfsColdBundle(coldKey, settings);
        return loaded?.unpacked ?? null;
      }}
      onClose={() => setShowColdStoreModal(false)}
    />
  </HerdModalSuspenseBoundary>
)}

{migrationModalState && (
  <HerdModalSuspenseBoundary
    routeKey="herd-species-migration"
    label="Species Migration"
    onClose={() => setMigrationModalState(null)}
  >
    <SpeciesMigrationModal
      snapshot={snapshot}
      sourceSpecies={speciesProfile.name}
      directAnimalIds={migrationModalState.animalIds}
      mode={migrationModalState.mode}
      onConfirmMigrate={async (ids, target, options) => {
        await deps.onMigrateAnimalsSpecies(ids, target, options);
        deps.setCheckedIds([]);
      }}
      onClose={() => setMigrationModalState(null)}
    />
  </HerdModalSuspenseBoundary>
)}

{previewDoc && (() => {
  const resolvedPedigreeSubject = previewDoc.pedigreeSubject;
  const previewFilename = previewDoc.filename;
  const resolvedBirthCertSubject = previewDoc.birthCertSubject;
  const resolvedSubjectForPhoto = resolvedPedigreeSubject ?? resolvedBirthCertSubject;
  const shouldUseSubjectPhoto = resolvedPedigreeSubject
    ? pedigreeIncludePhotoOverride
    : resolvedBirthCertSubject
      ? birthCertOptions.includePrimaryPhoto
      : false;
  const resolvedSubjectPhoto =
    resolvedSubjectForPhoto && shouldUseSubjectPhoto
      ? (() => {
          const primaryRec = primaryPhotoByAnimalId.get(resolvedSubjectForPhoto.id);
          if (!primaryRec) return undefined;
          return (
            primaryRec.dataUrl ||
            (hydratedPedigreePhoto?.photoId === primaryRec.id
              ? hydratedPedigreePhoto.dataUrl
              : primaryRec.thumbnailDataUrl)
          );
        })()
      : undefined;
  const resolvedPedigreePhoto = resolvedPedigreeSubject ? resolvedSubjectPhoto : undefined;
  const isShareableCard =
    Boolean(resolvedPedigreeSubject) && pedigreeDocMode === 'shareable_card';
  const woolModuleVisible = isModulePanelOn('wool');
  const effectivePedigreeOptions: PedigreePrintOptions = buildEffectivePedigreePrintOptions(
    pedigreePrintOptions,
    shows,
    deps.careLogs,
    deps.woolHarvests,
    woolModuleVisible,
    deps.familyPortraitPhotosByAnimalId
  );
  const showcaseSnapshot: WorkspaceSnapshot | null = previewDoc.isShowcase
    ? {
        ...snapshot,
        animalPhotos: snapshot.animalPhotos.map((p) =>
          !p.dataUrl && showcaseHydratedPhotos[p.id]
            ? { ...p, dataUrl: showcaseHydratedPhotos[p.id] }
            : p
        ),
      }
    : null;
  const showcaseSpeciesFilter = showcaseOptions.scopeAllSpecies
    ? undefined
    : speciesProfile.name;
  return (
    <HerdModalSuspenseBoundary
      routeKey="herd-print-preview"
      label="Print Preview"
      onClose={() => {
        setPreviewDoc(null);
        setHydratedPedigreePhoto(null);
        setFamilyPortraitPhotosByAnimalId({});
      }}
    >
      <PrintPreviewModal
        title={
          isShareableCard && resolvedPedigreeSubject
            ? `Shareable Pedigree Card — ${resolvedPedigreeSubject.name}`
            : previewDoc.isShowcase
              ? `Breeder Showcase — ${showcaseSpeciesFilter || 'All Species'} For Sale`
              : previewDoc.title
        }
        filename={
          isShareableCard && resolvedPedigreeSubject
            ? deps.buildShareablePedigreeCardFileName(resolvedPedigreeSubject)
            : previewDoc.isShowcase
              ? deps.buildBreederShowcaseFileName(settings.workspaceName, showcaseSpeciesFilter)
              : previewDoc.filename
        }
        htmlContent={
          resolvedPedigreeSubject
            ? isShareableCard
              ? deps.generateShareablePedigreeCardHtml(
                  resolvedPedigreeSubject,
                  allAnimals,
                  speciesProfiles,
                  settings,
                  settings.defaultGenerations,
                  resolvedPedigreePhoto,
                  {
                    ...effectivePedigreeOptions,
                    appBaseUrl: appBaseUrl,
                    includeQrCode: Boolean(appBaseUrl),
                  }
                )
              : deps.generateFormalPedigreeHtml(
                  resolvedPedigreeSubject,
                  allAnimals,
                  speciesProfiles,
                  settings,
                  settings.defaultGenerations,
                  resolvedPedigreePhoto,
                  effectivePedigreeOptions
                )
            : resolvedBirthCertSubject
              ? deps.generatePetBirthCertificateHtml(
                  resolvedBirthCertSubject,
                  allAnimals,
                  speciesProfiles,
                  settings,
                  {
                    primaryPhotoDataUrl: resolvedSubjectPhoto,
                    companionFamilyName: birthCertOptions.companionFamilyName,
                    keepsakeMessage: birthCertOptions.keepsakeMessage,
                  }
                )
              : previewDoc.cageCardSubject
                ? (() => {
                    const presetOpts = thermalLabelPreset
                      ? resolveThermalPresetOptions(thermalLabelPreset, thermalQrAllowed)
                      : {};
                    return deps.generateThermalCageCardHtml(
                      previewDoc.cageCardSubject,
                      allAnimals,
                      speciesProfiles,
                      settings,
                      {
                        ...presetOpts,
                        includeQrCode: thermalLabelPreset
                          ? thermalQrAllowed && Boolean(presetOpts.includeQrCode)
                          : thermalQrAllowed && includeThermalCageCardQr,
                        appBaseUrl: appBaseUrl,
                      }
                    );
                  })()
                : showcaseSnapshot
                  ? deps.generateBreederShowcaseHtml(showcaseSnapshot, {
                      speciesName: showcaseSpeciesFilter,
                      includePhotos: showcaseOptions.includePhotos,
                      preferThumbnails: deps.isConstrainedDevice,
                      includePedigreeSummary: true,
                      includeGenotypes: showcaseOptions.includeGenotypes,
                      includeContactInfo: true,
                      layoutMode: showcaseOptions.layoutMode,
                      appBaseUrl: appBaseUrl,
                      includeQrCode: Boolean(appBaseUrl),
                      woolModuleVisible,
                    })
                  : previewDoc.html
        }
        includePrimaryPhoto={
          previewDoc.isPedigree
            ? pedigreeIncludePhotoOverride
            : resolvedBirthCertSubject
              ? birthCertOptions.includePrimaryPhoto
              : previewDoc.isShowcase
                ? showcaseOptions.includePhotos
                : undefined
        }
        onToggleIncludePrimaryPhoto={
          previewDoc.isPedigree
            ? deps.setPedigreeIncludePhotoOverride
            : resolvedBirthCertSubject
              ? (inc) => setBirthCertOptions((prev) => ({ ...prev, includePrimaryPhoto: inc }))
              : previewDoc.isShowcase
                ? (inc) => setShowcaseOptions((prev) => ({ ...prev, includePhotos: inc }))
                : undefined
        }
        includeCageCardQr={
          previewDoc.cageCardSubject && qrCodesEnabled
            ? thermalLabelPreset
              ? thermalQrAllowed && Boolean(resolveThermalPresetOptions(thermalLabelPreset, thermalQrAllowed).includeQrCode)
              : includeThermalCageCardQr
            : undefined
        }
        onToggleIncludeCageCardQr={
          previewDoc.cageCardSubject && qrCodesEnabled
            ? handleToggleThermalQr
            : undefined
        }
        pedigreePrintOptions={previewDoc.isPedigree ? pedigreePrintOptions : undefined}
        onChangePedigreePrintOptions={
          previewDoc.isPedigree ? deps.setPedigreePrintOptions : undefined
        }
        pedigreeDocMode={previewDoc.isPedigree ? pedigreeDocMode : undefined}
        onChangePedigreeDocMode={
          previewDoc.isPedigree ? deps.setPedigreeDocMode : undefined
        }
        breederLogoDataUrl={previewDoc.isPedigree ? settings.breederLogoDataUrl : undefined}
        onUpdateBreederLogo={
          previewDoc.isPedigree && onUpdateSettings
            ? (dataUrl) => onUpdateSettings({ breederLogoDataUrl: dataUrl }, { silent: true })
            : undefined
        }
        onDownloadPdf={
          resolvedPedigreeSubject && !isShareableCard
            ? async () => {
                const { buildAndDownloadPedigreePdf } = await import('../../app/pedigreePdfActions');
                await buildAndDownloadPedigreePdf({
                  subject: resolvedPedigreeSubject,
                  allAnimals: allAnimals,
                  speciesProfiles: speciesProfiles,
                  settings: settings,
                  generations: settings.defaultGenerations,
                  printOptions: effectivePedigreeOptions,
                  primaryPhotoDataUrl: resolvedPedigreePhoto,
                  pdfFilename: `${previewFilename.replace(/\.html?$/i, '')}.pdf`,
                });
              }
            : resolvedBirthCertSubject
              ? async () => {
                  const { buildAndDownloadPetBirthCertificatePdf } =
                    await import('../../app/pedigreePdfActions');
                  await buildAndDownloadPetBirthCertificatePdf({
                    animal: resolvedBirthCertSubject,
                    allAnimals: allAnimals,
                    speciesProfiles: speciesProfiles,
                    settings: settings,
                    options: {
                      companionFamilyName:
                        resolvedBirthCertSubject.buyerName || birthCertOptions.companionFamilyName,
                      keepsakeMessage: birthCertOptions.keepsakeMessage,
                    },
                    primaryPhotoDataUrl: resolvedSubjectPhoto,
                    pdfFilename: `${previewFilename.replace(/\.html?$/i, '')}.pdf`,
                  });
                }
              : undefined
        }
        extraToolbarContent={
          resolvedBirthCertSubject ? (
            <div className="bc-opts flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                value={birthCertOptions.companionFamilyName}
                onChange={(e) =>
                  setBirthCertOptions((prev) => ({
                    ...prev,
                    companionFamilyName: e.target.value,
                  }))
                }
                placeholder="Companion / adopter family name (optional)"
                aria-label="Companion or adopter family name"
                className="basis-full min-h-[30px] min-w-[200px] px-2.5 py-0.5 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-xs"
              />
              <input
                type="text"
                value={birthCertOptions.keepsakeMessage}
                onChange={(e) =>
                  setBirthCertOptions((prev) => ({
                    ...prev,
                    keepsakeMessage: e.target.value,
                  }))
                }
                placeholder="Optional keepsake welcome note..."
                aria-label="Optional keepsake welcome note"
                className="basis-full flex-1 min-w-[200px] min-h-[30px] px-2.5 py-0.5 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-xs"
              />
              <span className="text-[11px] text-[var(--workspace-muted)]">
                Privacy mode: Breeder contact info &amp; pricing omitted.
              </span>
            </div>
          ) : previewDoc.isShowcase ? (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showcaseOptions.scopeAllSpecies}
                  onChange={(e) =>
                    setShowcaseOptions((prev) => ({
                      ...prev,
                      scopeAllSpecies: e.target.checked,
                    }))
                  }
                  className="accent-[var(--workspace-sage)]"
                />
                <span>Include all species</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showcaseOptions.includeGenotypes}
                  onChange={(e) =>
                    setShowcaseOptions((prev) => ({
                      ...prev,
                      includeGenotypes: e.target.checked,
                    }))
                  }
                  className="accent-[var(--workspace-sage)]"
                />
                <span>Show genotypes</span>
              </label>
              <select
                aria-label="Showcase layout mode"
                value={showcaseOptions.layoutMode}
                onChange={(e) =>
                  setShowcaseOptions((prev) => ({
                    ...prev,
                    layoutMode: e.target.value as BreederShowcaseLayoutMode,
                  }))
                }
                className="min-h-[30px] px-2.5 py-0.5 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-xs"
              >
                <option value="showcase_and_sheet">Showcase Cards + Stock Sheet</option>
                <option value="stock_sheet_only">Compact Stock Sheet Only</option>
              </select>
            </div>
          ) : previewDoc.cageCardSubject ? (
            <ThermalLabelPresetChips
              selectedPreset={thermalLabelPreset}
              qrAllowed={thermalQrAllowed}
              showQrPreset={qrCodesEnabled}
              onSelectPreset={handleSelectThermalPreset}
            />
          ) : undefined
        }
        headerNotice={
          previewDoc.hasGenetics || (previewDoc.isShowcase && showcaseOptions.includeGenotypes)
            ? <ColorGeneticsNotice compact />
            : undefined
        }
        onClose={() => {
          setPreviewDoc(null);
          setHydratedPedigreePhoto(null);
          setFamilyPortraitPhotosByAnimalId({});
        }}
      />
    </HerdModalSuspenseBoundary>
  );
})()}

{batchPrintSubjects && batchPrintSubjects.length > 0 && (
  <HerdBatchPrintPreview
    batchPrintSubjects={batchPrintSubjects}
    batchPrintOptions={deps.batchPrintOptions}
    setBatchPrintOptions={deps.setBatchPrintOptions}
    batchHydratedPhotos={deps.batchHydratedPhotos}
    batchPhotoHydrating={deps.batchPhotoHydrating}
    primaryPhotoByAnimalId={primaryPhotoByAnimalId}
    allAnimals={allAnimals}
    speciesProfiles={speciesProfiles}
    settings={settings}
    speciesProfile={speciesProfile}
    appBaseUrl={appBaseUrl}
    onClose={() => {
      deps.setBatchPrintSubjects(null);
      deps.setBatchHydratedPhotos({});
      deps.setBatchPhotoHydrating(false);
    }}
  />
)}

{/* E-Leg Certificate Full-Screen Lightbox */}
{eLegLightbox && (
  <HerdLegLightbox
    lightbox={eLegLightbox}
    onClose={deps.closeELegLightbox}
    dialogRef={deps.eLegLightboxRef}
  />
)}
    </>
  );
}
