/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearBenchSession,
  computeWeightDeltaSummary,
  findPreviousWeightEntry,
  getBenchSessionStorageKey,
  loadBenchSession,
  saveBenchSession,
} from '../benchSession';
import type { CareLog } from '../models';

function makeWeightLog(id: string, animalId: string, dateIso: string, weightGrams: number, updatedAt: string): CareLog {
  return {
    id,
    species: 'Rabbit',
    animalId,
    dateIso,
    type: 'Weight Check',
    title: 'Weight check',
    weightGrams,
    showLegEarned: false,
    notes: '',
    createdAt: updatedAt,
    updatedAt,
  };
}

describe('benchSession (WO-08)', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, val: string) => {
          store.set(key, String(val));
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
        clear: () => {
          store.clear();
        },
      },
    });
  });

  it('isolates persisted sessions strictly per species', () => {
    saveBenchSession({
      version: 1,
      species: 'Rabbit',
      dateKey: '2026-12-26',
      loggedMap: { r1: ['Weighed 4 lb 0 oz'] },
      lastEntry: { notes: 'Clean hocks', savedAt: '2026-12-26T10:00:00.000Z' },
    });
    const rabbit = loadBenchSession('Rabbit', '2026-12-26');
    const goat = loadBenchSession('Goat', '2026-12-26');

    expect(rabbit.snapshot.loggedMap).toEqual({ r1: ['Weighed 4 lb 0 oz'] });
    expect(rabbit.isPriorDayPrompt).toBe(false);
    expect(goat.snapshot.loggedMap).toEqual({});
    expect(goat.snapshot.lastEntry).toBeUndefined();

    clearBenchSession('Rabbit');
    expect(loadBenchSession('Rabbit', '2026-12-26').snapshot.loggedMap).toEqual({});
  });

  it('recovers cleanly from corrupt JSON in storage', () => {
    localStorage.setItem(getBenchSessionStorageKey('Rabbit'), '{not valid json!!!');
    const loaded = loadBenchSession('Rabbit', '2026-12-26');
    expect(loaded.snapshot.loggedMap).toEqual({});
    expect(loaded.isPriorDayPrompt).toBe(false);
  });

  it('flags prior-day checkmarks so UI asks instead of silently mixing or wiping', () => {
    saveBenchSession({
      version: 1,
      species: 'Rabbit',
      dateKey: '2026-12-25',
      loggedMap: { r1: ['Nail trim'] },
    });
    const loaded = loadBenchSession('Rabbit', '2026-12-26');
    expect(loaded.isPriorDayPrompt).toBe(true);
    expect(loaded.storedDateKey).toBe('2026-12-25');
    expect(loaded.snapshot.loggedMap).toEqual({ r1: ['Nail trim'] });
  });

  it('computes gram-based positive, negative, and flat weight deltas across display units', () => {
    const up = computeWeightDeltaSummary(1814.37 + 113.4, 1814.37, '2026-12-01', 'lbs_oz');
    expect(up).toEqual({
      text: '↑ +4.0 oz since 12/01',
      isDrop: false,
      direction: 'up',
    });

    const down = computeWeightDeltaSummary(1814.37 - 99.22, 1814.37, '2026-12-01', 'lbs_oz');
    expect(down?.isDrop).toBe(true);
    expect(down?.direction).toBe('down');
    expect(down?.text).toBe('↓ -3.5 oz since 12/01');

    const flat = computeWeightDeltaSummary(1800, 1800, '2026-12-01', 'grams');
    expect(flat).toEqual({
      text: '→ 0 g since 12/01',
      isDrop: false,
      direction: 'flat',
    });

    const sameDay = computeWeightDeltaSummary(2000, 1900, '2026-12-26', 'grams', { sameDay: true });
    expect(sameDay?.text).toBe('↑ +100 g earlier today');

    expect(computeWeightDeltaSummary(0, 1800, '2026-12-01', 'grams')).toBeNull();
    expect(computeWeightDeltaSummary(1800, 0, '2026-12-01', 'grams')).toBeNull();
    expect(computeWeightDeltaSummary(1800, 1700, '2026-02-30', 'grams')).toBeNull();
  });

  it('finds the prior weight entry when today matches the newest log', () => {
    const logs = [
      makeWeightLog('w1', 'r1', '2026-12-01', 1700, '2026-12-01T08:00:00.000Z'),
      makeWeightLog('w2', 'r1', '2026-12-26', 1800, '2026-12-26T09:00:00.000Z'),
    ];
    const prev = findPreviousWeightEntry(logs, 'r1', 1800, '2026-12-26');
    expect(prev).toEqual({
      weightGrams: 1700,
      dateIso: '2026-12-01',
      sameDay: false,
    });
  });

  it('strips invalid weightUnit values from corrupted persisted lastEntry', () => {
    localStorage.setItem(
      getBenchSessionStorageKey('Rabbit'),
      JSON.stringify({
        version: 1,
        species: 'Rabbit',
        dateKey: '2026-12-26',
        loggedMap: {},
        lastEntry: {
          weightValue: '9#5',
          weightUnit: 'stones_invalid',
          notes: 'Check ears',
          savedAt: '2026-12-26T10:00:00.000Z',
        },
      })
    );
    const loaded = loadBenchSession('Rabbit', '2026-12-26');
    expect(loaded.snapshot.lastEntry?.weightValue).toBe('9#5');
    expect(loaded.snapshot.lastEntry?.weightUnit).toBeUndefined();
    expect(loaded.snapshot.lastEntry?.notes).toBe('Check ears');
  });
});
