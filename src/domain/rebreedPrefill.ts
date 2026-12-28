/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Checks whether both parents from a past litter are still available to
 * breed again, and lists any helpful heads-ups (archived, sample, already pending, or rest window).
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure helper for WO-17 (Rebreed This Pair shortcut). Zero React/DOM imports.
 * Never auto-saves a breeding or selects an archived, deceased, wrong-species, or wrong-sex parent.
 */
import type { Animal, BreedingRecord, BreedingStatus } from './models';
import {
  collectSampleManagedAnimalIds,
  isAnimalArchived,
  isSameSpecies,
} from './models';

export const OPEN_BREEDING_STATUSES: ReadonlySet<BreedingStatus> = new Set<BreedingStatus>([
  'Planned',
  'Bred',
  'Palpated Positive',
]);

export function canRebreedRow(status: BreedingStatus): boolean {
  return !OPEN_BREEDING_STATUSES.has(status);
}

export interface RebreedPairRequest {
  sireId?: string;
  damId?: string;
  sireName: string;
  damName: string;
}

export interface RebreedPrefillResult {
  sireId: string;
  damId: string;
  warnings: string[];
  hasSampleParent: boolean;
  hasActiveDuplicate: boolean;
  restDaysRemaining: number | null;
  notice: string;
}

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseUtcDayNumber(iso: string): number | null {
  const match = YMD_RE.exec(iso.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return Math.floor(dt.getTime() / 86_400_000);
}

function parentUnavailableReason(
  animal: Animal | undefined,
  activeSpecies: string,
  expectedSex: 'Male' | 'Female'
): string | null {
  if (!animal || animal.deletedAtIso) return 'missing';
  if (!isSameSpecies(animal.species, activeSpecies)) return 'in another species';
  if (animal.status === 'Deceased') return 'deceased';
  if (animal.status === 'Sold') return 'sold';
  if (animal.status === 'Retired') return 'retired';
  if (isAnimalArchived(animal)) return 'archived';
  if (animal.sex !== expectedSex) return `no longer recorded as ${expectedSex.toLowerCase()}`;
  return null;
}

export function evaluateRebreedPrefill(params: {
  request: RebreedPairRequest;
  activeSpecies: string;
  animals: readonly Animal[];
  breedings: readonly BreedingRecord[];
  todayIso: string;
  damRestDays?: number;
}): RebreedPrefillResult {
  const {
    request,
    activeSpecies,
    animals,
    breedings,
    todayIso,
    damRestDays = 30,
  } = params;

  let rawSire: Animal | undefined;
  let rawDam: Animal | undefined;
  if (request.sireId || request.damId) {
    for (const a of animals) {
      if (request.sireId && a.id === request.sireId) rawSire = a;
      if (request.damId && a.id === request.damId) rawDam = a;
      if ((!request.sireId || rawSire) && (!request.damId || rawDam)) break;
    }
  }

  const sireIssue = request.sireId
    ? parentUnavailableReason(rawSire, activeSpecies, 'Male')
    : 'missing';
  const damIssue = request.damId
    ? parentUnavailableReason(rawDam, activeSpecies, 'Female')
    : 'missing';

  const validSire = sireIssue === null ? rawSire : undefined;
  const validDam = damIssue === null ? rawDam : undefined;
  const warnings: string[] = [];

  if (validDam && !validSire) {
    warnings.push(
      `Loaded Dam ${validDam.name}. Previous sire is ${sireIssue} — please pick a current sire.`
    );
  } else if (validSire && !validDam) {
    warnings.push(
      `Loaded Sire ${validSire.name}. Previous dam is ${damIssue} — please pick a current dam.`
    );
  } else if (!validSire && !validDam) {
    warnings.push(
      `Previous sire (${sireIssue}) and dam (${damIssue}) are unavailable — please pick current parents.`
    );
  }

  const sampleManagedIds = collectSampleManagedAnimalIds(animals);
  const hasSampleParent = Boolean(
    (validSire && sampleManagedIds.has(validSire.id)) ||
      (validDam && sampleManagedIds.has(validDam.id))
  );
  if (hasSampleParent) {
    warnings.push('Sample parent selected: any offspring saved will stay marked as sample.');
  }

  const hasActiveDuplicate = Boolean(
    validSire &&
      validDam &&
      breedings.some(
        (b) =>
          OPEN_BREEDING_STATUSES.has(b.status) &&
          b.sireId === validSire.id &&
          b.damId === validDam.id
      )
  );
  if (hasActiveDuplicate && validDam && validSire) {
    warnings.push(
      `${validDam.name} and ${validSire.name} already have an open pairing — review before saving.`
    );
  }

  let restDaysRemaining: number | null = null;
  const todayDay = parseUtcDayNumber(todayIso);
  if (validDam && todayDay !== null && damRestDays > 0) {
    let latestBirthDay: number | null = null;
    for (const b of breedings) {
      if (b.damId !== validDam.id) continue;
      if (b.status === 'Missed' || b.status === 'Planned') continue;
      const dateStr = b.actualBirthDateIso || b.weanedDateIso || '';
      if (!dateStr) continue;
      const dayNum = parseUtcDayNumber(dateStr);
      if (dayNum !== null && dayNum <= todayDay) {
        if (latestBirthDay === null || dayNum > latestBirthDay) {
          latestBirthDay = dayNum;
        }
      }
    }
    if (latestBirthDay !== null) {
      const elapsed = todayDay - latestBirthDay;
      if (elapsed >= 0 && elapsed < damRestDays) {
        restDaysRemaining = damRestDays - elapsed;
        warnings.push(
          `${validDam.name} is inside the ${damRestDays}-day rest window (${restDaysRemaining} day${
            restDaysRemaining === 1 ? '' : 's'
          } remaining).`
        );
      }
    }
  }

  const notice =
    warnings.length > 0
      ? warnings.join(' ')
      : validDam && validSire
      ? `Prefilled ${validDam.name} and ${validSire.name} for ${todayIso}. Review COI and rest days, then tap Save.`
      : 'Pick current parents to log a new pairing.';

  return {
    sireId: validSire?.id ?? '',
    damId: validDam?.id ?? '',
    warnings,
    hasSampleParent,
    hasActiveDuplicate,
    restDaysRemaining,
    notice,
  };
}
