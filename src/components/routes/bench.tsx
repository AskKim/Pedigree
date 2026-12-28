/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The Bench route: fast sequential weights, BCS, trims and moves.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * The lazy bench screen and the props the shell hands it. Part of `src/components/routes/`, where one module per route keeps screen work out of the boot-locked `src/App.tsx`.
 */

import type { ComponentProps } from 'react';
import { lazyNamedRoute } from '@utils/lazyRoute';
import type { RouteRenderContext, RouteView } from './types';

const BenchScreen = lazyNamedRoute<
  ComponentProps<typeof import('../BenchScreen')['BenchScreen']>
>(() => import('../BenchScreen'), 'BenchScreen', 'Bench');

export const benchRoute = {
  id: 'bench',
  label: 'Bench',
  render: ({ store, snapshot, activeSpeciesData, navigate }: RouteRenderContext) => (
    <BenchScreen
      activeData={activeSpeciesData}
      settings={snapshot.settings}
      onCommitEntry={(draft) =>
        store.commitBenchEntry(draft, { suppressStatusMessage: true })
      }
      onRevertEntry={(token) => store.revertBenchEntry(token)}
      onOpenAnimal={(animalId) => {
        store.setSelectedAnimalId(animalId);
        navigate('herd');
      }}
      onOpenPedigree={(animalId) => {
        store.setPedigreeAnimalId(animalId);
        navigate('pedigree');
      }}
      onQuickAddAnimal={(draft) => store.saveAnimal(draft)}
      onArchiveAnimal={(animalId) => store.archiveAnimals([animalId], true)}
      onBackToHub={() => navigate('dashboard')}
    />
  ),
} as const satisfies RouteView;
