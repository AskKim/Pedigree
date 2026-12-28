/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The inventory tab: search box, filter chips, feed batch cards with mill lot rows, stock progress, tag-photo lifecycle status, the inline recall editor and the card actions.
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

import {
  isFeedBatchLowStock,
} from '../../domain/feedInventory';
import {
  formatByteSizePure,
} from '../../domain/imageOptimizationSpec';
import {
  formatCurrencyCents,
  formatReadableDate,
  localDayIso,
} from '../../domain/models';
import {
  AlertTriangle,
  Edit3,
  Flag,
  Package,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

import type { FeedLedgerBindings } from './useFeedLedgerBindings';
import { ConfirmDeletePrompt } from '../ConfirmDeletePrompt';
import { SampleDataModuleNote } from '../SampleDataModuleNote';

type FeedLedgerInventoryTabProps = Pick<
  FeedLedgerBindings,
  | 'activeTab'
  | 'allocationCountByBatchId'
  | 'batchFilter'
  | 'batchSearch'
  | 'confirmDeleteBatchId'
  | 'feedBatches'
  | 'filteredBatches'
  | 'handleSaveRecallFlag'
  | 'onDeleteFeedBatch'
  | 'openEditBatchModal'
  | 'openNewBatchModal'
  | 'recallEditBatchId'
  | 'recallNoteDraft'
  | 'rowActionLock'
  | 'setActiveTab'
  | 'setAllocBatchId'
  | 'setAllocUnit'
  | 'setBatchFilter'
  | 'setBatchSearch'
  | 'setConfirmDeleteBatchId'
  | 'setExposureModalBatch'
  | 'setLightboxBatch'
  | 'setRecallEditBatchId'
  | 'setRecallNoteDraft'
  | 'settings'
  | 'speciesProfile'
>;

/**
 * PART 1 — FOR HUMANS: the inventory tab: search box, filter chips, feed batch cards with mill lot rows, stock progress, tag-photo lifecycle status, the inline recall editor and the card actions.
 * PART 2 — FOR AI / DEVELOPERS: extracted verbatim from `FeedLedgerScreen.tsx`; it reads the
 * bindings the screen's hook returns, takes a `Pick<FeedLedgerBindings, …>` slice and keeps no
 * state, handler or effect of its own.
 */
export function FeedLedgerInventoryTab({
  activeTab,
  allocationCountByBatchId,
  batchFilter,
  batchSearch,
  confirmDeleteBatchId,
  feedBatches,
  filteredBatches,
  handleSaveRecallFlag,
  onDeleteFeedBatch,
  openEditBatchModal,
  openNewBatchModal,
  recallEditBatchId,
  recallNoteDraft,
  rowActionLock,
  setActiveTab,
  setAllocBatchId,
  setAllocUnit,
  setBatchFilter,
  setBatchSearch,
  setConfirmDeleteBatchId,
  setExposureModalBatch,
  setLightboxBatch,
  setRecallEditBatchId,
  setRecallNoteDraft,
  settings,
  speciesProfile,
}: FeedLedgerInventoryTabProps) {
  return (
    <>

      {/* TAB 1: INVENTORY & PURCHASES */}
      {activeTab === 'inventory' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-0 sm:min-w-[220px] max-w-md">
              <Search
                className="w-4 h-4 text-[var(--workspace-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search feed batches by brand, product, lot number, or supplier"
                value={batchSearch}
                onChange={(e) => setBatchSearch(e.target.value)}
                placeholder="Search brand, lot #, mill code, or supplier..."
                className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-xs sm:text-sm"
              />
            </div>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter feed batches">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'active', label: 'In Stock' },
                  { id: 'low_stock', label: 'Low Stock' },
                  { id: 'recalled', label: 'Recall Flagged' },
                  { id: 'has_photo', label: 'Tag Photo Kept' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={batchFilter === f.id}
                  onClick={() => setBatchFilter(f.id)}
                  className={`min-h-[44px] min-w-[44px] px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                    batchFilter === f.id
                      ? 'bg-[var(--workspace-sage)] border-[var(--workspace-sage)] text-[var(--workspace-on-sage)] font-semibold'
                      : 'bg-[var(--workspace-surface)] border-[var(--workspace-border)] text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredBatches.length === 0 ? (
            <div className="bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl p-8 text-center space-y-3">
              <Package className="w-8 h-8 text-[var(--workspace-sage)] mx-auto" aria-hidden="true" />
              <div className="space-y-1">
                <h2 className="font-display text-lg font-semibold">
                  {feedBatches.length === 0
                    ? `No ${speciesProfile.name} feed batches logged yet`
                    : 'No feed batches match your filter'}
                </h2>
                <p className="text-xs text-[var(--workspace-muted)] max-w-md mx-auto">
                  Snap a photo of the sewn feed tag or receipt to auto-scan the mill lot number
                  before compression, or type purchase details manually.
                </p>
                {feedBatches.length === 0 ? <SampleDataModuleNote /> : null}
              </div>
              {feedBatches.length === 0 && (
                <button
                  type="button"
                  onClick={openNewBatchModal}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Add First Feed Batch
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredBatches.map((batch) => {
                const lowStock = isFeedBatchLowStock(batch);
                const hasPhoto = Boolean(batch.tagPhotoDataUrl || batch.tagPhotoThumbnailDataUrl);
                const allocCount = allocationCountByBatchId.get(batch.id) || 0;
                const pctRemaining =
                  batch.totalQuantity > 0
                    ? Math.max(0, Math.min(100, Math.round((batch.remainingQuantity / batch.totalQuantity) * 100)))
                    : 0;
                const isConfirmDelete = confirmDeleteBatchId === batch.id;
                const isEditingRecall = recallEditBatchId === batch.id;

                return (
                  <article
                    key={batch.id}
                    className={`bg-[var(--workspace-surface)] border rounded-2xl p-4 sm:p-5 space-y-3 ${
                      batch.recallFlagged
                        ? 'border-[var(--workspace-danger)]'
                        : lowStock && batch.remainingQuantity > 0
                          ? 'border-[var(--workspace-terracotta)]'
                          : 'border-[var(--workspace-border)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-display text-base sm:text-lg font-semibold text-[var(--workspace-ink)]">
                            {[batch.brand, batch.productName].filter(Boolean).join(' · ') || 'Feed Batch'}
                          </h2>
                          {batch.recallFlagged && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--workspace-danger)] text-white text-[10.5px] font-semibold">
                              <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                              RECALLED
                            </span>
                          )}
                          {lowStock && (
                            <span className="px-2 py-0.5 rounded-md bg-[var(--workspace-terracotta-tint)] text-[var(--workspace-terracotta)] border border-[var(--workspace-terracotta)]/40 text-[10.5px] font-semibold">
                              {batch.remainingQuantity <= 0 ? 'Depleted' : 'Low Stock'}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--workspace-muted)]">
                          <span>Purchased {formatReadableDate(batch.purchaseDateIso)}</span>
                          {batch.supplierName && <span>From {batch.supplierName}</span>}
                          {typeof batch.proteinPercent === 'number' && batch.proteinPercent > 0 && (
                            <span className="font-mono tabular-nums">
                              {batch.proteinPercent}% Protein
                            </span>
                          )}
                          {typeof batch.totalCostCents === 'number' && batch.totalCostCents > 0 && (
                            <span className="font-mono tabular-nums text-[var(--workspace-ink)]">
                              {formatCurrencyCents(batch.totalCostCents, settings.currencyCode || 'USD')}
                            </span>
                          )}
                        </div>
                      </div>

                      {hasPhoto && (
                        <button
                          type="button"
                          onClick={() => setLightboxBatch(batch)}
                          title="Inspect feed tag photo"
                          aria-label={`Inspect feed tag photo for ${batch.brand || batch.productName}`}
                          className="w-14 h-14 rounded-xl overflow-hidden border border-[var(--workspace-border)] hover:border-[var(--workspace-sage)] shrink-0 bg-[var(--workspace-canvas)]"
                        >
                          <img
                            src={batch.tagPhotoThumbnailDataUrl || batch.tagPhotoDataUrl}
                            alt={`Feed tag ${batch.lotNumber || batch.productName}`}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover"
                          />
                        </button>
                      )}
                    </div>

                    {/* Mill Lot & Code Row */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] px-3 py-2 text-xs">
                      <div>
                        <div className="text-base text-[var(--workspace-muted)]">Mill Lot #</div>
                        <div className="font-mono font-semibold text-[var(--workspace-ink)] truncate">
                          {batch.lotNumber || 'Not indexed'}
                        </div>
                      </div>
                      <div>
                        <div className="text-base text-[var(--workspace-muted)]">Mill / Plant</div>
                        <div className="font-mono text-[var(--workspace-ink)] truncate">
                          {batch.millCode || '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-base text-[var(--workspace-muted)]">Mfr Date</div>
                        <div className="font-mono text-[var(--workspace-ink)]">
                          {batch.manufactureDateIso ? formatReadableDate(batch.manufactureDateIso) : '—'}
                        </div>
                      </div>
                    </div>

                    {/* Stock Progress */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono tabular-nums font-semibold text-[var(--workspace-ink)]">
                          {batch.remainingQuantity} / {batch.totalQuantity} {batch.bagWeightUnit} left
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-[var(--workspace-muted)]">
                          {batch.bagCount} × {batch.bagWeightValue} {batch.bagWeightUnit} ·{' '}
                          {allocCount} allocation{allocCount === 1 ? '' : 's'}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${pctRemaining}%`,
                            backgroundColor: batch.recallFlagged
                              ? 'var(--workspace-danger)'
                              : lowStock
                                ? 'var(--workspace-terracotta)'
                                : 'var(--workspace-sage)',
                          }}
                        />
                      </div>
                    </div>

                    {/* Tag Photo Lifecycle Status */}
                    {!hasPhoto && batch.tagPhotoPurgedAtIso && (
                      <div className="rounded-lg bg-[var(--workspace-sage-tint)]/60 border border-[var(--workspace-sage)]/40 px-2.5 py-1.5 text-[11px] text-[var(--workspace-ink)] flex items-center gap-1.5">
                        <ShieldCheck
                          className="w-3.5 h-3.5 text-[var(--workspace-sage)] shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          Tag photo biosecurity-purged on{' '}
                          {formatReadableDate(localDayIso(batch.tagPhotoPurgedAtIso))} · Lot
                          indexed · Reclaimed{' '}
                          <span className="font-mono tabular-nums font-semibold">
                            {formatByteSizePure(batch.tagPhotoBytesReclaimed || 0)}
                          </span>
                        </span>
                      </div>
                    )}

                    {batch.recallFlagged && batch.recallNote && (
                      <div className="rounded-lg bg-[var(--workspace-terracotta-tint)] border border-[var(--workspace-danger)]/40 px-2.5 py-1.5 text-xs text-[var(--workspace-ink)]">
                        <strong>Watch Note:</strong> {batch.recallNote}
                      </div>
                    )}

                    {batch.notes && (
                      <p className="text-xs text-[var(--workspace-muted)] line-clamp-2">{batch.notes}</p>
                    )}

                    {/* Inline Recall Editor */}
                    {isEditingRecall && (
                      <div className="rounded-xl border border-[var(--workspace-danger)] bg-[var(--workspace-canvas)] p-3 space-y-2">
                        <label className="block space-y-1">
                          <span className="text-xs font-semibold text-[var(--workspace-ink)]">
                            Biosecurity / Recall Flag Reason
                          </span>
                          <input
                            type="text"
                            value={recallNoteDraft}
                            onChange={(e) => setRecallNoteDraft(e.target.value)}
                            placeholder="e.g. Mold odor, feed refusal, or manufacturer recall notice"
                            className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-xs"
                          />
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={rowActionLock.isKeyLocked(`recall:${batch.id}`)}
                            onClick={() =>
                              void handleSaveRecallFlag(batch, true, recallNoteDraft)
                            }
                            className="min-h-[44px] px-3 py-1.5 rounded-lg bg-[var(--workspace-danger)] text-white text-xs font-semibold disabled:opacity-50"
                          >
                            Confirm Recall Flag
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRecallEditBatchId(null);
                              setRecallNoteDraft('');
                            }}
                            className="min-h-[44px] px-3 py-1.5 rounded-lg border border-[var(--workspace-border)] text-xs font-medium"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Card Actions */}
                    <div className="pt-2 border-t border-[var(--workspace-border)] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setAllocBatchId(batch.id);
                            setAllocUnit(batch.bagWeightUnit || 'lbs');
                            setActiveTab('allocations');
                          }}
                          className="min-h-[44px] px-3 py-1.5 rounded-lg bg-[var(--workspace-sage-tint)] border border-[var(--workspace-sage)]/50 text-xs font-semibold text-[var(--workspace-ink)] hover:opacity-90"
                        >
                          Log Intake
                        </button>
                        {batch.recallFlagged ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setExposureModalBatch(batch)}
                              className="min-h-11 px-3 py-1.5 rounded-lg border border-[var(--workspace-danger)] bg-[var(--workspace-terracotta-tint)] text-xs font-semibold text-[var(--workspace-danger)] hover:opacity-90 inline-flex items-center gap-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                              View Impact List
                            </button>
                            <button
                              type="button"
                              disabled={rowActionLock.isKeyLocked(`recall:${batch.id}`)}
                              onClick={() => void handleSaveRecallFlag(batch, false, '')}
                              className="min-h-11 px-3 py-1.5 rounded-lg border border-[var(--workspace-border)] text-xs font-medium hover:bg-[var(--workspace-subtle)] disabled:opacity-50"
                            >
                              Clear Recall Flag
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setRecallEditBatchId(batch.id);
                              setRecallNoteDraft(batch.recallNote || '');
                            }}
                            className="min-h-[44px] px-2.5 py-1.5 rounded-lg border border-[var(--workspace-border)] text-xs font-medium text-[var(--workspace-muted)] hover:text-[var(--workspace-danger)] inline-flex items-center gap-1"
                          >
                            <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                            Flag Recall
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditBatchModal(batch)}
                          aria-label={`Edit feed batch ${batch.brand || batch.productName}`}
                          className="min-h-[44px] px-2.5 py-1.5 rounded-lg border border-[var(--workspace-border)] hover:bg-[var(--workspace-subtle)] text-xs font-medium inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          Edit
                        </button>

                        {!isConfirmDelete ? (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteBatchId(batch.id)}
                            aria-label={`Delete feed batch ${batch.brand || batch.productName}`}
                            className="min-h-[44px] px-2.5 py-1.5 rounded-lg border border-[var(--workspace-border)] hover:border-[var(--workspace-danger)] hover:text-[var(--workspace-danger)] text-xs font-medium inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Delete
                          </button>
                        ) : (
                          <ConfirmDeletePrompt
                            message={`Delete the feed batch “${[batch.brand, batch.productName].filter(Boolean).join(' · ') || 'Feed Batch'}”${batch.lotNumber ? ` (Lot ${batch.lotNumber})` : ''}? This cannot be undone.`}
                            busy={rowActionLock.isKeyLocked(`delBatch:${batch.id}`)}
                            onConfirm={() =>
                              void rowActionLock.runKeyLocked(`delBatch:${batch.id}`, async () => {
                                await onDeleteFeedBatch(batch.id);
                                setConfirmDeleteBatchId(null);
                              })
                            }
                            onCancel={() => setConfirmDeleteBatchId(null)}
                          />
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

    </>
  );
}
