/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Writes the herd out as a spreadsheet that a person can read.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure TypeScript Human-Readable CSV Export Utility (`src/domain/csvExport.ts`).
 *
 * CROSS-PLATFORM MIGRATION GUARDRAIL:
 * 100% pure TypeScript with ZERO browser DOM (`window`, `document`) dependencies
 * and zero external dependencies so it runs 100% offline in browser PWAs and React Native.
 *
 * Features:
 * - Resolves internal `sireId` / `damId` references into human-readable parent names + ear numbers/tattoos
 *   instead of dumping raw UUIDs.
 * - Prepends a UTF-8 BOM (`\uFEFF`) so Excel, Google Sheets, and LibreOffice render special characters cleanly.
 * - Applies RFC-4180 quoting/escaping for commas, quotes, and CR/LF line breaks inside text fields.
 */

import {
  analyzeAnimalCarrierLineage,
  formatClearedProofBadge,
  getAnimalCarrierDisclosures,
} from './carrierGenetics';
import { formatGenotypeArray } from './geneticsEngine';
import { buildSpeciesHerdMap } from './pedigreeCalculator';
import { formatGrandChampionNumber } from './grandChampionLabel';
import {
  CUSTOM_FIELD_CSV_PREFIX,
  customFieldCsvColumnName,
  formatCustomFieldValue,
  type CustomFieldDefinition,
} from './customSpeciesFields';
import { slugifySegment } from '@engine/primitives/sanitization';
import { CSV_UTF8_BOM, escapeCsvCell } from '@engine/codecs/textFormats';
import {
  Animal,
  AnimalPhoto,
  BreedingRecord,
  WorkspaceSettings,
  formatCurrencyCents,
  formatSexForSpecies,
  formatWeight,
  isAnimalArchived,
  isSameSpecies,
  normalizeCurrencyCode,
  normalizeOwnershipType,
  resolveSpeciesProfile,
  resolveSpeciesWeightUnit,
  SpeciesProfile,
  WorkspaceTask,
  todayDateIso,
} from './models';

/** UTF-8 Byte Order Mark so Excel / LibreOffice / Sheets decode UTF-8 characters properly. */
export const UTF8_BOM = CSV_UTF8_BOM;

export { escapeCsvCell };

/**
 * Formats an internal parent reference (`sireId` or `damId`) into a readable display string
 * containing the parent's name and tattoo/ear tag instead of a raw UUID.
 */
export function formatParentReferenceForCsv(
  parent: Animal | undefined,
  rawParentId: string
): string {
  if (parent) {
    const name = (parent.name || '').trim();
    const tattoo = (parent.tattoo || '').trim();
    if (name && tattoo) return `${name} (${tattoo})`;
    return name || tattoo || '';
  }
  if ((rawParentId || '').trim()) {
    return 'Unknown / Unlinked';
  }
  return '';
}

/**
 * Builds a clean, dated CSV download filename using the workspace/app name
 * (e.g. `pedigree-export-2026-11-16.csv` or `copper-creek-export-2026-11-16.csv`).
 */
export function buildCleanCsvExportFileName(
  workspaceName: string | undefined,
  filterSpecies?: string,
  dateSlug?: string
): string {
  const trimmed = (workspaceName || '').trim();
  const isDefault = !trimmed || trimmed.toLowerCase() === 'my workspace';
  const prefix = isDefault ? 'pedigree' : slugifySegment(trimmed, 'pedigree');
  const stamp = dateSlug || todayDateIso();
  if (filterSpecies && filterSpecies.trim()) {
    const spSlug = slugifySegment(filterSpecies, 'species');
    return `${prefix}-${spSlug}-export-${stamp}.csv`;
  }
  return `${prefix}-export-${stamp}.csv`;
}

/**
 * The herd roster's columns, in the order the export writes them. Exported so the importer's
 * round-trip check reads this one list: a new export column with no importer or stated rebuild
 * reason must fail that check (CSV-ROUNDTRIP-1).
 */
export const HERD_ROSTER_CSV_HEADERS = [
  'Species',
  'Tattoo_ID',
  'Name',
  'Breed',
  'Variety',
  'Sex',
  'Birth_Date',
  'Status',
  'Archived',
  'Sire',
  'Sire_Tattoo_ID',
  'Dam',
  'Dam_Tattoo_ID',
  'Weight',
  'Weight_Grams',
  'Genotype',
  'Rufus_Intensity',
  'Confirmed_Carrier_Of',
  'Suspected_Carrier_Of',
  'Cleared_Carrier_Of',
  'Lineage_Potential_Carriers',
  'Registration_No',
  'Grand_Champion_No',
  'Show_Legs',
  'Cage_Location',
  'Breeder',
  'Owner',
  'Photo_Count',
  'Primary_Photo_File',
  'Needs_Attention',
  'Notes',
  'Updated_At_UTC',
  'Ownership',
  'Culled',
  'Cull_Date',
  'Cull_Reason',
  'Sold_Date',
  'Sale_Price',
  'Buyer',
  'Deceased_Date',
  'Death_Cause',
] as const;

function isCustomFieldCsvHeader(header: string): boolean {
  return (
    header.startsWith(CUSTOM_FIELD_CSV_PREFIX) &&
    header.length > CUSTOM_FIELD_CSV_PREFIX.length
  );
}

/**
 * True when the header row is the app's own herd-roster export, in any column order (including
 * optional `custom:<id>` species custom-field columns).
 * Used only by the preview UI to recognize its own file; column matching still uses the mapper.
 */
export function isHerdRosterCsvHeaders(headers: readonly string[]): boolean {
  if (headers.length < HERD_ROSTER_CSV_HEADERS.length) return false;
  const expected = new Set<string>(HERD_ROSTER_CSV_HEADERS);
  const seen = new Set(headers);
  if (seen.size !== headers.length) return false;
  for (const required of expected) {
    if (!seen.has(required)) return false;
  }
  for (const header of seen) {
    if (!expected.has(header) && !isCustomFieldCsvHeader(header)) return false;
  }
  return true;
}

/**
 * True when raw CSV text has the app's own herd-roster header row (with optional UTF-8 BOM and
 * trailing `custom:<id>` columns), so the 2A native roster door can refuse another product's
 * spreadsheet before it opens the 2B mapping review.
 */
export function isHerdRosterCsvText(rawText: string): boolean {
  const firstLine = rawText.replace(/^\uFEFF/, '').split('\n')[0].replace(/\r$/, '').trim();
  const cols = firstLine.split(',');
  if (cols.length < HERD_ROSTER_CSV_HEADERS.length) return false;
  for (let i = 0; i < HERD_ROSTER_CSV_HEADERS.length; i += 1) {
    if (cols[i] !== HERD_ROSTER_CSV_HEADERS[i]) return false;
  }
  const extraSeen = new Set<string>();
  for (let i = HERD_ROSTER_CSV_HEADERS.length; i < cols.length; i += 1) {
    const col = cols[i];
    if (!isCustomFieldCsvHeader(col) || extraSeen.has(col)) return false;
    extraSeen.add(col);
  }
  return true;
}

/**
 * Generates an RFC-4180 UTF-8 BOM CSV spreadsheet of animal records (optionally filtered to a species),
 * resolving internal `sireId` / `damId` references into human-readable names and tattoos/ear numbers.
 */
export function exportAnimalsCsv(
  animals: Animal[],
  speciesProfiles: SpeciesProfile[],
  settings: WorkspaceSettings,
  filterSpecies?: string,
  animalPhotos: AnimalPhoto[] = []
): string {
  const animalById = new Map<string, Animal>();
  for (const a of animals) {
    if (a.id) {
      animalById.set(a.id, a);
    }
  }

  const scoped = filterSpecies
    ? animals.filter((a) => isSameSpecies(a.species, filterSpecies))
    : animals;

  const rows = [...scoped].sort((a, b) => {
    const spCmp = (a.species || '').localeCompare(b.species || '');
    if (spCmp !== 0) return spCmp;
    const archDiff = (isAnimalArchived(a) ? 1 : 0) - (isAnimalArchived(b) ? 1 : 0);
    if (archDiff !== 0) return archDiff;
    const nameCmp = (a.name || '').localeCompare(b.name || '');
    if (nameCmp !== 0) return nameCmp;
    return (a.tattoo || '').localeCompare(b.tattoo || '');
  });

  const photosByAnimal = new Map<string, AnimalPhoto[]>();
  for (const p of animalPhotos) {
    const arr = photosByAnimal.get(p.animalId) || [];
    arr.push(p);
    photosByAnimal.set(p.animalId, arr);
  }

  // Collect custom field definitions for the exported species; 0-field species emit zero extra columns.
  const customFieldDefs: CustomFieldDefinition[] = [];
  const seenCustomFieldIds = new Set<string>();
  const profilesForCustomColumns = filterSpecies
    ? speciesProfiles.filter((sp) => isSameSpecies(sp.name, filterSpecies))
    : speciesProfiles;
  for (const sp of profilesForCustomColumns) {
    for (const def of sp.customFields ?? []) {
      if (!def.id || seenCustomFieldIds.has(def.id)) continue;
      seenCustomFieldIds.add(def.id);
      customFieldDefs.push(def);
    }
  }

  const headers = [
    ...HERD_ROSTER_CSV_HEADERS,
    ...customFieldDefs.map((def) => customFieldCsvColumnName(def.id)),
  ];

  const herdMapsBySpecies = new Map<string, Map<string, Animal>>();
  const getHerdMap = (speciesName: string): Map<string, Animal> => {
    const key = (speciesName || '').trim().toLowerCase();
    let map = herdMapsBySpecies.get(key);
    if (!map) {
      map = buildSpeciesHerdMap(animals, speciesName);
      herdMapsBySpecies.set(key, map);
    }
    return map;
  };

  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const a of rows) {
    const sp = resolveSpeciesProfile(a.species, speciesProfiles);
    const aPhotos = photosByAnimal.get(a.id) || [];
    const primaryPhoto = aPhotos.find((p) => p.isPrimary) || aPhotos[0];
    const sire = a.sireId ? animalById.get(a.sireId) : undefined;
    const dam = a.damId ? animalById.get(a.damId) : undefined;

    const carriers = getAnimalCarrierDisclosures(a);
    const lineage = analyzeAnimalCarrierLineage(a, getHerdMap(a.species));
    const clearedText = [
      ...carriers.cleared.map((c) => `${c.trait} (${formatClearedProofBadge(c)})`),
      ...lineage.genotypeCleared.map((g) => `${g.trait} (${g.pair})`),
    ].join('; ');
    const lineageText = lineage.lineagePotential
      .map((l) => `${l.trait} (${l.viaBranches.join('/')})`)
      .join('; ');

    const cells = [
      a.species,
      a.tattoo,
      a.name,
      a.breed,
      a.variety,
      formatSexForSpecies(a.sex, sp),
      a.birthDateIso,
      a.status,
      isAnimalArchived(a) ? 'Yes' : 'No',
      formatParentReferenceForCsv(sire, a.sireId),
      sire?.tattoo || '',
      formatParentReferenceForCsv(dam, a.damId),
      dam?.tattoo || '',
      formatWeight(a.weightGrams, resolveSpeciesWeightUnit(sp, settings)),
      a.weightGrams,
      a.genotypeRaw || formatGenotypeArray(a.genotype),
      a.rufusLevel || '',
      carriers.confirmed.join('; '),
      carriers.suspected.join('; '),
      clearedText,
      lineageText,
      a.registrationNumber,
      formatGrandChampionNumber(a.grandChampionNumber),
      a.legsCount,
      a.cageLocation,
      a.breederName,
      a.ownerName,
      aPhotos.length,
      primaryPhoto?.originalFileName || '',
      a.needsAttention ? 'Yes' : 'No',
      a.notes,
      a.updatedAt,
      normalizeOwnershipType(a.ownershipType, 'Owned'),
      a.culled ? 'Yes' : 'No',
      a.cullDateIso || '',
      a.cullReason || '',
      a.soldDateIso || '',
      a.salePriceCents && a.salePriceCents > 0
        ? formatCurrencyCents(a.salePriceCents, normalizeCurrencyCode(settings.currencyCode))
        : '',
      a.buyerName || '',
      a.deceasedDateIso || '',
      a.deathCause || '',
      ...customFieldDefs.map((def) => formatCustomFieldValue(def, a.customFields?.[def.id])),
    ];
    lines.push(cells.map(escapeCsvCell).join(','));
  }

  return `${UTF8_BOM}${lines.join('\r\n')}`;
}

/** The task list's columns, in the order a keeper checks the chores. */
export const TASK_CSV_HEADERS =
  'Species,Title,Category,Priority,Due_Date,Status,Linked_Animal,Linked_Animal_ID,Linked_Breeding_ID,Created_At,Updated_At';

/** One row per chore — open or done — with its due date, link and status. */
export function exportTasksCsv(tasks: WorkspaceTask[], speciesName?: string): string {
  const scopedSpecies = speciesName?.trim();
  const rows = tasks
    .filter((task) => !scopedSpecies || isSameSpecies(task.species, scopedSpecies))
    .slice()
    .sort(
      (a, b) =>
        (a.dueDateIso || '9999-12-31').localeCompare(b.dueDateIso || '9999-12-31') ||
        (a.title || '').localeCompare(b.title || '') ||
        (a.id || '').localeCompare(b.id || '')
    );
  const lines = [TASK_CSV_HEADERS];
  for (const task of rows) {
    const cells: Array<string | number> = [
      task.species,
      task.title || '',
      task.category || '',
      task.priority || 'Normal',
      task.dueDateIso || '',
      task.completed ? 'Completed' : 'Open',
      task.linkedAnimalName || '',
      task.linkedAnimalId || '',
      task.linkedBreedingId || '',
      task.createdAt || '',
      task.updatedAt || '',
    ];
    lines.push(cells.map(escapeCsvCell).join(','));
  }
  return `${UTF8_BOM}${lines.join('\r\n')}`;
}

/** The kindling history's columns, in the order a breeder reads them. */
export const BREEDING_CSV_HEADERS =
  'Species,Sire,Dam,Bred_Date,Due_Date,Kindled_Date,Status,Live_Born,Stillborn,Fostered,Weaned,Notes';

/** One row per pairing, so the litter history leaves the app in a file a breeder can keep. */
export function exportBreedingsCsv(breedings: BreedingRecord[], speciesName?: string): string {
  const scopedSpecies = speciesName?.trim();
  const rows = breedings
    .filter((b) => !scopedSpecies || isSameSpecies(b.species, scopedSpecies))
    .slice()
    .sort(
      (a, b) =>
        (a.bredDateIso || '').localeCompare(b.bredDateIso || '') ||
        (a.damName || '').localeCompare(b.damName || '')
    );
  const lines = [BREEDING_CSV_HEADERS];
  for (const b of rows) {
    const cells: Array<string | number> = [
      b.species,
      b.sireName,
      b.damName,
      b.bredDateIso || '',
      b.expectedDueDateIso || '',
      b.actualBirthDateIso || '',
      b.status,
      b.liveCount,
      b.stillbornCount,
      b.fosteredCount,
      b.weanedCount,
      b.notes || '',
    ];
    lines.push(cells.map(escapeCsvCell).join(','));
  }
  return `${UTF8_BOM}${lines.join('\r\n')}`;
}
