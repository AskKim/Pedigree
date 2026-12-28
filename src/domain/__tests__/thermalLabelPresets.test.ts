/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { buildEmptyFallbackSettings, type Animal, type SpeciesProfile } from '../models';
import { generateThermalCageCardHtml } from '../syncAndExports/thermalCageCard';
import {
  THERMAL_LABEL_PRESETS,
  THERMAL_LABEL_PRESET_STORAGE_KEY,
  loadThermalLabelPreset,
  resolveThermalPresetOptions,
  saveThermalLabelPreset,
} from '../syncAndExports/thermalLabelPresets';

function makeAnimal(overrides: Partial<Animal> = {}): Animal {
  return {
    id: 'a1',
    tattoo: 'T-01',
    name: 'Clover',
    species: 'Rabbit',
    breed: 'Holland Lop',
    variety: 'Black',
    sex: 'Female',
    status: 'Active',
    birthDateIso: '2025-05-10',
    weightGrams: 1650,
    genotype: [],
    genotypeRaw: 'aa B_ C_ D_ E_',
    registrationNumber: 'REG-1',
    grandChampionNumber: '',
    legsCount: 0,
    cageLocation: 'Barn A',
    breederName: 'Kim',
    ownerName: 'Kim',
    sireId: 's1',
    damId: 'd1',
    notes: '',
    createdAt: '2025-05-10T12:00:00.000Z',
    updatedAt: '2025-05-10T12:00:00.000Z',
    ...overrides,
  };
}

describe('thermalLabelPresets (WO-39)', () => {
  const speciesProfiles: SpeciesProfile[] = [];
  const settings = buildEmptyFallbackSettings();
  const sire = makeAnimal({ id: 's1', name: 'Oak', tattoo: 'S-1', sex: 'Male' });
  const dam = makeAnimal({ id: 'd1', name: 'Fern', tattoo: 'D-1', sex: 'Female' });

  it('keeps default generateThermalCageCardHtml output identical when preset options are omitted', () => {
    const animal = makeAnimal();
    const baseline = generateThermalCageCardHtml(animal, [animal, sire, dam], speciesProfiles, settings);
    const withEmptyOpts = generateThermalCageCardHtml(animal, [animal, sire, dam], speciesProfiles, settings, {});
    expect(withEmptyOpts).toBe(baseline);
    expect(baseline).not.toContain('card-large');
    expect(baseline).not.toContain('carrier-tag');
    expect(baseline).toContain('Sire:');
    expect(baseline).toContain('Dam:');
  });

  it('clamps includeQrCode to false when qrAllowed is false or appBaseUrl is empty', () => {
    expect(resolveThermalPresetOptions(null, true)).toEqual({});
    expect(resolveThermalPresetOptions('qr-barn-card', false)).toMatchObject({
      labelPreset: 'qr-barn-card',
      includeQrCode: false,
      largePrint: false,
      showCarrierTag: false,
    });
    expect(resolveThermalPresetOptions('qr-barn-card', true)).toMatchObject({
      includeQrCode: true,
    });

    const animal = makeAnimal();
    const html = generateThermalCageCardHtml(animal, [animal], speciesProfiles, settings, {
      ...resolveThermalPresetOptions('qr-barn-card', false),
      appBaseUrl: '',
    });
    expect(html).not.toContain('class="qr-box"');
    expect(html).not.toContain('Scan Profile');
  });

  it('handles corrupt/unknown storage values and throwing storage cleanly', () => {
    const makeStore = (val: string | null) => ({
      getItem: (k: string) => (k === THERMAL_LABEL_PRESET_STORAGE_KEY ? val : null),
      setItem: () => undefined,
    });
    expect(loadThermalLabelPreset(makeStore(null))).toBeNull();
    expect(loadThermalLabelPreset(makeStore('not-a-preset'))).toBeNull();
    expect(loadThermalLabelPreset(makeStore('{corrupt'))).toBeNull();
    expect(loadThermalLabelPreset(makeStore('"qr-barn-card"'))).toBe('qr-barn-card');
    expect(loadThermalLabelPreset(makeStore('minimal-big-print'))).toBe('minimal-big-print');

    const throwingStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadThermalLabelPreset(throwingStore)).toBeNull();
    expect(saveThermalLabelPreset('minimal-big-print', throwingStore)).toBe(false);
  });

  it('escapes HTML characters across all 3 presets and applies largePrint / showCarrierTag', () => {
    const xssAnimal = makeAnimal({
      name: '<script>"Rose"&</script>',
      tattoo: '<img src=x>',
      suspectedCarrierOf: ['Max Factor <bad>'],
    });

    for (const preset of THERMAL_LABEL_PRESETS) {
      const html = generateThermalCageCardHtml(xssAnimal, [xssAnimal], speciesProfiles, settings, {
        ...resolveThermalPresetOptions(preset.id, false),
        appBaseUrl: 'https://example.test/',
      });
      expect(html).not.toContain('<script>');
      expect(html).not.toContain('<img src=x>');
      expect(html).toContain('&lt;script&gt;');
      if (preset.id === 'minimal-big-print') {
        expect(html).toContain('card-large');
        expect(html).not.toContain('Sire:');
        expect(html).not.toContain('carrier-tag');
      } else if (preset.id === 'show-carrier-tag') {
        expect(html).toContain('carrier-tag');
        expect(html).not.toContain('<bad>');
      }
    }
  });
});
