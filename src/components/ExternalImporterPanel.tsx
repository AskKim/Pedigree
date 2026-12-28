/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Imports records from other apps - including the two-file HerdBoss export - by staging the files before anything is written.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * External Platform Importer & HerdBoss Two-ZIP Staging Panel (`ExternalImporterPanel`).
 *
 * Supports:
 * 1. Multi-ZIP / CSV / JSON staging (e.g. HerdBoss Part 1 + Part 2 archives).
 * 2. Instant-open Default Species Combobox (1-tap dropdown selection of all configured/predefined
 *    species PLUS free-typing for any custom livestock species not in the list).
 * 3. Inline schedule customization whenever non-predefined / custom livestock species are imported.
 * 4. Preexisting animal matching & per-field contradiction resolution (Keep Current vs Use Incoming
 *    vs Combine Notes, plus 1-click bulk actions).
 * 5. Automatic WebP downscaling, EXIF stripping, and thumbnail generation for incoming archive photos.
 */
import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { loadImportBatches, type ImportBatchSummary } from '../domain/importers/importBatchHistory';
import { ExternalImporterHeader } from './external-importer/ExternalImporterHeader';
import { PlatformSpeciesSelector } from './external-importer/PlatformSpeciesSelector';
import { ArchiveStagingSection } from './external-importer/ArchiveStagingSection';
import { ImportPreviewSection } from './external-importer/ImportPreviewSection';
import {
  ImportBatchHistorySection,
  ImportRollbackConfirmDialog,
} from './external-importer/ImportBatchHistorySection';
import { isOwnHerdRosterExportPreview } from './external-importer/ownHerdRosterExport';
import { TransferPacketImportSection } from './external-importer/TransferPacketImportSection';
import type { ExternalImporterPanelProps } from './external-importer/externalImporterTypes';
import { describeImportLeftOutRows, useExternalImporterBindings } from './external-importer/useExternalImporterBindings';

export function ExternalImporterPanel(props: ExternalImporterPanelProps) {
  const bindings = useExternalImporterBindings(props);
  const { onOwnExportChange } = props;
  const { importer, baseId, platformImporters, setSelectedPlatformId, fallbackSpecies, setFallbackSpecies, speciesMenuOpen, setSpeciesMenuOpen, setIsFilteringSpecies, speciesActiveIndex, setSpeciesActiveIndex, setCsvColumnMapping, speciesComboRef, speciesInputRef, speciesOptionRefs, activePlatformId, speciesDisplayOptions, externalOcrPreview, onClearExternalOcrPreview, setConflictSelections, stagedArchives, setStagedArchives, setParseError, emptyFilesNotice, templateNotice, fileInputRef, handleStageFiles, isParsingArchive, preview, effectiveParseError, handleDownloadStarterCsvTemplate, snapshot, deviceCapabilityAssessment, csvColumnMapping, csvDateWindowPreset, setCsvDateWindowPreset, csvDateWindowFromIso, setCsvDateWindowFromIso, csvDateWindowToIso, setCsvDateWindowToIso, csvDateWindow, createPlaceholdersForUnlinked, setCreatePlaceholdersForUnlinked, importAndOptimizePhotos, importPreset, setImportPreset, previewDataIntegritySummary, handleCsvColumnSelectionChange, conflictSelections, likelyMatchChoices, setLikelyMatchChoice, expandedConflictIds, setExpandedConflictIds, archiveOverrides, setArchiveOverrides, showImportLifecycleList, setShowImportLifecycleList, setImportAndOptimizePhotos, photoProgress, notePhotoFilenames, setNotePhotoFilenames, rawStagedPhotoBytes, totalContradictingFieldsCount, updateCustomSpeciesField, setFieldChoice, setAllChoicesForAnimal, setAllChoicesBulk, showDiagnostics, setShowDiagnostics, copiedReport, manualCopyDiagnostic, isImporting, handleCopyDiagnostic, commitImportPreview, hasImportableRecords, markNewPedigreePending, setMarkNewPedigreePending, sampleParentChoice, setSampleParentChoice, importReceipt, dismissImportReceipt, onRollbackImportBatch } = bindings;

  const [recentBatches, setRecentBatches] = useState<ImportBatchSummary[]>(() => loadImportBatches());
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmReceiptUndo, setConfirmReceiptUndo] = useState(false);
  const [pendingHistoryUndoId, setPendingHistoryUndoId] = useState<string | null>(null);
  const [busyBatchId, setBusyBatchId] = useState<string | null>(null);
  const [undoError, setUndoError] = useState<string | null>(null);
  const [undoAnnouncement, setUndoAnnouncement] = useState('');

  useEffect(() => {
    setRecentBatches(loadImportBatches());
    setConfirmReceiptUndo(false);
    setUndoError(null);
  }, [importReceipt?.batchId]);

  const isOwnExport = isOwnHerdRosterExportPreview(preview, csvColumnMapping);
  useEffect(() => {
    onOwnExportChange?.(isOwnExport);
    return () => onOwnExportChange?.(false);
  }, [isOwnExport, onOwnExportChange]);

  const receiptBatch = importReceipt?.batchId
    ? recentBatches.find((item) => item.batchId === importReceipt.batchId) ?? null
    : null;

  const handleConfirmRollback = async (batchId: string) => {
    if (!onRollbackImportBatch || busyBatchId) return;
    setBusyBatchId(batchId);
    setUndoError(null);
    try {
      const result = await onRollbackImportBatch(batchId);
      setRecentBatches(loadImportBatches());
      setConfirmReceiptUndo(false);
      setPendingHistoryUndoId(null);
      if (!result.ok) {
        setUndoError(result.error || 'Could not undo this import.');
        return;
      }
      if (result.removedCount > 0) {
        setUndoAnnouncement(
          `Removed ${result.removedCount} animal${result.removedCount === 1 ? '' : 's'} from import.`
        );
      } else if (result.keptBecauseReferenced.length > 0) {
        setUndoAnnouncement(
          `No animals removed; ${result.keptBecauseReferenced.length} kept safe.`
        );
      } else {
        setUndoAnnouncement('Import already undone.');
      }
    } catch {
      setUndoError('Could not undo this import. Your safety backup copy was left untouched.');
    } finally {
      setBusyBatchId(null);
    }
  };

  return (
    <section
      id="external-platform-importer"
      className="bg-[var(--workspace-surface)] border border-[var(--workspace-sage)]/50 rounded-2xl p-6 space-y-4"
    >
      <div className="sr-only" role="status" aria-live="polite">
        {undoAnnouncement}
      </div>

      <ExternalImporterHeader importer={importer} isOwnExport={isOwnExport} />

      <PlatformSpeciesSelector baseId={baseId} platformImporters={platformImporters} setSelectedPlatformId={setSelectedPlatformId} fallbackSpecies={fallbackSpecies} setFallbackSpecies={setFallbackSpecies} speciesMenuOpen={speciesMenuOpen} setSpeciesMenuOpen={setSpeciesMenuOpen} setIsFilteringSpecies={setIsFilteringSpecies} speciesActiveIndex={speciesActiveIndex} setSpeciesActiveIndex={setSpeciesActiveIndex} setCsvColumnMapping={setCsvColumnMapping} speciesComboRef={speciesComboRef} speciesInputRef={speciesInputRef} speciesOptionRefs={speciesOptionRefs} activePlatformId={activePlatformId} importer={importer} speciesDisplayOptions={speciesDisplayOptions} />

      <ArchiveStagingSection externalOcrPreview={externalOcrPreview} onClearExternalOcrPreview={onClearExternalOcrPreview} platformImporters={platformImporters} setSelectedPlatformId={setSelectedPlatformId} setConflictSelections={setConflictSelections} stagedArchives={stagedArchives} setStagedArchives={setStagedArchives} setParseError={setParseError} emptyFilesNotice={emptyFilesNotice} templateNotice={templateNotice} setCsvColumnMapping={setCsvColumnMapping} csvDateWindowPreset={csvDateWindowPreset} setCsvDateWindowPreset={setCsvDateWindowPreset} csvDateWindowFromIso={csvDateWindowFromIso} setCsvDateWindowFromIso={setCsvDateWindowFromIso} csvDateWindowToIso={csvDateWindowToIso} setCsvDateWindowToIso={setCsvDateWindowToIso} csvDateWindow={csvDateWindow} fileInputRef={fileInputRef} activePlatformId={activePlatformId} importer={importer} handleStageFiles={handleStageFiles} isParsingArchive={isParsingArchive} preview={preview} effectiveParseError={effectiveParseError} handleDownloadStarterCsvTemplate={handleDownloadStarterCsvTemplate} />

      <ImportPreviewSection snapshot={snapshot} deviceCapabilityAssessment={deviceCapabilityAssessment} baseId={baseId} conflictSelections={conflictSelections} likelyMatchChoices={likelyMatchChoices} setLikelyMatchChoice={setLikelyMatchChoice} expandedConflictIds={expandedConflictIds} setExpandedConflictIds={setExpandedConflictIds} archiveOverrides={archiveOverrides} setArchiveOverrides={setArchiveOverrides} showImportLifecycleList={showImportLifecycleList} setShowImportLifecycleList={setShowImportLifecycleList} csvColumnMapping={csvColumnMapping} setCsvColumnMapping={setCsvColumnMapping} createPlaceholdersForUnlinked={createPlaceholdersForUnlinked} setCreatePlaceholdersForUnlinked={setCreatePlaceholdersForUnlinked} showDiagnostics={showDiagnostics} setShowDiagnostics={setShowDiagnostics} copiedReport={copiedReport} manualCopyDiagnostic={manualCopyDiagnostic} isImporting={isImporting} importAndOptimizePhotos={importAndOptimizePhotos} setImportAndOptimizePhotos={setImportAndOptimizePhotos} importPreset={importPreset} setImportPreset={setImportPreset} photoProgress={photoProgress} notePhotoFilenames={notePhotoFilenames} setNotePhotoFilenames={setNotePhotoFilenames} preview={preview} sampleParentChoice={sampleParentChoice} setSampleParentChoice={setSampleParentChoice} rawStagedPhotoBytes={rawStagedPhotoBytes} totalContradictingFieldsCount={totalContradictingFieldsCount} previewDataIntegritySummary={previewDataIntegritySummary} updateCustomSpeciesField={updateCustomSpeciesField} setFieldChoice={setFieldChoice} setAllChoicesForAnimal={setAllChoicesForAnimal} setAllChoicesBulk={setAllChoicesBulk} handleCopyDiagnostic={handleCopyDiagnostic} handleCsvColumnSelectionChange={handleCsvColumnSelectionChange} commitImportPreview={commitImportPreview} hasImportableRecords={hasImportableRecords} markNewPedigreePending={markNewPedigreePending} setMarkNewPedigreePending={setMarkNewPedigreePending} />

      <TransferPacketImportSection
        snapshot={snapshot}
        activeSpeciesName={props.activeSpeciesName}
        onCommitImport={props.onCommitImport}
        onImportCommitted={props.onImportCommitted}
      />

      {undoError && (
        <p role="alert" className="p-3 rounded-xl border border-[var(--workspace-terracotta)] bg-[var(--workspace-terracotta-tint)] text-sm font-medium text-[var(--workspace-terracotta)]">
          {undoError}
        </p>
      )}

      {importReceipt && (
        <div
          role="status"
          aria-live="polite"
          aria-label="Import receipt"
          className="p-4 rounded-xl bg-[var(--workspace-sage-tint)] border border-[var(--workspace-sage)] text-base space-y-2"
        >
          <div className="font-semibold text-[var(--workspace-ink)]">
            Import receipt — {importReceipt.platformName}
          </div>
          <p className="text-[var(--workspace-ink)]">
            Came in: {importReceipt.rowsRead} animal row{importReceipt.rowsRead === 1 ? '' : 's'}
            {' '}from a {importReceipt.fileRows}-row file.
          </p>
          <p className="text-[var(--workspace-ink)]">
            Already in your herd: {importReceipt.rowsMatched} matched existing animal
            {importReceipt.rowsMatched === 1 ? '' : 's'}.
          </p>
          <p className="text-[var(--workspace-ink)]">
            {importReceipt.rowsAdded === 1 ? 'New animal added' : 'New animals added'}:{' '}
            {importReceipt.rowsAdded}.
          </p>
          {importReceipt.rowsRepeated > 0 && (
            <p className="text-[var(--workspace-muted)]">
              {`Repeat ${importReceipt.rowsRepeated === 1 ? 'row' : 'rows'} joined to an animal: ${importReceipt.rowsRepeated}.`}
            </p>
          )}
          <p className="text-[var(--workspace-muted)]">
            {describeImportLeftOutRows(
              importReceipt.rowsSkipped,
              importReceipt.rowsLeftOutByDateWindow
            )}
          </p>
          {importReceipt.rowsRefused > 0 && (
            <p className="text-[var(--workspace-muted)]">
              {`Not imported: ${importReceipt.rowsRefused} ${importReceipt.rowsRefused === 1 ? 'row' : 'rows'} — not in the ${importReceipt.fileRows}-row file total above (named in the preview warning${importReceipt.rowsRefused === 1 ? '' : 's'}).`}
            </p>
          )}
          {importReceipt.sampleRemovedNote && (
            <p className="text-[var(--workspace-muted)]">{importReceipt.sampleRemovedNote}</p>
          )}
          {importReceipt.ownHerdCsv && (
            <p className="text-[var(--workspace-muted)]">
              A CSV file does not carry photos, breedings, the care journal or tasks — use a .JSON or .ZIP backup to bring those too.
            </p>
          )}
          {receiptBatch?.undoneAt && (
            <p className="text-sm font-medium text-[var(--workspace-muted)]">
              Status: Undone.
            </p>
          )}
          {confirmReceiptUndo && receiptBatch && !receiptBatch.undoneAt && (
            <ImportRollbackConfirmDialog
              batch={receiptBatch}
              snapshot={snapshot}
              busy={busyBatchId === receiptBatch.batchId}
              onCancel={() => setConfirmReceiptUndo(false)}
              onConfirm={(id) => { void handleConfirmRollback(id); }}
            />
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {importReceipt.rowsAdded > 0 &&
              receiptBatch &&
              !receiptBatch.undoneAt &&
              onRollbackImportBatch &&
              !confirmReceiptUndo && (
                <button
                  type="button"
                  disabled={busyBatchId !== null}
                  onClick={() => {
                    setPendingHistoryUndoId(null);
                    setUndoError(null);
                    setConfirmReceiptUndo(true);
                  }}
                  className="min-h-11 min-w-11 px-3 py-1.5 rounded-lg border border-[var(--workspace-terracotta)] bg-[var(--workspace-surface)] text-base font-medium text-[var(--workspace-terracotta)] hover:bg-[var(--workspace-terracotta-tint)] inline-flex items-center gap-1.5 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] focus-visible:ring-offset-1"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Undo This Import</span>
                </button>
              )}
            <button
              type="button"
              onClick={dismissImportReceipt}
              className="min-h-11 min-w-11 px-3 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-base font-medium hover:bg-[var(--workspace-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] focus-visible:ring-offset-1"
            >
              Close receipt
            </button>
          </div>
        </div>
      )}

      <ImportBatchHistorySection
        batches={recentBatches}
        snapshot={snapshot}
        isOpen={historyOpen}
        onToggleOpen={() =>
          setHistoryOpen((prev) => {
            const next = !prev;
            if (next) setRecentBatches(loadImportBatches());
            return next;
          })
        }
        pendingBatchId={pendingHistoryUndoId}
        busyBatchId={busyBatchId}
        onRequestUndo={(id) => {
          setConfirmReceiptUndo(false);
          setUndoError(null);
          setPendingHistoryUndoId(id);
        }}
        onCancelUndo={() => setPendingHistoryUndoId(null)}
        onConfirmUndo={(id) => { void handleConfirmRollback(id); }}
        canRollback={Boolean(onRollbackImportBatch)}
      />
    </section>
  );
}
