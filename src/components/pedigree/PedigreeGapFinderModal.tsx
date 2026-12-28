/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Lists active animals closest to a full 3-generation pedigree so keepers
 * can fill the highest-payoff missing ancestor records first.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * WO-36. Uses `DialogShell` + `useAccessibleDialog`. Selecting a row switches the pedigree root
 * and closes without stealing focus back to the trigger button.
 */

import { useId, useRef } from 'react';
import { X } from 'lucide-react';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import { DialogScrollBody, DialogShell } from '../DialogShell';
import type { PedigreeGapReport } from '../../domain/pedigreeGapFinder';

interface PedigreeGapFinderModalProps {
  open: boolean;
  onClose: () => void;
  report: PedigreeGapReport;
  speciesName: string;
  onSelectAnimalId: (id: string) => void;
}

export function PedigreeGapFinderModal({
  open,
  onClose,
  report,
  speciesName,
  onSelectAnimalId,
}: PedigreeGapFinderModalProps) {
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useAccessibleDialog<HTMLDivElement>({
    isOpen: open,
    onClose,
    initialFocusRef: closeBtnRef,
  });

  if (!open) return null;

  const remaining = Math.max(0, report.totalWithGaps - report.items.length);

  return (
    <DialogShell
      dialogRef={dialogRef}
      ariaLabelledBy={titleId}
      onBackdropDismiss={onClose}
      className="fixed inset-0 kb-overlay z-(--z-modal) bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-3"
    >
      <div className="w-full max-w-2xl max-h-[85vh] bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl shadow-xl overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-[var(--workspace-border)] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 id={titleId} className="font-display text-lg font-semibold text-[var(--workspace-ink)]">
              Pedigree Gap Finder — {speciesName}
            </h2>
            <p className="text-xs text-[var(--workspace-muted)]">
              Closest active animals to a full 14-slot 3-generation pedigree.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close pedigree gap finder"
            className="min-h-11 min-w-11 shrink-0 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <DialogScrollBody className="p-4" contentClassName="space-y-2.5">
          {report.totalWithGaps === 0 ? (
            <div className="rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] p-4 text-sm text-[var(--workspace-muted)]">
              All active pedigrees complete.
              {report.completeCount > 0 ? ` (${report.completeCount} at 14/14)` : ''}
              {report.blankCount > 0 ? ` · ${report.blankCount} with no recorded parents yet.` : ''}
            </div>
          ) : (
            <>
              <ul className="space-y-2" aria-label="Animals with missing 3-generation ancestors">
                {report.items.map((item) => (
                  <li key={item.animalId}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectAnimalId(item.animalId);
                        onClose();
                      }}
                      className="w-full min-h-11 text-left rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] px-3.5 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-[var(--workspace-ink)] break-words">
                          {item.name.trim() || 'Unnamed'}
                        </span>
                        <span className="text-xs font-mono tabular-nums text-[var(--workspace-muted)]">
                          {item.tattoo.trim() || 'No ID'}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--workspace-muted)] mt-1 break-words">
                        <span className="font-mono tabular-nums font-semibold text-[var(--workspace-ink)]">
                          {item.known3Gen}/14 known
                        </span>
                        {item.topMissingRootLabels.length > 0 && (
                          <>
                            {' · Missing: '}
                            {item.topMissingRootLabels.join(', ')}
                          </>
                        )}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
              {remaining > 0 && (
                <p className="text-xs text-[var(--workspace-muted)] text-center pt-1">
                  + {remaining} more
                </p>
              )}
            </>
          )}
        </DialogScrollBody>

        <div className="px-4 py-2.5 border-t border-[var(--workspace-border)] bg-[var(--workspace-canvas)] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 min-w-11 px-4 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
          >
            Close
          </button>
        </div>
      </div>
    </DialogShell>
  );
}
