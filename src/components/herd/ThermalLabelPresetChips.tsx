/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Three one-tap buttons in the cage card print preview to switch between Big-Print, QR Barn Card, and Show Carrier Tag layouts.
 * PART 2 — FOR AI / DEVELOPERS: Reusable preset chip bar shared by Herd and Species Dashboard thermal cage card previews.
 */

import { useState } from 'react';
import { Check } from 'lucide-react';
import {
  THERMAL_LABEL_PRESETS,
  type ThermalLabelPresetId,
} from '../../domain/syncAndExports/thermalLabelPresets';

interface ThermalLabelPresetChipsProps {
  selectedPreset: ThermalLabelPresetId | null;
  qrAllowed: boolean;
  /** Hides the QR Barn Card preset entirely when the `qr-codes` module is disabled. */
  showQrPreset?: boolean;
  onSelectPreset: (presetId: ThermalLabelPresetId) => void;
}

export function ThermalLabelPresetChips({
  selectedPreset,
  qrAllowed,
  showQrPreset = true,
  onSelectPreset,
}: ThermalLabelPresetChipsProps) {
  const [statusMessage, setStatusMessage] = useState('');
  const visiblePresets =
    showQrPreset && qrAllowed
      ? THERMAL_LABEL_PRESETS
      : THERMAL_LABEL_PRESETS.filter((preset) => preset.id !== 'qr-barn-card');

  return (
    <div className="space-y-1.5">
      <div
        role="group"
        aria-label="Thermal label presets"
        className="flex flex-wrap items-center gap-2"
      >
        <span className="text-xs font-medium text-[var(--workspace-muted)] mr-1">
          Label preset:
        </span>
        {visiblePresets.map((preset) => {
          const isSelected = selectedPreset === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={isSelected}
              title={preset.description}
              onClick={() => {
                onSelectPreset(preset.id);
                setStatusMessage(`Selected ${preset.label} label preset.`);
              }}
              className={`min-h-11 px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)] ${
                isSelected
                  ? 'border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)] font-semibold'
                  : 'border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)]'
              }`}
            >
              {isSelected && <Check className="w-3.5 h-3.5 text-[var(--workspace-sage)] shrink-0" aria-hidden="true" />}
              <span>{preset.label}</span>
            </button>
          );
        })}
      </div>
      {statusMessage && (
        <p role="status" aria-live="polite" className="sr-only">
          {statusMessage}
        </p>
      )}
    </div>
  );
}
