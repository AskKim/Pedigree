/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Builds a clean next-littermate form draft that keeps shared litter fields
 * (species, breed, variety, birth date, sire, dam, cage, breeder) and clears unique identity fields.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure allowlist-only helper (zero DOM/React imports) for WO-33. Never spreads `...saved` so
 * unique fields like `id`, `photos`, `importBatchId`, `earTag`, or `grandChampionNumber` can
 * never leak into the next record.
 */

export interface LittermateDraftSource {
  species?: string;
  breed?: string;
  variety?: string;
  birthDateIso?: string;
  sireId?: string;
  damId?: string;
  cageLocation?: string;
  breederName?: string;
}

export interface LittermateDraftFields {
  species: string;
  breed: string;
  variety: string;
  birthDateIso: string;
  sireId: string;
  damId: string;
  cageLocation: string;
  breederName: string;
  name: '';
  tattoo: '';
  registrationNumber: '';
  sex: 'Unknown' | '';
  notes: '';
}

const cleanString = (value: unknown): string => (typeof value === 'string' ? value : '');

export function buildLittermateDraft(saved: LittermateDraftSource): LittermateDraftFields {
  return {
    species: cleanString(saved.species),
    breed: cleanString(saved.breed),
    variety: cleanString(saved.variety),
    birthDateIso: cleanString(saved.birthDateIso),
    sireId: cleanString(saved.sireId),
    damId: cleanString(saved.damId),
    cageLocation: cleanString(saved.cageLocation),
    breederName: cleanString(saved.breederName),
    name: '',
    tattoo: '',
    registrationNumber: '',
    sex: 'Unknown',
    notes: '',
  };
}
