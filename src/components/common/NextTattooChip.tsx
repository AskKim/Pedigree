/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Optional 1-tap "Use next" tattoo/ear-tag chip for new animals,
 * with a compact inline editor for each species' ID pattern.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Shared UI component (`src/components/common/NextTattooChip.tsx`) used in
 * `AnimalEditorModal` and `BenchQuickAddModal`. Never overwrites typed values
 * or existing animal records, and announces fills via `role="status"` `aria-live="polite"`.
 */

import { useEffect, useId, useMemo, useState } from 'react';
import { Hash, Pencil, X } from 'lucide-react';
import { todayDateIso, type Animal } from '../../domain/models';
import {
  clearTattooPattern,
  formatTattooCandidate,
  loadTattooPattern,
  MAX_TATTOO_PREFIX_LENGTH,
  saveTattooPattern,
  suggestNextAvailableTattooForSpecies,
  type TattooPatternConfig,
} from '../../domain/sequentialTattooId';

interface NextTattooChipProps {
  species: string;
  animals: readonly Animal[];
  isNewAnimal: boolean;
  tattoo: string;
  onFillTattoo: (nextValue: string) => void;
}

export function NextTattooChip({
  species,
  animals,
  isNewAnimal,
  tattoo,
  onFillTattoo,
}: NextTattooChipProps) {
  const baseId = useId();
  const [pattern, setPattern] = useState<TattooPatternConfig | null>(() =>
    loadTattooPattern(species)
  );
  const [editing, setEditing] = useState(false);
  const [prefixDraft, setPrefixDraft] = useState('');
  const [includeYearDraft, setIncludeYearDraft] = useState(true);
  const [separatorDraft, setSeparatorDraft] = useState<'-' | ''>('-');
  const [minDigitsDraft, setMinDigitsDraft] = useState<2 | 3>(2);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    setPattern(loadTattooPattern(species));
    setEditing(false);
    setAnnouncement('');
  }, [species]);

  const showControls = tattoo.trim() === '';

  useEffect(() => {
    if (!showControls && editing) {
      setEditing(false);
    }
  }, [showControls, editing]);

  const currentYear = Number(todayDateIso().slice(0, 4));

  const suggestion = useMemo(() => {
    if (!isNewAnimal || !showControls || !pattern) return '';
    return suggestNextAvailableTattooForSpecies(pattern, animals, species, currentYear);
  }, [isNewAnimal, showControls, pattern, animals, species, currentYear]);

  const previewExample = useMemo(
    () =>
      formatTattooCandidate(
        {
          prefix: prefixDraft,
          includeYear: includeYearDraft,
          separator: separatorDraft,
          minDigits: minDigitsDraft,
        },
        currentYear,
        1
      ),
    [prefixDraft, includeYearDraft, separatorDraft, minDigitsDraft, currentYear]
  );

  if (!isNewAnimal) return null;

  const openEditor = () => {
    setPrefixDraft(pattern?.prefix ?? '');
    setIncludeYearDraft(pattern?.includeYear ?? true);
    setSeparatorDraft(pattern?.separator ?? '-');
    setMinDigitsDraft(pattern?.minDigits ?? 2);
    setEditing(true);
  };

  const handleSavePattern = () => {
    const nextConfig: TattooPatternConfig = {
      prefix: prefixDraft.trim().slice(0, MAX_TATTOO_PREFIX_LENGTH),
      includeYear: includeYearDraft,
      separator: separatorDraft,
      minDigits: minDigitsDraft,
    };
    const ok = saveTattooPattern(species, nextConfig);
    setPattern(nextConfig);
    setEditing(false);
    setAnnouncement(
      ok
        ? `Saved ${species} ID pattern.`
        : 'Pattern active for this session only — device storage is full or blocked.'
    );
  };

  const handleClearPattern = () => {
    clearTattooPattern(species);
    setPattern(null);
    setEditing(false);
    setAnnouncement(`Cleared ${species} ID pattern.`);
  };

  const handleUseNext = () => {
    if (!suggestion || !showControls) return;
    onFillTattoo(suggestion);
    setAnnouncement(`Filled tattoo ${suggestion}`);
  };

  return (
    <div className="mt-1.5 space-y-2">
      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      {showControls && !editing && (
        <div className="flex flex-wrap items-center gap-2">
          {pattern && suggestion ? (
            <>
              <button
                type="button"
                onClick={handleUseNext}
                className="min-h-11 min-w-11 px-3 py-1.5 rounded-xl border border-[var(--workspace-sage)]/60 bg-[var(--workspace-sage-tint)] text-xs font-semibold text-[var(--workspace-ink)] hover:brightness-95 inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
              >
                <Hash className="w-3.5 h-3.5 text-[var(--workspace-sage)] shrink-0" aria-hidden="true" />
                <span className="font-mono">Use next: {suggestion}</span>
              </button>
              <button
                type="button"
                onClick={openEditor}
                className="min-h-11 min-w-11 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
              >
                <Pencil className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Edit pattern</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={openEditor}
              className="min-h-11 min-w-11 px-2.5 py-1.5 rounded-xl border border-dashed border-[var(--workspace-border)] text-xs font-medium text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
            >
              <Hash className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Set ID pattern</span>
            </button>
          )}
        </div>
      )}

      {showControls && editing && (
        <div
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              setEditing(false);
            }
          }}
          className="p-3 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--workspace-ink)]">
              {species} ID pattern
            </span>
            <button
              type="button"
              onClick={() => setEditing(false)}
              aria-label="Close ID pattern editor"
              className="min-h-11 min-w-11 rounded-lg hover:bg-[var(--workspace-subtle)] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            <div>
              <label
                htmlFor={`${baseId}-prefix`}
                className="block text-xs font-medium text-[var(--workspace-muted)] mb-1"
              >
                Prefix (optional, up to {MAX_TATTOO_PREFIX_LENGTH} chars)
              </label>
              <input
                id={`${baseId}-prefix`}
                type="text"
                maxLength={MAX_TATTOO_PREFIX_LENGTH}
                value={prefixDraft}
                onChange={(e) => setPrefixDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    handleSavePattern();
                  }
                }}
                placeholder="e.g. WC"
                className="w-full min-h-11 px-3 py-2 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-sm font-mono"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label
                htmlFor={`${baseId}-year`}
                className="min-h-11 inline-flex items-center gap-2 text-xs font-medium text-[var(--workspace-ink)] cursor-pointer"
              >
                <input
                  id={`${baseId}-year`}
                  type="checkbox"
                  checked={includeYearDraft}
                  onChange={(e) => setIncludeYearDraft(e.target.checked)}
                  className="w-4 h-4 accent-[var(--workspace-sage)]"
                />
                <span>Include 2-digit year</span>
              </label>

              <div className="flex items-center gap-2">
                <label
                  htmlFor={`${baseId}-digits`}
                  className="text-xs font-medium text-[var(--workspace-muted)]"
                >
                  Digits
                </label>
                <select
                  id={`${baseId}-digits`}
                  value={minDigitsDraft}
                  onChange={(e) => setMinDigitsDraft(e.target.value === '3' ? 3 : 2)}
                  className="min-h-11 px-2.5 py-1.5 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-sm font-mono"
                >
                  <option value={2}>2 (01)</option>
                  <option value={3}>3 (001)</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <label
                  htmlFor={`${baseId}-separator`}
                  className="text-xs font-medium text-[var(--workspace-muted)]"
                >
                  Separator
                </label>
                <select
                  id={`${baseId}-separator`}
                  value={separatorDraft}
                  onChange={(e) => setSeparatorDraft(e.target.value === '' ? '' : '-')}
                  className="min-h-11 px-2.5 py-1.5 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-sm font-mono"
                >
                  <option value="-">Dash (-)</option>
                  <option value="">None</option>
                </select>
              </div>
            </div>
          </div>

          <p className="text-xs text-[var(--workspace-muted)]">
            Example: <span className="font-mono text-[var(--workspace-ink)]">{previewExample}</span> ·
            Fills first unused number (skips active, archived, and sample tags).
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSavePattern}
              className="min-h-11 min-w-11 px-3.5 py-2 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
            >
              Save pattern
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="min-h-11 min-w-11 px-3 py-2 rounded-xl border border-[var(--workspace-border)] text-xs font-medium hover:bg-[var(--workspace-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
            >
              Cancel
            </button>
            {pattern && (
              <button
                type="button"
                onClick={handleClearPattern}
                className="min-h-11 min-w-11 px-3 py-2 rounded-xl text-xs font-medium text-[var(--workspace-muted)] hover:text-[var(--workspace-danger)] hover:bg-[var(--workspace-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
              >
                Remove
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
