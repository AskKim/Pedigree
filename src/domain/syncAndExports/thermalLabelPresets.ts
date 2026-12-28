/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Ready-made layout presets for thermal cage cards — big print for quick barn reads, QR barn cards, and show carrier tags.
 * PART 2 — FOR AI / DEVELOPERS: Pure config + storage helpers (zero DOM/React imports) layered on top of `ThermalCageCardOptions`.
 */

import type { ThermalCageCardOptions } from './thermalCageCard';

export const THERMAL_LABEL_PRESET_STORAGE_KEY = 'pedigree.thermalLabelPreset.v1';

export type ThermalLabelPresetId = 'minimal-big-print' | 'qr-barn-card' | 'show-carrier-tag';

export interface ThermalLabelPreset {
  id: ThermalLabelPresetId;
  label: string;
  description: string;
  options: Pick<ThermalCageCardOptions, 'includeQrCode' | 'largePrint' | 'showCarrierTag'>;
}

export const THERMAL_LABEL_PRESETS: readonly ThermalLabelPreset[] = [
  {
    id: 'minimal-big-print',
    label: 'Minimal Big-Print',
    description: 'Larger name and ID with fewer extra lines for fast barn reading.',
    options: {
      includeQrCode: false,
      largePrint: true,
      showCarrierTag: false,
    },
  },
  {
    id: 'qr-barn-card',
    label: 'QR Barn Card',
    description: 'Includes a scannable profile QR code when QR codes are enabled.',
    options: {
      includeQrCode: true,
      largePrint: false,
      showCarrierTag: false,
    },
  },
  {
    id: 'show-carrier-tag',
    label: 'Show Carrier Tag',
    description: 'Adds a compact carrier disclosure line for show and breeding tags.',
    options: {
      includeQrCode: false,
      largePrint: false,
      showCarrierTag: true,
    },
  },
];

const PRESET_BY_ID = new Map<string, ThermalLabelPreset>(
  THERMAL_LABEL_PRESETS.map((preset) => [preset.id, preset])
);

export function isThermalLabelPresetId(value: unknown): value is ThermalLabelPresetId {
  return typeof value === 'string' && PRESET_BY_ID.has(value);
}

export function getThermalLabelPreset(id: ThermalLabelPresetId): ThermalLabelPreset | undefined {
  return PRESET_BY_ID.get(id);
}

function getDefaultStorage(): Pick<Storage, 'getItem' | 'setItem'> | undefined {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : undefined;
  } catch {
    return undefined;
  }
}

export function loadThermalLabelPreset(
  storage: Pick<Storage, 'getItem'> | undefined = getDefaultStorage()
): ThermalLabelPresetId | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(THERMAL_LABEL_PRESET_STORAGE_KEY);
    if (!raw) return null;
    const trimmed = raw.trim();
    if (isThermalLabelPresetId(trimmed)) return trimmed;
    const parsed: unknown = JSON.parse(trimmed);
    return isThermalLabelPresetId(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveThermalLabelPreset(
  id: ThermalLabelPresetId,
  storage: Pick<Storage, 'setItem'> | undefined = getDefaultStorage()
): boolean {
  if (!storage || !isThermalLabelPresetId(id)) return false;
  try {
    storage.setItem(THERMAL_LABEL_PRESET_STORAGE_KEY, id);
    return true;
  } catch {
    return false;
  }
}

export function resolveThermalPresetOptions(
  presetId: ThermalLabelPresetId | null,
  qrAllowed: boolean
): Partial<ThermalCageCardOptions> {
  if (!presetId) return {};
  const preset = PRESET_BY_ID.get(presetId);
  if (!preset) return {};
  return {
    labelPreset: preset.id,
    includeQrCode: qrAllowed ? Boolean(preset.options.includeQrCode) : false,
    largePrint: Boolean(preset.options.largePrint),
    showCarrierTag: Boolean(preset.options.showCarrierTag),
  };
}
