/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The "Species:" bar that sits above a species workspace, with the quick
 * switch back to All Species. It stays out of the way on screens that are not about one species —
 * Home, Settings, the Import/Export hub, Developer, and the whole Admin room.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * The contextual species switcher (`ActiveSpeciesSwitcher`), lifted out of the boot-locked
 * `src/App.tsx`.
 *
 * It decides for itself whether it belongs on the current route, which is the whole point of the
 * extraction: Admin-owned screens (`admin`, `prompts`, `suggestions`, `modules`, `workflows`) are
 * suppressed by ownership through `isAdminOwnedRoute`, so a new Admin sub-page needs no new shell
 * edit and no new boot-hash re-pin. The shell keeps passing the data; this component owns the
 * visibility rule.
 */

import { useSyncExternalStore } from 'react';
import { isAdminOwnedRoute } from '@app/moduleHiderIds';
import { getSpeciesDueCounts, subscribeSpeciesDueCounts } from '@app/speciesDueCountsStore';
import {
  formatOtherSpeciesAttentionNote,
  formatSpeciesOptionLabel,
  lookupSpeciesDueSummary,
  type SpeciesDueSummary,
} from '../domain/speciesDueCounts';
import type { WorkspaceRoute } from '../hooks/workspaceStore/storeFacades';

/** Routes that show no single species, on top of everything Admin owns. The memo pad owns its own
 * scope dropdown (a species pad or All species), so the shell species bar stays off that route. */
const SPECIES_FREE_ROUTES: ReadonlySet<WorkspaceRoute> = new Set<WorkspaceRoute>([
  'home',
  'settings',
  'importExport',
  'development',
  'memo',
]);

interface SpeciesProfileLabels {
  readonly maleLabel: string;
  readonly femaleLabel: string;
  readonly offspringLabel: string;
  readonly gestationDays: number;
}

interface ActiveSpeciesSwitcherProps {
  readonly route: WorkspaceRoute;
  readonly activeSpeciesName: string;
  readonly speciesProfiles: readonly { readonly id: string; readonly name: string }[];
  readonly profile: SpeciesProfileLabels;
  readonly dueCountsBySpecies?: Readonly<Record<string, SpeciesDueSummary>>;
  readonly onSelectSpecies: (speciesName: string) => void;
  readonly onSwitchSpeciesHome: () => void;
}

/** The select's last entry: it opens the species hub instead of choosing a species in place. */
const ALL_SPECIES_OPTION = '__all-species__';

/** Truncates only overly long species names so due/overdue counts stay visible inside `<select>`. */
function formatSwitcherOptionText(
  speciesName: string,
  summary?: SpeciesDueSummary
): string {
  const maxNameLength = 24;
  if (summary && summary.totalAttention > 0 && speciesName.length > maxNameLength) {
    return formatSpeciesOptionLabel(`${speciesName.slice(0, maxNameLength - 1).trimEnd()}…`, summary);
  }
  return formatSpeciesOptionLabel(speciesName, summary);
}

/** True when the bar belongs on this route: a species workspace that Admin does not own. */
export function showsSpeciesSwitcher(route: WorkspaceRoute): boolean {
  if (SPECIES_FREE_ROUTES.has(route)) return false;
  return !isAdminOwnedRoute(route);
}

export function ActiveSpeciesSwitcher({
  route,
  activeSpeciesName,
  speciesProfiles,
  profile,
  dueCountsBySpecies,
  onSelectSpecies,
  onSwitchSpeciesHome,
}: ActiveSpeciesSwitcherProps) {
  const liveDueCounts = useSyncExternalStore(
    subscribeSpeciesDueCounts,
    getSpeciesDueCounts,
    getSpeciesDueCounts
  );

  if (!showsSpeciesSwitcher(route)) return null;

  const resolvedDueCounts = dueCountsBySpecies ?? liveDueCounts;
  const otherSpeciesNote = formatOtherSpeciesAttentionNote(
    speciesProfiles,
    activeSpeciesName,
    resolvedDueCounts
  );

  return (
    <div
      className={`bg-(--workspace-surface) border border-(--workspace-border) rounded-2xl px-4 py-1.5 sm:py-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5${
        route === 'herd' ? ' max-sm:-mt-[18px] max-sm:py-1' : ''
      }`}
    >
      <div className="flex flex-nowrap items-center gap-3 min-w-0 max-w-full">
        <label
          htmlFor="active-species-switcher"
          className="text-xs text-(--workspace-muted) shrink-0"
        >
          Species:
        </label>
        <select
          id="active-species-switcher"
          value={activeSpeciesName}
          onChange={(e) => {
            // One switcher: the hub is the last choice in this list, not a second control beside it.
            // A phone hides the header "All Species" link, so this option is its way out.
            if (e.target.value === ALL_SPECIES_OPTION) {
              onSwitchSpeciesHome();
              return;
            }
            onSelectSpecies(e.target.value);
          }}
          className="min-h-11 min-w-0 max-w-full px-3 py-1.5 rounded-lg bg-(--workspace-canvas) border border-(--workspace-border) text-xs font-semibold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--workspace-sage) focus-visible:ring-offset-1"
        >
          {speciesProfiles.map((sp) => (
            <option key={sp.id} value={sp.name}>
              {formatSwitcherOptionText(sp.name, lookupSpeciesDueSummary(sp, resolvedDueCounts))}
            </option>
          ))}
          <option value={ALL_SPECIES_OPTION}>All Species — choose another…</option>
        </select>

        <span className="text-xs text-(--workspace-muted) hidden md:inline shrink-0">
          {profile.maleLabel} / {profile.femaleLabel} / {profile.offspringLabel} ·{' '}
          {profile.gestationDays}d gestation
        </span>
      </div>

      {otherSpeciesNote && (
        <p
          role="status"
          aria-live="polite"
          className="text-xs text-(--workspace-ink) min-w-0 max-w-full sm:whitespace-nowrap tabular-nums"
        >
          {otherSpeciesNote}
        </p>
      )}
    </div>
  );
}
