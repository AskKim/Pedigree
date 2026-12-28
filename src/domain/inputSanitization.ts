/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Cleans and checks anything arriving from a file or a form, and refuses oversized or dangerous content.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure TypeScript Input Sanitization, File Size Guardrails & ZIP-Bomb / Injection Defense.
 *
 * CROSS-PLATFORM MIGRATION GUARDRAIL:
 * 100% pure TypeScript + `fflate` Uint8Array helpers with zero browser DOM (`window`, `document`)
 * dependencies so the exact same validation and sanitization layer runs identically in
 * Web PWAs, unit tests, and React Native / Expo.
 */

export type SyncEntityType =
  | 'animal'
  | 'breeding'
  | 'task'
  | 'careLog'
  | 'show'
  | 'cage'
  | 'species'
  | 'settings'
  | 'photo'
  | 'feedBatch'
  | 'feedAllocation'
  | 'ledgerEntry'
  | 'processingLog'
  | 'youthProjectBook'
  | 'clientContact'
  | 'waitlistEntry'
  | 'animalReservation'
  | 'woolHarvest'
  | 'mileageLog'
  | 'journalEntry'
  | 'judgeClub'
  | 'judgeAssignment'
  | 'judgeExpense';

/** One field-level change to one entity, keyed by `op_id`. */
export interface SyncOperation {
  op_id: string;
  entity_type: SyncEntityType;
  entity_uuid: string;
  device_id: string;
  timestamp: string; // ISO-8601 UTC
  logical_counter: number;
  /** Optional per-record monotonic revision counter protecting sequential edits against device clock rewinds. */
  record_rev?: number;
  field_name: string; // '__create__', '__delete__', or a specific property name
  new_value: unknown;
}

import type { CustomThemeColors } from './themePalette';
import {
  safeUnzipArchive as engineSafeUnzipArchive,
  type SafeUnzipOptions,
} from '@engine/primitives/sanitization';
import {
  isValidGenericSyncOperation,
  type GenericSyncSchema,
} from '@engine/primitives/genericSync';
import { sanitizeHexColorRecord } from '@engine/primitives/themeColor';

export {
  MAX_PHOTO_UPLOAD_BYTES,
  MAX_PHOTO_BATCH_COUNT,
  MAX_IMAGE_PIXEL_DIMENSION,
  MAX_IMAGE_TOTAL_PIXELS,
  MAX_JSON_BACKUP_BYTES,
  MAX_DELTA_JSON_BYTES,
  MAX_DELTA_BATCH_FILES,
  MAX_DELTA_BATCH_TOTAL_BYTES,
  MAX_DELTA_OPERATIONS,
  MAX_ZIP_ARCHIVE_BYTES,
  MAX_EXTERNAL_IMPORT_FILES,
  MAX_EXTERNAL_IMPORT_TOTAL_BYTES,
  MAX_CSV_TEXT_BYTES,
  MAX_CSV_ROWS,
  MAX_SQLITE_DB_BYTES,
  formatReadableByteLimit,
  validateUploadFileSize,
  validateSqliteFileHeader,
  sanitizePlainText,
  sanitizeSingleLineText,
  sanitizeSafeRasterImageDataUrl,
  isSvgImageInput,
  escapeSafeHtml,
  sanitizeSafeExternalHttpUrl,
  isSafeRecordKey,
  sanitizePlainDictionary,
  slugifySegment,
} from '@engine/primitives/sanitization';

/** One run of characters outside `a-z` and `0-9`, the separator a slug replaces with `-`. */
export const SLUG_NON_ALNUM_PATTERN = /[^a-z0-9]+/g;

const ALLOWED_CUSTOM_COLOR_KEYS: ReadonlyArray<keyof CustomThemeColors> = [
  'lightPrimary',
  'lightAccent',
  'lightMale',
  'lightCanvas',
  'lightSurface',
  'darkPrimary',
  'darkAccent',
  'darkMale',
  'darkCanvas',
  'darkSurface',
];

/**
 * App-side ZIP reader: keeps the engine's size, entry and decompression limits, then enforces the
 * §6 archive path rule so no extracted entry can escape the archive root.
 */
export function safeUnzipArchiveStrict(
  bytes: Uint8Array,
  options: SafeUnzipOptions = {}
): Record<string, Uint8Array> {
  const entries = engineSafeUnzipArchive(bytes, options);
  for (const entryPath in entries) {
    if (/^[\\/]|^[A-Za-z]:|\.\.|\0/.test(entryPath)) {
      throw new Error('ZIP archive has an entry that escapes the archive root.');
    }
  }
  return entries;
}

/** True when bytes start with the ZIP magic header. */
export function isZipMagicBytes(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06 || bytes[3] === 0x08)
  );
}

/** A cold-store key becomes an OPFS file name, so it may only hold safe segment characters. */
export function sanitizeColdKey(raw: unknown): string {
  return String(raw ?? '').trim().replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 160).replace(/-+$/g, '');
}

/** The image type the first bytes actually are, or null when they are not a raster image. */
export function rasterMimeTypeFromBytes(bytes: Uint8Array): string | null {
  const byteAt = (i: number) => bytes[i] ?? 0;
  const ascii = (from: number, len: number) => String.fromCharCode(...bytes.slice(from, from + len));
  if (byteAt(0) === 0x89 && byteAt(1) === 0x50 && byteAt(2) === 0x4e && byteAt(3) === 0x47) return 'image/png';
  if (byteAt(0) === 0xff && byteAt(1) === 0xd8 && byteAt(2) === 0xff) return 'image/jpeg';
  if (byteAt(0) === 0x47 && byteAt(1) === 0x49 && byteAt(2) === 0x46 && byteAt(3) === 0x38) return 'image/gif';
  if (byteAt(0) === 0x42 && byteAt(1) === 0x4d) return 'image/bmp';
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'image/webp';
  if (bytes.length >= 12 && ascii(4, 4) === 'ftyp') {
    // Any ftyp container (MP4/MOV/HEIC) is not AVIF: the major brand must say so.
    const brand = ascii(8, 4);
    if (brand === 'avif' || brand === 'avis' || brand === 'mif1') return 'image/avif';
  }
  return null;
}

/** UTF-8 byte length; only encodes when the UTF-16 length could possibly exceed `cap`. */
export function utf8ByteLengthOverCap(text: string, cap: number): number {
  if (text.length <= cap / 3) return text.length;
  return new TextEncoder().encode(text).byteLength;
}

/**
 * Filters a user/imported custom theme palette down to the exact allowed `CustomThemeColors`
 * keys with validated `#RRGGBB` hex colors.
 */
export function sanitizeCustomColors(raw: unknown): CustomThemeColors | undefined {
  return sanitizeHexColorRecord(raw, ALLOWED_CUSTOM_COLOR_KEYS);
}

const VALID_SYNC_ENTITY_TYPES = new Set<SyncEntityType>([
  'animal',
  'breeding',
  'task',
  'careLog',
  'show',
  'cage',
  'species',
  'settings',
  'photo',
  'feedBatch',
  'feedAllocation',
  'ledgerEntry',
  'processingLog',
  'youthProjectBook',
  'clientContact',
  'waitlistEntry',
  'animalReservation',
  'woolHarvest',
  'mileageLog',
  'journalEntry',
  'judgeClub',
  'judgeAssignment',
  'judgeExpense',
]);

/** Per-entity allowlist of fields the sync merge may touch. */
const ALLOWED_SYNC_FIELDS_BY_ENTITY: Record<SyncEntityType, ReadonlySet<string>> = {
  animal: new Set([
    'tattoo',
    'name',
    'species',
    'breed',
    'variety',
    'sex',
    'status',
    'archived',
    'needsAttention',
    'ignoredConflicts',
    'birthDateIso',
    'weanedDateIso',
    'weightGrams',
    'genotype',
    'genotypeRaw',
    'rufusLevel',
    'suspectedCarrierOf',
    'confirmedCarrierOf',
    'clearedCarrierOf',
    'registrationNumber',
    'grandChampionNumber',
    'legsCount',
    'cageLocation',
    'breederName',
    'ownerName',
    'ownershipType',
    'culled',
    'cullKind',
    'cullDateIso',
    'cullReason',
    'deceasedDateIso',
    'deathCause',
    'soldDateIso',
    'salePriceCents',
    'purchaseCostCents',
    'buyerName',
    'forSale',
    'askingPriceCents',
    'saleNotes',
    'sireId',
    'damId',
    'notes',
    '_rev',
  ]),
  breeding: new Set([
    'species',
    'sireId',
    'damId',
    'sireName',
    'damName',
    'bredDateIso',
    'expectedDueDateIso',
    'actualBirthDateIso',
    'projectedCoiPercent',
    'liveCount',
    'stillbornCount',
    'fosteredCount',
    'weanedCount',
    'weanedDateIso',
    'offspringCreated',
    'status',
    'serviceFeeCents',
    'serviceFeeDirection',
    'ultrasoundDateIso',
    'ultrasoundResult',
    'ultrasoundFetalCount',
    'ultrasoundProjectedDueIso',
    'palpationResult',
    'palpationDateIso',
    'notes',
    '_rev',
  ]),
  task: new Set([
    'species',
    'title',
    'category',
    'priority',
    'startDateIso',
    'dueDateIso',
    'linkedAnimalId',
    'linkedAnimalName',
    'linkedBreedingId',
    'assigneeZone',
    'completed',
    '_rev',
  ]),
  careLog: new Set([
    'species',
    'animalId',
    'dateIso',
    'type',
    'title',
    'weightGrams',
    'showLegEarned',
    'medicationName',
    'dosage',
    'administrationRoute',
    'withdrawalDays',
    'withdrawalClearDateIso',
    'bodyConditionScore',
    'bodyConditionScale',
    'famachaScore',
    'fecalEggCount',
    'ultrasoundResult',
    'ultrasoundFetalCount',
    'notes',
    '_rev',
  ]),
  show: new Set([
    'species',
    'name',
    'location',
    'sanctioningBody',
    'eventDateIso',
    'entryDeadlineIso',
    'enteredAnimalIds',
    'results',
    'notes',
    '_rev',
  ]),
  cage: new Set(['species', 'label', 'section', 'capacity', 'notes', '_rev']),
  species: new Set([
    'name',
    'sortOrder',
    'defaultAnimalPrefix',
    'preferredUnit',
    'memoText',
    'memoUpdatedAt',
    'gestationDays',
    'rebreedDaysAfterBirth',
    'weanDaysAfterBirth',
    'maturityDays',
    'birthEventLabel',
    'maleLabel',
    'femaleLabel',
    'offspringLabel',
    'exampleBreeds',
    'milestones',
    'crossbreed',
    '_rev',
  ]),
  settings: new Set([
    'workspaceName',
    'workspaceNameOnboarded',
    'setupCompletedAt',
    'initialWorkspaceMode',
    'breederName',
    'preferredUnit',
    'currencyCode',
    'defaultSpecies',
    'pinnedLandingSpecies',
    'defaultGenerations',
    'pedigreePreviewGenerations',
    'themeMode',
    'customColors',
    'imageOptimizationPreset',
    'ignoredTaskIds',
    'dismissedTaskGroupKeys',
    'dismissedMemoAlertSignatures',
    'allSpeciesMemoText',
    'allSpeciesMemoUpdatedAt',
    'speciesHubBlockOrder',
    'speciesHerdView',
    'includePhotoOnPedigree',
    'breederLogoDataUrl',
    'breederEmail',
    'breederPhone',
    'breederAddress',
    'breederLocation',
    'breederZip',
    'breederCountry',
    'breederWebsite',
    'showcaseTagline',
    'calendarSync',
    'weatherForecast',
    'enableJudgeNotebook',
    '_rev',
  ]),
  photo: new Set([
    'species',
    'animalId',
    'isPrimary',
    'sortOrder',
    'caption',
    'originalFileName',
    'mimeType',
    'width',
    'height',
    'originalBytes',
    'storedBytes',
    'thumbnailDataUrl',
    'dataUrl',
    '_rev',
  ]),
  feedBatch: new Set([
    'species',
    'brand',
    'productName',
    'lotNumber',
    'millCode',
    'manufactureDateIso',
    'purchaseDateIso',
    'bagCount',
    'bagWeightValue',
    'bagWeightUnit',
    'totalQuantity',
    'remainingQuantity',
    'lowStockThreshold',
    'totalCostCents',
    'supplierName',
    'proteinPercent',
    'notes',
    'tagPhotoDataUrl',
    'tagPhotoThumbnailDataUrl',
    'tagPhotoMimeType',
    'tagPhotoBytes',
    'tagPhotoCapturedDateIso',
    'tagPhotoPurgedAtIso',
    'tagPhotoBytesReclaimed',
    'ocrRawText',
    'ocrConfidence',
    'ocrManualOverride',
    'recallFlagged',
    'recallNote',
    '_rev',
  ]),
  feedAllocation: new Set([
    'species',
    'feedBatchId',
    'targetType',
    'targetId',
    'targetLabel',
    'dateIso',
    'quantity',
    'unit',
    'notes',
    '_rev',
  ]),
  ledgerEntry: new Set([
    'species',
    'dateIso',
    'entryType',
    'category',
    'amountCents',
    'title',
    'vendorOrParty',
    'linkedAnimalId',
    'linkedBreedingId',
    'linkedFeedBatchId',
    'linkedProjectId',
    'receiptPhotoDataUrl',
    'receiptPhotoThumbnailDataUrl',
    'receiptPhotoMimeType',
    'receiptPhotoBytes',
    'notes',
    '_rev',
  ]),
  processingLog: new Set([
    'species',
    'title',
    'linkedAnimalId',
    'linkedBreedingId',
    'scheduledDateIso',
    'harvestDateIso',
    'status',
    'animalCount',
    'liveWeightGrams',
    'dressedWeightGrams',
    'dressOutPercent',
    'peltCount',
    'peltGrade',
    'peltColorNotes',
    'processingCostCents',
    'meatValueCents',
    'peltValueCents',
    'notes',
    '_rev',
  ]),
  youthProjectBook: new Set([
    'species',
    'organization',
    'projectTitle',
    'memberName',
    'clubOrChapter',
    'leaderOrAdvisor',
    'projectYear',
    'startDateIso',
    'endDateIso',
    'status',
    'linkedAnimalIds',
    'linkedBreedingIds',
    'startingInventoryValueCents',
    'endingInventoryValueCents',
    'feedLogs',
    'goalsAndReflection',
    'showAndCommunityNotes',
    'notes',
    '_rev',
  ]),
  clientContact: new Set([
    'species',
    'fullName',
    'ranchOrHerdName',
    'email',
    'phone',
    'preferredContact',
    'clientKind',
    'cityState',
    'shippingAddress',
    'tags',
    'notes',
    '_rev',
  ]),
  waitlistEntry: new Set([
    'species',
    'clientId',
    'clientName',
    'priorityRank',
    'status',
    'intent',
    'desiredBreed',
    'desiredVariety',
    'preferredSex',
    'preferredBreedingId',
    'requestedByDateIso',
    'inquiryDateIso',
    'followUpDateIso',
    'lastContactedDateIso',
    'maxBudgetCents',
    'notes',
    '_rev',
  ]),
  animalReservation: new Set([
    'species',
    'agreementNumber',
    'clientId',
    'clientName',
    'waitlistEntryId',
    'animalId',
    'breedingId',
    'pickOrder',
    'itemLabel',
    'status',
    'reservedDateIso',
    'holdExpiresDateIso',
    'totalPriceCents',
    'depositRequiredCents',
    'depositPaidCents',
    'depositDueDateIso',
    'depositPaidDateIso',
    'pickupScheduledDateIso',
    'completedDateIso',
    'balanceReminderDateIso',
    'paymentMethod',
    'ledgerEntryId',
    'termsSummary',
    'healthGuaranteeNotes',
    'notes',
    '_rev',
  ]),
  woolHarvest: new Set([
    'species',
    'animalId',
    'harvestDateIso',
    'shearingIntervalDays',
    'primeWeightGrams',
    'gradeWeightGrams',
    'harvestMethod',
    'stapleLengthMm',
    'iagarbScore',
    'witnessedBy',
    'notes',
    '_rev',
  ]),
  mileageLog: new Set([
    'species',
    'dateIso',
    'purpose',
    'origin',
    'destination',
    'roundTrip',
    'miles',
    'odometerStart',
    'odometerEnd',
    'rateCentsPerMile',
    'parkingAndTollsCents',
    'linkedShowId',
    'linkedClientId',
    'vehicleLabel',
    'taxDeductible',
    'notes',
    '_rev',
  ]),
  journalEntry: new Set([
    'species',
    'entryDateIso',
    'title',
    'body',
    'colorCategory',
    'starRating',
    'tags',
    'pinned',
    'linkedAnimalIds',
    '_rev',
  ]),
  judgeClub: new Set([
    'species',
    'clubName',
    'sanctioningBody',
    'contactPerson',
    'roleTitle',
    'email',
    'phone',
    'cityState',
    'venueName',
    'notes',
    '_rev',
  ]),
  judgeAssignment: new Set([
    'species',
    'showName',
    'clubId',
    'clubName',
    'sanctioningBody',
    'showDateIso',
    'endDateIso',
    'location',
    'venueAddress',
    'assignmentRole',
    'breedsAssigned',
    'bidStatus',
    'bidSubmittedDateIso',
    'bidResponseDueIso',
    'contractStatus',
    'contractNumber',
    'contractSignedDateIso',
    'judgingFeeCents',
    'perDiemCents',
    'hotelProvided',
    'mileageReimbursementRateCents',
    'estimatedMiles',
    'actualMiles',
    'linkedMileageLogId',
    'feePaid',
    'feePaidDateIso',
    'contractTermsSummary',
    'notes',
    '_rev',
  ]),
  judgeExpense: new Set([
    'species',
    'assignmentId',
    'dateIso',
    'category',
    'description',
    'vendor',
    'amountCents',
    'reimbursable',
    'reimbursed',
    'reimbursedDateIso',
    'taxDeductible',
    'notes',
    '_rev',
  ]),
};

const PEDIGREE_SYNC_SCHEMA: GenericSyncSchema<SyncEntityType> = {
  validEntityTypes: VALID_SYNC_ENTITY_TYPES,
  allowedFieldsByEntity: ALLOWED_SYNC_FIELDS_BY_ENTITY,
};

/**
 * Validates that an incoming `SyncOperation` has valid entity types, safe field names
 * (preventing `__proto__`/prototype injection or arbitrary properties), and well-typed metadata.
 */
export function isValidSyncOperation(op: unknown): op is SyncOperation {
  return isValidGenericSyncOperation(op, PEDIGREE_SYNC_SCHEMA);
}

/** Key-order-insensitive JSON for deterministic merge tie-breaks. */
export function canonicalJsonValue(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJsonValue).join(',')}]`;
  if (value && typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    return `{${Object.keys(rec).sort().map((k) => `${JSON.stringify(k)}:${canonicalJsonValue(rec[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** Whether a peer delta may carry this field for this entity (create-payload filter). */
export function isAllowedSyncField(entityType: SyncEntityType, fieldName: string): boolean {
  return ALLOWED_SYNC_FIELDS_BY_ENTITY[entityType]?.has(fieldName) === true;
}
