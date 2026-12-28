/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Read-only Source Breeders directory aggregated from `Animal.breederName` (WO-51).
 * Never creates CRM contacts and never mixes in `ownerName` / `buyerName`.
 */

import { ChevronDown, ChevronRight, ExternalLink, Search, Sprout } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import {
  buildSourceBreederDirectory,
  filterSourceBreeders,
} from '../../domain/sourceBreederDirectory';
import type { CrmBindings } from './crmTypes';

const INITIAL_ANIMALS_PER_FARM = 25;

export function SourceBreedersPanel({
  bindings,
}: {
  bindings: Pick<CrmBindings, 'activeTab' | 'animals' | 'onOpenAnimal' | 'speciesName'>;
}) {
  const { activeTab, animals, onOpenAnimal, speciesName } = bindings;
  const searchInputId = useId();
  const [query, setQuery] = useState('');
  const [expandedKeys, setExpandedKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [showAllKeys, setShowAllKeys] = useState<ReadonlySet<string>>(() => new Set());

  const directory = useMemo(
    () => buildSourceBreederDirectory(animals, { activeSpecies: speciesName }),
    [animals, speciesName]
  );

  const filtered = useMemo(
    () => filterSourceBreeders(directory, query),
    [directory, query]
  );

  if (activeTab !== 'source_breeders') return null;

  const toggleExpanded = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const expandAllAnimalsForFarm = (key: string) => {
    setShowAllKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  return (
    <section aria-label="Source breeders directory" className="space-y-4">
      <div className="space-y-1">
        <label
          htmlFor={searchInputId}
          className="block text-xs font-medium text-[var(--workspace-ink)]"
        >
          Search source breeders, animals, or tattoos
        </label>
        <div className="relative">
          <Search
            className="w-4 h-4 text-[var(--workspace-muted)] absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            id={searchInputId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by farm name, animal name, or tattoo..."
            className="w-full min-h-11 pl-9 pr-3 py-1.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs text-[var(--workspace-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
          />
        </div>
        <p role="status" aria-live="polite" className="text-[11px] text-[var(--workspace-muted)]">
          Showing {filtered.length} of {directory.length} source{' '}
          {directory.length === 1 ? 'breeder' : 'breeders'} (read-only from animal breeder names).
        </p>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--workspace-border)] bg-[var(--workspace-canvas)] p-6 text-center space-y-2">
          <Sprout className="w-6 h-6 mx-auto text-[var(--workspace-muted)]" aria-hidden="true" />
          <p className="text-sm font-medium text-[var(--workspace-ink)]">
            {directory.length === 0
              ? 'No source breeders recorded yet'
              : 'No source breeders match your search'}
          </p>
          <p className="text-xs text-[var(--workspace-muted)]">
            {directory.length === 0
              ? 'Add a Breeder name on animal or pedigree records and they will appear here automatically without creating CRM contacts.'
              : 'Try a shorter name or clear the search box.'}
          </p>
          {directory.length > 0 && query.trim().length > 0 && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="min-h-11 px-3.5 py-1.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-xs font-medium text-[var(--workspace-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
            >
              Clear search
            </button>
          )}
        </div>
      ) : (
        <ul className="space-y-2">
          {filtered.map((entry, idx) => {
            const isExpanded = expandedKeys.has(entry.key);
            const showAll = showAllKeys.has(entry.key);
            const visibleAnimals = showAll
              ? entry.animals
              : entry.animals.slice(0, INITIAL_ANIMALS_PER_FARM);
            const hiddenCount = entry.animals.length - visibleAnimals.length;
            const panelId = `${searchInputId}-panel-${idx}`;

            return (
              <li
                key={entry.key}
                className="rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  aria-controls={panelId}
                  onClick={() => toggleExpanded(entry.key)}
                  className="w-full min-h-11 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-[var(--workspace-subtle)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--workspace-sage)]"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4 shrink-0 text-[var(--workspace-muted)]" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="w-4 h-4 shrink-0 text-[var(--workspace-muted)]" aria-hidden="true" />
                    )}
                    <span className="font-semibold text-sm text-[var(--workspace-ink)] break-words min-w-0">
                      {entry.displayName}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--workspace-muted)]">
                    <span className="font-semibold text-[var(--workspace-ink)]">
                      {entry.totalCount} total
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{entry.activeCount} Active</span>
                    <span aria-hidden="true">·</span>
                    <span>{entry.archivedCount} Archived</span>
                    <span aria-hidden="true">·</span>
                    <span>{entry.ancestorCount} Ancestor</span>
                  </div>
                </button>

                {isExpanded && (
                  <div
                    id={panelId}
                    className="border-t border-[var(--workspace-border)] bg-[var(--workspace-surface)] px-3.5 py-2.5 space-y-2"
                  >
                    <ul className="divide-y divide-[var(--workspace-border)]">
                      {visibleAnimals.map((animal) => (
                        <li key={animal.id} className="py-1">
                          <button
                            type="button"
                            onClick={() => onOpenAnimal(animal.id)}
                            className="w-full min-h-11 px-2 py-1.5 rounded-lg flex flex-wrap items-center justify-between gap-2 text-left text-xs hover:bg-[var(--workspace-subtle)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--workspace-sage)]"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="font-semibold text-[var(--workspace-ink)]">
                                {animal.name}
                              </span>
                              <span className="ml-2 text-[var(--workspace-muted)]">
                                {animal.tattoo || 'No ID'}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1.5 shrink-0">
                              {animal.isAncestorOnly ? (
                                <span className="px-2 py-0.5 rounded bg-[var(--workspace-subtle)] border border-[var(--workspace-border)] text-[10px] font-medium text-[var(--workspace-muted)]">
                                  Ancestor
                                </span>
                              ) : animal.isArchived ? (
                                <span className="px-2 py-0.5 rounded bg-[var(--workspace-subtle)] border border-[var(--workspace-border)] text-[10px] font-medium text-[var(--workspace-muted)]">
                                  Archived
                                </span>
                              ) : null}
                              <ExternalLink
                                className="w-3.5 h-3.5 text-[var(--workspace-sage)]"
                                aria-hidden="true"
                              />
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    {hiddenCount > 0 && (
                      <button
                        type="button"
                        onClick={() => expandAllAnimalsForFarm(entry.key)}
                        className="min-h-11 w-full px-3 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] text-xs font-medium text-[var(--workspace-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
                      >
                        + {hiddenCount} more
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
