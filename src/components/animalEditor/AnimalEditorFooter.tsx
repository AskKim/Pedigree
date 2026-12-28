/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The animal editor footer: age warning, Delete Animal flow, unsaved-changes ask row and Cancel/Save buttons.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Moved verbatim out of `AnimalEditorModal`; the modal keeps the state and save lock and passes props.
 */

import React, { type RefObject, useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import { DeleteAnimalDialog } from './DeleteAnimalDialog';
import { countAnimalUsage, type AnimalUsage } from '../../domain/animalUsage';
import type { Animal, WorkspaceSnapshot } from '../../domain/models';
import type { useAsyncSubmitLock } from '@utils/useAsyncSubmitLock';

/** H4: the one line a keeper reads after a delete. Short, exact, and never a rollback claim. */
function describeDeletedAnimal(nm: string, usage: AnimalUsage | null, weightGrams: number): string {
  const cleared: string[] = [];
  const linked: string[] = [];
  const addUsageCount = (target: string[], count: number, one: string, many: string) => {
    if (count > 0) target.push(`${count} ${count === 1 ? one : many}`);
  };
  addUsageCount(cleared, usage?.photos ?? 0, 'photo', 'photos');
  addUsageCount(cleared, usage?.careRecords ?? 0, 'care log', 'care logs');
  addUsageCount(cleared, weightGrams > 0 ? 1 : 0, 'weight', 'weights');
  addUsageCount(linked, usage?.breedingRecords ?? 0, 'breeding record', 'breeding records');
  addUsageCount(linked, usage?.ledgerEntries ?? 0, 'expense record', 'expense records');
  const descendants = (usage?.activePedigrees ?? 0) + (usage?.archivedPedigrees ?? 0);
  const below =
    descendants > 0
      ? ` ${descendants} animal${descendants === 1 ? '' : 's'} below it keep${descendants === 1 ? 's' : ''} a parent marker.`
      : '';
  return `${nm} moved to Deleted. Cleared with it: ${cleared.join(', ') || 'none'}. Still linked to its marker: ${linked.join(', ') || 'none'}. Restore to Active brings the row back, but cleared details stay cleared.${below} Backups: Hub → System Backup.`;
}

interface AnimalEditorFooterProps {
  aw: string | null;
  sn: string;
  nm: string;
  ie: boolean;
  ia: Animal | null;
  cd: boolean;
  scd: (open: boolean) => void;
  cds: boolean;
  scds: (open: boolean) => void;
  cdrr: RefObject<HTMLDivElement | null>;
  rtef: () => void;
  rc: () => void;
  oc: () => void;
  sl: ReturnType<typeof useAsyncSubmitLock>;
  od?: (animal: Animal) => Promise<boolean | void> | boolean | void;
  ds?: () => WorkspaceSnapshot;
  oa?: (animal: Animal) => Promise<void> | void;
  sdn: (message: string) => void;
  onSaveAndClone?: () => void;
  onSaveClick?: () => void;
}

export function AnimalEditorFooter({
  aw,
  sn,
  nm,
  ie,
  ia,
  cd,
  scd,
  cds,
  scds,
  cdrr,
  rtef,
  rc,
  oc,
  sl,
  od,
  ds,
  oa,
  sdn,
  onSaveAndClone,
  onSaveClick,
}: AnimalEditorFooterProps): React.ReactElement {
  // Keep it closes the delete ask in place; return focus to the Delete Animal button that opened it.
  const deleteTriggerRef = useRef<HTMLButtonElement | null>(null);
  const wasDeleteOpenRef = useRef(false);
  useEffect(() => {
    if (wasDeleteOpenRef.current && !cd) {
      deleteTriggerRef.current?.focus();
    }
    wasDeleteOpenRef.current = cd;
  }, [cd]);
  return (
          <div
            data-dialog-footer=""
            className="aad-foot shrink-0 border-t border-[var(--workspace-border)] bg-[var(--workspace-surface)] px-6 py-4 flex flex-col"
          >
            {aw && (
              <p
                role="status"
                style={{ order: 1 }}
                className="mb-3 text-xs text-[var(--workspace-terracotta)]"
              >
                {aw}
              </p>
            )}
            <div
              style={{ order: 3 }}
              className="flex flex-wrap items-center justify-between gap-3"
            >
            {ie && od ? (
              cd && ia ? (
                <DeleteAnimalDialog
                  animalName={ia.name || 'this animal'}
                  animalId={ia.id}
                  snapshot={ds?.()}
                  busy={sl.isSubmitting}
                  onKeep={() => scd(false)}
                  onArchive={
                    oa
                      ? () => {
                          void sl.runLocked(async () => {
                            await oa(ia);
                            oc();
                          });
                        }
                      : undefined
                  }
                  onDeleteAnyway={() => {
                    void sl.runLocked(async () => {
                      const liveSnapshot = ds?.();
                      const usage = liveSnapshot
                        ? countAnimalUsage(liveSnapshot, ia.id)
                        : null;
                      const finished = (await od(ia)) !== false;
                      const label = ia.name || 'That animal';
                      sdn(
                        finished
                          ? describeDeletedAnimal(label, usage, ia.weightGrams ?? 0)
                          : `The delete did not finish. ${label} may still be in the herd. Check the herd list and try again.`
                      );
                    });
                  }}
                />
              ) : (
                <button
                  ref={deleteTriggerRef}
                  type="button"
                  disabled={sl.isSubmitting}
                  onClick={() => scd(true)}
                  className="min-h-[42px] px-4 py-2 rounded-lg border border-[var(--workspace-border)] text-xs font-medium text-[var(--workspace-danger)] hover:bg-[var(--workspace-subtle)] disabled:opacity-55"
                >
                  Delete Animal
                </button>
              )
            ) : (
              <div />
            )}

            {cds && (
              // The same ask row the list screens use (ConfirmDeletePrompt), drawn here so the editor
              // chunk graph gains no chunk of its own.
              <div
                ref={cdrr}
                tabIndex={-1}
                className="basis-full flex flex-wrap items-center gap-2 rounded-lg border border-[var(--workspace-danger)]/60 bg-[var(--workspace-terracotta-tint)]/40 p-2 outline-none"
              >
                <span
                  role="alert"
                  className="flex-1 min-w-[180px] text-[11px] font-medium text-[var(--workspace-danger)]"
                >
                  {`Close without saving? The changes to "${nm.trim() || ia?.name || `this ${sn}`}" will be lost.`}
                </span>
                <button
                  type="button"
                  onClick={oc}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[var(--workspace-danger)] text-[var(--workspace-on-danger)] text-[11px] font-semibold"
                >
                  Discard changes
                </button>
                <button
                  type="button"
                  onClick={() => {
                    scds(false);
                    rtef();
                  }}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[var(--workspace-border)] text-[11px]"
                >
                  Keep editing
                </button>
              </div>
            )}
            <div className="aad-act flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={sl.isSubmitting}
                onClick={rc}
                className="min-h-11 px-4 py-2 rounded-lg border border-[var(--workspace-border)] text-xs font-medium hover:bg-[var(--workspace-subtle)] disabled:opacity-55"
              >
                Cancel
              </button>
              {!ie && onSaveAndClone && (
                <button
                  type="button"
                  disabled={sl.isSubmitting}
                  onClick={onSaveAndClone}
                  className="min-h-11 px-4 py-2 rounded-lg border border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)] text-xs font-semibold hover:bg-[var(--workspace-subtle)] disabled:opacity-55"
                >
                  Save &amp; Add Littermate
                </button>
              )}
              <button
                type="submit"
                disabled={sl.isSubmitting}
                aria-busy={sl.isSubmitting}
                aria-label={`Save ${sn}`}
                onClick={onSaveClick}
                className="min-h-11 px-5 py-2 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold hover:opacity-95 disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
              >
                {sl.isSubmitting && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                )}
                {sl.isSubmitting
                  ? `Saving ${sn}...`
                  : `Save ${sn}`}
              </button>
            </div>
            </div>
          </div>
  );
}
