/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { describe, expect, it } from 'vitest';
import type { Animal, BreedingRecord, CareLog } from './models';
import {
  buildAnimalTimeline,
  filterTimelineEvents,
  isValidCalendarIsoDate,
} from './animalTimeline';

function makeAnimal(overrides: Partial<Animal> = {}): Animal {
  return {
    id: 'a-1',
    species: 'rabbit',
    name: 'Clover',
    tattoo: 'C1',
    sex: 'Female',
    status: 'Active',
    breed: 'Rex',
    variety: 'Black',
    birthDateIso: '',
    weightGrams: 0,
    genotype: [],
    genotypeRaw: '',
    registrationNumber: '',
    grandChampionNumber: '',
    legsCount: 0,
    cageLocation: '',
    breederName: '',
    ownerName: '',
    sireId: '',
    damId: '',
    notes: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeCareLog(overrides: Partial<CareLog> = {}): CareLog {
  return {
    id: 'log-1',
    species: 'rabbit',
    animalId: 'a-1',
    dateIso: '2026-03-10',
    type: 'Health / Vet',
    title: 'Checkup',
    weightGrams: 0,
    showLegEarned: false,
    notes: '',
    createdAt: '2026-03-10T00:00:00.000Z',
    updatedAt: '2026-03-10T00:00:00.000Z',
    ...overrides,
  };
}

function makeBreeding(overrides: Partial<BreedingRecord> = {}): BreedingRecord {
  return {
    id: 'br-1',
    species: 'rabbit',
    sireId: 'buck-1',
    damId: 'a-1',
    sireName: 'Thistle',
    damName: 'Clover',
    bredDateIso: '2026-04-01',
    expectedDueDateIso: '2026-05-02',
    actualBirthDateIso: '2026-05-01',
    projectedCoiPercent: 0,
    liveCount: 6,
    stillbornCount: 0,
    fosteredCount: 0,
    weanedCount: 5,
    weanedDateIso: '2026-06-12',
    offspringCreated: false,
    status: 'Weaned',
    notes: '',
    createdAt: '2026-04-01T00:00:00.000Z',
    updatedAt: '2026-06-12T00:00:00.000Z',
    ...overrides,
  };
}

describe('animalTimeline', () => {
  it('validates strict YYYY-MM-DD calendar dates and rejects rollovers', () => {
    expect(isValidCalendarIsoDate('2026-02-28')).toBe(true);
    expect(isValidCalendarIsoDate('2024-02-29')).toBe(true);
    expect(isValidCalendarIsoDate('2025-02-30')).toBe(false);
    expect(isValidCalendarIsoDate('2025-02-29')).toBe(false);
    expect(isValidCalendarIsoDate('2025-13-01')).toBe(false);
    expect(isValidCalendarIsoDate('')).toBe(false);
    expect(isValidCalendarIsoDate('N/A')).toBe(false);
    expect(isValidCalendarIsoDate(undefined)).toBe(false);
  });

  it('returns empty array for a blank animal without fabricating dates from createdAt', () => {
    expect(buildAnimalTimeline({ animal: makeAnimal(), careLogs: [], breedings: [] })).toEqual([]);
  });

  it('skips impossible dates silently across life, logs, and breedings', () => {
    const events = buildAnimalTimeline({
      animal: makeAnimal({
        birthDateIso: '2025-02-30',
        weanedDateIso: 'N/A',
        soldDateIso: '',
      }),
      careLogs: [makeCareLog({ dateIso: '2025-13-01' })],
      breedings: [makeBreeding({ bredDateIso: '2025-02-30', actualBirthDateIso: '', weanedDateIso: 'bad' })],
    });
    expect(events).toEqual([]);
  });

  it('emits all 5 categories, handles non-weight log with weightGrams without ID collision, and respects weightUnit', () => {
    const animal = makeAnimal({
      birthDateIso: '2026-01-01',
      weanedDateIso: '2026-02-15',
      cullDateIso: '2026-07-01',
      soldDateIso: '2026-07-10',
      deceasedDateIso: '2026-08-01',
    });
    const careLogs = [
      makeCareLog({ id: 'l-wt', dateIso: '2026-03-01', type: 'Weight Check', title: 'Monthly weigh', weightGrams: 1000 }),
      makeCareLog({
        id: 'l-med',
        dateIso: '2026-03-10',
        type: 'Health / Vet',
        title: 'Ear treatment',
        medicationName: 'Ivermectin',
        weightGrams: 1200,
      }),
      makeCareLog({
        id: 'l-show',
        dateIso: '2026-03-20',
        type: 'Show / Leg',
        title: 'Spring Show',
        showLegEarned: true,
      }),
      makeCareLog({ id: 'l-other', animalId: 'someone-else', dateIso: '2026-03-21', type: 'Journal Note', title: 'Ignored' }),
    ];
    const breedings = [makeBreeding()];

    const events = buildAnimalTimeline({
      animal,
      careLogs,
      breedings,
      weightUnit: 'kg',
      sortOrder: 'oldest',
    });

    const ids = events.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);

    expect(events.some((e) => e.id === 'w-l-med' && e.category === 'weights' && e.detail?.includes('kg'))).toBe(true);
    expect(events.some((e) => e.id === 'c-l-med' && e.category === 'health' && e.detail?.includes('Ivermectin'))).toBe(true);
    expect(events.some((e) => e.category === 'show' && e.title === 'Spring Show')).toBe(true);
    expect(events.some((e) => e.title === 'Ignored')).toBe(false);

    expect(filterTimelineEvents(events, 'life')).toHaveLength(5);
    expect(filterTimelineEvents(events, 'weights')).toHaveLength(2);
    expect(filterTimelineEvents(events, 'health')).toHaveLength(1);
    expect(filterTimelineEvents(events, 'breeding')).toHaveLength(3);
    expect(filterTimelineEvents(events, 'show')).toHaveLength(1);
    expect(filterTimelineEvents(events, 'all')).toHaveLength(events.length);
  });

  it('uses deterministic tie-break order on same-day events', () => {
    const animal = makeAnimal({ birthDateIso: '2026-05-01' });
    const events = buildAnimalTimeline({
      animal,
      careLogs: [
        makeCareLog({ id: 's1', dateIso: '2026-05-01', type: 'Show / Leg', title: 'Show' }),
        makeCareLog({ id: 'h1', dateIso: '2026-05-01', type: 'Journal Note', title: 'Note' }),
        makeCareLog({ id: 'w1', dateIso: '2026-05-01', type: 'Weight Check', title: 'Weigh', weightGrams: 500 }),
      ],
      breedings: [makeBreeding({ bredDateIso: '2026-05-01', actualBirthDateIso: '', weanedDateIso: '' })],
      sortOrder: 'newest',
    });

    expect(events.map((e) => e.category)).toEqual(['life', 'weights', 'breeding', 'health', 'show']);
  });

  it('emits breeding events for both dam and sire roles with partner names', () => {
    const sire = makeAnimal({ id: 'buck-1', name: 'Thistle', sex: 'Male' });
    const events = buildAnimalTimeline({
      animal: sire,
      careLogs: [],
      breedings: [makeBreeding({ sireId: 'buck-1', damId: 'doe-1', sireName: 'Thistle', damName: 'Clover' })],
    });
    expect(events).toHaveLength(3);
    expect(events.every((e) => e.detail?.includes('with Clover'))).toBe(true);
    expect(events[0].dateIso).toBe('2026-06-12');
    expect(events[2].dateIso).toBe('2026-04-01');
  });

  it('falls back to log.type if an imported CareLog has a missing title', () => {
    const animal = makeAnimal({ id: 'doe-1' });
    const events = buildAnimalTimeline({
      animal,
      careLogs: [
        {
          id: 'log-missing-title',
          animalId: 'doe-1',
          species: 'Rabbit',
          dateIso: '2026-05-01',
          type: 'Health / Vet',
          title: undefined as unknown as string,
          notes: 'Routine check',
          weightGrams: 0,
          showLegEarned: false,
          createdAt: '2026-05-01T00:00:00Z',
          updatedAt: '2026-05-01T00:00:00Z',
        },
      ],
    });
    expect(events).toHaveLength(1);
    expect(events[0].title).toBe('Health / Vet');
  });
});
