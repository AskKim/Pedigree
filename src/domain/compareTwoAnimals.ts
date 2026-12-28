/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Builds the side-by-side comparison rows for two selected animals so keepers
 * can compare holdbacks cleanly without editing either record.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * WO-38. Pure row builder (zero DOM/React imports). Truncates notes safely by Unicode codepoint
 * and marks differences case-insensitively with `'—'` for missing/blank values.
 */

import type { Animal } from './models';

export const COMPARE_NOTES_MAX_CODEPOINTS = 120;

export interface AnimalComparisonRow {
  label: string;
  left: string;
  right: string;
  isDifferent: boolean;
}

export interface CompareTwoAnimalsOptions {
  ageA?: string;
  ageB?: string;
  weightA?: string;
  weightB?: string;
  sireNameA?: string;
  sireNameB?: string;
  damNameA?: string;
  damNameB?: string;
  pedigreeA?: string;
  pedigreeB?: string;
  photosA?: number;
  photosB?: number;
}

function val(raw?: string | number | null): string {
  const s = raw == null ? '' : String(raw).trim();
  return s || '—';
}

function normalizeNotes(raw?: string | null): string {
  return (raw ?? '').trim().replace(/\s+/g, ' ');
}

function truncateNotes(clean: string): string {
  if (!clean) return '—';
  const points = Array.from(clean);
  if (points.length <= COMPARE_NOTES_MAX_CODEPOINTS) return clean;
  return `${points.slice(0, COMPARE_NOTES_MAX_CODEPOINTS).join('').trimEnd()}…`;
}

function sanitizePhotoCount(raw?: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
}

function makeRow(label: string, leftRaw: string | number | null | undefined, rightRaw: string | number | null | undefined): AnimalComparisonRow {
  const left = val(leftRaw);
  const right = val(rightRaw);
  return {
    label,
    left,
    right,
    isDifferent: left.toLowerCase() !== right.toLowerCase(),
  };
}

/**
 * Returns the fixed-order comparison rows for two animals (read-only).
 * Never includes fields from disabled modules.
 */
export function buildAnimalComparisonRows(
  a: Animal,
  b: Animal,
  opts: CompareTwoAnimalsOptions = {}
): AnimalComparisonRow[] {
  const notesA = normalizeNotes(a.notes);
  const notesB = normalizeNotes(b.notes);
  return [
    makeRow('Sex', a.sex, b.sex),
    makeRow('Breed', a.breed, b.breed),
    makeRow('Variety', a.variety, b.variety),
    makeRow('Tattoo / Ear #', a.tattoo, b.tattoo),
    makeRow('Age', opts.ageA, opts.ageB),
    makeRow('Latest Weight', opts.weightA, opts.weightB),
    makeRow('Status', a.status, b.status),
    makeRow('Sire', opts.sireNameA, opts.sireNameB),
    makeRow('Dam', opts.damNameA, opts.damNameB),
    makeRow('Pedigree (3G)', opts.pedigreeA, opts.pedigreeB),
    makeRow('Photos', sanitizePhotoCount(opts.photosA), sanitizePhotoCount(opts.photosB)),
    {
      label: 'Notes',
      left: truncateNotes(notesA),
      right: truncateNotes(notesB),
      isDifferent: (notesA || '—').toLowerCase() !== (notesB || '—').toLowerCase(),
    },
  ];
}
