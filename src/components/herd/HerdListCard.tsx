/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The herd list card — the empty state, the select-all row, the virtualised
 * animal rows with their photos and badges, and the "viewing x–y of z" footer.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Section extracted verbatim from `HerdScreen.tsx` on 2026-12-02 (IMP-559). The screen owns the
 * windowing, the ticked-id set and the row handlers; this module renders the same element tree and
 * keeps the same guards and formatting.
 */
/** List scroll offset saved when a herd row opens its animal record, restored on Back. */
export const herdListScrollMemory = { top: 0 };

import React, { useEffect, useState } from 'react';
import { AlertTriangle, ShieldAlert, Tag } from 'lucide-react';
import { isAppRouteEnabled } from '../../app/ModuleHider';
import { useVirtualWindow } from '@utils/useVirtualWindow';
import type { ActiveSpeciesData } from '../../hooks/workspaceStore/storeFacades';
import type { Animal, WorkspaceSnapshot } from '../../domain/models';
import {
  formatBreedVariety,
  formatCurrencyCents,
  formatReadableDate,
  formatSexForSpecies,
  formatWeight,
  doesAnimalNeedAttention,
  getCullKind,
  isAnimalArchived,
  isAnimalAvailableForSale,
  normalizeOwnershipType,
  todayDateIso,
} from '../../domain/models';
import { resolveAnimalAgeBadge } from '../../domain/ageBadge';
import type { AnimalCarrierLineageAnalysis } from '../../domain/carrierGenetics';
import type { AnimalWithdrawalEvaluation } from '../../domain/alerts';
import type { HerdScreenStore } from '../herdScreenStoreProps';
import type { HerdStatusFilter } from './useHerdFilterState';
import { isAnimalPhotoStale } from './herdSelectors';
import { hasVeryLongWord } from '../../utils/browserUiHelpers';

const SHARED_CLASS_1 = 'min-h-11 px-4 py-1.5 rounded-lg border border-[var(--workspace-border)] hover:bg-[var(--workspace-subtle)] text-xs font-medium';
const SHARED_CLASS_2 = 'text-[11px] font-semibold text-[var(--workspace-terracotta)] shrink-0';
const SHARED_CLASS_3 = 'min-w-11 min-h-11 accent-[var(--workspace-sage)]';

interface HerdListCardProps {
  allShownChecked: boolean;
  animals: Animal[];
  carrierAnalysisById: Map<string, AnimalCarrierLineageAnalysis>;
  checkedIdSet: Set<string>;
  conflictsByAnimalId: ActiveSpeciesData['conflictsByAnimalId'];
  effectiveWeightUnit: ReturnType<typeof import('../../domain/models').resolveSpeciesWeightUnit>;
  filteredAnimals: Animal[];
  hasActiveHerdFilters: boolean;
  herdVirtual: ReturnType<typeof useVirtualWindow>;
  pedigreeKnown3GenById?: ReadonlyMap<string, number>;
  photosByAnimalId: ActiveSpeciesData['photosByAnimalId'];
  primaryPhotoByAnimalId: ActiveSpeciesData['primaryPhotoByAnimalId'];
  query: string;
  setQuery: React.Dispatch<React.SetStateAction<string>>;
  settings: WorkspaceSnapshot['settings'];
  speciesProfile: ActiveSpeciesData['speciesProfile'];
  statusFilter: HerdStatusFilter;
  onResetHerdFilters: () => void;
  store: HerdScreenStore;
  toggleChecked: (id: string) => void;
  toggleSelectAllShown: () => void;
  visibleAnimals: Animal[];
  visibleCoiByAnimalId: ActiveSpeciesData['coiByAnimalId'];
  withdrawalByAnimalId: Map<string, AnimalWithdrawalEvaluation>;
  isSampleAnimal: (animal: { id: string; createdAt?: string; updatedAt?: string }) => boolean;
  setEditingAnimal: React.Dispatch<React.SetStateAction<Animal | null>>;
  setShowAnimalModal: React.Dispatch<React.SetStateAction<boolean>>;
}

export function HerdListCard({
  allShownChecked,
  animals,
  carrierAnalysisById,
  checkedIdSet,
  conflictsByAnimalId,
  effectiveWeightUnit,
  filteredAnimals,
  hasActiveHerdFilters,
  herdVirtual,
  pedigreeKnown3GenById,
  photosByAnimalId,
  primaryPhotoByAnimalId,
  query,
  setQuery,
  settings,
  speciesProfile,
  statusFilter,
  onResetHerdFilters,
  store,
  toggleChecked,
  toggleSelectAllShown,
  visibleAnimals,
  visibleCoiByAnimalId,
  withdrawalByAnimalId,
  isSampleAnimal,
  setEditingAnimal,
  setShowAnimalModal,
}: HerdListCardProps) {
  const speciesName = speciesProfile.name.toLowerCase();
  const todayIso = todayDateIso();
  const showPedigreeCompleteness =
    isAppRouteEnabled('pedigree') && settings.showShowBreederTerms !== false;
  const [announcedCount, setAnnouncedCount] = useState('');
  useEffect(() => {
    const count = filteredAnimals.length;
    const timer = window.setTimeout(() => {
      setAnnouncedCount(`${count} ${count === 1 ? 'animal' : 'animals'}`);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [filteredAnimals.length]);
  // Why a row matched when its name and ear number did not (notes often name a parent).
  const matchedFields = (a: Animal): string[] => {
    const q = query.trim().toLowerCase();
    if (!q || a.name.toLowerCase().includes(q) || a.tattoo.toLowerCase().includes(q)) return [];
    const fields: string[] = [];
    if (a.breed.toLowerCase().includes(q)) fields.push('breed');
    if (a.variety.toLowerCase().includes(q)) fields.push('variety');
    if (a.registrationNumber.toLowerCase().includes(q)) fields.push('registration');
    if (a.grandChampionNumber.toLowerCase().includes(q)) fields.push('GC number');
    if ((a.notes || '').toLowerCase().includes(q)) fields.push('notes');
    if (cagesEnabled && a.cageLocation.toLowerCase().includes(q)) fields.push('cage');
    return fields;
  };
  const cagesEnabled = isAppRouteEnabled('cages');
  // The Archived list can be empty because nothing was archived yet, not because the herd is
  // empty; that is a different sentence and a different control.
  const nothingArchived = statusFilter === 'Archived' && !animals.some(isAnimalArchived);
  return (
    <>
  <div className="max-sm:order-4 bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl overflow-hidden">
    {filteredAnimals.length === 0 ? (
      <div className="p-8 text-center space-y-3">
        <p className="text-sm text-(--workspace-muted)">
          {/* An empty herd is not a filter result: the sentence should say what to do first. */}
          {nothingArchived && !query.trim()
            ? `No ${speciesName} has been archived yet. Open a ${speciesName} and press Move to Archived to keep its record here.`
            : animals.length === 0
            ? `No ${speciesName} in your herd yet. Add the first one to start.`
            : query.trim()
            ? `No ${speciesName} animals match this filter. Change the search, or clear it to see all your ${speciesName}s.`
            : `No ${speciesName} animals match this filter. Change the Herd Status, sex, age or breed filter above, or press Reset Herd Filters to see all ${speciesName}s.`}
        </p>
        {animals.length > 0 && query.trim() && (
          <button
            type="button"
            onClick={() => setQuery('')}
            className={SHARED_CLASS_1}
          >
            Clear Search &ldquo;{query.trim()}&rdquo;
          </button>
        )}
        {animals.length > 0 && query.trim() && hasActiveHerdFilters && (
          <button
            type="button"
            onClick={onResetHerdFilters}
            className={SHARED_CLASS_1}
          >
            Reset Herd Filters
          </button>
        )}
        {animals.length > 0 && !query.trim() && !nothingArchived && (
          <button
            type="button"
            onClick={onResetHerdFilters}
            className={SHARED_CLASS_1}
          >
            Reset Herd Filters
          </button>
        )}
        {animals.length === 0 && !nothingArchived && (
          <button
            type="button"
            onClick={() => {
              setEditingAnimal(null);
              setShowAnimalModal(true);
            }}
            className="min-h-11 px-4 py-2 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold"
          >
            Add {speciesProfile.name}
          </button>
        )}
      </div>
    ) : (
      <>
        <div className="max-sm:py-0 px-4 py-1 sm:py-2.5 border-b border-[var(--workspace-border)] bg-[var(--workspace-canvas)]/50 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 sm:gap-2 text-xs text-(--workspace-muted)">
          <label style={{ minWidth: 44, minHeight: 44 }} className="inline-flex items-center gap-2.5 cursor-pointer font-medium text-[var(--workspace-ink)]">
            <input
              type="checkbox"
              checked={allShownChecked}
              onChange={toggleSelectAllShown}
              className={SHARED_CLASS_3}
            />
            <span>Select All Shown ({filteredAnimals.length})</span>
          </label>
          <div className="hidden sm:flex flex-wrap items-center gap-3">
            <span className="hidden sm:inline">Tap any animal row to open its full page</span>
          </div>
          <span className="sm:hidden">Tap a row to open</span>
        </div>

        <div
          ref={herdVirtual.scrollContainerRef}
          role="region"
          tabIndex={0}
          aria-label={`${speciesProfile.name} herd list`}
        >
          {herdVirtual.windowRange.paddingTop > 0 && (
            <div
              aria-hidden="true"
              style={{ height: `${herdVirtual.windowRange.paddingTop}px` }}
            />
          )}
          <div className="divide-y divide-[var(--workspace-border)]">
            {visibleAnimals.map((a, localIdx) => {
              const rowIndex = herdVirtual.windowRange.startIndex + localIdx;
              const isChecked = checkedIdSet.has(a.id);
              const isArch = isAnimalArchived(a);
              const statusLabel = a.deletedAtIso ? 'Deleted' : a.status;
              const coi = visibleCoiByAnimalId.get(a.id);
              const coverPhoto = primaryPhotoByAnimalId.get(a.id);
              const animalPhotos = photosByAnimalId.get(a.id);
              const photoCount = animalPhotos?.length || 0;
              const isPhotoStale = photoCount > 0 && isAnimalPhotoStale(animalPhotos, todayIso);
              const known3GenRaw = showPedigreeCompleteness ? pedigreeKnown3GenById?.get(a.id) : undefined;
              const known3Gen =
                typeof known3GenRaw === 'number' && Number.isFinite(known3GenRaw)
                  ? Math.max(0, Math.min(14, Math.trunc(known3GenRaw)))
                  : undefined;
              const sexColor = isChecked
                ? 'text-[var(--workspace-ink)]'
                : a.sex === 'Male'
                ? 'text-[var(--workspace-slate)]'
                : a.sex === 'Female'
                ? 'text-[var(--workspace-terracotta)]'
                : 'text-(--workspace-muted)';

              // One string for the line under the name, so its tooltip can never drift from its
              // text: the phone wraps the whole line, and the tooltip stays the desktop courtesy.
              const breedVariety = formatBreedVariety(a.breed, a.variety);
              const sexLabel = formatSexForSpecies(a.sex, speciesProfile);
              const ownership = normalizeOwnershipType(a.ownershipType);
              const cullKind = getCullKind(a);
              let rowSubtitle = `${sexLabel}${breedVariety ? ` · ${breedVariety}` : ''} · ${statusLabel}`;
              if (ownership !== 'Owned') rowSubtitle += ` · ${ownership}`;
              if (cullKind) rowSubtitle += ` · ${cullKind === 'Hard' ? 'Hard cull (terminal)' : 'Soft cull (to sell)'}`;
              if (a.offloadedColdKey) rowSubtitle += ' · Offloaded animal';
              if (cagesEnabled && a.cageLocation) rowSubtitle += ` · ${a.cageLocation}`;
              const ageBadge = resolveAnimalAgeBadge(a, todayIso);

              return (
                <div
                  key={a.id}
                  ref={herdVirtual.measureRowRef(rowIndex)}
                  className={`hr flex items-center gap-3 px-4 py-3 transition-colors ${
                    isChecked
                      ? 'bg-[var(--workspace-sage-tint)]/60'
                      : 'hover:bg-[var(--workspace-subtle)]/40'
                  }`}
                >
                  <label
                    style={{ minWidth: 44, minHeight: 44 }}
                    className="flex items-center justify-center cursor-pointer shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleChecked(a.id)}
                      aria-label={`Select ${a.name}`}
                      className={SHARED_CLASS_3}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      herdListScrollMemory.top = window.scrollY;
                      store.setSelectedAnimalId(a.id);
                    }}
                    aria-label={`Open ${a.name}`}
                    // `flex-wrap`: at 320px the weight column would leave the name about five
                    // characters wide, so it drops to its own line there. The row, the tap target
                    // and the badge line are unchanged.
                    className="hm flex-1 text-left flex flex-wrap items-center justify-between gap-3 min-w-0 min-h-[44px]"
                  >
                    <div className="hb flex items-center gap-3 min-w-0">
                      <div className="ha relative w-10 h-10 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] overflow-hidden flex items-center justify-center shrink-0">
                        {coverPhoto && (coverPhoto.thumbnailDataUrl || coverPhoto.dataUrl) ? (
                          <img
                            src={coverPhoto.thumbnailDataUrl || coverPhoto.dataUrl}
                            alt={a.name}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span aria-hidden="true" className={`font-display text-sm font-semibold ${sexColor}`}>
                            {(a.name || '?').charAt(0).toUpperCase()}
                          </span>
                        )}
                        {photoCount > 1 && (
                          <span className="absolute bottom-0 right-0 px-1 rounded-tl-md bg-black/75 text-white font-mono text-[9px] leading-tight">
                            {photoCount}
                          </span>
                        )}
                      </div>

                      {/* `flex-1`: the name column takes the width the avatar and the weight
                          column leave, instead of shrinking to its min-content width and letting
                          the status badges eat it. That is what keeps a real name on two lines. */}
                      <div className="ht flex-1 min-w-0">
                        <div className="hf flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span
                            title={a.name}
                            // `basis-full` gives the name its own line on a phone, so the status
                            // badges cannot squeeze it into a two-character column; from `sm` up the
                            // row is wide enough to keep the one-line layout it had.
                            className={`hn font-medium text-sm break-words line-clamp-3 basis-full sm:basis-auto sm:line-clamp-1${hasVeryLongWord(a.name) ? ' hlong' : ''}`}
                          >
                            {a.name}
                          </span>
                          {a.tattoo && (
                            <span className="hg font-mono text-xs text-(--workspace-muted) shrink-0">
                              {a.tattoo}
                            </span>
                          )}
                          {isArch && (
                            <span className="text-[11px] font-medium text-(--workspace-muted) shrink-0">
                              · {a.deletedAtIso ? 'Deleted' : 'Archived'}
                            </span>
                          )}
                          {isSampleAnimal(a) && (
                            <span
                              title="This animal belongs to the built-in sample herd"
                              className="text-[11px] font-semibold text-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] border border-[var(--workspace-sage)]/40 rounded-md px-1.5 py-0.5 shrink-0"
                            >
                              Sample
                            </span>
                          )}
                          {isAnimalAvailableForSale(a) && (
                            <span className="text-[11px] font-semibold text-[var(--workspace-sage)] inline-flex items-center gap-1 shrink-0 font-mono tabular-nums">
                              · <Tag className="w-3 h-3" aria-hidden="true" />
                              For Sale
                              {(a.askingPriceCents ?? 0) > 0
                                ? ` (${formatCurrencyCents(a.askingPriceCents, settings.currencyCode)})`
                                : ''}
                            </span>
                          )}
                          {a.needsFixLater && (
                            <span
                              title="Another animal shares this ear number; edit the number to clear this marker"
                              className={SHARED_CLASS_2}
                            >
                              · ID to fix
                            </span>
                          )}
                          {doesAnimalNeedAttention(a) && (
                            <span className={SHARED_CLASS_2}>
                              · Needs Attention
                            </span>
                          )}
                          {(() => {
                            const rowWithdrawal = withdrawalByAnimalId.get(a.id);
                            if (!rowWithdrawal?.isActive) return null;
                            return (
                              <span
                                title={`Medication: ${rowWithdrawal.medicationSummary}`}
                                className="text-[11px] font-semibold text-[var(--workspace-terracotta)] inline-flex items-center gap-1 shrink-0 font-mono tabular-nums"
                              >
                                · <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                                Withdrawal: {rowWithdrawal.shortCountdownLabel} (clears{' '}
                                {formatReadableDate(rowWithdrawal.clearDateIso)})
                              </span>
                            );
                          })()}
                          {(() => {
                            const rowConflict = conflictsByAnimalId.get(a.id);
                            if (!rowConflict?.hasAnyConflict) return null;
                            if (rowConflict.hasActiveConflict) {
                              return (
                                <span
                                  title={rowConflict.headlineReasons.join('; ')}
                                  className="text-[11px] font-semibold text-[var(--workspace-terracotta)] inline-flex items-center gap-1 shrink-0"
                                >
                                  · <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                                  Conflict Alert
                                </span>
                              );
                            }
                            return (
                              <span
                                title={rowConflict.headlineReasons.join('; ')}
                                className="text-[11px] font-medium text-[var(--workspace-terracotta)]/80 inline-flex items-center gap-1 shrink-0"
                              >
                                · <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                                Soft Warning (Ignored)
                              </span>
                            );
                          })()}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5">
                          <div
                            title={rowSubtitle}
                            className="hs min-w-0 text-xs text-(--workspace-muted) break-words whitespace-normal"
                          >
                            <span className={`font-medium ${sexColor}`}>{sexLabel}</span>
                            {rowSubtitle.slice(sexLabel.length)}
                          </div>
                          {ageBadge && (
                            <span
                              aria-label={ageBadge.spokenLabel}
                              title={ageBadge.spokenLabel}
                              className="inline-flex items-center px-1.5 py-0.5 rounded-md border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-xs font-mono font-medium text-[var(--workspace-ink)] tabular-nums shrink-0 leading-tight"
                            >
                              <span aria-hidden="true">{ageBadge.shortLabel}</span>
                            </span>
                          )}
                          {isPhotoStale && (
                            <span
                              title="Newest photo is more than 6 months old"
                              className="text-xs text-[var(--workspace-ink)]/80 shrink-0 leading-tight"
                            >
                              Photo &gt; 6m
                            </span>
                          )}
                          {known3Gen !== undefined && (() => {
                            const ringCirc = 2 * Math.PI * 5.5;
                            const ringOffset = ringCirc * (1 - known3Gen / 14);
                            const label = `3-generation pedigree: ${known3Gen} of 14 ancestors filled`;
                            return (
                              <span
                                aria-label={label}
                                title={label}
                                className="inline-flex items-center gap-1 text-xs tabular-nums text-[var(--workspace-ink)]/80 shrink-0 leading-tight"
                              >
                                <svg
                                  width="14"
                                  height="14"
                                  viewBox="0 0 14 14"
                                  aria-hidden="true"
                                  className="shrink-0 -rotate-90"
                                >
                                  <circle
                                    cx="7"
                                    cy="7"
                                    r="5.5"
                                    fill="none"
                                    stroke="var(--workspace-border)"
                                    strokeWidth="1.75"
                                  />
                                  {known3Gen > 0 && (
                                    <circle
                                      cx="7"
                                      cy="7"
                                      r="5.5"
                                      fill="none"
                                      stroke="var(--workspace-sage)"
                                      strokeWidth="1.75"
                                      strokeDasharray={ringCirc}
                                      strokeDashoffset={ringOffset}
                                      strokeLinecap="round"
                                    />
                                  )}
                                </svg>
                                <span>3G: {known3Gen}/14</span>
                              </span>
                            );
                          })()}
                        </div>
                        {matchedFields(a).length > 0 && (
                          <div className="text-[11px] text-[var(--workspace-muted)] mt-0.5">
                            Matched: {matchedFields(a).join(', ')}
                          </div>
                        )}
                        {(() => {
                          const rowAnalysis = carrierAnalysisById.get(a.id);
                          const parts: string[] = [];
                          if (a.rufusLevel) parts.push(`Rufus: ${a.rufusLevel} (in dev)`);
                          if (rowAnalysis?.confirmed.length) {
                            parts.push(`Conf: ${rowAnalysis.confirmed.join(', ')}`);
                          }
                          if (rowAnalysis?.suspected.length) {
                            parts.push(`Susp: ${rowAnalysis.suspected.join(', ')}`);
                          }
                          if (rowAnalysis?.lineagePotential.length) {
                            parts.push(
                              `Lineage: ${rowAnalysis.lineagePotential
                                .map((l) => l.trait)
                                .join(', ')}`
                            );
                          }
                          if (rowAnalysis?.cleared.length) {
                            parts.push(
                              `Cleared: ${rowAnalysis.cleared.map((c) => c.trait).join(', ')}`
                            );
                          }
                          if (parts.length === 0) return null;
                          return (
                            <div className="hc text-[11px] text-[var(--workspace-terracotta)] mt-0.5 truncate">
                              {parts.join(' · ')}
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    <div className="hw text-right shrink-0 font-mono tabular-nums">
                      {/* `font-semibold`: when the mono face is unavailable at 320 px, the
                          fallback at weight 500 measures 0 px high; 600 still renders. */}
                      <div className="text-xs font-semibold">
                        {formatWeight(a.weightGrams, effectiveWeightUnit)}
                      </div>
                      <div className="text-[11px] text-(--workspace-muted)">
                        COI {(coi?.coiPercent ?? 0).toFixed(1)}% ·{' '}
                        {coi?.knownAncestorsIn3Gen ?? 0}/14
                      </div>
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
          {herdVirtual.windowRange.paddingBottom > 0 && (
            <div
              aria-hidden="true"
              style={{ height: `${herdVirtual.windowRange.paddingBottom}px` }}
            />
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-[var(--workspace-border)] bg-[var(--workspace-canvas)]/50 flex items-center justify-between gap-3 text-xs">
          <span className="sr-only" aria-live="polite">
            {announcedCount}
          </span>
          <span className="text-(--workspace-muted) font-mono tabular-nums">
            {filteredAnimals.length} {filteredAnimals.length === 1 ? 'animal' : 'animals'}
            {filteredAnimals.length > herdVirtual.windowRange.endIndex + 1 ? ' · scroll for more' : ''}
          </span>
          {herdVirtual.windowRange.startIndex > 0 && (
            <button
              type="button"
              onClick={herdVirtual.scrollToTop}
              className="min-h-11 px-3 py-1 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-semibold hover:bg-[var(--workspace-subtle)] whitespace-nowrap"
            >
              Back to Top
            </button>
          )}
        </div>
      </>
    )}
  </div>
    </>
  );
}
