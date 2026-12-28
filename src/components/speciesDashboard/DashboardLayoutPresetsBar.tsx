/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: One-tap layout buttons above your hub blocks ("Daily Chores",
 * "Show Season", "Minimal") so you can focus on what matters today without losing any records.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Presentational preset strip for WO-25 (`src/components/speciesDashboard/DashboardLayoutPresetsBar.tsx`).
 * Captions are derived exclusively from `enabledBlockIds` so disabled module names are never shown.
 */
import { Check, Eye, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import {
  DASHBOARD_PRESETS,
  formatDashboardPresetCaption,
  type DashboardPresetId,
  type SelectableDashboardPresetId,
} from '../../domain/dashboardPresets';
import type { SpeciesHubBlockId } from '../../domain/models';

export interface DashboardLayoutPresetsBarProps {
  enabledBlockIds: readonly SpeciesHubBlockId[];
  activePreset: DashboardPresetId;
  hiddenEnabledCount: number;
  onApplyPreset: (presetId: SelectableDashboardPresetId) => void;
  onShowAll: () => void;
}

export function DashboardLayoutPresetsBar({
  enabledBlockIds,
  activePreset,
  hiddenEnabledCount,
  onApplyPreset,
  onShowAll,
}: DashboardLayoutPresetsBarProps) {
  const [statusMessage, setStatusMessage] = useState('');

  if (enabledBlockIds.length === 0) return null;

  const handleSelectPreset = (presetId: SelectableDashboardPresetId, label: string) => {
    onApplyPreset(presetId);
    setStatusMessage(`Applied ${label} dashboard layout.`);
  };

  const handleShowAll = () => {
    onShowAll();
    setStatusMessage('Showing all enabled dashboard blocks.');
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="Dashboard layout presets"
          className="flex flex-wrap items-center gap-2"
        >
          {DASHBOARD_PRESETS.map((preset) => {
            const isActive = activePreset === preset.id;
            const caption = formatDashboardPresetCaption(preset.id, enabledBlockIds);
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleSelectPreset(preset.id, preset.label)}
                className={`inline-flex min-h-11 min-w-11 flex-col items-start justify-center rounded-xl border px-3 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] ${
                  isActive
                    ? 'border-2 border-[var(--workspace-sage)] bg-[var(--workspace-subtle)] text-[var(--workspace-ink)]'
                    : 'border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-[var(--workspace-ink)] hover:border-[var(--workspace-sage)]'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold leading-tight">
                  {isActive && (
                    <Check
                      className="h-3.5 w-3.5 shrink-0 text-[var(--workspace-sage)]"
                      aria-hidden="true"
                    />
                  )}
                  <span>{preset.label}</span>
                </span>
                <span className="text-xs leading-tight text-[var(--workspace-muted)]">
                  {caption}
                </span>
              </button>
            );
          })}
        </div>

        {activePreset === 'custom' && (
          <span className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] px-2.5 text-xs font-semibold text-[var(--workspace-muted)]">
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Custom</span>
          </span>
        )}

        {hiddenEnabledCount > 0 && (
          <button
            type="button"
            onClick={handleShowAll}
            className="inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-[var(--workspace-sage)] underline-offset-2 hover:bg-[var(--workspace-subtle)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
          >
            <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Show all</span>
          </button>
        )}
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {statusMessage}
      </p>
    </div>
  );
}
