/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Summarizes confirmed litters, survival rate, weaning stats, and days since
 * the last litter for a dam or sire profile card.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * WO-35. Pure domain aggregator (zero DOM/React imports). Calendar math goes through
 * `parseIsoUtcMs` (`Date.UTC` round-trip validated) so invalid or future dates never drift or lie.
 */

import type { BreedingRecord } from './models';
import { parseIsoUtcMs } from './models';

export interface ParentProductionScorecard {
  litterCount: number;
  totalLiveBorn: number;
  totalStillborn: number;
  totalWeaned: number;
  survivalPercent: number | null;
  avgWeanCount: number | null;
  bestLitterWeaned: number;
  lastLitterDateIso: string | null;
  daysSinceLastLitter: number | null;
}

const MS_PER_DAY = 86_400_000;

function safeNonNegativeInt(raw: number | undefined | null): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return 0;
  return Math.floor(raw);
}

function isConfirmedLitter(record: BreedingRecord): boolean {
  if (record.status === 'Missed') return false;
  if (record.status === 'Born' || record.status === 'Weaned') return true;
  return parseIsoUtcMs((record.actualBirthDateIso ?? '').trim()) !== null;
}

/**
 * Computes a read-only production summary for one parent in a single role (`dam` or `sire`).
 * Excludes `'Planned'`, `'Bred'`, `'Palpated Positive'`, and `'Missed'` pairings with no birth.
 */
export function computeParentScorecard(
  animalId: string,
  role: 'dam' | 'sire',
  breedings: ReadonlyArray<BreedingRecord>,
  todayIso: string
): ParentProductionScorecard {
  const empty: ParentProductionScorecard = {
    litterCount: 0,
    totalLiveBorn: 0,
    totalStillborn: 0,
    totalWeaned: 0,
    survivalPercent: null,
    avgWeanCount: null,
    bestLitterWeaned: 0,
    lastLitterDateIso: null,
    daysSinceLastLitter: null,
  };
  if (!animalId) return empty;

  let litterCount = 0;
  let totalLiveBorn = 0;
  let totalStillborn = 0;
  let totalWeaned = 0;
  let weanedLitterCount = 0;
  let weanedSumForAvg = 0;
  let bestLitterWeaned = 0;
  let newestUtc: number | null = null;
  let lastLitterDateIso: string | null = null;

  for (const record of breedings) {
    const matchesRole = (role === 'dam' ? record.damId : record.sireId) === animalId;
    if (!matchesRole || !isConfirmedLitter(record)) continue;

    litterCount += 1;
    const live = safeNonNegativeInt(record.liveCount);
    const stillborn = safeNonNegativeInt(record.stillbornCount);
    const weaned = safeNonNegativeInt(record.weanedCount);

    totalLiveBorn += live;
    totalStillborn += stillborn;
    totalWeaned += weaned;
    if (weaned > bestLitterWeaned) {
      bestLitterWeaned = weaned;
    }
    if (record.status === 'Weaned' || weaned > 0) {
      weanedLitterCount += 1;
      weanedSumForAvg += weaned;
    }

    const birthIso = (record.actualBirthDateIso ?? '').trim();
    const birthUtc = parseIsoUtcMs(birthIso);
    if (birthUtc !== null && (newestUtc === null || birthUtc > newestUtc)) {
      newestUtc = birthUtc;
      lastLitterDateIso = birthIso;
    }
  }

  if (litterCount === 0) return empty;

  const survivalPercent =
    totalLiveBorn > 0 ? Math.round((totalWeaned / totalLiveBorn) * 1000) / 10 : null;
  const avgWeanCount =
    weanedLitterCount > 0 ? Math.round((weanedSumForAvg / weanedLitterCount) * 10) / 10 : null;

  const todayUtc = parseIsoUtcMs(todayIso);
  let daysSinceLastLitter: number | null = null;
  if (newestUtc !== null && todayUtc !== null && newestUtc <= todayUtc) {
    daysSinceLastLitter = Math.round((todayUtc - newestUtc) / MS_PER_DAY);
  }

  return {
    litterCount,
    totalLiveBorn,
    totalStillborn,
    totalWeaned,
    survivalPercent,
    avgWeanCount,
    bestLitterWeaned,
    lastLitterDateIso,
    daysSinceLastLitter,
  };
}
