/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { describe, expect, it } from 'vitest';
import {
  MAX_CUSTOM_FIELDS_PER_SPECIES,
  animalMatchesCustomFieldQuery,
  createCustomFieldId,
  customFieldCsvColumnName,
  formatCustomFieldValue,
  sanitizeAnimalCustomFields,
  sanitizeCustomFieldDefinitions,
  validateCustomFieldDef,
  type CustomFieldDefinition,
} from '../customSpeciesFields';
import {
  HERD_ROSTER_CSV_HEADERS,
  exportAnimalsCsv,
  isHerdRosterCsvHeaders,
  isHerdRosterCsvText,
} from '../csvExport';
import {
  parseWorkspaceBackupAnimals,
  parseWorkspaceBackupSpeciesProfiles,
} from '../workspaceBackupParsing';
import { buildEmptyShellSnapshot, type Animal, type SpeciesProfile } from '../models';

function makeSpecies(customFields?: CustomFieldDefinition[]): SpeciesProfile {
  return {
    id: 'sp-goat',
    name: 'Goat',
    gestationDays: 150,
    rebreedDaysAfterBirth: 60,
    weanDaysAfterBirth: 60,
    birthEventLabel: 'Kidding',
    maleLabel: 'Buck',
    femaleLabel: 'Doe',
    offspringLabel: 'Kid',
    exampleBreeds: ['Nigerian Dwarf'],
    milestones: [],
    ...(customFields ? { customFields } : {}),
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeAnimal(overrides: Partial<Animal> = {}): Animal {
  return {
    id: 'goat-1',
    tattoo: 'G01',
    name: 'Clover',
    species: 'Goat',
    breed: 'Nigerian Dwarf',
    variety: 'Gold',
    sex: 'Female',
    status: 'Active',
    birthDateIso: '2026-02-01',
    weightGrams: 12000,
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
    createdAt: '2026-02-01T00:00:00.000Z',
    updatedAt: '2026-02-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('customSpeciesFields (WO-05)', () => {
  it('mints stable cf_<slug> IDs and never reuses deleted IDs', () => {
    const first = createCustomFieldId('Horn Status', []);
    expect(first).toBe('cf_horn_status');
    const second = createCustomFieldId('Horn Status', [first]);
    expect(second).toBe('cf_horn_status_2');
    const third = createCustomFieldId('Horn Status', [first, second]);
    expect(third).toBe('cf_horn_status_3');
  });

  it('validates label length, choices, and caps species definitions at 5', () => {
    expect(validateCustomFieldDef({ label: '   ', type: 'text' })).toMatch(/name/i);
    expect(validateCustomFieldDef({ label: 'x'.repeat(33), type: 'text' })).toMatch(/32/);
    expect(validateCustomFieldDef({ label: 'Coat', type: 'choice', choices: [] })).toMatch(/option/i);
    expect(
      validateCustomFieldDef({
        label: 'Coat',
        type: 'choice',
        choices: Array.from({ length: 13 }, (_, i) => `C${i}`),
      })
    ).toMatch(/12/);
    expect(validateCustomFieldDef({ label: 'Horn Status', type: 'choice', choices: ['Polled', 'Horned'] })).toBeNull();

    const seven = Array.from({ length: 7 }, (_, i) => ({
      id: `cf_f${i}`,
      label: `Field ${i}`,
      type: 'text' as const,
    }));
    expect(sanitizeCustomFieldDefinitions(seven)).toHaveLength(MAX_CUSTOM_FIELDS_PER_SPECIES);
  });

  it('never reinterprets 9#5 in number fields, keeps orphan choices and hidden values, formats and searches', () => {
    const defs: CustomFieldDefinition[] = [
      { id: 'cf_micron', label: 'Fleece Micron', type: 'number' },
      { id: 'cf_horn', label: 'Horn Status', type: 'choice', choices: ['Polled', 'Horned'] },
      { id: 'cf_dairy', label: 'Dairy Tested', type: 'yesno' },
    ];

    const sanitized = sanitizeAnimalCustomFields(defs, {
      cf_micron: '9#5',
      cf_horn: 'Scurred', // orphan choice
      cf_dairy: true,
      cf_removed: 'legacy value',
    });
    expect(sanitized?.cf_micron).toBeUndefined();
    expect(sanitized?.cf_horn).toBe('Scurred');
    expect(sanitized?.cf_dairy).toBe(true);
    expect(sanitized?.cf_removed).toBe('legacy value');

    const decimalSanitized = sanitizeAnimalCustomFields(defs, { cf_micron: '19.5' });
    expect(decimalSanitized?.cf_micron).toBe(19.5);

    expect(formatCustomFieldValue(defs[1], 'Scurred')).toBe('Scurred');
    expect(formatCustomFieldValue(defs[2], true)).toBe('Yes');
    expect(formatCustomFieldValue(defs[2], false)).toBe('No');
    expect(animalMatchesCustomFieldQuery(defs, sanitized, 'scur')).toBe(true);
    expect(animalMatchesCustomFieldQuery(defs, sanitized, 'yes')).toBe(true);
    expect(animalMatchesCustomFieldQuery(defs, sanitized, 'nope')).toBe(false);

    // JSON backup round-trip
    const restored = JSON.parse(JSON.stringify(sanitized));
    expect(restored).toEqual(sanitized);
  });

  it('omits custom columns for 0-field species and uses custom:<id> prefix when defined', () => {
    const settings = buildEmptyShellSnapshot().settings;
    const plainCsv = exportAnimalsCsv([makeAnimal()], [makeSpecies()], settings, 'Goat');
    expect(plainCsv).not.toContain('custom:');

    const defs: CustomFieldDefinition[] = [
      { id: 'cf_horn', label: 'Horn Status', type: 'choice', choices: ['Polled', 'Horned'] },
      { id: 'cf_dairy', label: 'Dairy Tested', type: 'yesno' },
    ];
    const customCsv = exportAnimalsCsv(
      [makeAnimal({ customFields: { cf_horn: 'Polled', cf_dairy: true } })],
      [makeSpecies(defs)],
      settings,
      'Goat'
    );
    expect(customCsv).toContain(customFieldCsvColumnName('cf_horn'));
    expect(customCsv).toContain(customFieldCsvColumnName('cf_dairy'));
    expect(customCsv).toContain(',Polled,Yes');
  });

  it('preserves species and animal customFields through workspace backup parsing', () => {
    const defs: CustomFieldDefinition[] = [
      { id: 'cf_horn', label: 'Horn Status', type: 'choice', choices: ['Polled', 'Horned'] },
    ];
    const species = makeSpecies(defs);
    const animal = makeAnimal({ customFields: { cf_horn: 'Polled' } });
    const raw = { speciesProfiles: [species], animals: [animal] };

    const parsedSpecies = parseWorkspaceBackupSpeciesProfiles(raw, '2026-12-01T00:00:00.000Z');
    expect(parsedSpecies[0].customFields).toEqual(defs);

    const parsedAnimals = parseWorkspaceBackupAnimals(raw, '2026-12-01T00:00:00.000Z');
    expect(parsedAnimals[0].customFields).toEqual({ cf_horn: 'Polled' });
  });

  it('recognizes own herd-roster CSV exports with or without custom:<id> columns and rejects unknown columns', () => {
    const settings = buildEmptyShellSnapshot().settings;
    const defs: CustomFieldDefinition[] = [
      { id: 'cf_horn', label: 'Horn Status', type: 'choice', choices: ['Polled', 'Horned'] },
    ];
    const plainCsv = exportAnimalsCsv([makeAnimal()], [makeSpecies()], settings, 'Goat');
    const customCsv = exportAnimalsCsv(
      [makeAnimal({ customFields: { cf_horn: 'Polled' } })],
      [makeSpecies(defs)],
      settings,
      'Goat'
    );

    expect(isHerdRosterCsvText(plainCsv)).toBe(true);
    expect(isHerdRosterCsvText(customCsv)).toBe(true);
    expect(isHerdRosterCsvText(`${HERD_ROSTER_CSV_HEADERS.join(',')},Unknown_Extra`)).toBe(false);
    expect(isHerdRosterCsvText(`${HERD_ROSTER_CSV_HEADERS.join(',')},custom:`)).toBe(false);

    expect(isHerdRosterCsvHeaders([...HERD_ROSTER_CSV_HEADERS])).toBe(true);
    expect(isHerdRosterCsvHeaders([...HERD_ROSTER_CSV_HEADERS, 'custom:cf_horn'])).toBe(true);
    expect(isHerdRosterCsvHeaders([...HERD_ROSTER_CSV_HEADERS, 'custom:cf_horn', 'custom:cf_horn'])).toBe(false);
    expect(isHerdRosterCsvHeaders([...HERD_ROSTER_CSV_HEADERS, 'Random_Column'])).toBe(false);
  });
});
