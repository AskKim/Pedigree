/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The Calendar — one month view of everything dated: shows and their entry
 * deadlines, open chores, and breedings (bred and due), on the same grid the breeding calendar uses.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * `src/components/CalendarScreen.tsx`, mounted by `src/components/routes/calendar.tsx` as the
 * `calendar` route.
 *
 * READ-ONLY BY DESIGN (plan row `calendar-screen`): it owns no records and adds no storage table.
 * Every date comes from `buildBreedingCalendarMonth`, the one engine in `@domain/breedingCalendar`,
 * fed with `shows`, `tasks` and `breedings` the store already holds, through the same
 * `MonthGrid` (`src/components/calendar/MonthGrid.tsx`) the breeding panel now renders. The
 * calendar is a fourth surface that reads the others; it never becomes their owner.
 *
 * Two views over the same month model: Month (the grid) and Agenda (the month's events, in date
 * order). A show in either view opens the Shows & Events screen, which is a separate module; when
 * that module is hidden the show name is plain text, so a hidden screen is never linked to.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Check, ChevronLeft, ChevronRight, List, Plus } from 'lucide-react';
import { HubPageHeader } from './HubPageHeader';
import { isAppRouteEnabled } from '@app/ModuleHider';
import {
  filterCalendarEvents,
  loadDisabledCalendarCategories,
  saveCalendarFilterPrefs,
  type CalendarCategoryId,
} from '../domain/calendarFilters';
import {
  BreedingCalendarEvent,
  buildBreedingCalendarMonth,
  shiftMonthKey,
} from '../domain/breedingCalendar';
import {
  formatReadableDate,
  normalizeWeatherForecastSettings,
  type Animal,
  type BreedingRecord,
  type ShowEvent,
  type SpeciesProfile,
  type WorkspaceSettings,
  type WorkspaceTask,
} from '../domain/models';
import { MonthGrid, getEventToneClasses } from './calendar/MonthGrid';

interface CalendarScreenProps {
  speciesProfile: SpeciesProfile;
  shows: ShowEvent[];
  tasks: WorkspaceTask[];
  breedings: BreedingRecord[];
  animals: Animal[];
  settings: WorkspaceSettings;
  today: string;
  onBackToHub: () => void;
  onOpenShow: () => void;
  onOpenTask?: ((taskId: string) => void) | undefined;
  onOpenBreeding?: ((breedingId: string) => void) | undefined;
  onAddTaskForDate?: ((dateIso: string) => void) | undefined;
}

type CalendarView = 'month' | 'agenda';

/**
 * After a day tap, bring the chosen day's panel fully into view. On a phone the panel sits below
 * the month grid, so a tap near the fold would leave its bottom off-screen. Stay still when the
 * panel is already whole on screen, so desktop does not repositionCalendarPanel.
 */
function bringSelectedDayPanelIntoView(panel: HTMLElement | null): void {
  if (typeof window === 'undefined' || !panel) return;
  const repositionCalendarPanel = () => {
    const rect = panel.getBoundingClientRect();
    const header = document.querySelector<HTMLElement>('header.sticky');
    const headerRect = header?.getBoundingClientRect();
    const topLimit = headerRect && headerRect.height > 0 ? headerRect.bottom : 0;
    const nav = document.querySelector<HTMLElement>('nav[aria-label="Mobile Bottom Navigation"]');
    const navRect = nav?.getBoundingClientRect();
    const bottomLimit =
      navRect && navRect.height > 0 ? navRect.top : window.innerHeight;
    const margin = 8;
    let delta = 0;
    if (rect.bottom > bottomLimit - margin) delta = rect.bottom - (bottomLimit - margin);
    if (rect.top - delta < topLimit + margin) delta = rect.top - (topLimit + margin);
    if (Math.abs(delta) < 0.5) return;
    window.scrollTo({ top: Math.max(0, window.scrollY + delta), left: 0, behavior: 'auto' });
  };
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => requestAnimationFrame(repositionCalendarPanel));
  } else {
    repositionCalendarPanel();
  }
}

const VIEWS: ReadonlyArray<{ id: CalendarView; label: string }> = [
  { id: 'month', label: 'Month' },
  { id: 'agenda', label: 'Agenda' },
];

export function CalendarScreen({
  speciesProfile,
  shows,
  tasks,
  breedings,
  animals,
  settings,
  today,
  onBackToHub,
  onOpenShow,
  onOpenTask,
  onOpenBreeding,
  onAddTaskForDate,
}: CalendarScreenProps) {
  const todayMonthKey = today.slice(0, 7);
  const [monthKey, setMonthKey] = useState(todayMonthKey);
  const [selectedDateIso, setSelectedDateIso] = useState(today);
  const dayPanelRef = useRef<HTMLElement | null>(null);
  const selectDay = (dateIso: string) => {
    setSelectedDateIso(dateIso);
    bringSelectedDayPanelIntoView(dayPanelRef.current);
  };
  const moveMonth = (delta: number) => {
    const nextMonthKey = shiftMonthKey(monthKey, delta);
    setMonthKey(nextMonthKey);
    setSelectedDateIso(nextMonthKey === todayMonthKey ? today : `${nextMonthKey}-01`);
  };
  const [view, setView] = useState<CalendarView>('month');
  const [showMoonPhases, setShowMoonPhases] = useState(true);
  const [showHolidays, setShowHolidays] = useState(true);

  const model = useMemo(
    () =>
      buildBreedingCalendarMonth({
        monthKey,
        speciesProfile,
        breedings,
        tasks,
        shows,
        animals,
        showMoonPhases,
        showHolidays,
        todayIso: today,
      }),
    [monthKey, speciesProfile, breedings, tasks, shows, animals, showMoonPhases, showHolidays, today]
  );

  const showsOpen = isAppRouteEnabled('shows');
  const tasksOpen = isAppRouteEnabled('tasks');
  const breedingOpen = isAppRouteEnabled('breeding');

  const enabledCategories = useMemo<Array<{ id: CalendarCategoryId; label: string }>>(() => {
    const list: Array<{ id: CalendarCategoryId; label: string }> = [];
    if (showsOpen) list.push({ id: 'shows', label: 'Shows' });
    if (tasksOpen) list.push({ id: 'tasks', label: 'Tasks' });
    if (breedingOpen) list.push({ id: 'breedings', label: 'Breedings' });
    return list;
  }, [showsOpen, tasksOpen, breedingOpen]);

  const [disabledCategories, setDisabledCategories] = useState<Set<CalendarCategoryId>>(() =>
    loadDisabledCalendarCategories()
  );
  const didMountFiltersRef = useRef(false);

  useEffect(() => {
    if (!didMountFiltersRef.current) {
      didMountFiltersRef.current = true;
      return;
    }
    saveCalendarFilterPrefs(disabledCategories);
  }, [disabledCategories]);

  const activeCategories = useMemo(() => {
    const active = new Set<CalendarCategoryId>();
    for (const cat of enabledCategories) {
      if (!disabledCategories.has(cat.id)) {
        active.add(cat.id);
      }
    }
    return active;
  }, [enabledCategories, disabledCategories]);

  const allCategoriesOff = enabledCategories.length > 0 && activeCategories.size === 0;

  const toggleCategory = (categoryId: CalendarCategoryId) => {
    setDisabledCategories((prev) => {
      const next = new Set(prev);
      if (next.has(categoryId)) {
        next.delete(categoryId);
      } else {
        next.add(categoryId);
      }
      return next;
    });
  };

  const showAllCategories = () => {
    setDisabledCategories((prev) => {
      const next = new Set(prev);
      for (const cat of enabledCategories) {
        next.delete(cat.id);
      }
      return next;
    });
  };

  const filteredWeeks = useMemo(
    () =>
      model.weeks.map((week) =>
        week.map((cell) => ({
          ...cell,
          events: filterCalendarEvents(cell.events, activeCategories),
        }))
      ),
    [model.weeks, activeCategories]
  );

  const selectedCell = useMemo(() => {
    const cells = filteredWeeks.flat();
    return cells.find((cell) => cell.dateIso === selectedDateIso) ?? cells.find((c) => c.inCurrentMonth) ?? null;
  }, [filteredWeeks, selectedDateIso]);

  const agendaEvents = useMemo(
    () =>
      filteredWeeks
        .flat()
        .filter((cell) => cell.inCurrentMonth)
        .flatMap((cell) => cell.events)
        .sort((a, b) => a.dateIso.localeCompare(b.dateIso) || a.title.localeCompare(b.title)),
    [filteredWeeks]
  );

  const visibleCounts = useMemo(() => {
    let showCount = 0;
    let taskCount = 0;
    let dueCount = 0;
    for (const event of agendaEvents) {
      if (event.kind === 'show' || event.kind === 'show_deadline') showCount += 1;
      else if (event.kind === 'task') taskCount += 1;
      else if (event.kind === 'breeding_due') dueCount += 1;
    }
    return {
      eventCount: agendaEvents.length,
      showCount,
      taskCount,
      dueCount,
    };
  }, [agendaEvents]);

  const renderEventName = (event: BreedingCalendarEvent) => {
    if (event.showId && showsOpen) {
      return (
        <button
          type="button"
          onClick={onOpenShow}
          className="underline-offset-2 hover:underline text-left font-semibold min-h-11 inline-flex items-center"
        >
          {event.title}
        </button>
      );
    }
    if (event.taskId && tasksOpen && onOpenTask) {
      return (
        <button
          type="button"
          onClick={() => onOpenTask(event.taskId!)}
          className="underline-offset-2 hover:underline text-left font-semibold min-h-11 inline-flex items-center"
        >
          {event.title}
        </button>
      );
    }
    if (event.breedingId && breedingOpen && onOpenBreeding) {
      return (
        <button
          type="button"
          onClick={() => onOpenBreeding(event.breedingId!)}
          className="underline-offset-2 hover:underline text-left font-semibold min-h-11 inline-flex items-center"
        >
          {event.title}
        </button>
      );
    }
    return <span className="font-semibold">{event.title}</span>;
  };

  return (
    <div className="space-y-5">
      <HubPageHeader
        icon={CalendarDays}
        title={`Calendar — ${speciesProfile.name}`}
        description="Shows and entry deadlines, open tasks, and breedings, on one month. Reading only — each record is changed on its own screen."
        onBack={onBackToHub}
        descriptionClassName="text-base text-[var(--workspace-muted)]"
        backTextClassName="text-base"
      />

      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="Calendar month navigation"
          className="inline-flex items-center rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] p-0.5"
        >
          <button
            type="button"
            onClick={() => moveMonth(-1)}
            aria-label="Previous month"
            className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-[var(--workspace-subtle)] flex items-center justify-center"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <span className="px-3 text-base font-semibold font-display min-w-[122px] text-center">
            {model.monthLabel}
          </span>
          <button
            type="button"
            onClick={() => moveMonth(1)}
            aria-label="Next month"
            className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-[var(--workspace-subtle)] flex items-center justify-center"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setMonthKey(today.slice(0, 7));
            setSelectedDateIso(today);
          }}
          className="min-h-[36px] px-3 py-1 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] text-base font-medium"
        >
          Today
        </button>

        <div
          role="group"
          aria-label="Calendar view"
          className="inline-flex gap-0.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] p-0.5"
        >
          {VIEWS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              aria-pressed={view === entry.id}
              onClick={() => setView(entry.id)}
              className={`min-h-[32px] px-3 rounded-lg text-base font-semibold inline-flex items-center gap-1.5 ${
                view === entry.id
                  ? 'bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)]'
                  : 'text-[var(--workspace-muted)]'
              }`}
            >
              {entry.id === 'agenda' ? (
                <List className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {entry.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          aria-pressed={showMoonPhases}
          onClick={() => setShowMoonPhases((value) => !value)}
          className="min-h-[36px] px-3 py-1 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-base font-medium"
        >
          Moon Phases
        </button>
        <button
          type="button"
          aria-pressed={showHolidays}
          onClick={() => setShowHolidays((value) => !value)}
          className="min-h-[36px] px-3 py-1 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-base font-medium"
        >
          Holidays
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-base font-mono tabular-nums">
        <span className="px-2.5 py-1 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)]">
          Events: <strong>{visibleCounts.eventCount}</strong>
        </span>
        {showsOpen && (
          <span className="px-2.5 py-1 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)]">
            Shows: <strong>{visibleCounts.showCount}</strong>
          </span>
        )}
        {tasksOpen && (
          <span className="px-2.5 py-1 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)]">
            Tasks: <strong>{visibleCounts.taskCount}</strong>
          </span>
        )}
        {breedingOpen && (
          <span className="px-2.5 py-1 rounded-lg bg-[var(--workspace-terracotta-tint)] border border-[var(--workspace-terracotta)]/40 text-[var(--workspace-terracotta)]">
            Due: <strong>{visibleCounts.dueCount}</strong>
          </span>
        )}
      </div>

      {enabledCategories.length > 0 && (
        <div
          role="group"
          aria-label="Filter calendar events"
          className="flex flex-wrap items-center gap-2"
        >
          {enabledCategories.map((cat) => {
            const isOn = activeCategories.has(cat.id);
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={isOn}
                onClick={() => toggleCategory(cat.id)}
                className={`min-h-11 min-w-11 px-3 py-1.5 rounded-xl border text-sm font-semibold inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] ${
                  isOn
                    ? 'bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] border-[var(--workspace-sage)]'
                    : 'bg-[var(--workspace-canvas)] text-[var(--workspace-muted)] border-[var(--workspace-border)] hover:text-[var(--workspace-ink)]'
                }`}
              >
                {isOn && <Check className="w-4 h-4 shrink-0" aria-hidden="true" />}
                <span>{cat.label}</span>
              </button>
            );
          })}
          {disabledCategories.size > 0 && enabledCategories.some((c) => disabledCategories.has(c.id)) && (
            <button
              type="button"
              onClick={showAllCategories}
              className="min-h-11 px-3 py-1.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
            >
              Show all
            </button>
          )}
        </div>
      )}

      {view === 'month' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          <div className="xl:col-span-8 overflow-x-auto">
            <MonthGrid
              weeks={filteredWeeks}
              selectedDateIso={selectedDateIso}
              onSelectDate={selectDay}
              showMoonPhases={showMoonPhases}
              temperatureUnit={
                normalizeWeatherForecastSettings(settings.weatherForecast).temperatureUnit
              }
            />
          </div>
          <aside
            ref={dayPanelRef}
            aria-label="Selected day"
            className="xl:col-span-4 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] p-4 space-y-3"
          >
            {selectedCell ? (
              <>
                <div className="border-b border-[var(--workspace-border)] pb-2">
                  <div className="text-base uppercase tracking-wide text-[var(--workspace-muted)] font-semibold">
                    Selected date
                  </div>
                  <h2 className="font-display text-base font-semibold">
                    {formatReadableDate(selectedCell.dateIso)}
                  </h2>
                </div>
                {showMoonPhases && (
                  <div className="text-base text-[var(--workspace-muted)]">
                    {selectedCell.moonPhase.emoji} {selectedCell.moonPhase.label}
                    {selectedCell.moonPhase.isPrimaryQuarterDay ? ' ★' : ''}
                  </div>
                )}
                {selectedCell.holidays.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedCell.holidays.map((holiday) => (
                      <span
                        key={holiday.id}
                        className="px-2 py-1 rounded-md bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-base"
                      >
                        {holiday.name}
                      </span>
                    ))}
                  </div>
                )}
                {selectedCell.events.length === 0 ? (
                  <div className="space-y-2">
                    <p className="text-base text-[var(--workspace-muted)] italic">
                      {allCategoriesOff
                        ? 'All calendar event filters are turned off.'
                        : `Nothing dated for ${speciesProfile.name} on this day. Add a show, task, or breeding to put it on the calendar.`}
                    </p>
                    {allCategoriesOff && (
                      <button
                        type="button"
                        onClick={showAllCategories}
                        className="min-h-11 px-3 py-1.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                      >
                        Show all
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {selectedCell.events.map((event) => (
                      <div
                        key={event.id}
                        className={`p-2.5 rounded-lg border text-base space-y-0.5 break-words ${getEventToneClasses(
                          event.tone,
                          event.completed
                        )}`}
                      >
                        <div>{renderEventName(event)}</div>
                        <div className="text-base opacity-85">{event.subtitle}</div>
                      </div>
                    ))}
                  </div>
                )}
                {tasksOpen && onAddTaskForDate && (
                  <button
                    type="button"
                    onClick={() => onAddTaskForDate(selectedCell.dateIso)}
                    aria-label={`Add task for ${formatReadableDate(selectedCell.dateIso)}`}
                    className="w-full min-h-11 px-3.5 py-2 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-sm font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                  >
                    <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Add Task for {formatReadableDate(selectedCell.dateIso)}</span>
                  </button>
                )}
              </>
            ) : (
              <p className="text-base text-[var(--workspace-muted)]">
                No day selected. Pick a day on the calendar to see its events.
              </p>
            )}
          </aside>
        </div>
      ) : (
        <section
          aria-label="Month agenda"
          className="bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl divide-y divide-[var(--workspace-border)]"
        >
          {agendaEvents.length === 0 ? (
            <div className="p-5 space-y-3">
              <p className="text-base text-[var(--workspace-muted)]">
                {allCategoriesOff
                  ? 'All calendar event filters are turned off. Turn a filter back on to see events.'
                  : `Nothing dated in ${model.monthLabel} for ${speciesProfile.name}. Add a show, task, or breeding to put it on the calendar.`}
              </p>
              {allCategoriesOff && (
                <button
                  type="button"
                  onClick={showAllCategories}
                  className="min-h-11 px-3 py-1.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                >
                  Show all
                </button>
              )}
            </div>
          ) : (
            agendaEvents.map((event) => (
              <div key={event.id} className="p-3 sm:px-4 flex flex-wrap items-start gap-2.5">
                <span className="font-mono text-base text-[var(--workspace-muted)] tabular-nums min-w-[118px]">
                  {formatReadableDate(event.dateIso)}
                </span>
                <div className="min-w-0 flex-1">
                  <div
                    className={`inline-flex max-w-full whitespace-normal break-words px-1.5 py-0.5 rounded border text-base ${getEventToneClasses(
                      event.tone,
                      event.completed
                    )}`}
                  >
                    {renderEventName(event)}
                  </div>
                  <div className="text-base text-[var(--workspace-muted)] mt-0.5 break-words">
                    {event.subtitle}
                  </div>
                </div>
              </div>
            ))
          )}
        </section>
      )}
    </div>
  );
}
