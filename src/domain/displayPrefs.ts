/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Saved display readability options — text-size presets (100% to 140%) and
 * the high-contrast Barn Sunlight colour palette for reading outdoors on small screens.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure TypeScript display accessibility preferences (`src/domain/displayPrefs.ts`).
 * Zero DOM, React, or storage imports; safe to import from tests and any layer.
 */

/** Supported root text-size presets. */
export type TextScalePreset = '100' | '112' | '125' | '140';

/** Ordered list of text-size presets for UI rendering and validation. */
export const TEXT_SCALE_PRESETS: readonly TextScalePreset[] = ['100', '112', '125', '140'] as const;

/** Saved display readability preferences. */
export interface DisplayAccessibilityPrefs {
  textScale: TextScalePreset;
  barnSunlight: boolean;
  calmInterface: boolean;
}

/** Unscoped localStorage key for display accessibility preferences. */
export const DISPLAY_PREFS_STORAGE_KEY = 'pedigree.displayPrefs.v1';

/** Default preferences — byte-identical to the app baseline (`100%`, sunlight OFF, calm OFF). */
export const DEFAULT_DISPLAY_PREFS: DisplayAccessibilityPrefs = {
  textScale: '100',
  barnSunlight: false,
  calmInterface: false,
};

/** CSS root font-size multiplier per preset. */
export const TEXT_SCALE_MULTIPLIERS: Record<TextScalePreset, number> = {
  '100': 1,
  '112': 1.12,
  '125': 1.25,
  '140': 1.4,
};

/**
 * Barn Sunlight high-contrast palette tokens.
 * Every text, border, and focus colour clears WCAG AAA (>= 7:1) against white paper.
 */
export const BARN_SUNLIGHT_TOKENS = {
  canvas: '#FFFFFF',
  surface: '#FFFFFF',
  ink: '#111111',
  muted: '#2D2D2D',
  border: '#333333',
  primary: '#0B4F3A',
  accent: '#8A3B00',
  focus: '#003FCC',
} as const;

/**
 * Derived Barn Sunlight surfaces and state fills so every tint, button, and danger message
 * maintains >= 7:1 WCAG AAA contrast while high-contrast mode is active.
 */
export const BARN_SUNLIGHT_DERIVED_TOKENS = {
  subtle: '#F5F5F5',
  onPrimary: '#FFFFFF',
  primaryTint: '#EBF4F0',
  onAccent: '#FFFFFF',
  accentTint: '#FDF5EE',
  slateTint: '#EBF1FF',
  danger: '#990000',
  onDanger: '#FFFFFF',
} as const;

/** Type guard for valid text-size preset strings. */
function isTextScalePreset(value: unknown): value is TextScalePreset {
  return (
    value === '100' ||
    value === '112' ||
    value === '125' ||
    value === '140'
  );
}

/**
 * Validates and normalizes untrusted preference data.
 * Any missing, malformed, or unexpected values fall back silently to `DEFAULT_DISPLAY_PREFS`.
 */
export function normalizeDisplayPrefs(raw: unknown): DisplayAccessibilityPrefs {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_DISPLAY_PREFS };
  }
  const candidate = raw as Record<string, unknown>;
  return {
    textScale: isTextScalePreset(candidate.textScale)
      ? candidate.textScale
      : DEFAULT_DISPLAY_PREFS.textScale,
    barnSunlight:
      typeof candidate.barnSunlight === 'boolean'
        ? candidate.barnSunlight
        : DEFAULT_DISPLAY_PREFS.barnSunlight,
    calmInterface:
      typeof candidate.calmInterface === 'boolean'
        ? candidate.calmInterface
        : DEFAULT_DISPLAY_PREFS.calmInterface,
  };
}

/**
 * Safely parses a raw JSON string into normalized display preferences.
 * Invalid JSON or empty values fall back silently to `DEFAULT_DISPLAY_PREFS`.
 */
export function parseDisplayPrefsJson(raw: string | null | undefined): DisplayAccessibilityPrefs {
  if (typeof raw !== 'string' || raw.length === 0) {
    return { ...DEFAULT_DISPLAY_PREFS };
  }
  try {
    return normalizeDisplayPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_DISPLAY_PREFS };
  }
}
