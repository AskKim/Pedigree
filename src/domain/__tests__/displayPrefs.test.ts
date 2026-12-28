/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { computeRelativeLuminance } from '@engine/primitives/themeColor';
import {
  BARN_SUNLIGHT_DERIVED_TOKENS,
  BARN_SUNLIGHT_TOKENS,
  DEFAULT_DISPLAY_PREFS,
  DISPLAY_PREFS_STORAGE_KEY,
  TEXT_SCALE_MULTIPLIERS,
  TEXT_SCALE_PRESETS,
  normalizeDisplayPrefs,
  parseDisplayPrefsJson,
} from '../displayPrefs';

function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [computeRelativeLuminance(a), computeRelativeLuminance(b)].sort(
    (x, y) => y - x
  );
  return (hi + 0.05) / (lo + 0.05);
}

describe('displayPrefs', () => {
  it('defines exact storage key, presets, multipliers, and defaults', () => {
    expect(DISPLAY_PREFS_STORAGE_KEY).toBe('pedigree.displayPrefs.v1');
    expect(DEFAULT_DISPLAY_PREFS).toEqual({
      textScale: '100',
      barnSunlight: false,
      calmInterface: false,
    });
    expect(TEXT_SCALE_PRESETS).toEqual(['100', '112', '125', '140']);
    expect(TEXT_SCALE_MULTIPLIERS).toEqual({
      '100': 1,
      '112': 1.12,
      '125': 1.25,
      '140': 1.4,
    });
  });

  it('normalizes valid preferences and keeps defaults on garbage input', () => {
    expect(normalizeDisplayPrefs({ textScale: '125', barnSunlight: true, calmInterface: true })).toEqual({
      textScale: '125',
      barnSunlight: true,
      calmInterface: true,
    });
    expect(normalizeDisplayPrefs({ textScale: '140', barnSunlight: 'yes', calmInterface: 'yes' })).toEqual({
      textScale: '140',
      barnSunlight: false,
      calmInterface: false,
    });
    expect(normalizeDisplayPrefs({ textScale: '112', barnSunlight: true, calmInterface: 1 })).toEqual({
      textScale: '112',
      barnSunlight: true,
      calmInterface: false,
    });
    expect(normalizeDisplayPrefs({ textScale: '112', barnSunlight: true, calmInterface: null })).toEqual({
      textScale: '112',
      barnSunlight: true,
      calmInterface: false,
    });
    expect(normalizeDisplayPrefs({ textScale: '200', barnSunlight: true })).toEqual({
      textScale: '100',
      barnSunlight: true,
      calmInterface: false,
    });

    for (const bad of [null, undefined, '', 42, true, [], { textScale: 125 }]) {
      expect(normalizeDisplayPrefs(bad)).toEqual(DEFAULT_DISPLAY_PREFS);
    }
  });

  it('parses raw JSON safely without throwing and upgrades legacy records without calmInterface', () => {
    expect(parseDisplayPrefsJson(null)).toEqual(DEFAULT_DISPLAY_PREFS);
    expect(parseDisplayPrefsJson(undefined)).toEqual(DEFAULT_DISPLAY_PREFS);
    expect(parseDisplayPrefsJson('')).toEqual(DEFAULT_DISPLAY_PREFS);
    expect(parseDisplayPrefsJson('{broken json')).toEqual(DEFAULT_DISPLAY_PREFS);
    expect(parseDisplayPrefsJson('{"textScale":"112","barnSunlight":true}')).toEqual({
      textScale: '112',
      barnSunlight: true,
      calmInterface: false,
    });
  });

  it('pins Barn Sunlight palette tokens to >= 7:1 WCAG AAA contrast', () => {
    expect(BARN_SUNLIGHT_TOKENS).toEqual({
      canvas: '#FFFFFF',
      surface: '#FFFFFF',
      ink: '#111111',
      muted: '#2D2D2D',
      border: '#333333',
      primary: '#0B4F3A',
      accent: '#8A3B00',
      focus: '#003FCC',
    });

    const aaaPairs: readonly [string, string, string][] = [
      ['ink on canvas', BARN_SUNLIGHT_TOKENS.ink, BARN_SUNLIGHT_TOKENS.canvas],
      ['muted on canvas', BARN_SUNLIGHT_TOKENS.muted, BARN_SUNLIGHT_TOKENS.canvas],
      ['border on canvas', BARN_SUNLIGHT_TOKENS.border, BARN_SUNLIGHT_TOKENS.canvas],
      ['primary on surface', BARN_SUNLIGHT_TOKENS.primary, BARN_SUNLIGHT_TOKENS.surface],
      ['accent on surface', BARN_SUNLIGHT_TOKENS.accent, BARN_SUNLIGHT_TOKENS.surface],
      ['focus on surface', BARN_SUNLIGHT_TOKENS.focus, BARN_SUNLIGHT_TOKENS.surface],
      ['ink on subtle', BARN_SUNLIGHT_TOKENS.ink, BARN_SUNLIGHT_DERIVED_TOKENS.subtle],
      ['muted on subtle', BARN_SUNLIGHT_TOKENS.muted, BARN_SUNLIGHT_DERIVED_TOKENS.subtle],
      ['primary on subtle', BARN_SUNLIGHT_TOKENS.primary, BARN_SUNLIGHT_DERIVED_TOKENS.subtle],
      ['accent on subtle', BARN_SUNLIGHT_TOKENS.accent, BARN_SUNLIGHT_DERIVED_TOKENS.subtle],
      ['onPrimary on primary', BARN_SUNLIGHT_DERIVED_TOKENS.onPrimary, BARN_SUNLIGHT_TOKENS.primary],
      ['onAccent on accent', BARN_SUNLIGHT_DERIVED_TOKENS.onAccent, BARN_SUNLIGHT_TOKENS.accent],
      ['ink on primaryTint', BARN_SUNLIGHT_TOKENS.ink, BARN_SUNLIGHT_DERIVED_TOKENS.primaryTint],
      ['primary on primaryTint', BARN_SUNLIGHT_TOKENS.primary, BARN_SUNLIGHT_DERIVED_TOKENS.primaryTint],
      ['ink on accentTint', BARN_SUNLIGHT_TOKENS.ink, BARN_SUNLIGHT_DERIVED_TOKENS.accentTint],
      ['accent on accentTint', BARN_SUNLIGHT_TOKENS.accent, BARN_SUNLIGHT_DERIVED_TOKENS.accentTint],
      ['focus on slateTint', BARN_SUNLIGHT_TOKENS.focus, BARN_SUNLIGHT_DERIVED_TOKENS.slateTint],
      ['danger on surface', BARN_SUNLIGHT_DERIVED_TOKENS.danger, BARN_SUNLIGHT_TOKENS.surface],
      ['onDanger on danger', BARN_SUNLIGHT_DERIVED_TOKENS.onDanger, BARN_SUNLIGHT_DERIVED_TOKENS.danger],
    ];

    for (const [label, fg, bg] of aaaPairs) {
      expect(contrastRatio(fg, bg), `${label} (${fg} on ${bg})`).toBeGreaterThanOrEqual(7);
    }
  });
});
