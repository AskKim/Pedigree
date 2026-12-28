/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The Calendar route: shows, chores and breedings on one month, read-only.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * The lazy Calendar screen and the props the shell hands it. Part of `src/components/routes/`, where
 * one module per route keeps screen work out of the boot-locked `src/App.tsx`.
 *
 * This route is what makes `calendar` a real module: it has a screen in the route table, so hiding
 * the module removes the screen and its chunk leaves the release build. It owns no records and
 * writes nothing — `shows`, `tasks` and `breedings` are read where they already live.
 *
 * A show is opened on the Shows & Events screen, a different module; that screen is reached here
 * only because the Calendar screen checks `isAppRouteEnabled('shows')` before it offers the link.
 */

import type { ComponentProps } from 'react';
import { lazyNamedRoute } from '@utils/lazyRoute';
import { todayDateIso } from '../../domain/models';
import type { RouteRenderContext, RouteView } from './types';

const CalendarScreen = lazyNamedRoute<
  ComponentProps<typeof import('../CalendarScreen')['CalendarScreen']>
>(() => import('../CalendarScreen'), 'CalendarScreen', 'Calendar');

export const calendarRoute = {
  id: 'calendar',
  label: 'Calendar',
  render: ({ store, snapshot, activeSpeciesData, navigate }: RouteRenderContext) => (
    <CalendarScreen
      speciesProfile={activeSpeciesData.speciesProfile}
      shows={activeSpeciesData.shows}
      tasks={activeSpeciesData.tasks}
      breedings={activeSpeciesData.breedings}
      animals={activeSpeciesData.animals}
      settings={snapshot.settings}
      today={todayDateIso()}
      onBackToHub={() => navigate('dashboard')}
      onOpenShow={() => navigate('shows')}
      onOpenTask={() => navigate('tasks')}
      onOpenBreeding={() => navigate('breeding')}
      key={store.activeSpeciesData?.speciesProfile.name}
    />
  ),
} as const satisfies RouteView;
