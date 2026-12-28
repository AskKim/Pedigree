/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Lets keepers undo a recent spreadsheet import and see the last 10 imports,
 * explaining clearly which animals will be removed and which ones are kept safe.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * WO-04 UI component for inline rollback confirmation (`role="alertdialog"`, focus `Cancel`,
 * Escape cancels) and collapsible Recent Imports (last 10) list. Every control is >=44px.
 */

import { useEffect, useId, useMemo, useRef } from 'react';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import {
  planImportBatchRollback,
  type ImportBatchSummary,
} from '../../domain/importers/importBatchHistory';
import type { WorkspaceSnapshot } from '../../domain/models';

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] focus-visible:ring-offset-1';

export interface ImportRollbackConfirmProps {
  batch: ImportBatchSummary;
  snapshot: WorkspaceSnapshot;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (batchId: string) => void;
}

export function ImportRollbackConfirmDialog({
  batch,
  snapshot,
  busy,
  onCancel,
  onConfirm,
}: ImportRollbackConfirmProps) {
  const titleId = useId();
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const plan = useMemo(() => planImportBatchRollback(snapshot, batch), [snapshot, batch]);

  useEffect(() => {
    cancelRef.current?.focus();
  }, [batch.batchId]);

  const removeCount = plan.removableAnimalIds.length;

  return (
    <div
      role="alertdialog"
      aria-labelledby={titleId}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !busy) {
          e.stopPropagation();
          onCancel();
        }
      }}
      className="mt-2 p-3 rounded-xl border border-[var(--workspace-terracotta)] bg-[var(--workspace-surface)] space-y-2.5 text-sm"
    >
      <p id={titleId} className="font-semibold text-[var(--workspace-ink)]">
        {removeCount > 0
          ? `Remove ${removeCount} newly added animal${removeCount === 1 ? '' : 's'} from ${batch.platformName}?`
          : `No removable animals left from ${batch.platformName}.`}
      </p>

      {plan.keptBecauseReferenced.length > 0 && (
        <div className="space-y-1 text-xs text-[var(--workspace-muted)]">
          <p className="font-medium text-[var(--workspace-ink)]">
            Kept safe ({plan.keptBecauseReferenced.length}):
          </p>
          <ul className="list-disc pl-5 space-y-0.5">
            {plan.keptBecauseReferenced.slice(0, 8).map((item) => (
              <li key={item.id}>
                <span className="font-medium text-[var(--workspace-ink)]">{item.name}</span> — {item.reason}
              </li>
            ))}
            {plan.keptBecauseReferenced.length > 8 && (
              <li>And {plan.keptBecauseReferenced.length - 8} more protected records.</li>
            )}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          ref={cancelRef}
          type="button"
          disabled={busy}
          onClick={onCancel}
          className={`min-h-11 min-w-11 px-3.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm font-medium text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] disabled:opacity-50 ${FOCUS_RING}`}
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onConfirm(batch.batchId)}
          className={`min-h-11 min-w-11 px-3.5 rounded-lg border border-[var(--workspace-terracotta)] bg-[var(--workspace-terracotta-tint)] text-sm font-semibold text-[var(--workspace-terracotta)] hover:opacity-90 disabled:opacity-50 ${FOCUS_RING}`}
        >
          {busy
            ? 'Undoing…'
            : removeCount > 0
              ? `Yes, remove ${removeCount} animal${removeCount === 1 ? '' : 's'}`
              : 'Mark as undone'}
        </button>
      </div>
    </div>
  );
}

export interface ImportBatchHistorySectionProps {
  batches: ImportBatchSummary[];
  snapshot: WorkspaceSnapshot;
  isOpen: boolean;
  onToggleOpen: () => void;
  pendingBatchId: string | null;
  busyBatchId: string | null;
  onRequestUndo: (batchId: string) => void;
  onCancelUndo: () => void;
  onConfirmUndo: (batchId: string) => void;
  canRollback: boolean;
}

function formatShortDate(iso: string): string {
  const datePart = iso.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return datePart;
  return iso;
}

export function ImportBatchHistorySection({
  batches,
  snapshot,
  isOpen,
  onToggleOpen,
  pendingBatchId,
  busyBatchId,
  onRequestUndo,
  onCancelUndo,
  onConfirmUndo,
  canRollback,
}: ImportBatchHistorySectionProps) {
  const listId = useId();
  if (batches.length === 0) return null;

  return (
    <div className="pt-2 border-t border-[var(--workspace-border)] space-y-2">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={listId}
        onClick={onToggleOpen}
        className={`w-full min-h-11 px-3 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] flex items-center justify-between gap-2 text-sm font-semibold text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] ${FOCUS_RING}`}
      >
        <span>Recent Imports ({batches.length} / 10)</span>
        {isOpen ? (
          <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
        )}
      </button>

      {isOpen && (
        <ul id={listId} className="space-y-2">
          {batches.map((batch) => {
            const isUndone = Boolean(batch.undoneAt);
            const isPending = pendingBatchId === batch.batchId;
            const isBusy = busyBatchId === batch.batchId;
            return (
              <li
                key={batch.batchId}
                className="p-3 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--workspace-ink)]">
                      <span>{batch.platformName}</span>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-xs font-semibold ${
                          isUndone
                            ? 'border-[var(--workspace-border)] bg-[var(--workspace-subtle)] text-[var(--workspace-muted)]'
                            : 'border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)]'
                        }`}
                      >
                        {isUndone ? 'Undone' : 'Active'}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--workspace-muted)] tabular-nums">
                      {formatShortDate(batch.importedAt)} · {batch.rowsAdded} added
                      {batch.species ? ` · ${batch.species}` : ''}
                    </p>
                  </div>

                  {!isUndone && canRollback && !isPending && (
                    <button
                      type="button"
                      disabled={busyBatchId !== null}
                      onClick={() => onRequestUndo(batch.batchId)}
                      className={`min-h-11 min-w-11 px-3 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-semibold text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] inline-flex items-center gap-1.5 disabled:opacity-50 ${FOCUS_RING}`}
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Undo</span>
                    </button>
                  )}
                </div>

                {isPending && (
                  <ImportRollbackConfirmDialog
                    batch={batch}
                    snapshot={snapshot}
                    busy={isBusy}
                    onCancel={onCancelUndo}
                    onConfirm={onConfirmUndo}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
