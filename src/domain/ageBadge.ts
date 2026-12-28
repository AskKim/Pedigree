/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Turns a birth date into a short, readable age badge (days, weeks, or years
 * and months) plus a full spoken description for screen readers.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure UTC-normalized calendar formatter (`src/domain/ageBadge.ts`, zero DOM/React imports).
 * Rejects malformed, impossible, and future birth dates (`null`). Stage hints are computed only
 * when explicit species thresholds are supplied; no species defaults are assumed.
 */

/** Optional life-stage hint computed strictly from caller-provided species thresholds. */
export type AgeStageHint = 'nestbox' | 'junior' | 'adult' | 'senior';

/** Displayable age badge with both compact visual text and spoken screen-reader label. */
export interface BreederAgeBadge {
  shortLabel: string;
  spokenLabel: string;
  stageHint?: AgeStageHint;
}

/** Optional species-specific age thresholds for stage-hint classification. */
export interface AgeStageThresholds {
  nestboxMaxDays?: number;
  juniorMaxDays?: number;
  seniorMinYears?: number;
}

/** Optional formatting settings for `formatBreederAgeBadge`. */
export interface BreederAgeBadgeOptions {
  estimated?: boolean;
  speciesThresholds?: AgeStageThresholds;
}

interface ParsedYmd {
  y: number;
  m: number;
  d: number;
  utcMs: number;
}

const YMD_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

function parseValidYmd(iso: string | undefined | null): ParsedYmd | null {
  if (typeof iso !== 'string') return null;
  const trimmed = iso.trim();
  const match = YMD_PATTERN.exec(trimmed);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const utcMs = Date.UTC(y, m - 1, d);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  return { y, m, d, utcMs };
}

function computeCalendarYearsMonths(dob: ParsedYmd, ref: ParsedYmd): { years: number; months: number } {
  let years = ref.y - dob.y;
  let months = ref.m - dob.m;
  if (ref.d < dob.d) {
    months -= 1;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return { years, months };
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function resolveStageHint(
  days: number,
  years: number,
  thresholds: AgeStageThresholds | undefined
): AgeStageHint | undefined {
  if (!thresholds) return undefined;
  const hasNestbox = isNonNegativeFinite(thresholds.nestboxMaxDays);
  const hasJunior = isNonNegativeFinite(thresholds.juniorMaxDays);
  const hasSenior =
    typeof thresholds.seniorMinYears === 'number' &&
    Number.isFinite(thresholds.seniorMinYears) &&
    thresholds.seniorMinYears > 0;

  if (hasNestbox && days <= thresholds.nestboxMaxDays!) return 'nestbox';
  if (hasJunior && days <= thresholds.juniorMaxDays!) return 'junior';
  if (hasSenior && years >= thresholds.seniorMinYears!) return 'senior';
  if (hasJunior) return 'adult';
  return undefined;
}

/**
 * Formats a breeder-friendly age badge using UTC-normalized calendar math.
 * Returns `null` for missing, malformed, impossible, or future birth dates.
 */
export function formatBreederAgeBadge(
  dobIso: string | undefined | null,
  referenceIso: string,
  opts?: BreederAgeBadgeOptions
): BreederAgeBadge | null {
  const dob = parseValidYmd(dobIso);
  const ref = parseValidYmd(referenceIso);
  if (!dob || !ref) return null;
  if (dob.utcMs > ref.utcMs) return null;

  const days = Math.round((ref.utcMs - dob.utcMs) / MS_PER_DAY);
  const { years, months } = computeCalendarYearsMonths(dob, ref);
  const shortPrefix = opts?.estimated ? '~' : '';
  const spokenPrefix = opts?.estimated ? 'about ' : '';

  let shortLabel: string;
  let spokenLabel: string;

  if (days <= 27) {
    shortLabel = `${shortPrefix}${days}d`;
    spokenLabel = `${spokenPrefix}${days} ${days === 1 ? 'day' : 'days'} old`;
  } else if (days <= 182) {
    const weeks = Math.floor(days / 7);
    shortLabel = `${shortPrefix}${weeks}w`;
    spokenLabel = `${spokenPrefix}${weeks} ${weeks === 1 ? 'week' : 'weeks'} old`;
  } else if (years === 0) {
    shortLabel = `${shortPrefix}${months}m`;
    spokenLabel = `${spokenPrefix}${months} ${months === 1 ? 'month' : 'months'} old`;
  } else if (months === 0) {
    shortLabel = `${shortPrefix}${years}y`;
    spokenLabel = `${spokenPrefix}${years} ${years === 1 ? 'year' : 'years'} old`;
  } else {
    shortLabel = `${shortPrefix}${years}y ${months}m`;
    const yearPart = `${years} ${years === 1 ? 'year' : 'years'}`;
    const monthPart = `${months} ${months === 1 ? 'month' : 'months'}`;
    spokenLabel = `${spokenPrefix}${yearPart} ${monthPart} old`;
  }

  const stageHint = resolveStageHint(days, years, opts?.speciesThresholds);
  if (stageHint) {
    return { shortLabel, spokenLabel, stageHint };
  }
  return { shortLabel, spokenLabel };
}

/** Minimal animal shape needed to resolve a live or deceased-frozen age badge. */
export interface AgeBadgeAnimalLike {
  birthDateIso?: string | null;
  status?: string;
  deceasedDateIso?: string | null;
  deletedAtIso?: string | null;
}

/**
 * Resolves an age badge for an animal record. Deleted tombstones return `null`;
 * deceased animals freeze at `deceasedDateIso` (or return `null` if unknown).
 */
export function resolveAnimalAgeBadge(
  animal: AgeBadgeAnimalLike,
  todayIso: string,
  opts?: BreederAgeBadgeOptions
): BreederAgeBadge | null {
  if (animal.deletedAtIso) return null;
  if (animal.status === 'Deceased') {
    if (!animal.deceasedDateIso) return null;
    return formatBreederAgeBadge(animal.birthDateIso, animal.deceasedDateIso, opts);
  }
  return formatBreederAgeBadge(animal.birthDateIso, todayIso, opts);
}
