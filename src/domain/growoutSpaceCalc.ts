/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Calculates separate male, female, and unknown-sex growout pen counts
 * so known males and females are never planned in the same pen.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure derived math helper (zero DOM/React imports) for WO-32.
 */

export interface GrowoutSpaceInput {
  maleCount: number;
  femaleCount: number;
  unknownCount: number;
  maxPerPen?: number;
}

export interface GrowoutSpaceLabels {
  malePlural?: string;
  maleSingular?: string;
  femalePlural?: string;
  femaleSingular?: string;
  offspringPlural?: string;
}

export interface GrowoutSpaceResult {
  maleCount: number;
  femaleCount: number;
  unknownCount: number;
  totalCount: number;
  maxPerPen: number;
  malePens: number;
  femalePens: number;
  unknownPens: number;
  totalPens: number;
  summaryText: string;
}

const DEFAULT_MAX_PER_PEN = 4;

const clampInt = (n: number): number => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

export function sanitizeMaxPerPen(raw: number | undefined): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 1
    ? Math.floor(raw)
    : DEFAULT_MAX_PER_PEN;
}

/**
 * Counts sexes from offspring draft rows, bucketing any unexpected value into `unknownCount`.
 */
export function countOffspringDraftSexes(
  drafts: ReadonlyArray<{ sex?: string } | null | undefined>
): { maleCount: number; femaleCount: number; unknownCount: number } {
  let maleCount = 0;
  let femaleCount = 0;
  let unknownCount = 0;
  for (const row of drafts) {
    if (row?.sex === 'Male') maleCount += 1;
    else if (row?.sex === 'Female') femaleCount += 1;
    else unknownCount += 1;
  }
  return { maleCount, femaleCount, unknownCount };
}

export function calculateSplitSexGrowout(
  input: GrowoutSpaceInput,
  labels?: GrowoutSpaceLabels
): GrowoutSpaceResult {
  const maleCount = clampInt(input.maleCount);
  const femaleCount = clampInt(input.femaleCount);
  const unknownCount = clampInt(input.unknownCount);
  const totalCount = maleCount + femaleCount + unknownCount;
  const maxPerPen = sanitizeMaxPerPen(input.maxPerPen);

  const malePens = Math.ceil(maleCount / maxPerPen);
  const femalePens = Math.ceil(femaleCount / maxPerPen);
  const unknownPens = Math.ceil(unknownCount / maxPerPen);
  const totalPens = malePens + femalePens + unknownPens;

  const offspringWord = (labels?.offspringPlural?.trim() || 'offspring').toLowerCase();
  const maleWord = (
    maleCount === 1
      ? labels?.maleSingular?.trim() || 'male'
      : labels?.malePlural?.trim() || 'males'
  ).toLowerCase();
  const femaleWord = (
    femaleCount === 1
      ? labels?.femaleSingular?.trim() || 'female'
      : labels?.femalePlural?.trim() || 'females'
  ).toLowerCase();

  let summaryText: string;
  if (totalCount === 0) {
    summaryText = `0 ${offspringWord} — 0 growout pens needed.`;
  } else {
    const countParts: string[] = [];
    if (maleCount > 0) countParts.push(`${maleCount} ${maleWord}`);
    if (femaleCount > 0) countParts.push(`${femaleCount} ${femaleWord}`);
    if (unknownCount > 0) countParts.push(`${unknownCount} unknown sex`);

    const penParts: string[] = [];
    if (malePens > 0) penParts.push(`${malePens}M`);
    if (femalePens > 0) penParts.push(`${femalePens}F`);
    if (unknownPens > 0) penParts.push(`${unknownPens}U`);

    summaryText = `${countParts.join(', ')} → ${totalPens} ${totalPens === 1 ? 'pen' : 'pens'} (${penParts.join(' + ')}, max ${maxPerPen}/pen)`;
  }

  return {
    maleCount,
    femaleCount,
    unknownCount,
    totalCount,
    maxPerPen,
    malePens,
    femalePens,
    unknownPens,
    totalPens,
    summaryText,
  };
}
