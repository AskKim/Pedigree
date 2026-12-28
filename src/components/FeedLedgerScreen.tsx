/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Tracks feed stock and lot numbers, reads a tag number from a photo, and clears out expired lots as a biosecurity step.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Feed Inventory Ledger, Pre-Compression Tag Lot-Number OCR & Biosecurity Auto-Purge
 * (`src/components/FeedLedgerScreen.tsx`).
 *
 * Features:
 * - Strictly species-isolated Feed Batch purchases & Intake Allocations linked to
 *   Cages/Pens, Active Litters, Animals, or General Facility.
 * - Pre-compression client-side OCR (`captureFeedTagWithPreCompressionOcr`) on feed tag
 *   photos to index mill lot numbers, mill codes, net weights, crude protein %, and brands,
 *   with clickable candidate chips and full manual override for faded mill stamps.
 * - Biosecurity Auto-Purge policy (30 / 60 / 90 days or Manual Only) that reclaims heavy
 *   tag photo storage once a lot number is indexed while preserving all lot metadata.
 * - Offline Manufacturer Emergency Directory & Lot Traceability lookup across pens/litters.
 */

import { FeedLedgerHeader } from './feed-ledger/FeedLedgerHeader';
import { FeedLedgerInventoryTab } from './feed-ledger/FeedLedgerInventoryTab';
import { FeedLedgerAllocationsTab } from './feed-ledger/FeedLedgerAllocationsTab';
import { FeedLedgerBiosecurityTab } from './feed-ledger/FeedLedgerBiosecurityTab';
import { FeedLedgerBatchModal } from './feed-ledger/FeedLedgerBatchModal';
import { FeedLedgerTagPhotoLightbox } from './feed-ledger/FeedLedgerTagPhotoLightbox';
import { FeedRecallExposureModal } from './feed-ledger/FeedRecallExposureModal';
import { useFeedLedgerBindings } from './feed-ledger/useFeedLedgerBindings';
import type { FeedLedgerScreenProps } from './feed-ledger/feedLedgerTypes';

/**
 * PART 1 — FOR HUMANS: the feed inventory and lot ledger is now a composition shell; the header,
 * the inventory, allocations and biosecurity tabs, the batch editor modal and the tag-photo
 * lightbox live in `src/components/feed-ledger/`.
 * PART 2 — FOR AI / DEVELOPERS: `useFeedLedgerBindings` holds every hook, handler, lock, probe
 * and reset gate, and each panel takes a `Pick<FeedLedgerBindings, …>` slice, so this file owns
 * no markup and no behavior of its own.
 */
export function FeedLedgerScreen(props: FeedLedgerScreenProps) {
  const bindings = useFeedLedgerBindings(props);

  return (
    <div className="space-y-6">
      <FeedLedgerHeader
        activeTab={bindings.activeTab}
        feedAllocations={bindings.feedAllocations}
        feedBatches={bindings.feedBatches}
        downloadFeedLedgerCsv={bindings.downloadFeedLedgerCsv}
        onBackToHub={bindings.onBackToHub}
        openNewBatchModal={bindings.openNewBatchModal}
        setActiveTab={bindings.setActiveTab}
        setLotTraceQuery={bindings.setLotTraceQuery}
        settings={bindings.settings}
        speciesProfile={bindings.speciesProfile}
        stockSummaryText={bindings.stockSummaryText}
        summary={bindings.summary}
      />
      <FeedLedgerInventoryTab
        activeTab={bindings.activeTab}
        allocationCountByBatchId={bindings.allocationCountByBatchId}
        batchFilter={bindings.batchFilter}
        batchSearch={bindings.batchSearch}
        confirmDeleteBatchId={bindings.confirmDeleteBatchId}
        feedBatches={bindings.feedBatches}
        filteredBatches={bindings.filteredBatches}
        handleSaveRecallFlag={bindings.handleSaveRecallFlag}
        onDeleteFeedBatch={bindings.onDeleteFeedBatch}
        openEditBatchModal={bindings.openEditBatchModal}
        openNewBatchModal={bindings.openNewBatchModal}
        recallEditBatchId={bindings.recallEditBatchId}
        recallNoteDraft={bindings.recallNoteDraft}
        rowActionLock={bindings.rowActionLock}
        setActiveTab={bindings.setActiveTab}
        setAllocBatchId={bindings.setAllocBatchId}
        setAllocUnit={bindings.setAllocUnit}
        setBatchFilter={bindings.setBatchFilter}
        setBatchSearch={bindings.setBatchSearch}
        setConfirmDeleteBatchId={bindings.setConfirmDeleteBatchId}
        setExposureModalBatch={bindings.setExposureModalBatch}
        setLightboxBatch={bindings.setLightboxBatch}
        setRecallEditBatchId={bindings.setRecallEditBatchId}
        setRecallNoteDraft={bindings.setRecallNoteDraft}
        settings={bindings.settings}
        speciesProfile={bindings.speciesProfile}
      />
      <FeedLedgerAllocationsTab
        activeAnimals={bindings.activeAnimals}
        activeData={bindings.activeData}
        activeTab={bindings.activeTab}
        allocBatchId={bindings.allocBatchId}
        allocCustomLabel={bindings.allocCustomLabel}
        allocDateIso={bindings.allocDateIso}
        allocFeedback={bindings.allocFeedback}
        allocNotes={bindings.allocNotes}
        allocQty={bindings.allocQty}
        allocSubmitLock={bindings.allocSubmitLock}
        allocTargetId={bindings.allocTargetId}
        allocTargetType={bindings.allocTargetType}
        allocUnit={bindings.allocUnit}
        batchById={bindings.batchById}
        breedings={bindings.breedings}
        cages={bindings.cages}
        confirmDeleteAllocId={bindings.confirmDeleteAllocId}
        feedAllocations={bindings.feedAllocations}
        feedBatches={bindings.feedBatches}
        handleSubmitAllocation={bindings.handleSubmitAllocation}
        onDeleteFeedAllocation={bindings.onDeleteFeedAllocation}
        onOpenAnimal={bindings.onOpenAnimal}
        openNewBatchModal={bindings.openNewBatchModal}
        rowActionLock={bindings.rowActionLock}
        setAllocBatchId={bindings.setAllocBatchId}
        setAllocCustomLabel={bindings.setAllocCustomLabel}
        setAllocDateIso={bindings.setAllocDateIso}
        setAllocNotes={bindings.setAllocNotes}
        setAllocQty={bindings.setAllocQty}
        setAllocTargetId={bindings.setAllocTargetId}
        setAllocTargetType={bindings.setAllocTargetType}
        setAllocUnit={bindings.setAllocUnit}
        setConfirmDeleteAllocId={bindings.setConfirmDeleteAllocId}
        setSyncLinkedCageFeed={bindings.setSyncLinkedCageFeed}
        speciesProfile={bindings.speciesProfile}
        syncLinkedCageFeed={bindings.syncLinkedCageFeed}
      />
      <FeedLedgerBiosecurityTab
        activeData={bindings.activeData}
        activeTab={bindings.activeTab}
        copiedPhoneId={bindings.copiedPhoneId}
        dirCategory={bindings.dirCategory}
        dirSearch={bindings.dirSearch}
        dirSpeciesOnly={bindings.dirSpeciesOnly}
        directoryMatches={bindings.directoryMatches}
        distinctIndexedLots={bindings.distinctIndexedLots}
        handleCopyPhone={bindings.handleCopyPhone}
        lotTraceQuery={bindings.lotTraceQuery}
        lotTraces={bindings.lotTraces}
        onOpenAnimal={bindings.onOpenAnimal}
        onRunBiosecurityPurge={bindings.onRunBiosecurityPurge}
        onUpdateSettings={bindings.onUpdateSettings}
        purgeSubmitLock={bindings.purgeSubmitLock}
        purgeWindowDays={bindings.purgeWindowDays}
        setDirCategory={bindings.setDirCategory}
        setDirSearch={bindings.setDirSearch}
        setDirSpeciesOnly={bindings.setDirSpeciesOnly}
        setLotTraceQuery={bindings.setLotTraceQuery}
        speciesProfile={bindings.speciesProfile}
        summary={bindings.summary}
      />
      <FeedLedgerBatchModal
        batchBrandInputRef={bindings.batchBrandInputRef}
        batchDialogRef={bindings.batchDialogRef}
        batchDraft={bindings.batchDraft}
        batchModalOpen={bindings.batchModalOpen}
        batchSubmitLock={bindings.batchSubmitLock}
        fileInputRef={bindings.fileInputRef}
        handleSubmitBatch={bindings.handleSubmitBatch}
        handleTagPhotoSelected={bindings.handleTagPhotoSelected}
        matchedManufacturerHint={bindings.matchedManufacturerHint}
        modalError={bindings.modalError}
        ocrProgress={bindings.ocrProgress}
        ocrResult={bindings.ocrResult}
        setBatchDraft={bindings.setBatchDraft}
        setBatchModalOpen={bindings.setBatchModalOpen}
        setShowRawOcrText={bindings.setShowRawOcrText}
        settings={bindings.settings}
        showRawOcrText={bindings.showRawOcrText}
        updateBagMath={bindings.updateBagMath}
      />
      <FeedLedgerTagPhotoLightbox
        hydratedLightboxTagPhoto={bindings.hydratedLightboxTagPhoto}
        lightboxBatch={bindings.lightboxBatch}
        lightboxDialogRef={bindings.lightboxDialogRef}
        setLightboxBatch={bindings.setLightboxBatch}
      />
      {bindings.exposureModalBatch && (
        <FeedRecallExposureModal
          key={bindings.exposureModalBatch.id}
          batch={bindings.exposureModalBatch}
          allocations={bindings.feedAllocations}
          cages={bindings.cages}
          breedings={bindings.breedings}
          animals={bindings.activeData.animals}
          onClose={() => bindings.setExposureModalBatch(null)}
        />
      )}
    </div>
  );
}
