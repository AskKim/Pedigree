/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Reads one JSON backup of the herd — current files and the legacy
 * Kotlin demo ones — one entity family at a time, behind `parseWorkspaceBackupJsonWithStamp`.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Every reader here is pure and defensive: a missing or malformed field becomes a default,
 * never a throw, and the whole document is validated before any reader sees it, so the entry
 * point can refuse a foreign or newer file by name. Moving a reader out of here must keep the
 * parsed snapshot byte-identical — compare `JSON.stringify(snapshot)` against the pre-split tree
 * for a legacy v3/v4 file and a current v5 one, not only the tests.
 */

import { assertSchemaNotFromBefore } from './models';
import { reconcileCarrierTraitLists } from './carrierGenetics';
import { formatTagMatches } from './formatTags';
import { formatGenotypeArray, parseGenotypeString } from './geneticsEngine';
import { Animal, AnimalPhoto, AnimalReservation, JournalEntry, WorkspaceSettings, WorkspaceTask, BreedingRecord, BreedingStatus, CageLocation, CareLog, CareLogType, ClientContact, assertSchemaNotFromFuture, FeedAllocation, FeedAllocationTargetType, FeedBatch, generateUuid, isAnimalArchived, JudgeAssignment, JudgeClubContact, JudgeExpense, LedgerEntry, MileageLog, readDeclaredSchemaVersion, millisToDateIso, normalizeAnimalStatus, normalizeBiologicalSex, normalizeBreedScheduleOverrides, normalizeCalendarSyncSettings, normalizeCrossbreedSettings, normalizeSpeciesHerdView, normalizeClientKind, normalizeCullKind, normalizeCurrencyCode, normalizeEarNumberUniqueness, normalizeFeedPurgeWindowDays, normalizeHousingUnitType, normalizeIgnoredConflicts, normalizeLedgerCategory, normalizeLedgerEntryType, normalizeLitterWeightMilestones, normalizeOwnershipType, normalizePalpationResult, normalizePeltGrade, normalizePreferredContactMethod, normalizeProcessingStatus, normalizeRecordStillbornOffspring, normalizeReservationStatus, normalizeRufusLevel, normalizeServiceFeeDirection, normalizeTargetWeightCurve, normalizeUltrasoundResult, normalizeWaitlistIntent, normalizeWaitlistStatus, normalizeWeatherForecastSettings, normalizeWeightUnit, normalizeYouthOrgType, normalizeYouthProjectFeedLogs, nowIsoUtc, PREDEFINED_SPECIES_PRESETS, ProcessingLog, YouthProjectBook, ShowEvent, SpeciesProfile, TaskCategory, TaskPriority, todayDateIso, YMD_DATE, WaitlistEntry, WoolHarvest } from './models';

import { normalizeCalendarImportSettings } from './calendarImportSettings';import { normalizeJournalEntry } from './journal';
import { normalizeJudgeAssignment, normalizeJudgeClubContact, normalizeJudgeExpense } from './judgeNotebook';
import { normalizeMileageLog } from './mileageTaxLog';
import { normalizeWoolHarvest } from './woolFiber';
import { mergeEnteredAnimalIdsWithResults, normalizeShowResults } from './showResults';
import { sanitizeSpeciesMemo } from './speciesMemo';
import { sanitizeCustomFieldDefinitions } from './customSpeciesFields';
import { normalizeTaskZone } from './taskZoneFilter';
import { isSafeRecordKey, MAX_JSON_BACKUP_BYTES, sanitizeColdKey, sanitizeCustomColors, sanitizePlainDictionary, sanitizePlainText, sanitizeSafeRasterImageDataUrl, sanitizeSingleLineText, utf8ByteLengthOverCap, validateUploadFileSize } from './inputSanitization';

/** The parsed document root plus the schema number the file itself declared. */
interface ParsedWorkspaceBackupHeader {
  raw: Record<string, unknown>;
  declaredSchemaVersion: number | null;
}

  const ts = nowIsoUtc();
  const isObj = (v: unknown): v is Record<string, unknown> =>
    Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  const backupFiniteNum = (v: unknown, fb = 0): number => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fb;
  };
  const backupFiniteNonNeg = (v: unknown, fb = 0): number => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : fb;
  };
  const safeId = (v: unknown): string => {
    if (typeof v !== 'string') return generateUuid();
    const clean = sanitizeSingleLineText(v, 140);
    return clean && isSafeRecordKey(clean) ? clean : generateUuid();
  };

/**
 * A `YYYY-MM-DD` date that really exists. `0000-00-00` and month 13 pass the shape test but not
 * this one, and an impossible date must not land as if the keeper had typed it.
 */
const validIsoDateOrBlank = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  const text = v.trim();
  if (!YMD_DATE.test(text)) return '';
  const [year, month, day] = text.split('-').map((part) => Number(part));
  if (year < 1800) return '';
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
    ? text
    : '';
};

/**
 * A row with no stamp of its own is dated by the file's export time, never by "now". Stamping an
 * old file with the current clock made it beat a newer local row in the merge, which silently
 * replaced the keeper's later edit with an older one.
 */
const stampOrFileStamp = (v: unknown, fileStamp: string): string =>
  typeof v === 'string' && v.trim() ? v.trim() : fileStamp;

/** Reads a backup format tag only when it is one the app writes. */
const readBackupFormat = (v: unknown): 'zip' | 'sqlite' | 'json' | undefined =>
  v === 'zip' || v === 'sqlite' || v === 'json' ? v : undefined;

/** Validates `lastBackupMeta` from a backup file; an invalid shape is ignored, not invented. */
const readLastBackupMeta = (v: unknown): WorkspaceSettings['lastBackupMeta'] => {
  if (!isObj(v)) return undefined;
  const exportedAtIso =
    typeof v.exportedAtIso === 'string' ? sanitizeSingleLineText(v.exportedAtIso, 64) : '';
  const format = readBackupFormat(v.format);
  if (!exportedAtIso || !format) return undefined;
  const fileName = typeof v.fileName === 'string' ? sanitizeSingleLineText(v.fileName, 260) : '';
  const contentFingerprint =
    typeof v.contentFingerprint === 'string'
      ? sanitizeSingleLineText(v.contentFingerprint, 128)
      : '';
  return {
    exportedAtIso,
    format,
    ...(fileName ? { fileName } : {}),
    ...(contentFingerprint ? { contentFingerprint } : {}),
  };
};

/** Validates `lastRestoreMeta` from a backup file; optional keys stay absent when unknown. */
const readLastRestoreMeta = (v: unknown): WorkspaceSettings['lastRestoreMeta'] => {
  if (!isObj(v)) return undefined;
  const restoredAtIso =
    typeof v.restoredAtIso === 'string' ? sanitizeSingleLineText(v.restoredAtIso, 64) : '';
  if (!restoredAtIso) return undefined;
  const fileName = typeof v.fileName === 'string' ? sanitizeSingleLineText(v.fileName, 260) : '';
  const format = readBackupFormat(v.format);
  return {
    restoredAtIso,
    ...(fileName ? { fileName } : {}),
    ...(format ? { format } : {}),
  };
};


/**
 * Validates the document envelope — BOM, size, JSON, format tag, schema version and a known
 * root collection — and returns the parsed root for every reader below.
 *
 * Each top-level collection (animals, speciesProfiles, speciesConfigs, cages, breedings, tasks,
 * careLogs, shows, animalPhotos, feedBatches, feedAllocations, ledgerEntries, processingLogs,
 * youthProjectBooks, woolHarvests, mileageLogs, journalEntries, judgeClubs, judgeAssignments,
 * judgeExpenses, clientContacts, waitlistEntries, animalReservations) is capped at 25,000 entries
 * before any record is mapped. 25,000 is far above a real herd and far below a phone-breaking
 * count: 25,000 mapped records are tens of MB.
 */
export function parseWorkspaceBackupHeader(jsonText: string): ParsedWorkspaceBackupHeader {
  const text = jsonText.charCodeAt(0) === 0xfeff ? jsonText.slice(1) : jsonText;
  const sizeCheck = validateUploadFileSize(
    'backup.json',
    utf8ByteLengthOverCap(text, MAX_JSON_BACKUP_BYTES),
    MAX_JSON_BACKUP_BYTES,
    'a JSON backup file'
  );
  if (!sizeCheck.ok) {
    throw new Error(sizeCheck.error);
  }
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text);
  } catch {
    // Keep SyntaxError so the UI still calls this a cut-short file, with clear words.
    throw new SyntaxError('Backup file is not valid JSON.');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Backup file is not a valid JSON object.');
  }
  // A backup written by a newer build can carry fields this build has never heard of. Parsing it
  // succeeds, and then the next save writes this build's own field list back — the newer data is
  // gone with no error to show for it. Refuse it by name while the file is still intact.
  // `version` is the schema number on a direct payload — including a legacy `pedigree-backup` one —
  // and the container-format revision on a vault envelope, which this parser refuses just below.
  const isEnvelopeRoot =
    formatTagMatches(raw.format, 'pedigree-vault-backup') ||
    (typeof raw.snapshot === 'object' && raw.snapshot !== null);
  // A file from another product can carry an `animals` or `settings` key too. A format tag that is
  // not one this app writes for a backup proves it is not ours, so refuse it before reading rows.
  const rawFormat = raw.format;
  if (
    typeof rawFormat === 'string' &&
    rawFormat.length > 0 &&
    !formatTagMatches(rawFormat, 'pedigree-backup') &&
    !formatTagMatches(rawFormat, 'pedigree-vault-backup')
  ) {
    throw new Error(
      'This backup file has a format this app does not read as a backup, so nothing was imported.'
    );
  }
  const declaredSchemaVersion = readDeclaredSchemaVersion(raw, {
    legacyVersionField: !isEnvelopeRoot,
  });
  assertSchemaNotFromFuture(declaredSchemaVersion, 'backup file');
  // The other end of the same rule: a v1 or v2 file predates every record shape read below, and
  // reading it would fill the gaps with defaults. It is refused whole while it is still intact.
  assertSchemaNotFromBefore(declaredSchemaVersion, 'backup file');

  if (formatTagMatches(raw.format, 'pedigree-vault-backup')) {
    throw new Error(
      'This file is a vault backup envelope. Restore it through the backup vault so its SHA-256 checksum is verified.'
    );
  }

  const hasKnownRootCollection =
    Array.isArray(raw.animals) ||
    Array.isArray(raw.speciesProfiles) ||
    Array.isArray(raw.speciesConfigs) ||
    (raw.settings && typeof raw.settings === 'object') ||
    (raw.profile && typeof raw.profile === 'object');
  if (!hasKnownRootCollection) {
    if (formatTagMatches(raw.format, 'pedigree-backup')) {
      throw new Error(
        'Backup JSON has no workspace records (missing animals, speciesProfiles, settings or profile collections).'
      );
    }
    throw new Error(
      'Backup JSON root structure is invalid (missing animals, speciesProfiles, or settings collections).'
    );
  }

  for (const [collection, value] of Object.entries(raw)) {
    if (Array.isArray(value) && value.length > 25_000) {
      throw new Error(
        `File "backup.json" holds ${value.length.toLocaleString('en-US')} ${collection} entries, over the 25,000 limit, so it was not imported and nothing was changed. Split the herd or remove old ${collection} records, then export again.`
      );
    }
  }
  return { raw, declaredSchemaVersion };
}

/** Normalizes the workspace settings, falling back to the current settings field by field. */
export function parseWorkspaceBackupSettings(
  raw: Record<string, unknown>,
  fallbackSettings: WorkspaceSettings,
  ts: string
): WorkspaceSettings {
  const rawSettingsCand = raw.settings ?? raw.profile;
  const rawSettings = isObj(rawSettingsCand) ? rawSettingsCand : {};
  const settings: WorkspaceSettings = {
    id: 'workspace_settings',
    workspaceName:
      sanitizeSingleLineText(
        rawSettings.workspaceName || rawSettings.warrenName,
        160
      ) ||
      fallbackSettings.workspaceName ||
      'My Workspace',
    breederName: sanitizeSingleLineText(rawSettings.breederName, 160) || fallbackSettings.breederName || '',
    preferredUnit: normalizeWeightUnit(rawSettings.preferredUnit, fallbackSettings.preferredUnit || 'lbs_oz'),
    currencyCode: normalizeCurrencyCode(rawSettings.currencyCode, fallbackSettings.currencyCode || 'USD'),
    defaultSpecies:
      sanitizeSingleLineText(rawSettings.defaultSpecies, 100) || fallbackSettings.defaultSpecies || 'Rabbit',
    pinnedLandingSpecies:
      rawSettings.pinnedLandingSpecies !== undefined
        ? sanitizeSingleLineText(rawSettings.pinnedLandingSpecies, 100)
        : fallbackSettings.pinnedLandingSpecies ?? '',
    defaultGenerations:
      rawSettings.defaultGenerations === 4 ||
      rawSettings.defaultGenerations === 5 ||
      rawSettings.defaultGenerations === 6
        ? rawSettings.defaultGenerations
        : 3,
    pedigreePreviewGenerations:
      rawSettings.pedigreePreviewGenerations === 3 ||
      rawSettings.pedigreePreviewGenerations === 4 ||
      rawSettings.pedigreePreviewGenerations === 5 ||
      rawSettings.pedigreePreviewGenerations === 6 ||
      rawSettings.pedigreePreviewGenerations === 7 ||
      rawSettings.pedigreePreviewGenerations === 8
        ? rawSettings.pedigreePreviewGenerations
        : fallbackSettings.pedigreePreviewGenerations,
    themeMode:
      rawSettings.themeMode === 'dark' || rawSettings.themeMode === 'light'
        ? rawSettings.themeMode
        : fallbackSettings.themeMode,
    customColors:
      rawSettings.customColors && typeof rawSettings.customColors === 'object'
        ? sanitizeCustomColors(rawSettings.customColors) ?? fallbackSettings.customColors
        : fallbackSettings.customColors,
    imageOptimizationPreset:
      rawSettings.imageOptimizationPreset === 'compact' ||
      rawSettings.imageOptimizationPreset === 'balanced' ||
      rawSettings.imageOptimizationPreset === 'high_detail'
        ? rawSettings.imageOptimizationPreset
        : fallbackSettings.imageOptimizationPreset || 'balanced',
    workspaceNameOnboarded:
      typeof rawSettings.workspaceNameOnboarded === 'boolean'
        ? rawSettings.workspaceNameOnboarded
        : fallbackSettings.workspaceNameOnboarded ?? true,
    setupCompletedAt:
      typeof rawSettings.setupCompletedAt === 'string' && rawSettings.setupCompletedAt.trim()
        ? sanitizeSingleLineText(rawSettings.setupCompletedAt, 40)
        : fallbackSettings.setupCompletedAt,
    initialWorkspaceMode:
      rawSettings.initialWorkspaceMode === 'sample' ||
      rawSettings.initialWorkspaceMode === 'empty' ||
      rawSettings.initialWorkspaceMode === 'import'
        ? rawSettings.initialWorkspaceMode
        : fallbackSettings.initialWorkspaceMode,
    ignoredTaskIds: Array.isArray(rawSettings.ignoredTaskIds)
      ? rawSettings.ignoredTaskIds
          .filter((taskId: unknown): taskId is string => typeof taskId === 'string')
          .map((taskId: string) => sanitizeSingleLineText(taskId, 120))
          .filter(Boolean)
      : fallbackSettings.ignoredTaskIds ?? [],
    dismissedTaskGroupKeys:
      rawSettings.dismissedTaskGroupKeys &&
      typeof rawSettings.dismissedTaskGroupKeys === 'object'
        ? sanitizePlainDictionary<string | string[]>(rawSettings.dismissedTaskGroupKeys, (val) => {
            if (typeof val === 'string') return sanitizeSingleLineText(val, 200);
            if (Array.isArray(val)) {
              return val
                .filter((groupKey): groupKey is string => typeof groupKey === 'string')
                .map((groupKey) => sanitizeSingleLineText(groupKey, 200))
                .filter(Boolean);
            }
            return undefined;
          })
        : fallbackSettings.dismissedTaskGroupKeys ?? {},
    dismissedMemoAlertSignatures:
      rawSettings.dismissedMemoAlertSignatures &&
      typeof rawSettings.dismissedMemoAlertSignatures === 'object'
        ? sanitizePlainDictionary<string>(rawSettings.dismissedMemoAlertSignatures, (val) =>
            typeof val === 'string' ? sanitizeSingleLineText(val, 200) : undefined
          )
        : fallbackSettings.dismissedMemoAlertSignatures ?? {},
    allSpeciesMemoText:
      rawSettings.allSpeciesMemoText !== undefined
        ? sanitizeSpeciesMemo(rawSettings.allSpeciesMemoText)
        : fallbackSettings.allSpeciesMemoText ?? '',
    allSpeciesMemoUpdatedAt:
      rawSettings.allSpeciesMemoUpdatedAt !== undefined
        ? sanitizeSingleLineText(rawSettings.allSpeciesMemoUpdatedAt, 40) || undefined
        : fallbackSettings.allSpeciesMemoUpdatedAt,
    speciesHubBlockOrder:
      rawSettings.speciesHubBlockOrder &&
      typeof rawSettings.speciesHubBlockOrder === 'object'
        ? sanitizePlainDictionary(rawSettings.speciesHubBlockOrder, (val) =>
            Array.isArray(val)
              ? [...new Set(val.filter((x): x is 'tasks'|'breedings'|'cages'|'feed'|'shows' =>
                  x === 'tasks' || x === 'breedings' || x === 'cages' || x === 'feed' || x === 'shows'))]
              : undefined
          )
        : fallbackSettings.speciesHubBlockOrder ?? {},
    speciesHerdView:
      rawSettings.speciesHerdView && typeof rawSettings.speciesHerdView === 'object'
        ? normalizeSpeciesHerdView(rawSettings.speciesHerdView)
        : fallbackSettings.speciesHerdView ?? {},
    includePhotoOnPedigree:
      typeof rawSettings.includePhotoOnPedigree === 'boolean'
        ? rawSettings.includePhotoOnPedigree
        : fallbackSettings.includePhotoOnPedigree ?? false,
    breederLogoDataUrl:
      rawSettings.breederLogoDataUrl === ''
        ? undefined
        : sanitizeSafeRasterImageDataUrl(rawSettings.breederLogoDataUrl) ||
          fallbackSettings.breederLogoDataUrl,
    breederEmail:
      rawSettings.breederEmail !== undefined
        ? sanitizeSingleLineText(rawSettings.breederEmail, 160) || undefined
        : fallbackSettings.breederEmail,
    breederPhone:
      rawSettings.breederPhone !== undefined
        ? sanitizeSingleLineText(rawSettings.breederPhone, 80) || undefined
        : fallbackSettings.breederPhone,
    breederAddress:
      rawSettings.breederAddress !== undefined
        ? sanitizeSingleLineText(rawSettings.breederAddress, 180) || undefined
        : fallbackSettings.breederAddress,
    breederLocation:
      rawSettings.breederLocation !== undefined
        ? sanitizeSingleLineText(rawSettings.breederLocation, 160) || undefined
        : fallbackSettings.breederLocation,
    breederZip:
      rawSettings.breederZip !== undefined
        ? sanitizeSingleLineText(rawSettings.breederZip, 40) || undefined
        : fallbackSettings.breederZip,
    breederCountry:
      rawSettings.breederCountry !== undefined
        ? sanitizeSingleLineText(rawSettings.breederCountry, 100) || undefined
        : fallbackSettings.breederCountry,
    breederWebsite:
      rawSettings.breederWebsite !== undefined
        ? sanitizeSingleLineText(rawSettings.breederWebsite, 300) || undefined
        : fallbackSettings.breederWebsite,
    showcaseTagline:
      rawSettings.showcaseTagline !== undefined
        ? sanitizeSingleLineText(rawSettings.showcaseTagline, 240) || undefined
        : fallbackSettings.showcaseTagline,
    calendarImport: rawSettings.calendarImport
      ? normalizeCalendarImportSettings(rawSettings.calendarImport)
      : undefined,
    calendarSync: normalizeCalendarSyncSettings(
      rawSettings.calendarSync ?? fallbackSettings.calendarSync
    ),
    weatherForecast: normalizeWeatherForecastSettings(
      rawSettings.weatherForecast ?? fallbackSettings.weatherForecast
    ),
    autoOffloadRetiredToOpfs:
      typeof rawSettings.autoOffloadRetiredToOpfs === 'boolean'
        ? rawSettings.autoOffloadRetiredToOpfs
        : fallbackSettings.autoOffloadRetiredToOpfs ?? false,
    feedTagPurgeWindowDays: normalizeFeedPurgeWindowDays(
      rawSettings.feedTagPurgeWindowDays,
      fallbackSettings.feedTagPurgeWindowDays ?? 60
    ),
    enableJudgeNotebook:
      typeof rawSettings.enableJudgeNotebook === 'boolean'
        ? rawSettings.enableJudgeNotebook
        : fallbackSettings.enableJudgeNotebook ?? false,
    showShowBreederTerms:
      typeof rawSettings.showShowBreederTerms === 'boolean'
        ? rawSettings.showShowBreederTerms
        : fallbackSettings.showShowBreederTerms ?? true,
    lastBackupMeta:
      readLastBackupMeta(rawSettings.lastBackupMeta) ?? fallbackSettings.lastBackupMeta,
    lastRestoreMeta:
      readLastRestoreMeta(rawSettings.lastRestoreMeta) ?? fallbackSettings.lastRestoreMeta,
    backupReminderSnoozedUntilMs:
      typeof rawSettings.backupReminderSnoozedUntilMs === 'number' &&
      Number.isFinite(rawSettings.backupReminderSnoozedUntilMs)
        ? rawSettings.backupReminderSnoozedUntilMs
        : fallbackSettings.backupReminderSnoozedUntilMs,
    updatedAt: sanitizeSingleLineText(rawSettings.updatedAt || ts, 64) || ts,
  };

  // A field written by a newer build stays on the settings object, so a save keeps it.
  for (const key of Object.keys(rawSettings)) {
    if (key in settings || key === '_rev' || key === 'warrenName' || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (rawSettings[key] !== undefined) (settings as unknown as Record<string, unknown>)[key] = rawSettings[key];
  }
  return settings;
}

/** Normalizes the species profiles, or the shipped presets when the file has none. */
export function parseWorkspaceBackupSpeciesProfiles(
  raw: Record<string, unknown>,
  ts: string
): SpeciesProfile[] {
  const rawSpeciesList: Record<string, unknown>[] = (Array.isArray(raw.speciesProfiles)
    ? raw.speciesProfiles
    : Array.isArray(raw.speciesConfigs)
    ? raw.speciesConfigs
    : []
  ).filter(isObj);

  const speciesProfiles: SpeciesProfile[] =
    rawSpeciesList.length > 0
      ? rawSpeciesList
          .map((item: Record<string, unknown>, idx: number) => {
            const maturity = backupFiniteNonNeg(item.maturityDays, 0);
            const juniorAgeMonths = backupFiniteNonNeg(item.juniorAgeMonths, 0);
            return {
              id: safeId(item.id),
              name: sanitizeSingleLineText(item.name, 180) || 'Rabbit',
              sortOrder: backupFiniteNum(item.sortOrder, idx),
              defaultAnimalPrefix: sanitizeSingleLineText(item.defaultAnimalPrefix || '', 40),
              preferredUnit: (
                item.preferredUnit === 'lbs_oz' ||
                item.preferredUnit === 'lbs' ||
                item.preferredUnit === 'grams' ||
                item.preferredUnit === 'kg'
                  ? item.preferredUnit
                  : undefined
              ) as SpeciesProfile['preferredUnit'],
              memoText: sanitizeSpeciesMemo(item.memoText),
              memoUpdatedAt: typeof item.memoUpdatedAt === 'string' ? item.memoUpdatedAt : '',
              gestationDays: backupFiniteNonNeg(item.gestationDays, 31) || 31,
              rebreedDaysAfterBirth: backupFiniteNonNeg(item.rebreedDaysAfterBirth, 28),
              weanDaysAfterBirth: backupFiniteNonNeg(item.weanDaysAfterBirth, 42),
              maturityDays: maturity > 0 ? maturity : undefined,
              juniorAgeMonths: juniorAgeMonths > 0 ? juniorAgeMonths : undefined,
              birthEventLabel: sanitizeSingleLineText(item.birthEventLabel, 80) || 'Kindling',
              maleLabel: sanitizeSingleLineText(item.maleLabel, 80) || 'Buck',
              femaleLabel: sanitizeSingleLineText(item.femaleLabel, 80) || 'Doe',
              offspringLabel: sanitizeSingleLineText(item.offspringLabel, 80) || 'Kit',
              exampleBreeds: Array.isArray(item.exampleBreeds)
                ? item.exampleBreeds
                    .filter((b: unknown): b is string => typeof b === 'string')
                    .map((b: string) => sanitizeSingleLineText(b, 120))
                    .filter(Boolean)
                : [],
              milestones: Array.isArray(item.milestones)
                ? item.milestones.filter(isObj).map((m: Record<string, unknown>) => ({
                    label: sanitizeSingleLineText(m.label, 120) || 'Care Check',
                    relativeTo: (
                      m.relativeTo === 'AFTER_BRED' || m.relativeTo === 'AFTER_BREEDING'
                        ? 'AFTER_BRED'
                        : m.relativeTo === 'AFTER_BIRTH'
                        ? 'AFTER_BIRTH'
                        : 'BEFORE_BIRTH'
                    ) as 'AFTER_BRED' | 'AFTER_BIRTH' | 'BEFORE_BIRTH',
                    daysOffset: backupFiniteNum(m.daysOffset, 0),
                    category: (m.category as TaskCategory) || 'Care',
                    priority: (m.priority as TaskPriority) || 'Normal',
                  }))
                : [],
              breedOverrides: normalizeBreedScheduleOverrides(
                Array.isArray(item.breedOverrides)
                  ? item.breedOverrides.filter(isObj).map((ov: Record<string, unknown>) => ({
                      ...ov,
                      breed: sanitizeSingleLineText(ov.breed, 120),
                      milestoneOverrides: Array.isArray(ov.milestoneOverrides)
                        ? ov.milestoneOverrides.filter(isObj).map((mo: Record<string, unknown>) => ({
                            label: sanitizeSingleLineText(mo.label, 120),
                            daysOffset: mo.daysOffset,
                          }))
                        : undefined,
                    }))
                  : []
              ),
              targetWeightCurve: normalizeTargetWeightCurve(item.targetWeightCurve),
              crossbreed: normalizeCrossbreedSettings(item.crossbreed),
              earNumberUniqueness: normalizeEarNumberUniqueness(item.earNumberUniqueness),
              recordStillbornOffspring: normalizeRecordStillbornOffspring(
                item.recordStillbornOffspring
              ),
              ...(() => {
                const parsedCustomFields = sanitizeCustomFieldDefinitions(item.customFields);
                return parsedCustomFields.length > 0 ? { customFields: parsedCustomFields } : {};
              })(),
              createdAt: typeof item.createdAt === 'string' && item.createdAt ? item.createdAt : ts,
              updatedAt: typeof item.updatedAt === 'string' && item.updatedAt ? item.updatedAt : ts,
            };
          })
          .sort(
            (a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999) || a.name.localeCompare(b.name)
          )
      : PREDEFINED_SPECIES_PRESETS.map((p, idx) => ({
          ...p,
          sortOrder: idx,
          createdAt: ts,
          updatedAt: ts,
        }));

  return speciesProfiles;
}

/** The longest animal name a restore keeps; longer than any name the app itself can show. */
const MAX_RESTORED_NAME_CHARS = 20_000;

/** Normalizes every animal record, upgrading legacy `earTag`, epoch dates and `Buck`/`Doe`. */
export function parseWorkspaceBackupAnimals(
  raw: Record<string, unknown>,
  ts: string,
  warnings: string[] = []
): Animal[] {
  const fileStamp = stampOrFileStamp(raw.exportedAtIsoUtc, ts);
  let unreadableWeights = 0;
  let invalidDates = 0;
  let shortenedNames = 0;
  /**
   * The editor keeps whatever name it is given and the spreadsheet reader keeps a name cell whole,
   * so the restore is the only door that cut one: a 195-character name came back at 140 with the
   * keeper's trailing emoji gone. The cap stays (a file may hold anything), and a name past it is
   * counted so the restore can say what it shortened.
   */
  const readName = (value: unknown): string => {
    if (typeof value === 'string' && value.length > MAX_RESTORED_NAME_CHARS) shortenedNames++;
    return sanitizeSingleLineText(value, MAX_RESTORED_NAME_CHARS);
  };
  const readWeight = (v: unknown): number => {
    if (v === null || v === undefined || v === '') return 0;
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0) return n;
    unreadableWeights++;
    return 0;
  };
  const animals: Animal[] = (Array.isArray(raw.animals) ? raw.animals : [])
    .filter(isObj)
    .map((a: Record<string, unknown>) => {
      const speciesName = sanitizeSingleLineText(a.species, 100) || 'Rabbit';
      const genoArray = Array.isArray(a.genotype)
        ? a.genotype.filter(isObj).flatMap((g) => {
            const locus = sanitizeSingleLineText(g.locus, 24);
            const allele1 = sanitizeSingleLineText(g.allele1, 24);
            const allele2 = sanitizeSingleLineText(g.allele2, 24);
            return locus && allele1 && allele2 &&
              String(g.locus).length <= 24 && String(g.allele1).length <= 24 && String(g.allele2).length <= 24
              ? [{ locus, allele1, allele2 }] : [];
          }).slice(0, 64)
        : parseGenotypeString(
            typeof a.genotype === 'string' ? a.genotype : typeof a.genotypeRaw === 'string' ? a.genotypeRaw : '',
            speciesName
          );
      const genoStr =
        typeof a.genotypeRaw === 'string' && a.genotypeRaw
          ? sanitizeSingleLineText(a.genotypeRaw, 200)
          : typeof a.genotype === 'string'
          ? sanitizeSingleLineText(a.genotype, 200)
          : formatGenotypeArray(genoArray);

      const carriers = reconcileCarrierTraitLists(
        a.suspectedCarrierOf,
        a.confirmedCarrierOf,
        a.clearedCarrierOf
      );

      const status = normalizeAnimalStatus(
        typeof a.status === 'string' ? a.status : undefined,
        typeof a.archived === 'boolean' ? a.archived : undefined
      );
      const birthMillis = backupFiniteNonNeg(a.birthDateMillis, 0);

      const animal: Animal = {
        id: safeId(a.id),
        tattoo: sanitizeSingleLineText(a.tattoo ?? a.earTag ?? '', 80),
        // A missing name stays empty on purpose: the import gate needs to see that the record
        // names no animal, and "Unnamed" hid exactly that from it.
        name: readName(a.name),
        species: speciesName,
        breed: sanitizeSingleLineText(a.breed || '', 120),
        variety: sanitizeSingleLineText(a.variety || '', 120),
        sex: normalizeBiologicalSex(typeof a.sex === 'string' && a.sex ? a.sex : 'Unknown'),
        status,
        archived:
          typeof a.archived === 'boolean' ? a.archived : isAnimalArchived({ status }),
        needsAttention: Boolean(a.needsAttention),
        // Fields this reader did not know about used to vanish on the way back with no warning. The
        // every-field check (backup-keeps-every-field) now names any such field.
        needsFixLater: Boolean(a.needsFixLater),
        ignoredConflicts: normalizeIgnoredConflicts(a.ignoredConflicts),
        birthDateIso: (() => {
          const declared = validIsoDateOrBlank(a.birthDateIso);
          if (declared) return declared;
          if (typeof a.birthDateIso === 'string' && a.birthDateIso.trim()) invalidDates++;
          return validIsoDateOrBlank(millisToDateIso(birthMillis));
        })(),
        weanedDateIso: validIsoDateOrBlank(a.weanedDateIso) || undefined,
        weightGrams: readWeight(a.weightGrams),
        genotype: genoArray,
        genotypeRaw: genoStr,
        rufusLevel: normalizeRufusLevel(a.rufusLevel),
        suspectedCarrierOf: carriers.suspectedCarrierOf,
        confirmedCarrierOf: carriers.confirmedCarrierOf,
        clearedCarrierOf: carriers.clearedCarrierOf,
        registrationNumber: sanitizeSingleLineText(a.registrationNumber || '', 100),
        grandChampionNumber: sanitizeSingleLineText(a.grandChampionNumber || '', 100),
        legsCount: Math.round(backupFiniteNonNeg(a.legsCount, 0)),
        cageLocation: sanitizeSingleLineText(a.cageLocation || '', 120),
        breederName: sanitizeSingleLineText(a.breederName || '', 160),
        ownerName: sanitizeSingleLineText(a.ownerName || '', 140),
        ownershipType: normalizeOwnershipType(a.ownershipType, 'Owned'),
        culled: Boolean(a.culled),
        cullKind: a.culled
          ? normalizeCullKind(typeof a.cullKind === 'string' ? a.cullKind : '')
          : undefined,
        cullDateIso: sanitizeSingleLineText(a.cullDateIso || '', 32),
        cullReason: sanitizeSingleLineText(a.cullReason || '', 300),
        deceasedDateIso: sanitizeSingleLineText(a.deceasedDateIso || '', 32),
        deathCause: sanitizeSingleLineText(a.deathCause || '', 300),
        soldDateIso: sanitizeSingleLineText(a.soldDateIso || '', 32),
        salePriceCents: Math.round(backupFiniteNonNeg(a.salePriceCents, 0)),
        purchaseCostCents: Math.round(backupFiniteNonNeg(a.purchaseCostCents, 0)),
        buyerName: sanitizeSingleLineText(a.buyerName || '', 140),
        forSale:
          typeof a.forSale === 'boolean' &&
          status !== 'Sold' &&
          status !== 'Deceased' &&
          status !== 'Archived'
            ? a.forSale
            : false,
        askingPriceCents: Math.round(backupFiniteNonNeg(a.askingPriceCents, 0)),
        saleNotes: sanitizePlainText(a.saleNotes || '', 2_000),
        sireId: typeof a.sireId === 'string' && isSafeRecordKey(a.sireId) ? a.sireId : '',
        damId: typeof a.damId === 'string' && isSafeRecordKey(a.damId) ? a.damId : '',
        notes: sanitizePlainText(a.notes || '', 20_000),
        importShowName: sanitizeSingleLineText(a.importShowName || '', 160) || undefined,
        importShowAward: sanitizeSingleLineText(a.importShowAward || '', 160) || undefined,
        offloadedColdKey: sanitizeColdKey(a.offloadedColdKey) || undefined,
        offloadedAtIso: sanitizeSingleLineText(a.offloadedAtIso || '', 64) || undefined,
        // DEF-DEL-INUSE (delete-marker-survives-restore): a restored file must keep the marker that a
        // delete left, or the certificate and the pedigree go back to reading a record that is gone.
        deletedAtIso: sanitizeSingleLineText(a.deletedAtIso || '', 64) || undefined,
        createdAt: stampOrFileStamp(a.createdAt, fileStamp),
        updatedAt: stampOrFileStamp(a.updatedAt, fileStamp),
      };
      // A field written by a newer build stays on the animal, so save and export keep it.
      for (const key of Object.keys(a)) {
        if (key in animal || key === '_rev' || key === 'status' || key === 'birthDateMillis' || key === 'earTag' || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
        if (a[key] !== undefined) (animal as unknown as Record<string, unknown>)[key] = a[key];
      }
      return animal;
    });

  // Two rows with the same id inside one file: the database keeps the last one, so the import
  // must count one record and say so, not report two and store one.
  const byId = new Map<string, Animal>();
  for (const animal of animals) byId.set(animal.id, animal);
  const duplicateIds = animals.length - byId.size;
  if (duplicateIds > 0) {
    warnings.push(
      `${duplicateIds} record id(s) appeared more than once in the file; the last copy of each was kept. Check them after restore.`
    );
  }
  if (invalidDates > 0) {
    warnings.push(
      `${invalidDates} birth date(s) could not be read and were left blank. Fill them in later.`
    );
  }
  if (shortenedNames > 0) {
    warnings.push(`${shortenedNames} long animal name(s) were shortened. Check them after restore.`);
  }
  if (unreadableWeights > 0) {
    warnings.push(`${unreadableWeights} weight(s) were not numbers and were set to 0. Type them again later.`);
  }

  return Array.from(byId.values());
}

/** Housing, breeding, task, care, show and photo records, linked through `animalById`. */
export function parseWorkspaceBackupHerdRecords(
  raw: Record<string, unknown>,
  ts: string,
  animalById: Map<string, Animal>,
  settings: WorkspaceSettings
): {
  cages: CageLocation[];
  breedings: BreedingRecord[];
  tasks: WorkspaceTask[];
  careLogs: CareLog[];
  shows: ShowEvent[];
  animalPhotos: AnimalPhoto[];
} {
  const cages: CageLocation[] = (Array.isArray(raw.cages) ? raw.cages : [])
    .filter(isObj)
    .map((c: Record<string, unknown>) => {
      const unitType = normalizeHousingUnitType(c.unitType);
      const feedLotName = sanitizeSingleLineText(c.feedLotName || '', 120);
      const feedStockRemaining = backupFiniteNonNeg(c.feedStockRemaining, 0);
      const feedStockUnit = sanitizeSingleLineText(c.feedStockUnit || '', 30);
      const dailyRationNote = sanitizeSingleLineText(c.dailyRationNote || '', 120);
      const feedLowThreshold = backupFiniteNonNeg(c.feedLowThreshold, 0);
      const maintenanceIntervalDays = Math.min(
        3650,
        Math.round(backupFiniteNonNeg(c.maintenanceIntervalDays, 0))
      );
      const maintenanceTaskLabel = sanitizeSingleLineText(c.maintenanceTaskLabel || '', 120);
      const rawLastMaint =
        typeof c.lastMaintenanceDateIso === 'string' ? c.lastMaintenanceDateIso.trim() : '';
      const lastMaintenanceDateIso = YMD_DATE.test(rawLastMaint) ? rawLastMaint : '';

      return {
        id: safeId(c.id),
        species: sanitizeSingleLineText(c.species, 100) || 'Rabbit',
        label: sanitizeSingleLineText(c.label || '', 120),
        section: sanitizeSingleLineText(c.section || '', 120),
        capacity: Math.max(1, Math.round(backupFiniteNonNeg(c.capacity, 1))),
        notes: sanitizePlainText(c.notes || '', 10_000),
        ...(unitType ? { unitType } : {}),
        ...(feedLotName ? { feedLotName } : {}),
        ...(feedStockRemaining > 0 ? { feedStockRemaining } : {}),
        ...(feedStockUnit ? { feedStockUnit } : {}),
        ...(dailyRationNote ? { dailyRationNote } : {}),
        ...(feedLowThreshold > 0 ? { feedLowThreshold } : {}),
        ...(maintenanceIntervalDays > 0 ? { maintenanceIntervalDays } : {}),
        ...(maintenanceTaskLabel ? { maintenanceTaskLabel } : {}),
        ...(lastMaintenanceDateIso ? { lastMaintenanceDateIso } : {}),
        createdAt: typeof c.createdAt === 'string' && c.createdAt ? c.createdAt : ts,
        updatedAt: typeof c.updatedAt === 'string' && c.updatedAt ? c.updatedAt : ts,
      };
    });

  const mapLegacyBreedingStatus = (st: string): BreedingStatus => {
    if (st === 'Confirmed Pregnant' || st === 'Palpated Positive') return 'Palpated Positive';
    if (['Kindled', 'Kidded', 'Lambed', 'Farrowed', 'Calved', 'Born'].includes(st)) return 'Born';
    if (st === 'Planned' || st === 'Weaned' || st === 'Missed') return st;
    return 'Bred';
  };

  const breedings: BreedingRecord[] = (Array.isArray(raw.breedings) ? raw.breedings : [])
    .filter(isObj)
    .map((b: Record<string, unknown>) => {
      const sireId = typeof b.sireId === 'string' && isSafeRecordKey(b.sireId) ? b.sireId : '';
      const damId = typeof b.damId === 'string' && isSafeRecordKey(b.damId) ? b.damId : '';
      const inferredSpecies =
        sanitizeSingleLineText(b.species, 100) ||
        animalById.get(damId)?.species ||
        animalById.get(sireId)?.species ||
        'Rabbit';
      return {
        id: safeId(b.id),
        species: inferredSpecies,
        sireId,
        damId,
        sireName: sanitizeSingleLineText(b.sireName, 140) || animalById.get(sireId)?.name || '',
        damName: sanitizeSingleLineText(b.damName, 140) || animalById.get(damId)?.name || '',
        bredDateIso:
          (typeof b.bredDateIso === 'string' && b.bredDateIso) ||
          millisToDateIso(backupFiniteNonNeg(b.bredDateMillis, 0)),
        expectedDueDateIso:
          (typeof b.expectedDueDateIso === 'string' && b.expectedDueDateIso) ||
          millisToDateIso(backupFiniteNonNeg(b.expectedDueDateMillis, 0)),
        actualBirthDateIso:
          (typeof b.actualBirthDateIso === 'string' && b.actualBirthDateIso) ||
          millisToDateIso(backupFiniteNonNeg(b.actualKindleDateMillis, 0)),
        projectedCoiPercent: backupFiniteNonNeg(b.projectedCoiPercent, 0),
        liveCount: Math.round(backupFiniteNonNeg(b.liveCount, 0)),
        stillbornCount: Math.round(backupFiniteNonNeg(b.stillbornCount, 0)),
        fosteredCount: Math.round(backupFiniteNum(b.fosteredCount, 0)),
        weanedCount: Math.round(backupFiniteNonNeg(b.weanedCount, 0)),
        weanedDateIso: sanitizeSingleLineText(b.weanedDateIso || '', 32),
        offspringCreated: Boolean(b.offspringCreated),
        status: mapLegacyBreedingStatus(String(b.status || 'Bred')),
        serviceFeeCents: Math.round(backupFiniteNonNeg(b.serviceFeeCents, 0)),
        serviceFeeDirection: normalizeServiceFeeDirection(b.serviceFeeDirection),
        ultrasoundDateIso: sanitizeSingleLineText(b.ultrasoundDateIso || '', 32),
        ultrasoundResult: normalizeUltrasoundResult(b.ultrasoundResult),
        ultrasoundFetalCount: Math.round(backupFiniteNonNeg(b.ultrasoundFetalCount, 0)),
        ultrasoundProjectedDueIso: sanitizeSingleLineText(b.ultrasoundProjectedDueIso || '', 32),
        palpationResult: normalizePalpationResult(b.palpationResult),
        palpationDateIso: sanitizeSingleLineText(b.palpationDateIso || '', 32),
        litterWeightMilestones: normalizeLitterWeightMilestones(b.litterWeightMilestones),
        notes: sanitizePlainText(b.notes || '', 20_000),
        createdAt: typeof b.createdAt === 'string' && b.createdAt ? b.createdAt : ts,
        updatedAt: typeof b.updatedAt === 'string' && b.updatedAt ? b.updatedAt : ts,
      };
    });

  const tasks: WorkspaceTask[] = (Array.isArray(raw.tasks) ? raw.tasks : [])
    .filter(isObj)
    .map((t: Record<string, unknown>) => {
      const linkedAnimalId =
        typeof t.linkedAnimalId === 'string' && isSafeRecordKey(t.linkedAnimalId)
          ? t.linkedAnimalId
          : '';
      const inferredSpecies =
        sanitizeSingleLineText(t.species, 100) ||
        animalById.get(linkedAnimalId)?.species ||
        settings.defaultSpecies ||
        'Rabbit';
      const startDateIso = validIsoDateOrBlank(t.startDateIso);
      const assigneeZone = normalizeTaskZone(t.assigneeZone);
      return {
        id: safeId(t.id),
        species: inferredSpecies,
        title: sanitizeSingleLineText(t.title, 200) || 'Task',
        category: (t.category as TaskCategory) || 'Care',
        priority: (t.priority as TaskPriority) || 'Normal',
        ...(startDateIso ? { startDateIso } : {}),
        dueDateIso:
          (typeof t.dueDateIso === 'string' && t.dueDateIso) ||
          millisToDateIso(backupFiniteNonNeg(t.dueDateMillis, 0)),
        linkedAnimalId,
        linkedAnimalName: sanitizeSingleLineText(t.linkedAnimalName || '', 140),
        linkedBreedingId:
          typeof t.linkedBreedingId === 'string' && isSafeRecordKey(t.linkedBreedingId)
            ? t.linkedBreedingId
            : '',
        ...(assigneeZone ? { assigneeZone } : {}),
        completed: Boolean(t.completed),
        createdAt: typeof t.createdAt === 'string' && t.createdAt ? t.createdAt : ts,
        updatedAt: typeof t.updatedAt === 'string' && t.updatedAt ? t.updatedAt : ts,
      };
    });

  const careLogs: CareLog[] = (Array.isArray(raw.careLogs) ? raw.careLogs : [])
    .filter(isObj)
    .map((l: Record<string, unknown>) => {
      const animalId =
        typeof l.animalId === 'string' && isSafeRecordKey(l.animalId) ? l.animalId : '';
      const rawScale = l.bodyConditionScale;
      const bodyConditionScale =
        rawScale === 5 || rawScale === '5' || rawScale === '1-5' || rawScale === '1–5'
          ? 5
          : rawScale === 9 || rawScale === '9' || rawScale === '1-9' || rawScale === '1–9'
            ? 9
            : undefined;
      return {
        id: safeId(l.id),
        species:
          sanitizeSingleLineText(l.species, 100) || animalById.get(animalId)?.species || 'Rabbit',
        animalId,
        dateIso:
          (typeof l.dateIso === 'string' && l.dateIso) ||
          millisToDateIso(backupFiniteNonNeg(l.dateMillis, 0)),
        type: (l.type as CareLogType) || 'Weight Check',
        title: sanitizeSingleLineText(l.title || '', 200),
        weightGrams: Math.round(backupFiniteNonNeg(l.weightGrams, 0)),
        showLegEarned: Boolean(l.showLegEarned),
        medicationName: sanitizeSingleLineText(l.medicationName || '', 140),
        dosage: sanitizeSingleLineText(l.dosage || '', 100),
        administrationRoute: sanitizeSingleLineText(l.administrationRoute || '', 100),
        withdrawalDays: Math.round(backupFiniteNonNeg(l.withdrawalDays, 0)),
        withdrawalClearDateIso: sanitizeSingleLineText(l.withdrawalClearDateIso || '', 32),
        bodyConditionScore: backupFiniteNonNeg(l.bodyConditionScore, 0),
        ...(bodyConditionScale !== undefined ? { bodyConditionScale } : {}),
        famachaScore: Math.round(backupFiniteNonNeg(l.famachaScore, 0)),
        fecalEggCount: Math.round(backupFiniteNonNeg(l.fecalEggCount, 0)),
        ultrasoundResult: normalizeUltrasoundResult(l.ultrasoundResult),
        ultrasoundFetalCount: Math.round(backupFiniteNonNeg(l.ultrasoundFetalCount, 0)),
        notes: sanitizePlainText(l.notes || '', 20_000),
        createdAt: typeof l.createdAt === 'string' && l.createdAt ? l.createdAt : ts,
        updatedAt: typeof l.updatedAt === 'string' && l.updatedAt ? l.updatedAt : ts,
      };
    });

  const shows: ShowEvent[] = (Array.isArray(raw.shows) ? raw.shows : [])
    .filter(isObj)
    .map((s: Record<string, unknown>) => {
      const enteredIds = Array.isArray(s.enteredAnimalIds)
        ? s.enteredAnimalIds
            .filter((enteredId: unknown): enteredId is string => typeof enteredId === 'string' && isSafeRecordKey(enteredId))
            .map((enteredId: string) => sanitizeSingleLineText(enteredId, 140))
            .filter(Boolean)
        : [];
      const firstEntered = enteredIds[0];
      const cleanResults = normalizeShowResults(s.results, { dropEmpty: false });
      return {
        id: safeId(s.id),
        species:
          sanitizeSingleLineText(s.species, 100) ||
          (firstEntered ? animalById.get(firstEntered)?.species : '') ||
          'Rabbit',
        name: sanitizeSingleLineText(s.name, 180) || 'Show Event',
        location: sanitizeSingleLineText(s.location || '', 200),
        sanctioningBody: sanitizeSingleLineText(s.sanctioningBody || 'ARBA', 80) || 'ARBA',
        eventDateIso:
          (typeof s.eventDateIso === 'string' && s.eventDateIso) ||
          millisToDateIso(backupFiniteNonNeg(s.eventDateMillis, 0)),
        entryDeadlineIso:
          (typeof s.entryDeadlineIso === 'string' && s.entryDeadlineIso) ||
          millisToDateIso(backupFiniteNonNeg(s.entryDeadlineMillis, 0)),
        enteredAnimalIds: mergeEnteredAnimalIdsWithResults(enteredIds, cleanResults),
        results: cleanResults.length > 0 ? cleanResults : undefined,
        notes: sanitizePlainText(s.notes || '', 20_000),
        createdAt: typeof s.createdAt === 'string' && s.createdAt ? s.createdAt : ts,
        updatedAt: typeof s.updatedAt === 'string' && s.updatedAt ? s.updatedAt : ts,
      };
    });

  const animalPhotos: AnimalPhoto[] = (
    Array.isArray(raw.animalPhotos) ? raw.animalPhotos : []
  )
    .map((rawPhoto: unknown, idx: number) => {
      if (!isObj(rawPhoto) || typeof rawPhoto.animalId !== 'string' || !isSafeRecordKey(rawPhoto.animalId) || /[/\\]|\.\./.test(rawPhoto.animalId)) return null;
      const p = rawPhoto;
      const safeDataUrl = sanitizeSafeRasterImageDataUrl(p.dataUrl);
      if (!safeDataUrl) return null;
      const safeThumbUrl = sanitizeSafeRasterImageDataUrl(p.thumbnailDataUrl) || safeDataUrl;
      const photoAnimalId = sanitizeSingleLineText(p.animalId, 120);
      return {
        id: typeof p.id === 'string' && isSafeRecordKey(p.id) && !/[/\\]|\.\./.test(p.id) ? p.id : generateUuid(),
        species:
          sanitizeSingleLineText(p.species || animalById.get(photoAnimalId)?.species || 'Rabbit', 100) ||
          'Rabbit',
        animalId: photoAnimalId,
        isPrimary: Boolean(p.isPrimary),
        sortOrder: typeof p.sortOrder === 'number' && Number.isFinite(p.sortOrder) ? p.sortOrder : idx,
        caption: sanitizePlainText(p.caption || '', 2000),
        originalFileName: sanitizeSingleLineText(p.originalFileName || '', 260),
        mimeType: sanitizeSingleLineText(p.mimeType || 'image/webp', 80) || 'image/webp',
        width: Math.max(0, Number(p.width) || 0),
        height: Math.max(0, Number(p.height) || 0),
        originalBytes: Math.max(0, Number(p.originalBytes) || 0),
        storedBytes: Math.max(0, Number(p.storedBytes) || 0),
        thumbnailDataUrl: safeThumbUrl,
        dataUrl: safeDataUrl,
        createdAt: sanitizeSingleLineText(p.createdAt || ts, 64) || ts,
        updatedAt: sanitizeSingleLineText(p.updatedAt || ts, 64) || ts,
      } satisfies AnimalPhoto;
    })
    .filter((p: AnimalPhoto | null): p is AnimalPhoto => Boolean(p));

  return { cages, breedings, tasks, careLogs, shows, animalPhotos };
}

/** Feed, ledger, processing, youth-project, wool, mileage, journal and judge records. */
export function parseWorkspaceBackupOperations(
  raw: Record<string, unknown>,
  ts: string,
  settings: WorkspaceSettings
): {
  feedBatches: FeedBatch[];
  feedAllocations: FeedAllocation[];
  ledgerEntries: LedgerEntry[];
  processingLogs: ProcessingLog[];
  youthProjectBooks: YouthProjectBook[];
  woolHarvests: WoolHarvest[];
  mileageLogs: MileageLog[];
  journalEntries: JournalEntry[];
  judgeClubs: JudgeClubContact[];
  judgeAssignments: JudgeAssignment[];
  judgeExpenses: JudgeExpense[];
} {
  const feedBatches: FeedBatch[] = (Array.isArray(raw.feedBatches) ? raw.feedBatches : [])
    .filter(isObj)
    .map((f: Record<string, unknown>) => {
      const safeTagPhoto = sanitizeSafeRasterImageDataUrl(f.tagPhotoDataUrl) || undefined;
      const safeTagThumb =
        sanitizeSafeRasterImageDataUrl(f.tagPhotoThumbnailDataUrl) || safeTagPhoto || undefined;
      const rawCapDate =
        typeof f.tagPhotoCapturedDateIso === 'string' ? f.tagPhotoCapturedDateIso.trim() : '';
      const rawMfgDate =
        typeof f.manufactureDateIso === 'string' ? f.manufactureDateIso.trim() : '';
      const rawPurchaseDate =
        typeof f.purchaseDateIso === 'string' ? f.purchaseDateIso.trim() : '';
      return {
        id: safeId(f.id),
        species: sanitizeSingleLineText(f.species, 100) || 'Rabbit',
        brand: sanitizeSingleLineText(f.brand || '', 140),
        productName: sanitizeSingleLineText(f.productName || '', 180) || 'Feed Batch',
        lotNumber: sanitizeSingleLineText(f.lotNumber || '', 80),
        millCode: sanitizeSingleLineText(f.millCode || '', 80),
        manufactureDateIso: YMD_DATE.test(rawMfgDate) ? rawMfgDate : '',
        purchaseDateIso: YMD_DATE.test(rawPurchaseDate)
          ? rawPurchaseDate
          : todayDateIso(),
        bagCount: backupFiniteNonNeg(f.bagCount, 0),
        bagWeightValue: backupFiniteNonNeg(f.bagWeightValue, 0),
        bagWeightUnit: sanitizeSingleLineText(f.bagWeightUnit || 'lbs', 30) || 'lbs',
        totalQuantity: backupFiniteNonNeg(f.totalQuantity, 0),
        remainingQuantity: backupFiniteNonNeg(f.remainingQuantity, 0),
        lowStockThreshold: backupFiniteNonNeg(f.lowStockThreshold, 0),
        totalCostCents:
          f.totalCostCents !== undefined ? Math.round(backupFiniteNonNeg(f.totalCostCents, 0)) : undefined,
        supplierName: sanitizeSingleLineText(f.supplierName || '', 160),
        proteinPercent:
          f.proteinPercent !== undefined && backupFiniteNonNeg(f.proteinPercent, 0) > 0
            ? backupFiniteNonNeg(f.proteinPercent, 0)
            : undefined,
        notes: sanitizePlainText(f.notes || '', 20_000),
        ...(safeTagPhoto ? { tagPhotoDataUrl: safeTagPhoto } : {}),
        ...(safeTagThumb ? { tagPhotoThumbnailDataUrl: safeTagThumb } : {}),
        ...(f.tagPhotoMimeType ? { tagPhotoMimeType: sanitizeSingleLineText(f.tagPhotoMimeType, 80) } : {}),
        ...(backupFiniteNonNeg(f.tagPhotoBytes, 0) > 0 ? { tagPhotoBytes: backupFiniteNonNeg(f.tagPhotoBytes, 0) } : {}),
        ...( YMD_DATE.test(rawCapDate) ? { tagPhotoCapturedDateIso: rawCapDate } : {}),
        ...(typeof f.tagPhotoPurgedAtIso === 'string' && f.tagPhotoPurgedAtIso
          ? { tagPhotoPurgedAtIso: sanitizeSingleLineText(f.tagPhotoPurgedAtIso, 64) }
          : {}),
        ...(backupFiniteNonNeg(f.tagPhotoBytesReclaimed, 0) > 0
          ? { tagPhotoBytesReclaimed: backupFiniteNonNeg(f.tagPhotoBytesReclaimed, 0) }
          : {}),
        ...(typeof f.ocrRawText === 'string' && f.ocrRawText
          ? { ocrRawText: sanitizePlainText(f.ocrRawText, 6000) }
          : {}),
        ...(f.ocrConfidence !== undefined && Number.isFinite(Number(f.ocrConfidence))
          ? { ocrConfidence: Math.max(0, Math.min(100, Number(f.ocrConfidence))) }
          : {}),
        ...(f.ocrManualOverride ? { ocrManualOverride: true } : {}),
        ...(f.recallFlagged ? { recallFlagged: true } : {}),
        ...(f.recallNote ? { recallNote: sanitizePlainText(f.recallNote, 1000) } : {}),
        ...(typeof f._rev === 'number' && Number.isFinite(f._rev) ? { _rev: Math.floor(f._rev) } : {}),
        createdAt: typeof f.createdAt === 'string' && f.createdAt ? f.createdAt : ts,
        updatedAt: typeof f.updatedAt === 'string' && f.updatedAt ? f.updatedAt : ts,
      } satisfies FeedBatch;
    });

  const feedAllocations: FeedAllocation[] = (
    Array.isArray(raw.feedAllocations) ? raw.feedAllocations : []
  )
    .filter(isObj)
    .map((fa: Record<string, unknown>) => {
      const targetType: FeedAllocationTargetType =
        fa.targetType === 'cage' ||
        fa.targetType === 'litter' ||
        fa.targetType === 'animal'
          ? fa.targetType
          : 'general';
      const rawDate = typeof fa.dateIso === 'string' ? fa.dateIso.trim() : '';
      return {
        id: safeId(fa.id),
        species: sanitizeSingleLineText(fa.species, 100) || 'Rabbit',
        feedBatchId: typeof fa.feedBatchId === 'string' && isSafeRecordKey(fa.feedBatchId) ? fa.feedBatchId : '',
        targetType,
        targetId: typeof fa.targetId === 'string' && isSafeRecordKey(fa.targetId) ? fa.targetId : '',
        targetLabel: sanitizeSingleLineText(fa.targetLabel || '', 160),
        dateIso: YMD_DATE.test(rawDate) ? rawDate : todayDateIso(),
        quantity: backupFiniteNonNeg(fa.quantity, 0),
        unit: sanitizeSingleLineText(fa.unit || 'lbs', 30) || 'lbs',
        notes: sanitizePlainText(fa.notes || '', 5000),
        ...(typeof fa._rev === 'number' && Number.isFinite(fa._rev) ? { _rev: Math.floor(fa._rev) } : {}),
        createdAt: typeof fa.createdAt === 'string' && fa.createdAt ? fa.createdAt : ts,
        updatedAt: typeof fa.updatedAt === 'string' && fa.updatedAt ? fa.updatedAt : ts,
      } satisfies FeedAllocation;
    });

  const ledgerEntries: LedgerEntry[] = (
    Array.isArray(raw.ledgerEntries) ? raw.ledgerEntries : []
  )
    .filter(isObj)
    .map((le: Record<string, unknown>) => {
      const rawDate = typeof le.dateIso === 'string' ? le.dateIso.trim() : '';
      const receiptData = sanitizeSafeRasterImageDataUrl(le.receiptPhotoDataUrl);
      const receiptThumb = sanitizeSafeRasterImageDataUrl(le.receiptPhotoThumbnailDataUrl);
      return {
        id: safeId(le.id),
        species: sanitizeSingleLineText(le.species, 100) || 'Rabbit',
        dateIso: YMD_DATE.test(rawDate) ? rawDate : todayDateIso(),
        entryType: normalizeLedgerEntryType(le.entryType, 'expense'),
        category: normalizeLedgerCategory(le.category, 'other'),
        amountCents: Math.round(backupFiniteNonNeg(le.amountCents, 0)),
        title: sanitizeSingleLineText(le.title || 'Transaction', 200) || 'Transaction',
        vendorOrParty: sanitizeSingleLineText(le.vendorOrParty || '', 160),
        ...(typeof le.linkedAnimalId === 'string' && isSafeRecordKey(le.linkedAnimalId)
          ? { linkedAnimalId: le.linkedAnimalId }
          : {}),
        ...(typeof le.linkedBreedingId === 'string' && isSafeRecordKey(le.linkedBreedingId)
          ? { linkedBreedingId: le.linkedBreedingId }
          : {}),
        ...(typeof le.linkedFeedBatchId === 'string' && isSafeRecordKey(le.linkedFeedBatchId)
          ? { linkedFeedBatchId: le.linkedFeedBatchId }
          : {}),
        ...(typeof le.linkedProjectId === 'string' && isSafeRecordKey(le.linkedProjectId)
          ? { linkedProjectId: le.linkedProjectId }
          : {}),
        ...(receiptData ? { receiptPhotoDataUrl: receiptData } : {}),
        ...(receiptThumb ? { receiptPhotoThumbnailDataUrl: receiptThumb } : {}),
        ...(typeof le.receiptPhotoMimeType === 'string' && le.receiptPhotoMimeType
          ? { receiptPhotoMimeType: sanitizeSingleLineText(le.receiptPhotoMimeType, 60) }
          : {}),
        ...(le.receiptPhotoBytes !== undefined
          ? { receiptPhotoBytes: Math.round(backupFiniteNonNeg(le.receiptPhotoBytes, 0)) }
          : {}),
        notes: sanitizePlainText(le.notes || '', 5000),
        ...(typeof le._rev === 'number' && Number.isFinite(le._rev) ? { _rev: Math.floor(le._rev) } : {}),
        createdAt: typeof le.createdAt === 'string' && le.createdAt ? le.createdAt : ts,
        updatedAt: typeof le.updatedAt === 'string' && le.updatedAt ? le.updatedAt : ts,
      } satisfies LedgerEntry;
    });

  const processingLogs: ProcessingLog[] = (
    Array.isArray(raw.processingLogs) ? raw.processingLogs : []
  )
    .filter(isObj)
    .map((pl: Record<string, unknown>) => {
      const schedDate = typeof pl.scheduledDateIso === 'string' ? pl.scheduledDateIso.trim() : '';
      const harvDate = typeof pl.harvestDateIso === 'string' ? pl.harvestDateIso.trim() : '';
      const liveW = Math.round(backupFiniteNonNeg(pl.liveWeightGrams, 0));
      const dressedW = Math.round(backupFiniteNonNeg(pl.dressedWeightGrams, 0));
      const dressPct =
        liveW > 0 && dressedW > 0
          ? Math.round((dressedW / liveW) * 1000) / 10
          : typeof pl.dressOutPercent === 'number' && Number.isFinite(pl.dressOutPercent)
          ? Math.round(pl.dressOutPercent * 10) / 10
          : undefined;
      return {
        id: safeId(pl.id),
        species: sanitizeSingleLineText(pl.species, 100) || 'Rabbit',
        title: sanitizeSingleLineText(pl.title || 'Processing Batch', 200) || 'Processing Batch',
        ...(typeof pl.linkedAnimalId === 'string' && isSafeRecordKey(pl.linkedAnimalId)
          ? { linkedAnimalId: pl.linkedAnimalId }
          : {}),
        ...(typeof pl.linkedBreedingId === 'string' && isSafeRecordKey(pl.linkedBreedingId)
          ? { linkedBreedingId: pl.linkedBreedingId }
          : {}),
        scheduledDateIso: YMD_DATE.test(schedDate) ? schedDate : '',
        harvestDateIso: YMD_DATE.test(harvDate) ? harvDate : '',
        status: normalizeProcessingStatus(pl.status, 'Processed'),
        animalCount: Math.max(1, Math.round(backupFiniteNonNeg(pl.animalCount, 1))),
        liveWeightGrams: liveW,
        dressedWeightGrams: dressedW,
        ...(dressPct !== undefined ? { dressOutPercent: dressPct } : {}),
        peltCount: Math.round(backupFiniteNonNeg(pl.peltCount, 0)),
        peltGrade: normalizePeltGrade(pl.peltGrade),
        peltColorNotes: sanitizeSingleLineText(pl.peltColorNotes || '', 240),
        ...(pl.processingCostCents !== undefined
          ? { processingCostCents: Math.round(backupFiniteNonNeg(pl.processingCostCents, 0)) }
          : {}),
        ...(pl.meatValueCents !== undefined
          ? { meatValueCents: Math.round(backupFiniteNonNeg(pl.meatValueCents, 0)) }
          : {}),
        ...(pl.peltValueCents !== undefined
          ? { peltValueCents: Math.round(backupFiniteNonNeg(pl.peltValueCents, 0)) }
          : {}),
        notes: sanitizePlainText(pl.notes || '', 5000),
        ...(typeof pl._rev === 'number' && Number.isFinite(pl._rev) ? { _rev: Math.floor(pl._rev) } : {}),
        createdAt: typeof pl.createdAt === 'string' && pl.createdAt ? pl.createdAt : ts,
        updatedAt: typeof pl.updatedAt === 'string' && pl.updatedAt ? pl.updatedAt : ts,
      } satisfies ProcessingLog;
    });

  const youthProjectBooks: YouthProjectBook[] = (
    Array.isArray(raw.youthProjectBooks) ? raw.youthProjectBooks : []
  )
    .filter(isObj)
    .map((yp: Record<string, unknown>) => {
      const startDate = typeof yp.startDateIso === 'string' ? yp.startDateIso.trim() : '';
      const endDate = typeof yp.endDateIso === 'string' ? yp.endDateIso.trim() : '';
      return {
        id: safeId(yp.id),
        species: sanitizeSingleLineText(yp.species, 100) || 'Rabbit',
        organization: normalizeYouthOrgType(yp.organization, '4-H'),
        projectTitle: sanitizeSingleLineText(yp.projectTitle || 'Youth Livestock Project', 180) || 'Youth Livestock Project',
        memberName: sanitizeSingleLineText(yp.memberName || '', 140),
        clubOrChapter: sanitizeSingleLineText(yp.clubOrChapter || '', 160),
        leaderOrAdvisor: sanitizeSingleLineText(yp.leaderOrAdvisor || '', 140),
        projectYear: sanitizeSingleLineText(yp.projectYear || todayDateIso().slice(0, 4), 16) || todayDateIso().slice(0, 4),
        startDateIso: YMD_DATE.test(startDate) ? startDate : todayDateIso(),
        endDateIso: YMD_DATE.test(endDate) ? endDate : '',
        status: yp.status === 'Completed' ? 'Completed' : 'Active',
        linkedAnimalIds: Array.isArray(yp.linkedAnimalIds)
          ? yp.linkedAnimalIds.filter((id: unknown): id is string => typeof id === 'string' && isSafeRecordKey(id))
          : [],
        linkedBreedingIds: Array.isArray(yp.linkedBreedingIds)
          ? yp.linkedBreedingIds.filter((id: unknown): id is string => typeof id === 'string' && isSafeRecordKey(id))
          : [],
        startingInventoryValueCents: Math.round(backupFiniteNonNeg(yp.startingInventoryValueCents, 0)),
        endingInventoryValueCents: Math.round(backupFiniteNonNeg(yp.endingInventoryValueCents, 0)),
        feedLogs: normalizeYouthProjectFeedLogs(yp.feedLogs),
        goalsAndReflection: sanitizePlainText(yp.goalsAndReflection || '', 10_000),
        showAndCommunityNotes: sanitizePlainText(yp.showAndCommunityNotes || '', 10_000),
        notes: sanitizePlainText(yp.notes || '', 5000),
        ...(typeof yp._rev === 'number' && Number.isFinite(yp._rev) ? { _rev: Math.floor(yp._rev) } : {}),
        createdAt: typeof yp.createdAt === 'string' && yp.createdAt ? yp.createdAt : ts,
        updatedAt: typeof yp.updatedAt === 'string' && yp.updatedAt ? yp.updatedAt : ts,
      } satisfies YouthProjectBook;
    });

  const woolHarvests: WoolHarvest[] = (
    Array.isArray(raw.woolHarvests) ? raw.woolHarvests : []
  )
    .map((wh: unknown) => normalizeWoolHarvest(wh, settings.defaultSpecies || 'Rabbit'))
    .filter((wh: WoolHarvest | null): wh is WoolHarvest => Boolean(wh));

  const mileageLogs: MileageLog[] = (
    Array.isArray(raw.mileageLogs) ? raw.mileageLogs : []
  )
    .map((ml: unknown) => normalizeMileageLog(ml))
    .filter((ml: MileageLog | null): ml is MileageLog => Boolean(ml));

  const journalEntries: JournalEntry[] = (
    Array.isArray(raw.journalEntries) ? raw.journalEntries : []
  )
    .map((je: unknown) => normalizeJournalEntry(je))
    .filter((je: JournalEntry | null): je is JournalEntry => Boolean(je));

  const judgeClubs: JudgeClubContact[] = (
    Array.isArray(raw.judgeClubs) ? raw.judgeClubs : []
  )
    .map((jc: unknown) => normalizeJudgeClubContact(jc))
    .filter((jc: JudgeClubContact | null): jc is JudgeClubContact => Boolean(jc));

  const judgeAssignments: JudgeAssignment[] = (
    Array.isArray(raw.judgeAssignments) ? raw.judgeAssignments : []
  )
    .map((ja: unknown) => normalizeJudgeAssignment(ja))
    .filter((ja: JudgeAssignment | null): ja is JudgeAssignment => Boolean(ja));

  const judgeExpenses: JudgeExpense[] = (
    Array.isArray(raw.judgeExpenses) ? raw.judgeExpenses : []
  )
    .map((jx: unknown) => normalizeJudgeExpense(jx))
    .filter((jx: JudgeExpense | null): jx is JudgeExpense => Boolean(jx));

  return {
    feedBatches,
    feedAllocations,
    ledgerEntries,
    processingLogs,
    youthProjectBooks,
    woolHarvests,
    mileageLogs,
    journalEntries,
    judgeClubs,
    judgeAssignments,
    judgeExpenses,
  };
}

/** Client CRM: contacts, waitlist entries and reservations. */
export function parseWorkspaceBackupClientRegisters(
  raw: Record<string, unknown>,
  ts: string
): {
  clientContacts: ClientContact[];
  waitlistEntries: WaitlistEntry[];
  animalReservations: AnimalReservation[];
} {
  const clientContacts: ClientContact[] = (
    Array.isArray(raw.clientContacts) ? raw.clientContacts : []
  )
    .filter(isObj)
    .map((cc: Record<string, unknown>) => ({
      id: safeId(cc.id),
      species: sanitizeSingleLineText(cc.species, 100) || 'Rabbit',
      fullName: sanitizeSingleLineText(cc.fullName, 140) || 'Buyer',
      ranchOrHerdName: sanitizeSingleLineText(cc.ranchOrHerdName || '', 160),
      email: sanitizeSingleLineText(cc.email || '', 160),
      phone: sanitizeSingleLineText(cc.phone || '', 60),
      preferredContact: normalizePreferredContactMethod(cc.preferredContact, 'sms'),
      clientKind: normalizeClientKind(cc.clientKind, 'pet_buyer'),
      cityState: sanitizeSingleLineText(cc.cityState || '', 140),
      shippingAddress: sanitizePlainText(cc.shippingAddress || '', 400),
      tags: Array.isArray(cc.tags)
        ? cc.tags
            .filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0)
            .map((tag: string) => sanitizeSingleLineText(tag, 60))
            .filter(Boolean)
        : [],
      notes: sanitizePlainText(cc.notes || '', 5000),
      ...(typeof cc._rev === 'number' && Number.isFinite(cc._rev) ? { _rev: Math.floor(cc._rev) } : {}),
      createdAt: typeof cc.createdAt === 'string' && cc.createdAt ? cc.createdAt : ts,
      updatedAt: typeof cc.updatedAt === 'string' && cc.updatedAt ? cc.updatedAt : ts,
    }));

  const waitlistEntries: WaitlistEntry[] = (
    Array.isArray(raw.waitlistEntries) ? raw.waitlistEntries : []
  )
    .filter(isObj)
    .map((wl: Record<string, unknown>) => {
      const reqDate = typeof wl.requestedByDateIso === 'string' ? wl.requestedByDateIso.trim() : '';
      const inqDate = typeof wl.inquiryDateIso === 'string' ? wl.inquiryDateIso.trim() : '';
      const fuDate = typeof wl.followUpDateIso === 'string' ? wl.followUpDateIso.trim() : '';
      const lcDate = typeof wl.lastContactedDateIso === 'string' ? wl.lastContactedDateIso.trim() : '';
      const rawSex = String(wl.preferredSex || 'Any');
      const preferredSex: WaitlistEntry['preferredSex'] =
        rawSex === 'Male' || rawSex === 'Female' ? rawSex : 'Any';
      return {
        id: safeId(wl.id),
        species: sanitizeSingleLineText(wl.species, 100) || 'Rabbit',
        clientId: typeof wl.clientId === 'string' && isSafeRecordKey(wl.clientId) ? wl.clientId : '',
        clientName: sanitizeSingleLineText(wl.clientName || 'Buyer', 140),
        priorityRank: Math.max(1, Math.round(backupFiniteNonNeg(wl.priorityRank, 1))),
        status: normalizeWaitlistStatus(wl.status, 'Active'),
        intent: normalizeWaitlistIntent(wl.intent, 'Show / Breeding'),
        desiredBreed: sanitizeSingleLineText(wl.desiredBreed || '', 120),
        desiredVariety: sanitizeSingleLineText(wl.desiredVariety || '', 120),
        preferredSex,
        ...(typeof wl.preferredBreedingId === 'string' && isSafeRecordKey(wl.preferredBreedingId)
          ? { preferredBreedingId: wl.preferredBreedingId }
          : {}),
        requestedByDateIso: YMD_DATE.test(reqDate) ? reqDate : '',
        inquiryDateIso: YMD_DATE.test(inqDate) ? inqDate : todayDateIso(),
        followUpDateIso: YMD_DATE.test(fuDate) ? fuDate : '',
        lastContactedDateIso: YMD_DATE.test(lcDate) ? lcDate : '',
        ...(wl.maxBudgetCents !== undefined && Number(wl.maxBudgetCents) > 0
          ? { maxBudgetCents: Math.round(backupFiniteNonNeg(wl.maxBudgetCents, 0)) }
          : {}),
        notes: sanitizePlainText(wl.notes || '', 5000),
        ...(typeof wl._rev === 'number' && Number.isFinite(wl._rev) ? { _rev: Math.floor(wl._rev) } : {}),
        createdAt: typeof wl.createdAt === 'string' && wl.createdAt ? wl.createdAt : ts,
        updatedAt: typeof wl.updatedAt === 'string' && wl.updatedAt ? wl.updatedAt : ts,
      };
    });

  const animalReservations: AnimalReservation[] = (
    Array.isArray(raw.animalReservations) ? raw.animalReservations : []
  )
    .filter(isObj)
    .map((ar: Record<string, unknown>) => {
      const isoOrEmpty = (val: unknown) =>
        typeof val === 'string' && YMD_DATE.test(val.trim()) ? val.trim() : '';
      return {
        id: safeId(ar.id),
        species: sanitizeSingleLineText(ar.species, 100) || 'Rabbit',
        agreementNumber: sanitizeSingleLineText(ar.agreementNumber || '', 60),
        clientId: typeof ar.clientId === 'string' && isSafeRecordKey(ar.clientId) ? ar.clientId : '',
        clientName: sanitizeSingleLineText(ar.clientName || 'Buyer', 140),
        ...(typeof ar.waitlistEntryId === 'string' && isSafeRecordKey(ar.waitlistEntryId)
          ? { waitlistEntryId: ar.waitlistEntryId }
          : {}),
        ...(typeof ar.animalId === 'string' && isSafeRecordKey(ar.animalId)
          ? { animalId: ar.animalId }
          : {}),
        ...(typeof ar.breedingId === 'string' && isSafeRecordKey(ar.breedingId)
          ? { breedingId: ar.breedingId }
          : {}),
        ...(ar.pickOrder !== undefined && Number(ar.pickOrder) > 0
          ? { pickOrder: Math.round(backupFiniteNonNeg(ar.pickOrder, 1)) }
          : {}),
        itemLabel: sanitizeSingleLineText(ar.itemLabel || '', 180),
        status: normalizeReservationStatus(ar.status, 'Pending Deposit'),
        reservedDateIso: isoOrEmpty(ar.reservedDateIso) || todayDateIso(),
        holdExpiresDateIso: isoOrEmpty(ar.holdExpiresDateIso),
        totalPriceCents: Math.round(backupFiniteNonNeg(ar.totalPriceCents, 0)),
        depositRequiredCents: Math.round(backupFiniteNonNeg(ar.depositRequiredCents, 0)),
        depositPaidCents: Math.round(backupFiniteNonNeg(ar.depositPaidCents, 0)),
        depositDueDateIso: isoOrEmpty(ar.depositDueDateIso),
        depositPaidDateIso: isoOrEmpty(ar.depositPaidDateIso),
        pickupScheduledDateIso: isoOrEmpty(ar.pickupScheduledDateIso),
        completedDateIso: isoOrEmpty(ar.completedDateIso),
        balanceReminderDateIso: isoOrEmpty(ar.balanceReminderDateIso),
        paymentMethod: sanitizeSingleLineText(ar.paymentMethod || '', 80),
        ...(typeof ar.ledgerEntryId === 'string' && isSafeRecordKey(ar.ledgerEntryId)
          ? { ledgerEntryId: ar.ledgerEntryId }
          : {}),
        termsSummary: sanitizePlainText(ar.termsSummary || '', 5000),
        healthGuaranteeNotes: sanitizePlainText(ar.healthGuaranteeNotes || '', 5000),
        notes: sanitizePlainText(ar.notes || '', 5000),
        ...(typeof ar._rev === 'number' && Number.isFinite(ar._rev) ? { _rev: Math.floor(ar._rev) } : {}),
        createdAt: typeof ar.createdAt === 'string' && ar.createdAt ? ar.createdAt : ts,
        updatedAt: typeof ar.updatedAt === 'string' && ar.updatedAt ? ar.updatedAt : ts,
      };
    });

  return { clientContacts, waitlistEntries, animalReservations };
}
