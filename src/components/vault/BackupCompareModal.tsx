/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Read-only preview dialog comparing a saved backup with your live herd before you decide to restore.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Modal component for WO-06 Slice B (Compare preview) and Slice C (throwaway sandbox view).
 * Escape closes, focus moves into Close on open, parent returns focus to the triggering button
 * and clears parsed backup state on close.
 */

import { AlertTriangle, ArrowLeftRight, CheckCircle2, Info, X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import {
  formatSignedAnimalDelta,
  SNAPSHOT_DIFF_PREVIEW_LIMIT,
  type BackupDrillSummary,
  type SnapshotAnimalRef,
  type SnapshotDiffSummary,
} from '../../domain/snapshotCompare';

export interface BackupCompareModalProps {
  title: string;
  subtitle?: string;
  diff: SnapshotDiffSummary;
  drillSummary?: BackupDrillSummary | null;
  isSandbox?: boolean;
  onClose: () => void;
  onProceedToRestore?: () => void;
}

function formatEditDate(iso: string | null): string {
  if (!iso) return 'No edit date recorded';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleString('en-US');
}

function AnimalDiffList({
  heading,
  items,
  actionWord,
  tone,
}: {
  heading: string;
  items: SnapshotAnimalRef[];
  actionWord: 'would be removed' | 'would be added';
  tone: 'remove' | 'add';
}) {
  const shown = items.slice(0, SNAPSHOT_DIFF_PREVIEW_LIMIT);
  const remaining = items.length - shown.length;

  return (
    <section
      className={`p-3 rounded-xl border space-y-2 ${
        tone === 'remove'
          ? 'bg-[var(--workspace-terracotta-tint)] border-[var(--workspace-terracotta)]'
          : 'bg-[var(--workspace-sage-tint)] border-[var(--workspace-sage)]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--workspace-ink)]">{heading}</h3>
        <span className="text-xs font-mono tabular-nums text-[var(--workspace-ink)]">
          {tone === 'remove' ? '-' : '+'}
          {items.length} {actionWord}
        </span>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-[var(--workspace-muted)]">None.</p>
      ) : (
        <ul className="space-y-1 text-sm text-[var(--workspace-ink)]">
          {shown.map((animal) => (
            <li
              key={animal.id}
              className="flex flex-wrap items-baseline justify-between gap-x-2 border-b border-[var(--workspace-border)]/60 last:border-b-0 pb-1 last:pb-0"
            >
              <span className="font-medium break-words min-w-0">
                {animal.name}
                {animal.tattoo ? (
                  <span className="text-[var(--workspace-muted)] font-mono text-xs ml-1.5">
                    #{animal.tattoo}
                  </span>
                ) : null}
              </span>
              <span className="text-xs text-[var(--workspace-muted)] shrink-0">
                {animal.species} · {actionWord}
              </span>
            </li>
          ))}
          {remaining > 0 && (
            <li className="text-xs font-semibold text-[var(--workspace-muted)] pt-1">
              + {remaining} more
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

export function BackupCompareModal({
  title,
  subtitle,
  diff,
  drillSummary = null,
  isSandbox = false,
  onClose,
  onProceedToRestore,
}: BackupCompareModalProps) {
  const titleId = useId();
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    closeBtnRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const signedDeltaText =
    diff.deltaCount > 0 ? `+${diff.deltaCount}` : String(diff.deltaCount);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-[var(--workspace-ink)] shadow-xl overflow-hidden"
      >
        <div className="p-4 border-b border-[var(--workspace-border)] flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h2 id={titleId} className="font-display text-lg font-semibold flex items-center gap-2">
              <ArrowLeftRight
                className="w-5 h-5 text-[var(--workspace-sage)] shrink-0"
                aria-hidden="true"
              />
              <span className="break-words">{title}</span>
            </h2>
            {subtitle && (
              <p className="text-xs text-[var(--workspace-muted)] break-words">{subtitle}</p>
            )}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4">
          <div className="p-3 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-sm flex items-start gap-2">
            <Info
              className="w-4 h-4 text-[var(--workspace-sage)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              {isSandbox
                ? 'Throwaway sandbox preview — nothing in your live records is changed. Closing this dialog discards the preview from memory.'
                : 'Read-only point-in-time preview — safe if another tab edits records. Nothing in your live herd is changed.'}
            </span>
          </div>

          {drillSummary && (
            <div
              role={drillSummary.status === 'mismatch' ? 'alert' : 'status'}
              aria-live="polite"
              className={`p-3 rounded-xl border text-sm space-y-1 ${
                drillSummary.status === 'verified'
                  ? 'bg-[var(--workspace-sage-tint)] border-[var(--workspace-sage)]'
                  : 'bg-[var(--workspace-terracotta-tint)] border-[var(--workspace-terracotta)]'
              }`}
            >
              <div className="font-semibold flex items-center gap-2">
                {drillSummary.status === 'verified' ? (
                  <CheckCircle2
                    className="w-4 h-4 text-[var(--workspace-sage)] shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertTriangle
                    className="w-4 h-4 text-[var(--workspace-terracotta)] shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span>{drillSummary.headline}</span>
              </div>
              <p className="text-xs text-[var(--workspace-ink)]">{drillSummary.detail}</p>
              <p className="text-xs font-mono tabular-nums text-[var(--workspace-muted)]">
                Schema v{drillSummary.schemaVersion} · {drillSummary.speciesCount} species ·{' '}
                {drillSummary.animalCount} animals · {drillSummary.photoCount} photos ·{' '}
                {drillSummary.breedingCount} breedings · {drillSummary.careLogCount} care logs
              </p>
            </div>
          )}

          {diff.unreadableWarning ? (
            <div
              role="alert"
              className="p-3.5 rounded-xl border border-[var(--workspace-terracotta)] bg-[var(--workspace-terracotta-tint)] text-sm flex items-start gap-2"
            >
              <AlertTriangle
                className="w-5 h-5 text-[var(--workspace-terracotta)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{diff.unreadableWarning}</span>
            </div>
          ) : (
            <>
              <div className="p-3.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] space-y-2">
                <p className="text-base font-semibold tabular-nums">
                  Live: {diff.liveAnimalCount} animal{diff.liveAnimalCount === 1 ? '' : 's'} ·
                  Backup: {diff.backupAnimalCount} animal
                  {diff.backupAnimalCount === 1 ? '' : 's'} ({signedDeltaText})
                </p>
                <p className="text-sm text-[var(--workspace-muted)]">
                  Net change: {formatSignedAnimalDelta(diff.deltaCount)}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs text-[var(--workspace-muted)]">
                  <div>
                    <span className="font-semibold text-[var(--workspace-ink)]">
                      Live newest edit:{' '}
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatEditDate(diff.liveNewestEditIso)}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-[var(--workspace-ink)]">
                      Backup newest edit:{' '}
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatEditDate(diff.backupNewestEditIso)}
                    </span>
                  </div>
                </div>
              </div>

              {diff.speciesDeltas.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold text-[var(--workspace-ink)]">
                    By species
                  </h3>
                  <ul className="divide-y divide-[var(--workspace-border)] rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)]">
                    {diff.speciesDeltas.map((row) => {
                      const delta = row.backup - row.live;
                      return (
                        <li
                          key={row.species}
                          className="px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-sm"
                        >
                          <span className="font-medium">{row.species}</span>
                          <span className="text-xs font-mono tabular-nums text-[var(--workspace-muted)]">
                            Live {row.live} → Backup {row.backup} ({formatSignedAnimalDelta(delta)})
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              <div className="grid grid-cols-1 gap-3">
                <AnimalDiffList
                  heading={`Restoring removes these ${diff.onlyInLive.length} animal${diff.onlyInLive.length === 1 ? '' : 's'}`}
                  items={diff.onlyInLive}
                  actionWord="would be removed"
                  tone="remove"
                />
                <AnimalDiffList
                  heading={`Restoring brings back these ${diff.onlyInBackup.length} animal${diff.onlyInBackup.length === 1 ? '' : 's'}`}
                  items={diff.onlyInBackup}
                  actionWord="would be added"
                  tone="add"
                />
              </div>
            </>
          )}
        </div>

        <div className="p-4 border-t border-[var(--workspace-border)] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 min-w-11 px-4 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] text-sm font-semibold"
          >
            Close
          </button>
          {onProceedToRestore && !diff.unreadableWarning && !isSandbox && (
            <button
              type="button"
              onClick={onProceedToRestore}
              className="min-h-11 min-w-11 px-4 py-2 rounded-xl bg-[var(--workspace-terracotta-button)] text-white text-sm font-semibold"
            >
              Proceed to Restore confirm
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
