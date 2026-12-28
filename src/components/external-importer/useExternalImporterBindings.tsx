/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: every behavior behind the importer, kept in one place so the sections stay presentational.
 * PART 2 — FOR AI / DEVELOPERS: props, state, parsers, probes, locks and handlers returned as typed bindings.
 */

import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { loadPendingKeeperAction } from '../../hooks/workspaceStore/pendingKeeperActionLazy';
import {
  analyzeWorkspaceAnimalConflicts,
} from '../../domain/animalConflicts';
import {
  AnimalConflictFieldKey,
  buildInitialConflictSelections,
  ConflictSelectionMap,
  FieldResolutionChoice,
  LikelyMatchChoice,
  makeConflictSelectionKey,
} from '../../domain/importers/conflictResolver';
import {
  makeCsvColumnOverrideKey,
} from '../../domain/importers/csvColumnMapper';
import type {
  CsvColumnMappingSelection,
  CustomSpeciesImportOverride,
  PlatformImportPreview,
  SampleParentImportChoice,
  RawArchiveInput,
} from '../../domain/importers/importerTypes';
import type {
  ExternalImporterPanelProps,
} from './externalImporterTypes';
import { useExternalImporterSetup } from './useExternalImporterSetup';
import { useExternalImporterArchivePreview } from './useExternalImporterArchivePreview';
import { useExternalImporterDiagnostics } from './useExternalImporterDiagnostics';
import { useExternalImporterCommit } from './useExternalImporterCommit';
import { stageExternalImporterFiles } from './externalImporterStaging';
import { likelyMatchSkippedIds } from './externalImporterMessages';

export {
  describeExternalImportFailure,
  describeImportLeftOutRows,
} from './externalImporterMessages';

export type ExternalImporterBindings = ReturnType<typeof useExternalImporterBindings>;

export function useExternalImporterBindings(props: ExternalImporterPanelProps) {
  const {
    snapshot,
    activeSpeciesName,
    deviceCapabilityAssessment,
    externalOcrPreview = null,
    onClearExternalOcrPreview,
    nativeCsvSeed = null,
    availablePlatformIds,
    onCommitImport,
    onRollbackImportBatch,
  } = props;
  const [
    baseId,
    platformImporters,
    fallbackPlatformId,
    selectedPlatformId,
    setSelectedPlatformId,
    fallbackSpecies,
    setFallbackSpecies,
    speciesMenuOpen,
    setSpeciesMenuOpen,
    isFilteringSpecies,
    setIsFilteringSpecies,
    speciesActiveIndex,
    setSpeciesActiveIndex,
    customSpeciesOverrides,
    setCustomSpeciesOverrides,
    csvDateWindowPreset,
    setCsvDateWindowPreset,
    csvDateWindowFromIso,
    setCsvDateWindowFromIso,
    csvDateWindowToIso,
    setCsvDateWindowToIso,
    csvDateWindow,
    activePlatformId,
    importer,
    dropdownSpeciesOptions,
    typedSpeciesIsBrandNew,
    speciesDisplayOptions,
    fileInputRef,
    speciesComboRef,
    speciesInputRef,
    speciesOptionRefs,
  ] = useExternalImporterSetup(snapshot, activeSpeciesName, availablePlatformIds);

  const [conflictSelections, setConflictSelections] = useState<ConflictSelectionMap>({});
  const [likelyMatchChoices, setLikelyMatchChoices] = useState<Record<string, LikelyMatchChoice>>({});
  const [expandedConflictIds, setExpandedConflictIds] = useState<Record<string, boolean>>({});
  const [archiveOverrides, setArchiveOverrides] = useState<Record<string, boolean>>({});
  const [showImportLifecycleList, setShowImportLifecycleList] = useState<boolean>(false);
  const [stagedArchives, setStagedArchives] = useState<RawArchiveInput[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [emptyFilesNotice, setEmptyFilesNotice] = useState<string | null>(null);
  const [csvColumnMapping, setCsvColumnMapping] = useState<
    Record<string, CsvColumnMappingSelection>
  >({});
  const [createPlaceholdersForUnlinked, setCreatePlaceholdersForUnlinked] =
    useState<boolean>(true);
  const [showDiagnostics, setShowDiagnostics] = useState<boolean>(false);
  const [notePhotoFilenames, setNotePhotoFilenames] = useState<boolean>(false);

  const handleStageFiles = async (
    fileList: FileList | null,
    options?: { replaceStaged?: boolean }
  ) => {
    await stageExternalImporterFiles(
      fileList,
      options,
      stagedArchives,
      props.onImportAttempted,
      onClearExternalOcrPreview,
      setParseError,
      setEmptyFilesNotice,
      setStagedArchives,
      setLikelyMatchChoices
    );
  };

  // The native door in 2A hands the app's own roster CSV here: it opens the spreadsheet reader and
  // replaces any earlier staged files, so the keeper reviews and merges it in this one panel.
  const clearTableState = () => {
    setCsvColumnMapping({});
    setConflictSelections({});
    setLikelyMatchChoices({});
    setArchiveOverrides({});
  };

  const lastNativeCsvSeedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!nativeCsvSeed || lastNativeCsvSeedRef.current === nativeCsvSeed.key) return;
    if (!platformImporters.some((entry) => entry.id === 'universal-pedigree')) return;
    lastNativeCsvSeedRef.current = nativeCsvSeed.key;
    setSelectedPlatformId('universal-pedigree');
    clearTableState();
    const file = nativeCsvSeed.file;
    const list = { 0: file, length: 1, item: () => file } as unknown as FileList;
    void handleStageFiles(list, { replaceStaged: true });
  }, [nativeCsvSeed, platformImporters]);

  const [
    archivePreview,
    setArchivePreview,
    sampleParentChoice,
    setSampleParentChoice,
    previewParseError,
    setPreviewParseError,
    isParsingArchive,
    setIsParsingArchive,
    parseRequestSeqRef,
  ] = useExternalImporterArchivePreview(
    stagedArchives,
    importer.id,
    snapshot,
    fallbackSpecies,
    customSpeciesOverrides,
    notePhotoFilenames,
    csvColumnMapping,
    createPlaceholdersForUnlinked,
    csvDateWindow,
    setEmptyFilesNotice,
    externalOcrPreview?.key,
    () => {
      setStagedArchives([]);
      clearTableState();
      setParseError(null);
    }
  );

  const rawPreview = stagedArchives.length > 0 ? archivePreview : externalOcrPreview?.preview ?? null;
  // A likely-match row starts on Skip, so it leaves the commit list until the keeper chooses Import.
  const preview = useMemo(() => {
    const skipped = likelyMatchSkippedIds(rawPreview?.likelyMatches, likelyMatchChoices);
    if (!rawPreview || skipped.size === 0) return rawPreview;
    return {
      ...rawPreview,
      animals: rawPreview.animals.filter((a) => !skipped.has(a.id)),
      stagedPhotos: rawPreview.stagedPhotos.filter((p) => !skipped.has(p.animalId)),
    };
  }, [rawPreview, likelyMatchChoices]);
  const effectiveParseError = parseError || previewParseError;

  // An open review, photo optimisation or merge can be cut off by a tab close. The mark is cleared
  // on cancel, preview replace, unmount, or a successful commit that clears the preview.
  const hasPreview = preview !== null;
  useEffect(() => {
    if (!hasPreview) return;
    void loadPendingKeeperAction().then((m) => m.b('import', snapshot));
    return () => {
      void loadPendingKeeperAction().then((m) => m.c());
    };
  }, [hasPreview, snapshot]);

  // Seed default choices for any newly detected preexisting animal contradictions without clobbering user picks
  useEffect(() => {
    if (!preview || preview.conflicts.length === 0) {
      return;
    }
    const defaults = buildInitialConflictSelections(preview.conflicts);
    setConflictSelections((prev) => {
      const next: ConflictSelectionMap = { ...defaults };
      for (const [key, val] of Object.entries(prev)) {
        if (key in next) {
          next[key] = val;
        }
      }
      return next;
    });
    setExpandedConflictIds((prev) => {
      const next = { ...prev };
      preview.conflicts.forEach((c, idx) => {
        if (next[c.animalId] === undefined) {
          // Auto-expand all when <= 5 conflicts, or the first 2 when larger
          next[c.animalId] = preview.conflicts.length <= 5 || idx < 2;
        }
      });
      return next;
    });
  }, [preview]);

  const rawStagedPhotoBytes = useMemo(() => {
    if (!preview) return 0;
    return preview.stagedPhotos.reduce((acc, p) => acc + p.bytes.byteLength, 0);
  }, [preview]);

  const totalContradictingFieldsCount = useMemo(() => {
    if (!preview) return 0;
    return preview.conflicts.reduce((acc, c) => acc + c.contradictions.length, 0);
  }, [preview]);

  const previewDataIntegritySummary = useMemo(() => {
    if (!preview || preview.animals.length === 0) return null;
    const incomingIds = new Set(preview.animals.map((a) => a.id));
    const combined = new Map(snapshot.animals.map((a) => [a.id, a]));
    for (const a of preview.animals) {
      combined.set(a.id, a);
    }
    const summaries = analyzeWorkspaceAnimalConflicts(Array.from(combined.values()));
    let dupCount = 0;
    let sexMismatchCount = 0;
    for (const summary of summaries.values()) {
      if (!summary.hasActiveConflict) continue;
      const involvesImport =
        incomingIds.has(summary.animalId) ||
        summary.duplicateTattooPeers.some((p) => incomingIds.has(p.peer.id)) ||
        (summary.sireSexMismatch ? incomingIds.has(summary.sireSexMismatch.parent.id) : false) ||
        (summary.damSexMismatch ? incomingIds.has(summary.damSexMismatch.parent.id) : false);
      if (!involvesImport) continue;
      if (summary.activeKinds.includes('duplicate_tattoo')) dupCount++;
      if (summary.activeKinds.includes('parent_sex_mismatch')) sexMismatchCount++;
    }
    if (dupCount === 0 && sexMismatchCount === 0) return null;
    return { dupCount, sexMismatchCount };
  }, [preview, snapshot.animals]);

  const updateCustomSpeciesField = (
    speciesName: string,
    patch: Partial<CustomSpeciesImportOverride>
  ) => {
    const key = speciesName.trim().toLowerCase();
    setCustomSpeciesOverrides((prev) => ({
      ...prev,
      [key]: {
        ...(prev[key] || {}),
        ...patch,
      },
    }));
  };

  const setFieldChoice = (
    animalId: string,
    field: AnimalConflictFieldKey,
    choice: FieldResolutionChoice
  ) => {
    setConflictSelections((prev) => ({
      ...prev,
      [makeConflictSelectionKey(animalId, field)]: choice,
    }));
  };

  const setAllChoicesForAnimal = (animalId: string, target: 'existing' | 'incoming') => {
    if (!preview) return;
    const found = preview.conflicts.find((c) => c.animalId === animalId);
    if (!found) return;
    setConflictSelections((prev) => {
      const next = { ...prev };
      for (const item of found.contradictions) {
        next[makeConflictSelectionKey(animalId, item.field)] = target;
      }
      return next;
    });
  };

  const setLikelyMatchChoice = (animalId: string, choice: LikelyMatchChoice) => {
    setLikelyMatchChoices((prev) => ({ ...prev, [animalId]: choice }));
  };

  const setAllChoicesBulk = (target: 'existing' | 'incoming') => {
    if (!preview) return;
    setConflictSelections((prev) => {
      const next = { ...prev };
      for (const c of preview.conflicts) {
        for (const item of c.contradictions) {
          next[makeConflictSelectionKey(c.animalId, item.field)] = target;
        }
      }
      return next;
    });
  };

  const [
    templateNotice,
    setTemplateNotice,
    copiedReport,
    setCopiedReport,
    manualCopyDiagnostic,
    setManualCopyDiagnostic,
    copiedReportTimerRef,
    handleCopyDiagnostic,
    handleDownloadStarterCsvTemplate,
  ] = useExternalImporterDiagnostics(
    preview,
    fallbackSpecies,
    activeSpeciesName,
    snapshot,
    setParseError
  );

  const handleCsvColumnSelectionChange = (
    entryPath: string,
    header: string,
    autoMatchedField: string,
    nextValue: string
  ) => {
    const key = makeCsvColumnOverrideKey(entryPath, header);
    setCsvColumnMapping((prev) => {
      const next = { ...prev };
      if (header !== key) {
        delete next[header];
      }
      if (nextValue === '') {
        if (autoMatchedField) {
          next[key] = '__ignore__';
        } else {
          delete next[key];
        }
      } else if (nextValue === autoMatchedField) {
        delete next[key];
      } else {
        next[key] = nextValue as CsvColumnMappingSelection;
      }
      return next;
    });
  };

  const [
    isImporting,
    setIsImporting,
    importAndOptimizePhotos,
    setImportAndOptimizePhotos,
    importPreset,
    setImportPreset,
    photoProgress,
    setPhotoProgress,
    importReceipt,
    setImportReceipt,
    dismissImportReceipt,
    commitImportPreview,
    hasImportableRecords,
    markNewPedigreePending,
    setMarkNewPedigreePending,
  ] = useExternalImporterCommit(
    snapshot,
    preview,
    stagedArchives,
    conflictSelections,
    csvColumnMapping,
    archiveOverrides,
    sampleParentChoice,
    onCommitImport,
    props.onImportCommitted,
    onClearExternalOcrPreview,
    setParseError,
    setStagedArchives,
    setCsvColumnMapping,
    setConflictSelections,
    setLikelyMatchChoices,
    setArchiveOverrides,
    setSampleParentChoice,
    setShowImportLifecycleList,
    setShowDiagnostics
  );

  return {
    snapshot,
    activeSpeciesName,
    deviceCapabilityAssessment,
    externalOcrPreview,
    onClearExternalOcrPreview,
    availablePlatformIds,
    onCommitImport,
    onRollbackImportBatch,
    baseId,
    platformImporters,
    fallbackPlatformId,
    selectedPlatformId,
    setSelectedPlatformId,
    fallbackSpecies,
    setFallbackSpecies,
    speciesMenuOpen,
    setSpeciesMenuOpen,
    isFilteringSpecies,
    setIsFilteringSpecies,
    speciesActiveIndex,
    setSpeciesActiveIndex,
    customSpeciesOverrides,
    setCustomSpeciesOverrides,
    conflictSelections,
    setConflictSelections,
    likelyMatchChoices,
    setLikelyMatchChoice,
    expandedConflictIds,
    setExpandedConflictIds,
    archiveOverrides,
    setArchiveOverrides,
    showImportLifecycleList,
    setShowImportLifecycleList,
    stagedArchives,
    setStagedArchives,
    parseError,
    setParseError,
    emptyFilesNotice,
    templateNotice,
    setTemplateNotice,
    csvColumnMapping,
    setCsvColumnMapping,
    csvDateWindowPreset,
    setCsvDateWindowPreset,
    csvDateWindowFromIso,
    setCsvDateWindowFromIso,
    csvDateWindowToIso,
    setCsvDateWindowToIso,
    csvDateWindow,
    createPlaceholdersForUnlinked,
    setCreatePlaceholdersForUnlinked,
    showDiagnostics,
    setShowDiagnostics,
    copiedReport,
    setCopiedReport,
    manualCopyDiagnostic,
    setManualCopyDiagnostic,
    isImporting,
    setIsImporting,
    importAndOptimizePhotos,
    setImportAndOptimizePhotos,
    importPreset,
    setImportPreset,
    photoProgress,
    setPhotoProgress,
    notePhotoFilenames,
    setNotePhotoFilenames,
    fileInputRef,
    speciesComboRef,
    speciesInputRef,
    speciesOptionRefs,
    activePlatformId,
    importer,
    dropdownSpeciesOptions,
    typedSpeciesIsBrandNew,
    speciesDisplayOptions,
    handleStageFiles,
    archivePreview,
    setArchivePreview,
    previewParseError,
    setPreviewParseError,
    isParsingArchive,
    setIsParsingArchive,
    parseRequestSeqRef,
    preview,
    sampleParentChoice,
    setSampleParentChoice,
    effectiveParseError,
    rawStagedPhotoBytes,
    totalContradictingFieldsCount,
    previewDataIntegritySummary,
    updateCustomSpeciesField,
    setFieldChoice,
    setAllChoicesForAnimal,
    setAllChoicesBulk,
    copiedReportTimerRef,
    handleCopyDiagnostic,
    handleDownloadStarterCsvTemplate,
    handleCsvColumnSelectionChange,
    commitImportPreview,
    hasImportableRecords,
    markNewPedigreePending,
    setMarkNewPedigreePending,
    importReceipt,
    dismissImportReceipt,
  };
}
