// @vitest-environment jsdom
/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DASHBOARD_QUICK_ACTIONS_STORAGE_KEY } from '../../../domain/dashboardQuickActions';
import { DashboardLayoutPresetsBar } from '../DashboardLayoutPresetsBar';
import { QuickActionThumbBar } from '../QuickActionThumbBar';

const enabledRoutes = new Set<string>(['bench', 'herd', 'breeding', 'tasks', 'memo', 'pedigree']);

vi.mock('@app/ModuleHider', () => ({
  isAppRouteEnabled: (routeId: string) => enabledRoutes.has(routeId),
}));

beforeEach(() => {
  localStorage.clear();
  enabledRoutes.clear();
  for (const r of ['bench', 'herd', 'breeding', 'tasks', 'memo', 'pedigree']) {
    enabledRoutes.add(r);
  }
});

afterEach(() => {
  cleanup();
});

describe('DashboardLayoutPresetsBar', () => {
  it('announces preset changes and shows Show all only when enabled blocks are hidden', () => {
    const onApply = vi.fn();
    const onShowAll = vi.fn();
    const { rerender } = render(
      <DashboardLayoutPresetsBar
        enabledBlockIds={['tasks', 'breedings']}
        activePreset="show-season"
        hiddenEnabledCount={0}
        onApplyPreset={onApply}
        onShowAll={onShowAll}
      />
    );

    const group = screen.getByRole('group', { name: 'Dashboard layout presets' });
    // Disabled modules must never leak into preset captions.
    expect(group.textContent?.toLowerCase()).not.toContain('shows');
    expect(group.textContent?.toLowerCase()).not.toContain('feed');
    expect(group.textContent?.toLowerCase()).not.toContain('cages');
    expect(screen.queryByRole('button', { name: 'Show all' })).toBeNull();

    const minimalBtn = screen.getByRole('button', { name: /Minimal/i });
    fireEvent.click(minimalBtn);
    expect(onApply).toHaveBeenCalledWith('minimal');
    expect(screen.getByRole('status').textContent).toBe('Applied Minimal dashboard layout.');

    rerender(
      <DashboardLayoutPresetsBar
        enabledBlockIds={['tasks', 'breedings', 'cages']}
        activePreset="custom"
        hiddenEnabledCount={1}
        onApplyPreset={onApply}
        onShowAll={onShowAll}
      />
    );
    expect(screen.getByText('Custom')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(onShowAll).toHaveBeenCalledTimes(1);
  });
});

describe('QuickActionThumbBar', () => {
  it('renders enabled actions, persists swapped slots, and cancels cleanly on Escape', async () => {
    const onNavigate = vi.fn();
    render(<QuickActionThumbBar onNavigate={onNavigate} />);

    const nav = screen.getByRole('navigation', { name: 'Quick actions' });
    expect(nav.className).toContain('grid-cols-2');
    expect(nav.className).toContain('sm:grid-cols-4');

    const benchBtn = screen.getByRole('button', { name: 'Bench' });
    expect(benchBtn.className).toContain('min-h-12');
    fireEvent.click(benchBtn);
    expect(onNavigate).toHaveBeenCalledWith('bench');

    const customizeBtn = screen.getByRole('button', { name: 'Customize' });
    fireEvent.click(customizeBtn);
    expect(customizeBtn.getAttribute('aria-expanded')).toBe('true');

    // Escape cancels and returns focus to Customize.
    fireEvent.keyDown(screen.getByLabelText('Slot 1'), { key: 'Escape' });
    expect(customizeBtn.getAttribute('aria-expanded')).toBe('false');
    await Promise.resolve();
    expect(document.activeElement).toBe(customizeBtn);

    // Reopen, swap slot 1 (bench) with slot 4 (tasks), save -> persisted cleanly.
    fireEvent.click(customizeBtn);
    fireEvent.change(screen.getByLabelText('Slot 1'), { target: { value: 'tasks' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(JSON.parse(localStorage.getItem(DASHBOARD_QUICK_ACTIONS_STORAGE_KEY) ?? '[]')).toEqual([
      'tasks',
      'herd',
      'breeding',
      'bench',
    ]);
    expect(screen.getByRole('status').textContent).toBe('Quick actions saved.');
  });

  it('hides the entire bar when zero actions are enabled', () => {
    enabledRoutes.clear();
    const { container } = render(<QuickActionThumbBar onNavigate={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });
});
