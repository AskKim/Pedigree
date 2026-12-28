/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Saves and applies your text-size and Barn Sunlight high-contrast choices
 * on this device, and keeps other open tabs in step.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Browser storage + DOM applier for `DisplayAccessibilityPrefs` (`src/storage/displayPrefsStorage.ts`).
 * - Keys are scoped via `scopeStorageKey(DISPLAY_PREFS_STORAGE_KEY)` so factory wipe cleans them
 *   in both prefixed preview deployments and unprefixed live deployments.
 * - All `localStorage` access is wrapped in `try/catch` so private browsing or quota errors never throw.
 * - Partial updates re-read the latest stored value before merging so concurrent tab edits do not
 *   overwrite unrelated fields.
 */

import {
  BARN_SUNLIGHT_TOKENS,
  DEFAULT_DISPLAY_PREFS,
  DISPLAY_PREFS_STORAGE_KEY,
  TEXT_SCALE_MULTIPLIERS,
  normalizeDisplayPrefs,
  parseDisplayPrefsJson,
  type DisplayAccessibilityPrefs,
} from '../domain/displayPrefs';
import { scopeStorageKey } from './storageNamespace';

/** Same-tab notification dispatched whenever display prefs are updated via this module. */
export const DISPLAY_PREFS_CHANGE_EVENT = 'pedigree:display-prefs-changed';

/** Deployment-scoped `localStorage` key used for read/write/cross-tab sync. */
export function getScopedDisplayPrefsStorageKey(): string {
  return scopeStorageKey(DISPLAY_PREFS_STORAGE_KEY);
}

/** Reads saved display preferences from `localStorage`, falling back silently to defaults. */
export function readDisplayPrefs(): DisplayAccessibilityPrefs {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_DISPLAY_PREFS };
    }
    return parseDisplayPrefsJson(window.localStorage.getItem(getScopedDisplayPrefsStorageKey()));
  } catch {
    // Private browsing or blocked storage must never crash the app.
    return { ...DEFAULT_DISPLAY_PREFS };
  }
}

/** Persists normalized display preferences to `localStorage`. Never throws. */
export function writeDisplayPrefs(prefs: DisplayAccessibilityPrefs): DisplayAccessibilityPrefs {
  const normalized = normalizeDisplayPrefs(prefs);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(getScopedDisplayPrefsStorageKey(), JSON.stringify(normalized));
    }
  } catch {
    // Best-effort persistence: still apply the user's choice for the current session.
  }
  return normalized;
}

/**
 * Applies text scale and contrast dataset attributes to the root document element.
 * When `barnSunlight` is ON, also updates the `theme-color` meta to white paper.
 */
export function applyDisplayPrefsToDocument(
  prefs: DisplayAccessibilityPrefs,
  doc: Document = document
): DisplayAccessibilityPrefs {
  const normalized = normalizeDisplayPrefs(prefs);
  const root = doc.documentElement;
  root.style.setProperty('--app-text-scale', String(TEXT_SCALE_MULTIPLIERS[normalized.textScale]));
  root.dataset.contrast = normalized.barnSunlight ? 'sunlight' : 'default';
  root.dataset.calm = normalized.calmInterface ? 'on' : 'off';

  if (normalized.barnSunlight && doc.head) {
    const meta = doc.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', BARN_SUNLIGHT_TOKENS.canvas);
    }
  }
  return normalized;
}

/**
 * Re-reads the latest stored prefs, merges a partial patch, persists, applies to the DOM,
 * and notifies same-tab listeners.
 */
export function updateDisplayPrefs(
  patch: Partial<DisplayAccessibilityPrefs>
): DisplayAccessibilityPrefs {
  const current = readDisplayPrefs();
  const next = writeDisplayPrefs({
    textScale: patch.textScale ?? current.textScale,
    barnSunlight: patch.barnSunlight ?? current.barnSunlight,
    calmInterface: patch.calmInterface ?? current.calmInterface,
  });
  if (typeof document !== 'undefined') {
    applyDisplayPrefsToDocument(next, document);
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(DISPLAY_PREFS_CHANGE_EVENT, { detail: next }));
    } catch {
      // Ignore environments without CustomEvent support.
    }
  }
  return next;
}
