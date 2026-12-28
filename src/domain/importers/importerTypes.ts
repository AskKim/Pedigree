/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The rules every import format has to follow.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Modular External Platform Importer Interfaces (`src/domain/importers/importerTypes.ts`).
 *
 * CROSS-PLATFORM MIGRATION GUARDRAIL:
 * 100% pure TypeScript with zero browser DOM (`window`, `document`, `File`, `Blob`) dependencies.
 * Accepts raw `Uint8Array` archive buffers so the exact same importer modules run in Web/PWA
 * and React Native / Expo (`expo-document-picker` + `expo-file-system`).
 */

import {
  Animal,
  WorkspaceSnapshot,
  WorkspaceTask,
  BreedingRecord,
  CageLocation,
  CareLog,
  ShowEvent,
  SpeciesProfile,
} from '../models';
import type {
  AnimalImportConflict,
  AnimalImportLikelyMatch,
  SampleParentImportChoice,
  SampleParentImportImpact,
} from './conflictResolver';

export type { SampleParentImportChoice, SampleParentImportImpact };
import type { CsvDateWindow } from './csvDateWindow';
import type {
  GenericPlatformImporter,
  RawArchiveInput,
  VirtualArchiveEntry,
} from '@engine/primitives/genericRegistries';

export type { RawArchiveInput, VirtualArchiveEntry };

export interface StagedImportedPhoto {
  id: string;
  species: string;
  animalId: string;
  animalName: string;
  isPrimary: boolean;
  sortOrder: number;
  caption: string;
  originalFileName: string;
  entryPath: string;
  mimeHint: string;
  bytes: Uint8Array;
}

export type ImportedTableClassification =
  | 'animals'
  | 'pedigree_links'
  | 'breedings'
  | 'weights'
  | 'treatments_care'
  | 'notes_tasks'
  | 'cages_groups'
  | 'shows'
  | 'media_manifest'
  | 'media_deferred'
  | 'metadata_other';

export interface DetectedTableDiagnostic {
  archiveName: string;
  entryPath: string;
  classification: ImportedTableClassification;
  rowCount: number;
  /** Animals this table produced; 0 means no row carried a name or a tag. */
  animalsRead?: number;
  /** Rows the reader refused, which are named in the preview warnings and not in rowCount. */
  refusedRowCount?: number;
  headers: string[];
  matchedColumns: string[];
  unmappedColumns: string[];
}

export interface CustomSpeciesImportOverride {
  gestationDays?: number;
  weanDaysAfterBirth?: number;
  rebreedDaysAfterBirth?: number;
  maleLabel?: string;
  femaleLabel?: string;
  offspringLabel?: string;
  birthEventLabel?: string;
}

export type CsvTargetFieldKey =
  | 'name'
  | 'tattoo'
  | 'species'
  | 'sex'
  | 'birthDateIso'
  | 'breed'
  | 'variety'
  | 'weight'
  | 'weightUnit'
  | 'sire'
  | 'dam'
  | 'pgs'
  | 'pgd'
  | 'mgs'
  | 'mgd'
  | 'sss'
  | 'ssd'
  | 'sds'
  | 'sdd'
  | 'dss'
  | 'dsd'
  | 'dds'
  | 'ddd'
  | 'registrationNumber'
  | 'grandChampionNumber'
  | 'legsCount'
  | 'genotypeRaw'
  | 'status'
  | 'cageLocation'
  | 'breederName'
  | 'ownerName'
  | 'notes'
  | 'weightGrams'
  | 'confirmedCarrierOf'
  | 'suspectedCarrierOf'
  | 'clearedCarrierOf'
  | 'rufusLevel'
  | 'needsAttention'
  | 'ownershipType'
  | 'archived'
  | 'culled'
  | 'cullDateIso'
  | 'cullReason'
  | 'soldDateIso'
  | 'salePriceCents'
  | 'buyerName'
  | 'deceasedDateIso'
  | 'deathCause'
  | 'updatedAt';

export type CsvColumnMappingSelection = CsvTargetFieldKey | '__ignore__';

/** The unit a weight column's own header names, e.g. `Weight (kg)`. */
export type CsvWeightUnitHint = 'kg' | 'lb' | 'g';

export interface CsvColumnPreviewItem {
  header: string;
  normalizedKey: string;
  assignedField: CsvTargetFieldKey | '';
  autoMatchedField: CsvTargetFieldKey | '';
  isUserOverride: boolean;
  sampleValues: string[];
  /** Set when the header names a unit and the column is read as a weight. */
  weightUnitHint?: CsvWeightUnitHint;
  /**
   * Set when the column is one the app rebuilds instead of reading it back (the roster export's
   * derived columns). The value is the reason shown in the mapping screen.
   */
  rebuiltByApp?: string;
}

export interface CsvTableMappingSummary {
  archiveName: string;
  entryPath: string;
  rowCount: number;
  columns: CsvColumnPreviewItem[];
}

export interface UnresolvedParentLink {
  entryPath: string;
  rowNumber: number;
  childAnimalId: string;
  childName: string;
  childTattoo: string;
  species: string;
  role: 'sire' | 'dam';
  rawReference: string;
  placeholderCreated: boolean;
  placeholderAnimalId?: string;
}

export interface ImporterRunOptions {
  /**
   * Used when an external platform exports single-species CSVs that omit an explicit `Species` column.
   */
  fallbackSpeciesName: string;
  /**
   * Optional user-customized schedule overrides for non-predefined species brought in during import,
   * keyed by lowercase species name.
   */
  customSpeciesOverrides?: Record<string, CustomSpeciesImportOverride>;
  /**
   * Optional plain-text breadcrumb: when true, appends detected photo filenames to `animal.notes`
   * without storing binary images or adding photo schema fields.
   */
  appendDeferredImageFilenamesToNotes?: boolean;
  /**
   * Optional interactive spreadsheet column mapping overrides keyed by `${entryPath}::${header}`
   * or `${header}`. Set value to `'__ignore__'` to explicitly leave an auto-matched column unmapped.
   */
  csvColumnMapping?: Record<string, CsvColumnMappingSelection>;
  /**
   * When true (default), unresolved Gen 1 Sire/Dam links in non-HerdBoss CSVs synthesize a
   * placeholder ancestor animal record; when false, those parent IDs remain unlinked.
   */
  createPlaceholderAncestorsForUnlinked?: boolean;
  /**
   * Inclusive birth-date window for CSV rows. A row outside the window, or with no readable birth
   * date, is left out before it can enter the review or the write. Absent means no date limit.
   */
  csvDateWindow?: CsvDateWindow | null;
  /**
   * True only when the Paper & PDF Pedigree Scanner is visible in this build. A skipped PDF then
   * points at the scanner in section 2B; when false or absent it gives a CSV way out instead.
   */
  ocrScannerEnabled?: boolean;
}

/**
 * What a platform import actually changed, read from the workspace before and after the one write.
 *
 * The review screen counts the rows a file offered; this counts the animals, the weights and the
 * records the herd gained, so the sentence a keeper reads after the merge is about their herd and
 * not about the file. A file whose rows are already here answers zero on every count.
 */
export interface PlatformImportApplySummary {
  readonly platformName: string;
  readonly animalCount: number;
  /**
   * Animals whose weight the merge filled in or changed. A spreadsheet's `Weight` column becomes
   * `animal.weightGrams` and adds no care entry, so weights are counted apart from `recordCount`.
   */
  readonly weightCount: number;
  readonly recordCount: number;
  /** Sentence naming app starter records the write removed, not the keeper's records. */
  readonly sampleRemovedNote?: string;
  /** Batch ID assigned to newly added animals for Undo This Import (WO-04). */
  readonly batchId?: string;
  /** IDs of animals newly added by this import (excludes matched preexisting records). */
  readonly addedAnimalIds?: string[];
}

export interface PlatformImportPreview {
  platformId: string;
  platformName: string;
  archiveNames: string[];
  diagnostics: DetectedTableDiagnostic[];
  stagedPhotos: StagedImportedPhoto[];
  stagedPhotosRawBytes: number;
  missingPhotoZipRefsCount: number;
  deferredMediaCount: number;
  deferredMediaBytes: number;
  deferredMediaSampleNames: string[];
  deferredManifestRowCount: number;
  animalsWithMultipleImagesCount: number;
  /** Repeat rows the reader folded into an animal already read from the same file. */
  duplicateRowsDropped?: number;
  warnings: string[];
  speciesDetected: string[];
  newSpeciesProfiles: SpeciesProfile[];
  animals: Animal[];
  matchedExistingAnimalsCount: number;
  /** When true, newly created animals from this import are flagged waiting on a paper pedigree (WO-44). */
  markNewAnimalsPedigreePending?: boolean;
  /** Same-name rows the review offers as Skip or Import as a new animal. */
  likelyMatches?: AnimalImportLikelyMatch[];
  conflicts: AnimalImportConflict[];
  parentLinksResolved: number;
  placeholderAncestorsCreated: number;
  cages: CageLocation[];
  breedings: BreedingRecord[];
  tasks: WorkspaceTask[];
  careLogs: CareLog[];
  shows: ShowEvent[];
  /**
   * Per-table CSV/TSV column mapping breakdown (headers, matched vs unmapped, sample values)
   * for interactive spreadsheet column mapping previews.
   */
  csvTables?: CsvTableMappingSummary[];
  /**
   * Rows a CSV date window left out of the review: outside the window or with no readable birth
   * date. Zero when no date window is set or when no CSV row was left out.
   */
  csvDateWindowLeftOutCount?: number;
  /**
   * Pre-import highlight list of Gen 1 Sire/Dam references on non-HerdBoss CSV imports
   * that did not match any animal row in the spreadsheet or preexisting workspace herd.
   */
  unresolvedParentLinks?: UnresolvedParentLink[];
  /**
   * Imported animals a sample parent (or a match with a sample animal itself) would make sample
   * data, flagged for the keeper's choice in the review. Absent when none.
   */
  sampleParentImpact?: SampleParentImportImpact | null;
  /** The keeper's choice for `sampleParentImpact`, set at commit; absent means `keep-mine`. */
  sampleParentChoice?: SampleParentImportChoice;
  /**
   * Privacy-safe manifest of filenames, row counts, and column headers (zero breeder PII)
   * so users can inspect or share exact export structure for QA tuning.
   */
  schemaDiagnosticReport: string;
}

export type PlatformImporter = GenericPlatformImporter<
  WorkspaceSnapshot,
  ImporterRunOptions,
  PlatformImportPreview
>;
