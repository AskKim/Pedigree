/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Chronological "Lifetime Highlights" timeline inside an animal's profile,
 * with category filter chips, newest/oldest sort toggle, and Show more pagination.
 * PART 2 — FOR AI / DEVELOPERS: WO-43 Slice B. Purely derived from animal, careLogs, and breedings.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownUp, CalendarClock, Check } from 'lucide-react';
import type { Animal, BreedingRecord, CareLog, WeightUnit } from '../../domain/models';
import { formatReadableDate } from '../../domain/models';
import {
  buildAnimalTimeline,
  filterTimelineEvents,
  type TimelineCategory,
} from '../../domain/animalTimeline';

export interface AnimalTimelineSectionProps {
  animal: Animal;
  careLogs: readonly CareLog[];
  breedings?: readonly BreedingRecord[];
  weightUnit: WeightUnit;
}

const INITIAL_VISIBLE_COUNT = 20;

const CATEGORY_LABELS: Record<'all' | TimelineCategory, string> = {
  all: 'All',
  life: 'Life',
  weights: 'Weights',
  health: 'Health',
  breeding: 'Breeding',
  show: 'Show',
};

const CATEGORY_BADGE_CLASSES: Record<TimelineCategory, string> = {
  life: 'bg-[var(--workspace-sage-tint)] text-[var(--workspace-sage)] border-[var(--workspace-sage)]/30',
  weights: 'bg-[var(--workspace-canvas)] text-[var(--workspace-ink)] border-[var(--workspace-border)]',
  health: 'bg-[var(--workspace-terracotta-tint)] text-[var(--workspace-terracotta)] border-[var(--workspace-terracotta)]/30',
  breeding: 'bg-[var(--workspace-subtle)] text-[var(--workspace-ink)] border-[var(--workspace-border)]',
  show: 'bg-[var(--workspace-amber-tint,var(--workspace-subtle))] text-[var(--workspace-ink)] border-[var(--workspace-border)]',
};

export function AnimalTimelineSection({
  animal,
  careLogs,
  breedings,
  weightUnit,
}: AnimalTimelineSectionProps) {
  const [selectedCategory, setSelectedCategory] = useState<'all' | TimelineCategory>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [visibleCount, setVisibleCount] = useState<number>(INITIAL_VISIBLE_COUNT);

  const events = useMemo(
    () =>
      buildAnimalTimeline({
        animal,
        careLogs,
        breedings,
        weightUnit,
        sortOrder,
      }),
    [animal, careLogs, breedings, weightUnit, sortOrder]
  );

  const hasShowEvents = useMemo(
    () => events.some((event) => event.category === 'show'),
    [events]
  );

  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_COUNT);
    setSelectedCategory('all');
  }, [animal.id]);

  useEffect(() => {
    if (!hasShowEvents) {
      setSelectedCategory((prev) => (prev === 'show' ? 'all' : prev));
    }
  }, [hasShowEvents]);

  const categories = useMemo<Array<'all' | TimelineCategory>>(() => {
    const base: Array<'all' | TimelineCategory> = ['all', 'life', 'weights', 'health', 'breeding'];
    if (hasShowEvents) base.push('show');
    return base;
  }, [hasShowEvents]);

  const filteredEvents = useMemo(
    () => filterTimelineEvents(events, selectedCategory),
    [events, selectedCategory]
  );

  const visibleEvents = filteredEvents.slice(0, visibleCount);
  const remainingCount = filteredEvents.length - visibleEvents.length;

  return (
    <section
      aria-labelledby={`animal-timeline-heading-${animal.id}`}
      className="border-t border-[var(--workspace-border)] pt-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3
          id={`animal-timeline-heading-${animal.id}`}
          className="text-sm font-semibold text-[var(--workspace-ink)] inline-flex items-center gap-2"
        >
          <CalendarClock className="w-4 h-4 text-[var(--workspace-sage)]" aria-hidden="true" />
          Lifetime Highlights
          {events.length > 0 && (
            <span className="text-xs font-normal text-[var(--workspace-muted)] tabular-nums">
              ({filteredEvents.length})
            </span>
          )}
        </h3>

        {events.length > 1 && (
          <button
            type="button"
            onClick={() => setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))}
            className="min-h-11 px-3 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-medium text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)] inline-flex items-center gap-1.5"
          >
            <ArrowDownUp className="w-3.5 h-3.5" aria-hidden="true" />
            {sortOrder === 'newest' ? 'Newest first' : 'Oldest first'}
          </button>
        )}
      </div>

      {events.length > 0 && (
        <div
          role="group"
          aria-label="Filter timeline events"
          className="flex flex-wrap items-center gap-2"
        >
          {categories.map((cat) => {
            const isSelected = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  setSelectedCategory(cat);
                  setVisibleCount(INITIAL_VISIBLE_COUNT);
                }}
                className={`min-h-11 px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)] ${
                  isSelected
                    ? 'bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] border-[var(--workspace-sage)]'
                    : 'bg-[var(--workspace-surface)] text-[var(--workspace-ink)] border-[var(--workspace-border)] hover:bg-[var(--workspace-subtle)]'
                }`}
              >
                {isSelected && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                {CATEGORY_LABELS[cat]}
              </button>
            );
          })}
        </div>
      )}

      {filteredEvents.length === 0 ? (
        <p className="text-xs text-[var(--workspace-muted)] py-2">
          {events.length === 0
            ? 'No dated milestones recorded yet.'
            : `No ${CATEGORY_LABELS[selectedCategory].toLowerCase()} milestones recorded yet.`}
        </p>
      ) : (
        <>
          <ol className="space-y-2 border-l-2 border-[var(--workspace-border)] pl-4 ml-1.5">
            {visibleEvents.map((event) => (
              <li
                key={event.id}
                className="relative rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] px-3 py-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-medium ${CATEGORY_BADGE_CLASSES[event.category]}`}
                    >
                      {CATEGORY_LABELS[event.category]}
                    </span>
                    <span className="font-semibold text-[var(--workspace-ink)] break-words">
                      {event.title}
                    </span>
                  </div>
                  <time
                    dateTime={event.dateIso}
                    className="font-mono tabular-nums text-[var(--workspace-muted)] shrink-0"
                  >
                    {formatReadableDate(event.dateIso)}
                  </time>
                </div>
                {event.detail && (
                  <p className="mt-1 text-[var(--workspace-muted)] break-words">{event.detail}</p>
                )}
              </li>
            ))}
          </ol>

          {remainingCount > 0 && (
            <button
              type="button"
              onClick={() => setVisibleCount(filteredEvents.length)}
              className="min-h-11 px-4 py-2 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-medium text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
            >
              Show more ({remainingCount} remaining)
            </button>
          )}
        </>
      )}
    </section>
  );
}
