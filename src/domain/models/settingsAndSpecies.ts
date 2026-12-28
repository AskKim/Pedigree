/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Workspace, calendar, weather, and species configuration types.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Workspace settings and species profile models (zero DOM dependencies).
 */

import type { CalendarImportSettings } from '../calendarImportSettings';
import type { ImageOptimizationPresetId } from '../imageOptimizationSpec';
import type { CustomThemeColors } from '../themePalette';
import {
  type FeedPurgeWindowDays,
  type MilestoneRelativeTo,
  type SpeciesHubBlockId,
  type TaskCategory,
  type TaskPriority,
  type WeightUnit,
} from './primitives';

/** How calendar events reach the user's calendar. */
export type CalendarDeliveryMode =
  | 'offline_ics'
  | 'google_calendar'
  | 'external_app_or_ics';

/** Calendar connection and reminder preferences. */
export interface CalendarSyncSettings {
  autoAddNewTasks: boolean;
  includeBreedingTasks: boolean;
  includeManualTasks: boolean;
  reminderTimeLocal: string;
  alarmEnabled: boolean;
  alarmMinutesBefore: number;
  alarmMinutesBeforeList?: number[];
  includeAnimalPrefix: boolean;
  includeAnimalName: boolean;
  deliveryMode: CalendarDeliveryMode;
  googleCalendarId: string;
  googleCalendarName: string;
  /** Owner-supplied Web OAuth Client ID for the no-Firebase Google sign-in redirect. Public, not a secret. */
  googleCalendarOAuthClientId: string;
}

/** Calendar settings for a new workspace: Google Calendar links with an offline ICS fallback, 15-minute reminder. */
export const DEFAULT_CALENDAR_SYNC_SETTINGS: CalendarSyncSettings = {
  autoAddNewTasks: false,
  includeBreedingTasks: true,
  includeManualTasks: true,
  reminderTimeLocal: '08:00',
  alarmEnabled: true,
  alarmMinutesBefore: 15,
  alarmMinutesBeforeList: [15],
  includeAnimalPrefix: true,
  includeAnimalName: true,
  deliveryMode: 'google_calendar',
  googleCalendarId: 'primary',
  googleCalendarName: 'Primary Google Calendar',
  googleCalendarOAuthClientId: '',
};

/** Cleans a reminder lead-time list: minutes, newest first, capped at four weeks. */
export function normalizeCalendarAlarmList(
  rawList: unknown,
  fallbackMinutes: number
): number[] {
  const seen = new Set<number>();
  if (Array.isArray(rawList)) {
    for (const item of rawList) {
      const n = Number(item);
      if (Number.isFinite(n) && n >= 0) {
        seen.add(Math.min(40320, Math.round(n)));
      }
    }
  }
  if (seen.size === 0) {
    seen.add(Math.min(40320, Math.max(0, Math.round(fallbackMinutes))));
  }
  return Array.from(seen).sort((a, b) => b - a);
}

/** Fills every calendar setting from defaults, rejecting invalid values. */
export function normalizeCalendarSyncSettings(raw?: unknown): CalendarSyncSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawTime = typeof obj.reminderTimeLocal === 'string' ? obj.reminderTimeLocal.trim() : '';
  const isAllDay = rawTime === 'VALUE=DATE' || rawTime.toLowerCase() === 'all_day';
  const validTime = isAllDay
    ? 'VALUE=DATE'
    : /^([01]\d|2[0-3]):[0-5]\d$/.test(rawTime)
    ? rawTime
    : DEFAULT_CALENDAR_SYNC_SETTINGS.reminderTimeLocal;
  const rawLead = Number(obj.alarmMinutesBefore);
  const validLead =
    Number.isFinite(rawLead) && rawLead >= 0
      ? Math.min(40320, Math.round(rawLead))
      : DEFAULT_CALENDAR_SYNC_SETTINGS.alarmMinutesBefore;
  const alarmList = normalizeCalendarAlarmList(obj.alarmMinutesBeforeList, validLead);
  const primaryLead = alarmList[0] ?? validLead;
  const rawDelivery = obj.deliveryMode;
  const validDelivery: CalendarDeliveryMode =
    rawDelivery === 'google_calendar' ||
    rawDelivery === 'external_app_or_ics' ||
    rawDelivery === 'offline_ics'
      ? rawDelivery
      : DEFAULT_CALENDAR_SYNC_SETTINGS.deliveryMode;
  const rawCalId =
    typeof obj.googleCalendarId === 'string' && obj.googleCalendarId.trim()
      ? obj.googleCalendarId.trim()
      : DEFAULT_CALENDAR_SYNC_SETTINGS.googleCalendarId;
  const rawCalName =
    typeof obj.googleCalendarName === 'string' && obj.googleCalendarName.trim()
      ? obj.googleCalendarName.trim()
      : DEFAULT_CALENDAR_SYNC_SETTINGS.googleCalendarName;
  const rawOAuthClientId =
    typeof obj.googleCalendarOAuthClientId === 'string'
      ? obj.googleCalendarOAuthClientId.trim().slice(0, 200)
      : DEFAULT_CALENDAR_SYNC_SETTINGS.googleCalendarOAuthClientId;

  return {
    autoAddNewTasks:
      typeof obj.autoAddNewTasks === 'boolean'
        ? obj.autoAddNewTasks
        : DEFAULT_CALENDAR_SYNC_SETTINGS.autoAddNewTasks,
    includeBreedingTasks:
      typeof obj.includeBreedingTasks === 'boolean'
        ? obj.includeBreedingTasks
        : DEFAULT_CALENDAR_SYNC_SETTINGS.includeBreedingTasks,
    includeManualTasks:
      typeof obj.includeManualTasks === 'boolean'
        ? obj.includeManualTasks
        : DEFAULT_CALENDAR_SYNC_SETTINGS.includeManualTasks,
    reminderTimeLocal: validTime,
    alarmEnabled:
      typeof obj.alarmEnabled === 'boolean'
        ? obj.alarmEnabled
        : DEFAULT_CALENDAR_SYNC_SETTINGS.alarmEnabled,
    alarmMinutesBefore: primaryLead,
    alarmMinutesBeforeList: alarmList,
    includeAnimalPrefix:
      typeof obj.includeAnimalPrefix === 'boolean'
        ? obj.includeAnimalPrefix
        : DEFAULT_CALENDAR_SYNC_SETTINGS.includeAnimalPrefix,
    includeAnimalName:
      typeof obj.includeAnimalName === 'boolean'
        ? obj.includeAnimalName
        : DEFAULT_CALENDAR_SYNC_SETTINGS.includeAnimalName,
    deliveryMode: validDelivery,
    googleCalendarId: rawCalId,
    googleCalendarName: rawCalName,
    googleCalendarOAuthClientId: rawOAuthClientId,
  };
}

/** Temperature unit for the optional forecast. */
export type TemperatureUnit = 'F' | 'C';

/** Opt-in forecast preferences; disabled and unset by default. */
export interface WeatherForecastSettings {
  enabled: boolean;
  locationLabel: string;
  latitude: number | null;
  longitude: number | null;
  temperatureUnit: TemperatureUnit;
  /**
   * Whether the calendar has already asked about weather once. A decline sets it too, so the
   * question is never put twice: only turning weather on explicitly brings the drawer back.
   * Optional because a record written before the question existed simply has not been asked yet;
   * `normalizeWeatherForecastSettings` always returns a real boolean.
   */
  promptAnswered?: boolean;
}

/** Forecast settings in their disabled, unset state. */
export const DEFAULT_WEATHER_FORECAST_SETTINGS: WeatherForecastSettings = {
  enabled: false,
  locationLabel: '',
  latitude: null,
  longitude: null,
  temperatureUnit: 'F',
  promptAnswered: false,
};

/** Validates coordinates, truncates the label and forces a known unit. */
export function normalizeWeatherForecastSettings(raw?: unknown): WeatherForecastSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const label =
    typeof obj.locationLabel === 'string' ? obj.locationLabel.trim().slice(0, 120) : '';
  const latNum = Number(obj.latitude);
  const lonNum = Number(obj.longitude);
  const hasValidCoords =
    obj.latitude !== null &&
    obj.longitude !== null &&
    obj.latitude !== '' &&
    obj.longitude !== '' &&
    Number.isFinite(latNum) &&
    Number.isFinite(lonNum) &&
    latNum >= -90 &&
    latNum <= 90 &&
    lonNum >= -180 &&
    lonNum <= 180;
  const temperatureUnit: TemperatureUnit = obj.temperatureUnit === 'C' ? 'C' : 'F';

  return {
    enabled: Boolean(obj.enabled),
    locationLabel: label,
    latitude: hasValidCoords ? Number(latNum.toFixed(4)) : null,
    longitude: hasValidCoords ? Number(lonNum.toFixed(4)) : null,
    temperatureUnit,
    // A settings record written before this field existed was never asked; an enabled forecast
    // counts as answered, because a keeper who turned it on has already answered.
    promptAnswered: obj.promptAnswered === true || Boolean(obj.enabled),
  };
}

/**
 * Global Workspace preferences stored locally on the user's device.
 * `pinnedLandingSpecies`:
 *   - `""` (empty string) opens on the Multi-Species Home Landing Page.
 *   - Any configured species name (e.g. `"Rabbit"`, `"Goat"`) opens directly inside that species' hub.
 */
type DefaultPedigreeGenerations = 3 | 4 | 5 | 6;
/** Generation depth a pedigree view can render. */
export type PedigreeGenerationDepth = 3 | 4 | 5 | 6 | 7 | 8;

/** Constrains a stored generation depth to 3-8, else the fallback. */
export function normalizePedigreeGenerationDepth(
  value: unknown,
  fallback: PedigreeGenerationDepth = 3
): PedigreeGenerationDepth {
  const n = Number(value);
  if (n === 3 || n === 4 || n === 5 || n === 6 || n === 7 || n === 8) {
    return n;
  }
  return fallback;
}

/** The first-run choice behind a workspace: sample herd, empty, or an imported backup. */
export type InitialWorkspaceMode = 'sample' | 'empty' | 'import';

/** Constrains a stored default generation count to 3-6; a missing value defaults to five. */
export function normalizeDefaultPedigreeGenerations(
  value: unknown,
  fallback: DefaultPedigreeGenerations = 5
): DefaultPedigreeGenerations {
  const n = Number(value);
  if (n === 3 || n === 4 || n === 5 || n === 6) {
    return n;
  }
  return fallback;
}

/**
 * How one species' herd list shows its breeds.
 * `together` keeps one list of every breed; `by-breed` sorts by breed and offers a breed picker,
 * so a rabbitry that runs two breeds side by side can look at one at a time without a herd boundary.
 */
export type SpeciesHerdViewMode = 'together' | 'by-breed';

const DEFAULT_SPECIES_HERD_VIEW: SpeciesHerdViewMode = 'together';

/** Keeps only known modes and trims the species names, dropping empty or duplicate keys. */
export function normalizeSpeciesHerdView(raw: unknown): Record<string, SpeciesHerdViewMode> {
  const out: Record<string, SpeciesHerdViewMode> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [name, mode] of Object.entries(raw as Record<string, unknown>)) {
    const key = name.trim().slice(0, 80);
    if (!key) continue;
    if (mode === 'by-breed' || mode === 'together') out[key] = mode;
  }
  return out;
}

/** The herd view for one species, with the default for a species that has no choice saved. */
export function resolveSpeciesHerdView(
  settings: WorkspaceSettings | null | undefined,
  speciesName: string
): SpeciesHerdViewMode {
  const map = normalizeSpeciesHerdView(settings?.speciesHerdView);
  const key = (speciesName || '').trim().toLowerCase();
  for (const [name, mode] of Object.entries(map)) {
    if (name.toLowerCase() === key) return mode;
  }
  return DEFAULT_SPECIES_HERD_VIEW;
}

export interface WorkspaceSettings {
  id: string;
  workspaceName: string;
  breederName: string;
  preferredUnit: WeightUnit;
  currencyCode?: string;
  defaultSpecies: string;
  pinnedLandingSpecies: string;
  defaultGenerations: DefaultPedigreeGenerations;
  /** Last on-screen Pedigree preview depth chosen by the keeper; absent opens at four. */
  pedigreePreviewGenerations?: PedigreeGenerationDepth;
  themeMode: 'light' | 'dark';
  customColors?: CustomThemeColors;
  imageOptimizationPreset?: ImageOptimizationPresetId;
  workspaceNameOnboarded?: boolean;
  /** ISO timestamp stamped when Getting Started finished; absent on older or imported workspaces. */
  setupCompletedAt?: string;
  /** Which first-run path the keeper chose. Older builds ignore it. */  initialWorkspaceMode?: InitialWorkspaceMode;
  ignoredTaskIds?: string[];
  dismissedTaskGroupKeys?: Record<string, string | string[]>;
  dismissedMemoAlertSignatures?: Record<string, string>;
  /** All-species memo pad text, shared across every species on this device. */
  allSpeciesMemoText?: string;
  allSpeciesMemoUpdatedAt?: string;
  speciesHubBlockOrder?: Record<string, SpeciesHubBlockId[]>;
  /** Herd list view chosen per species name: every breed together, or one breed at a time. */
  speciesHerdView?: Record<string, SpeciesHerdViewMode>;
  includePhotoOnPedigree?: boolean;
  breederLogoDataUrl?: string;
  breederEmail?: string;
  breederPhone?: string;
  breederAddress?: string;
  breederLocation?: string;
  breederZip?: string;
  breederCountry?: string;
  breederWebsite?: string;
  showcaseTagline?: string;
  calendarSync?: CalendarSyncSettings;
  /** Species codes, identifier field and pair order used by the calendar importer. */
  calendarImport?: CalendarImportSettings;
  weatherForecast?: WeatherForecastSettings;
  autoOffloadRetiredToOpfs?: boolean;
  feedTagPurgeWindowDays?: FeedPurgeWindowDays;
  enableJudgeNotebook?: boolean;
  /**
   * Show show-breeder terms: Wright COI, the outcross band and the ARBA registration-blocker banner.
   * On unless a keeper turns it off, so nothing changes for an exhibitor; off leaves the plain
   * inbreeding sentence and the records themselves in place.
   */
  showShowBreederTerms?: boolean;
  lastBackupMeta?: {
    exportedAtIso: string;
    format: 'zip' | 'sqlite' | 'json';
    fileName?: string;
    contentFingerprint?: string;
  };
  /** The last restore that replaced the workspace, so the status can name it. */
  lastRestoreMeta?: {
    restoredAtIso: string;
    fileName?: string;
    format?: 'zip' | 'sqlite' | 'json';
  };
  backupReminderSnoozedUntilMs?: number;
  _rev?: number;
  updatedAt: string;
}

/**
 * Configurable care or biological milestone rule attached to a `SpeciesProfile`.
 * Used by the Master Task List engine to automatically cascade chores when a breeding is logged.
 */
export interface SpeciesMilestoneTemplate {
  label: string;
  relativeTo: MilestoneRelativeTo;
  daysOffset: number;
  category: TaskCategory;
  priority: TaskPriority;
}

/** Per-breed override of one milestone's offset. */
export interface BreedMilestoneOffsetOverride {
  label: string;
  daysOffset: number;
}

/** Per-breed gestation, weaning, rebreeding and maturity overrides. */
export interface BreedScheduleOverride {
  breed: string;
  gestationDays?: number;
  weanDaysAfterBirth?: number;
  rebreedDaysAfterBirth?: number;
  maturityDays?: number;
  milestoneOverrides?: BreedMilestoneOffsetOverride[];
}

/** Cleans per-breed overrides, dropping empty and duplicate breeds. */
export function normalizeBreedScheduleOverrides(raw: unknown): BreedScheduleOverride[] {
  if (!Array.isArray(raw)) return [];
  const byBreedKey = new Map<string, BreedScheduleOverride>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const breed = typeof obj.breed === 'string' ? obj.breed.trim().slice(0, 120) : '';
    if (!breed) continue;

    const cleanPosInt = (val: unknown, max: number): number | undefined => {
      if (val === undefined || val === null || val === '') return undefined;
      const n = Number(val);
      if (!Number.isFinite(n) || n <= 0) return undefined;
      return Math.min(max, Math.max(1, Math.round(n)));
    };
    const cleanNonNegInt = (val: unknown, max: number): number | undefined => {
      if (val === undefined || val === null || val === '') return undefined;
      const n = Number(val);
      if (!Number.isFinite(n) || n < 0) return undefined;
      return Math.min(max, Math.round(n));
    };

    const gestationDays = cleanPosInt(obj.gestationDays, 750);
    const weanDaysAfterBirth = cleanPosInt(obj.weanDaysAfterBirth, 600);
    const rebreedDaysAfterBirth = cleanNonNegInt(obj.rebreedDaysAfterBirth, 600);
    const maturityDays = cleanPosInt(obj.maturityDays, 1500);

    let milestoneOverrides: BreedMilestoneOffsetOverride[] | undefined;
    if (Array.isArray(obj.milestoneOverrides)) {
      const byLabelKey = new Map<string, BreedMilestoneOffsetOverride>();
      for (const mo of obj.milestoneOverrides) {
        if (!mo || typeof mo !== 'object' || Array.isArray(mo)) continue;
        const mObj = mo as Record<string, unknown>;
        const label = typeof mObj.label === 'string' ? mObj.label.trim().slice(0, 120) : '';
        const daysNum = Number(mObj.daysOffset);
        if (!label || !Number.isFinite(daysNum) || daysNum < 0) continue;
        byLabelKey.set(label.toLowerCase(), {
          label,
          daysOffset: Math.min(700, Math.round(daysNum)),
        });
      }
      if (byLabelKey.size > 0) {
        milestoneOverrides = Array.from(byLabelKey.values());
      }
    }

    if (
      gestationDays === undefined &&
      weanDaysAfterBirth === undefined &&
      rebreedDaysAfterBirth === undefined &&
      maturityDays === undefined &&
      (!milestoneOverrides || milestoneOverrides.length === 0)
    ) {
      continue;
    }

    const clean: BreedScheduleOverride = { breed };
    if (gestationDays !== undefined) clean.gestationDays = gestationDays;
    if (weanDaysAfterBirth !== undefined) clean.weanDaysAfterBirth = weanDaysAfterBirth;
    if (rebreedDaysAfterBirth !== undefined) clean.rebreedDaysAfterBirth = rebreedDaysAfterBirth;
    if (maturityDays !== undefined) clean.maturityDays = maturityDays;
    if (milestoneOverrides && milestoneOverrides.length > 0) {
      clean.milestoneOverrides = milestoneOverrides;
    }
    byBreedKey.set(breed.toLowerCase(), clean);
  }
  return Array.from(byBreedKey.values()).sort((a, b) => a.breed.localeCompare(b.breed));
}

/** One point on a species target growth curve. */
export interface TargetWeightPoint {
  ageDays: number;
  weightGrams: number;
  label?: string;
}

/** Sorts and de-duplicates curve points by age, dropping invalid rows. */
export function normalizeTargetWeightCurve(raw: unknown): TargetWeightPoint[] {
  if (!Array.isArray(raw)) return [];
  const byAge = new Map<number, TargetWeightPoint>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const ageNum = Number(obj.ageDays);
    const weightNum = Number(obj.weightGrams);
    if (!Number.isFinite(ageNum) || ageNum < 0 || !Number.isFinite(weightNum) || weightNum <= 0) {
      continue;
    }
    const ageDays = Math.min(2000, Math.round(ageNum));
    const weightGrams = Math.round(weightNum);
    const label = typeof obj.label === 'string' ? obj.label.trim().slice(0, 60) : '';
    byAge.set(ageDays, {
      ageDays,
      weightGrams,
      ...(label ? { label } : {}),
    });
  }
  return Array.from(byAge.values()).sort((a, b) => a.ageDays - b.ageDays);
}

/** How a species names an animal whose parents are two different breeds. */
type CrossbreedNaming = 'cross-name' | 'mutt-type';

/**
 * Per-species crossbreed rules. Optional on a profile, so a profile saved before this setting
 * existed still loads and simply takes the defaults.
 */
interface SpeciesCrossbreedSettings {
  /** `cross-name` writes `<A> x <B>`; `mutt-type` writes the mutt breed below. */
  naming: CrossbreedNaming;
  /** The breed a mutt-named cross is listed as, e.g. `Mutt - Meat Type`. */
  muttBreed: string;
  /** Promote the offspring to the breed once the outcross ancestor leaves the pedigree. */
  autoPromote: boolean;
  /** Generations the outcross ancestor must clear. 3 is the 1/8 frontier. */
  pedigreeDepth: number;
}

const DEFAULT_CROSSBREED_SETTINGS: SpeciesCrossbreedSettings = {
  naming: 'cross-name',
  muttBreed: '',
  autoPromote: true,
  pedigreeDepth: 3,
};

/** Coerces a stored crossbreed block into a complete, valid setting. */
export function normalizeCrossbreedSettings(raw: unknown): SpeciesCrossbreedSettings {
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const naming: CrossbreedNaming = obj.naming === 'mutt-type' ? 'mutt-type' : 'cross-name';
  const muttBreed = typeof obj.muttBreed === 'string' ? obj.muttBreed.trim().slice(0, 60) : '';
  const depthNum = Number(obj.pedigreeDepth);
  const pedigreeDepth =
    Number.isFinite(depthNum) && depthNum >= 2 && depthNum <= 6
      ? Math.round(depthNum)
      : DEFAULT_CROSSBREED_SETTINGS.pedigreeDepth;
  return {
    naming,
    muttBreed,
    // A mutt-named cross has nothing to promote into, so promotion is off for that naming.
    autoPromote: naming === 'mutt-type' ? false : obj.autoPromote !== false,
    pedigreeDepth,
  };
}

/** The crossbreed settings to use for a profile, filling the defaults for an older record. */

/**
 * How strictly one ear number must be unique inside a species.
 * `Sex` is the default: the same number may belong to a buck and a doe, never to two of one sex.
 */
export type EarNumberUniquenessLevel = 'Species' | 'Breed' | 'Variety' | 'Sex' | 'Always Allowed';

/** The level a profile falls back to when it has no setting of its own. */
export const DEFAULT_EAR_NUMBER_UNIQUENESS: EarNumberUniquenessLevel = 'Sex';

/** Every level, in the order the settings screen offers them. */
export const EAR_NUMBER_UNIQUENESS_LEVELS: readonly EarNumberUniquenessLevel[] = [
  'Species',
  'Breed',
  'Variety',
  'Sex',
  'Always Allowed',
];

/** One line the species settings screen shows under each level. */
export const EAR_NUMBER_UNIQUENESS_EXAMPLES: Record<EarNumberUniquenessLevel, string> = {
  Species: 'Unique in the whole species, whatever the breed, variety or sex.',
  Breed: 'May repeat in another breed of the same species.',
  Variety: 'May repeat in another variety of the same breed.',
  Sex: 'May repeat when the sex differs; two of one sex may not share it.',
  'Always Allowed': 'A repeated ear number never opens a dialog.',
};

/**
 * Reads a stored level, falling back to `Sex`. This is also the migration: an older profile row has
 * no value, so it loads as the default instead of being rewritten on open.
 */
export function normalizeEarNumberUniqueness(raw: unknown): EarNumberUniquenessLevel {
  if (typeof raw === 'string') {
    const clean = raw.trim();
    if ((EAR_NUMBER_UNIQUENESS_LEVELS as readonly string[]).includes(clean)) {
      return clean as EarNumberUniquenessLevel;
    }
  }
  return DEFAULT_EAR_NUMBER_UNIQUENESS;
}

/** Default for the species option that creates a record for each stillborn young. */
/** Reads a stored opt-in, falling back to off; older profiles and new species start off. */
export function normalizeRecordStillbornOffspring(raw: unknown): boolean {
  return raw === true || raw === 1 || raw === '1';
}

/**
 * Livestock species biological schedule, sex/offspring terminology, and Master Task List templates.
 */
export interface SpeciesProfile {
  id: string;
  name: string;
  sortOrder?: number;
  defaultAnimalPrefix?: string;
  preferredUnit?: WeightUnit;
  memoText?: string;
  memoUpdatedAt?: string;
  gestationDays: number;
  rebreedDaysAfterBirth: number;
  weanDaysAfterBirth: number;
  maturityDays?: number;
  /** Months at which a newborn becomes a Junior; absent means the species default (rabbit 6, cavy 4). */
  juniorAgeMonths?: number;
  birthEventLabel: string;
  maleLabel: string;
  femaleLabel: string;
  offspringLabel: string;
  exampleBreeds: string[];
  milestones: SpeciesMilestoneTemplate[];
  breedOverrides?: BreedScheduleOverride[];
  targetWeightCurve?: TargetWeightPoint[];
  crossbreed?: SpeciesCrossbreedSettings;
  /** Optional so older profiles load; absent means `Sex`. */
  earNumberUniqueness?: EarNumberUniquenessLevel;
  /** When true, each stillborn young gets a Deceased animal record dated on the birth date. */
  recordStillbornOffspring?: boolean;
  /** Up to 5 optional breeder-defined custom fields for this species (WO-05). */
  customFields?: import('../customSpeciesFields').CustomFieldDefinition[];
  _rev?: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Individual animal registry record.
 * Multi-photo attachments live in the dedicated `AnimalPhoto` table (`animal_photos`) so core
 * pedigree and COI queries remain lightweight.
 */

/**
 * The memo a seeded sample species profile carries.
 *
 * `buildFullPredefinedSampleSnapshot()` writes this memo into every seeded species profile, and
 * `hasNonTestingWorkspaceData()` / `realRecordCount` must not read that text as the keeper's own
 * data — otherwise a sample-only install looks used and the sample strip and setup prompt stop.
 * Both sides call this builder, so the text has exactly one definition and the two cannot drift.
 */
export function buildSampleSpeciesMemo(speciesName: string): string {
  return (
    `Sample ${speciesName} notes.\n` +
    `- Feed order: check the bin level before the weekend.\n` +
    `- Breeding: watch the dam on the due list and have the birthing kit ready.\n` +
    `- Show: confirm entries and tattoo legibility the week before the deadline.`
  );
}

/** True when this memo text is the seeded sample memo for that species, not the keeper's own. */
export function isSampleSpeciesMemo(speciesName: string, memoText: string | undefined): boolean {
  const text = (memoText ?? '').trim();
  if (!text) return false;
  return text === buildSampleSpeciesMemo(speciesName).trim();
}
