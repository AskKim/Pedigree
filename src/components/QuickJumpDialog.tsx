/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The Quick-Jump Finder (`/` or `Ctrl/Cmd+K`, or the Find button). Type a
 * screen name, animal name, ear # / tattoo, open task, or memo pad to jump right there offline.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Lazy-loaded `QuickJumpDialog` (`src/components/QuickJumpDialog.tsx`).
 * Builds its active-only index lazily on mount so zero background indexing runs outside the dialog
 * and zero bytes from hidden modules are imported. Screen rows are gated through `isRouteEnabled`.
 */

import {
  CalendarCheck,
  Compass,
  CornerDownLeft,
  FileText,
  PawPrint,
  Search,
  X,
} from 'lucide-react';
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { usePlatformBridge } from '@app/PlatformBridgeContext';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import {
  collectSampleManagedAnimalIds,
  isAnimalArchived,
  isSameSpecies,
  isSampleSpeciesMemo,
  type WorkspaceSnapshot,
} from '../domain/models';
import {
  rankQuickJumpItems,
  type QuickJumpGroup,
  type QuickJumpItem,
} from '../domain/quickJumpIndex';
import { ROUTE_TITLES, type WorkspaceRoute } from '../hooks/workspaceStore/workspaceRoutes';

const ACTIVE_SCREEN_KEYWORDS: Readonly<Partial<Record<WorkspaceRoute, string>>> = Object.freeze({
  home: 'home workspace hub all species',
  dashboard: 'dashboard species hub overview pulse',
  herd: 'herd animals roster registry list',
  bench: 'bench mode fast entry weights bcs trims',
  breeding: 'breeding record pairings litters births due dates',
  growth: 'growth survival lab weights curves',
  tasks: 'tasks chores todo reminders due',
  'e-legs': 'e-legs certificates legs awards',
  calendar: 'calendar schedule dates events',
  pedigree: 'pedigree ancestry tree lineage chart',
  reports: 'reports printable rosters inventory summaries',
  memo: 'memo pad notes scratchpad',
  importExport: 'import export backups restore csv sync',
  settings: 'settings preferences appearance backup storage',
  development: 'development diagnostics offline errors',
});

const ALL_ROUTE_IDS = Object.keys(ROUTE_TITLES) as WorkspaceRoute[];

const GROUP_LABELS: Readonly<Record<QuickJumpGroup, string>> = Object.freeze({
  screen: 'Screen',
  animal: 'Animal',
  task: 'Task',
  note: 'Note',
});

type QuickJumpTarget =
  | { kind: 'screen'; route: WorkspaceRoute }
  | { kind: 'animal'; animalId: string; species: string; isCrossSpecies: boolean }
  | { kind: 'task'; taskId: string; species: string; isCrossSpecies: boolean }
  | { kind: 'note'; scope: 'all' | 'species'; species?: string; isCrossSpecies: boolean };

interface IndexedEntry {
  readonly item: QuickJumpItem;
  readonly target: QuickJumpTarget;
  readonly isSample?: boolean;
  readonly isCrossSpecies?: boolean;
  readonly switchSpeciesLabel?: string;
}

export interface QuickJumpDialogProps {
  snapshot: WorkspaceSnapshot;
  activeSpeciesName: string;
  isRouteEnabled: (route: string) => boolean;
  onClose: () => void;
  onSelectRoute: (route: WorkspaceRoute) => void;
  onSelectAnimal: (animalId: string, species: string, isCrossSpecies: boolean) => void;
  onSelectTask: (taskId: string, species: string, isCrossSpecies: boolean) => void;
  onSelectMemo: (scope: 'all' | 'species', species?: string, isCrossSpecies?: boolean) => void;
}

function GroupIcon({ group }: { group: QuickJumpGroup }) {
  if (group === 'screen') {
    return <Compass className="w-4 h-4 text-(--workspace-sage) shrink-0" aria-hidden="true" />;
  }
  if (group === 'animal') {
    return <PawPrint className="w-4 h-4 text-(--workspace-sage) shrink-0" aria-hidden="true" />;
  }
  if (group === 'task') {
    return <CalendarCheck className="w-4 h-4 text-(--workspace-sage) shrink-0" aria-hidden="true" />;
  }
  return <FileText className="w-4 h-4 text-(--workspace-sage) shrink-0" aria-hidden="true" />;
}

function stripLeadingHash(raw: string): string {
  return raw.replace(/^#+/, '').trim();
}

export function QuickJumpDialog({
  snapshot,
  activeSpeciesName,
  isRouteEnabled,
  onClose,
  onSelectRoute,
  onSelectAnimal,
  onSelectTask,
  onSelectMemo,
}: QuickJumpDialogProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const platformBridge = usePlatformBridge();
  const dialogRef = useAccessibleDialog<HTMLDivElement>({
    isOpen: true,
    onClose,
    initialFocusRef: inputRef,
  });

  // Android/native hardware Back closes the finder before unwinding routes (matches shell modal priority 10).
  useEffect(() => {
    return platformBridge.registerBackHandler(() => {
      onClose();
      return true;
    }, 10);
  }, [platformBridge, onClose]);

  const inputId = useId();
  const listboxId = useId();
  const optionPrefix = useId();

  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [activeIndex, setActiveIndex] = useState(0);

  // Build active-only items lazily once when the dialog opens (never on keystrokes outside dialog).
  const indexed = useMemo(() => {
    const items: QuickJumpItem[] = [];
    const byId = new Map<string, IndexedEntry>();

    // 1. Active screens only — hidden routes and disabled opt-in routes never appear.
    for (const route of ALL_ROUTE_IDS) {
      if (!isRouteEnabled(route)) continue;
      if (route === 'judge' && !snapshot.settings.enableJudgeNotebook) continue;
      const id = `screen:${route}`;
      const title = ROUTE_TITLES[route];
      const extraKeywords = ACTIVE_SCREEN_KEYWORDS[route] ?? '';
      const item: QuickJumpItem = {
        id,
        group: 'screen',
        title,
        subtitle: 'Open screen',
        keywords: `${route} ${title} ${extraKeywords}`.trim(),
      };
      items.push(item);
      byId.set(id, { item, target: { kind: 'screen', route } });
    }

    // 2. Animals (exclude deleted tombstones; label sample & archived clearly).
    if (isRouteEnabled('herd')) {
      const cagesEnabled = isRouteEnabled('cages');
      const sampleManagedIds = collectSampleManagedAnimalIds(snapshot.animals);
      const animalNameCounts = new Map<string, number>();
      const tattooCounts = new Map<string, number>();

      for (const animal of snapshot.animals) {
        if (animal.deletedAtIso) continue;
        const nameKey = animal.name.trim().toLowerCase();
        if (nameKey) animalNameCounts.set(nameKey, (animalNameCounts.get(nameKey) ?? 0) + 1);
        const cleanTattooKey = stripLeadingHash(animal.tattoo).toLowerCase();
        if (cleanTattooKey) {
          tattooCounts.set(cleanTattooKey, (tattooCounts.get(cleanTattooKey) ?? 0) + 1);
        }
      }

      for (const animal of snapshot.animals) {
        if (animal.deletedAtIso) continue;
        const rawTattoo = animal.tattoo.trim();
        const cleanTattoo = stripLeadingHash(rawTattoo);
        const name = animal.name.trim();
        const isSample = sampleManagedIds.has(animal.id);
        const archived = isAnimalArchived(animal);
        const isCrossSpecies =
          Boolean(activeSpeciesName) && !isSameSpecies(animal.species, activeSpeciesName);
        const hasDuplicateName = name !== '' && (animalNameCounts.get(name.toLowerCase()) ?? 0) > 1;
        const hasDuplicateTattoo =
          cleanTattoo !== '' && (tattooCounts.get(cleanTattoo.toLowerCase()) ?? 0) > 1;

        const statusLabel = archived
          ? animal.status === 'Sold' || animal.status === 'Deceased'
            ? `${animal.status} · Archived`
            : 'Archived'
          : animal.status;

        const subtitleParts: string[] = [animal.species, statusLabel];
        if (cleanTattoo) subtitleParts.push(`Ear #${cleanTattoo}`);
        if (hasDuplicateName || hasDuplicateTattoo) {
          if (animal.breed.trim()) subtitleParts.push(animal.breed.trim());
          if (animal.sex) subtitleParts.push(animal.sex);
          if (animal.birthDateIso && animal.birthDateIso.length >= 4) {
            subtitleParts.push(animal.birthDateIso.slice(0, 4));
          }
        }
        if (isSample) subtitleParts.push('Sample');

        const id = `animal:${animal.id}`;
        const item: QuickJumpItem = {
          id,
          group: 'animal',
          title: name || (cleanTattoo ? `Ear #${cleanTattoo}` : 'Unnamed animal'),
          subtitle: subtitleParts.join(' · '),
          keywords: [
            name,
            cleanTattoo,
            cleanTattoo ? `#${cleanTattoo}` : '',
            rawTattoo && rawTattoo !== cleanTattoo ? rawTattoo : '',
            animal.species,
            animal.breed,
            animal.variety,
            animal.sex,
            animal.status,
            animal.registrationNumber,
            cagesEnabled ? animal.cageLocation : '',
            archived ? 'archived' : '',
            isSample ? 'sample' : '',
          ]
            .filter(Boolean)
            .join(' '),
          species: animal.species,
        };
        items.push(item);
        byId.set(id, {
          item,
          target: {
            kind: 'animal',
            animalId: animal.id,
            species: animal.species,
            isCrossSpecies,
          },
          isSample,
          isCrossSpecies,
          switchSpeciesLabel: isCrossSpecies ? `Switch to ${animal.species}` : undefined,
        });
      }
    }

    // 3. Open tasks (when the tasks module is enabled).
    if (isRouteEnabled('tasks')) {
      const ignoredIds = new Set(snapshot.settings.ignoredTaskIds ?? []);
      for (const task of snapshot.tasks) {
        if (task.completed || ignoredIds.has(task.id)) continue;
        const isCrossSpecies =
          Boolean(activeSpeciesName) && !isSameSpecies(task.species, activeSpeciesName);
        const subtitleParts: string[] = [
          task.species,
          task.dueDateIso ? `Due ${task.dueDateIso}` : 'No due date',
        ];
        if (task.linkedAnimalName.trim()) subtitleParts.push(task.linkedAnimalName.trim());

        const id = `task:${task.id}`;
        const item: QuickJumpItem = {
          id,
          group: 'task',
          title: task.title.trim() || 'Untitled task',
          subtitle: subtitleParts.join(' · '),
          keywords: [
            task.title,
            task.species,
            task.category,
            task.priority,
            task.dueDateIso,
            task.linkedAnimalName,
          ]
            .filter(Boolean)
            .join(' '),
          species: task.species,
        };
        items.push(item);
        byId.set(id, {
          item,
          target: {
            kind: 'task',
            taskId: task.id,
            species: task.species,
            isCrossSpecies,
          },
          isCrossSpecies,
          switchSpeciesLabel: isCrossSpecies ? `Switch to ${task.species}` : undefined,
        });
      }
    }

    // 4. Memo notes (when the memo module is enabled).
    if (isRouteEnabled('memo')) {
      const allMemo = (snapshot.settings.allSpeciesMemoText ?? '').trim();
      if (allMemo) {
        const id = 'note:all-species';
        const allMemoSnippet = allMemo.slice(0, 240).replace(/\s+/g, ' ');
        const item: QuickJumpItem = {
          id,
          group: 'note',
          title: 'All Species Memo',
          subtitle: 'Shared memo pad',
          keywords: `memo note all species ${allMemoSnippet}`,
        };
        items.push(item);
        byId.set(id, {
          item,
          target: { kind: 'note', scope: 'all', isCrossSpecies: false },
        });
      }

      for (const profile of snapshot.speciesProfiles) {
        const memo = (profile.memoText ?? '').trim();
        if (!memo) continue;
        const isSample = isSampleSpeciesMemo(profile.name, profile.memoText);
        const isCrossSpecies =
          Boolean(activeSpeciesName) && !isSameSpecies(profile.name, activeSpeciesName);
        const subtitleParts: string[] = [profile.name, 'Memo pad'];
        if (isSample) subtitleParts.push('Sample');

        const id = `note:species:${profile.id}`;
        const memoSnippet = memo.slice(0, 240).replace(/\s+/g, ' ');
        const item: QuickJumpItem = {
          id,
          group: 'note',
          title: `${profile.name} Memo`,
          subtitle: subtitleParts.join(' · '),
          keywords: `memo note ${profile.name} ${isSample ? 'sample ' : ''}${memoSnippet}`,
          species: profile.name,
        };
        items.push(item);
        byId.set(id, {
          item,
          target: {
            kind: 'note',
            scope: 'species',
            species: profile.name,
            isCrossSpecies,
          },
          isSample,
          isCrossSpecies,
          switchSpeciesLabel: isCrossSpecies ? `Switch to ${profile.name}` : undefined,
        });
      }
    }

    return { items, byId };
  }, [snapshot, activeSpeciesName, isRouteEnabled]);

  const results = useMemo(
    () => rankQuickJumpItems(indexed.items, deferredQuery, 25),
    [indexed.items, deferredQuery]
  );

  // Reset highlight to top match whenever the ranked result list updates for a new query.
  useEffect(() => {
    setActiveIndex(0);
  }, [deferredQuery]);

  const clampedIndex = results.length === 0 ? -1 : Math.min(activeIndex, results.length - 1);
  const activeOptionId =
    clampedIndex >= 0 ? `${optionPrefix}-${clampedIndex}` : undefined;
  const trimmedQuery = deferredQuery.trim();

  const handleSelectItem = (item: QuickJumpItem) => {
    const entry = indexed.byId.get(item.id);
    if (!entry) return;
    onClose();
    const { target } = entry;
    if (target.kind === 'screen') {
      onSelectRoute(target.route);
    } else if (target.kind === 'animal') {
      onSelectAnimal(target.animalId, target.species, target.isCrossSpecies);
    } else if (target.kind === 'task') {
      onSelectTask(target.taskId, target.species, target.isCrossSpecies);
    } else {
      onSelectMemo(target.scope, target.species, target.isCrossSpecies);
    }
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      if (results.length === 0) return;
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      if (results.length === 0) return;
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
    } else if (event.key === 'Enter') {
      const liveResults =
        query === deferredQuery ? results : rankQuickJumpItems(indexed.items, query, 25);
      const targetIndex = query === deferredQuery ? clampedIndex : liveResults.length > 0 ? 0 : -1;
      if (targetIndex < 0) return;
      const selected = liveResults[targetIndex];
      if (!selected) return;
      event.preventDefault();
      handleSelectItem(selected);
    }
  };

  // Scroll the keyboard-highlighted row into view cleanly without forced motion.
  useEffect(() => {
    if (clampedIndex < 0 || typeof document === 'undefined') return;
    const optionEl = document.getElementById(`${optionPrefix}-${clampedIndex}`);
    if (optionEl && typeof optionEl.scrollIntoView === 'function') {
      optionEl.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    }
  }, [clampedIndex, optionPrefix]);

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Quick jump finder"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 kb-overlay z-(--z-modal) bg-black/60 backdrop-blur-xs flex items-start justify-center pt-3 sm:pt-12 px-3 pb-4 overflow-x-hidden"
    >
      <div className="bg-(--workspace-surface) border border-(--workspace-border) rounded-2xl shadow-2xl w-full max-w-xl max-h-[82vh] flex flex-col overflow-hidden focus:outline-none">
        {/* Search Header — anchored near top so Android keyboard never hides results */}
        <div className="flex items-center gap-2 px-3 py-2 border-b border-(--workspace-border)">
          <Search
            className="w-5 h-5 text-(--workspace-muted) shrink-0 ml-1"
            aria-hidden="true"
          />
          <label htmlFor={inputId} className="sr-only">
            Search animals, tasks, and screens
          </label>
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            aria-autocomplete="list"
            aria-label="Search animals, tasks, and screens"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Find screen, animal, ear #, task, or memo…"
            className="min-h-12 flex-1 min-w-0 bg-transparent text-sm sm:text-base text-(--workspace-ink) placeholder:text-(--workspace-muted) focus:outline-none focus-visible:ring-2 focus-visible:ring-(--workspace-sage) rounded-lg px-1"
          />
          {query !== '' && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="min-h-11 min-w-11 rounded-lg hover:bg-(--workspace-subtle) flex items-center justify-center text-(--workspace-muted) hover:text-(--workspace-ink) shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--workspace-sage)"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick jump finder"
            className="min-h-11 min-w-11 rounded-lg hover:bg-(--workspace-subtle) flex items-center justify-center text-(--workspace-muted) hover:text-(--workspace-ink) shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--workspace-sage)"
          >
            <span className="sr-only">Close</span>
            <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded border border-(--workspace-border) bg-(--workspace-canvas) font-mono text-[10px] font-semibold text-(--workspace-muted)">
              Esc
            </kbd>
            <X className="w-4 h-4 sm:hidden" aria-hidden="true" />
          </button>
        </div>

        {/* Live Region Status */}
        <div role="status" aria-live="polite" className="sr-only">
          {results.length === 0
            ? `No matches for '${trimmedQuery}'. Try an ear #, name, or screen.`
            : `${results.length} ${results.length === 1 ? 'result' : 'results'} shown`}
        </div>

        {/* Results List — keep listbox mounted so aria-controls always resolves cleanly */}
        <div
          id={listboxId}
          role="listbox"
          aria-label="Quick jump results"
          className={
            results.length === 0
              ? 'px-4 py-8 text-center text-sm text-(--workspace-muted)'
              : 'flex-1 overflow-y-auto scrollbar-themed divide-y divide-(--workspace-border)'
          }
        >
          {results.length === 0 ? (
            <div>{`No matches for '${trimmedQuery}'. Try an ear #, name, or screen.`}</div>
          ) : (
            results.map((item, idx) => {
              const isSelected = idx === clampedIndex;
              const entry = indexed.byId.get(item.id);
              return (
                <button
                  key={item.id}
                  id={`${optionPrefix}-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => handleSelectItem(item)}
                  className={`w-full min-h-12 px-3.5 py-2.5 text-left flex items-center gap-3 border-l-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--workspace-sage) ${
                    isSelected
                      ? 'bg-(--workspace-sage-tint) border-(--workspace-sage) text-(--workspace-ink)'
                      : 'bg-transparent border-transparent text-(--workspace-ink) hover:bg-(--workspace-subtle)'
                  }`}
                >
                  <GroupIcon group={item.group} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span
                        className={`text-sm truncate ${
                          isSelected ? 'font-semibold' : 'font-medium'
                        }`}
                      >
                        {item.title}
                      </span>
                      {entry?.isSample && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded border border-(--workspace-border) bg-(--workspace-canvas) text-[10px] font-semibold text-(--workspace-muted)">
                          Sample
                        </span>
                      )}
                      {entry?.switchSpeciesLabel && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded border border-(--workspace-sage)/50 bg-(--workspace-sage-tint) text-[10px] font-semibold text-(--workspace-ink)">
                          {entry.switchSpeciesLabel}
                        </span>
                      )}
                    </div>
                    {item.subtitle && (
                      <div className="text-xs text-(--workspace-muted) truncate">
                        {item.subtitle}
                      </div>
                    )}
                  </div>
                  <span className="shrink-0 px-2 py-0.5 rounded-md border border-(--workspace-border) bg-(--workspace-canvas) text-[10px] font-semibold uppercase tracking-wide text-(--workspace-muted)">
                    {GROUP_LABELS[item.group]}
                  </span>
                  {isSelected && (
                    <CornerDownLeft
                      className="w-3.5 h-3.5 text-(--workspace-sage) shrink-0 hidden sm:block"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Compact Footer Hint */}
        <div className="hidden sm:flex items-center justify-between gap-3 px-3.5 py-2 border-t border-(--workspace-border) bg-(--workspace-canvas) text-[11px] text-(--workspace-muted)">
          <span className="flex items-center gap-2">
            <span>
              <kbd className="px-1 py-0.5 rounded border border-(--workspace-border) bg-(--workspace-surface) font-mono text-[10px]">
                ↑↓
              </kbd>{' '}
              move
            </span>
            <span>
              <kbd className="px-1 py-0.5 rounded border border-(--workspace-border) bg-(--workspace-surface) font-mono text-[10px]">
                Enter
              </kbd>{' '}
              open
            </span>
            <span>
              <kbd className="px-1 py-0.5 rounded border border-(--workspace-border) bg-(--workspace-surface) font-mono text-[10px]">
                Esc
              </kbd>{' '}
              close
            </span>
          </span>
          <span>
            {trimmedQuery === ''
              ? 'Active screens first'
              : `${results.length} ${results.length === 1 ? 'match' : 'matches'}`}
          </span>
        </div>
      </div>
    </div>
  );
}
