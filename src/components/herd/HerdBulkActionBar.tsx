/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The bar that appears when herd rows are ticked — archive, restore, growth
 * compare, batch print and the two-step delete.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Section extracted verbatim from `HerdScreen.tsx` on 2026-12-02 (IMP-559). The screen owns the
 * ticked-id set, the confirm flag and the batch handlers; this module renders the same element tree
 * and keeps the same guards, so nothing about the flow moved.
 */
import type React from 'react';
import { Archive, ArchiveRestore, ArrowRightLeft, Columns2, Printer, Trash2, TrendingUp } from 'lucide-react';
import type { ActiveSpeciesData } from '../../hooks/workspaceStore/storeFacades';
import type { HerdScreenStore } from '../herdScreenStoreProps';
import { isAppRouteEnabled } from '../../app/ModuleHider';
import { SaveFailureNotice } from '../SaveFailureNotice';
import { useUndoToast } from '../../hooks/useUndoToast';
import { UndoToastBanner } from '../common/UndoToastBanner';
import type { ArchiveUndoRecord } from '../../hooks/workspaceStore/useAnimalsCrud';

const SHARED_CLASS_1 = 'min-h-11 px-3 py-1.5 rounded-xl bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-xs font-medium hover:bg-[var(--workspace-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap';

interface HerdBulkActionBarProps {
  checkedIds: string[];
  setCheckedIds: React.Dispatch<React.SetStateAction<string[]>>;
  confirmBatchDelete: boolean;
  setConfirmBatchDelete: React.Dispatch<React.SetStateAction<boolean>>;
  statusFilter?: 'Active' | 'Cull' | 'Archived';
  speciesProfile: ActiveSpeciesData['speciesProfile'];
  store: HerdScreenStore;
  openBatchPrintPreview: () => void;
  /** The tick sheet: one portrait page, one line per animal, twelve to a sheet. */
  openStockSheetPreview: () => void;
  onDeleteAnimalsBatch: (animalIds: string[]) => void;
  setMigrationModalState: React.Dispatch<
    React.SetStateAction<{ mode: 'single' | 'multi-select'; animalIds: string[] } | null>
  >;
  onCompareTwo?: (
    firstId: string,
    secondId: string,
    triggerEl?: HTMLButtonElement | null
  ) => void;
}

export function HerdBulkActionBar({
  checkedIds,
  setCheckedIds,
  confirmBatchDelete,
  setConfirmBatchDelete,
  statusFilter,
  speciesProfile,
  store,
  openBatchPrintPreview,
  openStockSheetPreview,
  onDeleteAnimalsBatch,
  setMigrationModalState,
  onCompareTwo,
}: HerdBulkActionBarProps) {
  const undoToast = useUndoToast(8000);
  return (
    <>
  {checkedIds.length > 0 && (
    <div className="max-sm:order-3 bg-[var(--workspace-sage-tint)] border border-[var(--workspace-sage)] rounded-2xl px-4 py-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-semibold font-mono tabular-nums">
          {checkedIds.length} {speciesProfile.name}
          {checkedIds.length === 1 ? '' : 's'} selected
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openBatchPrintPreview}
            title={`Print ${isAppRouteEnabled('cage-cards') ? 'cage cards, ' : ''}4-up mini pedigree sheets, 4×6 photo cards, or stacked pedigrees in one pass`}
            className="min-h-11 px-3.5 py-1.5 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold hover:opacity-95 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            Batch Print ({checkedIds.length})
          </button>

          <button
            type="button"
            onClick={openStockSheetPreview}
            title="Print a tick sheet: one portrait page, a tick box and one line for each of up to 12 selected animals"
            className={SHARED_CLASS_1}
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            Tick Sheet (up to 12)
          </button>

          {checkedIds.length === 2 && onCompareTwo && (
            <button
              type="button"
              onClick={(e) => onCompareTwo(checkedIds[0], checkedIds[1], e.currentTarget)}
              className={SHARED_CLASS_1}
            >
              <Columns2 className="w-3.5 h-3.5 text-[var(--workspace-sage)]" aria-hidden="true" />
              Compare 2
            </button>
          )}

          {isAppRouteEnabled('growth') && store.openGrowthCompareForAnimals && (
            <button
              type="button"
              onClick={() => store.openGrowthCompareForAnimals(checkedIds)}
              className={SHARED_CLASS_1}
            >
              <TrendingUp className="w-3.5 h-3.5 text-[var(--workspace-sage)]" aria-hidden="true" />
              Compare Rate of Gain ({checkedIds.length})
            </button>
          )}

          {([
            [statusFilter !== 'Archived', true, Archive, 'Move to Archived'],
            [statusFilter !== 'Active' && statusFilter !== 'Cull', false, ArchiveRestore, 'Restore to Active'],
          ] as const).map(
            ([show, to, Icon, text]) =>
              show && (
                <button
                  key={text}
                  type="button"
                  onClick={() => {
                    const count = checkedIds.length;
                    void store.archiveAnimals(
                      checkedIds,
                      to,
                      (records: ArchiveUndoRecord[]) => {
                        if (records.length === 0) return;
                        const label = to
                          ? `Archived ${records.length} ${speciesProfile.name}${records.length === 1 ? '' : 's'}`
                          : `Restored ${records.length} ${speciesProfile.name}${records.length === 1 ? '' : 's'}`;
                        undoToast.showUndo(label, async () => {
                          const res = await store.restoreAnimalsForUndo(records);
                          if (!res.ok) {
                            throw new Error(
                              res.reason ||
                                `Could not undo change for ${count} ${speciesProfile.name}${count === 1 ? '' : 's'}.`
                            );
                          }
                        });
                      }
                    );
                    setCheckedIds([]);
                    setConfirmBatchDelete(false);
                  }}
                  className={SHARED_CLASS_1}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  {text}
                </button>
              )
          )}

          <button
            type="button"
            onClick={() =>
              setMigrationModalState({ mode: 'multi-select', animalIds: checkedIds })
            }
            className={SHARED_CLASS_1}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Move to Species
          </button>

          {confirmBatchDelete ? (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onDeleteAnimalsBatch(checkedIds);
                  setCheckedIds([]);
                  setConfirmBatchDelete(false);
                }}
                className="min-h-11 px-3 py-1.5 rounded-xl bg-[var(--workspace-danger)] text-[var(--workspace-on-danger)] text-xs font-semibold whitespace-nowrap"
              >
                Confirm Delete ({checkedIds.length})
              </button>
              <button
                type="button"
                onClick={() => setConfirmBatchDelete(false)}
                className="min-h-11 px-2.5 py-1.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmBatchDelete(true)}
              className="min-h-11 px-3 py-1.5 rounded-xl bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-xs font-medium text-[var(--workspace-danger)] hover:bg-[var(--workspace-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Delete Selected
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setCheckedIds([]);
              setConfirmBatchDelete(false);
            }}
            className="min-h-11 px-2.5 py-1.5 text-xs underline text-[var(--workspace-muted)]"
          >
            Clear
          </button>
        </div>
      </div>
      {confirmBatchDelete && (
        <p
          role="alert"
          className="text-xs text-[var(--workspace-danger)] bg-[var(--workspace-surface)] border border-[var(--workspace-danger)]/40 rounded-xl px-3 py-2"
        >
          Delete archives these animals and clears photos, weights, care logs, notes and cage. Backups: Hub → System Backup.
        </p>
      )}
    </div>
  )}

    {/* Outside the ticked-row guard: a failed archive clears the selection, and the line must stay. */}
    <SaveFailureNotice scope="herd" />
    <UndoToastBanner
      action={undoToast.current}
      error={undoToast.error}
      onUndo={undoToast.triggerUndo}
      onDismiss={undoToast.dismiss}
      onDismissError={undoToast.dismissError}
    />
    </>
  );
}
