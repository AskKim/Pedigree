/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Read-only comparison between the current live herd and a saved backup, plus health-drill summary wording.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure TypeScript snapshot diff and backup health-drill helper (zero DOM/React imports).
 * Never mutates either input snapshot. Compares strictly by animal `id` (never loose name match).
 */

import {
  CURRENT_BACKUP_SCHEMA_VERSION,
  readDeclaredSchemaVersion,
  type WorkspaceSnapshot,
} from './models';

export type BackupJsonSealState = 'sealed' | 'unsealed' | 'mismatch';

export const SNAPSHOT_DIFF_PREVIEW_LIMIT = 20;
export const BACKUP_HEALTH_DRILL_STORAGE_KEY = 'pedigree.backupHealthDrill.v1';

export interface SnapshotAnimalRef {
  id: string;
  name: string;
  species: string;
  tattoo?: string;
}

export interface SnapshotDiffSummary {
  liveAnimalCount: number;
  backupAnimalCount: number;
  deltaCount: number;
  liveNewestEditIso: string | null;
  backupNewestEditIso: string | null;
  onlyInLive: SnapshotAnimalRef[];
  onlyInBackup: SnapshotAnimalRef[];
  speciesDeltas: Array<{ species: string; live: number; backup: number }>;
  unreadableWarning?: string;
}

export type BackupDrillStatus = 'verified' | 'legacy_unsealed' | 'mismatch' | 'unreadable';

export interface BackupDrillSummary {
  backupKey: string;
  fileName: string;
  status: BackupDrillStatus;
  headline: string;
  detail: string;
  animalCount: number;
  photoCount: number;
  breedingCount: number;
  careLogCount: number;
  speciesCount: number;
  schemaVersion: number;
  migratedFromVersion: number;
  verifiedOnIso: string | null;
}

export interface StoredBackupDrillStamp {
  backupKey: string;
  status: BackupDrillStatus;
  checkedAtIso: string;
  verifiedOnIso: string | null;
  label: string;
}

function toSafeString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function compareAnimalRefs(a: SnapshotAnimalRef, b: SnapshotAnimalRef): number {
  const speciesCmp = a.species.localeCompare(b.species, undefined, { sensitivity: 'base' });
  if (speciesCmp !== 0) return speciesCmp;
  const nameCmp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  if (nameCmp !== 0) return nameCmp;
  return a.id.localeCompare(b.id);
}

function unwrapSnapshotCandidate(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  if (rec.snapshot && typeof rec.snapshot === 'object' && !Array.isArray(rec.snapshot)) {
    return rec.snapshot as Record<string, unknown>;
  }
  return rec;
}

function scanAnimalsSinglePass(animals: ReadonlyArray<unknown>): {
  byId: Map<string, SnapshotAnimalRef>;
  speciesCounts: Map<string, number>;
  newestMs: number;
  newestIso: string | null;
} {
  const byId = new Map<string, SnapshotAnimalRef>();
  const speciesCounts = new Map<string, number>();
  let newestMs = -Infinity;
  let newestIso: string | null = null;

  for (let i = 0; i < animals.length; i += 1) {
    const raw = animals[i];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const rec = raw as Record<string, unknown>;
    const species = toSafeString(rec.species).trim() || 'Unknown';
    speciesCounts.set(species, (speciesCounts.get(species) ?? 0) + 1);

    const id = toSafeString(rec.id).trim();
    if (id && !byId.has(id)) {
      const name = toSafeString(rec.name).trim() || '(Unnamed animal)';
      const tattoo = toSafeString(rec.tattoo).trim();
      byId.set(id, tattoo ? { id, name, species, tattoo } : { id, name, species });
    }

    const rawIso =
      typeof rec.updatedAt === 'string' && rec.updatedAt.trim()
        ? rec.updatedAt.trim()
        : typeof rec.createdAt === 'string' && rec.createdAt.trim()
          ? rec.createdAt.trim()
          : '';
    if (rawIso) {
      const ms = Date.parse(rawIso);
      if (Number.isFinite(ms) && ms > newestMs) {
        newestMs = ms;
        newestIso = rawIso;
      }
    }
  }

  return { byId, speciesCounts, newestMs, newestIso };
}

function findNewestSecondaryEditIso(
  snapshot: Record<string, unknown>,
  initialMs: number,
  initialIso: string | null
): string | null {
  let newestMs = initialMs;
  let newestIso = initialIso;

  const inspectList = (items: unknown) => {
    if (!Array.isArray(items)) return;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const rawIso =
        typeof rec.updatedAt === 'string' && rec.updatedAt.trim()
          ? rec.updatedAt.trim()
          : typeof rec.createdAt === 'string' && rec.createdAt.trim()
            ? rec.createdAt.trim()
            : '';
      if (!rawIso) continue;
      const ms = Date.parse(rawIso);
      if (Number.isFinite(ms) && ms > newestMs) {
        newestMs = ms;
        newestIso = rawIso;
      }
    }
  };

  inspectList(snapshot.breedings);
  inspectList(snapshot.careLogs);
  inspectList(snapshot.tasks);
  inspectList(snapshot.animalPhotos);
  return newestIso;
}

function buildUnreadableSummary(
  live: WorkspaceSnapshot,
  warning: string
): SnapshotDiffSummary {
  const liveAnimals = Array.isArray(live.animals) ? live.animals : [];
  const liveScan = scanAnimalsSinglePass(liveAnimals);
  const speciesDeltas = Array.from(liveScan.speciesCounts.entries())
    .sort(([a], [b]) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
    .map(([species, count]) => ({ species, live: count, backup: 0 }));

  return {
    liveAnimalCount: liveAnimals.length,
    backupAnimalCount: 0,
    deltaCount: 0 - liveAnimals.length,
    liveNewestEditIso: findNewestSecondaryEditIso(
      live as unknown as Record<string, unknown>,
      liveScan.newestMs,
      liveScan.newestIso
    ),
    backupNewestEditIso: null,
    onlyInLive: [],
    onlyInBackup: [],
    speciesDeltas,
    unreadableWarning: warning,
  };
}

/**
 * Checks whether a raw backup payload is newer-schema, photos-only, or malformed before diffing.
 */
export function detectUnreadableBackupReason(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return 'This backup could not be read because its contents are damaged or not a valid workspace snapshot.';
  }
  const rec = raw as Record<string, unknown>;
  const declaredVersion = readDeclaredSchemaVersion(rec, { legacyVersionField: true });
  if (declaredVersion !== null && declaredVersion > CURRENT_BACKUP_SCHEMA_VERSION) {
    return `This backup was saved by a newer version of the app (schema v${declaredVersion}, while this device supports up to v${CURRENT_BACKUP_SCHEMA_VERSION}). Update the app before comparing or restoring it.`;
  }
  const candidate = unwrapSnapshotCandidate(rec);
  if (!candidate) {
    return 'This backup could not be read because its contents are damaged or not a valid workspace snapshot.';
  }
  const candidateVersion = readDeclaredSchemaVersion(candidate, { legacyVersionField: true });
  if (candidateVersion !== null && candidateVersion > CURRENT_BACKUP_SCHEMA_VERSION) {
    return `This backup was saved by a newer version of the app (schema v${candidateVersion}, while this device supports up to v${CURRENT_BACKUP_SCHEMA_VERSION}). Update the app before comparing or restoring it.`;
  }
  if (!Array.isArray(candidate.animals)) {
    if (Array.isArray(candidate.animalPhotos) || Array.isArray(candidate.photos)) {
      return 'This appears to be a photos-only backup archive, so it cannot be compared animal-by-animal with your live herd.';
    }
    return 'This backup does not contain a readable animals list, so it cannot be compared safely.';
  }
  return null;
}

/**
 * Read-only comparison between the current live workspace snapshot and a backup snapshot.
 * Strictly matches animals by `id`. Exact counts are preserved even at 25,000+ records.
 */
export function compareWorkspaceSnapshots(
  live: WorkspaceSnapshot,
  backup: WorkspaceSnapshot
): SnapshotDiffSummary {
  const unreadable = detectUnreadableBackupReason(backup);
  if (unreadable) {
    return buildUnreadableSummary(live, unreadable);
  }

  const backupRecord = unwrapSnapshotCandidate(backup);
  const liveAnimals = Array.isArray(live.animals) ? live.animals : [];
  const backupAnimals = backupRecord && Array.isArray(backupRecord.animals) ? backupRecord.animals : [];

  const liveScan = scanAnimalsSinglePass(liveAnimals);
  const backupScan = scanAnimalsSinglePass(backupAnimals);

  const onlyInLive: SnapshotAnimalRef[] = [];
  liveScan.byId.forEach((ref, id) => {
    if (!backupScan.byId.has(id)) {
      onlyInLive.push(ref);
    }
  });
  if (onlyInLive.length > 1) onlyInLive.sort(compareAnimalRefs);

  const onlyInBackup: SnapshotAnimalRef[] = [];
  backupScan.byId.forEach((ref, id) => {
    if (!liveScan.byId.has(id)) {
      onlyInBackup.push(ref);
    }
  });
  if (onlyInBackup.length > 1) onlyInBackup.sort(compareAnimalRefs);

  const allSpecies = new Set<string>([
    ...liveScan.speciesCounts.keys(),
    ...backupScan.speciesCounts.keys(),
  ]);
  const speciesDeltas = Array.from(allSpecies)
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
    .map((species) => ({
      species,
      live: liveScan.speciesCounts.get(species) ?? 0,
      backup: backupScan.speciesCounts.get(species) ?? 0,
    }));

  const liveCount = liveAnimals.length;
  const backupCount = backupAnimals.length;

  return {
    liveAnimalCount: liveCount,
    backupAnimalCount: backupCount,
    deltaCount: backupCount - liveCount,
    liveNewestEditIso: findNewestSecondaryEditIso(
      live as unknown as Record<string, unknown>,
      liveScan.newestMs,
      liveScan.newestIso
    ),
    backupNewestEditIso: backupRecord
      ? findNewestSecondaryEditIso(backupRecord, backupScan.newestMs, backupScan.newestIso)
      : null,
    onlyInLive,
    onlyInBackup,
    speciesDeltas,
  };
}

/**
 * Formats the signed delta count with explicit words so state is never color-only.
 */
export function formatSignedAnimalDelta(delta: number): string {
  if (delta > 0) return `+${delta} would be added`;
  if (delta < 0) return `${delta} would be removed`;
  return '0 net change';
}

/**
 * Builds an honest plain-English Backup Health Drill result.
 * Legacy/unsealed/checksumless backups are NEVER labeled "Verified OK".
 */
export function buildBackupHealthDrillSummary(input: {
  backupKey: string;
  fileName: string;
  snapshot: WorkspaceSnapshot;
  schemaVersion: number;
  migratedFromVersion: number;
  checksumValid: boolean | null;
  sealState?: BackupJsonSealState | null;
  checkedAtIso: string;
}): BackupDrillSummary {
  const {
    backupKey,
    fileName,
    snapshot,
    schemaVersion,
    migratedFromVersion,
    checksumValid,
    sealState = null,
    checkedAtIso,
  } = input;

  const animalCount = Array.isArray(snapshot.animals) ? snapshot.animals.length : 0;
  const photoCount = Array.isArray(snapshot.animalPhotos) ? snapshot.animalPhotos.length : 0;
  const breedingCount = Array.isArray(snapshot.breedings) ? snapshot.breedings.length : 0;
  const careLogCount = Array.isArray(snapshot.careLogs) ? snapshot.careLogs.length : 0;
  const speciesSet = new Set<string>();
  const animalsList = Array.isArray(snapshot.animals) ? snapshot.animals : [];
  for (let i = 0; i < animalsList.length; i += 1) {
    const raw = animalsList[i];
    if (!raw || typeof raw !== 'object') continue;
    speciesSet.add(toSafeString(raw.species).trim() || 'Unknown');
  }
  const speciesCount = speciesSet.size;

  const dateLabel = formatShortDrillDate(checkedAtIso);

  if (checksumValid === false || sealState === 'mismatch') {
    return {
      backupKey,
      fileName,
      status: 'mismatch',
      headline: 'Check failed — damaged backup',
      detail:
        'The saved damage check did not match this backup’s contents. Do not rely on this copy; pick another backup.',
      animalCount,
      photoCount,
      breedingCount,
      careLogCount,
      speciesCount,
      schemaVersion,
      migratedFromVersion,
      verifiedOnIso: null,
    };
  }

  const isSealedAndVerified =
    checksumValid === true && sealState !== 'unsealed';

  if (!isSealedAndVerified) {
    return {
      backupKey,
      fileName,
      status: 'legacy_unsealed',
      headline: `Opened (Legacy / Unsealed — not verified) on ${dateLabel}`,
      detail:
        'This backup opened and parsed in memory, but it has no saved damage check (checksum/seal). Check the record counts carefully before relying on it.',
      animalCount,
      photoCount,
      breedingCount,
      careLogCount,
      speciesCount,
      schemaVersion,
      migratedFromVersion,
      verifiedOnIso: null,
    };
  }

  return {
    backupKey,
    fileName,
    status: 'verified',
    headline: `Verified OK on ${dateLabel}`,
    detail: `Parsed in memory and damage check passed (${animalCount} animal${animalCount === 1 ? '' : 's'}, ${photoCount} photo${photoCount === 1 ? '' : 's'}, ${breedingCount} breeding${breedingCount === 1 ? '' : 's'}, ${careLogCount} care log${careLogCount === 1 ? '' : 's'}).`,
    animalCount,
    photoCount,
    breedingCount,
    careLogCount,
    speciesCount,
    schemaVersion,
    migratedFromVersion,
    verifiedOnIso: checkedAtIso,
  };
}

export function formatShortDrillDate(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso.slice(0, 10) || 'today';
  return new Date(ms).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Safely reads saved Health Drill verification stamps from localStorage (fallback to empty map).
 */
export function loadBackupDrillStamps(): Record<string, StoredBackupDrillStamp> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(BACKUP_HEALTH_DRILL_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, StoredBackupDrillStamp> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const entry = v as Record<string, unknown>;
      if (
        typeof entry.backupKey === 'string' &&
        typeof entry.status === 'string' &&
        typeof entry.checkedAtIso === 'string' &&
        typeof entry.label === 'string'
      ) {
        result[k] = {
          backupKey: entry.backupKey,
          status: entry.status as BackupDrillStatus,
          checkedAtIso: entry.checkedAtIso,
          verifiedOnIso: typeof entry.verifiedOnIso === 'string' ? entry.verifiedOnIso : null,
          label: entry.label,
        };
      }
    }
    return result;
  } catch {
    return {};
  }
}

/**
 * Safely saves Health Drill verification stamps to localStorage (quota/private mode never crashes).
 */
export function saveBackupDrillStamp(stamp: StoredBackupDrillStamp): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const current = loadBackupDrillStamps();
    current[stamp.backupKey] = stamp;
    localStorage.setItem(BACKUP_HEALTH_DRILL_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Private browsing or quota full: keep in-memory result without crashing.
  }
}

/**
 * Removes a saved Health Drill stamp when its backup is deleted so storage stays tidy.
 */
export function removeBackupDrillStamp(backupKey: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const current = loadBackupDrillStamps();
    if (!(backupKey in current)) return;
    delete current[backupKey];
    localStorage.setItem(BACKUP_HEALTH_DRILL_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage errors safely.
  }
}
