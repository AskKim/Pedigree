/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Ready-made plain-text templates for each species memo pad,
 * plus the helper that pins a short safe preview to that species' dashboard.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure TypeScript Memo Templates & Dashboard Pin Helpers (`src/domain/memoTemplates.ts`).
 * Reuses `sanitizeSpeciesMemo` and `MAX_SPECIES_MEMO_CHARS` from `speciesMemo.ts`.
 * Zero DOM/React imports; `localStorage` is accessed only via an optional guarded adapter.
 */

import { MAX_SPECIES_MEMO_CHARS, sanitizeSpeciesMemo } from './speciesMemo';

export type MemoTemplateId =
  | 'feed-ratio'
  | 'vet-contacts'
  | 'show-numbers'
  | 'barn-checklist';

export interface MemoTemplate {
  id: MemoTemplateId;
  label: string;
  body: string;
}

export const MEMO_PIN_STORAGE_PREFIX = 'pedigree.memoPinToDashboard.v1.';

export const MEMO_STARTER_TEMPLATES: readonly MemoTemplate[] = [
  {
    id: 'feed-ratio',
    label: 'Feed Mixing Ratio',
    body: [
      '## Feed Mixing Ratio',
      '- Pellets: __ lbs / scoops',
      '- Hay / forage: __ lbs / flakes',
      '- Supplement: __ oz per batch',
      '- Batch notes: __',
    ].join('\n'),
  },
  {
    id: 'vet-contacts',
    label: 'Emergency Vet Contacts',
    body: [
      '## Emergency Vet Contacts',
      '- Primary vet: __ (Phone: __)',
      '- After-hours clinic: __ (Phone: __)',
      '- Address / directions: __',
      '- Account or farm ID: __',
    ].join('\n'),
  },
  {
    id: 'show-numbers',
    label: 'Show Check-In Numbers',
    body: [
      '## Show Check-In Numbers',
      '- Show name & date: __',
      '- Exhibitor / entry #: __',
      '- Coop / pen numbers: __',
      '- Judge / check-in table time: __',
    ].join('\n'),
  },
  {
    id: 'barn-checklist',
    label: 'Barn Checklist',
    body: [
      '## Barn Checklist',
      '- [ ] Check fresh water & clean bottles/bowls',
      '- [ ] Feed morning & evening rations',
      '- [ ] Check nest boxes / pens for new arrivals',
      '- [ ] Spot-clean trays & restock bedding',
      '- [ ] Note any health concerns in Care Journal',
    ].join('\n'),
  },
];

export interface MemoPinStorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getDefaultStorage(): MemoPinStorageAdapter | null {
  try {
    const ls = (globalThis as { localStorage?: MemoPinStorageAdapter }).localStorage;
    return ls && typeof ls.getItem === 'function' && typeof ls.setItem === 'function' ? ls : null;
  } catch {
    return null;
  }
}

export function normalizeMemoPinSpeciesKey(speciesKey: string): string {
  return String(speciesKey || '').trim().toLowerCase();
}

export function getMemoPinStorageKey(speciesKey: string): string {
  return `${MEMO_PIN_STORAGE_PREFIX}${normalizeMemoPinSpeciesKey(speciesKey)}`;
}

export function loadMemoPinPreference(
  speciesKey: string,
  storage?: MemoPinStorageAdapter | null
): boolean {
  const key = normalizeMemoPinSpeciesKey(speciesKey);
  if (!key) return false;
  const adapter = storage === undefined ? getDefaultStorage() : storage;
  if (!adapter) return false;
  try {
    return adapter.getItem(getMemoPinStorageKey(key)) === 'true';
  } catch {
    return false;
  }
}

export function saveMemoPinPreference(
  speciesKey: string,
  pinned: boolean,
  storage?: MemoPinStorageAdapter | null
): boolean {
  const key = normalizeMemoPinSpeciesKey(speciesKey);
  if (!key) return false;
  const adapter = storage === undefined ? getDefaultStorage() : storage;
  if (!adapter) return false;
  try {
    adapter.setItem(getMemoPinStorageKey(key), pinned ? 'true' : 'false');
    return true;
  } catch {
    return false;
  }
}

/**
 * Truncates `text` to `maxChars` without slicing inside a UTF-16 surrogate pair.
 */
function sliceAtSurrogateSafeBoundary(text: string, maxChars: number): string {
  if (maxChars <= 0) return '';
  if (text.length <= maxChars) return text;
  let cut = maxChars;
  const lastCode = text.charCodeAt(cut - 1);
  if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
    cut -= 1;
  }
  return text.slice(0, cut);
}

/**
 * Appends `templateBody` below a blank line without ever overwriting or shortening existing text.
 * If `maxChars` is exceeded, only the inserted template is truncated and `truncated: true` is returned.
 */
export function appendMemoTemplate(
  currentText: string,
  templateBody: string,
  maxChars: number = MAX_SPECIES_MEMO_CHARS
): { nextText: string; truncated: boolean } {
  const safeMax = Number.isFinite(maxChars) ? Math.max(0, Math.floor(maxChars)) : MAX_SPECIES_MEMO_CHARS;
  const existingRaw = typeof currentText === 'string' ? currentText : '';
  const cleanExisting = sanitizeSpeciesMemo(existingRaw, Math.max(safeMax, existingRaw.length));
  const cleanTemplate = sanitizeSpeciesMemo(templateBody, safeMax + 100);

  if (!cleanTemplate.trim()) {
    return { nextText: cleanExisting, truncated: false };
  }

  const hasExistingContent = cleanExisting.trim().length > 0;
  if (!hasExistingContent) {
    const fitted = sliceAtSurrogateSafeBoundary(cleanTemplate, safeMax);
    return {
      nextText: fitted,
      truncated: fitted.length < cleanTemplate.length,
    };
  }

  const separator = cleanExisting.endsWith('\n\n')
    ? ''
    : cleanExisting.endsWith('\n')
      ? '\n'
      : '\n\n';
  const remaining = safeMax - cleanExisting.length - separator.length;

  if (remaining <= 0) {
    return {
      nextText: cleanExisting,
      truncated: true,
    };
  }

  const fittedTemplate = sliceAtSurrogateSafeBoundary(cleanTemplate, remaining);
  const nextText = cleanExisting + separator + fittedTemplate;
  return {
    nextText,
    truncated: fittedTemplate.length < cleanTemplate.length,
  };
}

/**
 * Builds a bounded plain-text excerpt for the Dashboard pinned memo card.
 * Returns `""` when the memo is empty or whitespace-only so the card hides cleanly.
 */
export function buildPinnedMemoExcerpt(
  rawText: string,
  maxLines: number = 5,
  maxChars: number = 320
): string {
  const safeMaxLines = Number.isFinite(maxLines) ? Math.max(1, Math.floor(maxLines)) : 5;
  const safeMaxChars = Number.isFinite(maxChars) ? Math.max(1, Math.floor(maxChars)) : 320;
  const clean = sanitizeSpeciesMemo(rawText);
  if (!clean.trim()) return '';

  const lines = clean.split('\n');
  let start = 0;
  while (start < lines.length && lines[start].trim() === '') start++;
  let end = lines.length - 1;
  while (end >= start && lines[end].trim() === '') end--;
  if (start > end) return '';

  const trimmedLines = lines.slice(start, end + 1);
  const wasLineTruncated = trimmedLines.length > safeMaxLines;
  const joined = trimmedLines.slice(0, safeMaxLines).join('\n');

  if (joined.length > safeMaxChars) {
    const budget = Math.max(1, safeMaxChars - 1);
    return `${sliceAtSurrogateSafeBoundary(joined, budget).trimEnd()}…`;
  }
  if (wasLineTruncated) {
    if (joined.length + 1 <= safeMaxChars) {
      return `${joined.trimEnd()}…`;
    }
    const budget = Math.max(1, safeMaxChars - 1);
    return `${sliceAtSurrogateSafeBoundary(joined, budget).trimEnd()}…`;
  }
  return joined;
}
