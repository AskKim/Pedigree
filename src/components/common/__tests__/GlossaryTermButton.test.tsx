// @vitest-environment jsdom
/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GlossaryTermButton } from '../GlossaryTermButton';

afterEach(() => {
  cleanup();
});

describe('GlossaryTermButton', () => {
  it('opens an accessible dialog with explanation and example, closes on Close, and restores focus', async () => {
    render(<GlossaryTermButton termId="coi" />);

    const trigger = screen.getByRole('button', { name: 'Explain COI' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.className).toContain('min-h-11');
    expect(trigger.className).toContain('min-w-11');

    trigger.focus();
    fireEvent.click(trigger);

    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const labelledBy = dialog.getAttribute('aria-labelledby');
    expect(labelledBy).toBeTruthy();
    expect(document.getElementById(labelledBy ?? '')?.textContent).toBe('Inbreeding (COI)');
    expect(dialog.textContent).toContain('Coefficient of Inbreeding');
    expect(dialog.textContent).toContain('Example:');

    // Mounted in a body portal with responsive width clamping so 360px never clips.
    expect(dialog.parentElement).toBe(document.body);
    expect(dialog.firstElementChild?.className).toContain('max-w-sm');

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    await Promise.resolve();
    expect(document.activeElement).toBe(trigger);
  });

  it('closes only the glossary dialog on Escape and stops propagation to enclosing panels', async () => {
    const outerKeyDown = vi.fn();
    render(
      <div onKeyDown={outerKeyDown}>
        <GlossaryTermButton termId="outcross" />
      </div>
    );

    const trigger = screen.getByRole('button', { name: 'Explain Outcross' });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog');
    fireEvent.keyDown(dialog.firstElementChild ?? dialog, { key: 'Escape' });

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(outerKeyDown).not.toHaveBeenCalled();

    await Promise.resolve();
    expect(document.activeElement).toBe(trigger);
  });
});
