/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it, vi } from 'vitest';
import {
  computeDueCountsBySpecies,
  formatOtherSpeciesAttentionNote,
  formatSpeciesOptionLabel,
  lookupSpeciesDueSummary,
} from '../speciesDueCounts';
import {
  getSpeciesDueCounts,
  publishSpeciesDueCounts,
  resetSpeciesDueCountsForTests,
  subscribeSpeciesDueCounts,
} from '../../app/speciesDueCountsStore';

describe('speciesDueCounts (WO-15)', () => {
  it('excludes completed tasks, tasks with no species, and future/invalid due dates', () => {
    const counts = computeDueCountsBySpecies(
      [
        { species: 'Rabbit', dueDateIso: '2026-12-25', completed: true },
        { species: 'Rabbit', dueDateIso: '2026-12-26', completed: true },
        { species: '   ', dueDateIso: '2026-12-25', completed: false },
        { dueDateIso: '2026-12-25', completed: false },
        { species: 'Rabbit', dueDateIso: '2026-12-27', completed: false }, // tomorrow
        { species: 'Rabbit', dueDateIso: '2026-13-01', completed: false }, // impossible date
        { species: 'Rabbit', dueDateIso: '', completed: false },
      ],
      '2026-12-26'
    );

    expect(counts).toEqual({});
  });

  it('distinguishes overdue (< todayIso) from due today (=== todayIso) at local-midnight boundary', () => {
    const counts = computeDueCountsBySpecies(
      [
        { species: 'Rabbit', dueDateIso: '2026-12-25', completed: false },
        { species: 'Rabbit', dueDateIso: '2026-12-26', completed: false },
        { species: 'Rabbit', dueDateIso: '2026-12-26', completed: false },
        { species: 'Goat', dueDateIso: '2026-12-01', completed: false },
        { species: '  goat  ', dueDateIso: '2026-12-24', completed: false },
      ],
      '2026-12-26'
    );

    expect(counts).toEqual({
      rabbit: { dueToday: 2, overdue: 1, totalAttention: 3 },
      goat: { dueToday: 0, overdue: 2, totalAttention: 2 },
    });
  });

  it('keys by speciesId when present so counts survive a species rename', () => {
    const counts = computeDueCountsBySpecies(
      [
        { speciesId: 'sp-1', species: 'Rabbit', dueDateIso: '2026-12-25', completed: false },
        { speciesId: 'sp-1', species: 'Old Name', dueDateIso: '2026-12-26', completed: false },
        { species: 'Cavy', dueDateIso: '2026-12-26', completed: false },
      ],
      '2026-12-26'
    );

    const renamed = { id: 'sp-1', name: 'Heritage Rex Rabbit' };
    expect(lookupSpeciesDueSummary(renamed, counts)).toEqual({
      dueToday: 1,
      overdue: 1,
      totalAttention: 2,
    });
    expect(lookupSpeciesDueSummary({ id: 'sp-2', name: 'Cavy' }, counts)).toEqual({
      dueToday: 1,
      overdue: 0,
      totalAttention: 1,
    });
  });

  it('formats switcher option labels cleanly with zero noise for 0 counts', () => {
    expect(formatSpeciesOptionLabel('Rabbit')).toBe('Rabbit');
    expect(
      formatSpeciesOptionLabel('Rabbit', { dueToday: 0, overdue: 0, totalAttention: 0 })
    ).toBe('Rabbit');
    expect(
      formatSpeciesOptionLabel('Rabbit', { dueToday: 2, overdue: 0, totalAttention: 2 })
    ).toBe('Rabbit (2 due)');
    expect(
      formatSpeciesOptionLabel('Goat', { dueToday: 0, overdue: 1, totalAttention: 1 })
    ).toBe('Goat (1 overdue)');
    expect(
      formatSpeciesOptionLabel('Rabbit', { dueToday: 2, overdue: 1, totalAttention: 3 })
    ).toBe('Rabbit (1 overdue, 2 due)');
  });

  it('builds a quiet note summarizing attention in other species only', () => {
    const profiles = [
      { id: 'sp-r', name: 'Rabbit' },
      { id: 'sp-g', name: 'Goat' },
      { id: 'sp-c', name: 'Cavy' },
    ];
    const counts = {
      'sp-r': { dueToday: 2, overdue: 1, totalAttention: 3 },
      'sp-g': { dueToday: 0, overdue: 2, totalAttention: 2 },
      cavy: { dueToday: 1, overdue: 0, totalAttention: 1 },
    };

    expect(formatOtherSpeciesAttentionNote(profiles, 'Rabbit', counts)).toBe(
      'Other species: 2 overdue, 1 due'
    );
    expect(formatOtherSpeciesAttentionNote(profiles, 'Goat', counts)).toBe(
      'Other species: 1 overdue, 3 due'
    );
    expect(
      formatOtherSpeciesAttentionNote(profiles, 'Rabbit', {
        'sp-r': { dueToday: 2, overdue: 1, totalAttention: 3 },
      })
    ).toBe('');
  });

  it('does not return a fake count for invalid todayIso', () => {
    const counts = computeDueCountsBySpecies(
      [{ species: 'Rabbit', dueDateIso: '2026-12-25', completed: false }],
      '2026-02-30'
    );
    expect(counts).toEqual({});
  });

  it('publishes to speciesDueCountsStore only when values actually change', () => {
    resetSpeciesDueCountsForTests();
    const listener = vi.fn();
    const unsubscribe = subscribeSpeciesDueCounts(listener);

    publishSpeciesDueCounts({ rabbit: { dueToday: 1, overdue: 0, totalAttention: 1 } });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getSpeciesDueCounts()).toEqual({
      rabbit: { dueToday: 1, overdue: 0, totalAttention: 1 },
    });

    // Same values in a new object reference should not re-notify subscribers.
    publishSpeciesDueCounts({ rabbit: { dueToday: 1, overdue: 0, totalAttention: 1 } });
    expect(listener).toHaveBeenCalledTimes(1);

    // Completing the task clears the bucket and notifies.
    publishSpeciesDueCounts({});
    expect(listener).toHaveBeenCalledTimes(2);
    expect(getSpeciesDueCounts()).toEqual({});

    unsubscribe();
    resetSpeciesDueCountsForTests();
  });

  it('merges speciesId-keyed and legacy name-keyed counts for the same species without dropping either', () => {
    const counts = computeDueCountsBySpecies(
      [
        { speciesId: 'sp-1', species: 'Rabbit', dueDateIso: '2026-12-25', completed: false },
        { species: 'Rabbit', dueDateIso: '2026-12-26', completed: false },
        { species: 'constructor', dueDateIso: '2026-12-26', completed: false },
      ],
      '2026-12-26'
    );

    expect(lookupSpeciesDueSummary({ id: 'sp-1', name: 'Rabbit' }, counts)).toEqual({
      dueToday: 1,
      overdue: 1,
      totalAttention: 2,
    });
    expect(lookupSpeciesDueSummary({ id: 'sp-2', name: 'toString' }, counts)).toBeUndefined();
    expect(lookupSpeciesDueSummary({ id: 'sp-3', name: 'constructor' }, counts)).toEqual({
      dueToday: 1,
      overdue: 0,
      totalAttention: 1,
    });
  });
});
