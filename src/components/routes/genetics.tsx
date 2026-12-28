/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The Genetics Lab route: carrier status, the coat sandbox and pairing outcomes.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * The lazy genetics screen and the props the shell hands it. Part of `src/components/routes/`, where
 * one module per route keeps screen work out of the boot-locked `src/App.tsx`.
 *
 * This route is what makes `genetics` a real module: it has a screen in the route table, so hiding the
 * module removes the screen at runtime and its chunk from the release build.
 */

import type { ComponentProps } from 'react';
import { lazyNamedRoute } from '@utils/lazyRoute';
import type { RouteRenderContext, RouteView } from './types';

const GeneticsScreen = lazyNamedRoute<
  ComponentProps<typeof import('../GeneticsScreen')['GeneticsScreen']>
>(() => import('../GeneticsScreen'), 'GeneticsScreen', 'Genetics Lab');

export const geneticsRoute = {
  id: 'genetics',
  label: 'Genetics Lab',
  render: ({ store, activeSpeciesData, navigate }: RouteRenderContext) => (
    <GeneticsScreen
      activeData={activeSpeciesData}
      onBackToHub={() => navigate('dashboard')}
      onOpenBreeding={() => navigate('breeding')}
      onOpenAnimal={(animalId) => {
        store.setSelectedAnimalId(animalId);
        navigate('herd');
      }}
    />
  ),
} as const satisfies RouteView;
