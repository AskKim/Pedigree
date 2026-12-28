/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Compact read-only scorecard showing confirmed litters, live born, weaned,
 * survival rate, best litter, average weaned, days since last litter, and dam rest status.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * WO-35. Reuses `computeParentScorecard` and WO-29 `evaluateDamRestStatus` / `loadRestWindowDays`.
 * Hidden completely when `scorecard.litterCount === 0`.
 */

import { useMemo } from 'react';
import type { BreedingRecord } from '../../domain/models';
import { todayDateIso } from '../../domain/models';
import { computeParentScorecard } from '../../domain/parentProductionScorecard';
import {
  evaluateDamRestStatus,
  loadRestWindowDays,
} from '../../domain/breedingRestWindow';

interface ParentScorecardCardProps {
  animalId: string;
  role: 'dam' | 'sire';
  breedings: ReadonlyArray<BreedingRecord>;
  speciesKey: string;
  todayIso?: string;
}

export function ParentScorecardCard({
  animalId,
  role,
  breedings,
  speciesKey,
  todayIso,
}: ParentScorecardCardProps) {
  const effectiveToday = todayIso ?? todayDateIso();

  const scorecard = useMemo(
    () => computeParentScorecard(animalId, role, breedings, effectiveToday),
    [animalId, role, breedings, effectiveToday]
  );

  const restStatus = useMemo(() => {
    if (role !== 'dam' || scorecard.litterCount === 0) return null;
    const minRestDays = loadRestWindowDays(speciesKey);
    return evaluateDamRestStatus(animalId, breedings, effectiveToday, minRestDays);
  }, [role, scorecard.litterCount, speciesKey, animalId, breedings, effectiveToday]);

  if (scorecard.litterCount === 0) return null;

  const fosteredNote = scorecard.totalWeaned > scorecard.totalLiveBorn;
  const lastLitterValue =
    scorecard.daysSinceLastLitter !== null
      ? `${scorecard.daysSinceLastLitter}d ago`
      : scorecard.lastLitterDateIso
        ? scorecard.lastLitterDateIso
        : '—';

  const restLabel =
    restStatus && restStatus.status !== 'no-history'
      ? restStatus.status === 'rested'
        ? `Rested (${restStatus.daysSince}d)`
        : `Resting (${restStatus.daysRemaining}d left)`
      : null;

  return (
    <section
      role="region"
      aria-label="Production scorecard"
      className="rounded-2xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] p-3.5 sm:p-4 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--workspace-ink)]">
          Production Scorecard
        </h3>
        {restLabel && (
          <span className="text-xs font-medium text-[var(--workspace-muted)]">
            {restLabel}
          </span>
        )}
      </div>

      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 text-sm">
        <div>
          <dt className="text-xs text-[var(--workspace-muted)]">Confirmed litters</dt>
          <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--workspace-ink)] mt-0.5">
            {scorecard.litterCount}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--workspace-muted)]">Live born</dt>
          <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--workspace-ink)] mt-0.5">
            {scorecard.totalLiveBorn}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--workspace-muted)]">Weaned</dt>
          <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--workspace-ink)] mt-0.5">
            {scorecard.totalWeaned}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--workspace-muted)]">Survival</dt>
          <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--workspace-ink)] mt-0.5">
            {scorecard.survivalPercent !== null ? `${scorecard.survivalPercent}%` : '—'}
            {fosteredNote && (
              <span className="ml-1 font-sans text-xs font-normal text-[var(--workspace-muted)]">
                (incl. fostered)
              </span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--workspace-muted)]">Best litter</dt>
          <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--workspace-ink)] mt-0.5">
            {scorecard.bestLitterWeaned} weaned
          </dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--workspace-muted)]">Avg weaned</dt>
          <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--workspace-ink)] mt-0.5">
            {scorecard.avgWeanCount !== null ? scorecard.avgWeanCount : '—'}
          </dd>
        </div>
        {scorecard.totalStillborn > 0 && (
          <div>
            <dt className="text-xs text-[var(--workspace-muted)]">Stillborn</dt>
            <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--workspace-ink)] mt-0.5">
              {scorecard.totalStillborn}
            </dd>
          </div>
        )}
        <div>
          <dt className="text-xs text-[var(--workspace-muted)]">Last litter</dt>
          <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--workspace-ink)] mt-0.5">
            {lastLitterValue}
          </dd>
        </div>
      </dl>
    </section>
  );
}
