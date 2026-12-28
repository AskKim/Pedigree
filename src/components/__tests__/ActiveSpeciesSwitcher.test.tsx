// @vitest-environment jsdom
/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ActiveSpeciesSwitcher } from '../ActiveSpeciesSwitcher';
import {
  publishSpeciesDueCounts,
  resetSpeciesDueCountsForTests,
} from '@app/speciesDueCountsStore';

const PROFILE = {
  maleLabel: 'Buck',
  femaleLabel: 'Doe',
  offspringLabel: 'Kit',
  gestationDays: 31,
};

const SPECIES = [
  { id: 'sp-rabbit', name: 'Rabbit' },
  { id: 'sp-goat', name: 'Goat' },
];

describe('ActiveSpeciesSwitcher (WO-15)', () => {
  afterEach(() => {
    cleanup();
    resetSpeciesDueCountsForTests();
  });

  it('retains the native select with label and renders clean labels when nothing is due', () => {
    render(
      <ActiveSpeciesSwitcher
        route="herd"
        activeSpeciesName="Rabbit"
        speciesProfiles={SPECIES}
        profile={PROFILE}
        dueCountsBySpecies={{}}
        onSelectSpecies={vi.fn()}
        onSwitchSpeciesHome={vi.fn()}
      />
    );

    const select = screen.getByLabelText('Species:');
    expect(select.tagName).toBe('SELECT');
    expect(screen.getByRole('option', { name: 'Rabbit' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Goat' })).toBeTruthy();
    expect(screen.queryByText(/Other species:/)).toBeNull();
  });

  it('formats overdue and due-today counts per species and shows a quiet other-species note', () => {
    const onSelectSpecies = vi.fn();
    render(
      <ActiveSpeciesSwitcher
        route="tasks"
        activeSpeciesName="Rabbit"
        speciesProfiles={SPECIES}
        profile={PROFILE}
        dueCountsBySpecies={{
          'sp-rabbit': { overdue: 1, dueToday: 2, totalAttention: 3 },
          'sp-goat': { overdue: 2, dueToday: 0, totalAttention: 2 },
        }}
        onSelectSpecies={onSelectSpecies}
        onSwitchSpeciesHome={vi.fn()}
      />
    );

    expect(screen.getByRole('option', { name: 'Rabbit (1 overdue, 2 due)' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Goat (2 overdue)' })).toBeTruthy();

    const note = screen.getByRole('status');
    expect(note.textContent).toBe('Other species: 2 overdue');

    fireEvent.change(screen.getByLabelText('Species:'), { target: { value: 'Goat' } });
    expect(onSelectSpecies).toHaveBeenCalledWith('Goat');
  });

  it('truncates very long species names without cutting off due/overdue counts', () => {
    render(
      <ActiveSpeciesSwitcher
        route="herd"
        activeSpeciesName="Extraordinarily Long Heritage Rabbit Breed"
        speciesProfiles={[
          { id: 'sp-long', name: 'Extraordinarily Long Heritage Rabbit Breed' },
        ]}
        profile={PROFILE}
        dueCountsBySpecies={{
          'sp-long': { overdue: 1, dueToday: 2, totalAttention: 3 },
        }}
        onSelectSpecies={vi.fn()}
        onSwitchSpeciesHome={vi.fn()}
      />
    );

    const option = screen.getAllByRole('option')[0] as HTMLOptionElement;
    expect(option.textContent).toContain('…');
    expect(option.textContent).toContain('(1 overdue, 2 due)');
  });

  it('updates live from speciesDueCountsStore when the optional prop is omitted', () => {
    render(
      <ActiveSpeciesSwitcher
        route="herd"
        activeSpeciesName="Rabbit"
        speciesProfiles={SPECIES}
        profile={PROFILE}
        onSelectSpecies={vi.fn()}
        onSwitchSpeciesHome={vi.fn()}
      />
    );

    expect(screen.getByRole('option', { name: 'Rabbit' })).toBeTruthy();

    act(() => {
      publishSpeciesDueCounts({
        rabbit: { overdue: 0, dueToday: 1, totalAttention: 1 },
        goat: { overdue: 1, dueToday: 0, totalAttention: 1 },
      });
    });

    expect(screen.getByRole('option', { name: 'Rabbit (1 due)' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Goat (1 overdue)' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Other species: 1 overdue');

    act(() => {
      publishSpeciesDueCounts({});
    });

    expect(screen.getByRole('option', { name: 'Rabbit' })).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
