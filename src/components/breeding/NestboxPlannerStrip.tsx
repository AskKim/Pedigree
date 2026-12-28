/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Compact strip showing expected births per week this month and whether
 * your available nestboxes cover each week.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * UI component for WO-34. Filters breedings to the active species before calling
 * `buildMonthlyNestboxPlan`. Shortfall is always announced in plain text (never color alone).
 */

import { useEffect, useId, useMemo, useState } from 'react';
import {
  buildMonthlyNestboxPlan,
  loadAvailableNestboxes,
  saveAvailableNestboxes,
} from '../../domain/nestboxPlanner';
import { isSameSpecies, todayDateIso, type BreedingRecord } from '../../domain/models';

interface NestboxPlannerStripProps {
  breedings: ReadonlyArray<BreedingRecord>;
  speciesName: string;
}

export function NestboxPlannerStrip({ breedings, speciesName }: NestboxPlannerStripProps) {
  const inputId = useId();
  const yearMonth = todayDateIso().slice(0, 7);

  const [availableInput, setAvailableInput] = useState<string>(() => {
    const saved = loadAvailableNestboxes(speciesName);
    return saved === null ? '' : String(saved);
  });

  useEffect(() => {
    const saved = loadAvailableNestboxes(speciesName);
    setAvailableInput(saved === null ? '' : String(saved));
  }, [speciesName]);

  const parsedAvailable: number | null = useMemo(() => {
    const trimmed = availableInput.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0) return null;
    return Math.floor(num);
  }, [availableInput]);

  const speciesBreedings = useMemo(
    () => breedings.filter((b) => isSameSpecies(b.species, speciesName)),
    [breedings, speciesName]
  );

  const plan = useMemo(
    () => buildMonthlyNestboxPlan(speciesBreedings, yearMonth, parsedAvailable),
    [speciesBreedings, yearMonth, parsedAvailable]
  );

  const isInvalidAvailable = availableInput.trim() !== '' && parsedAvailable === null;
  const errorId = `${inputId}-error`;

  const handleAvailableChange = (raw: string) => {
    setAvailableInput(raw);
    const trimmed = raw.trim();
    if (!trimmed) {
      saveAvailableNestboxes(speciesName, null);
      return;
    }
    const num = Number(trimmed);
    if (Number.isFinite(num) && num >= 0) {
      saveAvailableNestboxes(speciesName, Math.floor(num));
    }
  };

  return (
    <section
      aria-label="Nestboxes needed this month"
      className="rounded-2xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] p-3.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="space-y-0.5 min-w-0">
          <h2 className="text-sm font-semibold text-[var(--workspace-ink)]">
            Nestboxes Needed This Month ({yearMonth})
          </h2>
          {plan.totalDue === 0 ? (
            <p className="text-xs text-[var(--workspace-muted)]">
              No active breedings due in {yearMonth}.
            </p>
          ) : (
            <p className="text-xs text-[var(--workspace-muted)]">
              {plan.totalDue} active {plan.totalDue === 1 ? 'breeding' : 'breedings'} due this month
              {plan.availableNestboxes !== null
                ? ` · ${plan.availableNestboxes} ${plan.availableNestboxes === 1 ? 'nestbox' : 'nestboxes'} available`
                : ''}
            </p>
          )}
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <div className="flex items-center gap-2">
            <label
              htmlFor={inputId}
              className="text-xs font-medium text-[var(--workspace-ink)] whitespace-nowrap"
            >
              Available nestboxes
            </label>
            <input
              id={inputId}
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={availableInput}
              placeholder="Unset"
              aria-invalid={isInvalidAvailable || undefined}
              aria-describedby={isInvalidAvailable ? errorId : undefined}
              onChange={(e) => handleAvailableChange(e.target.value)}
              className="w-20 min-h-11 px-2.5 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-sm text-[var(--workspace-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
            />
          </div>
          {isInvalidAvailable && (
            <p id={errorId} role="alert" className="text-xs text-[var(--workspace-terracotta)] font-medium">
              Enter 0 or a positive whole number.
            </p>
          )}
        </div>
      </div>

      {plan.totalDue > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Weekly nestbox demand">
          {plan.weeks.map((week) => (
            <li
              key={week.weekNumber}
              className={`rounded-xl border px-3 py-1.5 text-xs ${
                week.isShort
                  ? 'border-[var(--workspace-terracotta)] bg-[var(--workspace-terracotta-tint)] font-semibold text-[var(--workspace-ink)]'
                  : 'border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-[var(--workspace-ink)]'
              }`}
            >
              <span>
                {week.label} ({week.dayRange}): {week.count} due
              </span>
              {week.isShort && <span> — {week.shortBy} short</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
