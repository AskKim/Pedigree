/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Commit, photo-optimisation and receipt state for the external importer.
 * PART 2 — FOR AI / DEVELOPERS: Extracted module; see parent panel/hook for wiring.
 */

import { useEffect, useState } from 'react';
import {
  getImageOptimizerPort,
  type BatchImportPhotoProgress,
} from '../../app/ports/imageOptimizer';
import type { AnimalPhoto, WorkspaceSnapshot } from '../../domain/models';
import type {
  CsvColumnMappingSelection,
  PlatformImportApplySummary,
  PlatformImportPreview,
  RawArchiveInput,
  SampleParentImportChoice,
} from '../../domain/importers/importerTypes';
import type { ConflictSelectionMap } from '../../domain/importers/conflictResolver';
import type { ImageOptimizationPresetId } from '../../domain/imageOptimizationSpec';
import {
  isOwnHerdRosterExportPreview,
  OWN_HERD_CSV_PLATFORM_NAME,
} from './ownHerdRosterExport';
import {
  countImportFileRows,
  countImportRowsRead,
  countSkippedImportRows,
  describeExternalImportFailure,
  type ExternalImportReceipt,
} from './externalImporterMessages';

export function useExternalImporterCommit(
  snapshot: WorkspaceSnapshot,
  preview: PlatformImportPreview | null,
  stagedArchives: RawArchiveInput[],
  conflictSelections: ConflictSelectionMap,
  csvColumnMapping: Record<string, CsvColumnMappingSelection>,
  archiveOverrides: Record<string, boolean>,
  sampleParentChoice: SampleParentImportChoice,
  onCommitImport: (
    preview: PlatformImportPreview,
    optimizedPhotos: AnimalPhoto[],
    conflictSelections: ConflictSelectionMap
  ) => Promise<PlatformImportApplySummary | void>,
  onImportCommitted: ((summary: PlatformImportApplySummary | null) => void) | undefined,
  onClearExternalOcrPreview: (() => void) | undefined,
  setParseError: (message: string | null) => void,
  setStagedArchives: (value: RawArchiveInput[]) => void,
  setCsvColumnMapping: (value: Record<string, CsvColumnMappingSelection>) => void,
  setConflictSelections: (value: ConflictSelectionMap) => void,
  setLikelyMatchChoices: (value: Record<string, never>) => void,
  setArchiveOverrides: (value: Record<string, boolean>) => void,
  setSampleParentChoice: (value: SampleParentImportChoice) => void,
  setShowImportLifecycleList: (value: boolean) => void,
  setShowDiagnostics: (value: boolean) => void
) {
  const [importReceipt, setImportReceipt] = useState<ExternalImportReceipt | null>(null);
  const dismissImportReceipt = () => setImportReceipt(null);
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [importAndOptimizePhotos, setImportAndOptimizePhotos] = useState<boolean>(true);
  const [markNewPedigreePending, setMarkNewPedigreePending] = useState<boolean>(false);
  const [importPreset, setImportPreset] = useState<ImageOptimizationPresetId>(
    snapshot.settings.imageOptimizationPreset || 'balanced'
  );
  const [photoProgress, setPhotoProgress] = useState<BatchImportPhotoProgress | null>(null);

  useEffect(() => {
    if (snapshot.settings.imageOptimizationPreset) {
      setImportPreset(snapshot.settings.imageOptimizationPreset);
    }
  }, [snapshot.settings.imageOptimizationPreset]);

  const commitImportPreview = async () => {
    if (!preview || isImporting) return;
    setIsImporting(true);
    setParseError(null);
    // The Windows shell updater waits for a running import; it reads this marker from the DOM.
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.pedigreeImporting = '1';
    }
    try {
      let optimizedPhotos: AnimalPhoto[] = [];
      if (importAndOptimizePhotos && preview.stagedPhotos.length > 0) {
        setPhotoProgress({
          completed: 0,
          total: preview.stagedPhotos.length,
          savedBytesSoFar: 0,
        });
        const batchResult = await getImageOptimizerPort().optimizeStagedImporterPhotos(
          preview.stagedPhotos,
          importPreset,
          (prog) => setPhotoProgress(prog)
        );
        optimizedPhotos = batchResult.photos;
      }

      const ownHerdExport = isOwnHerdRosterExportPreview(preview, csvColumnMapping);
      const commitPlatformName = ownHerdExport ? OWN_HERD_CSV_PLATFORM_NAME : preview.platformName;
      const hasArchiveOverrides = Object.keys(archiveOverrides).length > 0;
      const previewToCommit: PlatformImportPreview =
        ownHerdExport || hasArchiveOverrides || preview.sampleParentImpact || markNewPedigreePending
          ? {
              ...preview,
              sampleParentChoice,
              ...(ownHerdExport ? { platformName: OWN_HERD_CSV_PLATFORM_NAME } : {}),
              ...(markNewPedigreePending ? { markNewAnimalsPedigreePending: true } : {}),
              ...(hasArchiveOverrides
                ? {
                    animals: preview.animals.map((a) =>
                      a.id in archiveOverrides ? { ...a, archived: archiveOverrides[a.id] } : a
                    ),
                  }
                : {}),
            }
          : preview;

      const summary = await onCommitImport(previewToCommit, optimizedPhotos, conflictSelections);
      const applied = summary ?? null;
      setImportReceipt({
        platformName: applied?.platformName?.trim() || commitPlatformName,
        fileRows: countImportFileRows(preview),
        rowsRead: countImportRowsRead(preview),
        rowsRefused: preview.diagnostics.reduce(
          (total, table) => total + (table.refusedRowCount ?? 0),
          0
        ),
        rowsAdded:
          applied?.animalCount ??
          Math.max(0, preview.animals.length - preview.matchedExistingAnimalsCount),
        rowsMatched: preview.matchedExistingAnimalsCount,
        rowsRepeated:
          preview.duplicateRowsDropped ??
          Math.max(0, countImportRowsRead(preview) - preview.animals.length),
        rowsSkipped: countSkippedImportRows(preview),
        rowsLeftOutByDateWindow: preview.csvDateWindowLeftOutCount ?? 0,
        sampleRemovedNote: applied?.sampleRemovedNote?.trim() ?? '',
        ownHerdCsv: ownHerdExport,
        ...(applied?.batchId ? { batchId: applied.batchId } : {}),
      });
      setStagedArchives([]);
      setCsvColumnMapping({});
      setConflictSelections({});
      setLikelyMatchChoices({});
      setArchiveOverrides({});
      setSampleParentChoice('keep-mine');
      setMarkNewPedigreePending(false);
      setShowImportLifecycleList(false);
      setShowDiagnostics(false);
      onClearExternalOcrPreview?.();
      onImportCommitted?.(summary ?? null);
    } catch (err: unknown) {
      // The commit bar and preview error line surface the failed import; the lock is released in finally.
      setParseError(
        describeExternalImportFailure('commit', stagedArchives[0]?.fileName ?? '', err)
      );
    } finally {
      if (typeof document !== 'undefined') {
        delete document.documentElement.dataset.pedigreeImporting;
      }
      setPhotoProgress(null);
      setIsImporting(false);
    }
  };

  const hasImportableRecords = Boolean(
    preview &&
      (preview.animals.length > 0 ||
        preview.stagedPhotos.length > 0 ||
        preview.breedings.length > 0 ||
        preview.careLogs.length > 0 ||
        preview.cages.length > 0 ||
        preview.tasks.length > 0)
  );

  return [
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
  ] as const;
}
