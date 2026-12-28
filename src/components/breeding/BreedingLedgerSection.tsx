/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The species breeding and litter history ledger with its search, status filter, virtual window and two-press delete.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Moved verbatim out of `BreedingScreen`; it owns no state. Every hook, handler, lock and gate
 * stays in the screen's bindings hook, and this panel takes a `Pick<BreedingBindings, …>` slice.
 */

import { useRef } from 'react';
import { FileText, Loader2, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { ConfirmDeletePrompt } from '../ConfirmDeletePrompt';
import { ModuleOwned } from '../ModuleOwned';
import { listBreedingLitterKits } from '../../domain/animalConflicts';
import { litterKitCount, litterKitCountMessage } from '../../domain/litterKitCount';
import { formatPairingLabel } from '../../domain/pairingLabel';
import {
  canRebreedRow,
  type RebreedPairRequest,
} from '../../domain/rebreedPrefill';
import {
  BREEDING_STATUSES,
  BreedingStatus,
  formatBreedingStatusForSpecies,
  formatCurrencyCents,
  formatReadableDate,
} from '../../domain/models';

import type { BreedingBindings } from './useBreedingBindings';

const SAGE_ICON = 'w-3.5 h-3.5 text-[var(--workspace-sage)]';
const MUTED_BODY = 'text-sm text-[var(--workspace-muted)]';
const SPIN_ICON = 'w-3.5 h-3.5 animate-spin';

export function keeperBreedingStatus(
  status: BreedingStatus,
  speciesProfile: Parameters<typeof formatBreedingStatusForSpecies>[1]
): string {
  if (status === 'Palpated Positive') return 'Pregnancy check confirmed';
  if (status === 'Missed') return 'Missed or slipped';
  return formatBreedingStatusForSpecies(status, speciesProfile);
}

const sageButton =
  'min-h-[44px] px-3.5 py-2 rounded-lg border border-[var(--workspace-sage)] bg-[var(--workspace-surface)] text-xs font-semibold text-[var(--workspace-ink)] hover:brightness-95 whitespace-nowrap';
const sageBanner =
  'flex flex-wrap items-center gap-2 rounded-lg border border-[var(--workspace-sage)]/50 bg-[var(--workspace-sage-tint)] px-3 py-2 text-xs text-[var(--workspace-ink)]';

type BreedingLedgerSectionProps = Pick<
  BreedingBindings,
  | 'addWeanedKitsToHerd'
  | 'animals'
  | 'bredDateIso'
  | 'breedingVirtual'
  | 'breedings'
  | 'filteredBreedings'
  | 'kindlingKitsResultByBreedingId'
  | 'ledgerQuery'
  | 'ledgerStatusFilter'
  | 'notes'
  | 'onDeleteBreeding'
  | 'onRecalculatePostBirthTasks'
  | 'openOutcomeModal'
  | 'pendingDeleteBreedingId'
  | 'recalcTasksLock'
  | 'resolvedCurrency'
  | 'serviceFeeDirection'
  | 'setBreedingCertPreview'
  | 'setLedgerQuery'
  | 'setLedgerStatusFilter'
  | 'setPendingDeleteBreedingId'
  | 'speciesProfile'
  | 'stalePostBirthByBreedingId'
  | 'status'
  | 'weanedKitBusyId'
  | 'weanedKitsResultByBreedingId'
  | 'windowedBreedings'
> & {
  onGoToHerd?: () => void;
  onRebreedPair?: (pairing: RebreedPairRequest) => void;
};

export function BreedingLedgerSection(props: BreedingLedgerSectionProps) {
  const { addWeanedKitsToHerd, animals, breedingVirtual, breedings, filteredBreedings, kindlingKitsResultByBreedingId, ledgerQuery, ledgerStatusFilter, onDeleteBreeding, onGoToHerd, onRebreedPair, onRecalculatePostBirthTasks, openOutcomeModal, pendingDeleteBreedingId, recalcTasksLock, resolvedCurrency, setBreedingCertPreview, setLedgerQuery, setLedgerStatusFilter, setPendingDeleteBreedingId, speciesProfile, stalePostBirthByBreedingId, weanedKitBusyId, weanedKitsResultByBreedingId, windowedBreedings } = props;
  const returnFocusBreedingIdRef = useRef<string | null>(null);
  return (
    <>
    {/* Species Breeding & Litter History Ledger */}
    <section className="bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl p-6 space-y-4">
      <div className="flex flex-wrap flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold">
          {speciesProfile.name} Breeding &amp; {speciesProfile.birthEventLabel} Ledger (
          {filteredBreedings.length}
          {filteredBreedings.length !== breedings.length ? ` of ${breedings.length}` : ''})
        </h2>
        {breedings.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 basis-full sm:w-56">
              <Search
                className="w-3.5 h-3.5 text-[var(--workspace-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={ledgerQuery}
                onChange={(e) => setLedgerQuery(e.target.value)}
                placeholder="Search..."
                aria-label="Filter breeding ledger"
                className="w-full min-h-[44px] pl-8 pr-12 py-1.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs"
              />
              {ledgerQuery && (
                <button
                  type="button"
                  onClick={() => setLedgerQuery('')}
                  aria-label="Clear breeding search"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] rounded-lg text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)] flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
            <select
              aria-label="Filter breeding status"
              value={ledgerStatusFilter}
              onChange={(e) => setLedgerStatusFilter(e.target.value as 'all' | BreedingStatus)}
              className="min-h-[44px] px-2.5 py-1.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs font-medium"
            >
              <option value="all">All Statuses</option>
              {BREEDING_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {keeperBreedingStatus(st, speciesProfile)}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {breedings.length === 0 ? (
        <p className={MUTED_BODY}>
          No {speciesProfile.name.toLowerCase()} breeding records yet. Use the pairing logger above
          to log the first one.
        </p>
      ) : filteredBreedings.length === 0 ? (
        <div className="py-6 text-center space-y-2">
          <p className={MUTED_BODY}>
            {`No ${speciesProfile.name.toLowerCase()} breeding records matched your filter. Reset the filter or change the search to see your records.`}
          </p>
          <button
            type="button"
            onClick={() => {
              setLedgerQuery('');
              setLedgerStatusFilter('all');
            }}
            className="min-h-[44px] px-3 py-1 rounded-lg border border-[var(--workspace-border)] text-xs font-medium hover:bg-[var(--workspace-subtle)]"
          >
            Reset Ledger Filter
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <div
            ref={breedingVirtual.scrollContainerRef}
            role="region"
            tabIndex={0}
            aria-label="Breeding ledger records"
            className="max-h-[70vh] overflow-y-auto pr-1 scrollbar-themed"
          >
            {breedingVirtual.windowRange.paddingTop > 0 && (
              <div
                aria-hidden="true"
                style={{ height: `${breedingVirtual.windowRange.paddingTop}px` }}
              />
            )}
            <div className="divide-y divide-[var(--workspace-border)]">
              {windowedBreedings.map((b, localIdx) => {
                const rowIndex = breedingVirtual.windowRange.startIndex + localIdx;
                const existingKits = listBreedingLitterKits(b, animals);
                const litterCount = litterKitCount(
                  b.liveCount,
                  b.stillbornCount,
                  b.weanedCount,
                  b.fosteredCount,
                  existingKits
                );
                const weanedTarget =
                  litterCount.recordCount === null
                    ? existingKits.length
                    : Math.min(16, litterCount.recordCount);
                const missingKits = litterCount.needsAnswer
                  ? 0
                  : Math.max(0, weanedTarget - existingKits.length);
                const weanedResult = weanedKitsResultByBreedingId[b.id];
                const kindlingResult = kindlingKitsResultByBreedingId[b.id];
                return (
                  <div
                    key={b.id}
                    ref={breedingVirtual.measureRowRef(rowIndex)}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="text-sm font-semibold">
                        {formatPairingLabel(b.damName, b.sireName)}{' '}
                        <span className="text-xs font-normal text-[var(--workspace-muted)]">
                          · {keeperBreedingStatus(b.status, speciesProfile)} · Inbreeding (COI){' '}
                          {b.projectedCoiPercent.toFixed(2)}%
                        </span>
                      </div>
                      <div className="text-xs text-[var(--workspace-muted)] font-mono tabular-nums">
                        Bred {formatReadableDate(b.bredDateIso)} · Due{' '}
                        {formatReadableDate(b.ultrasoundProjectedDueIso || b.expectedDueDateIso)}
                        {b.ultrasoundProjectedDueIso ? ' (US est.)' : ''}
                        {b.ultrasoundResult
                          ? ` · Scan: ${b.ultrasoundResult}${b.ultrasoundFetalCount ? ` (${b.ultrasoundFetalCount})` : ''}`
                          : ''}
                        {b.palpationResult
                          ? ` · Palpation: ${b.palpationResult}${
                              b.palpationDateIso ? ` (${formatReadableDate(b.palpationDateIso)})` : ''
                            }`
                          : ''}
                        {b.actualBirthDateIso
                          ? ` · ${speciesProfile.birthEventLabel}: ${formatReadableDate(b.actualBirthDateIso)}`
                          : ''}
                        {Boolean(b.actualBirthDateIso) ||
                        b.liveCount > 0 ||
                        b.stillbornCount > 0 ||
                        b.weanedCount > 0 ||
                        Boolean(b.weanedDateIso)
                          ? ` · ${b.liveCount} live / ${b.stillbornCount} stillborn / ${b.weanedCount} weaned`
                          : ''}
                        {existingKits.length > 0
                          ? ` · ${existingKits.length} kit${existingKits.length === 1 ? '' : 's'} in the herd`
                          : ''}
                        {b.weanedDateIso
                          ? ` · Weaned ${formatReadableDate(b.weanedDateIso)}`
                          : ''}
                        <ModuleOwned moduleId="economics" label="Stud / Service Fee">
                          {(b.serviceFeeCents ?? 0) > 0 &&
                          b.serviceFeeDirection &&
                          b.serviceFeeDirection !== 'none'
                            ? ` · Fee ${b.serviceFeeDirection}: ${formatCurrencyCents(b.serviceFeeCents, resolvedCurrency)}`
                            : ''}
                        </ModuleOwned>
                      </div>
                      {b.notes && <div className="text-xs text-[var(--workspace-muted)]">{b.notes}</div>}
                      {kindlingResult && (
                        <div
                          role="status"
                          className={sageBanner}
                        >
                          <span>
                            Added {kindlingResult.added} kit
                            {kindlingResult.added === 1 ? '' : 's'} to the herd.
                          </span>
                          {onGoToHerd && (
                            <button
                              type="button"
                              onClick={onGoToHerd}
                              className={sageButton}
                            >
                              Go to the Herd page
                            </button>
                          )}
                        </div>
                      )}
                      {litterCount.needsAnswer && (
                        <p role="status" className="text-xs font-semibold text-[var(--workspace-terracotta)]">
                          {litterKitCountMessage(litterCount, speciesProfile.offspringLabel.toLowerCase() || 'kit')}
                        </p>
                      )}
                      {b.weanedCount > 0 && (
                        <div className="space-y-2 pt-1">
                          {existingKits.length > 0 && (
                            <div className="text-[11px] text-[var(--workspace-muted)]">
                              {existingKits.length} kit record{existingKits.length === 1 ? '' : 's'}{' '}
                              already in the herd
                              {existingKits.length > weanedTarget
                                ? ' — kept, nothing deleted'
                                : ''}
                              .
                            </div>
                          )}
                          {missingKits > 0 && (
                            <button
                              type="button"
                              disabled={weanedKitBusyId === b.id}
                              onClick={() => void addWeanedKitsToHerd(b)}
                              className="min-h-[44px] max-w-full px-3.5 py-2 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                            >
                              {weanedKitBusyId === b.id && (
                                <Loader2 className={SPIN_ICON} aria-hidden="true" />
                              )}
                              Add weaned kits to the herd
                            </button>
                          )}
                          {weanedResult && (
                            <div
                              role="status"
                              className={sageBanner}
                            >
                              <span>
                                Added {weanedResult.added} weaned kit
                                {weanedResult.added === 1 ? '' : 's'} to the herd.
                              </span>
                              {onGoToHerd && (
                                <button
                                  type="button"
                                  onClick={onGoToHerd}
                                  className={sageButton}
                                >
                                  Go to the Herd page
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 max-w-full">
                      {onRecalculatePostBirthTasks &&
                        (stalePostBirthByBreedingId.get(b.id) ?? 0) > 0 && (
                          <button
                            type="button"
                            disabled={recalcTasksLock.isKeyLocked(b.id)}
                            onClick={() =>
                              void recalcTasksLock.runKeyLocked(b.id, () =>
                                onRecalculatePostBirthTasks(b.id)
                              )
                            }
                            className="min-h-[44px] max-w-full px-3 py-1.5 rounded-lg border border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-xs font-semibold text-[var(--workspace-ink)] hover:brightness-95 inline-flex items-center gap-1.5 disabled:opacity-55"
                          >
                            {recalcTasksLock.isKeyLocked(b.id) ? (
                              <Loader2 className={SPIN_ICON} aria-hidden="true" />
                            ) : (
                              <RefreshCw className={SAGE_ICON} aria-hidden="true" />
                            )}
                            Shift {stalePostBirthByBreedingId.get(b.id)} Post-Birth Task
                            {stalePostBirthByBreedingId.get(b.id) === 1 ? '' : 's'}
                          </button>
                        )}
                      <button
                        type="button"
                        aria-label={`Record births / counts for ${b.damName} and ${b.sireName}, bred ${formatReadableDate(b.bredDateIso)}`}
                        onClick={() => openOutcomeModal(b)}
                        className="min-h-[44px] px-3.5 py-1.5 rounded-lg border border-[var(--workspace-border)] text-xs font-medium hover:bg-[var(--workspace-subtle)] whitespace-nowrap"
                      >
                        Record births / counts
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setBreedingCertPreview({ breeding: b, customNotes: '' })
                        }
                        title="Generate printable breeding certificate"
                        className="min-h-[44px] px-3 py-1.5 rounded-lg border border-[var(--workspace-border)] text-xs font-medium hover:bg-[var(--workspace-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <FileText className={SAGE_ICON} aria-hidden="true" />
                        Breeding Certificate
                      </button>
                      {onRebreedPair && canRebreedRow(b.status) && (
                        <button
                          type="button"
                          onClick={() =>
                            onRebreedPair({
                              sireId: b.sireId,
                              damId: b.damId,
                              sireName: b.sireName,
                              damName: b.damName,
                            })
                          }
                          aria-label={`Rebreed ${b.damName} and ${b.sireName}`}
                          className="min-h-[44px] min-w-[44px] px-3 py-1.5 rounded-lg border border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-xs font-semibold text-[var(--workspace-ink)] hover:brightness-95 whitespace-nowrap"
                        >
                          Rebreed
                        </button>
                      )}
                      {pendingDeleteBreedingId === b.id ? (
                        <ConfirmDeletePrompt
                          message={`Delete the pairing of ${b.damName} and ${b.sireName} bred ${formatReadableDate(b.bredDateIso)}? Its linked post-birth tasks are removed too. This cannot be undone.`}
                          onConfirm={() => {
                            if (pendingDeleteBreedingId !== b.id) return;
                            returnFocusBreedingIdRef.current = null;
                            setPendingDeleteBreedingId(null);
                            onDeleteBreeding(b.id);
                          }}
                          onCancel={() => {
                            returnFocusBreedingIdRef.current = b.id;
                            setPendingDeleteBreedingId(null);
                          }}
                        />
                      ) : (
                        <button
                          autoFocus={returnFocusBreedingIdRef.current === b.id}
                          type="button"
                          onFocus={() => {
                            if (returnFocusBreedingIdRef.current === b.id) {
                              returnFocusBreedingIdRef.current = null;
                            }
                          }}
                          onClick={() => setPendingDeleteBreedingId(b.id)}
                          aria-label={`Delete breeding record for ${b.damName} and ${b.sireName}, bred ${formatReadableDate(b.bredDateIso)}`}
                          title="Delete breeding record"
                          className="min-h-[44px] min-w-[44px] px-2 rounded-lg flex items-center justify-center text-[var(--workspace-muted)] hover:text-[var(--workspace-danger)] hover:bg-[var(--workspace-subtle)]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {breedingVirtual.windowRange.paddingBottom > 0 && (
              <div
                aria-hidden="true"
                style={{ height: `${breedingVirtual.windowRange.paddingBottom}px` }}
              />
            )}
          </div>
          {filteredBreedings.length > 0 && (
            <div className="pt-2 border-t border-[var(--workspace-border)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--workspace-muted)]">
              <span className="font-mono tabular-nums">
                Showing {breedingVirtual.windowRange.startIndex + 1}–
                {breedingVirtual.windowRange.endIndex + 1} of {filteredBreedings.length} breeding records
              </span>
              {breedingVirtual.windowRange.startIndex > 0 && (
                <button
                  type="button"
                  onClick={breedingVirtual.scrollToTop}
                  className="min-h-[44px] px-3 py-1 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-xs font-medium hover:bg-[var(--workspace-subtle)]"
                >
                  Back to Top
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>

    </>
  );
}
