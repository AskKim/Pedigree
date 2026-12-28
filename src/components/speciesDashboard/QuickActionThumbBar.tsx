/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Four large, thumb-friendly shortcut buttons near the top of the species
 * hub so your everyday screens are one tap away. Tap "Customize" to pick which shortcuts sit here.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Customizable 4-slot thumb bar for WO-26 (`src/components/speciesDashboard/QuickActionThumbBar.tsx`).
 * Filters all actions strictly via `isAppRouteEnabled` and reuses parent `onNavigate` exclusively
 * (no invented or dead callbacks).
 */
import {
  BarChart3,
  Calendar,
  CheckSquare,
  ClipboardCheck,
  GitFork,
  Heart,
  RotateCcw,
  SlidersHorizontal,
  StickyNote,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { isAppRouteEnabled } from '@app/ModuleHider';
import {
  ALL_DASHBOARD_QUICK_ACTIONS,
  DEFAULT_QUICK_ACTION_IDS,
  getDashboardQuickActionDef,
  loadDashboardQuickActionIds,
  resolveDashboardQuickActions,
  saveDashboardQuickActionIds,
  swapQuickActionSlot,
  type DashboardQuickActionId,
} from '../../domain/dashboardQuickActions';
import type { WorkspaceRoute } from '../../hooks/workspaceStore/workspaceRoutes';

const ACTION_ICONS: Readonly<Record<DashboardQuickActionId, LucideIcon>> = {
  bench: ClipboardCheck,
  herd: Users,
  breeding: Heart,
  pedigree: GitFork,
  tasks: CheckSquare,
  memo: StickyNote,
  reports: BarChart3,
  calendar: Calendar,
};

export interface QuickActionThumbBarProps {
  onNavigate: (route: WorkspaceRoute) => void;
}

export function QuickActionThumbBar({ onNavigate }: QuickActionThumbBarProps) {
  const baseId = useId();
  const customizeBtnRef = useRef<HTMLButtonElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  const enabledActions = useMemo(
    () => ALL_DASHBOARD_QUICK_ACTIONS.filter((action) => isAppRouteEnabled(action.routeId)),
    []
  );
  const enabledIds = useMemo(
    () => enabledActions.map((action) => action.id),
    [enabledActions]
  );

  const [savedIds, setSavedIds] = useState<unknown>(() => loadDashboardQuickActionIds());
  const activeIds = useMemo(
    () => resolveDashboardQuickActions(savedIds, enabledIds),
    [savedIds, enabledIds]
  );

  const [customizing, setCustomizing] = useState(false);
  const [draftIds, setDraftIds] = useState<DashboardQuickActionId[]>([]);
  const [statusMessage, setStatusMessage] = useState('');

  if (activeIds.length === 0) return null;

  const canCustomize = enabledIds.length > 1;

  const returnFocusToCustomize = () => {
    queueMicrotask(() => {
      if (customizeBtnRef.current && customizeBtnRef.current.isConnected) {
        customizeBtnRef.current.focus({ preventScroll: true });
      }
    });
  };

  const handleOpenCustomize = () => {
    setDraftIds(activeIds);
    setCustomizing(true);
    queueMicrotask(() => {
      cancelBtnRef.current?.focus({ preventScroll: true });
    });
  };

  const handleCancel = () => {
    setCustomizing(false);
    setDraftIds([]);
    returnFocusToCustomize();
  };

  const handleSave = () => {
    const resolved = resolveDashboardQuickActions(draftIds, enabledIds);
    const saved = saveDashboardQuickActionIds(resolved);
    setSavedIds(resolved);
    setCustomizing(false);
    setDraftIds([]);
    setStatusMessage(
      saved
        ? 'Quick actions saved.'
        : 'Updated for this session only — device storage is unavailable.'
    );
    returnFocusToCustomize();
  };

  const handleResetDefaults = () => {
    const defaults = resolveDashboardQuickActions(DEFAULT_QUICK_ACTION_IDS, enabledIds);
    setDraftIds(defaults);
    setStatusMessage('Reset preview to default quick actions. Tap Save to keep.');
  };

  const handlePickerKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      handleCancel();
    }
  };

  return (
    <section
      className="space-y-2"
      onKeyDown={customizing ? handlePickerKeyDown : undefined}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--workspace-muted)]">
          Quick Actions
        </span>
        {canCustomize && (
          <button
            ref={customizeBtnRef}
            type="button"
            aria-expanded={customizing}
            onClick={() => (customizing ? handleCancel() : handleOpenCustomize())}
            className="inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-[var(--workspace-muted)] transition-colors hover:bg-[var(--workspace-subtle)] hover:text-[var(--workspace-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Customize</span>
          </button>
        )}
      </div>

      <nav
        aria-label="Quick actions"
        className={`quick-action-thumb-grid grid gap-2 ${
          activeIds.length === 1
            ? 'grid-cols-1'
            : activeIds.length === 2
              ? 'grid-cols-2'
              : activeIds.length === 3
                ? 'grid-cols-2 sm:grid-cols-3'
                : 'grid-cols-2 sm:grid-cols-4'
        }`}
      >
        {activeIds.map((actionId) => {
          const def = getDashboardQuickActionDef(actionId);
          const Icon = ACTION_ICONS[actionId];
          return (
            <button
              key={actionId}
              type="button"
              onClick={() => onNavigate(def.routeId)}
              className="inline-flex min-h-12 min-w-11 items-center justify-center gap-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] px-3 py-2 text-sm font-semibold text-[var(--workspace-ink)] transition-colors hover:border-[var(--workspace-sage)] hover:bg-[var(--workspace-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
            >
              <Icon className="h-4 w-4 shrink-0 text-[var(--workspace-sage)]" aria-hidden="true" />
              <span className="truncate">{def.label}</span>
            </button>
          );
        })}
      </nav>

      {customizing && (
        <div className="space-y-3 rounded-2xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] p-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {draftIds.map((selectedId, slotIndex) => {
              const selectId = `${baseId}-slot-${slotIndex}`;
              return (
                <div key={selectId} className="space-y-1">
                  <label
                    htmlFor={selectId}
                    className="block text-xs font-semibold text-[var(--workspace-muted)]"
                  >
                    Slot {slotIndex + 1}
                  </label>
                  <select
                    id={selectId}
                    value={selectedId}
                    onChange={(event) => {
                      const nextId = event.target.value as DashboardQuickActionId;
                      setDraftIds((current) => swapQuickActionSlot(current, slotIndex, nextId));
                    }}
                    className="min-h-11 w-full rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] px-3 text-sm font-medium text-[var(--workspace-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                  >
                    {enabledActions.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] px-3 text-xs font-semibold text-[var(--workspace-ink)] transition-colors hover:bg-[var(--workspace-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Reset defaults</span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                ref={cancelBtnRef}
                type="button"
                onClick={handleCancel}
                className="min-h-11 min-w-11 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] px-4 text-xs font-semibold text-[var(--workspace-ink)] transition-colors hover:bg-[var(--workspace-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="min-h-11 min-w-11 rounded-xl bg-[var(--workspace-sage)] px-4 text-xs font-semibold text-[var(--workspace-on-sage)] transition-colors hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] focus-visible:ring-offset-2"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      <p role="status" aria-live="polite" className="sr-only">
        {statusMessage}
      </p>
    </section>
  );
}
