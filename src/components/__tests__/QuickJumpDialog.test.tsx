// @vitest-environment jsdom
/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QuickJumpDialog } from '../QuickJumpDialog';
import { AppShellModals, type AppShellModalDeps } from '../ShellModals';
import type { Animal, SpeciesProfile, WorkspaceSnapshot, WorkspaceTask } from '../../domain/models';

afterEach(() => {
  cleanup();
});

function makeSpeciesProfile(id: string, name: string, memoText = ''): SpeciesProfile {
  return {
    id,
    name,
    birthEventLabel: 'Kindling',
    maleLabel: 'Buck',
    femaleLabel: 'Doe',
    offspringLabel: 'Kit',
    gestationDays: 31,
    rebreedDaysAfterBirth: 14,
    weanDaysAfterBirth: 42,
    exampleBreeds: ['Holland Lop'],
    milestones: [],
    memoText,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeAnimal(overrides: Partial<Animal>): Animal {
  return {
    id: overrides.id ?? 'a-1',
    tattoo: overrides.tattoo ?? '',
    name: overrides.name ?? 'Unnamed',
    species: overrides.species ?? 'Rabbit',
    breed: overrides.breed ?? 'Holland Lop',
    variety: overrides.variety ?? 'Black',
    sex: overrides.sex ?? 'Female',
    status: overrides.status ?? 'Active',
    archived: overrides.archived,
    deletedAtIso: overrides.deletedAtIso,
    birthDateIso: overrides.birthDateIso ?? '',
    weightGrams: 0,
    genotype: [],
    genotypeRaw: '',
    registrationNumber: '',
    grandChampionNumber: '',
    legsCount: 0,
    cageLocation: overrides.cageLocation ?? '',
    breederName: '',
    ownerName: '',
    sireId: overrides.sireId ?? '',
    damId: overrides.damId ?? '',
    notes: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeTask(overrides: Partial<WorkspaceTask>): WorkspaceTask {
  return {
    id: overrides.id ?? 't-1',
    species: overrides.species ?? 'Rabbit',
    title: overrides.title ?? 'Check nest box',
    category: 'Nestbox',
    priority: 'Normal',
    dueDateIso: overrides.dueDateIso ?? '2026-12-28',
    linkedAnimalId: '',
    linkedAnimalName: overrides.linkedAnimalName ?? '',
    linkedBreedingId: '',
    completed: overrides.completed ?? false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeSnapshot(): WorkspaceSnapshot {
  return {
    settings: {
      id: 'default',
      workspaceName: 'Test Barn',
      breederName: 'Tester',
      preferredUnit: 'lbs_oz',
      defaultSpecies: 'Rabbit',
      pinnedLandingSpecies: '',
      defaultGenerations: 3,
      themeMode: 'light',
      setupCompletedAt: '2026-01-01T00:00:00.000Z',
      allSpeciesMemoText: 'Order hay on Monday',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    speciesProfiles: [
      makeSpeciesProfile('sp-rabbit', 'Rabbit', 'Feed oats to senior bucks'),
      makeSpeciesProfile('sp-goat', 'Goat', ''),
    ],
    animals: [
      makeAnimal({ id: 'real-exact', name: 'Clover', tattoo: '4B', species: 'Rabbit', sex: 'Female', birthDateIso: '2025-03-10', cageLocation: 'Hutch-Z99' }),
      makeAnimal({ id: 'real-dup', name: 'Clover', tattoo: '#9C', species: 'Rabbit', breed: 'Mini Rex', sex: 'Male', birthDateIso: '2024-06-15' }),
      makeAnimal({ id: 'real-sub', name: 'Bella 14B2', tattoo: '14B2', species: 'Rabbit' }),
      makeAnimal({ id: 'seed-buck', name: 'Sample Buck', tattoo: 'S1', species: 'Rabbit' }),
      makeAnimal({ id: 'kid-of-sample', name: 'Kit Of Sample', tattoo: 'K1', species: 'Rabbit', sireId: 'seed-buck' }),
      makeAnimal({ id: 'arch-1', name: 'Old Timer', tattoo: 'A9', species: 'Rabbit', archived: true }),
      makeAnimal({ id: 'sold-1', name: 'Sunny', tattoo: 'S9', species: 'Rabbit', status: 'Sold' }),
      makeAnimal({ id: 'del-1', name: 'Ghost Bunny', tattoo: 'D9', species: 'Rabbit', deletedAtIso: '2026-12-01T00:00:00.000Z' }),
      makeAnimal({ id: 'goat-1', name: 'Nutmeg', tattoo: 'G1', species: 'Goat' }),
    ],
    animalPhotos: [],
    cages: [],
    breedings: [],
    tasks: [
      makeTask({ id: 't-open', title: 'Weigh Clover', species: 'Rabbit', completed: false }),
      makeTask({ id: 't-done', title: 'Already Done Task', species: 'Rabbit', completed: true }),
    ],
    careLogs: [],
    shows: [],
    feedBatches: [],
    feedAllocations: [],
  };
}

describe('QuickJumpDialog', () => {
  it('omits hidden routes and shows active screens first on blank query', () => {
    const enabled = new Set(['home', 'herd', 'tasks', 'memo']);
    render(
      <QuickJumpDialog
        snapshot={makeSnapshot()}
        activeSpeciesName="Rabbit"
        isRouteEnabled={(route) => enabled.has(route)}
        onClose={vi.fn()}
        onSelectRoute={vi.fn()}
        onSelectAnimal={vi.fn()}
        onSelectTask={vi.fn()}
        onSelectMemo={vi.fn()}
      />
    );

    expect(screen.getByRole('dialog', { name: 'Quick jump finder' })).toBeTruthy();
    const input = screen.getByRole('combobox', { name: 'Search animals, tasks, and screens' });
    expect(input.getAttribute('aria-expanded')).toBe('true');
    expect(input.getAttribute('aria-controls')).toBeTruthy();

    const options = screen.getAllByRole('option');
    expect(options[0]!.textContent).toContain('All Species');
    expect(options[1]!.textContent).toContain('Herd');

    // Hidden routes never appear
    expect(screen.queryByText('Shows & Events')).toBeNull();
    expect(screen.queryByText('Client CRM')).toBeNull();
    expect(screen.queryByText('Feed Ledger')).toBeNull();
    expect(screen.queryByText('Economics')).toBeNull();
    expect(screen.queryByText('Personal Journal')).toBeNull();
    expect(screen.queryByText('Genetics Lab')).toBeNull();

    // Deleted animal excluded; completed task excluded
    expect(screen.queryByText('Ghost Bunny')).toBeNull();
    expect(screen.queryByText('Already Done Task')).toBeNull();
  });

  it('ranks exact ear # ahead of substring and labels cross-species switch explicitly', () => {
    const onSelectAnimal = vi.fn();
    const onClose = vi.fn();
    render(
      <QuickJumpDialog
        snapshot={makeSnapshot()}
        activeSpeciesName="Rabbit"
        isRouteEnabled={() => true}
        onClose={onClose}
        onSelectRoute={vi.fn()}
        onSelectAnimal={onSelectAnimal}
        onSelectTask={vi.fn()}
        onSelectMemo={vi.fn()}
      />
    );

    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: '4B' } });
    const options = screen.getAllByRole('option');
    expect(options[0]!.textContent).toContain('Clover');
    expect(options[1]!.textContent).toContain('Bella 14B2');

    // Cross-species animal shows explicit Switch to Goat label
    fireEvent.change(input, { target: { value: 'Nutmeg' } });
    expect(screen.getAllByRole('option')[0]!.textContent).toContain('Switch to Goat');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSelectAnimal).toHaveBeenCalledWith('goat-1', 'Goat', true);
  });

  it('disambiguates duplicate names, normalizes leading # tattoos, and labels sample & archived animals', () => {
    render(
      <QuickJumpDialog
        snapshot={makeSnapshot()}
        activeSpeciesName="Rabbit"
        isRouteEnabled={() => true}
        onClose={vi.fn()}
        onSelectRoute={vi.fn()}
        onSelectAnimal={vi.fn()}
        onSelectTask={vi.fn()}
        onSelectMemo={vi.fn()}
      />
    );

    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'Clover' } });
    const cloverOptions = screen.getAllByRole('option');
    const dupRow = cloverOptions.find((el) => el.textContent?.includes('Mini Rex'));
    expect(dupRow?.textContent).toContain('Ear #9C');
    expect(dupRow?.textContent).not.toContain('Ear ##9C');
    expect(dupRow?.textContent).toContain('Male');
    expect(dupRow?.textContent).toContain('2024');

    fireEvent.change(input, { target: { value: 'Kit Of Sample' } });
    expect(screen.getAllByRole('option')[0]!.textContent).toContain('Sample');

    fireEvent.change(input, { target: { value: 'Old Timer' } });
    expect(screen.getAllByRole('option')[0]!.textContent).toContain('Archived');

    fireEvent.change(input, { target: { value: 'Sunny' } });
    expect(screen.getAllByRole('option')[0]!.textContent).toContain('Sold · Archived');
  });

  it('shows exact WO-07 empty state copy and supports clear button', () => {
    render(
      <QuickJumpDialog
        snapshot={makeSnapshot()}
        activeSpeciesName="Rabbit"
        isRouteEnabled={() => true}
        onClose={vi.fn()}
        onSelectRoute={vi.fn()}
        onSelectAnimal={vi.fn()}
        onSelectTask={vi.fn()}
        onSelectMemo={vi.fn()}
      />
    );

    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'zzzz99' } });
    expect(
      screen.getByText("No matches for 'zzzz99'. Try an ear #, name, or screen.", {
        selector: 'div:not(.sr-only)',
      })
    ).toBeTruthy();

    // aria-controls must still resolve to a mounted listbox element when empty
    const controlledId = input.getAttribute('aria-controls');
    expect(controlledId).toBeTruthy();
    expect(document.getElementById(controlledId!)?.getAttribute('role')).toBe('listbox');

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(input.value).toBe('');
  });

  it('does not index animal cageLocation when cages module is hidden', () => {
    render(
      <QuickJumpDialog
        snapshot={makeSnapshot()}
        activeSpeciesName="Rabbit"
        isRouteEnabled={(route) => route === 'herd'}
        onClose={vi.fn()}
        onSelectRoute={vi.fn()}
        onSelectAnimal={vi.fn()}
        onSelectTask={vi.fn()}
        onSelectMemo={vi.fn()}
      />
    );

    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'Hutch-Z99' } });
    expect(screen.queryAllByRole('option')).toHaveLength(0);
  });

  it('omits opt-in Judge Notebook screen unless enableJudgeNotebook is enabled', () => {
    render(
      <QuickJumpDialog
        snapshot={makeSnapshot()}
        activeSpeciesName="Rabbit"
        isRouteEnabled={() => true}
        onClose={vi.fn()}
        onSelectRoute={vi.fn()}
        onSelectAnimal={vi.fn()}
        onSelectTask={vi.fn()}
        onSelectMemo={vi.fn()}
      />
    );

    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'Judge' } });
    expect(screen.queryByText("Judge's Notebook")).toBeNull();
  });

  it('supports ArrowDown / ArrowUp / Enter selection and Escape close', () => {
    const onSelectRoute = vi.fn();
    const onClose = vi.fn();
    render(
      <QuickJumpDialog
        snapshot={makeSnapshot()}
        activeSpeciesName="Rabbit"
        isRouteEnabled={(route) => route === 'home' || route === 'herd'}
        onClose={onClose}
        onSelectRoute={onSelectRoute}
        onSelectAnimal={vi.fn()}
        onSelectTask={vi.fn()}
        onSelectMemo={vi.fn()}
      />
    );

    const input = screen.getByRole('combobox');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    const options = screen.getAllByRole('option');
    expect(options[1]!.getAttribute('aria-selected')).toBe('true');
    expect(input.getAttribute('aria-activedescendant')).toBe(options[1]!.id);

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSelectRoute).toHaveBeenCalledWith('herd');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('ignores / and Ctrl+K inside form inputs and toggles cleanly outside inputs via AppShellModals', async () => {
    const snapshot = makeSnapshot();
    const deps: AppShellModalDeps = {
      activeSpeciesName: 'Rabbit',
      calendarModuleEnabled: false,
      healthReferenceSection: null,
      setHealthReferenceSection: vi.fn(),
      herdPickerModalRef: { current: null },
      isOnline: true,
      openHealthReference: undefined,
      setRoute: vi.fn(),
      shortcutsModalRef: { current: null },
      showHelpDocs: false,
      setShowHelpDocs: vi.fn(),
      showHerdSpeciesPicker: false,
      setShowHerdSpeciesPicker: vi.fn(),
      showShortcutsHelp: false,
      setShowShortcutsHelp: vi.fn(),
      snapshot,
      store: {
        pendingCalendarSync: null,
        cancelPendingCalendarSync: vi.fn(),
        googleAuthConnected: false,
        googleUserEmail: null,
        googleSyncBusy: false,
        connectGoogleCalendar: vi.fn(),
        confirmGoogleCalendarSync: vi.fn(),
        fallbackPendingCalendarSyncToIcs: vi.fn(),
        wipedRecoveryContext: null,
        coldStoreBundles: [],
        rollingBackups: [],
        restoreLatestOpfsOnWipedRecovery: vi.fn(),
        restoreRollingBackupByKey: vi.fn(),
        restoreColdStoreBundle: vi.fn(),
        importJsonBackup: vi.fn(),
        importBackupArchiveBytes: vi.fn(),
        importSqliteBytes: vi.fn(),
        startFreshAfterWipedRecovery: vi.fn(),
        startOverEmptyAfterWipedRecovery: vi.fn(),
        selectSpeciesWorkspace: vi.fn(),
        setSelectedAnimalId: vi.fn(),
        setHighlightedTaskId: vi.fn(),
        openAllSpeciesMemo: vi.fn(),
      },
    };

    render(
      <div>
        <input aria-label="Sample text input" />
        <textarea aria-label="Sample textarea" />
        <select aria-label="Sample select">
          <option value="a">A</option>
        </select>
        <div role="textbox" contentEditable suppressContentEditableWarning aria-label="Editable box" />
        <AppShellModals deps={deps} />
      </div>
    );

    const editableControls = [
      screen.getByLabelText('Sample text input'),
      screen.getByLabelText('Sample textarea'),
      screen.getByLabelText('Sample select'),
      screen.getByLabelText('Editable box'),
    ];

    for (const control of editableControls) {
      fireEvent.keyDown(control, { key: '/' });
      fireEvent.keyDown(control, { key: 'k', ctrlKey: true });
      expect(screen.queryByRole('dialog', { name: 'Quick jump finder' })).toBeNull();
    }

    // Pressing `/` outside inputs opens the lazy QuickJumpDialog
    fireEvent.keyDown(document.body, { key: '/' });
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'Quick jump finder' })).toBeTruthy();
    });

    // Pressing Ctrl+K while open toggles it closed
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Quick jump finder' })).toBeNull();
    });
  });
});
