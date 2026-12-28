/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The herd list for one species, and the full profile page for a single animal.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Species-Isolated Herd Registry & Dedicated Single-Animal Profile Screen (`Herd`).
 *
 * Strictly displays ONLY animals where `animal.species === activeData.speciesProfile.name`.
 * Features:
 * - Multi-select checkboxes + Bulk actions (Move to Archived, Restore to Active, Move Species, Delete)
 * - A status dropdown (Active by default, or Archived) that scopes the list, with live (N) counts
 *   on the category tabs inside it (Males, Females, Juniors, For Sale, and the alert tabs)
 * - Dedicated full-width Animal Page when inspecting/editing a specific animal
 * - Option to embed primary animal photo on printed .HTM / PDF pedigrees
 */

import {
  ChevronDown,
  ClipboardCheck,
  Plus,
  QrCode,
  Search,
  Tag,
  X,
} from 'lucide-react';
import React, { ComponentProps, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  HerdStatusFilter,
  HerdSortOption,
  useHerdFilterState,
} from './herd/useHerdFilterState';
import { HerdSavedViewsBar } from './herd/HerdSavedViewsBar';
import { resolveSavedViewsScope } from '../domain/savedViews';
import { useHerdBreedFilters } from './herd/useHerdBreedFilters';
import { useHerdCareLogForm } from './herd/useHerdCareLogForm';
import { useHerdPrintState } from './herd/useHerdPrintState';
import {
  HERD_AGE_BRACKETS,
  HerdAgeGroup,
  HerdAgeFilter,
  buildCarrierAnalysisById,
  buildFullCarrierAnalysisById,
  buildVisibleCoiByAnimalId,
  countHerdFilterTabCounts,
  countHerdVisibleFacets,
  countHerdNoBreedAnimals,
  filterAndSortHerdAnimals,
  HERD_NO_BREED_FILTER,
  listHerdBreeds,
  sliceVisibleHerdAnimals,
} from './herd/herdSelectors';
import { isAppRouteEnabled } from '../app/ModuleHider';
import { countThreeGenKnownSlots } from '../domain/pedigreeCalculator';
import { lazyNamedRoute } from '@utils/lazyRoute';

import { useSpeciesReset } from '../hooks/useSpeciesReset';
import { bindHerdScreenActions } from './herdScreenStoreProps';
import type { HerdScreenStore } from './herdScreenStoreProps';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import { FIRST_ANIMAL_DOOR_KEY } from '../domain/models';
import { getSafeSessionStorage } from '../app/ports/storageProbes';
import { AnimalProfileView } from './herd/AnimalProfileView';
import type { ShowLegRecordResult } from './herd/HerdCareJournal';
import { LegEntryButton } from './herd/LegEntryButton';
import { HerdBulkActionBar } from './herd/HerdBulkActionBar';
import { CompareTwoAnimalsModal } from './herd/CompareTwoAnimalsModal';
import { isModulePanelOn } from '../app/moduleHiderIds';
import { ModuleOwned } from './ModuleOwned';
import { HerdCarrierFilter } from './herd/HerdCarrierFilter';
import { HerdListCard, herdListScrollMemory } from './herd/HerdListCard';
import { SaveFailureNotice } from './SaveFailureNotice';
import { HerdOverlays } from './herd/HerdOverlays';

import { useAsyncKeyedLock, useAsyncSubmitLock } from '@utils/useAsyncSubmitLock';
import { useVirtualWindow } from '@utils/useVirtualWindow';
import { evaluateSetupState } from '../domain/onboarding';
import { NEW_BODY_CONDITION_SCALE } from '../domain/bodyConditionScale';

import {
  AnimalWithdrawalEvaluation,
  buildWithdrawalByAnimalMap,
} from '../domain/alerts';

import {
  getAnimalCarrierDisclosures,
  getCarrierTraitSuggestionsForSpecies,
} from '../domain/carrierGenetics';
import {
  getGeneticsSpecForSpecies,
} from '../domain/geneticsEngine';
import {
  analyzeAlleleProvenance,
  inferHiddenAlleles,
} from '../domain/carrierGenetics';


import {
  addDaysIso,
  Animal,
  WorkspaceSnapshot,
  CareLog,
  getSpeciesIdentifierLabels,
  countSpeciesTestingRecords,
  collectSampleManagedAnimalIds,
  isAnimalAvailableForSale,
  resolveSpeciesHerdView,
  resolveSpeciesWeightUnit,
  safeNonNegNumber,
  SpeciesHerdViewMode,
  todayDateIso,
} from '../domain/models';
import {
  formatWeightInputValue,
  getWeightInputMeta,
  parseWeightInputToGrams,
} from '../domain/models/weightInput';
import {
  buildPetBirthCertificateFileName,
  generatePetBirthCertificateHtml,
} from '../domain/alternativeCertificates';

import {
  getBatchPrintLayoutSpec,
  resolveBatchPrintAnimals,
} from '../domain/batchPrint';
import { buildStockSheetPrintHtml } from '../domain/stockSheetPrint';
import {
  buildBreederShowcaseFileName,
  generateBreederShowcaseHtml,
} from '../domain/breederShowcase';
import {
  buildShareablePedigreeCardFileName,
  generateShareablePedigreeCardHtml,
} from '../domain/shareablePedigreeCard';
import { computeAnimalShowSummary } from '../domain/showResults';
import {
  buildDefaultBreederContactLine,
  generateFormalPedigreeHtml,
  generateThermalCageCardHtml,
} from '../domain/syncAndExports';

import type { ActiveSpeciesData } from '../hooks/workspaceStore/storeFacades';

const SHARED_CLASS_1 = 'min-h-11 max-w-full px-2 py-0.5 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-[11px] font-medium shrink-0';
const SHARED_CLASS_2 = 'bg-[var(--workspace-accent-fill)] text-[var(--workspace-accent-on-fill)]';
const SHARED_CLASS_3 = 'min-h-11 max-w-full px-3 py-2 rounded-xl bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-xs font-medium shrink-0';
const SHARED_CLASS_4 = 'hover:bg-[var(--workspace-subtle)]';
const SHARED_CLASS_5 = 'w-4 h-4 text-[var(--workspace-sage)] shrink-0';

const AnimalEditorModal = lazyNamedRoute<
  ComponentProps<typeof import('./AnimalEditorModal')['AnimalEditorModal']>
>(() => import('./AnimalEditorModal'), 'AnimalEditorModal', 'Animal Editor');

const ColdStoreModal = lazyNamedRoute<
  ComponentProps<typeof import('./ColdStoreModal')['ColdStoreModal']>
>(() => import('./ColdStoreModal'), 'ColdStoreModal', 'Offloaded animals');

const PrintPreviewModal = lazyNamedRoute<
  ComponentProps<typeof import('./PrintPreviewModal')['PrintPreviewModal']>
>(() => import('./PrintPreviewModal'), 'PrintPreviewModal', 'Print Preview');

const SpeciesMigrationModal = lazyNamedRoute<
  ComponentProps<typeof import('./SpeciesMigrationModal')['SpeciesMigrationModal']>
>(() => import('./SpeciesMigrationModal'), 'SpeciesMigrationModal', 'Species Migration');

const WoolHarvestPanel = lazyNamedRoute<
  ComponentProps<typeof import('./WoolHarvestPanel')['WoolHarvestPanel']>
>(() => import('./WoolHarvestPanel'), 'WoolHarvestPanel', 'Wool & Fiber Panel');

const QrCardScannerModal = lazyNamedRoute<
  ComponentProps<typeof import('./common/QrCardScannerModal')['QrCardScannerModal']>
>(() => import('./common/QrCardScannerModal'), 'QrCardScannerModal', 'QR Card Scanner');

const HERD_PAGE_SIZE = 50;

interface HerdScreenProps {
  store: HerdScreenStore;
  snapshot: WorkspaceSnapshot;
  activeData: ActiveSpeciesData;
  onOpenPedigreeForAnimal: (animalId: string) => void;
  onStartBreedingForAnimal?: ((animalId: string) => void) | undefined;
  requestedWithdrawalFocusNonce?: number | undefined;
  onConsumeWithdrawalFocus?: (() => void) | undefined;
  onOpenBench: () => void;
  onOpenELegs?: (() => void) | undefined;
  isConstrainedDevice?: boolean | undefined;
  onOpenHealthReference?: ((section?: 'all' | 'wikis' | 'pdfs') => void) | undefined;
  onOpenImportExportHub?: ((section?: import('./ImportExportHubScreen').ImportExportHubSection) => void) | undefined;
}

export function HerdScreen({
  store,
  snapshot,
  activeData,
  onOpenPedigreeForAnimal,
  onStartBreedingForAnimal,
  requestedWithdrawalFocusNonce = 0,
  onConsumeWithdrawalFocus,
  onOpenBench,
  onOpenELegs,
  isConstrainedDevice = false,
  onOpenHealthReference,
  onOpenImportExportHub,
}: HerdScreenProps) {
  const {
    onSaveAnimal,
    onDeleteAnimal,
    onDeleteAnimalsBatch,
    onMigrateAnimalsSpecies,
    onToggleIncludePhotoOnPedigree,
    onDeleteCareLog,
    onIgnoreConflicts,
    onRestoreConflictAlert,
    onUpdateSettings,
  } = bindHerdScreenActions(store);
  const settings = snapshot.settings;
  const allAnimals = snapshot.animals;
  const speciesProfiles = snapshot.speciesProfiles;
  const selectedAnimalId = store.selectedAnimalId;
  const requestedConflictFocusNonce = store.requestedHerdConflictNonce;
  const {
    speciesProfile,
    animals,
    photosByAnimalId,
    primaryPhotoByAnimalId,
    herdById,
    conflictsByAnimalId,
    conflictedAnimalCount,
    coiByAnimalId,
    breedings,
    cages,
    careLogs,
    shows,
    woolHarvests = [],
  } = activeData;
  const [comparePair, setComparePair] = useState<[string, string] | null>(null);
  const compareTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [qrScannerOpen, setQrScannerOpen] = useState(false);
  const qrTriggerRef = useRef<HTMLButtonElement | null>(null);
  const qrCodesEnabled = isAppRouteEnabled('qr-codes');

  // The species' herd view setting: every breed in one list, or a breed picker that opens already
  // sorted by breed. The Bench and the other screens keep their own behavior until this is proven.
  const herdViewMode = resolveSpeciesHerdView(settings, speciesProfile.name);
  const [
    breedFilter, setBreedFilter, sexFilter, setSexFilter, ageFilter, setAgeFilter, breedMenuOpen,
    setBreedMenuOpen, breedMenuRef, breedMenuButtonRef,
  ] = useHerdBreedFilters();

  const effectiveWeightUnit = resolveSpeciesWeightUnit(speciesProfile, settings);
  const weightMeta = getWeightInputMeta(effectiveWeightUnit);
  const idLabels = getSpeciesIdentifierLabels(speciesProfile.name);
  // The species' identifier has one name in speech: the first term of its short label. "Ear Tattoo
  // / ID" is the header a printed table needs; a search sentence says "Ear Tattoo" once.
  const identifierSearchTerm = (idLabels.shortLabel.split('/')[0] ?? '').trim() || 'ID';

  // A workspace that holds only sample records opens on the live herd: the sample data ships
  // archived ancestors and opening on `all` would show them before the keeper's own records.
  const sampleOnlyWorkspace = useMemo(() => {
    const setup = evaluateSetupState(snapshot);
    return setup.sampleRecordCount > 0 && setup.realRecordCount === 0;
  }, [snapshot]);
  const speciesSampleRecordCount = useMemo(
    () => countSpeciesTestingRecords(snapshot, speciesProfile.name),
    [snapshot, speciesProfile.name]
  );
  // Sample animals are always sample animals: the chip stays after an edit, and descendants of a
  // sample parent carry it too.
  const sampleManagedIds = useMemo(
    () => collectSampleManagedAnimalIds(snapshot.animals),
    [snapshot.animals]
  );
  const isSampleAnimal = (animal: { id: string }) => sampleManagedIds.has(animal.id);
  const herdViewsScope = resolveSavedViewsScope(speciesProfile.name, sampleOnlyWorkspace);
  const {
    query, setQuery, statusFilter, setStatusFilter, filterKey, setFilterKey, sortBy, setSortBy,
    carrierFilterMode, setCarrierFilterMode, carrierTraitQuery, setCarrierTraitQuery,
    missingPhotoOnly, setMissingPhotoOnly, pendingPedigreeOnly, setPendingPedigreeOnly, checkedIds,
    setCheckedIds, confirmBatchDelete, setConfirmBatchDelete,
    savedPresets, activePresetId, savedViewWarning, saveCurrentAsPreset, applyPreset, deletePreset,
  } = useHerdFilterState(
    'all',
    herdViewMode === 'by-breed' ? 'breed' : 'default',
    herdViewsScope
  );
  const [migrationModalState, setMigrationModalState] = useState<{
    mode: 'single' | 'multi-select';
    animalIds: string[];
  } | null>(null);

  useSpeciesReset(speciesProfile.name, () => {
    setMigrationModalState(null);
    setBatchPrintSubjects(null);
    setBatchHydratedPhotos({});
    setBatchPhotoHydrating(false);
    setBreedFilter('');
    setSexFilter('all');
    setAgeFilter('all');
    setBreedMenuOpen(false);
  });

  const resetHerdFilters = () => {
    setStatusFilter('Active');
    setFilterKey('all');
    setBreedFilter('');
    setSexFilter('all');
    setAgeFilter('all');
    setCarrierFilterMode('all');
    setCarrierTraitQuery('');
    setMissingPhotoOnly(false);
    setPendingPedigreeOnly(false);
    setQuery('');
    setBreedMenuOpen(false);
  };

  const hasActiveHerdFilters =
    statusFilter !== 'Active' ||
    filterKey !== 'all' ||
    breedFilter !== '' ||
    sexFilter !== 'all' ||
    ageFilter !== 'all' ||
    carrierFilterMode !== 'all' ||
    carrierTraitQuery.trim().length > 0 ||
    missingPhotoOnly ||
    pendingPedigreeOnly;

  useEffect(() => {
    if (speciesSampleRecordCount === 0 && filterKey === 'Sample') setFilterKey('all');
  }, [speciesSampleRecordCount, filterKey, setFilterKey]);

  useEffect(() => {
    if (!breedMenuOpen) return;
    const handleHerdKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setBreedMenuOpen(false);
      breedMenuButtonRef.current?.focus();
    };
    const handleHerdPointerDown = (event: PointerEvent) => {
      if (!breedMenuRef.current?.contains(event.target as Node | null)) {
        setBreedMenuOpen(false);
      }
    };
    document.addEventListener('keydown', handleHerdKeyDown);
    document.addEventListener('pointerdown', handleHerdPointerDown);
    return () => {
      document.removeEventListener('keydown', handleHerdKeyDown);
      document.removeEventListener('pointerdown', handleHerdPointerDown);
    };
  }, [breedMenuOpen]);

  useEffect(() => {
    if (requestedConflictFocusNonce && requestedConflictFocusNonce > 0) {
      setFilterKey('Conflicts');
      setSortBy('conflicts_first');
    }
  }, [requestedConflictFocusNonce]);

  useEffect(() => {
    if (requestedWithdrawalFocusNonce && requestedWithdrawalFocusNonce > 0) {
      setFilterKey('Withdrawal');
      setSortBy('withdrawal_soonest');
      onConsumeWithdrawalFocus?.();
    }
  }, [requestedWithdrawalFocusNonce, onConsumeWithdrawalFocus]);

  const [editingAnimal, setEditingAnimal] = useState<Animal | null>(null);
  const [showAnimalModal, setShowAnimalModal] = useState(false);
  // One ask per species per session before the first own animal is written into a herd that still
  // holds sample rows: remove them first (the default) or knowingly keep both.
  const [showSampleBeforeAdd, setShowSampleBeforeAdd] = useState(false);
  const [sampleAddDecided, setSampleAddDecided] = useState<Record<string, boolean>>({});
  const beginAddAnimal = () => {
    if (speciesSampleRecordCount > 0 && !sampleAddDecided[speciesProfile.name]) {
      setShowSampleBeforeAdd(true);
      return;
    }
    setEditingAnimal(null);
    setShowAnimalModal(true);
  };
  // The Home first-animal card asked for this before it opened the screen: open the register form at
  // once, so the keeper types the animal instead of pressing a second Register button. The ask is
  // read on arrival only and removed as it is read, so a later visit to an empty herd keeps its own
  // door (keeper walk finding 2, 2026-12-14).
  const firstAnimalAskReadRef = useRef(false);
  useEffect(() => {
    if (firstAnimalAskReadRef.current) return;
    firstAnimalAskReadRef.current = true;
    let ask: string | null = null;
    try {
      const ss = getSafeSessionStorage();
      ask = ss?.getItem(FIRST_ANIMAL_DOOR_KEY) ?? null;
      if (ask !== null) ss?.removeItem(FIRST_ANIMAL_DOOR_KEY);
    } catch {
      // Blocked storage is the answer, not a failure: no ask was written, so this visit is a plain
      // one and the empty herd keeps its own Register button.
      ask = null;
    }
    if (ask && ask === speciesProfile.name) beginAddAnimal();
  }, []);

  const finishSampleAsk = async (removeFirst: boolean) => {
    setShowSampleBeforeAdd(false);
    setSampleAddDecided((prev) => ({ ...prev, [speciesProfile.name]: true }));
    if (removeFirst) await store.deleteSpeciesTestingData(speciesProfile.name);
    setEditingAnimal(null);
    setShowAnimalModal(true);
  };
  const [showColdStoreModal, setShowColdStoreModal] = useState(false);
  // The ear-number collision dialog sends the keeper here to change the species' uniqueness level.
  const [showSpeciesSettings, setShowSpeciesSettings] = useState(false);

  const [
    pedigreeDocMode, setPedigreeDocMode, pedigreePrintOptions, setPedigreePrintOptions,
    previewDoc, setPreviewDoc, showcaseOptions, setShowcaseOptions, showcaseHydratedPhotos,
    setShowcaseHydratedPhotos, birthCertOptions, setBirthCertOptions,
    familyPortraitPhotosByAnimalId, setFamilyPortraitPhotosByAnimalId, includeThermalCageCardQr,
    setIncludeThermalCageCardQr, pedigreeIncludePhotoOverride, setPedigreeIncludePhotoOverride,
    hydratedPedigreePhoto, setHydratedPedigreePhoto, batchPrintSubjects, setBatchPrintSubjects,
    batchPrintOptions, setBatchPrintOptions, batchHydratedPhotos, setBatchHydratedPhotos,
    batchPhotoHydrating, setBatchPhotoHydrating,
  ] = useHerdPrintState(settings);

  useEffect(() => {
    const photoSubject = previewDoc?.pedigreeSubject ?? previewDoc?.birthCertSubject;
    const shouldIncludePhoto = previewDoc?.pedigreeSubject
      ? pedigreeIncludePhotoOverride
      : previewDoc?.birthCertSubject
        ? birthCertOptions.includePrimaryPhoto
        : false;
    if (!photoSubject || !shouldIncludePhoto) {
      if (hydratedPedigreePhoto !== null) {
        setHydratedPedigreePhoto(null);
      }
      return;
    }
    const primary = primaryPhotoByAnimalId.get(photoSubject.id);
    if (!primary || primary.dataUrl || !store.loadAnimalPhotoDataUrl) return;
    if (hydratedPedigreePhoto?.photoId === primary.id) return;
    let cancelled = false;
    void store.loadAnimalPhotoDataUrl(primary.id).then((resolved) => {
      if (!cancelled && resolved) {
        setHydratedPedigreePhoto({ photoId: primary.id, dataUrl: resolved });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    previewDoc,
    pedigreeIncludePhotoOverride,
    birthCertOptions.includePrimaryPhoto,
    primaryPhotoByAnimalId,
    store.loadAnimalPhotoDataUrl,
    hydratedPedigreePhoto,
  ]);

  useEffect(() => {
    if (
      !previewDoc?.isPedigree ||
      !previewDoc.pedigreeSubject ||
      pedigreePrintOptions.layoutPreset !== 'family_portrait'
    ) {
      setFamilyPortraitPhotosByAnimalId((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      return;
    }
    const animalById = new Map<string, Animal>(allAnimals.map((a) => [a.id, a]));
    const subj = previewDoc.pedigreeSubject;
    const sire = subj.sireId ? animalById.get(subj.sireId) : undefined;
    const dam = subj.damId ? animalById.get(subj.damId) : undefined;
    const familyIds = [
      subj.id,
      sire?.id,
      dam?.id,
      sire?.sireId,
      sire?.damId,
      dam?.sireId,
      dam?.damId,
    ].filter((id): id is string => Boolean(id));

    const nextImmediate: Record<string, string> = {};
    const photoIdsToHydrate: Array<{ animalId: string; photoId: string }> = [];
    for (const animalId of familyIds) {
      const rec = primaryPhotoByAnimalId.get(animalId);
      if (!rec) continue;
      if (rec.dataUrl) {
        nextImmediate[animalId] = rec.dataUrl;
      } else {
        if (rec.thumbnailDataUrl) nextImmediate[animalId] = rec.thumbnailDataUrl;
        photoIdsToHydrate.push({ animalId, photoId: rec.id });
      }
    }
    setFamilyPortraitPhotosByAnimalId(nextImmediate);

    if (photoIdsToHydrate.length === 0) return;
    let cancelled = false;
    void store.loadAnimalPhotoDataUrlsBatch(photoIdsToHydrate.map((x) => x.photoId)).then((loadedMap) => {
      if (cancelled) return;
      setFamilyPortraitPhotosByAnimalId((prev) => {
        const merged = { ...prev };
        for (const item of photoIdsToHydrate) {
          if (loadedMap[item.photoId]) {
            merged[item.animalId] = loadedMap[item.photoId];
          }
        }
        return merged;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [
    previewDoc,
    pedigreePrintOptions.layoutPreset,
    allAnimals,
    primaryPhotoByAnimalId,
    store.loadAnimalPhotoDataUrlsBatch,
  ]);

  useEffect(() => {
    if (!batchPrintSubjects || batchPrintSubjects.length === 0 || !batchPrintOptions.includePhotos) {
      setBatchPhotoHydrating(false);
      return;
    }
    const layoutSpec = getBatchPrintLayoutSpec(batchPrintOptions.layout);
    if (!layoutSpec.prefersFullResPhotos) {
      setBatchPhotoHydrating(false);
      return;
    }

    const missingPhotoIds: string[] = [];
    for (const animal of batchPrintSubjects) {
      if (missingPhotoIds.length >= 40) break;
      const primary = primaryPhotoByAnimalId.get(animal.id);
      if (primary && !primary.dataUrl && !(primary.id in batchHydratedPhotos)) {
        missingPhotoIds.push(primary.id);
      }
    }
    if (missingPhotoIds.length === 0) {
      setBatchPhotoHydrating(false);
      return;
    }

    let cancelled = false;
    setBatchPhotoHydrating(true);

    const hydrate = async () => {
      try {
        const nextEntries: Record<string, string> = {};
        if (store.loadAnimalPhotoDataUrlsBatch) {
          const loaded = await store.loadAnimalPhotoDataUrlsBatch(missingPhotoIds);
          for (const photoId of missingPhotoIds) {
            nextEntries[photoId] = loaded[photoId] || '';
          }
        } else if (store.loadAnimalPhotoDataUrl) {
          for (const photoId of missingPhotoIds) {
            if (cancelled) return;
            const url = await store.loadAnimalPhotoDataUrl(photoId);
            nextEntries[photoId] = url || '';
          }
        }
        if (!cancelled && Object.keys(nextEntries).length > 0) {
          setBatchHydratedPhotos((prev) => ({ ...prev, ...nextEntries }));
        }
      } catch {
        // Fall back cleanly to thumbnails when full-res hydration fails
      } finally {
        if (!cancelled) {
          setBatchPhotoHydrating(false);
        }
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [
    batchPrintSubjects,
    batchPrintOptions.includePhotos,
    batchPrintOptions.layout,
    primaryPhotoByAnimalId,
    batchHydratedPhotos,
    store.loadAnimalPhotoDataUrlsBatch,
    store.loadAnimalPhotoDataUrl,
  ]);

  useEffect(() => {
    if (!previewDoc?.isShowcase || !showcaseOptions.includePhotos || isConstrainedDevice) {
      return;
    }
    const missingIds: string[] = [];
    const targetAnimals = snapshot.animals.filter(
      (a) =>
        isAnimalAvailableForSale(a) &&
        (showcaseOptions.scopeAllSpecies || a.species === speciesProfile.name)
    );
    const targetAnimalIdSet = new Set(targetAnimals.map((a) => a.id));
    for (const p of snapshot.animalPhotos) {
      if (missingIds.length >= 40) break;
      if (!targetAnimalIdSet.has(p.animalId)) continue;
      if (!p.dataUrl && !(p.id in showcaseHydratedPhotos)) {
        missingIds.push(p.id);
      }
    }
    if (missingIds.length === 0) return;

    let cancelled = false;
    const hydrateShowcasePhotos = async () => {
      try {
        if (store.loadAnimalPhotoDataUrlsBatch) {
          const loaded = await store.loadAnimalPhotoDataUrlsBatch(missingIds);
          if (!cancelled && Object.keys(loaded).length > 0) {
            setShowcaseHydratedPhotos((prev) => ({ ...prev, ...loaded }));
          }
        } else if (store.loadAnimalPhotoDataUrl) {
          const entries: Record<string, string> = {};
          for (const pid of missingIds) {
            if (cancelled) return;
            const url = await store.loadAnimalPhotoDataUrl(pid);
            if (url) entries[pid] = url;
          }
          if (!cancelled && Object.keys(entries).length > 0) {
            setShowcaseHydratedPhotos((prev) => ({ ...prev, ...entries }));
          }
        }
      } catch {
        // Keep thumbnails cleanly if hydration fails
      }
    };
    void hydrateShowcasePhotos();
    return () => {
      cancelled = true;
    };
  }, [
    previewDoc?.isShowcase,
    showcaseOptions.includePhotos,
    showcaseOptions.scopeAllSpecies,
    isConstrainedDevice,
    snapshot.animals,
    snapshot.animalPhotos,
    speciesProfile.name,
    showcaseHydratedPhotos,
    store.loadAnimalPhotoDataUrlsBatch,
    store.loadAnimalPhotoDataUrl,
  ]);

  // Quick Cage-Side Care/Weight Log state
  const [
    showLogForm, setShowLogForm, editingCareLogId, setEditingCareLogId, editingCareLogBaseRevRef,
    logType, setLogType, logTitle, setLogTitle, logDateIso, setLogDateIso, logWeightInput,
    setLogWeightInput, logWeightUnit, setLogWeightUnit, logNotes, setLogNotes, logMedicationName,
    setLogMedicationName, logDosage, setLogDosage, logAdministrationRoute,
    setLogAdministrationRoute, logWithdrawalDays, setLogWithdrawalDays, logBodyConditionScore,
    setLogBodyConditionScore, logFamachaScore, setLogFamachaScore, logFecalEggCount,
    setLogFecalEggCount, logUltrasoundResult, setLogUltrasoundResult, logUltrasoundFetalCount,
    setLogUltrasoundFetalCount, resetLogFields,
  ] = useHerdCareLogForm(effectiveWeightUnit);

  const todayIso = todayDateIso();
  const withdrawalByAnimalId = useMemo<Map<string, AnimalWithdrawalEvaluation>>(
    () => buildWithdrawalByAnimalMap(careLogs, { todayIso }),
    [careLogs, todayIso]
  );

  // Whole-herd status totals for the sentence that names what the Active scope leaves out.
  const {
    archivedCount,
    cullCount: wholeHerdCullCount,
  } = useMemo(
    () =>
      countHerdFilterTabCounts(
        animals,
        withdrawalByAnimalId,
        statusFilter,
        speciesProfile,
        todayIso
      ),
    [animals, withdrawalByAnimalId, statusFilter, speciesProfile, todayIso]
  );

  // The Active scope is the working herd, so it says what it leaves out instead of only counting
  // what it keeps. Empty when nothing is hidden, and only printed while Active is selected.
  const hiddenFromActiveLabel = useMemo(() => {
    if (statusFilter !== 'Active') return '';
    // Every record outside Active is either in the Archived tab or waiting on a cull, and the
    // sentence below names those two states with the words the filters use.
    const parts = [
      archivedCount ? `${archivedCount} archived` : '',
      wholeHerdCullCount ? `${wholeHerdCullCount} cull-pending` : '',
    ].filter(Boolean);
    return parts.length > 0 ? `Active hides ${parts.join(', ')}.` : '';
  }, [statusFilter, archivedCount, wholeHerdCullCount]);

  const speciesGeneticsSpec = useMemo(
    () => getGeneticsSpecForSpecies(speciesProfile.name),
    [speciesProfile.name]
  );

  const carrierSuggestions = useMemo(
    () => getCarrierTraitSuggestionsForSpecies(speciesProfile.name),
    [speciesProfile.name]
  );

  const deferredCarrierTraitQuery = React.useDeferredValue(carrierTraitQuery);
  const hasCarrierFilter =
    isModulePanelOn('genetics') &&
    (carrierFilterMode !== 'all' || deferredCarrierTraitQuery.trim().length > 0);

  const fullCarrierAnalysisById = useMemo(
    () => buildFullCarrierAnalysisById(animals, herdById, hasCarrierFilter),
    [animals, herdById, hasCarrierFilter]
  );

  const deferredQuery = React.useDeferredValue(query);

  const filteredAnimals = useMemo(
    () =>
      filterAndSortHerdAnimals({
        animals,
        query: deferredQuery,
        statusFilter,
        filterKey,
        sortBy,
        breedFilter,
        sexFilter,
        ageFilter,
        speciesProfile,
        todayIso,
        hasCarrierFilter,
        carrierFilterMode,
        carrierTraitQuery: deferredCarrierTraitQuery,
        fullCarrierAnalysisById,
        conflictsByAnimalId,
        withdrawalByAnimalId,
        sampleManagedIds,
        photosByAnimalId,
        missingPhotoOnly,
        pendingPedigreeOnly,
      }),
    [
      animals,
      sampleManagedIds,
      deferredQuery,
      statusFilter,
      filterKey,
      sortBy,
      breedFilter,
      sexFilter,
      ageFilter,
      speciesProfile,
      todayIso,
      hasCarrierFilter,
      carrierFilterMode,
      deferredCarrierTraitQuery,
      fullCarrierAnalysisById,
      conflictsByAnimalId,
      withdrawalByAnimalId,
      photosByAnimalId,
      missingPhotoOnly,
      pendingPedigreeOnly,
    ]
  );

  // Every count beside a filter follows the other active filters, so the count the keeper reads
  // beside the chosen option matches the rows in the list and the footer.
  const facetInputs = useMemo(
    () => ({
      animals,
      sampleManagedIds,
      query: deferredQuery,
      statusFilter,
      filterKey,
      sortBy: 'default' as const,
      breedFilter,
      sexFilter,
      ageFilter,
      speciesProfile,
      todayIso,
      hasCarrierFilter,
      carrierFilterMode,
      carrierTraitQuery: deferredCarrierTraitQuery,
      fullCarrierAnalysisById,
      conflictsByAnimalId,
      withdrawalByAnimalId,
      photosByAnimalId,
      missingPhotoOnly,
      pendingPedigreeOnly,
    }),
    [
      animals,
      sampleManagedIds,
      deferredQuery,
      statusFilter,
      filterKey,
      breedFilter,
      sexFilter,
      ageFilter,
      speciesProfile,
      todayIso,
      hasCarrierFilter,
      carrierFilterMode,
      deferredCarrierTraitQuery,
      fullCarrierAnalysisById,
      conflictsByAnimalId,
      withdrawalByAnimalId,
      photosByAnimalId,
      missingPhotoOnly,
      pendingPedigreeOnly,
    ]
  );
  const {
    activeCount,
    cullCount,
    archivedCount: archivedOptionCount,
    maleCount,
    femaleCount,
    kitCount,
    juniorCount,
    adultCount,
    forSaleCount,
    sampleCount,
    withdrawalCount,
    needsAttentionCount,
    needsFixCount,
    conflictsCount,
    missingPhotoCount,
    pendingPedigreeCount,
  } = useMemo(() => countHerdVisibleFacets(facetInputs), [facetInputs]);
  // The breed counts follow every other active filter, so each chip counts the rows it can show.
  const breedScopedAnimals = useMemo(
    () =>
      filterAndSortHerdAnimals({
        ...facetInputs,
        breedFilter: '',
      }),
    [facetInputs]
  );
  const herdBreeds = useMemo(() => listHerdBreeds(breedScopedAnimals), [breedScopedAnimals]);
  const noBreedCount = useMemo(
    () => countHerdNoBreedAnimals(breedScopedAnimals),
    [breedScopedAnimals]
  );
  // The picker needs at least two groups to choose between: named breeds plus the no-breed group.
  const breedGroupCount = herdBreeds.length + (noBreedCount > 0 ? 1 : 0);
  const selectedBreedGroup = breedFilter
    ? herdBreeds.find((group) => group.breed === breedFilter)
    : undefined;
  const breedChoiceLabel = breedFilter
    ? breedFilter === HERD_NO_BREED_FILTER
      ? `No breed (${noBreedCount})`
      : selectedBreedGroup
        ? `${selectedBreedGroup.breed} (${selectedBreedGroup.count})`
        : breedFilter
    : `All breeds (${breedScopedAnimals.length})`;
  const ageCountByGroup: Record<HerdAgeGroup, number> = {
    Adult: adultCount,
    Junior: juniorCount,
    Kit: kitCount,
  };

  useEffect(() => {
    if (herdViewMode !== 'by-breed' || breedGroupCount <= 1) setBreedMenuOpen(false);
  }, [herdViewMode, breedGroupCount]);

  // Only show dedicated Animal Page when user explicitly opened an animal (`selectedAnimalId`)
  const activeAnimal = useMemo(() => {
    if (selectedAnimalId && herdById.has(selectedAnimalId)) {
      return herdById.get(selectedAnimalId) ?? null;
    }
    return null;
  }, [selectedAnimalId, herdById]);

  const activeAnimalLogs = useMemo(
    () => (activeAnimal ? careLogs.filter((l) => l.animalId === activeAnimal.id) : []),
    [careLogs, activeAnimal]
  );

  const activeAnimalWithdrawal = useMemo(
    () => (activeAnimal ? withdrawalByAnimalId.get(activeAnimal.id) ?? null : null),
    [activeAnimal, withdrawalByAnimalId]
  );

  const activeAnimalShowSummary = useMemo(
    () => (activeAnimal ? computeAnimalShowSummary(activeAnimal, shows, careLogs) : null),
    [activeAnimal, shows, careLogs]
  );

  const woolModuleVisible = isModulePanelOn('wool');

  const activeAnimalWoolHarvests = useMemo(
    () =>
      activeAnimal && woolModuleVisible
        ? woolHarvests.filter((wh) => wh.animalId === activeAnimal.id)
        : [],
    [activeAnimal, woolHarvests, woolModuleVisible]
  );

  const [eLegLightbox, setELegLightbox] = useState<{
    imageUrl: string;
    title: string;
    subtitle?: string;
  } | null>(null);
  const closeELegLightbox = useCallback(() => setELegLightbox(null), []);
  const eLegLightboxRef = useAccessibleDialog({
    isOpen: Boolean(eLegLightbox),
    onClose: closeELegLightbox,
  });

  const editingAnimalCareLogs = useMemo(
    () => (editingAnimal ? careLogs.filter((l) => l.animalId === editingAnimal.id) : []),
    [careLogs, editingAnimal]
  );

  const [visibleCareLogCount, setVisibleCareLogCount] = useState(30);
  const careLogSubmitLock = useAsyncSubmitLock({ postSettleCooldownMs: 250 });
  const inlineAnimalLock = useAsyncKeyedLock();

  useEffect(() => {
    setVisibleCareLogCount(30);
  }, [activeAnimal?.id]);

  const weightPoints = useMemo(
    () =>
      [...activeAnimalLogs]
        .filter((l) => l.weightGrams > 0)
        .sort((a, b) => a.dateIso.localeCompare(b.dateIso)),
    [activeAnimalLogs]
  );

  const offspring = useMemo(
    () =>
      activeAnimal
        ? animals.filter((a) => a.sireId === activeAnimal.id || a.damId === activeAnimal.id)
        : [],
    [animals, activeAnimal]
  );

  const alleleInference = useMemo(
    () =>
      activeAnimal
        ? inferHiddenAlleles(activeAnimal, herdById, animals, speciesProfile.name)
        : null,
    [activeAnimal, herdById, animals, speciesProfile.name]
  );

  const activeAlleleProvenance = useMemo(
    () =>
      activeAnimal
        ? analyzeAlleleProvenance(activeAnimal, herdById, animals, speciesProfile.name, {
            includeInferred: true,
          })
        : null,
    [activeAnimal, herdById, animals, speciesProfile.name]
  );

  const activeCarriers = useMemo(
    () => getAnimalCarrierDisclosures(activeAnimal),
    [activeAnimal]
  );

  const herdVirtual = useVirtualWindow({
    itemCount: filteredAnimals.length,
    estimateSize: 80,
    overscan: isConstrainedDevice ? 3 : 8,
    initialFallbackCount: isConstrainedDevice ? 20 : HERD_PAGE_SIZE,
    // The whole page is the single scroll: the list grows to its full height and windows rows
    // against the viewport, so a phone drag never scrolls a nested box under the bottom bar.
    scrollTarget: 'window',
    resetKey: `${speciesProfile.name}::${statusFilter}::${filterKey}::${sortBy}::${query}::${carrierFilterMode}::${carrierTraitQuery}::${breedFilter}::${missingPhotoOnly ? '1' : '0'}::${pendingPedigreeOnly ? '1' : '0'}`,
  });

  const visibleAnimals = useMemo(
    () =>
      sliceVisibleHerdAnimals(
        filteredAnimals,
        herdVirtual.windowRange.startIndex,
        herdVirtual.windowRange.endIndex
      ),
    [
      filteredAnimals,
      herdVirtual.windowRange.startIndex,
      herdVirtual.windowRange.endIndex,
    ]
  );

  const carrierAnalysisById = useMemo(
    () =>
      buildCarrierAnalysisById(
        hasCarrierFilter,
        fullCarrierAnalysisById,
        activeAnimal,
        visibleAnimals,
        herdById
      ),
    [hasCarrierFilter, fullCarrierAnalysisById, activeAnimal, visibleAnimals, herdById]
  );
  const activeLineageAnalysis = useMemo(
    () => (activeAnimal ? carrierAnalysisById.get(activeAnimal.id) ?? null : null),
    [activeAnimal, carrierAnalysisById]
  );

  const visibleCoiByAnimalId = useMemo(
    () =>
      buildVisibleCoiByAnimalId(activeAnimal, visibleAnimals, coiByAnimalId, herdById),
    [activeAnimal, visibleAnimals, coiByAnimalId, herdById]
  );
  const pedigreeRouteEnabled = isAppRouteEnabled('pedigree');
  const showPedigreeCompleteness =
    pedigreeRouteEnabled && settings.showShowBreederTerms !== false;
  const pedigreeCompletenessCache = useMemo(
    () => new Map<string, number>(),
    [herdById, speciesProfile]
  );
  const pedigreeKnown3GenById = useMemo(() => {
    if (!showPedigreeCompleteness) return undefined;
    const map = new Map<string, number>();
    for (const animal of visibleAnimals) {
      let known = pedigreeCompletenessCache.get(animal.id);
      if (known === undefined) {
        known = countThreeGenKnownSlots(animal, herdById, speciesProfile).known;
        pedigreeCompletenessCache.set(animal.id, known);
      }
      map.set(animal.id, known);
    }
    return map;
  }, [showPedigreeCompleteness, visibleAnimals, herdById, speciesProfile, pedigreeCompletenessCache]);
  const checkedIdSet = useMemo(() => new Set(checkedIds), [checkedIds]);
  const filteredIds = useMemo(() => filteredAnimals.map((a) => a.id), [filteredAnimals]);
  const filteredIdSet = useMemo(() => new Set(filteredIds), [filteredIds]);
  const allShownChecked =
    filteredIds.length > 0 && filteredIds.every((id) => checkedIdSet.has(id));

  const toggleChecked = (id: string) => {
    setConfirmBatchDelete(false);
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllShown = () => {
    setConfirmBatchDelete(false);
    if (allShownChecked) {
      setCheckedIds((prev) => prev.filter((id) => !filteredIdSet.has(id)));
    } else {
      setCheckedIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  useEffect(() => {
    setShowLogForm(false);
    resetLogFields();
  }, [speciesProfile.id, selectedAnimalId]);

  // Opening a record or tapping a parent/offspring swaps the animal on the same /herd/ route,
  // so the window would keep the herd list's scroll offset and show the record mid-page.
  // Start every animal record at the top so the ear tattoo, name and actions are on screen;
  // clearing the record puts the herd list back at the row it was opened from.
  useEffect(() => {
    if (selectedAnimalId) {
      scrollTo({ top: 0, left: 0, behavior: 'auto' });
      return;
    }
    const savedTop = herdListScrollMemory.top;
    if (savedTop) {
      herdListScrollMemory.top = 0;
      scrollTo({ top: savedTop, left: 0, behavior: 'auto' });
    }
  }, [selectedAnimalId]);

  useEffect(() => {
    if (!showLogForm) setEditingCareLogId(null);
  }, [showLogForm]);

  const startEditCareLog = (log: CareLog) => {
    setEditingCareLogId(log.id);
    editingCareLogBaseRevRef.current = typeof log._rev === 'number' ? log._rev : null;
    setLogType(log.type);
    setLogDateIso(log.dateIso);
    setLogTitle(log.title || '');
    setLogWeightUnit(effectiveWeightUnit);
    setLogWeightInput(
      log.weightGrams > 0 ? formatWeightInputValue(log.weightGrams, effectiveWeightUnit) : ''
    );
    setLogNotes(log.notes || '');
    setLogMedicationName(log.medicationName || '');
    setLogDosage(log.dosage || '');
    setLogAdministrationRoute(log.administrationRoute || '');
    setLogWithdrawalDays((log.withdrawalDays ?? 0) > 0 ? String(log.withdrawalDays) : '');
    setLogBodyConditionScore((log.bodyConditionScore ?? 0) > 0 ? String(log.bodyConditionScore) : '');
    setLogFamachaScore((log.famachaScore ?? 0) > 0 ? String(log.famachaScore) : '');
    setLogFecalEggCount((log.fecalEggCount ?? 0) > 0 ? String(log.fecalEggCount) : '');
    setLogUltrasoundResult(log.ultrasoundResult || '');
    setLogUltrasoundFetalCount(
      (log.ultrasoundFetalCount ?? 0) > 0 ? String(log.ultrasoundFetalCount) : ''
    );
    setShowLogForm(true);
  };

  const submitCareLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAnimal) return;
    await careLogSubmitLock.runLocked(async () => {
      const effectiveDate = logDateIso || todayDateIso();
      const withdrawalDays =
        logType === 'Health / Vet' ? safeNonNegNumber(logWithdrawalDays, true, 3650) : 0;
      const withdrawalClearDateIso =
        withdrawalDays > 0 ? addDaysIso(effectiveDate, withdrawalDays) : '';
      const isHealthScore = logType === 'Health Score / BCS';
      const isScan = logType === 'Ultrasound' || logType === 'Palpation';
      const parsedWeight = parseWeightInputToGrams(logWeightInput, logWeightUnit);
      const previousLog = editingCareLogId
        ? careLogs.find((log) => log.id === editingCareLogId)
        : undefined;
      const draft = {
        species: speciesProfile.name,
        animalId: activeAnimal.id,
        dateIso: effectiveDate,
        type: logType,
        title: logTitle.trim() || logType,
        weightGrams: Number.isFinite(parsedWeight) && parsedWeight > 0 ? parsedWeight : 0,
        showLegEarned: previousLog?.showLegEarned ?? false,
        medicationName: logType === 'Health / Vet' ? logMedicationName.trim() : '',
        dosage: logType === 'Health / Vet' ? logDosage.trim() : '',
        administrationRoute: logType === 'Health / Vet' ? logAdministrationRoute.trim() : '',
        withdrawalDays,
        withdrawalClearDateIso,
        bodyConditionScore: isHealthScore ? safeNonNegNumber(logBodyConditionScore, false, 20) : 0,
        bodyConditionScale: isHealthScore ? NEW_BODY_CONDITION_SCALE : undefined,
        famachaScore: isHealthScore ? safeNonNegNumber(logFamachaScore, true, 5) : 0,
        fecalEggCount: isHealthScore ? safeNonNegNumber(logFecalEggCount, true, 1_000_000) : 0,
        ultrasoundResult: isScan ? logUltrasoundResult : '',
        ultrasoundFetalCount: isScan ? safeNonNegNumber(logUltrasoundFetalCount, true, 100) : 0,
        notes: logNotes.trim(),
      };
      const saved = editingCareLogId
        ? await store.updateCareLog(
            { ...draft, id: editingCareLogId },
            editingCareLogBaseRevRef.current ?? undefined
          )
        : await store.addCareLog(draft);
      if (saved !== false) {
        resetLogFields();
        setShowLogForm(false);
      }
    });
  };

  const recordHerdShowLeg = async (): Promise<ShowLegRecordResult> => {
    if (!activeAnimal) {
      return { ok: false, reason: 'No animal is open. The leg was not added.' };
    }
    if (!activeAnimal.breed.trim()) {
      return {
        ok: false,
        reason: `${activeAnimal.name} has no breed recorded, so the leg was not added.`,
      };
    }
    const dateIso = todayDateIso();
    const saved = await store.addCareLog({
      species: speciesProfile.name,
      animalId: activeAnimal.id,
      dateIso,
      type: 'Show / Leg',
      title: `Show leg — ${activeAnimal.name}`,
      weightGrams: 0,
      showLegEarned: true,
      notes: '',
    });
    if (!saved) {
      return { ok: false, reason: 'Storage refused the save. The leg was not added.' };
    }
    const pendingLog: CareLog = {
      id: 'pending-show-leg',
      species: speciesProfile.name,
      animalId: activeAnimal.id,
      dateIso,
      type: 'Show / Leg',
      title: `Show leg — ${activeAnimal.name}`,
      weightGrams: 0,
      showLegEarned: true,
      notes: '',
      createdAt: '',
      updatedAt: '',
    };
    const legCount = computeAnimalShowSummary(activeAnimal, shows, [
      ...activeAnimalLogs,
      pendingLog,
    ]).effectiveLegs;
    return { ok: true, legCount };
  };

  const openFormalPedigreePreview = (subject: Animal) => {
    const initialIncludePhoto = Boolean(settings.includePhotoOnPedigree);
    setPedigreeIncludePhotoOverride(initialIncludePhoto);
    const effectiveContactLine =
      pedigreePrintOptions.breederContactLine || buildDefaultBreederContactLine(settings);
    if (effectiveContactLine && !pedigreePrintOptions.breederContactLine) {
      setPedigreePrintOptions((prev) => ({
        ...prev,
        breederContactLine: effectiveContactLine,
      }));
    }
    const primaryPhotoRecord = initialIncludePhoto
      ? primaryPhotoByAnimalId.get(subject.id)
      : undefined;
    const primaryPhoto = primaryPhotoRecord
      ? primaryPhotoRecord.dataUrl ||
        (hydratedPedigreePhoto?.photoId === primaryPhotoRecord.id
          ? hydratedPedigreePhoto.dataUrl
          : primaryPhotoRecord.thumbnailDataUrl)
      : undefined;
    setBatchPrintSubjects(null);
    setBatchHydratedPhotos({});
    setPedigreeDocMode('formal_certificate');
    setPreviewDoc({
      title: `Formal Pedigree (.HTM / PDF) — ${subject.name}`,
      filename: `pedigree-${subject.tattoo || subject.id}.htm`,
      isPedigree: true,
      pedigreeSubject: subject,
      html: generateFormalPedigreeHtml(
        subject,
        allAnimals,
        speciesProfiles,
        settings,
        settings.defaultGenerations,
        primaryPhoto,
        {
          ...pedigreePrintOptions,
          breederContactLine: effectiveContactLine,
          shows,
          careLogs,
          woolHarvests: woolModuleVisible ? woolHarvests : [],
          woolModuleVisible,
          ancestorPhotosByAnimalId:
            pedigreePrintOptions.layoutPreset === 'family_portrait'
              ? familyPortraitPhotosByAnimalId
              : undefined,
        }
      ),
    });
  };

  const openBirthCertificatePreview = (subject: Animal) => {
    setBatchPrintSubjects(null);
    setBatchHydratedPhotos({});
    setBirthCertOptions((prev) => ({
      ...prev,
      companionFamilyName: subject.buyerName || prev.companionFamilyName || '',
    }));
    const primaryRec = primaryPhotoByAnimalId.get(subject.id);
    const photoUrl =
      primaryRec && birthCertOptions.includePrimaryPhoto
        ? primaryRec.dataUrl || primaryRec.thumbnailDataUrl
        : undefined;
    setPreviewDoc({
      title: `Pet Birth Certificate — ${subject.name}`,
      filename: buildPetBirthCertificateFileName(subject),
      birthCertSubject: subject,
      html: generatePetBirthCertificateHtml(subject, allAnimals, speciesProfiles, settings, {
        primaryPhotoDataUrl: photoUrl,
        companionFamilyName: subject.buyerName || birthCertOptions.companionFamilyName,
        keepsakeMessage: birthCertOptions.keepsakeMessage,
      }),
    });
  };

  const openBatchPrintPreview = () => {
    const resolved = resolveBatchPrintAnimals(
      checkedIds,
      filteredAnimals,
      animals,
      speciesProfile.name
    );
    if (resolved.length === 0) return;
    setPreviewDoc(null);
    setHydratedPedigreePhoto(null);
    setBatchHydratedPhotos({});
    setBatchPrintSubjects(resolved);
  };

  /** The tick sheet rides the herd's own selection and the shared print preview: no picker, no state. */
  const openStockSheetPreview = () => {
    const resolved = resolveBatchPrintAnimals(
      checkedIds,
      filteredAnimals,
      animals,
      speciesProfile.name
    );
    if (resolved.length === 0) return;
    const sheet = buildStockSheetPrintHtml({
      animals: resolved,
      speciesName: speciesProfile.name,
      workspaceName: settings.workspaceName,
      naming: settings.calendarImport?.identifierField,
    });
    setBatchPrintSubjects(null);
    setPreviewDoc({ title: sheet.title, filename: sheet.filename, html: sheet.html });
  };

  const appBaseUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';

  return (
    <div className="space-y-0.5 sm:space-y-5 max-sm:-mt-[15px] max-sm:flex max-sm:flex-col max-sm:gap-2 max-sm:space-y-0">
      {/* Dedicated Single Animal Profile View */}
      {activeAnimal ? (
        <AnimalProfileView
          deps={{
            WoolHarvestPanel,
            activeAlleleProvenance,
            activeAnimal,
            activeAnimalLogs,
            activeAnimalShowSummary,
            activeAnimalWithdrawal,
            activeAnimalWoolHarvests,
            activeCarriers,
            activeLineageAnalysis,
            allAnimals,
            alleleInference,
            appBaseUrl,
            careLogSubmitLock,
            effectiveWeightUnit,
            idLabels,
            includeThermalCageCardQr,
            inlineAnimalLock,
            logAdministrationRoute,
            logBodyConditionScore,
            logDateIso,
            logDosage,
            logFamachaScore,
            logFecalEggCount,
            logMedicationName,
            logNotes,
            editingCareLogId,
            onEditCareLog: startEditCareLog,
            onRecordShowLeg: recordHerdShowLeg,
            logTitle,
            logType,
            logUltrasoundFetalCount,
            logUltrasoundResult,
            logWeightInput,
            logWeightUnit,
            logWithdrawalDays,
            offspring,
            onDeleteCareLog,
            onIgnoreConflicts,
            onOpenHealthReference,
            onOpenPedigreeForAnimal,
            onStartBreedingForAnimal,
            onRestoreConflictAlert,
            breedings,
            onSaveAnimal,
            onToggleIncludePhotoOnPedigree,
            openBirthCertificatePreview,
            openFormalPedigreePreview,
            resetLogFields,
            setELegLightbox,
            setEditingAnimal,
            setLogAdministrationRoute,
            setLogBodyConditionScore,
            setLogDateIso,
            setLogDosage,
            setLogFamachaScore,
            setLogFecalEggCount,
            setLogMedicationName,
            setLogNotes,
            setLogTitle,
            setLogType,
            setLogUltrasoundFetalCount,
            setLogUltrasoundResult,
            setLogWeightInput,
            setLogWeightUnit,
            setLogWithdrawalDays,
            setMigrationModalState,
            setPreviewDoc,
            setShowAnimalModal,
            setShowColdStoreModal,
            setShowLogForm,
            setVisibleCareLogCount,
            settings,
            showLogForm,
            speciesGeneticsSpec,
            speciesProfile,
            herdById,
            conflictsByAnimalId,
            photosByAnimalId,
            primaryPhotoByAnimalId,
            speciesProfiles,
            store,
            submitCareLog,
            visibleCareLogCount,
            visibleCoiByAnimalId,
            weightMeta,
            weightPoints,
            orderedAnimalIds: filteredIds,
          }}
        />
      ) : (
        /* Species-Isolated Herd List View with Multi-Select */
        <>
          <div className="max-sm:contents flex flex-col lg:flex-row lg:flex-wrap lg:items-center justify-between gap-2 lg:gap-3">
            <div className="herd-search max-sm:order-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1 min-w-[220px]">
              {/* The desktop row has free space beside this field, so it grows there; the
                  placeholder itself stays short enough for the 356 px phone field. */}
              <div className="relative flex-1 min-w-[220px] max-w-md lg:max-w-lg">
                <Search
                  className="w-4 h-4 text-[var(--workspace-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  // One clean phrase: each field the search covers is named once. The species'
                  // identifier keeps its own first name (for a rabbit, "Ear Number") and the
                  // generic "ID" that used to lead the sentence is gone, because it said the
                  // same field twice. The visible hint is what a 356 px field holds.
                  aria-label={`Search ${speciesProfile.name} by name, ${identifierSearchTerm}, registration, GC number, breed, variety, notes${isAppRouteEnabled('cages') ? ', or cage' : ''}`}
                  placeholder={`Name, ${identifierSearchTerm}, reg, breed…`}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="w-full min-h-11 pl-9 pr-9 py-2 rounded-xl bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-sm"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear herd search"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-11 min-w-11 rounded-lg text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] flex items-center justify-center"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            <HerdSavedViewsBar
              scopeKey={herdViewsScope}
              presets={savedPresets}
              activePresetId={activePresetId}
              currentQuery={query}
              warning={savedViewWarning}
              onSavePreset={saveCurrentAsPreset}
              onApplyPreset={applyPreset}
              onDeletePreset={deletePreset}
            />

            <div className="max-sm:order-2 max-sm:gap-2 max-sm:p-0 w-full lg:w-auto flex flex-wrap items-center gap-2 p-0.5 sm:p-1 rounded-xl bg-[var(--workspace-surface)] border border-[var(--workspace-border)]">
                <label htmlFor="herd-status-select" className="sr-only">
                  Herd Status
                </label>
                <select
                  id="herd-status-select"
                  aria-label="Herd Status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as HerdStatusFilter)}
                  className="min-h-11 px-2 py-0.5 rounded-lg bg-[var(--workspace-accent-fill)] text-[var(--workspace-accent-on-fill)] text-[11px] font-medium shrink-0 tabular-nums"
                >
                  <option value="Active">Active ({activeCount})</option>
                  {cullCount > 0 || statusFilter === 'Cull' ? (
                    <option value="Cull">Cull list ({cullCount})</option>
                  ) : null}
                  <option value="Archived">Archived ({archivedOptionCount})</option>
                </select>
                {/* Sex and age are unlabelled compact dropdowns: the closed value names the
                    current choice, and the counts still follow the selected status scope. */}
                <select
                  id="herd-sex-select"
                  aria-label="Sex"
                  value={sexFilter}
                  onChange={(e) =>
                    setSexFilter(e.target.value as 'all' | 'Male' | 'Female')
                  }
                  className={SHARED_CLASS_1}
                >
                  <option value="all">All</option>
                  <option value="Male">{`${speciesProfile.maleLabel}s (${maleCount})`}</option>
                  <option value="Female">{`${speciesProfile.femaleLabel}s (${femaleCount})`}</option>
                </select>
                <select
                  id="herd-age-select"
                  aria-label="Age"
                  value={ageFilter}
                  onChange={(e) => setAgeFilter(e.target.value as HerdAgeFilter)}
                  className={SHARED_CLASS_1}
                >
                  <option value="all">All ages</option>
                  {HERD_AGE_BRACKETS.map((bracket) => (
                    <option key={bracket.key} value={bracket.key}>
                      {`${bracket.label} (${ageCountByGroup[bracket.key]})`}
                    </option>
                  ))}
                </select>
                {(
                  [
                    ...(forSaleCount > 0 || filterKey === 'ForSale'
                      ? ([['ForSale', `For Sale (${forSaleCount})`]] as const)
                      : []),
                    ...(speciesSampleRecordCount > 0
                      ? ([['Sample', `Sample only (${sampleCount})`]] as const)
                      : []),
                    ...(withdrawalCount > 0 || filterKey === 'Withdrawal'
                      ? ([['Withdrawal', `Withdrawal (${withdrawalCount})`]] as const)
                      : []),
                    ...(needsAttentionCount > 0 || filterKey === 'NeedsAttention'
                      ? ([['NeedsAttention', `Needs Attention (${needsAttentionCount})`]] as const)
                      : []),
                    ...(needsFixCount > 0 || filterKey === 'NeedsFix'
                      ? ([['NeedsFix', `Needs Fix (${needsFixCount})`]] as const)
                      : []),
                    ...(conflictsCount > 0 || filterKey === 'Conflicts'
                      ? ([['Conflicts', `Conflicts (${conflictsCount})`]] as const)
                      : []),
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={filterKey === key}
                    onClick={() => setFilterKey(filterKey === key ? 'all' : key)}
                    className={`min-h-11 px-2 py-0.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                      filterKey === key
                        ? SHARED_CLASS_2
                        : key === 'Withdrawal' || key === 'NeedsAttention' || key === 'NeedsFix' || key === 'Conflicts'
                        ? 'text-[var(--workspace-terracotta)] hover:bg-[var(--workspace-terracotta-tint)]'
                        : key === 'ForSale'
                        ? 'text-[var(--workspace-sage)] hover:bg-[var(--workspace-sage-tint)]'
                        : 'text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                {(missingPhotoCount > 0 || missingPhotoOnly) && (
                  <button
                    type="button"
                    aria-pressed={missingPhotoOnly}
                    onClick={() => setMissingPhotoOnly((prev) => !prev)}
                    className={`min-h-11 px-2 py-0.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)] ${
                      missingPhotoOnly
                        ? SHARED_CLASS_2
                        : 'text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]'
                    }`}
                  >
                    {`No Photo Yet (${missingPhotoCount})`}
                  </button>
                )}
                <span role="status" aria-live="polite" className="sr-only">
                  {missingPhotoOnly
                    ? `Showing ${filteredAnimals.length} ${filteredAnimals.length === 1 ? 'animal' : 'animals'} with no photo yet.`
                    : ''}
                </span>
                {(pendingPedigreeCount > 0 || pendingPedigreeOnly) && (
                  <button
                    type="button"
                    aria-pressed={pendingPedigreeOnly}
                    onClick={() => setPendingPedigreeOnly((prev) => !prev)}
                    className={`min-h-11 px-2 py-0.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)] ${
                      pendingPedigreeOnly
                        ? SHARED_CLASS_2
                        : 'text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]'
                    }`}
                  >
                    {`Pending Pedigree (${pendingPedigreeCount})`}
                  </button>
                )}
                {pendingPedigreeOnly && (
                  <span role="status" aria-live="polite" className="sr-only">
                    {`Showing ${filteredAnimals.length} ${filteredAnimals.length === 1 ? 'animal' : 'animals'} waiting on a paper pedigree.`}
                  </span>
                )}
            </div>

            {/* Phone: sort/view controls sit above the list (order 3) alongside Add so keepers
                do not scroll past the whole herd to sort or group by breed. */}
            <div className="max-sm:contents flex flex-wrap items-center gap-2 max-w-full">
              <div className="max-sm:order-3 flex flex-wrap items-center gap-2 sm:contents max-w-full">
              <label htmlFor="herd-sort-select" className="sr-only">
                Sort Herd Animals
              </label>
              <select
                id="herd-sort-select"
                aria-label="Sort herd list"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as HerdSortOption)}
                className={SHARED_CLASS_3}
              >
                <option value="default">Sort: Default Order</option>
                <option value="conflicts_first">Sort: Conflicts First</option>
                <option value="withdrawal_soonest">Sort: Withdrawal Clear Date</option>
                <option value="name">Sort: Name (A–Z)</option>
                <option value="tattoo">Sort: {idLabels.shortLabel}</option>
                <option value="newest_dob">Sort: Newest Birth Date</option>
                <option value="breed">Sort: Breed (A–Z)</option>
              </select>

              <label htmlFor="herd-breed-view-select" className="sr-only">
                Herd breed view
              </label>
              <select
                id="herd-breed-view-select"
                aria-label="Herd breed view"
                value={herdViewMode}
                onChange={(e) => {
                  const mode = e.target.value as SpeciesHerdViewMode;
                  setBreedFilter('');
                  setSortBy(mode === 'by-breed' ? 'breed' : 'default');
                  onUpdateSettings(
                    {
                      speciesHerdView: {
                        ...(settings.speciesHerdView ?? {}),
                        [speciesProfile.name]: mode,
                      },
                    },
                    { silent: true }
                  );
                }}
                title={`Saved for ${speciesProfile.name}: another species keeps its own choice`}
                className={SHARED_CLASS_3}
              >
                <option value="together">Herd view: All breeds together</option>
                <option value="by-breed">Herd view: One breed at a time</option>
              </select>

              {herdViewMode === 'by-breed' && breedGroupCount > 1 && (
                <>
                  <div ref={breedMenuRef} className="relative max-w-full">
                    <button
                      ref={breedMenuButtonRef}
                      type="button"
                      aria-haspopup="listbox"
                      aria-expanded={breedMenuOpen}
                      aria-controls={breedMenuOpen ? 'herd-breed-filter-listbox' : undefined}
                      onClick={() => setBreedMenuOpen((open) => !open)}
                      className="min-h-11 max-w-full px-3 py-2 rounded-xl bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
                    >
                      <span>{breedChoiceLabel}</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 shrink-0 transition-transform ${breedMenuOpen ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                    {breedMenuOpen && (
                      <div
                        id="herd-breed-filter-listbox"
                        role="listbox"
                        aria-label="Breed filter"
                        className="absolute left-0 z-(--z-chrome) max-sm:bottom-full max-sm:mb-1 min-w-full max-w-[min(18rem,calc(100vw-2rem))] max-h-56 overflow-y-auto rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] shadow-lg py-1 scrollbar-themed sm:mt-1"
                      >
                        <button
                          type="button"
                          role="option"
                          aria-selected={breedFilter === ''}
                          onClick={() => {
                            setBreedFilter('');
                            setBreedMenuOpen(false);
                            breedMenuButtonRef.current?.focus();
                          }}
                          className={`w-full min-h-11 px-3 py-1.5 text-left text-xs font-medium whitespace-nowrap ${
                            breedFilter === ''
                              ? SHARED_CLASS_2
                              : SHARED_CLASS_4
                          }`}
                        >
                          All breeds ({breedScopedAnimals.length})
                        </button>
                        {herdBreeds.map((group) => (
                          <button
                            key={group.breed}
                            type="button"
                            role="option"
                            aria-selected={breedFilter === group.breed}
                            onClick={() => {
                              setBreedFilter(group.breed);
                              setBreedMenuOpen(false);
                              breedMenuButtonRef.current?.focus();
                            }}
                            className={`w-full min-h-11 px-3 py-1.5 text-left text-xs font-medium whitespace-nowrap ${
                              breedFilter === group.breed
                                ? SHARED_CLASS_2
                                : SHARED_CLASS_4
                            }`}
                          >
                            {group.breed} ({group.count})
                          </button>
                        ))}
                        {noBreedCount > 0 && (
                          <button
                            type="button"
                            role="option"
                            aria-selected={breedFilter === HERD_NO_BREED_FILTER}
                            onClick={() => {
                              setBreedFilter(HERD_NO_BREED_FILTER);
                              setBreedMenuOpen(false);
                              breedMenuButtonRef.current?.focus();
                            }}
                            className={`w-full min-h-11 px-3 py-1.5 text-left text-xs font-medium whitespace-nowrap ${
                              breedFilter === HERD_NO_BREED_FILTER
                                ? SHARED_CLASS_2
                                : SHARED_CLASS_4
                            }`}
                          >
                            No breed ({noBreedCount})
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <span className="text-[11px] text-[var(--workspace-muted)] min-w-0">
                    Not a herd boundary: every animal stays in this {speciesProfile.name} herd.
                  </span>
                </>
              )}

              {forSaleCount > 0 && isAppRouteEnabled('pedigree-cards') && (
                <button
                  type="button"
                  onClick={() =>
                    setPreviewDoc({
                      title: `For-Sale Catalog — ${speciesProfile.name} (${forSaleCount})`,
                      filename: buildBreederShowcaseFileName(
                        settings.workspaceName,
                        speciesProfile.name
                      ),
                      html: '',
                      isShowcase: true,
                    })
                  }
                  title="Preview, print stock sheet, or export a zero-server HTML For-Sale Catalog"
                  className="min-h-11 max-w-full px-3.5 py-2 rounded-xl border border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)]/55 text-[var(--workspace-ink)] hover:brightness-105 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Tag className={SHARED_CLASS_5} aria-hidden="true" />
                  <span>For-Sale Catalog ({forSaleCount})</span>
                </button>
              )}

              {isAppRouteEnabled('bench') && onOpenBench && (
                <button
                  type="button"
                  onClick={onOpenBench}
                  title="Open fast sequential Bench entry mode (Shortcut: K)"
                  className="min-h-11 max-w-full px-3.5 py-2 rounded-xl border border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)] hover:brightness-105 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <ClipboardCheck className={SHARED_CLASS_5} aria-hidden="true" />
                  <span>Bench</span>
                </button>
              )}

              {qrCodesEnabled && (
                <button
                  ref={qrTriggerRef}
                  type="button"
                  onClick={() => setQrScannerOpen(true)}
                  className="min-h-11 max-w-full px-3.5 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <QrCode className={SHARED_CLASS_5} aria-hidden="true" />
                  <span>Scan Card</span>
                </button>
              )}

              {/* The button belongs to the `e-legs` module, which is hidden today; one switch
                  turns on the E-Legs screen and this Herd door together. */}
              {onOpenELegs && (
                <ModuleOwned moduleId="e-legs" label="E-Legs">
                  <LegEntryButton onOpen={onOpenELegs} />
                </ModuleOwned>
              )}

              </div>

              {/* An empty herd already shows its own Register First door in the list card; a
                  second Add button here only repeats the same form. The empty Archived view keeps
                  this toolbar button because its card has no Register First door. */}
              {!(animals.length === 0 && statusFilter !== 'Archived') && (
                <div className="max-sm:order-3 max-w-full">
                  <button
                    type="button"
                    onClick={beginAddAnimal}
                    className="min-h-11 max-w-full px-4 py-2 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Add {speciesProfile.name}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Sort and herd-view preferences save from the row above. */}
          <SaveFailureNotice scope="settings" />

          {hiddenFromActiveLabel && (
            <p className="max-sm:order-5 text-[11px] text-[var(--workspace-muted)] px-0.5" data-testid="herd-active-hint">
              {hiddenFromActiveLabel}
            </p>
          )}

          {/* Carrier Trait Screening & Finder Strip */}
          <ModuleOwned moduleId="genetics" label="Herd Carrier Filter">
            <HerdCarrierFilter
              {...{
              carrierFilterMode,
              setCarrierFilterMode,
              carrierTraitQuery,
              setCarrierTraitQuery,
              carrierSuggestions,
              filteredAnimals,
              }}
            />
          </ModuleOwned>

          {/* Multi-Select Bulk Action Bar */}
          <HerdBulkActionBar
            {...{
            checkedIds,
            setCheckedIds,
            confirmBatchDelete,
            setConfirmBatchDelete,
            statusFilter,
            speciesProfile,
            store,
            openBatchPrintPreview,
            openStockSheetPreview,
            onDeleteAnimalsBatch,
            setMigrationModalState,
            onCompareTwo: (firstId, secondId, triggerEl) => {
              compareTriggerRef.current = triggerEl ?? null;
              setComparePair([firstId, secondId]);
            },
            }}
          />

          {/* Herd List Card */}
          <HerdListCard
            {...{
            allShownChecked,
            animals,
            carrierAnalysisById,
            checkedIdSet,
            conflictsByAnimalId,
            effectiveWeightUnit,
            filteredAnimals,
            hasActiveHerdFilters,
            herdVirtual,
            pedigreeKnown3GenById,
            photosByAnimalId,
            primaryPhotoByAnimalId,
            query,
            setQuery,
            settings,
            speciesProfile,
            statusFilter,
            onResetHerdFilters: resetHerdFilters,
            store,
            toggleChecked,
            toggleSelectAllShown,
            visibleAnimals,
            visibleCoiByAnimalId,
            withdrawalByAnimalId,
            isSampleAnimal,
            setEditingAnimal,
            setShowAnimalModal,
            }}
          />
        </>
      )}

      <HerdOverlays
        deps={{
            allAnimals,
            animals,
            cages,
            shows,
            careLogs,
            woolHarvests,
            speciesProfile,
            primaryPhotoByAnimalId,
            isConstrainedDevice,
            appBaseUrl,
            batchHydratedPhotos,
            batchPhotoHydrating,
            batchPrintOptions,
            batchPrintSubjects,
            birthCertOptions,
            buildBreederShowcaseFileName,
            buildShareablePedigreeCardFileName,
            closeELegLightbox,
            eLegLightbox,
            eLegLightboxRef,
            editingAnimal,
            editingAnimalCareLogs,
            effectiveWeightUnit,
            familyPortraitPhotosByAnimalId,
            finishSampleAsk,
            generateBreederShowcaseHtml,
            generateFormalPedigreeHtml,
            generatePetBirthCertificateHtml,
            generateShareablePedigreeCardHtml,
            generateThermalCageCardHtml,
            hydratedPedigreePhoto,
            includeThermalCageCardQr,
            migrationModalState,
            onDeleteAnimal,
            onDismissSampleBeforeAdd: () => setShowSampleBeforeAdd(false),
            onMigrateAnimalsSpecies,
            onOpenImportExportHub,
            onSaveAnimal,
            onUpdateSettings,
            pedigreeDocMode,
            pedigreeIncludePhotoOverride,
            pedigreePrintOptions,
            previewDoc,
            setBatchHydratedPhotos,
            setBatchPhotoHydrating,
            setBatchPrintOptions,
            setBatchPrintSubjects,
            setBirthCertOptions,
            setCheckedIds,
            setFamilyPortraitPhotosByAnimalId,
            setHydratedPedigreePhoto,
            setIncludeThermalCageCardQr,
            setMigrationModalState,
            setPedigreeDocMode,
            setPedigreeIncludePhotoOverride,
            setPedigreePrintOptions,
            setPreviewDoc,
            setShowAnimalModal,
            setShowColdStoreModal,
            setShowcaseOptions,
            settings,
            showAnimalModal,
            showColdStoreModal,
            showSampleBeforeAdd,
            showSpeciesSettings,
            setShowSpeciesSettings,
            showcaseHydratedPhotos,
            showcaseOptions,
            snapshot,
            speciesProfiles,
            speciesSampleRecordCount,
            store,
        }}
      />

      <CompareTwoAnimalsModal
        open={comparePair !== null}
        onClose={() => {
          setComparePair(null);
          queueMicrotask(() => compareTriggerRef.current?.focus());
        }}
        animalA={comparePair ? herdById.get(comparePair[0]) ?? null : null}
        animalB={comparePair ? herdById.get(comparePair[1]) ?? null : null}
        herdById={herdById}
        photosByAnimalId={photosByAnimalId}
        primaryPhotoByAnimalId={primaryPhotoByAnimalId}
        effectiveWeightUnit={effectiveWeightUnit}
        todayIso={todayDateIso()}
        speciesProfile={speciesProfile}
      />

      {qrCodesEnabled && qrScannerOpen && (
        <QrCardScannerModal
          open={qrScannerOpen}
          onClose={() => {
            setQrScannerOpen(false);
            queueMicrotask(() => qrTriggerRef.current?.focus());
          }}
          animals={animals}
          cages={cages}
          onSelectAnimal={(animalId) => store.setSelectedAnimalId(animalId)}
        />
      )}
    </div>
  );
}

