/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import {
  SETTINGS_SEARCH_INDEX,
  matchSettingsSections,
  matchesSettingsTroubleshootingTools,
} from '../settingsSearchIndex';

describe('matchSettingsSections', () => {
  it('returns all 6 sections in default order for blank or whitespace queries', () => {
    const expected = ['identity', 'species', 'storage', 'appearance', 'calendar', 'backup'];
    expect(matchSettingsSections('')).toEqual(expected);
    expect(matchSettingsSections('   \t\n  ')).toEqual(expected);
    expect(SETTINGS_SEARCH_INDEX.map((e) => e.sectionId)).toEqual(expected);
  });

  it('ranks title matches ahead of keyword-only matches', () => {
    // "calendar" is in the title of `calendar`; "backup" is in the title of `backup`
    expect(matchSettingsSections('backup')).toEqual(['backup']);
    expect(matchSettingsSections('calendar')).toEqual(['calendar']);

    // "storage" is in the title of `storage`
    expect(matchSettingsSections('storage')).toEqual(['storage']);

    // "color" appears in `appearance` title ("Appearance & Custom Color Studio")
    expect(matchSettingsSections('color')[0]).toBe('appearance');
    expect(matchSettingsSections('colour')).toContain('appearance');

    // Later section title ("Appearance & Custom Color Studio") outranks earlier keyword ("custom species")
    expect(matchSettingsSections('custom')).toEqual(['appearance', 'species']);
  });

  it('handles case-insensitive and diacritic-insensitive matching', () => {
    expect(matchSettingsSections('ARBA')).toEqual(['species']);
    expect(matchSettingsSections('PhOtO')).toEqual(['storage']);
    expect(matchSettingsSections('rèscué')).toEqual(['storage', 'backup']);
    expect(matchSettingsSections('Cálèndár')).toEqual(['calendar']);
  });

  it('finds rescue, diagnostic, and developer tools via rescue keywords', () => {
    expect(matchSettingsSections('error log')).toEqual(['storage']);
    expect(matchSettingsSections('developer')).toEqual(['storage']);
    expect(matchSettingsSections('diagnostic')).toEqual(['storage']);
    expect(matchSettingsSections('rescue')).toEqual(['storage', 'backup']);
    expect(matchesSettingsTroubleshootingTools('error log')).toBe(true);
    expect(matchesSettingsTroubleshootingTools('developer')).toBe(true);
    expect(matchesSettingsTroubleshootingTools('rescue')).toBe(true);
    expect(matchesSettingsTroubleshootingTools('photo')).toBe(false);
    expect(matchesSettingsTroubleshootingTools('')).toBe(false);
  });

  it('returns empty array when nothing matches', () => {
    expect(matchSettingsSections('zzz')).toEqual([]);
    expect(matchSettingsSections('nonexistent-setting-xyz')).toEqual([]);
  });

  it('respects availableSectionIds when optional modules like calendar are hidden', () => {
    const withoutCalendar = ['identity', 'species', 'storage', 'appearance', 'backup'] as const;
    expect(matchSettingsSections('', withoutCalendar)).toEqual([
      'identity',
      'species',
      'storage',
      'appearance',
      'backup',
    ]);
    expect(matchSettingsSections('calendar', withoutCalendar)).toEqual([]);
  });

  it('handles hyphenated, underscored, and slash-delimited queries seamlessly', () => {
    expect(matchSettingsSections('error-log')).toEqual(['storage']);
    expect(matchesSettingsTroubleshootingTools('error-log')).toBe(true);
    expect(matchSettingsSections('text-size')).toEqual(['appearance']);
    expect(matchSettingsSections('barn-sunlight')).toEqual(['appearance']);
    expect(matchSettingsSections('cold-store')).toEqual(['backup']);
    expect(matchSettingsSections('import/export')).toEqual(['backup']);
    expect(matchSettingsSections('factory-reset')).toEqual(['storage']);
    expect(matchesSettingsTroubleshootingTools('factory-reset')).toBe(true);
    expect(matchSettingsSections('custom fields')).toEqual(['species']);
    expect(matchSettingsSections('high contrast')).toEqual(['appearance']);
    expect(matchSettingsSections('outdoor')).toEqual(['appearance']);
    expect(matchSettingsSections('quiet hours')).toEqual(['calendar']);
    expect(matchSettingsSections('morning digest')).toEqual(['calendar']);
    expect(matchSettingsSections('backup?')).toEqual(['backup']);
    expect(matchSettingsSections('error log.')).toEqual(['storage']);
    expect(matchesSettingsTroubleshootingTools('error log.')).toBe(true);
  });
});
