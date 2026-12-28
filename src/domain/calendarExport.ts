/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Exports tasks and breeding dates as a standard calendar file that any calendar app can open.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * RFC 5545 iCalendar (`.ics`) Task & Breeding Milestone Export Engine.
 *
 * CROSS-PLATFORM MIGRATION GUARDRAIL:
 * 100% pure TypeScript with zero browser DOM dependencies.
 * Generates standards-compliant `.ics` files with optional `VALARM` notifications,
 * configurable animal name / prefix / ear-number formatting, appended species tags,
 * and direct deep links back into the app's task entry.
 */

import { utf8StringToBytes } from '@engine/binaryEncoding';
import { escapeIcsText, foldIcsContentLines, formatIcsAlarmTrigger } from '@engine/codecs/textFormats';
import { formatUtcStamp } from '@engine/codecs/icsStamp';
import { sha256HexPure } from '@engine/primitives/crypto';
import {
  escapeRegExp,
  sanitizePlainText,
  sanitizeSingleLineText,
  slugifySegment,
} from '@engine/primitives/sanitization';
import {
  addDaysIso,
  Animal,
  WorkspaceTask,
  BreedingRecord,
  CalendarSyncSettings,
  isSameSpecies,
  ShowEvent,
  normalizeCalendarAlarmList,
  normalizeCalendarSyncSettings,
  nowIsoUtc,
  SpeciesProfile,
  stripAnimalNamePrefix,
  todayDateIso,
  linkedAnimalStatusLabel,
  YMD_DATE,
} from './models';
import {
  loadQuietHoursPrefs,
  parseTimeMinutes,
  resolveEffectiveReminderTime,
  type QuietHoursPrefs,
} from './quietHours';


export const CALENDAR_ALARM_LEAD_OPTIONS: Array<{ minutes: number; label: string }> = [
  { minutes: 0, label: 'At scheduled task time' },
  { minutes: 15, label: '15 minutes before' },
  { minutes: 30, label: '30 minutes before' },
  { minutes: 60, label: '1 hour before' },
  { minutes: 120, label: '2 hours before' },
  { minutes: 1440, label: '1 day before' },
  { minutes: 2880, label: '2 days before' },
];

export interface CalendarExportContext {
  animals?: Animal[];
  breedings?: BreedingRecord[];
  speciesProfiles?: SpeciesProfile[];
  /** Show dates and entry deadlines join the feed beside the chores, when supplied. */
  shows?: ShowEvent[];
  appBaseUrl?: string;
  /** Optional Quiet Hours override; defaults to saved localStorage prefs when omitted. */
  quietHours?: QuietHoursPrefs;
}

export interface PendingGoogleCalendarSync {
  tasks: WorkspaceTask[];
  filenameHint?: string;
}

export { formatIcsAlarmTrigger };

function getEffectiveCalendarAlarmOffsets(config: CalendarSyncSettings): number[] {
  return normalizeCalendarAlarmList(config.alarmMinutesBeforeList, config.alarmMinutesBefore);
}

function formatCalendarAlarmShortLabel(minutesBefore: number): string {
  const m = Math.max(0, Math.round(Number(minutesBefore) || 0));
  if (m === 0) return 'at time';
  if (m % 1440 === 0) {
    const days = m / 1440;
    return `${days}d before`;
  }
  if (m % 60 === 0) {
    const hrs = m / 60;
    return `${hrs}h before`;
  }
  return `${m}m before`;
}

export function formatCalendarAlarmSummary(config: CalendarSyncSettings): string {
  if (!config.alarmEnabled) return 'No alarm';
  const offsets = getEffectiveCalendarAlarmOffsets(config);
  return offsets.map(formatCalendarAlarmShortLabel).join(' + ');
}

function formatLocalFloatingDateTime(
  dateIso: string,
  hour: number,
  minute: number
): string {
  const compact = dateIso.replace(/-/g, '');
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  return `${compact}T${hh}${mm}00`;
}

/**
 * Builds a deep link URL pointing directly to the task entry inside the app's Species Dashboard.
 */
export function buildTaskAppDeepLink(
  appBaseUrl: string | undefined,
  task: Pick<WorkspaceTask, 'id' | 'species'>
): string {
  const cleanBase = (appBaseUrl || '').trim().split(/[?#]/)[0];
  if (!cleanBase) return '';
  return `${cleanBase}?route=dashboard&species=${encodeURIComponent(
    task.species
  )}&taskId=${encodeURIComponent(task.id)}`;
}

/**
 * A due date the calendar can actually carry: the shape a form and an import both write, and a real
 * day on the calendar. `2026-13-01` and `2026-02-30` match the shape but emit `DTSTART:20261301` /
 * `DTSTART:20260230`, which a client drops without telling anyone the chore is missing.
 */
function isRealIsoCalendarDate(iso: string | undefined): iso is string {
  const value = iso || '';
  if (!YMD_DATE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (month < 1 || month > 12 || day < 1) return false;
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year && utc.getUTCMonth() === month - 1 && utc.getUTCDate() === day
  );
}

function resolveAnimalDisplayToken(
  rawName: string,
  animal: Animal | undefined,
  config: CalendarSyncSettings,
  prefix: string
): string {
  const cleanName = (rawName || animal?.name || '').trim();
  const ear = (animal?.tattoo || '').trim();
  if (!config.includeAnimalName) {
    if (ear) return ear;
    return config.includeAnimalPrefix
      ? cleanName
      : stripAnimalNamePrefix(cleanName, prefix);
  }
  if (!config.includeAnimalPrefix) {
    return stripAnimalNamePrefix(cleanName, prefix);
  }
  return cleanName;
}

interface FormattedTaskTitleResult {
  title: string;
  matchedAnyInTitle: boolean;
  dam: Animal | undefined;
  prefix: string;
  config: CalendarSyncSettings;
}

function formatTaskTitleCore(
  task: WorkspaceTask,
  rawConfig?: Partial<CalendarSyncSettings>,
  context?: CalendarExportContext
): FormattedTaskTitleResult {
  const config = normalizeCalendarSyncSettings(rawConfig);
  const speciesProfile = context?.speciesProfiles?.find((sp) =>
    isSameSpecies(sp.name, task.species)
  );
  const prefix = (speciesProfile?.defaultAnimalPrefix || '').trim();

  const animalById = new Map<string, Animal>();
  for (const a of context?.animals || []) {
    animalById.set(a.id, a);
  }

  const breeding = task.linkedBreedingId
    ? context?.breedings?.find((b) => b.id === task.linkedBreedingId)
    : undefined;

  const dam =
    (breeding?.damId ? animalById.get(breeding.damId) : undefined) ||
    (task.linkedAnimalId ? animalById.get(task.linkedAnimalId) : undefined);
  const sire = breeding?.sireId ? animalById.get(breeding.sireId) : undefined;

  const replacementMap = new Map<string, string>();
  const registerReplacement = (rawName: string, animal: Animal | undefined) => {
    const key = (rawName || '').trim();
    if (!key) return;
    const token = resolveAnimalDisplayToken(key, animal, config, prefix);
    if (token) {
      replacementMap.set(key.toLowerCase(), token);
    }
  };

  if (dam) {
    registerReplacement(dam.name, dam);
  }
  if (breeding?.damName) {
    registerReplacement(breeding.damName, dam);
  }
  if (task.linkedAnimalName) {
    registerReplacement(task.linkedAnimalName, dam);
  }
  if (sire) {
    registerReplacement(sire.name, sire);
  }
  if (breeding?.sireName) {
    registerReplacement(breeding.sireName, sire);
  }

  let formattedTitle = (task.title || '').trim();
  const rawNames = new Set<string>();
  for (const candidate of [
    dam?.name,
    breeding?.damName,
    task.linkedAnimalName,
    sire?.name,
    breeding?.sireName,
  ]) {
    const clean = (candidate || '').trim();
    if (clean) rawNames.add(clean);
  }

  let matchedAnyInTitle = false;
  if (rawNames.size > 0 && formattedTitle) {
    const sortedNames = Array.from(rawNames).sort((a, b) => b.length - a.length);
    const pattern = new RegExp(
      sortedNames.map((n) => escapeRegExp(n)).join('|'),
      'gi'
    );
    formattedTitle = formattedTitle.replace(pattern, (match) => {
      matchedAnyInTitle = true;
      return replacementMap.get(match.toLowerCase()) || match;
    });
  }

  return {
    title: formattedTitle,
    matchedAnyInTitle,
    dam,
    prefix,
    config,
  };
}

/**
 * Formats an in-app `WorkspaceTask.title` according to user preferences across the system:
 * - Optionally excludes the animal's name prefix (`includeAnimalPrefix: false`)
 * - Optionally excludes the animal's name entirely and uses its ear number/tattoo (`includeAnimalName: false`)
 * Note: Canonical stored `WorkspaceTask.title` values stay intact so toggling preferences updates
 * existing and future tasks non-destructively.
 */
export function formatSystemTaskTitle(
  task: WorkspaceTask,
  rawConfig?: Partial<CalendarSyncSettings>,
  context?: CalendarExportContext
): string {
  return formatTaskTitleCore(task, rawConfig, context).title;
}

/**
 * Formats an external calendar task summary according to user preferences:
 * - Optionally excludes the animal's name prefix (`includeAnimalPrefix: false`)
 * - Optionally excludes the animal's name entirely and uses its ear number/tattoo (`includeAnimalName: false`)
 * - Always appends `[Species]` at the end of the external calendar task title
 */
export function formatExternalCalendarTaskSummary(
  task: WorkspaceTask,
  rawConfig?: Partial<CalendarSyncSettings>,
  context?: CalendarExportContext
): string {
  const {
    title,
    matchedAnyInTitle,
    dam,
    prefix,
    config,
  } = formatTaskTitleCore(task, rawConfig, context);

  let formattedTitle = title;

  // If a manual chore is linked to an animal whose name wasn't typed in the chore title,
  // append the configured animal identifier (name, unprefixed name, or ear number).
  if (!matchedAnyInTitle && (dam || task.linkedAnimalName)) {
    const fallbackRaw = dam?.name || task.linkedAnimalName || '';
    const refToken = resolveAnimalDisplayToken(fallbackRaw, dam, config, prefix);
    if (refToken && !formattedTitle.toLowerCase().includes(refToken.toLowerCase())) {
      formattedTitle = formattedTitle ? `${formattedTitle} — ${refToken}` : refToken;
    }
  }

  const speciesLower = (task.species || '').trim().toLowerCase();
  if (speciesLower) {
    const endsWithBracketSpecies = formattedTitle
      .toLowerCase()
      .endsWith(`[${speciesLower}]`);
    const endsWithParenSpecies = formattedTitle
      .toLowerCase()
      .endsWith(`(${speciesLower})`);
    if (!endsWithBracketSpecies && !endsWithParenSpecies) {
      formattedTitle = formattedTitle
        ? `${formattedTitle} [${task.species}]`
        : `[${task.species}]`;
    }
  }

  return formattedTitle;
}

interface GeneratedCalendarIcs {
  icsContent: string;
  eventCount: number;
  filename: string;
}

/**
 * Builds an RFC 5545 `.ics` calendar payload containing one `VEVENT` per dated `WorkspaceTask`
 * (plus, when `context.shows` is supplied, one per show date and one per entry deadline) with
 * optional `VALARM` display notification/alarm triggers and deep links back into the app.
 * Returns `null` when neither the tasks nor the supplied shows carry a valid `YYYY-MM-DD` date.
 */
export function buildIcsCalendarForTasks(
  tasks: WorkspaceTask[],
  rawConfig?: Partial<CalendarSyncSettings>,
  workspaceName: string = 'pedigree',
  filenameHint?: string,
  context?: CalendarExportContext
): GeneratedCalendarIcs | null {
  const datedTasks = tasks.filter((t) => isRealIsoCalendarDate(t.dueDateIso));
  const datedShows = (context?.shows || []).filter((s) => isRealIsoCalendarDate(s.eventDateIso));
  if (datedTasks.length === 0 && datedShows.length === 0) return null;

  const config = normalizeCalendarSyncSettings(rawConfig);
  const effectiveReminderTime = resolveEffectiveReminderTime(
    config.reminderTimeLocal,
    context?.quietHours ?? loadQuietHoursPrefs()
  );
  const isAllDay = effectiveReminderTime === 'VALUE=DATE';
  const effectiveMinutes = isAllDay ? null : parseTimeMinutes(effectiveReminderTime);
  const startHour = effectiveMinutes !== null ? Math.floor(effectiveMinutes / 60) : 8;
  const startMin = effectiveMinutes !== null ? effectiveMinutes % 60 : 0;
  const durationMinutes = 30;

  const totalEndMins = startHour * 60 + startMin + durationMinutes;
  const endDayRollover = Math.floor(totalEndMins / 1440);
  const endHour = Math.floor((totalEndMins % 1440) / 60);
  const endMin = totalEndMins % 60;

  // One date span rule for every entry in the feed, so a show day is formatted exactly like a chore.
  const formatEventSpan = (dateIso: string): { dtStartLine: string; dtEndLine: string } => {
    const endDateIso = endDayRollover > 0 ? addDaysIso(dateIso, endDayRollover) : dateIso;
    return {
      dtStartLine: isAllDay
        ? `DTSTART;VALUE=DATE:${dateIso.replace(/-/g, '')}`
        : `DTSTART:${formatLocalFloatingDateTime(dateIso, startHour, startMin)}`,
      dtEndLine: isAllDay
        ? `DTEND;VALUE=DATE:${addDaysIso(dateIso, 1).replace(/-/g, '')}`
        : `DTEND:${formatLocalFloatingDateTime(endDateIso, endHour, endMin)}`,
    };
  };

  // A show title carries the same `[Species]` tag as a chore title, and never doubles it.
  const formatShowSummary = (show: ShowEvent, suffix = ''): string => {
    const base = `${(show.name || '').trim() || 'Show'}${suffix}`;
    const speciesLower = (show.species || '').trim().toLowerCase();
    if (!speciesLower) return base;
    const lower = base.toLowerCase();
    if (lower.endsWith(`[${speciesLower}]`) || lower.endsWith(`(${speciesLower})`)) return base;
    return `${base} [${show.species}]`;
  };

  const dtStamp = formatUtcStamp(nowIsoUtc());
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//pedigree//calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`${workspaceName || 'pedigree'} Tasks`)}`,
  ];

  const animalById = new Map<string, Animal>();
  for (const a of context?.animals || []) {
    animalById.set(a.id, a);
  }

  for (const task of datedTasks) {
    const { dtStartLine, dtEndLine } = formatEventSpan(task.dueDateIso);

    const summaryText = formatExternalCalendarTaskSummary(task, config, context);
    const speciesProfile = context?.speciesProfiles?.find((sp) =>
      isSameSpecies(sp.name, task.species)
    );
    const prefix = (speciesProfile?.defaultAnimalPrefix || '').trim();
    const linkedAnimal = task.linkedAnimalId ? animalById.get(task.linkedAnimalId) : undefined;
    const animalLine = (() => {
      if (!linkedAnimal && !task.linkedAnimalName) return '';
      const resolved = resolveAnimalDisplayToken(
        task.linkedAnimalName || linkedAnimal?.name || '',
        linkedAnimal,
        config,
        prefix
      );
      if (!config.includeAnimalName && linkedAnimal?.tattoo?.trim()) {
        return `Animal ID: ${resolved}`;
      }
      return resolved ? `Animal: ${resolved}` : '';
    })();

    const taskDeepLink = buildTaskAppDeepLink(context?.appBaseUrl, task);

    const descParts = [
      workspaceName ? `Workspace: ${workspaceName}` : '',
      `Species: ${task.species}`,
      `Category: ${task.category}`,
      `Priority: ${task.priority}`,
      animalLine,
      task.linkedBreedingId ? 'Source: Breeding milestone cascade' : 'Source: Manual task',
      taskDeepLink ? `Open Task in App: ${taskDeepLink}` : '',
    ].filter(Boolean);

    const icsPriority = task.priority === 'High' ? 1 : task.priority === 'Low' ? 9 : 5;

    lines.push(
      'BEGIN:VEVENT',
      `UID:pedigree-task-${task.id}@pedigree.local`,
      `DTSTAMP:${dtStamp}`,
      dtStartLine,
      dtEndLine,
      `SUMMARY:${escapeIcsText(summaryText)}`,
      `DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`,
      ...(taskDeepLink ? [`URL;VALUE=URI:${taskDeepLink}`] : []),
      `CATEGORIES:${escapeIcsText(task.species)},${escapeIcsText(task.category)}`,
      `PRIORITY:${icsPriority}`,
      `STATUS:${task.completed ? 'COMPLETED' : 'CONFIRMED'}`
    );

    if (config.alarmEnabled) {
      const alarmOffsets = getEffectiveCalendarAlarmOffsets(config);
      for (const offsetMins of alarmOffsets) {
        lines.push(
          'BEGIN:VALARM',
          'ACTION:DISPLAY',
          `DESCRIPTION:${escapeIcsText(`Reminder: ${summaryText}`)}`,
          `TRIGGER:${formatIcsAlarmTrigger(offsetMins)}`,
          'END:VALARM'
        );
      }
    }

    lines.push('END:VEVENT');
  }

  let showEventCount = 0;
  for (const show of datedShows) {
    // No URL on a show entry: the app has no route that opens a show, so a link here would only
    // land the user on the dashboard. Task links keep theirs because `taskId` is honoured at boot.
    const entries: Array<{
      uid: string;
      dateIso: string;
      summary: string;
      description: string;
    }> = [
      {
        uid: `pedigree-show-${show.id}@pedigree.local`,
        dateIso: show.eventDateIso,
        summary: formatShowSummary(show),
        description: [
          workspaceName ? `Workspace: ${workspaceName}` : '',
          `Species: ${show.species}`,
          show.location ? `Location: ${show.location}` : '',
          show.sanctioningBody ? `Sanctioning Body: ${show.sanctioningBody}` : '',
          show.entryDeadlineIso ? `Entry Deadline: ${show.entryDeadlineIso}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      },
    ];
    // A show without an entry deadline is one calendar day; with one it is two, never zero.
    if (isRealIsoCalendarDate(show.entryDeadlineIso)) {
      entries.push({
        uid: `pedigree-show-${show.id}-entry@pedigree.local`,
        dateIso: show.entryDeadlineIso,
        summary: formatShowSummary(show, ' — Entry Deadline'),
        description: [
          workspaceName ? `Workspace: ${workspaceName}` : '',
          `Species: ${show.species}`,
          `Entry deadline for ${(show.name || '').trim() || 'the show'} on ${show.eventDateIso}`,
          show.location ? `Location: ${show.location}` : '',
          show.entryDeadlineIso ? `Entry Deadline: ${show.entryDeadlineIso}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      });
    }

    for (const entry of entries) {
      const { dtStartLine, dtEndLine } = formatEventSpan(entry.dateIso);
      lines.push(
        'BEGIN:VEVENT',
        `UID:${entry.uid}`,
        `DTSTAMP:${dtStamp}`,
        dtStartLine,
        dtEndLine,
        `SUMMARY:${escapeIcsText(entry.summary)}`,
        `DESCRIPTION:${escapeIcsText(entry.description)}`,
        `CATEGORIES:${escapeIcsText(show.species)},Show`,
        'STATUS:CONFIRMED'
      );

      if (config.alarmEnabled) {
        for (const offsetMins of getEffectiveCalendarAlarmOffsets(config)) {
          lines.push(
            'BEGIN:VALARM',
            'ACTION:DISPLAY',
            `DESCRIPTION:${escapeIcsText(`Reminder: ${entry.summary}`)}`,
            `TRIGGER:${formatIcsAlarmTrigger(offsetMins)}`,
            'END:VALARM'
          );
        }
      }

      lines.push('END:VEVENT');
      showEventCount++;
    }
  }

  lines.push('END:VCALENDAR');

  const stamp = todayDateIso();
  const singleShow = datedTasks.length === 0 && datedShows.length === 1 ? datedShows[0] : undefined;
  const feedSpecies = datedTasks.length > 0 ? datedTasks[0].species : datedShows[0]?.species || '';
  const filename =
    datedTasks.length === 1 && datedShows.length === 0
      ? `${slugifySegment(
          filenameHint || formatSystemTaskTitle(datedTasks[0], config, context),
          'pedigree-task',
          40
        )}-${datedTasks[0].dueDateIso}.ics`
      : singleShow
        ? `${slugifySegment(filenameHint || singleShow.name, 'pedigree-show', 40)}-${
            singleShow.eventDateIso
          }.ics`
        : `${slugifySegment(
            filenameHint || `${feedSpecies || 'pedigree'}-pedigree-tasks`,
            'pedigree-task',
            40
          )}-${stamp}.ics`;

  return {
    icsContent: `${foldIcsContentLines(lines).join('\r\n')}\r\n`,
    eventCount: datedTasks.length + showEventCount,
    filename,
  };
}

interface GoogleCalendarEventPayload {
  /** Deterministic Google Calendar base32hex event ID (`[a-v0-9]`, 5–1024 chars) to deduplicate retries/updates. */
  id?: string;
  summary: string;
  description: string;
  start: { dateTime?: string; date?: string; timeZone?: string };
  end: { dateTime?: string; date?: string; timeZone?: string };
  reminders: {
    useDefault: boolean;
    overrides?: Array<{ method: 'popup'; minutes: number }>;
  };
  source?: { title: string; url: string };
}

/**
 * Generates a deterministic Google Calendar API v3 compatible event `id` strictly using
 * lowercase base32hex characters (`[a-v0-9]`, 36 chars long) derived from `task.id`.
 */
export function buildDeterministicGoogleCalendarEventId(taskId: string): string {
  const hashHex = sha256HexPure(`pedigree-task:${String(taskId || '').trim()}`);
  return `cped${hashHex.slice(0, 32).toLowerCase()}`;
}

function buildTaskCalendarMetadata(
  task: WorkspaceTask,
  config: CalendarSyncSettings,
  workspaceName: string,
  context?: CalendarExportContext
): {
  summaryText: string;
  descriptionText: string;
  taskDeepLink: string;
  startDateIso: string;
  startTimeHm: string;
  endDateIso: string;
  endTimeHm: string;
} {
  const effectiveReminderTime = resolveEffectiveReminderTime(
    config.reminderTimeLocal,
    context?.quietHours ?? loadQuietHoursPrefs()
  );
  const isAllDay = effectiveReminderTime === 'VALUE=DATE';
  const effectiveMinutes = isAllDay ? null : parseTimeMinutes(effectiveReminderTime);
  const startHour = effectiveMinutes !== null ? Math.floor(effectiveMinutes / 60) : 8;
  const startMin = effectiveMinutes !== null ? effectiveMinutes % 60 : 0;
  const totalEndMins = startHour * 60 + startMin + 30;
  const endDayRollover = Math.floor(totalEndMins / 1440);
  const endHour = Math.floor((totalEndMins % 1440) / 60);
  const endMin = totalEndMins % 60;

  const endDateIso =
    endDayRollover > 0 ? addDaysIso(task.dueDateIso, endDayRollover) : task.dueDateIso;
  const startTimeHm = `${String(startHour).padStart(2, '0')}:${String(startMin).padStart(2, '0')}`;
  const endTimeHm = `${String(endHour).padStart(2, '0')}:${String(endMin).padStart(2, '0')}`;

  const summaryText = formatExternalCalendarTaskSummary(task, config, context);
  const speciesProfile = context?.speciesProfiles?.find((sp) =>
    isSameSpecies(sp.name, task.species)
  );
  const prefix = (speciesProfile?.defaultAnimalPrefix || '').trim();
  const linkedAnimal = context?.animals?.find((a) => a.id === task.linkedAnimalId);

  const animalLine = (() => {
    if (!linkedAnimal && !task.linkedAnimalName) return '';
    const resolved = resolveAnimalDisplayToken(
      task.linkedAnimalName || linkedAnimal?.name || '',
      linkedAnimal,
      config,
      prefix
    );
    if (!config.includeAnimalName && linkedAnimal?.tattoo?.trim()) {
      return `Animal ID: ${resolved}`;
    }
    return resolved ? `Animal: ${resolved}` : '';
  })();

  const taskDeepLink = buildTaskAppDeepLink(context?.appBaseUrl, task);
  const descParts = [
    workspaceName ? `Workspace: ${workspaceName}` : '',
    `Species: ${task.species}`,
    `Category: ${task.category}`,
    `Priority: ${task.priority}`,
    animalLine,
    task.linkedBreedingId ? 'Source: Breeding milestone cascade' : 'Source: Manual task',
    taskDeepLink ? `Open Task in App: ${taskDeepLink}` : '',
  ].filter(Boolean);

  return {
    summaryText,
    descriptionText: descParts.join('\n'),
    taskDeepLink,
    startDateIso: task.dueDateIso,
    startTimeHm,
    endDateIso,
    endTimeHm,
  };
}

/**
 * Builds a Google Calendar v3 event payload for a dated `WorkspaceTask`.
 * Returns `null` if the task does not have a valid `YYYY-MM-DD` due date.
 */
export function buildGoogleCalendarEventPayload(
  task: WorkspaceTask,
  rawConfig?: Partial<CalendarSyncSettings>,
  workspaceName: string = 'pedigree',
  timeZone: string = 'UTC',
  context?: CalendarExportContext
): GoogleCalendarEventPayload | null {
  if (!isRealIsoCalendarDate(task.dueDateIso)) return null;
  const config = normalizeCalendarSyncSettings(rawConfig);
  const isAllDay = config.reminderTimeLocal === 'VALUE=DATE';
  const meta = buildTaskCalendarMetadata(task, config, workspaceName, context);
  const safeTz = (timeZone || '').trim() || 'UTC';
  const alarmOffsets = getEffectiveCalendarAlarmOffsets(config);

  return {
    id: buildDeterministicGoogleCalendarEventId(task.id),
    summary: meta.summaryText,
    description: meta.descriptionText,
    start: isAllDay
      ? { date: meta.startDateIso }
      : {
          dateTime: `${meta.startDateIso}T${meta.startTimeHm}:00`,
          timeZone: safeTz,
        },
    end: isAllDay
      ? { date: addDaysIso(meta.startDateIso, 1) }
      : {
          dateTime: `${meta.endDateIso}T${meta.endTimeHm}:00`,
          timeZone: safeTz,
        },
    reminders: config.alarmEnabled
      ? {
          useDefault: false,
          overrides: alarmOffsets.slice(0, 5).map((minutes) => ({
            method: 'popup' as const,
            minutes,
          })),
        }
      : {
          useDefault: false,
          overrides: [],
        },
    ...(meta.taskDeepLink
      ? {
          source: {
            title: 'Open Task in The Free Pedigree Project',
            url: meta.taskDeepLink,
          },
        }
      : {}),
  };
}

/**
 * Builds prefilled external web calendar URLs (Google Calendar web + Outlook web)
 * for quick browser open when online, complementing `.ics` offline/desktop app handoff.
 */
export function buildExternalCalendarWebUrls(
  task: WorkspaceTask,
  rawConfig?: Partial<CalendarSyncSettings>,
  workspaceName: string = 'pedigree',
  context?: CalendarExportContext
): { googleWebUrl: string; outlookWebUrl: string } | null {
  if (!isRealIsoCalendarDate(task.dueDateIso)) return null;
  const config = normalizeCalendarSyncSettings(rawConfig);
  const isAllDay = config.reminderTimeLocal === 'VALUE=DATE';
  const meta = buildTaskCalendarMetadata(task, config, workspaceName, context);

  const gStart = isAllDay
    ? meta.startDateIso.replace(/-/g, '')
    : `${meta.startDateIso.replace(/-/g, '')}T${meta.startTimeHm.replace(':', '')}00`;
  const gEnd = isAllDay
    ? addDaysIso(meta.startDateIso, 1).replace(/-/g, '')
    : `${meta.endDateIso.replace(/-/g, '')}T${meta.endTimeHm.replace(':', '')}00`;
  const googleWebUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
    meta.summaryText
  )}&dates=${gStart}/${gEnd}&details=${encodeURIComponent(meta.descriptionText)}`;

  const outlookWebUrl = isAllDay
    ? `https://outlook.live.com/calendar/0/deeplink/compose?path=/calendar/action/compose&rru=addevent&subject=${encodeURIComponent(
        meta.summaryText
      )}&startdt=${encodeURIComponent(meta.startDateIso)}&enddt=${encodeURIComponent(
        addDaysIso(meta.startDateIso, 1)
      )}&allday=true&body=${encodeURIComponent(meta.descriptionText)}`
    : `https://outlook.live.com/calendar/0/deeplink/compose?path=/calendar/action/compose&rru=addevent&subject=${encodeURIComponent(
        meta.summaryText
      )}&startdt=${encodeURIComponent(
        `${meta.startDateIso}T${meta.startTimeHm}:00`
      )}&enddt=${encodeURIComponent(
        `${meta.endDateIso}T${meta.endTimeHm}:00`
      )}&body=${encodeURIComponent(meta.descriptionText)}`;

  return { googleWebUrl, outlookWebUrl };
}

interface MultiSpeciesAgendaItem {
  id: string;
  kind: 'task' | 'birth';
  species: string;
  dueDateIso: string;
  title: string;
  subtitle: string;
  isOverdue: boolean;
  isDueToday: boolean;
  task?: WorkspaceTask;
  breeding?: BreedingRecord;
}

interface MultiSpeciesAgendaSummary {
  horizonDays: 7 | 14 | 31;
  cutoffIso: string;
  items: MultiSpeciesAgendaItem[];
  overdueCount: number;
  todayCount: number;
  upcomingCount: number;
  exportableTasks: WorkspaceTask[];
}

/**
 * Builds a chronologically sorted multi-species agenda covering open dated tasks
 * and active projected births across ONLY configured `speciesProfiles` within the
 * next `horizonDays` (7, 14 or 31 days), plus any overdue open chores.
 */
export function buildMultiSpeciesAgenda(params: {
  tasks: WorkspaceTask[];
  animals: Animal[];
  breedings: BreedingRecord[];
  speciesProfiles: SpeciesProfile[];
  calendarSync?: Partial<CalendarSyncSettings>;
  todayIso: string;
  horizonDays?: 7 | 14 | 31;
  speciesFilter?: string;
}): MultiSpeciesAgendaSummary {
  const horizonDays: 7 | 14 | 31 = params.horizonDays === 31 ? 31 : params.horizonDays === 14 ? 14 : 7;
  const cutoffIso = addDaysIso(params.todayIso, horizonDays);
  const filterClean = (params.speciesFilter || '').trim();

  const addedProfiles = params.speciesProfiles.filter((sp) =>
    filterClean ? isSameSpecies(sp.name, filterClean) : true
  );
  const addedSpeciesKeys = new Set(addedProfiles.map((sp) => sp.name.trim().toLowerCase()));
  const profileByKey = new Map<string, SpeciesProfile>();
  for (const sp of addedProfiles) {
    profileByKey.set(sp.name.trim().toLowerCase(), sp);
  }

  const archivedIds = new Set(
    params.animals
      .filter((a) => a.archived || a.status === 'Archived' || a.status === 'Sold' || a.status === 'Deceased')
      .map((a) => a.id)
  );

  const context: CalendarExportContext = {
    animals: params.animals,
    breedings: params.breedings,
    speciesProfiles: params.speciesProfiles,
  };

  const items: MultiSpeciesAgendaItem[] = [];
  const exportableTasks: WorkspaceTask[] = [];
  const linkedBirthBreedingIds = new Set<string>();

  for (const task of params.tasks) {
    if (task.completed) continue;
    if (!YMD_DATE.test(task.dueDateIso || '')) continue;
    const spKey = (task.species || '').trim().toLowerCase();
    if (!addedSpeciesKeys.has(spKey)) continue;
    if (task.dueDateIso > cutoffIso) continue;

    exportableTasks.push(task);
    if (task.linkedBreedingId && task.category === 'Birth Check') {
      linkedBirthBreedingIds.add(task.linkedBreedingId);
    }

    const formattedTitle = formatSystemTaskTitle(task, params.calendarSync, context);
    const spName = profileByKey.get(spKey)?.name || task.species;
    const linkedAnimal = task.linkedAnimalId
      ? params.animals.find((animal) => animal.id === task.linkedAnimalId)
      : undefined;
    const animalStatus = linkedAnimalStatusLabel(linkedAnimal);
    const animalMark = animalStatus
      ? ` · ${task.linkedAnimalName || linkedAnimal?.name || 'Linked Animal'} · ${animalStatus}`
      : '';
    items.push({
      id: `agenda-task-${task.id}`,
      kind: 'task',
      species: spName,
      dueDateIso: task.dueDateIso,
      title: formattedTitle || task.title,
      subtitle: `${spName} · ${task.category} · ${task.priority} priority${animalMark}`,
      isOverdue: task.dueDateIso < params.todayIso,
      isDueToday: task.dueDateIso === params.todayIso,
      task,
    });
  }

  for (const b of params.breedings) {
    if (!['Planned', 'Bred', 'Palpated Positive'].includes(b.status)) continue;
    if (linkedBirthBreedingIds.has(b.id)) continue;
    if (!YMD_DATE.test(b.expectedDueDateIso || '')) continue;
    const spKey = (b.species || '').trim().toLowerCase();
    if (!addedSpeciesKeys.has(spKey)) continue;
    if (b.damId && archivedIds.has(b.damId)) continue;
    if (b.expectedDueDateIso > cutoffIso) continue;

    const spProfile = profileByKey.get(spKey);
    const spName = spProfile?.name || b.species;
    const birthEvent = spProfile?.birthEventLabel || 'Due Date';
    items.push({
      id: `agenda-birth-${b.id}`,
      kind: 'birth',
      species: spName,
      dueDateIso: b.expectedDueDateIso,
      title: `Expected ${birthEvent}: ${b.damName || 'Unknown Dam'} (× ${b.sireName || 'Unknown Sire'})`,
      subtitle: `${spName} · Breeding (${b.status})`,
      isOverdue: b.expectedDueDateIso < params.todayIso,
      isDueToday: b.expectedDueDateIso === params.todayIso,
      breeding: b,
    });
  }

  items.sort((a, b) => {
    const dCmp = a.dueDateIso.localeCompare(b.dueDateIso);
    if (dCmp !== 0) return dCmp;
    if (a.kind !== b.kind) return a.kind === 'task' ? -1 : 1;
    return a.species.localeCompare(b.species);
  });

  exportableTasks.sort((a, b) => a.dueDateIso.localeCompare(b.dueDateIso));

  let overdueCount = 0;
  let todayCount = 0;
  let upcomingCount = 0;
  for (const item of items) {
    if (item.isOverdue) overdueCount++;
    else if (item.isDueToday) todayCount++;
    else upcomingCount++;
  }

  return {
    horizonDays,
    cutoffIso,
    items,
    overdueCount,
    todayCount,
    upcomingCount,
    exportableTasks,
  };
}

/** One event with full start/end values, as a fetched calendar supplies it. */
interface GenericIcsEventInput {
  readonly uid?: string;
  readonly title: string;
  readonly description?: string;
  readonly location?: string;
  readonly url?: string;
  readonly allDay?: boolean;
  readonly startDateIso?: string;
  readonly endDateIso?: string;
  readonly startDateTime?: string;
  readonly endDateTime?: string;
}

interface GenericIcsEventExportOptions {
  readonly calendarName?: string;
  readonly prodId?: string;
  readonly uidDomain?: string;
  readonly defaultDurationMinutes?: number;
  readonly dtStampIso?: string;
}

export interface GenericIcsEventExportOutput {
  readonly icsText: string;
  readonly bytes: Uint8Array;
  readonly eventCount: number;
  readonly suggestedFilename: string;
}

interface FormattedExportIcsDateTime {
  readonly value: string;
  readonly hasZone: boolean;
}

function addDaysToCompactIsoDate(iso: string, days: number): string {
  return addDaysIso(iso, days).replace(/-/g, '');
}

/** Converts an RFC 3339 date-time to compact UTC (Z) or floating local iCalendar form. */
function formatExportIcsDateTime(raw: string | undefined): FormattedExportIcsDateTime | null {
  const value = (raw || '').trim();
  if (!value) return null;
  if (/(?:Z|[+-]\d{2}:?\d{2})$/.test(value)) {
    const parsed = new Date(value);
    if (!Number.isFinite(parsed.getTime())) return null;
    return { value: parsed.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''), hasZone: true };
  }
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(value);
  if (!match) return null;
  return {
    value: `${match[1].replace(/-/g, '')}T${match[2]}${match[3]}${match[4] || '00'}`,
    hasZone: false,
  };
}

function addMinutesToExportIcsDateTime(
  formatted: FormattedExportIcsDateTime,
  minutes: number
): FormattedExportIcsDateTime {
  const compact = formatted.value;
  const year = Number(compact.slice(0, 4));
  const month = Number(compact.slice(4, 6));
  const day = Number(compact.slice(6, 8));
  const hour = Number(compact.slice(9, 11));
  const minute = Number(compact.slice(11, 13));
  const second = Number(compact.slice(13, 15));
  const dt = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  dt.setUTCMinutes(dt.getUTCMinutes() + Math.max(1, minutes));
  const next = `${String(dt.getUTCFullYear()).padStart(4, '0')}${String(dt.getUTCMonth() + 1).padStart(2, '0')}${String(dt.getUTCDate()).padStart(2, '0')}T${String(dt.getUTCHours()).padStart(2, '0')}${String(dt.getUTCMinutes()).padStart(2, '0')}${String(dt.getUTCSeconds()).padStart(2, '0')}`;
  return { value: formatted.hasZone ? `${next}Z` : next, hasZone: formatted.hasZone };
}

/**
 * Builds an `.ics` from events that already carry exact start and end values: all-day events as
 * RFC 5545 DATE values and timed events as UTC (or floating) DATE-TIME values, with explicit UIDs,
 * escaping, 75-octet folding and CRLF line endings.
 */
export function buildGenericIcsCalendarFromEvents(
  events: readonly GenericIcsEventInput[],
  options: GenericIcsEventExportOptions = {}
): GenericIcsEventExportOutput {
  const calName = sanitizeSingleLineText(options.calendarName || 'Calendar Export', 120);
  const prodId = options.prodId || '-//CoreModules//CalendarFeed//EN';
  const uidDomain = options.uidDomain || 'local.calendar';
  const dtStamp = formatUtcStamp(options.dtStampIso || new Date().toISOString());
  const defaultDuration = options.defaultDurationMinutes ?? 30;

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${prodId}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
  ];

  let count = 0;
  for (const event of events) {
    const allDayStart = isRealIsoCalendarDate(event.startDateIso) ? event.startDateIso : undefined;
    const timedStart = formatExportIcsDateTime(event.startDateTime);
    const useAllDay = Boolean(allDayStart && (!timedStart || event.allDay));
    if (!useAllDay && !timedStart) continue;

    let dtStartLine: string;
    let dtEndLine: string;
    let startKey: string;
    if (useAllDay) {
      const startIso = allDayStart as string;
      const compactStart = startIso.replace(/-/g, '');
      const candidateEnd = isRealIsoCalendarDate(event.endDateIso)
        ? event.endDateIso
        : addDaysIso(startIso, 1);
      const compactEnd =
        candidateEnd > startIso
          ? candidateEnd.replace(/-/g, '')
          : addDaysToCompactIsoDate(startIso, 1);
      dtStartLine = `DTSTART;VALUE=DATE:${compactStart}`;
      dtEndLine = `DTEND;VALUE=DATE:${compactEnd}`;
      startKey = `D${startIso}`;
    } else {
      const start = timedStart as FormattedExportIcsDateTime;
      const parsedEnd = formatExportIcsDateTime(event.endDateTime);
      const end =
        parsedEnd && parsedEnd.value > start.value
          ? parsedEnd
          : addMinutesToExportIcsDateTime(start, defaultDuration);
      dtStartLine = `DTSTART:${start.value}`;
      dtEndLine = `DTEND:${end.value}`;
      startKey = `T${start.value}`;
    }

    const summary = sanitizeSingleLineText(event.title || 'Calendar Event', 200) || 'Calendar Event';
    const suppliedUid = sanitizeSingleLineText(event.uid || '', 500);
    const uid =
      suppliedUid || `${sha256HexPure(`${event.title}:${startKey}`).slice(0, 16)}@${uidDomain}`;
    count += 1;
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${escapeIcsText(uid)}`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(dtStartLine);
    lines.push(dtEndLine);
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    if (event.description) {
      lines.push(`DESCRIPTION:${escapeIcsText(sanitizePlainText(event.description, 4000))}`);
    }
    if (event.location) {
      lines.push(`LOCATION:${escapeIcsText(sanitizeSingleLineText(event.location, 200))}`);
    }
    if (event.url) {
      lines.push(`URL:${sanitizeSingleLineText(event.url, 500)}`);
    }
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  const icsText = `${foldIcsContentLines(lines).join('\r\n')}\r\n`;
  return {
    icsText,
    bytes: utf8StringToBytes(icsText),
    eventCount: count,
    suggestedFilename: `${slugifySegment(calName, 'calendar')}.ics`,
  };
}


