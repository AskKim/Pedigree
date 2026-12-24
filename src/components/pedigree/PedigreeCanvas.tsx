/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The pedigree explorer: browse three to eight generations of ancestry for one species.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Interactive 3- to 8-Generation Pedigree Tree Explorer (`Pedigree`).
 *
 * Strictly scoped to `activeData.speciesProfile.name`. Features:
 * - 3/4/5/6/7/8-gen depth selector (three is the floor for every device; a QR code also stops at three)
 * - Native two-finger pinch-to-zoom (`touch-action: none`) + pan & +/- zoom controls (25%–200%)
 * - Active-first parent linking with optional "Include Archived" toggle
 * - Optional primary animal photo embedding in exported formal `.HTM` / PDF pedigrees
 */

import {
  AlertTriangle,
  Plus,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

import { isModulePanelOn } from '../../app/moduleHiderIds';
import { formatCompactCarrierDisclosure } from '../../domain/carrierGenetics';
import { buildShowHonorParts } from '../../domain/grandChampionLabel';
import {
  formatGenotypeArray,
} from '../../domain/geneticsEngine';

import {
  formatSexForSpecies,
  formatWeight,
  resolveSpeciesWeightUnit,
} from '../../domain/models';


import { ColoredGenotypeDisplay } from './../ColoredGenotypeDisplay';

import { MAX_TREE_ZOOM, MIN_TREE_ZOOM, pedigreeGenerationLabel } from './pedigreeTypes';
import type { PedigreeScreenModel } from './pedigreeTypes';

/**
 * PART 2 — FOR AI / DEVELOPERS: the scrollable pinch-to-zoom Bezier canvas — node cards, genotype and flag overlays, connector paths, branch expanders, the lazy-loading skeletons and the subject card. Moved verbatim from `PedigreeScreen`; every value it
 * reads arrives through the Pick below, so the markup and its class names are unchanged.
 */
export type PedigreeCanvasProps = Pick<
  PedigreeScreenModel,
  | 'applyZoomCentered'
  | 'branchViewport'
  | 'branchesWithKnownGen4'
  | 'canvasHeight'
  | 'canvasWidth'
  | 'cardHeight'
  | 'cardWidth'
  | 'compact'
  | 'conflictsByAnimalId'
  | 'connectorPaths'
  | 'dimUniqueAncestors'
  | 'expandedGen3Branches'
  | 'drawnGenerations'
  | 'handleDrillToAnimal'
  | 'handleExpandBranchesBatch'
  | 'handleFitTreeWidth'
  | 'handleViewportKeyDown'
  | 'herdById'
  | 'isArbaFlagOverlayActive'
  | 'isConvergenceDimmingActive'
  | 'loadingGen3Branches'
  | 'nodeCoords'
  | 'onOpenAnimalInHerd'
  | 'provenanceByAnimalId'
  | 'setDimUniqueAncestors'
  | 'setExpandedGen3Branches'
  | 'setIncludeArchivedInLink'
  | 'setLinkSearchQuery'
  | 'setLinkingSlot'
  | 'setShowRegistrationFlags'
  | 'settings'
  | 'showRegistrationFlags'
  | 'sizerRef'
  | 'slots'
  | 'speciesProfile'
  | 'stageRef'
  | 'subject'
  | 'toggleGen3Branch'
  | 'treeAnalysis'
  | 'viewportRef'
  | 'zoom'
  | 'zoomLabelRef'
  | 'zoomRef'
>;

export function PedigreeCanvas(props: PedigreeCanvasProps) {
  const { applyZoomCentered, branchViewport, branchesWithKnownGen4, canvasHeight, canvasWidth, cardHeight, cardWidth, compact, conflictsByAnimalId, connectorPaths, dimUniqueAncestors, expandedGen3Branches, drawnGenerations, handleDrillToAnimal, handleExpandBranchesBatch, handleFitTreeWidth, handleViewportKeyDown, herdById, isArbaFlagOverlayActive, isConvergenceDimmingActive, loadingGen3Branches, nodeCoords, onOpenAnimalInHerd, provenanceByAnimalId, setDimUniqueAncestors, setExpandedGen3Branches, setIncludeArchivedInLink, setLinkSearchQuery, setLinkingSlot, setShowRegistrationFlags, settings, showRegistrationFlags, sizerRef, slots, speciesProfile, stageRef, subject, toggleGen3Branch, treeAnalysis, viewportRef, zoom, zoomLabelRef, zoomRef } = props;
  // The printed pedigree's own helper, so the subject line and the paper agree on the wording.
  const subjectGcEntry = buildShowHonorParts({
    grandChampionNumber: subject.grandChampionNumber,
  }).gcEntry;
  const foldedBranches = Array.from(branchViewport.branchSummaries.values()).filter(
    (summary) => !summary.isExpanded && summary.hiddenTotalSlots > 0
  ).length;

  type VisibleSlot = (typeof branchViewport.visibleSlots)[number];
  type BranchSummary = typeof branchViewport.branchSummaries extends Map<string, infer V> ? V : never;

  const renderCard = (
    slot: VisibleSlot,
    style: { left: string; top: string; width: string; height: string }
  ) => {
    const slotKey = `${slot.generation}:${slot.slotIndex}`;
    const a = slot.animal;
    const isSubject = slot.generation === 0;
    const isLinebred = slot.occurrenceCount > 1;
    const isMaleSlot = slot.expectedSex === 'Male';
    const canLinkMissing = !a && Boolean(slot.childAnimalId);
    const nodeConflict = a ? conflictsByAnimalId.get(a.id) : undefined;
    const hasUrgentConflict = Boolean(nodeConflict?.hasActiveConflict);
    const hasSoftConflict = Boolean(nodeConflict?.isIgnoredWithSoftWarning);
    const regStatus = isArbaFlagOverlayActive
      ? treeAnalysis?.registrationBySlotKey.get(slotKey)
      : undefined;
    const hasRegBlocker = Boolean(regStatus?.isBlocking);
    const isDimmedUnique = Boolean(
      isConvergenceDimmingActive && a && !isSubject && !isLinebred
    );
    // Even slot indexes are the sire line, odd indexes the dam line (see the connector paths).
    const relationLabel = slot.generation === 0 ? null : isMaleSlot ? 'Sire' : 'Dam';
    const relationClass = isMaleSlot
      ? 'text-[var(--workspace-slate)]'
      : 'text-[var(--workspace-terracotta)]';

    return (
      <div
        key={slotKey}
        data-dimmed-unique={isDimmedUnique ? 'true' : undefined}
        data-arba-blocked={hasRegBlocker ? 'true' : undefined}
        data-pedigree-generation={slot.generation}
        style={style}
        className={`ped-card absolute flex flex-col justify-between rounded-xl border ${
          compact ? 'px-2 py-1' : 'px-3 py-2'
        } transition-all ${
          a
            ? hasRegBlocker
              ? `bg-[var(--workspace-danger)]/10 border-[var(--workspace-danger)] border-[1.5px]${
                  isDimmedUnique ? ' opacity-85' : ''
                }`
              : hasUrgentConflict
              ? 'bg-[var(--workspace-terracotta-tint)]/75 border-[var(--workspace-terracotta)] border-[1.5px]'
              : hasSoftConflict
              ? 'bg-[var(--workspace-canvas)] border-[var(--workspace-terracotta)]/70 border-dashed border-[1.5px]'
              : isSubject || isLinebred
              ? 'bg-[var(--workspace-sage-tint)]/75 border-[var(--workspace-sage)] border-[1.5px]'
              : isDimmedUnique
              ? 'bg-[var(--workspace-subtle)]/55 border-[var(--workspace-border)]/75 opacity-55 grayscale-[70%]'
              : 'bg-[var(--workspace-canvas)] border-[var(--workspace-border)]'
            : hasRegBlocker
            ? 'bg-[var(--workspace-danger)]/8 border-dashed border-[var(--workspace-danger)] border-[1.5px]'
            : 'bg-[var(--workspace-canvas)]/65 dark:bg-[var(--workspace-subtle)]/75 border-dashed border-[var(--workspace-border)] dark:border-[var(--workspace-muted)]/60'
        }`}
      >
        {a ? (() => {
          const geneticsOn = isModulePanelOn('genetics');
          const fullCarrier = geneticsOn
            ? formatCompactCarrierDisclosure(a, {
                herdById,
                includeCleared: true,
              })
            : '';
          const cardCarrier = geneticsOn
            ? formatCompactCarrierDisclosure(a, {
                herdById,
                includeCleared: true,
                ultraCompact: compact,
                maxItemsPerGroup: compact ? 2 : 3,
              })
            : '';
          const animalProvenance = provenanceByAnimalId.get(a.id);
          const hasGenoText =
            geneticsOn && Boolean(a.genotypeRaw || formatGenotypeArray(a.genotype));
          const regShortList =
            hasRegBlocker && regStatus
              ? regStatus.deficiencies.map((d) => d.shortLabel).join(', ')
              : '';
          return (
            <>
              <div className="ped-top flex items-center justify-between gap-1 min-w-0">
                {!compact && relationLabel && (
                  <span className={`ped-rel shrink-0 text-[9.5px] font-semibold ${relationClass}`}>
                    {relationLabel}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() =>
                    slot.generation === 0
                      ? onOpenAnimalInHerd(a.id)
                      : handleDrillToAnimal(a.id)
                  }
                  onFocus={(e) =>
                    e.currentTarget.scrollIntoView?.({
                      block: 'nearest',
                      inline: 'nearest',
                    })
                  }
                  className={`ped-name font-semibold text-left truncate hover:underline rounded inline-flex items-center min-h-[24px] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--workspace-sage)] ${
                    compact ? 'text-[10.5px] leading-tight' : 'text-xs'
                  }`}
                  title={
                    [
                      a.name,
                      hasRegBlocker && regStatus ? regStatus.summaryText : '',
                      nodeConflict?.hasAnyConflict
                        ? nodeConflict.headlineReasons.join('; ')
                        : '',
                      isDimmedUnique ? 'Unique (non-convergent) ancestor' : '',
                      !hasRegBlocker && !nodeConflict?.hasAnyConflict
                        ? 'Click to focus'
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' — ')
                  }
                >
                  {a.name}
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  {hasRegBlocker && regStatus && (
                    <span
                      title={regStatus.summaryText}
                      className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-[var(--workspace-danger)]"
                    >
                      <AlertTriangle className="w-2.5 h-2.5" aria-hidden="true" />
                      {!compact ? 'ARBA' : 'Reg!'}
                    </span>
                  )}
                  {nodeConflict?.hasAnyConflict && (
                    <span
                      title={nodeConflict.headlineReasons.join('; ')}
                      className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-[var(--workspace-terracotta)]"
                    >
                      <AlertTriangle className="w-2.5 h-2.5" aria-hidden="true" />
                      {!compact && (hasUrgentConflict ? 'Conflict' : 'Soft Warn')}
                    </span>
                  )}
                  {isLinebred && (
                    <span className="font-mono text-[9.5px] font-semibold text-[var(--workspace-sage)]">
                      {slot.occurrenceCount}×
                    </span>
                  )}
                </div>
              </div>

              {!compact ? (
                <>
                  <div className="ped-id text-[11px] text-[var(--workspace-muted)] font-mono truncate">
                    {a.tattoo || 'No ID'} · {a.variety || a.breed || 'No variety'}
                    {a.weightGrams > 0
                      ? ` · ${formatWeight(a.weightGrams, resolveSpeciesWeightUnit(speciesProfile, settings))}`
                      : ''}
                  </div>

                  {hasRegBlocker && regStatus && (
                    <div
                      title={regStatus.summaryText}
                      className="text-[9.5px] font-semibold text-[var(--workspace-danger)] truncate leading-tight"
                    >
                      Missing: {regShortList}
                    </div>
                  )}

                  {cardCarrier && !hasRegBlocker && (
                    <div
                      title={fullCarrier}
                      className="text-[10px] font-medium text-[var(--workspace-terracotta)] truncate leading-tight"
                    >
                      {cardCarrier}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--workspace-muted)] truncate">
                    <span
                      className={
                        a.sex === 'Male'
                          ? 'text-[var(--workspace-slate)] font-medium shrink-0'
                          : isSubject || isLinebred
                          ? 'text-[var(--workspace-ink)] font-medium shrink-0'
                          : 'text-[var(--workspace-terracotta)] font-medium shrink-0'
                      }
                    >
                      {formatSexForSpecies(a.sex, speciesProfile)}
                    </span>
                    <span className="font-mono truncate">
                      {hasGenoText ? (
                        <ColoredGenotypeDisplay
                          provenance={animalProvenance}
                          fallbackText={a.genotypeRaw || formatGenotypeArray(a.genotype)}
                          compact
                        />
                      ) : (
                        a.registrationNumber
                      )}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="ped-id text-[9.5px] text-[var(--workspace-muted)] font-mono truncate leading-tight">
                    {a.tattoo || formatSexForSpecies(a.sex, speciesProfile)}
                    {drawnGenerations === 5 && (a.variety || a.breed)
                      ? ` · ${a.variety || a.breed}`
                      : ''}
                  </div>
                  {hasRegBlocker && regStatus ? (
                    <div
                      title={regStatus.summaryText}
                      className="text-[8.5px] font-semibold text-[var(--workspace-danger)] truncate leading-none"
                    >
                      Missing: {regShortList}
                    </div>
                  ) : (
                    cardCarrier && (
                      <div
                        title={fullCarrier}
                        className="text-[8.5px] font-medium text-[var(--workspace-terracotta)] truncate leading-none"
                      >
                        {cardCarrier}
                      </div>
                    )
                  )}
                </>
              )}
            </>
          );
        })() : (
          <div
            title={hasRegBlocker && regStatus ? regStatus.summaryText : undefined}
            className={`h-full flex items-center justify-between gap-1.5 ${
              hasRegBlocker
                ? 'text-[var(--workspace-danger)]'
                : 'text-[var(--workspace-muted)] dark:text-[var(--workspace-ink)]/85'
            } ${compact ? 'text-[10px]' : 'text-xs'}`}
          >
            <div className="min-w-0">
              {!compact && relationLabel && (
                <div className={`text-[9.5px] font-semibold ${relationClass}`}>
                  {relationLabel}
                </div>
              )}
              <div className="truncate font-medium">
                {compact
                  ? 'Unknown'
                  : `Unknown ${isMaleSlot ? speciesProfile.maleLabel : speciesProfile.femaleLabel}`}
              </div>
              {!compact && hasRegBlocker && (
                <div className="text-[9.5px] font-semibold text-[var(--workspace-danger)] truncate">
                  Needed for 3-gen ARBA reg
                </div>
              )}
            </div>
            {canLinkMissing && (
              <button
                type="button"
                onClick={() => {
                  setIncludeArchivedInLink(false);
                  setLinkSearchQuery('');
                  setLinkingSlot(slot);
                }}
                onFocus={(e) =>
                  e.currentTarget.scrollIntoView?.({
                    block: 'nearest',
                    inline: 'nearest',
                  })
                }
                aria-label={`Link missing ${
                  isMaleSlot ? speciesProfile.maleLabel : speciesProfile.femaleLabel
                } for slot ${slot.generation}-${slot.slotIndex + 1}`}
                className={`rounded-md border border-[var(--workspace-border)] dark:border-[var(--workspace-muted)]/60 bg-[var(--workspace-surface)] dark:bg-[var(--workspace-canvas)] font-medium text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--workspace-sage)] inline-flex items-center gap-0.5 shrink-0 ${
                  compact ? 'px-1.5 py-0.5 text-[9.5px]' : 'min-h-[30px] px-2 py-1 text-[11px]'
                }`}
              >
                <Plus className="w-2.5 h-2.5" aria-hidden="true" />
                Link
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderBranchToggle = (summary: BranchSummary, style?: { left: string; top: string }) => {
    const g3Box = nodeCoords.get(summary.slotKey);
    if (!g3Box) return null;
    const g3Name = g3Box.slot.animal?.name || g3Box.slot.roleLabel;
    const isBranchLoading = loadingGen3Branches.has(summary.branchIndex);
    return (
      <button
        key={`branch-toggle-${summary.branchIndex}`}
        type="button"
        aria-expanded={summary.isExpanded}
        aria-busy={isBranchLoading}
        onClick={() => toggleGen3Branch(summary.branchIndex)}
        onFocus={(e) =>
          e.currentTarget.scrollIntoView?.({
            block: 'nearest',
            inline: 'nearest',
          })
        }
        title={
          summary.isExpanded
            ? `Collapse Gen 4–${drawnGenerations} ancestors behind ${g3Name}`
            : summary.hasKnownAncestors
            ? `Expand Gen 4–${drawnGenerations} ancestors behind ${g3Name}`
            : `Expand Gen 4–${drawnGenerations} slots behind ${g3Name} (${summary.hiddenTotalSlots} slots)`
        }
        aria-label={
          summary.isExpanded
            ? `Collapse generation 4 plus ancestors for ${g3Name}`
            : `Expand generation 4 plus ancestors for ${g3Name}${
                summary.hasKnownAncestors ? ': known ancestors' : ''
              }`
        }
        style={style}
        className={`${
          style ? 'absolute' : 'relative self-start'
        } h-[28px] px-2 rounded-lg border text-[10px] font-semibold font-mono whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--workspace-sage)] ${
          summary.isExpanded
            ? 'bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] border-transparent'
            : summary.hasKnownAncestors
            ? 'bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)] border-[var(--workspace-sage)] hover:opacity-90'
            : 'bg-[var(--workspace-surface)] text-[var(--workspace-muted)] border-[var(--workspace-border)] hover:bg-[var(--workspace-subtle)]'
        }`}
      >
        {isBranchLoading
          ? 'Loading...'
          : summary.isExpanded
          ? 'Hide −'
          : summary.hiddenKnownAncestors > 0
          ? `+${summary.hiddenKnownAncestors} known`
          : summary.hasKnownAncestors
          ? '+ Gen 4+'
          : `+${summary.hiddenTotalSlots}`}
      </button>
    );
  };

  return (
    <>
      {/* Scrollable Pinch-to-Zoom & Pan Bezier Pedigree Canvas */}
      <div className="bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl overflow-hidden">
        <div className="px-3 sm:px-4 py-2 border-b border-[var(--workspace-border)] bg-[var(--workspace-canvas)]/55 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-xs font-medium text-[var(--workspace-muted)] truncate">
              {subject.name} ·{' '}
              {drawnGenerations >= 4 && branchViewport.hiddenSlotsCount > 0 && expandedGen3Branches.size === 0
                ? `Target ${drawnGenerations}-Gen (showing 3-Gen)`
                : `${drawnGenerations}-Gen`}
            </span>
            {/* One row, one value, from the same helper the printed pedigree uses; empty when no GC. */}
            {subjectGcEntry && (
              <span className="text-[11px] font-mono tabular-nums text-[var(--workspace-muted)]">
                {subjectGcEntry}
              </span>
            )}
            {drawnGenerations >= 4 && (
              <>
                <span className="text-[11px] font-mono tabular-nums text-[var(--workspace-muted)]">
                  ({branchViewport.visibleSlotsCount}/{branchViewport.totalSlotsCount} cards rendered
                  {branchViewport.hiddenKnownAncestorsCount > 0
                    ? ` · ${branchViewport.hiddenKnownAncestorsCount} hidden known`
                    : ''}
                  )
                </span>
                {branchesWithKnownGen4.length > 0 && expandedGen3Branches.size < branchesWithKnownGen4.length && (
                  <button
                    type="button"
                    onClick={() => handleExpandBranchesBatch(branchesWithKnownGen4)}
                    className="min-h-[30px] px-2.5 py-1 rounded-lg border border-[var(--workspace-sage)]/55 bg-[var(--workspace-sage-tint)] text-[11px] font-semibold text-[var(--workspace-ink)] hover:opacity-90 whitespace-nowrap pbtn"
                  >
                    Expand Known Gen 4+ ({branchesWithKnownGen4.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (expandedGen3Branches.size === 8) {
                      setExpandedGen3Branches(new Set());
                    } else {
                      handleExpandBranchesBatch([0, 1, 2, 3, 4, 5, 6, 7]);
                    }
                  }}
                  className="min-h-[30px] px-2.5 py-1 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-[11px] font-medium whitespace-nowrap pbtn"
                >
                  {expandedGen3Branches.size === 8 ? 'Collapse Gen 4+' : 'Expand All Gen 4+'}
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              aria-pressed={dimUniqueAncestors}
              onClick={() => setDimUniqueAncestors((v) => !v)}
              title={
                treeAnalysis?.hasConvergentAncestors
                  ? 'Gray out unique (non-convergent) ancestors to spotlight repeated linebred ancestors'
                  : 'No repeated linebred ancestors in this chart (will automatically dim unique ancestors when convergence exists)'
              }
              className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors pbtn ${
                isConvergenceDimmingActive
                  ? 'bg-[var(--workspace-sage-tint)] border-[var(--workspace-sage)] text-[var(--workspace-ink)] font-semibold'
                  : 'border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-[var(--workspace-muted)] hover:bg-[var(--workspace-subtle)]'
              }`}
            >
              {treeAnalysis?.hasConvergentAncestors
                ? `Dim Unique (${treeAnalysis.convergentAnimalIds.size} repeated)`
                : 'Dim Unique'}
            </button>

            {treeAnalysis?.isArbaSpecies && (
              <button
                type="button"
                aria-pressed={showRegistrationFlags}
                onClick={() => setShowRegistrationFlags((v) => !v)}
                title="Highlight Gen 0–3 nodes in red when missing ARBA registration fields (tattoo, breed, variety, weight, DOB, or 3-gen lineage)"
                className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors ${
                  showRegistrationFlags
                    ? treeAnalysis.blockingNodeCount > 0
                      ? 'bg-[var(--workspace-danger)]/12 border-[var(--workspace-danger)] text-[var(--workspace-danger)] font-semibold'
                      : 'bg-[var(--workspace-sage-tint)] border-[var(--workspace-sage)] text-[var(--workspace-ink)] font-semibold'
                    : 'border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-[var(--workspace-muted)] hover:bg-[var(--workspace-subtle)]'
                }`}
              >
                {showRegistrationFlags && treeAnalysis.blockingNodeCount > 0
                  ? `${treeAnalysis.blockingNodeCount} ${treeAnalysis.blockingNodeCount === 1 ? 'thing' : 'things'} to fix in the 3-gen tree`
                  : 'ARBA Reg'}
              </button>
            )}

            <button
              type="button"
              onClick={handleFitTreeWidth}
              className="min-h-[34px] px-2.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-xs font-medium"
            >
              Fit
            </button>
            <button
              type="button"
              onClick={() => applyZoomCentered(zoomRef.current - 0.15)}
              aria-label="Zoom out pedigree"
              className="min-h-[34px] min-w-[34px] rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] flex items-center justify-center"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              ref={zoomLabelRef}
              onClick={() => applyZoomCentered(1)}
              title="Reset zoom to 100%"
              className="min-h-[34px] px-2 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-mono tabular-nums hover:bg-[var(--workspace-subtle)]"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => applyZoomCentered(zoomRef.current + 0.15)}
              aria-label="Zoom in pedigree"
              className="min-h-[34px] min-w-[34px] rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] flex items-center justify-center"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>
        </div>

        {drawnGenerations >= 4 && branchViewport.hiddenSlotsCount > 0 && (
          <div className="px-3 sm:px-4 py-1.5 border-b border-[var(--workspace-border)] bg-[var(--workspace-sage-tint)]/40 text-[11px] text-[var(--workspace-ink)]">
            More generations load on demand — {branchViewport.hiddenSlotsCount} cards are folded away in{' '}
            {foldedBranches} {foldedBranches === 1 ? 'branch' : 'branches'}
            {branchViewport.hiddenKnownAncestorsCount > 0
              ? ` (${branchViewport.hiddenKnownAncestorsCount} known ${
                  branchViewport.hiddenKnownAncestorsCount === 1 ? 'ancestor' : 'ancestors'
                })`
              : ''}
            . Tap a + button to load them.
          </div>
        )}

        <div className="px-3 sm:px-4 py-1.5 border-b border-[var(--workspace-border)] bg-[var(--workspace-canvas)]/35 text-[11px] text-[var(--workspace-muted)]">
          {`Pinch to zoom or use +/- buttons (${Math.round(MIN_TREE_ZOOM * 100)}%–${Math.round(MAX_TREE_ZOOM * 100)}%) · Pan: drag with one finger on a touch screen, scroll with a mouse wheel or scroll bar, or use the arrow keys`}
        </div>

        <div
          role="note"
          aria-label="Pedigree card legend"
          className="px-3 sm:px-4 py-1.5 border-b border-[var(--workspace-border)] bg-[var(--workspace-canvas)]/35 text-[10.5px] leading-snug text-[var(--workspace-muted)] flex flex-wrap items-center gap-x-3 gap-y-1"
        >
          <span className="font-semibold text-[var(--workspace-ink)]">Card legend</span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-2.5 w-3.5 shrink-0 rounded-sm border border-dashed border-[var(--workspace-border)] bg-[var(--workspace-canvas)]/65 dark:border-[var(--workspace-muted)]/60 dark:bg-[var(--workspace-subtle)]/75"
            />
            Unknown ancestor: grey dashed card, no parent recorded yet.
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-2.5 w-3.5 shrink-0 rounded-sm border border-[var(--workspace-border)]/75 bg-[var(--workspace-subtle)]/55 opacity-55 grayscale-[70%]"
            />
            Dimmed unique ancestor: grey faded card, to spotlight repeated linebred ancestors.
          </span>
        </div>

        <div
          ref={viewportRef}
          tabIndex={0}
          role="region"
          aria-label={`${subject.name} ${drawnGenerations}-generation pedigree chart (use arrow keys to pan, +/- to zoom, 0 to reset)`}
          onKeyDown={handleViewportKeyDown}
          style={{
            touchAction: 'none',
            overscrollBehavior: 'auto',
            overflowAnchor: 'none',
          }}
          className="pedigree-pinch-viewport h-[56dvh] min-h-[300px] sm:h-[66vh] sm:min-h-[420px] overflow-auto p-3 sm:p-4"
        >
          <div
            ref={sizerRef}
              style={{
                width: `${canvasWidth * zoom}px`,
                height: `${canvasHeight * zoom}px`,
              }}
              className="relative"
            >
              <div
                ref={stageRef}
                style={{
                  width: `${canvasWidth}px`,
                  height: `${canvasHeight}px`,
                  transform: `scale(${zoom})`,
                  transformOrigin: 'top left',
                }}
                className="relative"
              >
              <svg
                width={canvasWidth}
                height={canvasHeight}
                className="absolute inset-0 pointer-events-none"
              >
                {connectorPaths.map((cp, idx) => {
                  const isDimmedPath = isConvergenceDimmingActive && cp.targetIsUnique;
                  return (
                    <path
                      key={idx}
                      d={cp.d}
                      fill="none"
                      stroke={
                        cp.isKnown && !isDimmedPath
                          ? cp.isSire
                            ? 'var(--workspace-slate)'
                            : 'var(--workspace-terracotta)'
                          : 'currentColor'
                      }
                      strokeOpacity={isDimmedPath ? 0.32 : 1}
                      className={
                        cp.isKnown && !isDimmedPath
                          ? undefined
                          : 'text-[var(--workspace-border)] dark:text-[var(--workspace-muted)]/70'
                      }
                      strokeDasharray={cp.isKnown ? undefined : '4 4'}
                      strokeWidth={cp.isKnown ? (compact ? '1.5' : '2') : '1.4'}
                    />
                  );
                })}
              </svg>

              {Array.from(new Map(Array.from(nodeCoords.values()).map(({ x, slot }) => [slot.generation, x])))
                .sort((a, b) => a[0] - b[0])
                .map(([gen, x]) => (
                  <h2
                    key={gen}
                    style={{ left: x, top: 2, width: cardWidth }}
                    className="absolute text-[10px] font-semibold uppercase text-[var(--workspace-muted)] truncate pointer-events-none"
                  >
                    {pedigreeGenerationLabel(gen)}
                  </h2>
                ))}

              {Array.from(nodeCoords.values()).map(({ x, y, slot }) =>
                renderCard(slot, {
                  left: `${x}px`,
                  top: `${y}px`,
                  width: `${cardWidth}px`,
                  height: `${cardHeight}px`,
                })
              )}

              {drawnGenerations >= 4 &&
                Array.from(branchViewport.branchSummaries.values()).map((summary) => {
                  const g3Box = nodeCoords.get(summary.slotKey);
                  if (!g3Box) return null;
                  const btnLeft = g3Box.x + cardWidth + 8;
                  const btnTop = g3Box.y + cardHeight / 2 - 14;
                  return renderBranchToggle(summary, {
                    left: `${btnLeft}px`,
                    top: `${btnTop}px`,
                  });
                })}
            </div>
          </div>
        </div>
      </div>

    </>
  );
}
