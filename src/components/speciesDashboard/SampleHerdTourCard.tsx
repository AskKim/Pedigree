/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: A calm, optional 4-step walkthrough shown when you are exploring the
 * sample herd, so you can try Herd, Bench, and Breeding in about a minute.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Inline dismissible guided tour for WO-14 (`src/components/speciesDashboard/SampleHerdTourCard.tsx`).
 *
 * - Storage key: `'pedigree.sampleTour.v1'` (`{ dismissed: boolean; step: number }`).
 * - Once dismissed, stays dismissed even if the sample herd is reloaded later.
 * - Renders ONLY when `isSampleMode` is true (derived from real `sampleManaged`/seed IDs) and
 *   `!dismissed`. If the sample herd is removed mid-tour, the card disappears cleanly.
 * - Filters route steps via `isAppRouteEnabled` so hidden modules are never linked.
 */
import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { isAppRouteEnabled } from '@app/ModuleHider';
import type { WorkspaceRoute } from '../../hooks/workspaceStore/storeFacades';

export const SAMPLE_TOUR_STORAGE_KEY = 'pedigree.sampleTour.v1';

export interface SampleTourState {
  dismissed: boolean;
  step: number;
}

export interface SampleTourStep {
  id: string;
  title: string;
  body: string;
  actionLabel: string;
  route?: WorkspaceRoute;
}

export const ALL_SAMPLE_TOUR_STEPS: readonly SampleTourStep[] = [
  {
    id: 'herd',
    title: 'Meet your sample animals',
    body: "Tap Herd to open an animal's card, photo, and pedigree.",
    actionLabel: 'Open Herd',
    route: 'herd',
  },
  {
    id: 'bench',
    title: 'Walk the barn with Bench',
    body: 'Bench lets you log weights, nail trims, and quick notes down a row.',
    actionLabel: 'Try Bench',
    route: 'bench',
  },
  {
    id: 'breeding',
    title: 'Check a breeding pair',
    body: 'See estimated due dates and inbreeding (COI) before pairing two animals.',
    actionLabel: 'Open Breeding',
    route: 'breeding',
  },
  {
    id: 'ready',
    title: 'Ready for your real herd?',
    body: 'Sample animals (and any edits or offspring from them) clear together when you remove the sample herd in Settings or Getting Started.',
    actionLabel: 'Got it, close tour',
  },
];

export function filterActiveSampleTourSteps(
  isRouteEnabled: (route: WorkspaceRoute) => boolean = (r) => isAppRouteEnabled(r)
): SampleTourStep[] {
  return ALL_SAMPLE_TOUR_STEPS.filter((step) => !step.route || isRouteEnabled(step.route));
}

export function loadSampleTourState(): SampleTourState {
  try {
    if (typeof localStorage === 'undefined') return { dismissed: false, step: 0 };
    const raw = localStorage.getItem(SAMPLE_TOUR_STORAGE_KEY);
    if (!raw) return { dismissed: false, step: 0 };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { dismissed: false, step: 0 };
    const rec = parsed as { dismissed?: unknown; step?: unknown };
    return {
      dismissed: rec.dismissed === true,
      step: typeof rec.step === 'number' && Number.isInteger(rec.step) && rec.step >= 0 ? rec.step : 0,
    };
  } catch {
    return { dismissed: false, step: 0 };
  }
}

export function saveSampleTourState(state: SampleTourState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SAMPLE_TOUR_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Private mode or full quota: keep tour usable in memory for this session.
  }
}

interface SampleHerdTourCardProps {
  isSampleMode: boolean;
  onNavigate: (route: WorkspaceRoute) => void;
  isRouteEnabled?: (route: WorkspaceRoute) => boolean;
}

export function SampleHerdTourCard({
  isSampleMode,
  onNavigate,
  isRouteEnabled,
}: SampleHerdTourCardProps) {
  const steps = useMemo(
    () => filterActiveSampleTourSteps(isRouteEnabled),
    [isRouteEnabled]
  );
  const [state, setState] = useState<SampleTourState>(() => loadSampleTourState());
  const [dismissAnnouncement, setDismissAnnouncement] = useState('');

  if (!isSampleMode || state.dismissed || steps.length === 0) {
    return dismissAnnouncement ? (
      <p role="status" aria-live="polite" className="sr-only">
        {dismissAnnouncement}
      </p>
    ) : null;
  }

  const safeIndex = Math.min(Math.max(0, state.step), steps.length - 1);
  const current = steps[safeIndex];
  const isFirst = safeIndex === 0;
  const isLast = safeIndex === steps.length - 1;

  const updateState = (next: SampleTourState) => {
    setState(next);
    saveSampleTourState(next);
  };

  const handleDismiss = () => {
    setDismissAnnouncement('Quick tour dismissed.');
    updateState({ dismissed: true, step: safeIndex });
  };

  const handleStepChange = (nextIndex: number) => {
    const clamped = Math.min(Math.max(0, nextIndex), steps.length - 1);
    updateState({ dismissed: false, step: clamped });
  };

  return (
    <section
      role="region"
      aria-label="Sample herd quick tour"
      className="rounded-2xl border border-[var(--workspace-sage)]/50 bg-[var(--workspace-sage-tint)] p-4 space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--workspace-sage)]">
            Quick Tour · Step {safeIndex + 1} of {steps.length}
          </p>
          <h2 className="font-display text-base font-semibold text-[var(--workspace-ink)]">
            {current.title}
          </h2>
          <p className="text-sm text-[var(--workspace-ink)]">{current.body}</p>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss quick tour"
          className="min-h-11 min-w-11 px-2.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-semibold text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)] inline-flex items-center justify-center gap-1 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
        >
          <X className="w-4 h-4" aria-hidden="true" />
          <span className="max-sm:sr-only">Dismiss tour</span>
        </button>
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {`Step ${safeIndex + 1} of ${steps.length}: ${current.title}`}
      </p>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isFirst}
            onClick={() => handleStepChange(safeIndex - 1)}
            className="min-h-11 min-w-11 px-3 py-1.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-semibold text-[var(--workspace-ink)] inline-flex items-center gap-1 disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back</span>
          </button>
          {!isLast && (
            <button
              type="button"
              onClick={() => handleStepChange(safeIndex + 1)}
              className="min-h-11 min-w-11 px-3 py-1.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-semibold text-[var(--workspace-ink)] inline-flex items-center gap-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
            >
              <span>Next</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (current.route) {
                saveSampleTourState({ dismissed: false, step: safeIndex });
                onNavigate(current.route);
              } else {
                handleDismiss();
              }
            }}
            className="min-h-11 min-w-11 px-4 py-1.5 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold inline-flex items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
          >
            {current.actionLabel}
          </button>
        </div>
      </div>
    </section>
  );
}
