/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Animal, cage, breeding, task, care, show, photo, and feed record shapes.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Core herd-management record interfaces (zero DOM dependencies).
 */

import type {
  AnimalConflictKind,
  AnimalStatus,
  BiologicalSex,
  BreedingStatus,
  CareLogType,
  ClearedCarrierRecord,
  CullKind,
  GenotypeAllelePair,
  OwnershipType,
  PalpationResult,
  RufusLevel,
  ServiceFeeDirection,
  TaskCategory,
  TaskPriority,
  UltrasoundResult,
} from './primitives';
import { YMD_DATE } from './primitives';

export interface Animal {
  id: string;
  tattoo: string;
  name: string;
  species: string;
  breed: string;
  variety: string;
  sex: BiologicalSex;
  status: AnimalStatus;
  archived?: boolean;
  /**
   * Set on the marker a delete leaves in place (DEF-DEL-INUSE): the record is gone and this row keeps
   * only the name, the id, the registration numbers and the pedigree links. Never set on an animal
   * that still exists, archived or not.
   */
  deletedAtIso?: string;
  needsAttention?: boolean;
  ignoredConflicts?: AnimalConflictKind[];
  /**
   * Set when the keeper pressed Add anyway on an ear-number collision. The animal is saved as typed
   * and listed for a later fix; editing its ear number clears the marker.
   */
  needsFixLater?: boolean;
  /** True while waiting on a paper pedigree for this animal (WO-44). */
  pedigreePending?: boolean;
  /** Optional YYYY-MM-DD date when the paper pedigree was requested (WO-44). */
  pedigreeRequestedDate?: string;
  birthDateIso: string; // YYYY-MM-DD or ""
  /** The day this animal was weaned, when its litter recorded one. */
  weanedDateIso?: string; // YYYY-MM-DD or ""
  weightGrams: number;
  genotype: GenotypeAllelePair[];
  genotypeRaw: string;
  rufusLevel?: RufusLevel;
  suspectedCarrierOf?: string[];
  confirmedCarrierOf?: string[];
  clearedCarrierOf?: ClearedCarrierRecord[];
  registrationNumber: string;
  grandChampionNumber: string;
  legsCount: number;
  cageLocation: string;
  breederName: string;
  ownerName: string;
  ownershipType?: OwnershipType;
  culled?: boolean;
  /** Which cull the flag marks; absent on an older flagged record reads as `Soft`. */
  cullKind?: CullKind;
  cullDateIso?: string;
  cullReason?: string;
  deceasedDateIso?: string;
  deathCause?: string;
  soldDateIso?: string;
  salePriceCents?: number;
  purchaseCostCents?: number;
  buyerName?: string;
  forSale?: boolean;
  askingPriceCents?: number;
  saleNotes?: string;
  sireId: string;
  damId: string;
  notes: string;
  /**
   * The show name and award text a pedigree chart wrote for this animal, before the importer turned
   * them into a `ShowEvent`. Set by the importer only; never counts as a leg or a show.
   */
  importShowName?: string;
  importShowAward?: string;
  /** Optional batch ID stamped on newly imported animals so a bad import can be rolled back safely. */
  importBatchId?: string;
  /** Optional per-species custom field values keyed by field ID (WO-05). */
  customFields?: import('../customSpeciesFields').AnimalCustomFieldsMap;
  offloadedColdKey?: string;
  offloadedAtIso?: string;
  _rev?: number;
  createdAt: string;
  updatedAt: string;
}

/** Kinds of physical housing a cage record can describe. */
export type HousingUnitType = 'hutch' | 'cage' | 'pen' | 'stall' | 'pasture' | 'colony';

/** Housing options with UI labels. */
export const HOUSING_UNIT_TYPES: ReadonlyArray<{ value: HousingUnitType; label: string }> = [
  { value: 'hutch', label: 'Hutch' },
  { value: 'cage', label: 'Cage' },
  { value: 'pen', label: 'Pen' },
  { value: 'stall', label: 'Stall' },
  { value: 'pasture', label: 'Pasture / Paddock' },
  { value: 'colony', label: 'Colony / Group Run' },
];

/** Coerces stored housing text, or `undefined` when unknown. */
export function normalizeHousingUnitType(raw: unknown): HousingUnitType | undefined {
  if (typeof raw !== 'string') return undefined;
  const clean = raw.trim().toLowerCase();
  if (
    clean === 'hutch' ||
    clean === 'cage' ||
    clean === 'pen' ||
    clean === 'stall' ||
    clean === 'pasture' ||
    clean === 'colony'
  ) {
    return clean;
  }
  return undefined;
}

/**
 * Physical cage, hutch, pen, stall, or pasture location scoped to a species.
 * Optional feedlot inventory and recurring maintenance fields power the visual Facility Pen Board.
 */
export interface CageLocation {
  id: string;
  species: string;
  label: string;
  section: string;
  capacity: number;
  notes: string;
  unitType?: HousingUnitType;
  feedLotName?: string;
  feedStockRemaining?: number;
  feedStockUnit?: string;
  dailyRationNote?: string;
  feedLowThreshold?: number;
  maintenanceIntervalDays?: number;
  maintenanceTaskLabel?: string;
  lastMaintenanceDateIso?: string; // YYYY-MM-DD or ""
  _rev?: number;
  createdAt: string;
  updatedAt: string;
}

/** One litter weigh-in during a breeding's lactation. */
export interface LitterWeightMilestone {
  id: string;
  ageDays: number;
  dateIso?: string;
  label: string;
  liveCount?: number;
  totalWeightGrams: number;
  avgWeightGrams?: number;
  notes?: string;
}

/** Cleans weigh-ins and derives a missing total or average where possible. */
export function normalizeLitterWeightMilestones(raw: unknown): LitterWeightMilestone[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const out: LitterWeightMilestone[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const ageNum = Number(obj.ageDays);
    if (!Number.isFinite(ageNum) || ageNum < 0) continue;
    const ageDays = Math.min(1000, Math.round(ageNum));
    const totalNum = Number(obj.totalWeightGrams);
    const avgNum = Number(obj.avgWeightGrams);
    const liveNum = Number(obj.liveCount);
    const liveCount =
      Number.isFinite(liveNum) && liveNum >= 0 ? Math.min(50, Math.round(liveNum)) : undefined;
    let totalWeightGrams =
      Number.isFinite(totalNum) && totalNum > 0 ? Math.round(totalNum) : 0;
    let avgWeightGrams =
      Number.isFinite(avgNum) && avgNum > 0 ? Math.round(avgNum) : undefined;
    if (totalWeightGrams <= 0 && avgWeightGrams && liveCount && liveCount > 0) {
      totalWeightGrams = Math.round(avgWeightGrams * liveCount);
    }
    if (avgWeightGrams === undefined && totalWeightGrams > 0 && liveCount && liveCount > 0) {
      avgWeightGrams = Math.round(totalWeightGrams / liveCount);
    }
    if (totalWeightGrams <= 0 && !avgWeightGrams && liveCount === undefined) continue;
    const rawId = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 80) : `lwm-${ageDays}-${i + 1}`;
    const id = seenIds.has(rawId) ? `${rawId}-${i + 1}` : rawId;
    seenIds.add(id);
    const dateIso =
      typeof obj.dateIso === 'string' && YMD_DATE.test(obj.dateIso.trim())
        ? obj.dateIso.trim()
        : undefined;
    const label =
      typeof obj.label === 'string' && obj.label.trim()
        ? obj.label.trim().slice(0, 80)
        : `${ageDays}-Day Check`;
    const notes = typeof obj.notes === 'string' && obj.notes.trim() ? obj.notes.trim().slice(0, 300) : undefined;
    out.push({
      id,
      ageDays,
      ...(dateIso ? { dateIso } : {}),
      label,
      ...(liveCount !== undefined ? { liveCount } : {}),
      totalWeightGrams,
      ...(avgWeightGrams !== undefined ? { avgWeightGrams } : {}),
      ...(notes ? { notes } : {}),
    });
  }
  return out.sort((a, b) => a.ageDays - b.ageDays);
}

/**
 * Breeding pairing and kindling/birth litter record.
 */
export interface BreedingRecord {
  id: string;
  species: string;
  sireId: string;
  damId: string;
  sireName: string;
  damName: string;
  bredDateIso: string; // YYYY-MM-DD
  expectedDueDateIso: string; // YYYY-MM-DD
  actualBirthDateIso: string; // YYYY-MM-DD or ""
  projectedCoiPercent: number;
  liveCount: number;
  stillbornCount: number;
  fosteredCount: number;
  weanedCount: number;
  weanedDateIso?: string; // YYYY-MM-DD or ""
  offspringCreated: boolean;
  status: BreedingStatus;
  serviceFeeCents?: number;
  serviceFeeDirection?: ServiceFeeDirection;
  ultrasoundDateIso?: string;
  ultrasoundResult?: UltrasoundResult;
  ultrasoundFetalCount?: number;
  ultrasoundProjectedDueIso?: string;
  /** Palpation-by-feel result recorded against this pairing, if any. */
  palpationResult?: PalpationResult;
  /** Calendar date the palpation result was recorded (YYYY-MM-DD). */
  palpationDateIso?: string;
  litterWeightMilestones?: LitterWeightMilestone[];
  notes: string;
  _rev?: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Scheduled chore or Master Task List cascaded task, strictly scoped to a `species`.
 */
export interface WorkspaceTask {
  id: string;
  species: string;
  title: string;
  category: TaskCategory;
  priority: TaskPriority;
  startDateIso?: string; // YYYY-MM-DD or ""
  dueDateIso: string; // YYYY-MM-DD or ""
  linkedAnimalId: string;
  linkedAnimalName: string;
  linkedBreedingId: string;
  /** Optional building, zone, or helper name for filtered chore lists (WO-45). */
  assigneeZone?: string;
  completed: boolean;
  _rev?: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Per-animal weight check, show leg, palpation, or health log entry.
 */
export interface CareLog {
  id: string;
  species: string;
  animalId: string;
  dateIso: string; // YYYY-MM-DD
  type: CareLogType;
  title: string;
  weightGrams: number;
  showLegEarned: boolean;
  medicationName?: string;
  dosage?: string;
  administrationRoute?: string;
  withdrawalDays?: number;
  withdrawalClearDateIso?: string;
  bodyConditionScore?: number;
  /** Scale for `bodyConditionScore`: 9 for new entries; absent on old entries (read as 1–5). */
  bodyConditionScale?: 5 | 9;
  famachaScore?: number;
  fecalEggCount?: number;
  ultrasoundResult?: UltrasoundResult;
  ultrasoundFetalCount?: number;
  notes: string;
  _rev?: number;
  createdAt: string;
  updatedAt: string;
}

/** Award codes recorded on a show result. */
export type ShowAwardCode = 'BOB' | 'BOS' | 'BIS' | 'GCH' | 'BOV' | 'BOSV' | 'RIS';

/** Award codes with full and short labels. */
export const SHOW_AWARD_OPTIONS: ReadonlyArray<{
  code: ShowAwardCode;
  label: string;
  shortLabel: string;
}> = [
  { code: 'BOB', label: 'Best of Breed (BOB)', shortLabel: 'BOB' },
  { code: 'BOS', label: 'Best of Opposite Sex (BOS)', shortLabel: 'BOS' },
  { code: 'BIS', label: 'Best in Show (BIS)', shortLabel: 'BIS' },
  { code: 'GCH', label: 'Grand Champion (GCH)', shortLabel: 'GCH' },
  { code: 'BOV', label: 'Best of Variety (BOV)', shortLabel: 'BOV' },
  { code: 'BOSV', label: 'Best Opposite Variety (BOSV)', shortLabel: 'BOSV' },
  { code: 'RIS', label: 'Reserve in Show (RIS)', shortLabel: 'RIS' },
];

/** Scanned e-leg certificate stored alongside a show result. */
export interface ShowELegAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  storedBytes: number;
  thumbnailDataUrl: string;
  dataUrl: string;
  caption?: string;
  addedAtIso: string;
}

/** One animal's placement, awards and legs earned at a show. */
export interface ShowAnimalResult {
  animalId: string;
  classPlacement: string;
  awards: ShowAwardCode[];
  judgeName?: string;
  judgeNotes: string;
  legsEarned: number;
  pointsEarned?: number;
  legCertificateNumber?: string;
  /**
   * The show name and award text a pedigree chart wrote for this animal, before the importer turned
   * them into a `ShowEvent`. Only stored on the importing animal's record; never counts as a leg.
   */
  importShowName?: string;
  importShowAward?: string;
  /**
   * An award written in words the app has no code for (e.g. a chart's `Best Opposite`), kept as the
   * breeder wrote it. Only set when the words are not one of `ShowAwardCode`.
   */
  awardNotes?: string;
  eLegAttachments: ShowELegAttachment[];
}

/**
 * Livestock or ARBA show event with entered animal roster and structured placements/wins/e-leg vault,
 * scoped to a `species`.
 */
export interface ShowEvent {
  id: string;
  species: string;
  name: string;
  location: string;
  sanctioningBody: string;
  eventDateIso: string; // YYYY-MM-DD
  entryDeadlineIso: string; // YYYY-MM-DD or ""
  enteredAnimalIds: string[];
  results?: ShowAnimalResult[];
  notes: string;
  _rev?: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Optimized per-animal photo record stored in its own relational table (`animal_photos`)
 * so an animal can have 1 or many photos without slowing down pedigree/herd queries.
 * Supports both direct user uploads and batch-optimized platform imports.
 */
export interface AnimalPhoto {
  id: string;
  species: string;
  animalId: string;
  isPrimary: boolean;
  sortOrder: number;
  caption: string;
  originalFileName: string;
  mimeType: string;
  width: number;
  height: number;
  originalBytes: number;
  storedBytes: number;
  thumbnailDataUrl: string;
  dataUrl: string;
  _rev?: number;
  createdAt: string;
  updatedAt: string;
}

/** What a feed allocation is charged to. */
export type FeedAllocationTargetType = 'cage' | 'litter' | 'animal' | 'general';

/**
 * Purchased feed lot / batch record with active inventory, indexed mill lot number,
 * and biosecurity tag photo lifecycle (auto-purged after 30/60/90 days once lot is indexed).
 */
export interface FeedBatch {
  id: string;
  species: string;
  brand: string;
  productName: string;
  lotNumber: string;
  millCode: string;
  manufactureDateIso: string; // YYYY-MM-DD or ""
  purchaseDateIso: string; // YYYY-MM-DD
  bagCount: number;
  bagWeightValue: number;
  bagWeightUnit: string; // 'lbs' | 'kg' | 'bales' | 'bags' | etc.
  totalQuantity: number;
  remainingQuantity: number;
  lowStockThreshold: number;
  totalCostCents?: number;
  supplierName: string;
  proteinPercent?: number;
  notes: string;
  tagPhotoDataUrl?: string;
  tagPhotoThumbnailDataUrl?: string;
  tagPhotoMimeType?: string;
  tagPhotoBytes?: number;
  tagPhotoCapturedDateIso?: string; // YYYY-MM-DD
  tagPhotoPurgedAtIso?: string; // ISO UTC when raw/heavy image was purged
  tagPhotoBytesReclaimed?: number;
  ocrRawText?: string;
  ocrConfidence?: number;
  ocrManualOverride?: boolean;
  recallFlagged?: boolean;
  recallNote?: string;
  _rev?: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Feed intake / allocation entry linked directly to a cage/pen, litter (breeding), animal, or workspace group.
 */
export interface FeedAllocation {
  id: string;
  species: string;
  feedBatchId: string;
  targetType: FeedAllocationTargetType;
  targetId: string;
  targetLabel: string;
  dateIso: string; // YYYY-MM-DD
  quantity: number;
  unit: string;
  notes: string;
  _rev?: number;
  createdAt: string;
  updatedAt: string;
}

/** Direction of a ledger entry. */
