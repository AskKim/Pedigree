/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: A quiet, non-blocking reminder shown while adding an animal if another record has a similar name or the same ID.
 * PART 2 — FOR AI / DEVELOPERS: Shared inline hint for `AnimalEditorModal` and `BenchQuickAddModal`; never blocks saving or steals focus.
 */

import type { DuplicateAnimalSuggestion, DuplicateHintReason } from '../../domain/duplicateAnimalHint';

interface DuplicateAnimalHintProps {
  suggestions: readonly DuplicateAnimalSuggestion[];
  onOpenExistingAnimal?: (animalId: string) => void;
}

const REASON_LABELS: Record<DuplicateHintReason, string> = {
  exact_tattoo: 'Same ID',
  exact_name: 'Same name',
  similar_name: 'Similar name',
};

export function DuplicateAnimalHint({
  suggestions,
  onOpenExistingAnimal,
}: DuplicateAnimalHintProps) {
  if (suggestions.length === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="p-2.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs space-y-2"
    >
      <p className="font-medium text-[var(--workspace-ink)]">
        Possible existing match{suggestions.length === 1 ? '' : 'es'} (you can still save):
      </p>
      <ul className="space-y-1.5">
        {suggestions.map(({ animal, reason, statusLabel, isSample }) => (
          <li
            key={animal.id}
            className="flex flex-wrap items-center justify-between gap-2 text-[var(--workspace-muted)]"
          >
            <span className="flex flex-wrap items-center gap-1.5 min-w-0">
              <strong className="font-semibold text-[var(--workspace-ink)] break-words">
                {(animal.name ?? '').trim() || 'Unnamed'}
              </strong>
              <span className="font-mono">({(animal.tattoo ?? '').trim() || 'No ID'})</span>
              <span className="px-1.5 py-0.5 rounded bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-[11px] font-medium text-[var(--workspace-ink)]">
                {REASON_LABELS[reason]}
              </span>
              {statusLabel !== 'Active' && (
                <span className="px-1.5 py-0.5 rounded bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-[11px] font-medium text-[var(--workspace-muted)]">
                  {statusLabel}
                </span>
              )}
              {isSample && (
                <span className="px-1.5 py-0.5 rounded bg-[var(--workspace-sage-tint)] border border-[var(--workspace-sage)]/40 text-[11px] font-medium text-[var(--workspace-ink)]">
                  Sample
                </span>
              )}
            </span>
            {onOpenExistingAnimal && (
              <button
                type="button"
                aria-label={`Open existing ${animal.name || 'unnamed animal'}`}
                onClick={() => onOpenExistingAnimal(animal.id)}
                className="min-h-11 px-3 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-medium text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
              >
                Open existing
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
