/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Pure builder that merges one animal's dated life milestones, weights,
 * breeding records, health notes, and show honors into a single chronological timeline.
 * PART 2 — FOR AI / DEVELOPERS: Zero DOM/React imports (WO-43). Never fabricates dates or
 * falls back to createdAt/today when a YYYY-MM-DD field is blank or invalid.
 */
import type { Animal, BreedingRecord, CareLog, WeightUnit } from './models';
import { formatWeight } from './models';

export type TimelineCategory = 'life' | 'weights' | 'health' | 'breeding' | 'show';

export interface TimelineEvent {
  id: string;
  dateIso: string;
  category: TimelineCategory;
  title: string;
  detail?: string;
}

export interface BuildAnimalTimelineInput {
  animal: Animal;
  careLogs: readonly CareLog[];
  breedings?: readonly BreedingRecord[];
  weightUnit?: WeightUnit;
  sortOrder?: 'newest' | 'oldest';
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const CATEGORY_RANK: Record<TimelineCategory, number> = {
  life: 0,
  weights: 1,
  breeding: 2,
  health: 3,
  show: 4,
};

/** Validates strict `YYYY-MM-DD` calendar dates via UTC round-trip (rejects rollovers like `2025-02-30`). */
export function isValidCalendarIsoDate(raw: string | undefined): raw is string {
  if (typeof raw !== 'string') return false;
  const match = ISO_DATE_RE.exec(raw);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function joinDetails(parts: Array<string | undefined>): string | undefined {
  const clean = parts.map((p) => (p ?? '').trim()).filter((p) => p.length > 0);
  return clean.length > 0 ? clean.join(' · ') : undefined;
}

/** Builds a deterministically sorted lifetime timeline for one animal without fabricating dates. */
export function buildAnimalTimeline(input: BuildAnimalTimelineInput): TimelineEvent[] {
  const { animal, careLogs, breedings = [], weightUnit = 'lbs_oz', sortOrder = 'newest' } = input;
  const events: TimelineEvent[] = [];

  const pushLife = (suffix: string, rawDate: string | undefined, title: string, detail?: string) => {
    if (!isValidCalendarIsoDate(rawDate)) return;
    const cleanDetail = detail?.trim() || undefined;
    events.push({
      id: `life-${animal.id}-${suffix}`,
      dateIso: rawDate,
      category: 'life',
      title,
      ...(cleanDetail ? { detail: cleanDetail } : {}),
    });
  };

  pushLife('birth', animal.birthDateIso, 'Born');
  pushLife('weaned', animal.weanedDateIso, 'Weaned');
  pushLife('cull', animal.cullDateIso, 'Marked for cull', animal.cullReason);
  pushLife('sold', animal.soldDateIso, 'Sold', animal.buyerName ? `to ${animal.buyerName.trim()}` : undefined);
  pushLife('deceased', animal.deceasedDateIso, 'Deceased', animal.deathCause);

  for (const log of careLogs) {
    if (log.animalId !== animal.id) continue;
    if (!isValidCalendarIsoDate(log.dateIso)) continue;

    const isWeightType = log.type === 'Weight Check';
    const hasPositiveWeight = Number.isFinite(log.weightGrams) && log.weightGrams > 0;
    const isShow = log.showLegEarned === true || log.type === 'Show / Leg';
    const weightText = hasPositiveWeight ? formatWeight(log.weightGrams, weightUnit) : undefined;
    const titleBase = (log.title ?? '').trim() || log.type;

    if (isWeightType) {
      const detail = joinDetails([weightText, log.notes]);
      events.push({
        id: `w-${log.id}`,
        dateIso: log.dateIso,
        category: 'weights',
        title: titleBase,
        ...(detail ? { detail } : {}),
      });
      if (isShow) {
        const showDetail = joinDetails([log.showLegEarned ? 'Leg earned' : undefined, log.notes]);
        events.push({
          id: `c-${log.id}`,
          dateIso: log.dateIso,
          category: 'show',
          title: titleBase,
          ...(showDetail ? { detail: showDetail } : {}),
        });
      }
      continue;
    }

    if (hasPositiveWeight && weightText) {
      events.push({
        id: `w-${log.id}`,
        dateIso: log.dateIso,
        category: 'weights',
        title: 'Weight recorded',
        detail: weightText,
      });
    }

    if (isShow) {
      const showDetail = joinDetails([log.showLegEarned ? 'Leg earned' : undefined, log.notes]);
      events.push({
        id: `c-${log.id}`,
        dateIso: log.dateIso,
        category: 'show',
        title: titleBase,
        ...(showDetail ? { detail: showDetail } : {}),
      });
    } else {
      const healthDetail = joinDetails([log.medicationName, log.notes]);
      events.push({
        id: `c-${log.id}`,
        dateIso: log.dateIso,
        category: 'health',
        title: titleBase,
        ...(healthDetail ? { detail: healthDetail } : {}),
      });
    }
  }

  for (const breeding of breedings) {
    const isDam = breeding.damId === animal.id;
    const isSire = breeding.sireId === animal.id;
    if (!isDam && !isSire) continue;

    const partnerName = (isDam ? breeding.sireName : breeding.damName)?.trim();
    const partnerDetail = partnerName ? `with ${partnerName}` : undefined;

    if (isValidCalendarIsoDate(breeding.bredDateIso)) {
      events.push({
        id: `b-${breeding.id}-bred`,
        dateIso: breeding.bredDateIso,
        category: 'breeding',
        title: 'Bred',
        ...(partnerDetail ? { detail: partnerDetail } : {}),
      });
    }
    if (isValidCalendarIsoDate(breeding.actualBirthDateIso)) {
      const countText =
        Number.isFinite(breeding.liveCount) && breeding.liveCount > 0
          ? `${breeding.liveCount} live`
          : undefined;
      const detail = joinDetails([partnerDetail, countText]);
      events.push({
        id: `b-${breeding.id}-born`,
        dateIso: breeding.actualBirthDateIso,
        category: 'breeding',
        title: 'Litter born',
        ...(detail ? { detail } : {}),
      });
    }
    if (isValidCalendarIsoDate(breeding.weanedDateIso)) {
      const countText =
        Number.isFinite(breeding.weanedCount) && breeding.weanedCount > 0
          ? `${breeding.weanedCount} weaned`
          : undefined;
      const detail = joinDetails([partnerDetail, countText]);
      events.push({
        id: `b-${breeding.id}-weaned`,
        dateIso: breeding.weanedDateIso,
        category: 'breeding',
        title: 'Litter weaned',
        ...(detail ? { detail } : {}),
      });
    }
  }

  const direction = sortOrder === 'oldest' ? 1 : -1;
  return events.sort((a, b) => {
    if (a.dateIso !== b.dateIso) {
      return a.dateIso < b.dateIso ? -direction : direction;
    }
    const rankDiff = CATEGORY_RANK[a.category] - CATEGORY_RANK[b.category];
    if (rankDiff !== 0) return rankDiff;
    return a.id.localeCompare(b.id);
  });
}

/** Filters timeline events by selected category (`'all'` returns a shallow copy). */
export function filterTimelineEvents(
  events: readonly TimelineEvent[],
  selectedCategory: 'all' | TimelineCategory
): TimelineEvent[] {
  if (selectedCategory === 'all') return [...events];
  return events.filter((event) => event.category === selectedCategory);
}
