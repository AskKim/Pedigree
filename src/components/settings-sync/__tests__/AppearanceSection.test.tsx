/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * @vitest-environment jsdom
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AppearanceSection } from '../AppearanceSection';
import { DEFAULT_WARM_THEME_COLORS } from '../../../domain/themePalette';

function renderAppearance(overrides?: { isDark?: boolean }) {
  const onUpdateSettings = vi.fn();
  const handleResetColors = vi.fn();
  const handleApplyPreset = vi.fn();
  const handleColorPick = vi.fn();
  const setShowShowBreederTerms = vi.fn();
  const toggleSubunit = vi.fn();

  render(
    <AppearanceSection
      baseId="test-settings"
      isDark={overrides?.isDark ?? false}
      customColors={{ lightPrimary: '#123456' }}
      activeThemeName="Custom"
      activeColorValue={(key) => DEFAULT_WARM_THEME_COLORS[key]}
      colorPickersForMode={[]}
      handleApplyPreset={handleApplyPreset}
      handleColorPick={handleColorPick}
      handleResetColors={handleResetColors}
      onUpdateSettings={onUpdateSettings}
      showShowBreederTerms={true}
      setShowShowBreederTerms={setShowShowBreederTerms}
      subunitOpen={{
        top_overview: false,
        identity: false,
        species_standards: false,
        appearance: true,
        calendar: false,
        storage_memory: false,
        backup_install_shortcuts: false,
      }}
      toggleSubunit={toggleSubunit}
    />
  );

  return { onUpdateSettings, handleResetColors };
}

describe('AppearanceSection — WO-01 display readability controls', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.style.removeProperty('--app-text-scale');
    delete document.documentElement.dataset.contrast;
    delete document.documentElement.dataset.calm;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('supports click and arrow-key navigation on the Text Size radiogroup with live announcements', () => {
    renderAppearance();

    const group = screen.getByRole('radiogroup', { name: 'Text size' });
    expect(group).toBeTruthy();

    const radio100 = screen.getByRole('radio', { name: '100%' });
    const radio112 = screen.getByRole('radio', { name: '112%' });
    const radio125 = screen.getByRole('radio', { name: '125%' });
    const radio140 = screen.getByRole('radio', { name: '140%' });

    expect(radio100.getAttribute('aria-checked')).toBe('true');
    expect(radio100.getAttribute('tabindex')).toBe('0');
    expect(radio125.getAttribute('tabindex')).toBe('-1');

    fireEvent.click(radio125);
    expect(radio125.getAttribute('aria-checked')).toBe('true');
    expect(document.documentElement.style.getPropertyValue('--app-text-scale')).toBe('1.25');
    expect(screen.getByRole('status').textContent).toBe('Text size set to 125%');

    // ArrowRight moves to 140%, End/Home jump cleanly.
    fireEvent.keyDown(radio125, { key: 'ArrowRight' });
    expect(radio140.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(radio140);
    expect(screen.getByRole('status').textContent).toBe('Text size set to 140%');

    fireEvent.keyDown(radio140, { key: 'Home' });
    expect(radio100.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(radio100);

    fireEvent.keyDown(radio100, { key: 'ArrowRight' });
    expect(radio112.getAttribute('aria-checked')).toBe('true');
  });

  it('toggles Barn Sunlight switch without deleting saved custom colors', () => {
    const { onUpdateSettings, handleResetColors } = renderAppearance({ isDark: true });

    const toggle = screen.getByRole('switch', { name: /Barn Sunlight/i });
    expect(toggle.getAttribute('aria-checked')).toBe('false');

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(document.documentElement.dataset.contrast).toBe('sunlight');
    expect(
      screen.getByText(/Dark mode and custom theme colors are paused while Barn Sunlight is on/i)
    ).toBeTruthy();

    // Custom colors and themeMode in settings must not be mutated or erased.
    expect(onUpdateSettings).not.toHaveBeenCalled();
    expect(handleResetColors).not.toHaveBeenCalled();
  });

  it('toggles Calm Interface switch alongside Barn Sunlight with live announcement', () => {
    renderAppearance();

    const sunlightToggle = screen.getByRole('switch', { name: /Barn Sunlight/i });
    const calmToggle = screen.getByRole('switch', { name: /Calm Interface/i });
    expect(calmToggle.getAttribute('aria-checked')).toBe('false');

    fireEvent.click(sunlightToggle);
    fireEvent.click(calmToggle);
    expect(sunlightToggle.getAttribute('aria-checked')).toBe('true');
    expect(calmToggle.getAttribute('aria-checked')).toBe('true');
    expect(document.documentElement.dataset.contrast).toBe('sunlight');
    expect(document.documentElement.dataset.calm).toBe('on');
    expect(screen.getByRole('status').textContent).toBe('Calm interface turned on');
  });
});
