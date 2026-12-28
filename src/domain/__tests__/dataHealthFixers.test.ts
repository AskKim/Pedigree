/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import {
  buildTidyGroups,
  canSafelyRelinkParent,
  countTotalTidyItems,
  validateQuickFixInput,
} from '../dataHealthFixers';
import { analyzeWorkspaceDataHealth, type HealthReport } from '../dataHealthCheck';
import {
  buildEmptyFallbackSettings,
  PREDEFINED_SPECIES_PRESETS,
  type Animal,
  type WorkspaceSnapshot,
} from '../models';

function makeAnimal(overrides: Partial<Animal> & { id: string }): Animal {
  return {
    tattoo: 'T1',
    name: overrides.id,
    species: 'Rabbit',
    breed: 'Rex',
    variety: 'Black',
    sex: 'Female',
    status: 'Active',
    birthDateIso: '2025-01-10',
    weightGrams: 1800,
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
    createdAt: '2025-01-10T00:00:00.000Z',
    updatedAt: '2025-01-10T00:00:00.000Z',
    ...overrides,
  };
}

function makeSnapshot(animals: Animal[]): WorkspaceSnapshot {
  const rabbitPreset = PREDEFINED_SPECIES_PRESETS.find((p) => p.name === 'Rabbit')!;
  return {
    settings: { ...buildEmptyFallbackSettings(), defaultSpecies: 'Rabbit' },
    speciesProfiles: [
      {
        ...rabbitPreset,
        createdAt: '2025-01-01T00:00:00.000Z',
        updatedAt: '2025-01-01T00:00:00.000Z',
      },
    ],
    animals,
    breedings: [],
    cages: [],
    tasks: [],
    careLogs: [],
    shows: [],
    animalPhotos: [],
    feedBatches: [],
    feedAllocations: [],
  };
}

describe('dataHealthFixers (WO-09)', () => {
  it('returns empty groups when the report and species records are clean', () => {
    const snap = makeSnapshot([makeAnimal({ id: 'r1', tattoo: 'A1' })]);
    const report = analyzeWorkspaceDataHealth(snap);
    const groups = buildTidyGroups(report, 'Rabbit', snap);
    expect(groups).toEqual([]);
    expect(countTotalTidyItems(groups)).toBe(0);
  });

  it('groups missing DOB, tattoo, unknown sex, and ambiguity with strict species isolation', () => {
    const snap = makeSnapshot([
      makeAnimal({ id: 'r1', name: 'Bramble', birthDateIso: '', tattoo: '', sex: 'Unknown', needsAttention: true }),
      makeAnimal({ id: 'g1', name: 'Willow', species: 'Goat', birthDateIso: '', tattoo: '', sex: 'Unknown' }),
    ]);
    const report: HealthReport = {
      scannedAtIso: '2026-12-26T12:00:00.000Z',
      healthy: true,
      autoRepairableCount: 0,
      totalIssueCount: 0,
      issues: [],
    };
    const groups = buildTidyGroups(report, 'Rabbit', snap);
    expect(groups.map((g) => g.code)).toEqual([
      'MISSING_BIRTH_DATE',
      'MISSING_TATTOO',
      'MISSING_SEX',
      'AMBIGUITY_REVIEW',
    ]);
    for (const group of groups) {
      expect(group.items.every((item) => item.animalName === 'Bramble')).toBe(true);
    }
    expect(countTotalTidyItems(groups)).toBe(4);
  });

  it('uses open-profile fallback for structural issues without safe blind inline fixes', () => {
    const snap = makeSnapshot([
      makeAnimal({ id: 'r1', name: 'Clover', sireId: 'missing-sire' }),
    ]);
    const report = analyzeWorkspaceDataHealth(snap);
    const groups = buildTidyGroups(report, 'Rabbit', snap);
    const dangling = groups.find((g) => g.code === 'DANGLING_PARENT_LINK');
    expect(dangling).toBeDefined();
    expect(dangling?.items[0]?.inputKind).toBe('open-profile');
    expect(dangling?.items[0]?.brokenParentFields).toEqual(['sireId']);
    expect(dangling?.groupTitle).not.toContain('DANGLING_PARENT_LINK');
  });

  it('blocks self-parenting and cycle-creating relinks', () => {
    const parent = makeAnimal({ id: 'p1', name: 'Parent', sex: 'Male' });
    const child = makeAnimal({ id: 'c1', name: 'Child', sireId: 'p1', sex: 'Male' });
    const grand = makeAnimal({ id: 'g1', name: 'Grandchild', sireId: 'c1', sex: 'Male' });
    const animals = [parent, child, grand];

    expect(canSafelyRelinkParent('p1', 'p1', animals, 'Rabbit').allowed).toBe(false);
    expect(canSafelyRelinkParent('p1', 'g1', animals, 'Rabbit').allowed).toBe(false);
    expect(canSafelyRelinkParent('g1', 'p1', animals, 'Rabbit').allowed).toBe(true);
  });

  it('rejects impossible calendar dates (no silent rollover), blank ear tags, and Unknown on sex quick-fix', () => {
    expect(validateQuickFixInput('date', '2025-02-30').ok).toBe(false);
    expect(validateQuickFixInput('date', '2025-04-15')).toEqual({ ok: true, value: '2025-04-15' });
    expect(validateQuickFixInput('text', '   ').ok).toBe(false);
    expect(validateQuickFixInput('text', 'AB-12')).toEqual({ ok: true, value: 'AB-12' });
    expect(validateQuickFixInput('select-sex', 'Female')).toEqual({ ok: true, value: 'Female' });
    expect(validateQuickFixInput('select-sex', 'Unknown').ok).toBe(false);
    expect(validateQuickFixInput('select-sex', 'Invalid').ok).toBe(false);
  });
});
