/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: One Home species card: drag grip, linked species name, sample badge, card number, Open Hub button and reorder arrows, with its alert boxes beneath.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Presentational species card of `HomeSpeciesScreen`. The screen keeps drag state, card order and every alert row; the JSX here is the card cut out of the screen unchanged.
 */

import { ArrowDown, ArrowRight, ArrowUp, ArrowUpToLine, GripVertical } from 'lucide-react';
import React from 'react';
import type { WorkspaceSnapshot } from '../../domain/models';
import type { HomeSpeciesScreenProps } from './homeScreenProps';
import { HomeSpeciesCardAlerts, type HomeSpeciesAlertRow } from './HomeSpeciesCardAlerts';

export type { HomeSpeciesAlertRow } from './HomeSpeciesCardAlerts';

export function HomeSpeciesCard(
  row: HomeSpeciesAlertRow,
  index: number,
  totalSpecies: number,
  sampleCount: number,
  draggedSpeciesId: string | null,
  dragOverSpeciesId: string | null,
  onDragStartCard: () => void,
  onDragOverCard: () => void,
  onDragLeaveCard: () => void,
  onDropCard: () => void,
  onDragEndCard: () => void,
  dashboardEnabled: boolean,
  breedingEnabled: boolean,
  herdEnabled: boolean,
  snapshot: WorkspaceSnapshot,
  onOpenSpecies: HomeSpeciesScreenProps['onOpenSpecies'],
  onMoveSpeciesCard: HomeSpeciesScreenProps['onMoveSpeciesCard'],
  onClearTaskAlertGroup: HomeSpeciesScreenProps['onClearTaskAlertGroup'],
  onIgnoreTaskAlerts: HomeSpeciesScreenProps['onIgnoreTaskAlerts'],
  onOpenWithdrawalHerd: HomeSpeciesScreenProps['onOpenWithdrawalHerd'] | undefined,
  onDismissWithdrawalAlert: HomeSpeciesScreenProps['onDismissWithdrawalAlert'] | undefined,
  onDismissMemoAlert: HomeSpeciesScreenProps['onDismissMemoAlert'] | undefined,
): React.ReactElement {
  const { sp } = row;
  const isFirst = index === 0;
  const isLast = index === totalSpecies - 1;
  // The arriving-babies alert holds one row per breeding, so the count is dams due, not
  // offspring: name the dam with her own species word, singular or plural.
  const damWord = sp.femaleLabel?.trim() || 'Dam';
  const isDragTarget =
    dragOverSpeciesId === sp.id && draggedSpeciesId !== null && draggedSpeciesId !== sp.id;

  return (
              <article
                key={row.sp.id}
                draggable
                onDragStart={(e: React.DragEvent<HTMLElement>) => {
                  onDragStartCard();
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragOver={(e: React.DragEvent<HTMLElement>) => {
                  e.preventDefault();
                  if (dragOverSpeciesId !== sp.id) {
                    onDragOverCard();
                  }
                }}
                onDragLeave={() => {
                  if (dragOverSpeciesId === sp.id) {
                    onDragLeaveCard();
                  }
                }}
                onDrop={(e: React.DragEvent<HTMLElement>) => {
                  e.preventDefault();
                  onDropCard();
                }}
                onDragEnd={() => {
                  onDragEndCard();
                }}
                className={`hs-card bg-[var(--workspace-surface)] border rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                  isDragTarget
                    ? 'border-[var(--workspace-sage)] ring-2 ring-[var(--workspace-sage)]/40'
                    : 'border-[var(--workspace-border)]'
                }`}
              >
                <div className="space-y-3">
                  {/* Card Header: Drag Grip + Invisibly Linked Name + Open Hub + Reorder Arrows */}
                  <div className="hs-head flex items-center justify-between gap-2">
                    <div className="flex items-start gap-1.5 min-w-0 flex-1">
                      <span
                        title="Drag card to reorder"
                        className="text-[var(--workspace-muted)] cursor-grab active:cursor-grabbing hidden sm:inline-flex shrink-0 mt-1"
                        aria-hidden="true"
                      >
                        <GripVertical className="w-4 h-4" />
                      </span>
                      {/* Two rows: the name button, then the sample badge beside the card index. */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <h3 className="font-display text-lg font-semibold leading-snug min-w-0">
                          {dashboardEnabled ? (
                            <button
                              type="button"
                              onClick={() => onOpenSpecies(sp.name, 'dashboard')}
                              aria-label={`Open ${sp.name} hub`}
                              className="hs-name rounded text-left text-inherit font-inherit max-w-full min-w-[24px] min-h-[24px] px-1 -mx-1 inline-flex items-center hover:opacity-80 focus-visible:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)] cursor-pointer break-words"
                            >
                              {sp.name}
                            </button>
                          ) : (
                            <span className="px-1 -mx-1 inline-block break-words">{sp.name}</span>
                          )}
                        </h3>
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          {sampleCount > 0 && (
                            <span
                              title="This species still holds sample records — remove them from the sample-data strip"
                              className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded-md bg-[var(--workspace-sage-tint)] text-[var(--workspace-sage)] border border-[var(--workspace-sage)]/40 shrink-0 whitespace-nowrap"
                            >
                              Sample · {sampleCount.toLocaleString()}
                            </span>
                          )}
                          <span className="text-[11px] font-mono text-[var(--workspace-muted)] tabular-nums shrink-0">
                            #{index + 1}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="hs-actions flex items-center gap-1.5 shrink-0">
                      {dashboardEnabled && (
                        <button
                          type="button"
                          onClick={() => onOpenSpecies(sp.name, 'dashboard')}
                          className="min-h-11 px-3 py-1.5 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-bold shadow-sm hover:opacity-95 transition-opacity inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          Open Hub
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onOpenSpecies(sp.name, 'memo')}
                        aria-label={`Open ${sp.name} memo pad`}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[var(--workspace-terracotta)]/60 bg-[var(--workspace-terracotta-tint)] text-xs font-semibold text-[var(--workspace-terracotta)] hover:opacity-90 whitespace-nowrap shrink-0"
                      >
                        Memo
                      </button>

                      <div
                        role="group"
                        aria-label={`Reorder ${sp.name} card`}
                        className="hs-reorder inline-flex flex-col items-center self-center h-fit rounded-md border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] p-0 shrink-0 overflow-hidden"
                      >
                        {index > 1 && (
                          <button
                            type="button"
                            onClick={() => onMoveSpeciesCard(sp.id, 'top')}
                            aria-label={`Move ${sp.name} to top`}
                            className="h-6 min-h-6 w-6 min-w-6 p-0 text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] flex items-center justify-center transition-colors"
                          >
                            <ArrowUpToLine className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isFirst}
                          onClick={() => onMoveSpeciesCard(sp.id, 'up')}
                          aria-label={`Move ${sp.name} up`}
                          className="h-6 min-h-6 w-6 min-w-6 p-0 text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center transition-colors"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={isLast}
                          onClick={() => onMoveSpeciesCard(sp.id, 'down')}
                          aria-label={`Move ${sp.name} down`}
                          className="h-6 min-h-6 w-6 min-w-6 p-0 text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center transition-colors"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
        {HomeSpeciesCardAlerts(
          row,
          damWord,
          snapshot,
          dashboardEnabled,
          breedingEnabled,
          herdEnabled,
          onOpenSpecies,
          onClearTaskAlertGroup,
          onIgnoreTaskAlerts,
          onOpenWithdrawalHerd,
          onDismissWithdrawalAlert,
          onDismissMemoAlert,
        )}
                </div>
              </article>
  );
}
