/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Printable & copyable exposure impact modal for recall-flagged feed batches (WO-54).
 * Reuses `FeedBatch.recallFlagged` / `recallNote`, joins by `feedBatchId` (works even with blank
 * `lotNumber`), never auto-emails buyers, and delegates printing to `PrintPreviewModal` with
 * `escapeSafeHtml`-escaped HTML.
 */

import { AlertTriangle, Copy, Printer, X } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import {
  buildFeedRecallExposure,
  buildRecallExposurePrintHtml,
  formatRecallExposureText,
} from '../../domain/feedRecallImpact';
import type {
  Animal,
  BreedingRecord,
  CageLocation,
  FeedAllocation,
  FeedBatch,
} from '../../domain/models';
import { DialogScrollBody, DialogShell } from '../DialogShell';
import { PrintPreviewModal } from '../PrintPreviewModal';

export interface FeedRecallExposureModalProps {
  batch: FeedBatch | null;
  allocations: readonly FeedAllocation[];
  cages: readonly CageLocation[];
  breedings: readonly BreedingRecord[];
  animals: readonly Animal[];
  onClose: () => void;
}

export function FeedRecallExposureModal({
  batch,
  allocations,
  cages,
  breedings,
  animals,
  onClose,
}: FeedRecallExposureModalProps) {
  const titleId = useId();
  const fallbackId = useId();
  const [copyStatus, setCopyStatus] = useState('');
  const [showCopyFallback, setShowCopyFallback] = useState(false);
  const [showPrintPreview, setShowPrintPreview] = useState(false);

  const dialogRef = useAccessibleDialog({
    isOpen: Boolean(batch) && !showPrintPreview,
    onClose,
  });

  const summary = useMemo(
    () =>
      batch ? buildFeedRecallExposure(batch, allocations, cages, breedings, animals) : null,
    [batch, allocations, cages, breedings, animals]
  );

  const plainText = useMemo(
    () => (summary ? formatRecallExposureText(summary) : ''),
    [summary]
  );

  const printHtml = useMemo(
    () => (summary ? buildRecallExposurePrintHtml(summary) : ''),
    [summary]
  );

  if (!batch || !summary) return null;

  const handleCopySummary = async () => {
    try {
      if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(plainText);
      setShowCopyFallback(false);
      setCopyStatus('Summary copied to clipboard.');
    } catch {
      setShowCopyFallback(true);
      setCopyStatus('Automatic copy blocked — select and copy the summary text below.');
    }
  };

  const title =
    [(summary.brand || '').trim(), (summary.productName || '').trim()].filter(Boolean).join(' · ') ||
    'Feed Batch';

  return (
    <>
      <DialogShell
        dialogRef={dialogRef}
        ariaLabelledBy={titleId}
        onBackdropDismiss={onClose}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4"
      >
        <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] shadow-xl overflow-hidden">
          <div className="flex items-start justify-between gap-2 px-4 py-3 border-b border-[var(--workspace-border)]">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--workspace-danger)] bg-[var(--workspace-terracotta-tint)] text-[11px] font-bold text-[var(--workspace-danger)]">
                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                  RECALLED
                </span>
                <span className="text-[11px] text-[var(--workspace-muted)]">
                  Lot #: {(summary.lotNumber || '').trim() || '(not recorded)'}
                </span>
              </div>
              <h2
                id={titleId}
                className="font-display text-base font-semibold text-[var(--workspace-ink)] break-words"
              >
                Impact List — {title}
              </h2>
              {summary.recallNote?.trim() && (
                <p className="text-xs text-[var(--workspace-ink)]">
                  <strong>Recall note:</strong> {summary.recallNote.trim()}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close impact list"
              className="min-h-11 min-w-11 shrink-0 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] inline-flex items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <DialogScrollBody className="px-4 py-3" contentClassName="space-y-4">
            <p className="text-xs text-[var(--workspace-muted)]">
              Recorded feed intakes linked to this batch: <strong>{summary.allocationCount}</strong>.
              Nothing is sent automatically — copy or print this list to notify buyers yourself.
            </p>

            {summary.allocationCount === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--workspace-border)] bg-[var(--workspace-canvas)] p-5 text-center text-xs text-[var(--workspace-muted)]">
                No feed intakes recorded for this batch yet.
              </div>
            ) : (
              <div className="space-y-3">
                <section aria-label="Affected cages" className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[var(--workspace-ink)]">
                    Cages / Pens ({summary.cages.length})
                  </h3>
                  {summary.cages.length === 0 ? (
                    <p className="text-xs text-[var(--workspace-muted)]">None recorded.</p>
                  ) : (
                    <ul className="space-y-1">
                      {summary.cages.map((cage) => (
                        <li
                          key={cage.id}
                          className="rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] px-3 py-2 text-xs text-[var(--workspace-ink)] flex flex-wrap items-center justify-between gap-2"
                        >
                          <span className="break-words">{cage.label}</span>
                          {cage.isMissingRecord && (
                            <span className="text-[11px] text-[var(--workspace-muted)]">
                              Removed record
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section aria-label="Affected litters" className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[var(--workspace-ink)]">
                    Litters ({summary.litters.length})
                  </h3>
                  {summary.litters.length === 0 ? (
                    <p className="text-xs text-[var(--workspace-muted)]">None recorded.</p>
                  ) : (
                    <ul className="space-y-1">
                      {summary.litters.map((litter) => (
                        <li
                          key={litter.id}
                          className="rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] px-3 py-2 text-xs text-[var(--workspace-ink)] flex flex-wrap items-center justify-between gap-2"
                        >
                          <span className="break-words">{litter.label}</span>
                          {litter.isMissingRecord && (
                            <span className="text-[11px] text-[var(--workspace-muted)]">
                              Removed record
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section aria-label="Affected animals" className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[var(--workspace-ink)]">
                    Animals ({summary.animals.length})
                  </h3>
                  {summary.animals.length === 0 ? (
                    <p className="text-xs text-[var(--workspace-muted)]">None recorded.</p>
                  ) : (
                    <ul className="space-y-1">
                      {summary.animals.map((animal) => (
                        <li
                          key={animal.id}
                          className="rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] px-3 py-2 text-xs text-[var(--workspace-ink)] flex flex-wrap items-center justify-between gap-2"
                        >
                          <span className="min-w-0 break-words">
                            <span className="font-semibold">{animal.name}</span>
                            {animal.tattoo ? ` (${animal.tattoo})` : ''}
                            {animal.buyerName ? ` — Buyer: ${animal.buyerName}` : ''}
                          </span>
                          <span className="px-2 py-0.5 rounded border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-[10px] font-medium text-[var(--workspace-muted)] shrink-0">
                            {animal.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section aria-label="Buyer heads-up list" className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[var(--workspace-ink)]">
                    Buyer Heads-Up ({summary.buyerNames.length})
                  </h3>
                  {summary.buyerNames.length === 0 ? (
                    <p className="text-xs text-[var(--workspace-muted)]">
                      No buyer names recorded on directly linked animals.
                    </p>
                  ) : (
                    <ul className="flex flex-wrap gap-1.5">
                      {summary.buyerNames.map((buyer) => (
                        <li
                          key={buyer.toLowerCase()}
                          className="px-2.5 py-1 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-xs text-[var(--workspace-ink)]"
                        >
                          {buyer}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            )}

            {showCopyFallback && (
              <div className="space-y-1 pt-2 border-t border-[var(--workspace-border)]">
                <label
                  htmlFor={fallbackId}
                  className="block text-xs font-medium text-[var(--workspace-ink)]"
                >
                  Copy summary text manually
                </label>
                <textarea
                  id={fallbackId}
                  readOnly
                  rows={8}
                  value={plainText}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] p-2.5 text-xs font-mono text-[var(--workspace-ink)]"
                />
              </div>
            )}
          </DialogScrollBody>

          <div className="px-4 py-3 border-t border-[var(--workspace-border)] bg-[var(--workspace-canvas)] flex flex-wrap items-center justify-between gap-2">
            <p role="status" aria-live="polite" className="text-[11px] text-[var(--workspace-muted)] min-h-[1rem]">
              {copyStatus}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopySummary()}
                className="min-h-11 px-3 py-1.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-xs font-semibold inline-flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Copy summary
              </button>
              <button
                type="button"
                onClick={() => setShowPrintPreview(true)}
                className="min-h-11 px-3 py-1.5 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] hover:opacity-90 text-xs font-semibold inline-flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                Print
              </button>
            </div>
          </div>
        </div>
      </DialogShell>

      {showPrintPreview && (
        <PrintPreviewModal
          title={`Recall Impact List — ${title}`}
          filename={`feed-recall-${((summary.lotNumber || '').trim() || summary.batchId).toLowerCase().replace(/[^a-z0-9]+/g, '-')}.htm`}
          htmlContent={printHtml}
          onClose={() => setShowPrintPreview(false)}
        />
      )}
    </>
  );
}
