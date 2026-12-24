/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The pedigree explorer: browse three to eight generations of ancestry for one species.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Interactive 3- to 8-Generation Pedigree Tree Explorer (`Pedigree`).
 *
 * Strictly scoped to `activeData.speciesProfile.name`. Features:
 * - 3/4/5/6/7/8-gen depth selector
 * - Native two-finger pinch-to-zoom (`touch-action: none`) + pan & +/- zoom controls (25%–200%)
 * - Active-first parent linking with optional "Include Archived" toggle
 * - Optional primary animal photo embedding in exported formal `.HTM` / PDF pedigrees
 */

import {
  ArrowLeft,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  analyzeAlleleProvenance,
  AnimalAlleleProvenanceResult,
} from '../../domain/genetics/alleleInference';


import {
  Animal,
  isAnimalArchived,
  normalizePedigreeGenerationDepth,
  selectDefaultPedigreeSubjectId,
  type PedigreeGenerationDepth,
} from '../../domain/models';
import { analyzePedigreeTree } from '../../domain/pedigreeAnalysis';
import { PEDIGREE_BLANK_WRITE_IN_GENERATIONS } from '../../domain/pedigreeDepthRules';
import {
  buildPedigreeBranchViewport,
  buildPedigreeSlots,
  getGen3BranchesWithKnownAncestors,
  PedigreeSlot,
  wouldCreateCycle,
} from '../../domain/pedigreeCalculator';

import { computeAnimalShowSummary } from '../../domain/showResults';
import {
  buildDefaultBreederContactLine,
  PedigreePrintOptions,
} from '../../domain/syncAndExports';

import { useAccessibleDialog } from '../../utils/useAccessibleDialog';

import { computeZoomAnchor, computeZoomScrollTargets } from '@features/viewport/zoomFocalPoint';

import { clampTreeZoom, resolveOpeningTreeScroll, resolveOpeningTreeZoom } from './pedigreeTypes';
import type { PedigreeScreenProps } from './pedigreeTypes';

/**
 * PART 2 — FOR AI / DEVELOPERS: every hook, handler, memo, probe, ref and lock the pedigree screen
 * owns, in the one place the split left them. The screen only composes panels; each panel takes a
 * Pick of the bindings this hook returns, so the moved markup reads exactly the values it read
 * inline before.
 */
/**
 * The deepest drawing on screen: eight generations, the current target, because Kim likes the data
 * and Everbreed draws eight. Nine is a someday stretch goal and is not built.
 */
export const MAX_DRAWN_PEDIGREE_GENERATIONS = 8;

/**
 * The shallowest drawing on screen: three generations, so a partial pedigree can open at three
 * and the keeper can return to it after choosing a deeper view.
 */
export const MIN_DRAWN_PEDIGREE_GENERATIONS = 3;

/**
 * The depth the canvas actually draws, so the chart, its label and the depth buttons agree. A request
 * outside three to eight is clamped, and `PedigreeControlsPanel` says where the drawing stopped.
 */
export function resolveDrawnPedigreeGenerations(generations: number): PedigreeGenerationDepth {
  const clamped = Math.min(
    MAX_DRAWN_PEDIGREE_GENERATIONS,
    Math.max(MIN_DRAWN_PEDIGREE_GENERATIONS, generations)
  );
  return normalizePedigreeGenerationDepth(clamped, MIN_DRAWN_PEDIGREE_GENERATIONS);
}

export function usePedigreeScreenBindings({
  activeData,
  allAnimals,
  speciesProfiles,
  settings,
  selectedSubjectId,
  generations,
  onSelectSubject,
  onChangeGenerations,
  onOpenAnimalInHerd,
  onToggleIncludePhotoOnPedigree,
  onSaveAnimal,
  onIgnoreConflicts,
  onRestoreConflictAlert,
  onLoadFullPhoto,
  onLoadFullPhotosBatch,
  onLoadPedigreeNeighborhood,
  onCheckPedigreeBranchesHaveAncestors,
  onUpdateBreederLogo,
}: PedigreeScreenProps) {
  const {
    speciesProfile,
    animals,
    primaryPhotoByAnimalId,
    herdById,
    conflictsByAnimalId,
    coiByAnimalId,
    cages,
    breedings,
    shows,
    careLogs,
    woolHarvests = [],
  } = activeData;

  const [zoom, setZoom] = useState<number>(1);
  const [dimUniqueAncestors, setDimUniqueAncestors] = useState<boolean>(true);
  const [showRegistrationFlags, setShowRegistrationFlags] = useState<boolean>(true);
  const [expandedGen3Branches, setExpandedGen3Branches] = useState<Set<number>>(() => new Set());
  const [lazyAncestorsById, setLazyAncestorsById] = useState<Map<string, Animal>>(() => new Map());
  const [externalKnownGen4Branches, setExternalKnownGen4Branches] = useState<Set<number>>(
    () => new Set()
  );
  const [loadingGen3Branches, setLoadingGen3Branches] = useState<Set<number>>(() => new Set());
  const [printHydrating, setPrintHydrating] = useState<boolean>(false);
  const [linkingSlot, setLinkingSlot] = useState<PedigreeSlot | null>(null);
  const [includeArchivedInLink, setIncludeArchivedInLink] = useState(false);
  const [linkSearchQuery, setLinkSearchQuery] = useState('');
  const [creatingParentSlot, setCreatingParentSlot] = useState<PedigreeSlot | null>(null);
  const [showPrintModal, setShowPrintModal] = useState<boolean>(false);
  const [printIncludePhoto, setPrintIncludePhoto] = useState<boolean>(
    Boolean(settings.includePhotoOnPedigree)
  );
  const [showBlankTemplateModal, setShowBlankTemplateModal] = useState<boolean>(false);
  const [blankTemplateOptions, setBlankTemplateOptions] = useState<{
    generations: 3 | 4 | 5 | 6;
    includeFarmHeader: boolean;
  }>({
    generations: PEDIGREE_BLANK_WRITE_IN_GENERATIONS,
    includeFarmHeader: true,
  });
  const [pedigreeDocMode, setPedigreeDocMode] = useState<'formal_certificate' | 'shareable_card'>('formal_certificate');
  const [hydratedSubjectPhoto, setHydratedSubjectPhoto] = useState<{
    photoId: string;
    dataUrl: string;
  } | null>(null);
  const [familyPortraitPhotosByAnimalId, setFamilyPortraitPhotosByAnimalId] = useState<
    Record<string, string>
  >({});
  const [pedigreePrintOptions, setPedigreePrintOptions] = useState<PedigreePrintOptions>({
    orientation: 'landscape',
    showWeights: true,
    arbaLbsOzDotNotation: false,
    showGenotypes: false,
    showBreederFooter: true,
    breederContactLine: '',
    showBreederLogo: true,
    colorPreset: 'classic_sage',
    borderStyle: 'classic_rule',
    layoutPreset: 'classic_standard',
  });

  const closeLinkingDialog = useCallback(() => setLinkingSlot(null), []);
  const linkingDialogRef = useAccessibleDialog({
    isOpen: Boolean(linkingSlot),
    onClose: closeLinkingDialog,
  });

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sizerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const zoomLabelRef = useRef<HTMLButtonElement | null>(null);
  const zoomRef = useRef<number>(zoom);
  const canvasDimsRef = useRef<{ width: number; height: number }>({ width: 960, height: 640 });
  const wheelSyncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (wheelSyncTimerRef.current !== null) {
        window.clearTimeout(wheelSyncTimerRef.current);
      }
    };
  }, []);

  const subject = useMemo(() => {
    if (selectedSubjectId && herdById.has(selectedSubjectId)) {
      return herdById.get(selectedSubjectId)!;
    }
    const defaultId = selectDefaultPedigreeSubjectId(animals);
    return (defaultId ? herdById.get(defaultId) : undefined) ?? animals[0] ?? null;
  }, [selectedSubjectId, herdById, animals]);

  const subjectPrimaryPhoto = subject ? primaryPhotoByAnimalId.get(subject.id) : undefined;
  const subjectShowSummary = useMemo(
    () => (subject ? computeAnimalShowSummary(subject, shows, careLogs) : null),
    [subject, shows, careLogs]
  );

  useEffect(() => {
    if (
      !showPrintModal ||
      !printIncludePhoto ||
      !subjectPrimaryPhoto ||
      subjectPrimaryPhoto.dataUrl ||
      !onLoadFullPhoto
    ) {
      if (!showPrintModal || (hydratedSubjectPhoto && hydratedSubjectPhoto.photoId !== subjectPrimaryPhoto?.id)) {
        setHydratedSubjectPhoto(null);
      }
      return;
    }
    if (hydratedSubjectPhoto?.photoId === subjectPrimaryPhoto.id) return;
    let cancelled = false;
    void onLoadFullPhoto(subjectPrimaryPhoto.id).then((resolved) => {
      if (!cancelled && resolved) {
        setHydratedSubjectPhoto({ photoId: subjectPrimaryPhoto.id, dataUrl: resolved });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    showPrintModal,
    printIncludePhoto,
    subjectPrimaryPhoto,
    onLoadFullPhoto,
    hydratedSubjectPhoto,
  ]);

  useEffect(() => {
    if (
      !showPrintModal ||
      !subject ||
      pedigreePrintOptions.layoutPreset !== 'family_portrait'
    ) {
      setFamilyPortraitPhotosByAnimalId((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      return;
    }
    const animalById = new Map<string, Animal>();
    for (const a of lazyAncestorsById.values()) animalById.set(a.id, a);
    for (const a of allAnimals) animalById.set(a.id, a);

    const sire = subject.sireId ? animalById.get(subject.sireId) : undefined;
    const dam = subject.damId ? animalById.get(subject.damId) : undefined;
    const familyIds = [
      subject.id,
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
        if (onLoadFullPhotosBatch) {
          photoIdsToHydrate.push({ animalId, photoId: rec.id });
        }
      }
    }
    setFamilyPortraitPhotosByAnimalId(nextImmediate);

    if (photoIdsToHydrate.length === 0 || !onLoadFullPhotosBatch) return;
    let cancelled = false;
    void onLoadFullPhotosBatch(photoIdsToHydrate.map((x) => x.photoId)).then((loadedMap) => {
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
    showPrintModal,
    subject,
    pedigreePrintOptions.layoutPreset,
    lazyAncestorsById,
    allAnimals,
    primaryPhotoByAnimalId,
    onLoadFullPhotosBatch,
  ]);

  const [historyIds, setHistoryIds] = useState<string[]>(() =>
    selectedSubjectId ? [selectedSubjectId] : []
  );
  const internalNavIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!subject) {
      setHistoryIds([]);
      return;
    }
    if (internalNavIdRef.current === subject.id) {
      internalNavIdRef.current = null;
      return;
    }
    setHistoryIds([subject.id]);
  }, [subject?.id, speciesProfile.name]);

  const historyAnimals = useMemo(() => {
    const resolved = historyIds
      .map((id) => herdById.get(id))
      .filter((a): a is Animal => Boolean(a));
    if (subject && (resolved.length === 0 || resolved[resolved.length - 1].id !== subject.id)) {
      return [...resolved, subject];
    }
    return resolved;
  }, [historyIds, herdById, subject]);

  const handleSelectRootFromDropdown = (id: string) => {
    internalNavIdRef.current = id;
    setHistoryIds([id]);
    onSelectSubject(id);
    if (viewportRef.current) {
      viewportRef.current.scrollLeft = 0;
    }
  };

  const handleDrillToAnimal = (id: string) => {
    if (subject && id === subject.id) return;
    const base = historyIds.filter((entry) => herdById.has(entry));
    const currentTrail =
      subject && base[base.length - 1] !== subject.id ? [...base, subject.id] : base;
    const nextHistory =
      currentTrail.length > 0 && id === currentTrail[0] ? [id] : [...currentTrail, id];
    internalNavIdRef.current = id;
    setHistoryIds(nextHistory);
    onSelectSubject(id);
    if (viewportRef.current) {
      viewportRef.current.scrollLeft = 0;
    }
  };

  const handleJumpToHistoryIndex = (index: number) => {
    const validIds = historyAnimals.map((a) => a.id);
    if (index < 0 || index >= validIds.length) return;
    const nextHistory = validIds.slice(0, index + 1);
    const targetId = nextHistory[nextHistory.length - 1];
    setHistoryIds(nextHistory);
    if (targetId && targetId !== subject?.id) {
      internalNavIdRef.current = targetId;
      onSelectSubject(targetId);
      if (viewportRef.current) {
        viewportRef.current.scrollLeft = 0;
      }
    }
  };

  // Build an immediate 0..3 generation map so unexpanded Gen 4+ ancestors are never traversed eagerly
  const gen0To3BaseMap = useMemo(() => {
    if (!subject) return herdById;
    if (!onLoadPedigreeNeighborhood) return herdById;
    const map = new Map<string, Animal>();
    const frontier: string[] = [subject.id];
    const visited = new Set<string>();
    for (let depth = 0; depth <= 3 && frontier.length > 0; depth++) {
      const next: string[] = [];
      for (let i = 0; i < frontier.length; i++) {
        const id = frontier[i];
        if (!id || visited.has(id)) continue;
        visited.add(id);
        const rec = herdById.get(id) ?? lazyAncestorsById.get(id);
        if (!rec) continue;
        map.set(rec.id, rec);
        if (depth < 3) {
          if (rec.sireId && !visited.has(rec.sireId)) next.push(rec.sireId);
          if (rec.damId && !visited.has(rec.damId)) next.push(rec.damId);
        }
      }
      frontier.length = 0;
      for (let i = 0; i < next.length; i++) frontier.push(next[i]);
    }
    return map;
  }, [subject, herdById, lazyAncestorsById, onLoadPedigreeNeighborhood]);

  // Scoped pedigree lookup merges Gen 0..3 neighborhood with lazily fetched Gen 4+ / archived records
  const activePedigreeMap = useMemo(() => {
    if (!onLoadPedigreeNeighborhood) return herdById;
    if (lazyAncestorsById.size === 0) return gen0To3BaseMap;
    const merged = new Map<string, Animal>(gen0To3BaseMap);
    lazyAncestorsById.forEach((animal, id) => {
      merged.set(id, herdById.get(id) ?? animal);
    });
    return merged;
  }, [gen0To3BaseMap, lazyAncestorsById, herdById, onLoadPedigreeNeighborhood]);

  // Fetch immediate Gen 0..3 neighborhood & probe whether Gen-3 nodes have deeper SQLite/OPFS ancestors
  useEffect(() => {
    if (!subject) {
      setLazyAncestorsById(new Map());
      setExternalKnownGen4Branches(new Set());
      return;
    }
    let cancelled = false;

    const hydrateImmediateAndProbe = async () => {
      if (onLoadPedigreeNeighborhood) {
        try {
          const rows = await onLoadPedigreeNeighborhood([subject.id], 3);
          if (cancelled) return;
          setLazyAncestorsById((prev) => {
            const next = new Map(prev);
            for (const a of rows) {
              next.set(a.id, a);
            }
            return next;
          });
        } catch {
          // Safe fallback to gen0To3BaseMap
        }
      }

      if (generations >= 4 && onCheckPedigreeBranchesHaveAncestors) {
        const g3Slots = buildPedigreeSlots(subject, gen0To3BaseMap, 3, speciesProfile).filter(
          (sl) => sl.generation === 3 && sl.animal
        );
        const g3Ids = g3Slots.map((sl) => sl.animal!.id);
        if (g3Ids.length === 0) {
          if (!cancelled) setExternalKnownGen4Branches(new Set());
          return;
        }
        try {
          const existsMap = await onCheckPedigreeBranchesHaveAncestors(g3Ids);
          if (cancelled) return;
          const knownSet = new Set<number>();
          for (const sl of g3Slots) {
            if (sl.animal && existsMap[sl.animal.id]) {
              knownSet.add(sl.slotIndex);
            }
          }
          setExternalKnownGen4Branches(knownSet);
        } catch {
          // A failed probe only drops the "known" badges: fall back to the empty set.
          if (!cancelled) setExternalKnownGen4Branches(new Set());
        }
      } else if (!cancelled) {
        setExternalKnownGen4Branches(new Set());
      }
    };

    void hydrateImmediateAndProbe();
    return () => {
      cancelled = true;
    };
  }, [
    subject?.id,
    generations,
    speciesProfile.name,
    animals.length,
    onLoadPedigreeNeighborhood,
    onCheckPedigreeBranchesHaveAncestors,
  ]);

  const drawnGenerations = resolveDrawnPedigreeGenerations(generations);
  const slots = useMemo(() => {
    if (!subject) return [];
    return buildPedigreeSlots(subject, activePedigreeMap, drawnGenerations, speciesProfile);
  }, [subject, activePedigreeMap, drawnGenerations, speciesProfile]);

  useEffect(() => {
    setExpandedGen3Branches(new Set());
    setLazyAncestorsById(new Map());
    setLoadingGen3Branches(new Set());
  }, [subject?.id, generations, speciesProfile.name]);

  const branchViewport = useMemo(
    () =>
      buildPedigreeBranchViewport(
        slots,
        drawnGenerations,
        expandedGen3Branches,
        externalKnownGen4Branches
      ),
    [slots, drawnGenerations, expandedGen3Branches, externalKnownGen4Branches]
  );

  const treeAnalysis = useMemo(() => {
    if (!subject) return null;
    return analyzePedigreeTree(subject, slots, speciesProfile.name);
  }, [subject, slots, speciesProfile.name]);

  const isConvergenceDimmingActive = Boolean(
    dimUniqueAncestors && treeAnalysis?.hasConvergentAncestors
  );
  const isArbaFlagOverlayActive = Boolean(
    showRegistrationFlags && treeAnalysis?.isArbaSpecies
  );

  const { provenanceByAnimalId, hasVisibleGenotypes } = useMemo(() => {
    const map = new Map<string, AnimalAlleleProvenanceResult>();
    let anyGeno = false;
    for (const sl of branchViewport.visibleSlots) {
      const a = sl.animal;
      if (!a || map.has(a.id)) continue;
      const prov = analyzeAlleleProvenance(a, activePedigreeMap, animals, speciesProfile.name);
      map.set(a.id, prov);
      if (!prov.isCustomSpeciesFallback && prov.loci.length > 0) {
        anyGeno = true;
      }
    }
    return { provenanceByAnimalId: map, hasVisibleGenotypes: anyGeno };
  }, [branchViewport.visibleSlots, activePedigreeMap, animals, speciesProfile.name]);

  const fetchAndMergeBranchAncestors = useCallback(
    async (branchIndices: number[]) => {
      if (!subject || !onLoadPedigreeNeighborhood || generations < 4 || branchIndices.length === 0) {
        return;
      }
      const targetRoots: string[] = [];
      for (const bIdx of branchIndices) {
        const g3Slot = slots.find((sl) => sl.generation === 3 && sl.slotIndex === bIdx);
        if (g3Slot?.animal?.id) {
          targetRoots.push(g3Slot.animal.id);
        }
      }
      if (targetRoots.length === 0) return;
      setLoadingGen3Branches((prev) => {
        const next = new Set(prev);
        for (const b of branchIndices) next.add(b);
        return next;
      });
      try {
        const fetched = await onLoadPedigreeNeighborhood(
          targetRoots,
          Math.max(1, generations - 3)
        );
        setLazyAncestorsById((prev) => {
          const next = new Map(prev);
          for (const a of fetched) next.set(a.id, a);
          return next;
        });
      } finally {
        setLoadingGen3Branches((prev) => {
          const next = new Set(prev);
          for (const b of branchIndices) next.delete(b);
          return next;
        });
      }
    },
    [subject, onLoadPedigreeNeighborhood, generations, slots]
  );

  const toggleGen3Branch = useCallback(
    (branchIndex: number) => {
      const willExpand = !expandedGen3Branches.has(branchIndex);
      setExpandedGen3Branches((prev) => {
        const next = new Set(prev);
        if (next.has(branchIndex)) {
          next.delete(branchIndex);
        } else {
          next.add(branchIndex);
        }
        return next;
      });
      if (willExpand) {
        void fetchAndMergeBranchAncestors([branchIndex]);
      }
    },
    [expandedGen3Branches, fetchAndMergeBranchAncestors]
  );

  const branchesWithKnownGen4 = useMemo(() => {
    if (generations < 4) return [];
    const combined = new Set<number>(getGen3BranchesWithKnownAncestors(slots));
    externalKnownGen4Branches.forEach((b) => combined.add(b));
    return Array.from(combined).sort((a, b) => a - b);
  }, [slots, generations, externalKnownGen4Branches]);

  const handleExpandBranchesBatch = useCallback(
    (branchIndices: number[]) => {
      setExpandedGen3Branches(new Set(branchIndices));
      void fetchAndMergeBranchAncestors(branchIndices);
    },
    [fetchAndMergeBranchAncestors]
  );

  const handleOpenPrintModal = useCallback(
    async (docMode: 'formal_certificate' | 'shareable_card' = 'formal_certificate') => {
      if (!subject) return;
      setPedigreeDocMode(docMode);
      setPrintIncludePhoto(Boolean(settings.includePhotoOnPedigree));
      setPedigreePrintOptions((prev) => ({
        ...prev,
        breederContactLine: prev.breederContactLine || buildDefaultBreederContactLine(settings),
      }));
      if (onLoadPedigreeNeighborhood && generations >= 4) {
        setPrintHydrating(true);
        try {
          const fullRows = await onLoadPedigreeNeighborhood([subject.id], generations);
          setLazyAncestorsById((prev) => {
            const next = new Map(prev);
            for (const a of fullRows) next.set(a.id, a);
            return next;
          });
        } finally {
          setPrintHydrating(false);
        }
      }
      setShowPrintModal(true);
    },
    [subject, onLoadPedigreeNeighborhood, generations, settings]
  );

  const handleOpenBlankTemplateModal = useCallback(() => {
    // The write-in form opens at three, the depth ARBA registration needs and the only depth most
    // hands can fill. A keeper who wants more can still pick 4, 5 or 6 in the modal.
    setBlankTemplateOptions({
      generations: PEDIGREE_BLANK_WRITE_IN_GENERATIONS,
      includeFarmHeader: true,
    });
    setPedigreePrintOptions((prev) => ({
      ...prev,
      breederContactLine: prev.breederContactLine || buildDefaultBreederContactLine(settings),
    }));
    setShowBlankTemplateModal(true);
  }, [settings]);

  const coi = subject ? coiByAnimalId.get(subject.id) : null;

  const offspring = useMemo(
    () =>
      subject ? animals.filter((a) => a.sireId === subject.id || a.damId === subject.id) : [],
    [animals, subject]
  );

  // Strictly species-isolated and sex-matching candidate parents when filling an empty slot
  const allSafeLinkCandidates = useMemo(() => {
    if (!linkingSlot || !linkingSlot.childAnimalId) return [];
    const childId = linkingSlot.childAnimalId;
    const wantMale = linkingSlot.expectedSex === 'Male';
    return animals.filter((c) => {
      const sexOk = wantMale ? c.sex === 'Male' : c.sex === 'Female';
      return sexOk && c.id !== childId && !wouldCreateCycle(childId, c.id, herdById);
    });
  }, [linkingSlot, animals, herdById]);

  const archivedLinkCount = useMemo(
    () => allSafeLinkCandidates.filter((c) => isAnimalArchived(c)).length,
    [allSafeLinkCandidates]
  );

  const visibleLinkCandidates = useMemo(() => {
    const base = includeArchivedInLink
      ? allSafeLinkCandidates
      : allSafeLinkCandidates.filter((c) => !isAnimalArchived(c));
    if (!includeArchivedInLink) return base;
    const q = linkSearchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((c) =>
      [c.name, c.tattoo, c.breed, c.variety, c.registrationNumber]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [allSafeLinkCandidates, includeArchivedInLink, linkSearchQuery]);

  const applyVisualZoomFrame = useCallback(
    (nextZoomRaw: number, scrollLeft: number, scrollTop: number) => {
      const nextZoom = clampTreeZoom(nextZoomRaw);
      zoomRef.current = nextZoom;

      const dims = canvasDimsRef.current;
      if (sizerRef.current) {
        sizerRef.current.style.width = `${dims.width * nextZoom}px`;
        sizerRef.current.style.height = `${dims.height * nextZoom}px`;
      }
      if (stageRef.current) {
        stageRef.current.style.transform = `scale(${nextZoom})`;
      }
      if (viewportRef.current) {
        viewportRef.current.scrollLeft = Math.max(0, scrollLeft);
        viewportRef.current.scrollTop = Math.max(0, scrollTop);
      }
      if (zoomLabelRef.current) {
        zoomLabelRef.current.textContent = `${Math.round(nextZoom * 100)}%`;
      }
      return nextZoom;
    },
    []
  );

  const commitZoomToReact = useCallback(() => {
    setZoom(Math.round(zoomRef.current * 1000) / 1000);
  }, []);

  const applyZoomCentered = useCallback(
    (nextZoomRaw: number, clientX?: number, clientY?: number, deferReactSync = false) => {
      const viewport = viewportRef.current;
      const prevZoom = zoomRef.current;
      const nextZoom = clampTreeZoom(nextZoomRaw);
      if (Math.abs(nextZoom - prevZoom) < 0.0005) return;

      if (!viewport) {
        zoomRef.current = nextZoom;
        setZoom(nextZoom);
        return;
      }

      const vpRect = viewport.getBoundingClientRect();
      const sizerRect = sizerRef.current?.getBoundingClientRect();

      const focalVpX = clientX !== undefined ? clientX - vpRect.left : viewport.clientWidth / 2;
      const focalVpY = clientY !== undefined ? clientY - vpRect.top : viewport.clientHeight / 2;

      const anchor = computeZoomAnchor({
        viewportRect: vpRect,
        sizerRect: sizerRect ?? null,
        scrollLeft: viewport.scrollLeft,
        scrollTop: viewport.scrollTop,
        focalVpX,
        focalVpY,
        prevZoom,
      });
      const { scrollLeft, scrollTop } = computeZoomScrollTargets(
        anchor,
        nextZoom,
        focalVpX,
        focalVpY
      );

      applyVisualZoomFrame(nextZoom, scrollLeft, scrollTop);

      if (deferReactSync) {
        if (wheelSyncTimerRef.current !== null) {
          window.clearTimeout(wheelSyncTimerRef.current);
        }
        wheelSyncTimerRef.current = window.setTimeout(() => {
          wheelSyncTimerRef.current = null;
          commitZoomToReact();
        }, 120);
      } else {
        commitZoomToReact();
      }
    },
    [applyVisualZoomFrame, commitZoomToReact]
  );

  const hasSubject = Boolean(subject);
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !hasSubject) return;

    let pinchStartDist = 0;
    let pinchStartZoom = 1;
    let pinchOriginLeft = 12;
    let pinchOriginTop = 12;
    let pinchContentX = 0;
    let pinchContentY = 0;
    let isPinching = false;
    let pendingPinchFrame: number | null = null;
    let latestTouchMetrics: { dist: number; midClientX: number; midClientY: number } | null = null;

    let isPanning = false;
    let panMoved = false;
    let panStartX = 0;
    let panStartY = 0;
    let panStartScrollLeft = 0;
    let panStartScrollTop = 0;
    let suppressClickUntil = 0;

    const getTouchMetrics = (touches: TouchList) => {
      const t0 = touches[0];
      const t1 = touches[1];
      return {
        dist: Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY),
        midClientX: (t0.clientX + t1.clientX) / 2,
        midClientY: (t0.clientY + t1.clientY) / 2,
      };
    };

    const flushPinchFrame = () => {
      pendingPinchFrame = null;
      if (!isPinching || !latestTouchMetrics || pinchStartDist <= 0) return;

      const { dist, midClientX, midClientY } = latestTouchMetrics;
      const vpRect = viewport.getBoundingClientRect();
      const midVpX = midClientX - vpRect.left;
      const midVpY = midClientY - vpRect.top;

      const nextZoom = clampTreeZoom(pinchStartZoom * (dist / pinchStartDist));
      const { scrollLeft, scrollTop } = computeZoomScrollTargets(
        { originLeft: pinchOriginLeft, originTop: pinchOriginTop, contentX: pinchContentX, contentY: pinchContentY },
        nextZoom,
        midVpX,
        midVpY
      );

      applyVisualZoomFrame(nextZoom, scrollLeft, scrollTop);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        isPanning = false;
        panMoved = false;
        if (e.cancelable) e.preventDefault();
        const metrics = getTouchMetrics(e.touches);
        if (metrics.dist <= 4) return;

        const vpRect = viewport.getBoundingClientRect();
        const sizerRect = sizerRef.current?.getBoundingClientRect();
        pinchOriginLeft = sizerRect ? sizerRect.left - vpRect.left + viewport.scrollLeft : 12;
        pinchOriginTop = sizerRect ? sizerRect.top - vpRect.top + viewport.scrollTop : 12;

        isPinching = true;
        pinchStartDist = metrics.dist;
        pinchStartZoom = zoomRef.current;

        const midVpX = metrics.midClientX - vpRect.left;
        const midVpY = metrics.midClientY - vpRect.top;
        pinchContentX = (viewport.scrollLeft + midVpX - pinchOriginLeft) / pinchStartZoom;
        pinchContentY = (viewport.scrollTop + midVpY - pinchOriginTop) / pinchStartZoom;
        latestTouchMetrics = metrics;

        if (stageRef.current) {
          stageRef.current.style.willChange = 'transform';
        }
      } else if (e.touches.length === 1) {
        isPinching = false;
        isPanning = true;
        panMoved = false;
        panStartX = e.touches[0].clientX;
        panStartY = e.touches[0].clientY;
        panStartScrollLeft = viewport.scrollLeft;
        panStartScrollTop = viewport.scrollTop;
      } else {
        isPinching = false;
        isPanning = false;
        panMoved = false;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (isPinching && e.touches.length === 2) {
        if (e.cancelable) e.preventDefault();
        latestTouchMetrics = getTouchMetrics(e.touches);
        if (pendingPinchFrame === null) {
          pendingPinchFrame = window.requestAnimationFrame(flushPinchFrame);
        }
        return;
      }
      if (isPanning && e.touches.length === 1) {
        const dx = e.touches[0].clientX - panStartX;
        const dy = e.touches[0].clientY - panStartY;
        if (!panMoved && Math.hypot(dx, dy) > 6) {
          panMoved = true;
        }
        if (panMoved) {
          if (e.cancelable) e.preventDefault();
          viewport.scrollLeft = Math.max(0, panStartScrollLeft - dx);
          viewport.scrollTop = Math.max(0, panStartScrollTop - dy);
        }
      }
    };

    const finishPinch = (e: TouchEvent) => {
      if (e.touches.length < 2 && isPinching) {
        if (pendingPinchFrame !== null) {
          window.cancelAnimationFrame(pendingPinchFrame);
          flushPinchFrame();
        }
        isPinching = false;
        latestTouchMetrics = null;
        if (stageRef.current) {
          stageRef.current.style.willChange = 'auto';
        }
        commitZoomToReact();
      }
      if (e.touches.length === 0 && isPanning) {
        if (panMoved) {
          suppressClickUntil = Date.now() + 350;
        }
        isPanning = false;
        panMoved = false;
      }
    };

    const onClickCapture = (e: MouseEvent) => {
      if (Date.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
        suppressClickUntil = 0;
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const clampedDelta = Math.max(-60, Math.min(60, e.deltaY));
      const scaleFactor = Math.exp(-clampedDelta * 0.008);
      applyZoomCentered(zoomRef.current * scaleFactor, e.clientX, e.clientY, true);
    };

    viewport.addEventListener('touchstart', onTouchStart, { passive: false });
    viewport.addEventListener('touchmove', onTouchMove, { passive: false });
    viewport.addEventListener('touchend', finishPinch, { passive: true });
    viewport.addEventListener('touchcancel', finishPinch, { passive: true });
    viewport.addEventListener('click', onClickCapture, true);
    viewport.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      if (pendingPinchFrame !== null) {
        window.cancelAnimationFrame(pendingPinchFrame);
      }
      viewport.removeEventListener('touchstart', onTouchStart);
      viewport.removeEventListener('touchmove', onTouchMove);
      viewport.removeEventListener('touchend', finishPinch);
      viewport.removeEventListener('touchcancel', finishPinch);
      viewport.removeEventListener('click', onClickCapture, true);
      viewport.removeEventListener('wheel', onWheel);
    };
  }, [hasSubject, applyVisualZoomFrame, applyZoomCentered, commitZoomToReact]);

  const prevSubjectIdRef = useRef<string | null>(subject?.id ?? null);
  const hasAutoFittedRef = useRef(false);

  const handleFitTreeWidth = () => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const availableWidth = Math.max(240, viewport.clientWidth - 24);
    const fit = clampTreeZoom(Math.min(1, availableWidth / canvasDimsRef.current.width));
    applyVisualZoomFrame(fit, 0, 0);
    setZoom(Math.round(fit * 1000) / 1000);
  };

  // Dynamic card dimensions across 3 through 8 generations (memoized before early return)
  const layoutConfig = useMemo(
    () =>
      drawnGenerations >= 7
        ? { colWidth: 198, cardWidth: 170, cardHeight: 68, rowPitch: 76, compact: true }
        : drawnGenerations === 6
        ? { colWidth: 174, cardWidth: 150, cardHeight: 44, rowPitch: 50, compact: true }
        : drawnGenerations === 5
        ? { colWidth: 198, cardWidth: 170, cardHeight: 56, rowPitch: 64, compact: true }
        : drawnGenerations === 4
        ? {
            colWidth: 235,
            cardWidth: 198,
            cardHeight: isArbaFlagOverlayActive ? 88 : 78,
            rowPitch: isArbaFlagOverlayActive ? 98 : 88,
            compact: false,
          }
        : {
            colWidth: 265,
            cardWidth: 222,
            cardHeight: isArbaFlagOverlayActive ? 104 : 90,
            rowPitch: isArbaFlagOverlayActive ? 118 : 108,
            compact: false,
          },
    [drawnGenerations, isArbaFlagOverlayActive]
  );

  const { colWidth, cardWidth, cardHeight, rowPitch, compact } = layoutConfig;
  const branchToggleGutter = drawnGenerations >= 4 ? 78 : 0;
  const hasAnyExpandedGen4 = drawnGenerations >= 4 && expandedGen3Branches.size > 0;

  const { nodeCoords, connectorPaths, canvasWidth, canvasHeight } = useMemo(() => {
    const coords = new Map<string, { x: number; y: number; slot: PedigreeSlot }>();
    const paths: Array<{ d: string; isSire: boolean; isKnown: boolean; targetIsUnique: boolean }> = [];
    if (branchViewport.visibleSlots.length === 0) {
      return {
        nodeCoords: coords,
        connectorPaths: paths,
        canvasWidth: 960,
        canvasHeight: 640,
      };
    }

    const slotByKey = new Map<string, PedigreeSlot>();
    for (const sl of branchViewport.visibleSlots) {
      slotByKey.set(`${sl.generation}:${sl.slotIndex}`, sl);
    }

    let computedHeight: number;
    let computedWidth: number;

    if (drawnGenerations <= 3) {
      const leafCount = 1 << drawnGenerations;
      computedHeight = Math.max(460, leafCount * rowPitch + 40);
      computedWidth = (drawnGenerations + 1) * colWidth + 24;

      for (const sl of branchViewport.visibleSlots) {
        const slotsInGen = 1 << sl.generation;
        const x = 16 + sl.generation * colWidth;
        const bandHeight = (computedHeight - 32) / slotsInGen;
        const y = 16 + bandHeight * (sl.slotIndex + 0.5) - cardHeight / 2;
        coords.set(`${sl.generation}:${sl.slotIndex}`, { x, y, slot: sl });
      }
    } else {
      computedWidth = hasAnyExpandedGen4
        ? (drawnGenerations + 1) * colWidth + branchToggleGutter + 24
        : 4 * colWidth + branchToggleGutter + 32;

      const xForGen = (gen: number) =>
        16 + gen * colWidth + (gen >= 4 ? branchToggleGutter : 0);

      let yCursor = 16;
      const gen3CenterY = new Array<number>(8);
      const subLeafCountPerBranch = 1 << (generations - 3);
      const collapsedBranchBandHeight = Math.max(cardHeight + 18, 68);

      for (let b = 0; b < 8; b++) {
        if (expandedGen3Branches.has(b)) {
          const bandHeight = Math.max(cardHeight + 18, subLeafCountPerBranch * rowPitch);
          for (let g = 4; g <= generations; g++) {
            const slotsPerBranchAtG = 1 << (g - 3);
            const slotBand = bandHeight / slotsPerBranchAtG;
            const baseIdx = b * slotsPerBranchAtG;
            for (let k = 0; k < slotsPerBranchAtG; k++) {
              const slotIdx = baseIdx + k;
              const sl = slotByKey.get(`${g}:${slotIdx}`);
              if (!sl) continue;
              const y = yCursor + slotBand * (k + 0.5) - cardHeight / 2;
              coords.set(`${g}:${slotIdx}`, { x: xForGen(g), y, slot: sl });
            }
          }
          gen3CenterY[b] = yCursor + bandHeight / 2;
          yCursor += bandHeight;
        } else {
          gen3CenterY[b] = yCursor + collapsedBranchBandHeight / 2;
          yCursor += collapsedBranchBandHeight;
        }

        const g3Slot = slotByKey.get(`3:${b}`);
        if (g3Slot) {
          coords.set(`3:${b}`, {
            x: xForGen(3),
            y: gen3CenterY[b] - cardHeight / 2,
            slot: g3Slot,
          });
        }
      }

      const gen2CenterY = new Array<number>(4);
      for (let i = 0; i < 4; i++) {
        gen2CenterY[i] = (gen3CenterY[i * 2] + gen3CenterY[i * 2 + 1]) / 2;
        const sl = slotByKey.get(`2:${i}`);
        if (sl) {
          coords.set(`2:${i}`, {
            x: xForGen(2),
            y: gen2CenterY[i] - cardHeight / 2,
            slot: sl,
          });
        }
      }

      const gen1CenterY = new Array<number>(2);
      for (let i = 0; i < 2; i++) {
        gen1CenterY[i] = (gen2CenterY[i * 2] + gen2CenterY[i * 2 + 1]) / 2;
        const sl = slotByKey.get(`1:${i}`);
        if (sl) {
          coords.set(`1:${i}`, {
            x: xForGen(1),
            y: gen1CenterY[i] - cardHeight / 2,
            slot: sl,
          });
        }
      }

      const rootCenterY = (gen1CenterY[0] + gen1CenterY[1]) / 2;
      const rootSlot = slotByKey.get('0:0');
      if (rootSlot) {
        coords.set('0:0', {
          x: xForGen(0),
          y: rootCenterY - cardHeight / 2,
          slot: rootSlot,
        });
      }

      computedHeight = Math.max(460, yCursor + 24);
    }

    for (let g = 0; g < generations; g++) {
      const count = 1 << g;
      for (let idx = 0; idx < count; idx++) {
        const parentBox = coords.get(`${g}:${idx}`);
        const sireBox = coords.get(`${g + 1}:${idx * 2}`);
        const damBox = coords.get(`${g + 1}:${idx * 2 + 1}`);
        if (!parentBox || !sireBox || !damBox) continue;

        const x1 = parentBox.x + cardWidth;
        const y1 = parentBox.y + cardHeight / 2;

        for (const [target, isSire] of [
          [sireBox, true],
          [damBox, false],
        ] as const) {
          const x2 = target.x;
          const y2 = target.y + cardHeight / 2;
          const cx = (x1 + x2) / 2;
          paths.push({
            d: `M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`,
            isSire,
            isKnown: Boolean(target.slot.animal),
            targetIsUnique:
              target.slot.generation >= 1 &&
              Boolean(target.slot.animal) &&
              target.slot.occurrenceCount <= 1,
          });
        }
      }
    }

    return {
      nodeCoords: coords,
      connectorPaths: paths,
      canvasWidth: computedWidth,
      canvasHeight: computedHeight,
    };
  }, [
    branchViewport.visibleSlots,
    expandedGen3Branches,
    hasAnyExpandedGen4,
    branchToggleGutter,
    colWidth,
    cardWidth,
    cardHeight,
    rowPitch,
    drawnGenerations,
  ]);

  canvasDimsRef.current = { width: canvasWidth, height: canvasHeight };

  useEffect(() => {
    const nextId = subject?.id ?? null;
    const subjectChanged = prevSubjectIdRef.current !== nextId;
    if (!nextId) {
      prevSubjectIdRef.current = null;
      hasAutoFittedRef.current = false;
      return;
    }
    if (!subjectChanged && hasAutoFittedRef.current) return;
    prevSubjectIdRef.current = nextId;

    const viewport = viewportRef.current;
    if (viewport && viewport.clientWidth > 0 && canvasDimsRef.current.width > 0) {
      hasAutoFittedRef.current = true;
      const openingZoom = resolveOpeningTreeZoom(viewport.clientWidth, canvasDimsRef.current.width);
      const subjectNode = nodeCoords.get('0:0');
      const openingScroll = resolveOpeningTreeScroll({
        viewportWidth: viewport.clientWidth,
        viewportHeight: viewport.clientHeight,
        canvasWidth,
        canvasHeight,
        zoom: openingZoom,
        subjectX: subjectNode?.x ?? 0,
        subjectY: subjectNode?.y ?? 0,
        cardWidth,
        cardHeight,
      });
      applyVisualZoomFrame(openingZoom, openingScroll.scrollLeft, openingScroll.scrollTop);
      setZoom(Math.round(openingZoom * 1000) / 1000);
    } else if (subjectChanged) {
      applyVisualZoomFrame(1, 0, 0);
      setZoom(1);
    }
  }, [
    subject?.id,
    applyVisualZoomFrame,
    nodeCoords,
    canvasWidth,
    canvasHeight,
    cardWidth,
    cardHeight,
  ]);

  useEffect(() => {
    zoomRef.current = zoom;
    if (sizerRef.current) {
      sizerRef.current.style.width = `${canvasWidth * zoom}px`;
      sizerRef.current.style.height = `${canvasHeight * zoom}px`;
    }
    if (stageRef.current) {
      stageRef.current.style.transform = `scale(${zoom})`;
    }
    if (zoomLabelRef.current) {
      zoomLabelRef.current.textContent = `${Math.round(zoom * 100)}%`;
    }
  }, [zoom, drawnGenerations, canvasWidth, canvasHeight]);

  const handleViewportKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const vp = viewportRef.current;
    if (!vp) return;
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLSelectElement
    ) {
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const panStep = 64;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      vp.scrollLeft += panStep;
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      vp.scrollLeft = Math.max(0, vp.scrollLeft - panStep);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      vp.scrollTop += panStep;
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      vp.scrollTop = Math.max(0, vp.scrollTop - panStep);
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      applyZoomCentered(zoomRef.current + 0.15);
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      applyZoomCentered(zoomRef.current - 0.15);
    } else if (e.key === '0') {
      e.preventDefault();
      applyZoomCentered(1);
    }
  };

  return {
    speciesProfile,
    animals,
    primaryPhotoByAnimalId,
    herdById,
    conflictsByAnimalId,
    coiByAnimalId,
    cages,
    breedings,
    shows,
    careLogs,
    woolHarvests,
    zoom,
    setZoom,
    dimUniqueAncestors,
    setDimUniqueAncestors,
    showRegistrationFlags,
    setShowRegistrationFlags,
    expandedGen3Branches,
    setExpandedGen3Branches,
    lazyAncestorsById,
    setLazyAncestorsById,
    externalKnownGen4Branches,
    setExternalKnownGen4Branches,
    loadingGen3Branches,
    setLoadingGen3Branches,
    printHydrating,
    setPrintHydrating,
    linkingSlot,
    setLinkingSlot,
    includeArchivedInLink,
    setIncludeArchivedInLink,
    linkSearchQuery,
    setLinkSearchQuery,
    creatingParentSlot,
    setCreatingParentSlot,
    showPrintModal,
    setShowPrintModal,
    printIncludePhoto,
    setPrintIncludePhoto,
    showBlankTemplateModal,
    setShowBlankTemplateModal,
    blankTemplateOptions,
    setBlankTemplateOptions,
    pedigreeDocMode,
    setPedigreeDocMode,
    hydratedSubjectPhoto,
    setHydratedSubjectPhoto,
    familyPortraitPhotosByAnimalId,
    setFamilyPortraitPhotosByAnimalId,
    pedigreePrintOptions,
    setPedigreePrintOptions,
    closeLinkingDialog,
    linkingDialogRef,
    viewportRef,
    sizerRef,
    stageRef,
    zoomLabelRef,
    zoomRef,
    canvasDimsRef,
    wheelSyncTimerRef,
    subject,
    subjectPrimaryPhoto,
    subjectShowSummary,
    historyIds,
    setHistoryIds,
    internalNavIdRef,
    historyAnimals,
    handleSelectRootFromDropdown,
    handleDrillToAnimal,
    handleJumpToHistoryIndex,
    gen0To3BaseMap,
    activePedigreeMap,
    slots,
    drawnGenerations,
    branchViewport,
    treeAnalysis,
    isConvergenceDimmingActive,
    isArbaFlagOverlayActive,
    provenanceByAnimalId,
    hasVisibleGenotypes,
    fetchAndMergeBranchAncestors,
    toggleGen3Branch,
    branchesWithKnownGen4,
    handleExpandBranchesBatch,
    handleOpenPrintModal,
    handleOpenBlankTemplateModal,
    coi,
    offspring,
    allSafeLinkCandidates,
    archivedLinkCount,
    visibleLinkCandidates,
    applyVisualZoomFrame,
    commitZoomToReact,
    applyZoomCentered,
    hasSubject,
    prevSubjectIdRef,
    handleFitTreeWidth,
    layoutConfig,
    colWidth,
    cardWidth,
    cardHeight,
    rowPitch,
    compact,
    branchToggleGutter,
    hasAnyExpandedGen4,
    nodeCoords,
    connectorPaths,
    canvasWidth,
    canvasHeight,
    handleViewportKeyDown,
    activeData,
    allAnimals,
    speciesProfiles,
    settings,
    selectedSubjectId,
    generations,
    onSelectSubject,
    onChangeGenerations,
    onOpenAnimalInHerd,
    onToggleIncludePhotoOnPedigree,
    onSaveAnimal,
    onIgnoreConflicts,
    onRestoreConflictAlert,
    onLoadFullPhoto,
    onLoadFullPhotosBatch,
    onLoadPedigreeNeighborhood,
    onCheckPedigreeBranchesHaveAncestors,
    onUpdateBreederLogo,
  };
}

export type PedigreeScreenBindings = ReturnType<typeof usePedigreeScreenBindings>;
