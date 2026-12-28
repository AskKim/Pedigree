/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The ready page a species hub shows before any animal, breeding or chore is logged, with buttons to add the first animal or sample data.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Moved unchanged out of `src/components/SpeciesDashboardScreen.tsx`: the empty-state JSX, its
 * route-gated buttons, wording and class names stay the same.
 */

import {
  ArrowRight,
  BookOpen,
  DollarSign,
  Dna,
  Gavel,
  HeartPulse,
  ListChecks,
  StickyNote,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { isAppRouteEnabled } from '@app/ModuleHider';
import { getSafeSessionStorage } from '../../app/ports/storageProbes';
import { FIRST_ANIMAL_DOOR_KEY } from '../../domain/models';
import type { SpeciesDashboardStoreProps } from '../speciesDashboardStoreProps';
import { PinnedMemoCard } from './PinnedMemoCard';

const BUTTON_BASE_CLASS =
  'min-h-[44px] px-4 py-2.5 rounded-xl border border-[var(--workspace-border)] text-xs font-medium hover:bg-[var(--workspace-subtle)]';
const ROUTE_BUTTON_CLASS = `${BUTTON_BASE_CLASS} inline-flex items-center gap-2`;
const ICON_SAGE_CLASS = 'w-3.5 h-3.5 text-[var(--workspace-sage)]';

interface SpeciesDashboardEmptyStateProps {
  speciesProfile: SpeciesDashboardStoreProps['activeData']['speciesProfile'];
  activeData: SpeciesDashboardStoreProps['activeData'];
  store: SpeciesDashboardStoreProps['store'];
  onNavigate: SpeciesDashboardStoreProps['onNavigate'];
  onOpenHealthReference: SpeciesDashboardStoreProps['onOpenHealthReference'];
  speciesSettingsSection: ReactNode;
}

export function SpeciesDashboardEmptyState({
  speciesProfile,
  activeData,
  store,
  onNavigate,
  onOpenHealthReference,
  speciesSettingsSection,
}: SpeciesDashboardEmptyStateProps) {
  const routeButtons = [
    { route: 'genetics' as const, icon: Dna, label: 'Genetics Lab' },
    { route: 'tasks' as const, icon: ListChecks, label: 'Tasks' },
    {
      route: 'journal' as const,
      icon: BookOpen,
      label: `Personal Journal (${activeData.journalEntries.length})`,
    },
    { route: 'economics' as const, icon: DollarSign, label: 'Economics, Yields & 4-H Books' },
    {
      route: 'judge' as const,
      icon: Gavel,
      label: `Judge's Notebook (${activeData.judgeAssignments.length})`,
    },
    { route: 'healthReference' as const, icon: HeartPulse, label: 'Health Wikis & Vet PDFs' },
  ];
  return (
    <div className="space-y-6">
      <PinnedMemoCard
        speciesProfile={speciesProfile}
        onOpenMemo={() => onNavigate('memo')}
      />
      <div className="bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl p-8 text-center space-y-4">
        <h2 className="font-display text-2xl font-semibold">
          {speciesProfile.name} Hub is Ready
        </h2>
        <p className="text-sm text-[var(--workspace-muted)] max-w-lg mx-auto">
          No {speciesProfile.name.toLowerCase()} records are logged yet. Register your first{' '}
          {speciesProfile.maleLabel.toLowerCase()} or{' '}
          {speciesProfile.femaleLabel.toLowerCase()} to start your own herd, or load a sample herd
          to look around.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {isAppRouteEnabled('herd') && (
          <button
            type="button"
            onClick={() => {
              try {
                getSafeSessionStorage()?.setItem(FIRST_ANIMAL_DOOR_KEY, speciesProfile.name);
              } catch {
                // Blocked storage: the herd opens as before and keeps its own Register button.
              }
              onNavigate('herd');
            }}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold"
          >
            Add {speciesProfile.name}
          </button>
          )}
          <button
            type="button"
            onClick={() => store.seedSpeciesSampleData(speciesProfile.name)}
            className={BUTTON_BASE_CLASS}
          >
            Add sample data
          </button>
          {isAppRouteEnabled('memo') && (
          <button
            type="button"
            onClick={() => onNavigate('memo')}
            className="min-h-[44px] px-4 py-2.5 rounded-xl border-2 border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)] text-xs font-semibold hover:brightness-105 transition-all inline-flex items-center gap-2"
          >
            <span className="p-1 rounded-md bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] inline-flex items-center justify-center">
              <StickyNote className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
            <span>Open {speciesProfile.name} Memo Pad</span>
            <ArrowRight className={ICON_SAGE_CLASS} aria-hidden="true" />
          </button>
          )}
          {routeButtons.map(({ route, icon: Icon, label }) => {
            if (!isAppRouteEnabled(route)) return null;
            const onClick =
              route === 'healthReference'
                ? onOpenHealthReference
                  ? () => onOpenHealthReference('all')
                  : undefined
                : () => onNavigate(route);
            if (!onClick) return null;
            return (
              <button
                key={route}
                type="button"
                onClick={onClick}
                className={ROUTE_BUTTON_CLASS}
              >
                <Icon className={ICON_SAGE_CLASS} aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {speciesSettingsSection}
    </div>
  );
}
