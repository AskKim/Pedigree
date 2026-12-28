/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The full animal profile page — header and actions, vital cards, genetics and
 * clearance proofs, pedigree and showcase actions, photos, the care journal, shows and sales panels.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Section extracted verbatim from `HerdScreen.tsx` on 2026-12-02 (IMP-559). The screen owns every
 * handler, lock and piece of state; this module renders the same element tree in the same order, and
 * keeps the same guards, thresholds and formatting.
 */
import type { useAsyncKeyedLock, useAsyncSubmitLock } from '@utils/useAsyncSubmitLock';
import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps, ComponentType, Dispatch, FormEvent, LazyExoticComponent, SetStateAction } from 'react';
import { AlertCircle, AlertTriangle, Archive, ArchiveRestore, ArrowRightLeft, Award, CheckCircle2, ChevronLeft, ChevronRight, Edit3, FileText, GitFork, Maximize2, Plus, Printer, RotateCcw, ShieldAlert, Tag } from 'lucide-react';
import { BackControl } from '../BackControl';
import { isAppRouteEnabled } from '../../app/ModuleHider';
import type { ActiveSpeciesData } from '../../hooks/workspaceStore/storeFacades';
import type {
  Animal,
  AnimalConflictKind,
  BreedingRecord,
  CareLog,
  CareLogType,
  SpeciesProfile,
  UltrasoundResult,
  WeightUnit,
  WorkspaceSettings,
  WoolHarvest,
} from '../../domain/models';
import {
  doesAnimalNeedAttention,
  formatBreedVariety,
  formatBreedingStatusForSpecies,
  formatCurrencyCents,
  formatIsoDateForDisplay,
  formatReadableDate,
  formatSexForSpecies,
  formatWeight,
  getCullKind,
  getSpeciesParentLabels,
  isAnimalArchived,
  isAnimalAvailableForSale,
  isAnimalCullPending,
  normalizeOwnershipType,
  speciesAgeWarning,
  todayDateIso,
} from '../../domain/models';
import { formatGenotypeArray } from '../../domain/geneticsEngine';
import { formatPairingLabel } from '../../domain/pairingLabel';
import type { AnimalCarrierLineageAnalysis } from '../../domain/carrierGenetics';
import { formatClearedProofBadge, getAnimalCarrierDisclosures } from '../../domain/carrierGenetics';
import type { AnimalWithdrawalEvaluation } from '../../domain/alerts';
import {
  SpeciesGeneticsSpec,
} from '../../domain/geneticsEngine';
import {
  AnimalAlleleProvenanceResult,
  inferHiddenAlleles,
} from '../../domain/genetics/alleleInference';
import type { CoiAnalysis } from '../../domain/pedigreeCalculator';
import { getPedigreeCompletenessSummary } from '../../domain/pedigreeCalculator';
import { computeAnimalShowSummary, formatLegCount } from '../../domain/showResults';
import type { AnimalSaveDraft } from '../../domain/animalConflicts';
import { buildBreederShowcaseFileName } from '../../domain/breederShowcase';
import { generateThermalCageCardHtml } from '../../domain/syncAndExports/thermalCageCard';
import {
  loadThermalLabelPreset,
  resolveThermalPresetOptions,
} from '../../domain/syncAndExports/thermalLabelPresets';
import {
  getAdjacentAnimalIds,
  resolveSwipeDirection,
} from '../../domain/adjacentAnimalNav';
import type { OptimizedImagePayload } from '../../domain/imageOptimizationSpec';
import type { HerdScreenStore } from '../herdScreenStoreProps';
import type { PreviewDocument } from './HerdOverlays';
import { formatGrandChampionNumber } from '../../domain/grandChampionLabel';
import { AnimalPhotoGallery } from '../AnimalPhotoGallery';
import { ColorGeneticsNotice } from '../ColorGeneticsNotice';
import { ColoredGenotypeDisplay } from '../ColoredGenotypeDisplay';
import { ModuleOwned } from '../ModuleOwned';
import { HerdCareJournal, type ShowLegRecordResult } from './HerdCareJournal';
import { AnimalTimelineSection } from './AnimalTimelineSection';
import { ParentScorecardCard } from './ParentScorecardCard';
import { SaveFailureNotice } from '../SaveFailureNotice';
import { hasVeryLongWord } from '../../utils/browserUiHelpers';

const SHARED_CLASS_1 = 'min-h-[44px] px-3 py-1.5 rounded-lg border border-[var(--workspace-border)] text-xs font-medium hover:bg-[var(--workspace-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap';
const SHARED_CLASS_2 = 'min-h-[36px] px-3 py-1.5 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-xs font-medium hover:bg-[var(--workspace-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap';
const SHARED_CLASS_3 = 'bg-[var(--workspace-terracotta-tint)] border border-[var(--workspace-terracotta)] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3';
const SHARED_CLASS_4 = 'text-[var(--workspace-muted)]';
const SHARED_CLASS_5 = 'px-3 py-2 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)]';
const SHARED_CLASS_6 = 'underline font-medium text-[var(--workspace-ink)] hover:text-[var(--workspace-sage)]';
const SHARED_CLASS_7 = 'flex flex-wrap items-center justify-between gap-2';
const SHARED_CLASS_8 = 'space-y-3 border-b border-[var(--workspace-border)] pb-5';
const SHARED_CLASS_9 = 'font-semibold text-[var(--workspace-ink)]';
const SHARED_CLASS_10 = 'w-5 h-5 text-[var(--workspace-terracotta)] mt-0.5 shrink-0';
const SHARED_CLASS_11 = 'flex flex-wrap items-center gap-2 max-w-full';
const SHARED_CLASS_12 = 'text-[11px] text-[var(--workspace-muted)]';
const SHARED_CLASS_13 = 'text-[var(--workspace-muted)] font-medium';
const SHARED_CLASS_14 = 'text-[var(--workspace-ink)]';
const SHARED_CLASS_15 = 'font-mono tabular-nums text-[var(--workspace-muted)]';
const SHARED_CLASS_16 = 'font-mono text-sm font-semibold tabular-nums mt-0.5';
const SHARED_CLASS_17 = 'flex items-start gap-2.5 min-w-0';
const SHARED_CLASS_18 = 'w-3.5 h-3.5 text-[var(--workspace-sage)]';
const SHARED_CLASS_19 = 'flex flex-wrap items-center gap-2';

type WoolHarvestPanelProps = ComponentProps<typeof import('../WoolHarvestPanel')['WoolHarvestPanel']>;

export interface AnimalProfileViewDeps {
  WoolHarvestPanel: LazyExoticComponent<ComponentType<WoolHarvestPanelProps>>;
  activeAlleleProvenance: AnimalAlleleProvenanceResult | null;
  activeAnimal: Animal;
  activeAnimalLogs: CareLog[];
  activeAnimalShowSummary: ReturnType<typeof computeAnimalShowSummary> | null;
  activeAnimalWithdrawal: AnimalWithdrawalEvaluation | null;
  activeAnimalWoolHarvests: WoolHarvest[];
  activeCarriers: ReturnType<typeof getAnimalCarrierDisclosures>;
  activeLineageAnalysis: AnimalCarrierLineageAnalysis | null;
  allAnimals: Animal[];
  alleleInference: ReturnType<typeof inferHiddenAlleles> | null;
  appBaseUrl: string;
  careLogSubmitLock: ReturnType<typeof useAsyncSubmitLock>;
  effectiveWeightUnit: WeightUnit;
  idLabels: { fieldLabel: string; shortLabel: string; placeholder: string; };
  includeThermalCageCardQr: boolean;
  inlineAnimalLock: ReturnType<typeof useAsyncKeyedLock>;
  logAdministrationRoute: string;
  logBodyConditionScore: string;
  logDateIso: string;
  logDosage: string;
  logFamachaScore: string;
  logFecalEggCount: string;
  logMedicationName: string;
  logNotes: string;
  editingCareLogId?: string | null;
  onEditCareLog?: (log: CareLog) => void;
  onRecordShowLeg: () => Promise<ShowLegRecordResult>;
  logTitle: string;
  logType: CareLogType;
  logUltrasoundFetalCount: string;
  logUltrasoundResult: UltrasoundResult;
  logWeightInput: string;
  logWeightUnit?: WeightUnit;
  logWithdrawalDays: string;
  offspring: Animal[];
  onDeleteCareLog: (id: string) => void;
  onIgnoreConflicts: (animalId: string, kinds: AnimalConflictKind[]) => void;
  onOpenHealthReference: ((section?: "all" | "pdfs" | "wikis" | undefined) => void) | undefined;
  onOpenPedigreeForAnimal: (animalId: string) => void;
  onStartBreedingForAnimal?: ((animalId: string) => void) | undefined;
  breedings?: BreedingRecord[] | undefined;
  onRestoreConflictAlert: (animalId: string, kinds?: AnimalConflictKind[] | undefined) => void;
  onSaveAnimal: (draft: AnimalSaveDraft, pendingPhotos?: (OptimizedImagePayload & { caption?: string | undefined; })[] | undefined) => Promise<string | null>;
  onToggleIncludePhotoOnPedigree: (include: boolean) => void;
  openBirthCertificatePreview: (subject: Animal) => void;
  openFormalPedigreePreview: (subject: Animal) => void;
  resetLogFields: () => void;
  setELegLightbox: Dispatch<SetStateAction<{ imageUrl: string; title: string; subtitle?: string | undefined; } | null>>;
  setEditingAnimal: Dispatch<SetStateAction<Animal | null>>;
  setLogAdministrationRoute: Dispatch<SetStateAction<string>>;
  setLogBodyConditionScore: Dispatch<SetStateAction<string>>;
  setLogDateIso: Dispatch<SetStateAction<string>>;
  setLogDosage: Dispatch<SetStateAction<string>>;
  setLogFamachaScore: Dispatch<SetStateAction<string>>;
  setLogFecalEggCount: Dispatch<SetStateAction<string>>;
  setLogMedicationName: Dispatch<SetStateAction<string>>;
  setLogNotes: Dispatch<SetStateAction<string>>;
  setLogTitle: Dispatch<SetStateAction<string>>;
  setLogType: Dispatch<SetStateAction<CareLogType>>;
  setLogUltrasoundFetalCount: Dispatch<SetStateAction<string>>;
  setLogUltrasoundResult: Dispatch<SetStateAction<UltrasoundResult>>;
  setLogWeightInput: Dispatch<SetStateAction<string>>;
  setLogWeightUnit?: Dispatch<SetStateAction<WeightUnit>>;
  setLogWithdrawalDays: Dispatch<SetStateAction<string>>;
  setMigrationModalState: Dispatch<SetStateAction<{ mode: "multi-select" | "single"; animalIds: string[]; } | null>>;
  setPreviewDoc: Dispatch<SetStateAction<PreviewDocument | null>>;
  setShowAnimalModal: Dispatch<SetStateAction<boolean>>;
  setShowColdStoreModal: Dispatch<SetStateAction<boolean>>;
  setShowLogForm: Dispatch<SetStateAction<boolean>>;
  setVisibleCareLogCount: Dispatch<SetStateAction<number>>;
  settings: WorkspaceSettings;
  showLogForm: boolean;
  speciesGeneticsSpec: SpeciesGeneticsSpec | null;
  speciesProfile: ActiveSpeciesData['speciesProfile'];
  herdById: Map<string, Animal>;
  conflictsByAnimalId: ActiveSpeciesData['conflictsByAnimalId'];
  photosByAnimalId: ActiveSpeciesData['photosByAnimalId'];
  primaryPhotoByAnimalId: ActiveSpeciesData['primaryPhotoByAnimalId'];
  speciesProfiles: SpeciesProfile[];
  store: HerdScreenStore;
  submitCareLog: (e: FormEvent<Element>) => Promise<void>;
  visibleCareLogCount: number;
  visibleCoiByAnimalId: Map<string, CoiAnalysis>;
  weightMeta: { unitLabel: string; shortUnit: string; placeholder: string; };
  weightPoints: CareLog[];
  orderedAnimalIds?: readonly string[];
}

export type AnimalProfileViewProps = AnimalProfileViewDeps;

export function AnimalProfileView({ deps }: { deps: AnimalProfileViewDeps }) {
  const {
    activeAnimal,
    activeAnimalShowSummary,
    activeLineageAnalysis,
    speciesProfile,
    store,
    activeCarriers,
    inlineAnimalLock,
    onStartBreedingForAnimal,
    activeAnimalWithdrawal,
    offspring,
    speciesGeneticsSpec,
    setShowAnimalModal,
    setEditingAnimal,
    primaryPhotoByAnimalId,
    onRestoreConflictAlert,
    effectiveWeightUnit,
    conflictsByAnimalId,
    idLabels,
    onIgnoreConflicts,
    photosByAnimalId,
    setPreviewDoc,
    onSaveAnimal,
  } = deps;
  const { editingCareLogId = null, breedings = [] } = deps;
  const alleleInference = deps.alleleInference;
  // Two-press arm for the terminal cull: the first press asks, the second archives for good.
  const [confirmFinishHardCull, setConfirmFinishHardCull] = useState(false);
  const parentLabels = getSpeciesParentLabels(speciesProfile);
  // The repair pass writes this marker into Notes when an imported parent ID is not in the herd.
  const hasUnlinkedMissingParentNote = (role: 'sire' | 'dam') =>
    (activeAnimal.notes || '').includes(`[Health Repair: unlinked missing ${role} ID `);
  const cullKind = getCullKind(activeAnimal);
  const ageWarning = speciesAgeWarning(
    activeAnimal.birthDateIso,
    activeAnimal.species,
    isAnimalArchived(activeAnimal) ? undefined : activeAnimal.status,
    todayDateIso()
  );
  // On unless a keeper turns it off in Settings; off keeps the plain inbreeding sentence only.
  const showShowBreederTerms = deps.settings.showShowBreederTerms !== false;
  // The gallery sits below the metrics: at 390 wide its own Inspect button was 1,142 px down, off
  // the first screen. This door in the header opens the same full-size viewer on the primary photo.
  const [inspectPhotoRequest, setInspectPhotoRequest] = useState<{ photoId: string; token: number } | null>(null);
  const detailHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const steppedViaNavRef = useRef(false);
  const [navAnnouncement, setNavAnnouncement] = useState('');
  const adjacentNav = useMemo(
    () => getAdjacentAnimalIds(deps.orderedAnimalIds ?? [], activeAnimal.id),
    [deps.orderedAnimalIds, activeAnimal.id]
  );
  const showAdjacentNav = adjacentNav.index !== -1 && adjacentNav.total > 1;
  // Opening an animal announces it: focus lands on its name heading, not on <body>.
  useEffect(() => {
    detailHeadingRef.current?.focus({ preventScroll: true });
  }, [activeAnimal.id]);

  useEffect(() => {
    if (steppedViaNavRef.current && adjacentNav.index !== -1 && adjacentNav.total > 1) {
      setNavAnnouncement(
        `Showing ${activeAnimal.name || 'animal'}, ${adjacentNav.index + 1} of ${adjacentNav.total}.`
      );
      steppedViaNavRef.current = false;
    }
  }, [activeAnimal.id, activeAnimal.name, adjacentNav.index, adjacentNav.total]);

  const navigateAdjacentAnimal = (targetId: string | null) => {
    if (!targetId) return;
    steppedViaNavRef.current = true;
    store.setSelectedAnimalId(targetId);
  };

  const isSwipeGestureAllowed = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false;
    if (
      target.closest(
        'input, textarea, select, button, a, [contenteditable="true"], [role="slider"], .overflow-x-auto'
      )
    ) {
      return false;
    }
    let node: Element | null = target;
    while (node && node !== document.body) {
      if (node.scrollWidth > node.clientWidth + 2) {
        const overflowX =
          typeof window !== 'undefined' ? window.getComputedStyle(node).overflowX : '';
        if (overflowX === 'auto' || overflowX === 'scroll') {
          return false;
        }
      }
      node = node.parentElement;
    }
    return true;
  };

  const handleProfileTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!showAdjacentNav || e.touches.length !== 1) {
      swipeStartRef.current = null;
      return;
    }
    if (typeof window !== 'undefined' && window.getSelection()?.toString()) {
      swipeStartRef.current = null;
      return;
    }
    if (!isSwipeGestureAllowed(e.target)) {
      swipeStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY, active: true };
  };

  const handleProfileTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length > 1) {
      swipeStartRef.current = null;
    }
  };

  const handleProfileTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || !start.active || !showAdjacentNav || e.changedTouches.length !== 1) {
      return;
    }
    if (typeof window !== 'undefined' && window.getSelection()?.toString()) {
      return;
    }
    const touch = e.changedTouches[0];
    const direction = resolveSwipeDirection(touch.clientX - start.x, touch.clientY - start.y);
    if (direction === 'prev') {
      navigateAdjacentAnimal(adjacentNav.prevId);
    } else if (direction === 'next') {
      navigateAdjacentAnimal(adjacentNav.nextId);
    }
  };
  const profilePhotos = photosByAnimalId.get(activeAnimal.id) || [];
  const photoDoor = primaryPhotoByAnimalId.get(activeAnimal.id) ?? profilePhotos[0] ?? null;
  const doeBreedings = useMemo(
    () =>
      activeAnimal.sex === 'Female'
        ? breedings.filter((b) => b.damId === activeAnimal.id)
        : [],
    [activeAnimal.sex, activeAnimal.id, breedings]
  );
  const factsCoi = deps.visibleCoiByAnimalId.get(activeAnimal.id);
  const factsCompleteness = factsCoi ? getPedigreeCompletenessSummary(factsCoi) : null;
  const inbreedingExplanation = factsCompleteness?.isIncompleteZeroOutcross
    ? activeAnimal.sireId && activeAnimal.damId
      ? 'Inbreeding: 0% only means no shared ancestor was found in the generations this herd records. Earlier generations are missing, so this is not proof they are unrelated.'
      : activeAnimal.sireId || activeAnimal.damId
        ? 'Inbreeding: 0% only means no shared ancestor was found in the generations this herd records. One parent is missing, so this is not proof they are unrelated.'
        : 'Inbreeding: 0% only means no shared ancestor was found in the generations this herd records. Parents are missing, so this is not proof they are unrelated.'
    : 'Inbreeding: 0% means the parents are unrelated. A higher number means shared ancestors.';
  return (
    <>
<div
  className="space-y-2 sm:space-y-4"
  onTouchStart={handleProfileTouchStart}
  onTouchMove={handleProfileTouchMove}
  onTouchEnd={handleProfileTouchEnd}
  onTouchCancel={() => {
    swipeStartRef.current = null;
  }}
>
  {navAnnouncement && (
    <p role="status" aria-live="polite" className="sr-only">
      {navAnnouncement}
    </p>
  )}
  {/* One shared top row: Back top-left, with the two record moves beside it on a phone. */}
  <div className="flex flex-wrap items-center gap-3">
    <BackControl onBack={() => store.setSelectedAnimalId(null)} />
    {showAdjacentNav && (
      <div
        role="group"
        aria-label="Step between animals"
        className="inline-flex items-center gap-1 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] p-0.5"
      >
        <button
          type="button"
          aria-label="Previous animal"
          disabled={!adjacentNav.prevId}
          onClick={() => navigateAdjacentAnimal(adjacentNav.prevId)}
          className="min-h-11 min-w-11 px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1 hover:bg-[var(--workspace-subtle)] disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
        >
          <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Prev</span>
        </button>
        <span className="px-1.5 text-xs font-mono tabular-nums text-[var(--workspace-muted)] whitespace-nowrap">
          {adjacentNav.index + 1} of {adjacentNav.total}
        </span>
        <button
          type="button"
          aria-label="Next animal"
          disabled={!adjacentNav.nextId}
          onClick={() => navigateAdjacentAnimal(adjacentNav.nextId)}
          className="min-h-11 min-w-11 px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1 hover:bg-[var(--workspace-subtle)] disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
        </button>
      </div>
    )}
      {/* A finished hard cull is final: no restore control, and the line below says which archive it is. */}
      {!(isAnimalArchived(activeAnimal) && cullKind === 'Hard') && (
      <button
        type="button"
        disabled={inlineAnimalLock.isKeyLocked(`archive-${activeAnimal.id}`)}
        onClick={() =>
          void inlineAnimalLock.runKeyLocked(`archive-${activeAnimal.id}`, () =>
            store.archiveAnimals([activeAnimal.id], !isAnimalArchived(activeAnimal))
          )
        }
        className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-55 ${
          isAnimalArchived(activeAnimal)
            ? 'border-[var(--workspace-sage)] text-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)]'
            : 'border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)]'
        }`}
      >
        {isAnimalArchived(activeAnimal) ? (
          <>
            <ArchiveRestore className="w-3.5 h-3.5" aria-hidden="true" />
            Restore to Active
          </>
        ) : (
          <>
            <Archive className="w-3.5 h-3.5" aria-hidden="true" />
            Move to Archived
          </>
        )}
      </button>
      )}
      {isAnimalArchived(activeAnimal) && (
        <p className="basis-full text-[11px] text-[var(--workspace-muted)]">
          {cullKind === 'Hard'
            ? 'This animal is archived after a hard cull. It is finished and cannot return to breeding.'
            : cullKind === 'Soft'
            ? 'This animal is archived after a soft cull. It was marked for sale, so Restore to Active moves it back to the Active Herd.'
            : 'This animal is archived. Restore to Active moves it back to the Active Herd. A deleted animal comes back without its cleared details.'}
        </p>
      )}

      <button
        type="button"
        onClick={() =>
          deps.setMigrationModalState({ mode: 'single', animalIds: [activeAnimal.id] })
        }
        className="min-h-[44px] px-2.5 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-medium hover:bg-[var(--workspace-subtle)] inline-flex items-center gap-1 whitespace-nowrap"
      >
        <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
        Move to Species
      </button>
  </div>

  {/* The save line for this animal's record, and for the archive/restore control above it. */}
  <SaveFailureNotice scope="animal" />
  <SaveFailureNotice scope="herd" />

  {activeAnimalWithdrawal?.isActive && (
    <div
      role="status"
      className={SHARED_CLASS_3}
    >
      <div className={SHARED_CLASS_17}>
        <ShieldAlert
          className={SHARED_CLASS_10}
          aria-hidden="true"
        />
        <div className="text-xs space-y-1 min-w-0">
          <div className="font-semibold text-[var(--workspace-ink)] font-mono tabular-nums">
            Active Medication Withdrawal · {activeAnimalWithdrawal.countdownLabel} · Clears{' '}
            {formatReadableDate(activeAnimalWithdrawal.clearDateIso)}
          </div>
          <p className={SHARED_CLASS_4}>
            Medications: <strong className={SHARED_CLASS_14}>{activeAnimalWithdrawal.medicationSummary}</strong>.
            Hold off on processing, sale without disclosure, or exhibition overlapping the withdrawal window.
          </p>
        </div>
      </div>
    </div>
  )}

  {doesAnimalNeedAttention(activeAnimal) && (
    <div className={SHARED_CLASS_3}>
      <div className={SHARED_CLASS_17}>
        <AlertCircle
          className={SHARED_CLASS_10}
          aria-hidden="true"
        />
        <div className="text-xs space-y-0.5">
          <div className={SHARED_CLASS_9}>
            This {speciesProfile.name.toLowerCase()} record is marked for review
          </div>
          <p className={SHARED_CLASS_4}>
            Complete any missing details ({idLabels.shortLabel.toLowerCase()}, breed, pedigree, or owner), then resolve
            to clear the Home &amp; Hub reminders.
          </p>
        </div>
      </div>
      <div className={SHARED_CLASS_11}>
        <button
          type="button"
          onClick={() => {
            setEditingAnimal(activeAnimal);
            setShowAnimalModal(true);
          }}
          className={SHARED_CLASS_2}
        >
          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
          Edit Details
        </button>
        <button
          type="button"
          disabled={inlineAnimalLock.isKeyLocked(`attention-${activeAnimal.id}`)}
          onClick={() =>
            void inlineAnimalLock.runKeyLocked(`attention-${activeAnimal.id}`, () =>
              onSaveAnimal({ ...activeAnimal, needsAttention: false })
            )
          }
          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
        >
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          Mark Attention Resolved
        </button>
      </div>
    </div>
  )}

  {/* Profile Conflict Alert OR Ignored Soft Warning */}
  {(() => {
    const conflictSummary = conflictsByAnimalId.get(activeAnimal.id);
    if (!conflictSummary || !conflictSummary.hasAnyConflict) return null;
    const urgent = conflictSummary.hasActiveConflict;
    return (
      <div
        role={urgent ? 'alert' : 'status'}
        className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
          urgent
            ? 'bg-[var(--workspace-terracotta-tint)] border-[var(--workspace-terracotta)]'
            : 'bg-[var(--workspace-surface)] border-[var(--workspace-terracotta)]/65 border-dashed'
        }`}
      >
        <div className={SHARED_CLASS_17}>
          {urgent ? (
            <ShieldAlert
              className={SHARED_CLASS_10}
              aria-hidden="true"
            />
          ) : (
            <AlertTriangle
              className="w-5 h-5 text-[var(--workspace-terracotta)]/85 mt-0.5 shrink-0"
              aria-hidden="true"
            />
          )}
          <div className="text-xs space-y-1.5 min-w-0">
            <div className={SHARED_CLASS_9}>
              {urgent
                ? 'Profile Data Conflict Detected'
                : 'Soft Warning — Conflict Alert Ignored'}
            </div>
            <ul className="space-y-1 text-[var(--workspace-muted)]">
              {conflictSummary.duplicateTattooPeers.length > 0 && (
                <li>
                  Same {speciesProfile.name} {idLabels.shortLabel.toLowerCase()} &ldquo;
                  <span className="font-mono font-semibold text-[var(--workspace-ink)]">
                    {activeAnimal.tattoo}
                  </span>
                  &rdquo; matches:{' '}
                  {conflictSummary.duplicateTattooPeers.map((dp, idx) => (
                    <React.Fragment key={dp.peer.id}>
                      {idx > 0 && ', '}
                      <button
                        type="button"
                        onClick={() => store.setSelectedAnimalId(dp.peer.id)}
                        className={SHARED_CLASS_6}
                      >
                        {dp.peer.name} ({formatSexForSpecies(dp.peer.sex, speciesProfile)})
                      </button>
                    </React.Fragment>
                  ))}
                </li>
              )}
              {conflictSummary.sireSexMismatch && (
                <li>
                  Linked Sire{' '}
                  <button
                    type="button"
                    onClick={() => {
                      const mismatch = conflictSummary.sireSexMismatch;
                      if (mismatch) store.setSelectedAnimalId(mismatch.parent.id);
                    }}
                    className={SHARED_CLASS_6}
                  >
                    {conflictSummary.sireSexMismatch.parent.name}
                  </button>{' '}
                  is recorded as{' '}
                  <strong>
                    {formatSexForSpecies(conflictSummary.sireSexMismatch.actualSex, speciesProfile)}
                  </strong>{' '}
                  instead of {speciesProfile.maleLabel}.
                </li>
              )}
              {conflictSummary.damSexMismatch && (
                <li>
                  Linked Dam{' '}
                  <button
                    type="button"
                    onClick={() => {
                      const mismatch = conflictSummary.damSexMismatch;
                      if (mismatch) store.setSelectedAnimalId(mismatch.parent.id);
                    }}
                    className={SHARED_CLASS_6}
                  >
                    {conflictSummary.damSexMismatch.parent.name}
                  </button>{' '}
                  is recorded as{' '}
                  <strong>
                    {formatSexForSpecies(conflictSummary.damSexMismatch.actualSex, speciesProfile)}
                  </strong>{' '}
                  instead of {speciesProfile.femaleLabel}.
                </li>
              )}
            </ul>
            {conflictSummary.isIgnoredWithSoftWarning && (
              <p className={SHARED_CLASS_12}>
                Active alert is ignored, but this soft warning stays visible until the
                underlying duplicate {idLabels.shortLabel.toLowerCase()} or parent sex mismatch is fixed.
              </p>
            )}
          </div>
        </div>

        <div className={SHARED_CLASS_11}>
          <button
            type="button"
            onClick={() => {
              setEditingAnimal(activeAnimal);
              setShowAnimalModal(true);
            }}
            className={SHARED_CLASS_2}
          >
            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
            Edit Details
          </button>
          {urgent && onIgnoreConflicts && (
            <button
              type="button"
              onClick={() => onIgnoreConflicts(activeAnimal.id, conflictSummary.activeKinds)}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-semibold hover:bg-[var(--workspace-subtle)] whitespace-nowrap"
            >
              Ignore Conflict (Keep Soft Warning)
            </button>
          )}
          {!urgent && onRestoreConflictAlert && (
            <button
              type="button"
              onClick={() => onRestoreConflictAlert(activeAnimal.id)}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-medium hover:bg-[var(--workspace-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Re-enable Alert
            </button>
          )}
        </div>
      </div>
    );
  })()}

  {activeAnimal.offloadedColdKey && (
    <div className="bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
      <div className="space-y-0.5 min-w-0">
        <div className="font-semibold text-[var(--workspace-ink)] flex items-center gap-1.5">
          <Archive className="w-4 h-4 text-[var(--workspace-sage)] shrink-0" aria-hidden="true" />
          <span>Offloaded animal (photos and care logs kept in this browser)</span>
        </div>
        <p className={SHARED_CLASS_4}>
          Full-resolution photos and historical care logs were offloaded
          {activeAnimal.offloadedAtIso
            ? ` on ${formatIsoDateForDisplay(activeAnimal.offloadedAtIso)}`
            : ''}{' '}
          while keeping lineage links intact for descendants.
        </p>
      </div>
      <div className={SHARED_CLASS_11}>
        {store.restoreColdStoreBundle && (
          <button
            type="button"
            onClick={() => {
              const restoreBundle = store.restoreColdStoreBundle;
              const coldKey = activeAnimal.offloadedColdKey;
              if (restoreBundle && coldKey) {
                void restoreBundle(coldKey, {
                  restoreToActiveStatus: false,
                  deleteColdBundleAfterRestore: true,
                });
              }
            }}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <ArchiveRestore className="w-3.5 h-3.5" aria-hidden="true" />
            Restore Full Photos &amp; Logs
          </button>
        )}
        <button
          type="button"
          onClick={() => deps.setShowColdStoreModal(true)}
          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-xs font-medium hover:bg-[var(--workspace-subtle)] whitespace-nowrap"
        >
          Open offloaded animals
        </button>
      </div>
    </div>
  )}

  <div className={`hd bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl p-4 pt-3 sm:p-6 space-y-4 sm:space-y-6${hasVeryLongWord(activeAnimal.name) ? ' hhlong' : ''}`}>
    {/* Identity, core facts, and cage-side print/tree actions.
        On a phone the facts come before the action buttons, so Weight, COI, registration and show
        legs clear the bottom bar; md: restores the side-by-side header and full row of facts. */}
    <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 md:gap-4 md:items-start border-b border-[var(--workspace-border)] pb-4 sm:pb-5">
      <div className="order-1 md:col-start-1 md:row-start-1 space-y-0.5 sm:space-y-1">
        <div className="text-xs text-[var(--workspace-muted)] font-mono">
          {activeAnimal.tattoo || 'No ID'} · {activeAnimal.species} ·{' '}
          {activeAnimal.status}
          {normalizeOwnershipType(activeAnimal.ownershipType) !== 'Owned'
            ? ` · ${normalizeOwnershipType(activeAnimal.ownershipType)}`
            : ''}
          {cullKind ? ` · ${cullKind === 'Hard' ? 'Hard cull (terminal)' : 'Soft cull (to sell)'}` : ''}
          {isAnimalArchived(activeAnimal) ? ' · Archived (storage box for records)' : ''}
          {isAppRouteEnabled('cages') && activeAnimal.cageLocation
            ? ` · ${activeAnimal.cageLocation}`
            : ''}
        </div>
        <h2 ref={detailHeadingRef} tabIndex={-1} className="font-display text-2xl sm:text-3xl font-semibold focus:outline-none">
          {activeAnimal.name}
        </h2>
        <p className="text-sm text-[var(--workspace-muted)]">
          {formatSexForSpecies(activeAnimal.sex, speciesProfile)}
          {formatBreedVariety(activeAnimal.breed, activeAnimal.variety)
            ? ` · ${formatBreedVariety(activeAnimal.breed, activeAnimal.variety)}`
            : ''}
          {' · Birth Date '}
          {formatReadableDate(activeAnimal.birthDateIso)}
        </p>
        {ageWarning && (
          <p role="status" className="text-xs text-[var(--workspace-terracotta)]">
            {ageWarning}
          </p>
        )}
        <p className="text-xs text-[var(--workspace-muted)] pt-0.5">
          <span>Breeder: {activeAnimal.breederName || 'Not recorded'}</span>
          {' · '}
          <span>Owner: {activeAnimal.ownerName || 'Not recorded'}</span>
        </p>
        {isAnimalAvailableForSale(activeAnimal) && (
          <p className="text-xs font-medium text-[var(--workspace-sage)] font-mono tabular-nums pt-0.5 flex flex-wrap items-center gap-1.5">
            <Tag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              Listed For Sale
              {(activeAnimal.askingPriceCents ?? 0) > 0
                ? ` · ${formatCurrencyCents(activeAnimal.askingPriceCents, deps.settings.currencyCode)}`
                : ' · Inquire for Price'}
            </span>
            {activeAnimal.saleNotes && (
              <span className="font-sans text-[var(--workspace-muted)] font-normal">
                — {activeAnimal.saleNotes}
              </span>
            )}
          </p>
        )}
        {(activeAnimal.culled ||
          activeAnimal.status === 'Sold' ||
          activeAnimal.status === 'Deceased') && (
          <p className="text-xs text-[var(--workspace-muted)] font-mono tabular-nums pt-0.5">
            {[
              cullKind
                ? `${cullKind === 'Hard' ? 'Hard cull — terminal' : 'Soft cull — to be sold'}${
                    activeAnimal.cullDateIso ? ` (${formatReadableDate(activeAnimal.cullDateIso)})` : ''
                  }${activeAnimal.cullReason ? `: ${activeAnimal.cullReason}` : ''}`
                : '',
              activeAnimal.status === 'Sold' &&
              (activeAnimal.soldDateIso ||
                (activeAnimal.salePriceCents ?? 0) > 0 ||
                activeAnimal.buyerName)
                ? `Sold${activeAnimal.soldDateIso ? ` ${formatReadableDate(activeAnimal.soldDateIso)}` : ''}${(activeAnimal.salePriceCents ?? 0) > 0 ? ` · ${formatCurrencyCents(activeAnimal.salePriceCents, deps.settings.currencyCode)}` : ''}${activeAnimal.buyerName ? ` · Buyer: ${activeAnimal.buyerName}` : ''}`
                : '',
              activeAnimal.status === 'Deceased' &&
              (activeAnimal.deceasedDateIso || activeAnimal.deathCause)
                ? `Deceased${activeAnimal.deceasedDateIso ? ` ${formatReadableDate(activeAnimal.deceasedDateIso)}` : ''}${activeAnimal.deathCause ? ` · Cause: ${activeAnimal.deathCause}` : ''}`
                : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
      </div>

      <div className="order-3 md:order-2 md:col-start-2 md:row-start-1 space-y-2 shrink-0">
        <div className={SHARED_CLASS_19}>
          {photoDoor && (
            <button
              type="button"
              onClick={() =>
                setInspectPhotoRequest((prev) => ({
                  photoId: photoDoor.id,
                  token: (prev?.token ?? 0) + 1,
                }))
              }
              aria-label="View photo full size"
              className={SHARED_CLASS_1}
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              View photo
            </button>
          )}
          {isAppRouteEnabled('pedigree') && (
            <button
              type="button"
              onClick={() => deps.onOpenPedigreeForAnimal(activeAnimal.id)}
              className={SHARED_CLASS_1}
            >
              <GitFork className="w-3.5 h-3.5" aria-hidden="true" />
              Pedigree
            </button>
          )}
          {isAppRouteEnabled('cage-cards') && (
          <button
            type="button"
            onClick={() => {
              const qrAllowed = isAppRouteEnabled('qr-codes') && Boolean(deps.appBaseUrl);
              const savedPreset = loadThermalLabelPreset();
              const presetOpts = savedPreset
                ? resolveThermalPresetOptions(savedPreset, qrAllowed)
                : {};
              setPreviewDoc({
                title: `Cage Card — ${activeAnimal.name}`,
                filename: `cage-card-${activeAnimal.tattoo || activeAnimal.id}.htm`,
                html: generateThermalCageCardHtml(
                  activeAnimal,
                  deps.allAnimals,
                  deps.speciesProfiles,
                  deps.settings,
                  {
                    includeQrCode: savedPreset
                      ? Boolean(presetOpts.includeQrCode)
                      : qrAllowed && deps.includeThermalCageCardQr,
                    appBaseUrl: deps.appBaseUrl,
                    ...presetOpts,
                  }
                ),
                cageCardSubject: activeAnimal,
                hasGenetics: Boolean(
                  activeAnimal.genotypeRaw || activeAnimal.genotype.length > 0
                ),
              });
            }}
            className={SHARED_CLASS_1}
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            Cage Card
          </button>
          )}
          <button
            type="button"
            onClick={() => deps.openFormalPedigreePreview(activeAnimal)}
            className={SHARED_CLASS_1}
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            Print or save PDF
          </button>
          <button
            type="button"
            onClick={() => deps.openBirthCertificatePreview(activeAnimal)}
            title="Print keepsake Birth Certificate (omits breeder contact & sale pricing)"
            className={SHARED_CLASS_1}
          >
            <Award className={SHARED_CLASS_18} aria-hidden="true" />
            Birth Certificate
          </button>
          {isAppRouteEnabled('pedigree-cards') && isAnimalAvailableForSale(activeAnimal) && (
            <button
              type="button"
              onClick={() =>
                setPreviewDoc({
                  title: `Breeder Showcase — ${speciesProfile.name} For Sale`,
                  filename: buildBreederShowcaseFileName(
                    deps.settings.workspaceName,
                    speciesProfile.name
                  ),
                  html: '',
                  isShowcase: true,
                })
              }
              className="min-h-[44px] px-3 py-1.5 rounded-lg border border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)]/60 text-xs font-semibold hover:brightness-105 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Tag className={SHARED_CLASS_18} aria-hidden="true" />
              Showcase
            </button>
          )}
          {cullKind === 'Hard' && isAnimalCullPending(activeAnimal) && (
            <button
              type="button"
              onClick={() => {
                if (!confirmFinishHardCull) {
                  setConfirmFinishHardCull(true);
                  return;
                }
                setConfirmFinishHardCull(false);
                void store.archiveAnimals([activeAnimal.id], true);
              }}
              title="Terminal cull: archives this animal and keeps its cull record for the pedigree tree"
              className="min-h-[44px] px-3 py-1.5 rounded-lg border border-[var(--workspace-terracotta)] bg-[var(--workspace-terracotta-tint)]/60 text-xs font-semibold text-[var(--workspace-terracotta)] hover:brightness-105 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Archive className="w-3.5 h-3.5" aria-hidden="true" />
              {confirmFinishHardCull ? `Confirm — archive ${activeAnimal.name}?` : 'Finish hard cull'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditingAnimal(activeAnimal);
              setShowAnimalModal(true);
            }}
            className="min-h-[44px] px-3.5 py-1.5 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
            Edit
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {primaryPhotoByAnimalId.has(activeAnimal.id) && (
            <label className="flex items-center gap-2 text-xs text-[var(--workspace-muted)] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(deps.settings.includePhotoOnPedigree)}
                onChange={(e) => deps.onToggleIncludePhotoOnPedigree(e.target.checked)}
              />
              <span>Print primary photo on the PDF pedigree</span>
            </label>
          )}
        </div>
      </div>

      {/* Key Facts: identity stays first, then all facts, then the record actions on a phone. */}
      <div className="order-2 md:order-3 md:col-span-2 md:row-start-2 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 sm:gap-4 text-xs">
        <div>
        <div className={SHARED_CLASS_4}>Weight</div>
        <div className={SHARED_CLASS_16}>
          {formatWeight(activeAnimal.weightGrams, effectiveWeightUnit)}
        </div>
      </div>
      <div>
        <div className={SHARED_CLASS_4}>
          {showShowBreederTerms ? 'Wright COI' : 'Inbreeding'}
        </div>
        {showShowBreederTerms && (
          <div className="mt-0.5">
            <div className="font-mono text-sm font-semibold tabular-nums">
              {(factsCoi?.coiPercent ?? 0).toFixed(2)}% (
              {factsCoi?.risk.label || 'Outcross'})
            </div>
            {factsCompleteness && (
              <div className="text-[11px] font-mono tabular-nums text-[var(--workspace-muted)]">
                {factsCompleteness.known3Gen}/{factsCompleteness.max3Gen} 3-gen ancestors named ({factsCompleteness.percent3Gen}%)
                {factsCompleteness.isIncompleteZeroOutcross ? ' · incomplete pedigree' : ''}
              </div>
            )}
          </div>
        )}
      </div>
      <div>
        <div className={SHARED_CLASS_4}>Registration / GC</div>
        <div className="font-mono text-sm font-semibold mt-0.5 break-words whitespace-normal">
          {activeAnimal.registrationNumber || 'Unregistered'}
          {formatGrandChampionNumber(activeAnimal.grandChampionNumber)
            ? ` · ${formatGrandChampionNumber(activeAnimal.grandChampionNumber)}`
            : ''}
        </div>
      </div>
      <div>
        <div className={SHARED_CLASS_4}>Show Legs / GC</div>
        {(() => {
          const effectiveLegs = activeAnimalShowSummary?.effectiveLegs ?? activeAnimal.legsCount;
          const primaryLegText = formatLegCount(effectiveLegs);
          const honorLabel = activeAnimalShowSummary
            ? activeAnimalShowSummary.gcProgress.statusLabel
            : '';
          return (
            <>
              <div className={SHARED_CLASS_16}>
                {primaryLegText}
              </div>
              {effectiveLegs > 0 && honorLabel && honorLabel !== primaryLegText && (
                <div className="text-[11px] font-mono text-[var(--workspace-sage)] break-words whitespace-normal">
                  {honorLabel}
                </div>
              )}
            </>
          );
        })()}
      </div>
        {/* A number with no sentence beside it reads as jargon to a first-time keeper, and a
            0% over a hole in the pedigree is not the same 0% as a 0% between two known and
            unrelated parents: saying so is the difference between a reading and a claim. */}
        <div className="col-span-full text-[11px] text-[var(--workspace-muted)]">
          {inbreedingExplanation}
        </div>
      </div>
    </div>

    {(activeAnimal.sex === 'Female' || activeAnimal.sex === 'Male') && (
      <ParentScorecardCard
        key={activeAnimal.id}
        animalId={activeAnimal.id}
        role={activeAnimal.sex === 'Female' ? 'dam' : 'sire'}
        breedings={breedings}
        speciesKey={speciesProfile.id || speciesProfile.name}
      />
    )}

    {/* Multi-Photo Optimized Animal Gallery */}
    <AnimalPhotoGallery
      animal={activeAnimal}
      photos={photosByAnimalId.get(activeAnimal.id) || []}
      optimizationPresetId={deps.settings.imageOptimizationPreset}
      onLoadFullPhoto={store.loadAnimalPhotoDataUrl}
      onReleaseFullPhoto={store.forgetPhoto}
      onAddPhotos={async (payloads) => {
        await store.addOptimizedAnimalPhotos(activeAnimal, payloads);
      }}
      onSetPrimary={(photoId) => store.setPrimaryAnimalPhoto(activeAnimal.id, photoId)}
      onUpdateCaption={(photoId, caption) =>
        store.updateAnimalPhotoCaption(photoId, caption)
      }
      onDeletePhoto={(photoId) => store.deleteAnimalPhoto(photoId)}
      inspectRequest={inspectPhotoRequest}
    />

    {/* Direct Lineage Links (Sire, Dam, Offspring) */}
    <div className={SHARED_CLASS_8}>
      <h3 className="text-sm font-semibold">Parents and Offspring</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        {(['sireId', 'damId'] as const).map((field) => {
          const isSire = field === 'sireId';
          const parent = activeAnimal[field] ? deps.herdById.get(activeAnimal[field]) : null;
          const activeConflict = conflictsByAnimalId.get(activeAnimal.id);
          const sexMismatch = isSire
            ? activeConflict?.sireSexMismatch
            : activeConflict?.damSexMismatch;
          return (
            <div
              key={field}
              className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                sexMismatch
                  ? 'bg-[var(--workspace-terracotta-tint)]/55 border-[var(--workspace-terracotta)]'
                  : 'bg-[var(--workspace-canvas)] border-[var(--workspace-border)]'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className={SHARED_CLASS_4}>
                  {isSire ? parentLabels.sire : parentLabels.dam}
                </div>
                {parent ? (
                  <>
                    <button
                      type="button"
                      onClick={() => store.setSelectedAnimalId(parent.id)}
                      className="font-medium text-sm underline hover:text-[var(--workspace-sage)] break-words whitespace-normal text-left block w-full max-w-full mt-0.5"
                    >
                      {parent.name} ({parent.tattoo || 'No ID'})
                      {isAnimalArchived(parent) ? ' [Archived]' : ''}
                    </button>
                    {sexMismatch && (
                      <div className="text-[11px] font-medium text-[var(--workspace-terracotta)] mt-0.5 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                        Sex mismatch: recorded as{' '}
                        {formatSexForSpecies(sexMismatch.actualSex, speciesProfile)}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="text-sm text-[var(--workspace-muted)] italic mt-0.5">
                      {isSire
                        ? 'No sire is recorded yet. One parent is missing — use Edit Details or Pedigree to add or link one.'
                        : 'No dam is recorded yet. One parent is missing — use Edit Details or Pedigree to add or link one.'}
                    </div>
                    {hasUnlinkedMissingParentNote(isSire ? 'sire' : 'dam') && (
                      <div className="text-[11px] text-[var(--workspace-muted)] mt-1">
                        {isSire
                          ? 'The file named a sire that was not in the file. The sire is not linked, and the old ID is kept in Notes.'
                          : 'The file named a dam that was not in the file. The dam is not linked, and the old ID is kept in Notes.'}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {offspring.length > 0 && (
        <div className="text-xs text-[var(--workspace-muted)] pt-1">
          {speciesProfile.offspringLabel}s recorded ({offspring.length}):{' '}
          {offspring.map((kid, idx) => (
            <React.Fragment key={kid.id}>
              {idx > 0 && ' · '}
              <button
                type="button"
                onClick={() => store.setSelectedAnimalId(kid.id)}
                className="underline text-[var(--workspace-ink)] hover:text-[var(--workspace-sage)]"
              >
                {kid.name} ({kid.tattoo})
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>

    {/* The doe's own door to her breeding and litters: no trip away to pick her again. */}
    {activeAnimal.sex === 'Female' && (
      <div className={SHARED_CLASS_8}>
        <div className={SHARED_CLASS_7}>
          <h3 className="text-sm font-semibold">Breeding</h3>
          {isAppRouteEnabled('breeding') && onStartBreedingForAnimal && (
            <button
              type="button"
              onClick={() => onStartBreedingForAnimal?.(activeAnimal.id)}
              className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Start a breeding
            </button>
          )}
        </div>
        {doeBreedings.length === 0 ? (
          <p className="text-xs text-[var(--workspace-muted)]">
            {offspring.length > 0
              ? `No breeding event for ${activeAnimal.name}; ${offspring.length} linked by parent fields.`
              : `No breeding recorded for ${activeAnimal.name} yet. Use Start a breeding to log a pairing.`}
          </p>
        ) : (
          <div className="space-y-2">
            {doeBreedings.map((breed) => (
              <div
                key={breed.id}
                className="p-3 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs space-y-1.5"
              >
                <div className={SHARED_CLASS_7}>
                  <span className={SHARED_CLASS_9}>
                    {formatPairingLabel(breed.damName, breed.sireName)}
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-[var(--workspace-sage-tint)] text-[var(--workspace-sage)] font-semibold">
                    {formatBreedingStatusForSpecies(breed.status, speciesProfile)}
                  </span>
                </div>
                <div className={SHARED_CLASS_15}>
                  Bred {formatReadableDate(breed.bredDateIso)} · Due{' '}
                  {formatReadableDate(breed.expectedDueDateIso)} · Kindling:{' '}
                  {breed.actualBirthDateIso
                    ? formatReadableDate(breed.actualBirthDateIso)
                    : 'not yet'}
                </div>
                {(Boolean(breed.actualBirthDateIso) ||
                  breed.liveCount > 0 ||
                  breed.stillbornCount > 0 ||
                  breed.weanedCount > 0 ||
                  Boolean(breed.weanedDateIso)) && (
                  <div className={SHARED_CLASS_15}>
                    {breed.liveCount} live / {breed.stillbornCount} stillborn /{' '}
                    {breed.weanedCount} weaned
                  </div>
                )}
                {isAppRouteEnabled('breeding') && onStartBreedingForAnimal && (
                  <button
                    type="button"
                    onClick={() => onStartBreedingForAnimal?.(activeAnimal.id)}
                    className="min-h-[36px] px-3 py-1 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-medium hover:bg-[var(--workspace-subtle)] whitespace-nowrap"
                  >
                    Open breeding
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    )}

    {/* Show Honors, Grand Champion Progress & E-Leg Vault.
        The summary itself is read UNGATED on purpose (plan row `profile-crosstalk`): a breeder with
        `shows` or `e-legs` switched off still sees the legs and awards their animal earned. Only
        the write/open affordance — opening a certificate full-screen — belongs to `e-legs`, so the
        vault's thumbnails become plain markers while that module is hidden. */}
    {activeAnimalShowSummary &&
      (activeAnimalShowSummary.showsEntered > 0 ||
        activeAnimalShowSummary.effectiveLegs > 0 ||
        Boolean(activeAnimal.grandChampionNumber) ||
        activeAnimalShowSummary.eLegAttachments.length > 0) && (
        <div className={SHARED_CLASS_8}>
          <div className={SHARED_CLASS_7}>
            <h3 className="text-sm font-semibold flex items-center gap-1.5">
              <Award className="w-4 h-4 text-[var(--workspace-sage)]" aria-hidden="true" />
              <span>Show Honors, GC Progress &amp; E-Leg Certificates</span>
            </h3>
            <span
              className={`px-2 py-0.5 rounded-lg text-xs font-mono font-semibold ${
                activeAnimalShowSummary.gcProgress.isGrandChampion ||
                activeAnimalShowSummary.gcProgress.isEligible
                  ? 'bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)]'
                  : 'bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-[var(--workspace-ink)]'
              }`}
            >
              {activeAnimalShowSummary.gcProgress.statusLabel}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
              <span>
                Shows: <strong>{activeAnimalShowSummary.showsEntered}</strong>
                {activeAnimalShowSummary.awardsSummaryText
                  ? ` · Awards: ${activeAnimalShowSummary.awardsSummaryText}`
                  : ''}
                {activeAnimalShowSummary.totalPoints > 0
                  ? ` · Points: ${activeAnimalShowSummary.totalPoints}`
                  : ''}
              </span>
              <span className={SHARED_CLASS_4}>
                {activeAnimalShowSummary.gcProgress.progressPercent}% toward{' '}
                {activeAnimalShowSummary.gcProgress.legsTarget}-leg GC
              </span>
            </div>
            <div className="h-2 rounded-full bg-[var(--workspace-surface)] border border-[var(--workspace-border)] overflow-hidden">
              <div
                className="h-full bg-[var(--workspace-sage)] transition-all"
                style={{
                  width: `${activeAnimalShowSummary.gcProgress.progressPercent}%`,
                }}
              />
            </div>
          </div>

          {activeAnimalShowSummary.entries.length > 0 && (
            <div className="space-y-2 text-xs">
              {activeAnimalShowSummary.entries.map((entry) => (
                <div
                  key={entry.showId}
                  className="p-3 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] space-y-1"
                >
                  <div className={SHARED_CLASS_7}>
                    <div className={SHARED_CLASS_9}>
                      {entry.showName}{' '}
                      <span className="font-normal text-[var(--workspace-muted)]">
                        · {entry.sanctioningBody} · {formatReadableDate(entry.eventDateIso)}
                        {entry.location ? ` · ${entry.location}` : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {entry.result?.classPlacement && (
                        <span className="px-1.5 py-0.5 rounded bg-[var(--workspace-surface)] border border-[var(--workspace-border)] font-medium text-[10.5px]">
                          {entry.result.classPlacement}
                        </span>
                      )}
                      {entry.result?.awards.map((code) => (
                        <span
                          key={code}
                          className="px-1.5 py-0.5 rounded bg-[var(--workspace-sage-tint)] text-[var(--workspace-sage)] font-mono font-semibold text-[10px]"
                        >
                          {code}
                        </span>
                      ))}
                      {(entry.result?.legsEarned ?? 0) > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-[var(--workspace-terracotta-tint)] text-[var(--workspace-terracotta)] font-mono font-semibold text-[10px]">
                          +{formatLegCount(entry.result?.legsEarned ?? 0)}
                        </span>
                      )}
                      {(entry.result?.pointsEarned ?? 0) > 0 && (
                        <span className="font-mono text-[10.5px] text-[var(--workspace-muted)]">
                          {entry.result?.pointsEarned ?? 0} pts
                        </span>
                      )}
                    </div>
                  </div>
                  {(entry.result?.judgeName ||
                    entry.result?.legCertificateNumber ||
                    entry.result?.judgeNotes) && (
                    <div className={SHARED_CLASS_12}>
                      {entry.result.judgeName ? `Judge: ${entry.result.judgeName}` : ''}
                      {entry.result.judgeName && entry.result.legCertificateNumber
                        ? ' · '
                        : ''}
                      {entry.result.legCertificateNumber
                        ? `Cert #${entry.result.legCertificateNumber}`
                        : ''}
                      {(entry.result.judgeName || entry.result.legCertificateNumber) &&
                      entry.result.judgeNotes
                        ? ' — '
                        : ''}
                      {entry.result.judgeNotes}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {activeAnimalShowSummary.eLegAttachments.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-[var(--workspace-muted)]">
                E-Leg Certificates ({activeAnimalShowSummary.eLegAttachments.length})
              </div>
              <ModuleOwned moduleId="e-legs" label="E-Leg certificate viewer">
              <div className="flex flex-wrap gap-2">
                {activeAnimalShowSummary.eLegAttachments.map((att) => (
                  <button
                    key={att.id}
                    type="button"
                    onClick={() =>
                      deps.setELegLightbox({
                        imageUrl: att.dataUrl || att.thumbnailDataUrl,
                        title: `${activeAnimal.name} — ${att.showName}`,
                        subtitle: [
                          att.caption || att.fileName,
                          att.legCertificateNumber
                            ? `Cert #${att.legCertificateNumber}`
                            : '',
                          formatReadableDate(att.eventDateIso),
                        ]
                          .filter(Boolean)
                          .join(' · '),
                      })
                    }
                    className="group w-20 rounded-xl overflow-hidden border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:border-[var(--workspace-sage)] text-left"
                  >
                    <img
                      src={att.thumbnailDataUrl || att.dataUrl}
                      alt={att.caption || att.fileName}
                      className="w-full h-16 object-cover"
                    />
                    <div className="px-1.5 py-1 text-[10px] truncate text-[var(--workspace-muted)]">
                      {att.caption || att.showName}
                    </div>
                  </button>
                ))}
              </div>
              </ModuleOwned>
            </div>
          )}
        </div>
      )}

    {/* Coat Color Genotype, Carrier Disclosures & Allele Inference Panel */}
    <ModuleOwned moduleId="genetics" label="Animal Genetics & Carrier Disclosures">
    {(activeAnimal.genotypeRaw ||
      activeAnimal.genotype.length > 0 ||
      speciesGeneticsSpec ||
      activeAnimal.rufusLevel ||
      activeCarriers.hasAny ||
      Boolean(activeLineageAnalysis?.hasAnyLineagePotential) ||
      (activeLineageAnalysis?.genotypeCleared.length ?? 0) > 0 ||
      (activeLineageAnalysis?.blockedBranches.length ?? 0) > 0) && (
      <div className={SHARED_CLASS_8}>
        <div className={SHARED_CLASS_7}>
          <div className={SHARED_CLASS_19}>
            <h3 className="text-sm font-semibold">
              Genetics, Carrier Disclosures &amp; Allele Inference
            </h3>
            <ColorGeneticsNotice compact />
          </div>
          {alleleInference && alleleInference.notes.length > 0 && (
            <button
              type="button"
              disabled={inlineAnimalLock.isKeyLocked(`alleles-${activeAnimal.id}`)}
              onClick={() =>
                void inlineAnimalLock.runKeyLocked(`alleles-${activeAnimal.id}`, () =>
                  onSaveAnimal({
                    ...activeAnimal,
                    genotype: alleleInference.updatedPairs,
                    genotypeRaw: alleleInference.formatted,
                  })
                )
              }
              className="min-h-[34px] px-3 py-1 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold whitespace-nowrap disabled:opacity-60"
            >
              Save Inferred Alleles ({alleleInference.notes.length})
            </button>
          )}
        </div>

        {(activeAnimal.genotypeRaw ||
          activeAnimal.genotype.length > 0 ||
          speciesGeneticsSpec ||
          activeAnimal.rufusLevel) && (
          <div className="flex flex-wrap items-start justify-between gap-3 px-3 py-2.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-sm">
            <ColoredGenotypeDisplay
              provenance={deps.activeAlleleProvenance}
              fallbackText={
                activeAnimal.genotypeRaw ||
                formatGenotypeArray(activeAnimal.genotype) ||
                'No loci entered yet. Open Edit Details to add them.'
              }
              showLegend
            />
            {activeAnimal.rufusLevel && (
              <span className="text-xs font-medium text-[var(--workspace-terracotta)] shrink-0">
                Rufus Intensity: {activeAnimal.rufusLevel}
              </span>
            )}
          </div>
        )}

        {(activeCarriers.hasAny || (activeLineageAnalysis?.genotypeCleared.length ?? 0) > 0) && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className={SHARED_CLASS_5}>
              <div className={SHARED_CLASS_13}>Confirmed Carrier Of</div>
              <div className="mt-1 font-medium text-[var(--workspace-ink)]">
                {activeCarriers.confirmed.length > 0
                  ? activeCarriers.confirmed.join(', ')
                  : 'None recorded'}
              </div>
            </div>
            <div className={SHARED_CLASS_5}>
              <div className={SHARED_CLASS_13}>Suspected Carrier Of</div>
              <div className="mt-1 font-medium text-[var(--workspace-terracotta)]">
                {activeCarriers.suspected.length > 0
                  ? activeCarriers.suspected.join(', ')
                  : 'None recorded'}
              </div>
            </div>
            <div className={SHARED_CLASS_5}>
              <div className={SHARED_CLASS_13}>
                Cleared / Verified Non-Carrier
              </div>
              <div className="mt-1 font-medium text-[var(--workspace-sage)]">
                {activeCarriers.cleared.length > 0 ||
                (activeLineageAnalysis?.genotypeCleared.length ?? 0) > 0
                  ? [
                      ...activeCarriers.cleared.map(
                        (c) => `${c.trait} (${formatClearedProofBadge(c)})`
                      ),
                      ...(activeLineageAnalysis?.genotypeCleared || []).map(
                        (g) => `${g.trait} (${g.pair})`
                      ),
                    ].join(', ')
                  : 'None recorded'}
              </div>
            </div>
          </div>
        )}

        {activeLineageAnalysis && activeLineageAnalysis.lineagePotential.length > 0 && (
          <div className="px-3 py-2.5 rounded-xl bg-[var(--workspace-terracotta-tint)]/60 border border-[var(--workspace-terracotta)]/70 text-xs space-y-1">
            <div className={SHARED_CLASS_9}>
              Lineage Potential Carriers (Inherited from Uncleared Pedigree Branches)
            </div>
            {activeLineageAnalysis.lineagePotential.map((lp) => (
              <div key={lp.trait} className={SHARED_CLASS_14}>
                <span className="font-medium">{lp.trait}</span>{' '}
                <span className={SHARED_CLASS_4}>
                  via {lp.viaBranches.join(' & ')} line (
                  {lp.sourceAncestors
                    .slice(0, 2)
                    .map((s) => `${s.name} [Gen ${s.generation}, ${s.status}]`)
                    .join(', ')}
                  )
                </span>
              </div>
            ))}
          </div>
        )}

        {activeLineageAnalysis && activeLineageAnalysis.blockedBranches.length > 0 && (
          <div className="px-3 py-2 rounded-xl bg-[var(--workspace-sage-tint)]/60 border border-[var(--workspace-sage)]/70 text-xs space-y-0.5">
            <div className="font-medium text-[var(--workspace-ink)]">
              Cleared Pedigree Branch Firewalls Active
            </div>
            {activeLineageAnalysis.blockedBranches.map((blk, i) => (
              <div
                key={`${blk.branch}-${blk.trait}-${i}`}
                className={SHARED_CLASS_12}
              >
                {blk.trait} on {blk.branch} line stopped by{' '}
                <strong className={SHARED_CLASS_14}>{blk.clearedByName}</strong> (
                {blk.proofLabel})
              </div>
            ))}
          </div>
        )}

        {alleleInference && alleleInference.notes.length > 0 && (
          <div className="space-y-1 text-xs text-[var(--workspace-sage)]">
            {alleleInference.notes.map((n) => {
              const locusDef = speciesGeneticsSpec?.loci.find((l) => l.locus === n.locus);
              return (
                <div key={`${n.locus}-${n.before}-${n.after}-${n.reason}`}>
                  Inferred {locusDef ? `${locusDef.name} (${n.locus})` : n.locus}:{' '}
                  <span className="font-mono">{n.before}</span> →{' '}
                  <span className="font-mono font-semibold">{n.after}</span> — {n.reason}
                </div>
              );
            })}
          </div>
        )}

        {alleleInference && alleleInference.conflicts.length > 0 && (
          <div className="space-y-1 text-xs text-[var(--workspace-danger)] font-medium">
            {alleleInference.conflicts.map((c) => (
              <div key={c}>Genetic Conflict: {c}</div>
            ))}
          </div>
        )}
      </div>
    )}
    </ModuleOwned>

    {/* Weight Sparkline & Cage-Side Care / Show Leg Journal */}
    <HerdCareJournal
      activeAnimal={activeAnimal}
      activeAnimalLogs={deps.activeAnimalLogs}
      weightPoints={deps.weightPoints}
      effectiveWeightUnit={effectiveWeightUnit}
      showLogForm={deps.showLogForm}
      setShowLogForm={deps.setShowLogForm}
      logType={deps.logType}
      setLogType={deps.setLogType}
      logDateIso={deps.logDateIso}
      setLogDateIso={deps.setLogDateIso}
      logWeightInput={deps.logWeightInput}
      setLogWeightInput={deps.setLogWeightInput}
      logWeightUnit={deps.logWeightUnit}
      setLogWeightUnit={deps.setLogWeightUnit}
      logTitle={deps.logTitle}
      setLogTitle={deps.setLogTitle}
      currentLegCount={activeAnimalShowSummary?.effectiveLegs ?? activeAnimal.legsCount}
      onRecordShowLeg={deps.onRecordShowLeg}
      logNotes={deps.logNotes}
      setLogNotes={deps.setLogNotes}
      logMedicationName={deps.logMedicationName}
      setLogMedicationName={deps.setLogMedicationName}
      editingCareLogId={editingCareLogId}
      onEditCareLog={deps.onEditCareLog}
      logDosage={deps.logDosage}
      setLogDosage={deps.setLogDosage}
      logAdministrationRoute={deps.logAdministrationRoute}
      setLogAdministrationRoute={deps.setLogAdministrationRoute}
      logWithdrawalDays={deps.logWithdrawalDays}
      setLogWithdrawalDays={deps.setLogWithdrawalDays}
      logBodyConditionScore={deps.logBodyConditionScore}
      setLogBodyConditionScore={deps.setLogBodyConditionScore}
      logFamachaScore={deps.logFamachaScore}
      setLogFamachaScore={deps.setLogFamachaScore}
      logFecalEggCount={deps.logFecalEggCount}
      setLogFecalEggCount={deps.setLogFecalEggCount}
      logUltrasoundResult={deps.logUltrasoundResult}
      setLogUltrasoundResult={deps.setLogUltrasoundResult}
      logUltrasoundFetalCount={deps.logUltrasoundFetalCount}
      setLogUltrasoundFetalCount={deps.setLogUltrasoundFetalCount}
      careLogSubmitLock={deps.careLogSubmitLock}
      resetLogFields={deps.resetLogFields}
      submitCareLog={deps.submitCareLog}
      visibleCareLogCount={deps.visibleCareLogCount}
      setVisibleCareLogCount={deps.setVisibleCareLogCount}
      onDeleteCareLog={deps.onDeleteCareLog}
      onCompareGrowthForAnimals={store.openGrowthCompareForAnimals}
      onOpenHealthReference={deps.onOpenHealthReference}
    />

    {/* Chronological Lifetime Highlights Timeline (WO-43) */}
    <AnimalTimelineSection
      animal={activeAnimal}
      careLogs={deps.activeAnimalLogs}
      breedings={deps.breedings}
      weightUnit={effectiveWeightUnit}
    />

    {/* Wool / Fiber Harvests & IAGARB Angora Evaluation */}
    <ModuleOwned moduleId="wool" label="Wool & Fiber harvests">
      <Suspense fallback={null}>
        <deps.WoolHarvestPanel
          speciesProfile={speciesProfile}
          animalId={activeAnimal.id}
          animalWoolHarvests={deps.activeAnimalWoolHarvests}
          onSaveWoolHarvest={store.saveWoolHarvest}
          onDeleteWoolHarvest={store.deleteWoolHarvest}
        />
      </Suspense>
    </ModuleOwned>

    {activeAnimal.notes && (
      <div className="border-t border-[var(--workspace-border)] pt-4 text-xs text-[var(--workspace-muted)]">
        <strong className={SHARED_CLASS_14}>Rabbit Note:</strong> {activeAnimal.notes}
      </div>
    )}
  </div>
</div>
    </>
  );
}