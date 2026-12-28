/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The calendar integration panel: sync settings, alarm lead times, the Google connection, the ICS import entry and its sample fixture.
 * PART 2 — FOR AI / DEVELOPERS: IMP-597; the bindings slice this panel reads is its props type.
 */

import { CLASSES } from './settingsClasses';
import {
  Bell,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  LogOut,
  RefreshCw,
} from 'lucide-react';

import { useRef, useState } from 'react';
import {
  CALENDAR_ALARM_LEAD_OPTIONS,
  formatCalendarAlarmSummary,
} from '../../domain/calendarExport';
import {
  isWithinQuietHours,
  loadQuietHoursPrefs,
  parseTimeMinutes,
  resolveEffectiveReminderTime,
  saveQuietHoursPrefs,
  type QuietHoursPrefs,
} from '../../domain/quietHours';
import { CalendarDeliveryMode } from '../../domain/models';
import { CalendarImportModal } from '.././CalendarImportModal';
import { GoogleSignInNotice } from '../ActionNotice';
import {
  calendarImportFallbackSpecies,
  type CalendarImportSettings,
} from '../../domain/calendarImportSettings';

import { isAppRouteEnabled } from '@app/ModuleHider';
import type { SettingsSyncBindings } from './useSettingsSyncBindings';

type CalendarSectionProps = Pick<
  SettingsSyncBindings,
  | 'activeSpeciesName'
  | 'applyGoogleTokenDraft'
  | 'baseId'
  | 'calendarImport'
  | 'calendarImportEvents'
  | 'calendarImportNotice'
  | 'calendarImportOpen'
  | 'calendarImportSample'
  | 'calendarSync'
  | 'connectGoogleCalendarNow'
  | 'deleteCalendarTask'
  | 'deleteCalendarTasks'
  | 'downloadGoogleCalendarIcs'
  | 'googleAuthConnected'
  | 'googleCalendarNotice'
  | 'googleCalendars'
  | 'googleEvents'
  | 'googleEventsBusy'
  | 'googleEventsError'
  | 'googleSyncBusy'
  | 'googleTokenDraft'
  | 'googleUserEmail'
  | 'importGoogleCalendarEvents'
  | 'onDisconnectGoogleCalendar'
  | 'onCreateCalendarBreedings'
  | 'onExportTasksToCalendar'
  | 'onRefreshGoogleCalendars'
  | 'onUpdateSettings'
  | 'openCalendarImport'
  | 'openDatedTasks'
  | 'readUpcomingGoogleEvents'
  | 'reviewGoogleCalendarEvents'
  | 'selectedAlarmOffsets'
  | 'setCalendarImportEvents'
  | 'setCalendarImportOpen'
  | 'setCalendarImportSample'
  | 'setGoogleTokenDraft'
  | 'shippedGoogleClientId'
  | 'snapshot'
  | 'speciesProfiles'
  | 'startSampleCalendarImport'
  | 'subunitOpen'
  | 'toggleAlarmOffset'
  | 'toggleSubunit'
  | 'updateCalendarImport'
  | 'updateCalendarSync'
>;

export function CalendarSection(props: CalendarSectionProps) {
  const { activeSpeciesName, applyGoogleTokenDraft, baseId, calendarImport, calendarImportEvents, calendarImportNotice, calendarImportOpen, calendarImportSample, calendarSync, connectGoogleCalendarNow, deleteCalendarTask, deleteCalendarTasks, downloadGoogleCalendarIcs, googleAuthConnected, googleCalendarNotice, googleCalendars, googleEvents, googleEventsBusy, googleEventsError, googleSyncBusy, googleTokenDraft, googleUserEmail, importGoogleCalendarEvents, onDisconnectGoogleCalendar, onCreateCalendarBreedings, onExportTasksToCalendar, onRefreshGoogleCalendars, onUpdateSettings, openCalendarImport, openDatedTasks, readUpcomingGoogleEvents, reviewGoogleCalendarEvents, selectedAlarmOffsets, setCalendarImportEvents, setCalendarImportOpen, setCalendarImportSample, setGoogleTokenDraft, shippedGoogleClientId, snapshot, speciesProfiles, startSampleCalendarImport, subunitOpen, toggleAlarmOffset, toggleSubunit, updateCalendarImport, updateCalendarSync } = props;

  const tasksEnabled = isAppRouteEnabled('tasks');
  const [quietHours, setQuietHours] = useState<QuietHoursPrefs>(() => loadQuietHoursPrefs());
  const [quietHoursAnnouncement, setQuietHoursAnnouncement] = useState('');
  const quietToggleId = `${baseId}-quiet-hours-toggle`;
  const quietStartId = `${baseId}-quiet-hours-start`;
  const quietEndId = `${baseId}-quiet-hours-end`;
  const digestToggleId = `${baseId}-morning-digest-toggle`;

  const quietHoursRef = useRef(quietHours);
  quietHoursRef.current = quietHours;

  const updateQuietHours = (patch: Partial<QuietHoursPrefs>, announcement?: string) => {
    const next = saveQuietHoursPrefs({ ...quietHoursRef.current, ...patch });
    quietHoursRef.current = next;
    setQuietHours(next);
    if (announcement) {
      setQuietHoursAnnouncement(announcement);
    }
  };

  const isAllDayReminder = calendarSync.reminderTimeLocal === 'VALUE=DATE';
  const hasValidReminderTime = parseTimeMinutes(calendarSync.reminderTimeLocal) !== null;
  const effectiveReminderTime = resolveEffectiveReminderTime(
    calendarSync.reminderTimeLocal,
    quietHours
  );
  const quietWindowPaused =
    quietHours.quietHoursEnabled && quietHours.quietStartLocal === quietHours.quietEndLocal;
  const reminderAdjustedByQuietHours =
    !isAllDayReminder &&
    hasValidReminderTime &&
    isWithinQuietHours(calendarSync.reminderTimeLocal, quietHours);
  const quietPreviewText = isAllDayReminder
    ? 'All-day reminder (unchanged by quiet hours)'
    : !hasValidReminderTime
    ? 'Reminder time not set'
    : !quietHours.quietHoursEnabled
    ? quietHours.morningDigestOnly
      ? `Reminder at ${calendarSync.reminderTimeLocal} · Morning digest on`
      : `Reminder at ${calendarSync.reminderTimeLocal} · Quiet hours off`
    : quietWindowPaused
    ? `Start and end match (${quietHours.quietStartLocal}) — quiet hours are paused`
    : reminderAdjustedByQuietHours
    ? `Quiet ${quietHours.quietStartLocal}–${quietHours.quietEndLocal} · Reminder adjusts to ${effectiveReminderTime}${
        quietHours.morningDigestOnly ? ' (morning digest)' : ''
      }`
    : `Quiet ${quietHours.quietStartLocal}–${quietHours.quietEndLocal} · Reminder stays at ${effectiveReminderTime}${
        quietHours.morningDigestOnly ? ' (morning digest)' : ''
      }`;
  // The species the herd actually holds: a workspace keeps every preset in its profiles, so the
  // profiles alone would never look like one species and the picker would never pre-pick.
  const herdSpeciesNames = Array.from(
    new Set(
      snapshot.animals
        .filter((animal) => !animal.archived && animal.species)
        .map((animal) => animal.species)
    )
  );
  // An empty herd still needs a pickable list, so the profiles stand in until the first animal lands.
  const speciesChoices =
    herdSpeciesNames.length > 0 ? herdSpeciesNames : speciesProfiles.map((profile) => profile.name);

  return (
    <>
            <section
              id={`${baseId}-section-calendar`}
              aria-labelledby={`${baseId}-heading-calendar`}
              className={`scroll-mt-4 ${CLASSES.t} ${CLASSES.D}`}
            >
              <button
                type="button"
                aria-expanded={subunitOpen.calendar}
                aria-controls={`${baseId}-panel-calendar`}
                onClick={() => toggleSubunit('calendar')}
                className={CLASSES.O}
              >
                <div className="min-w-0 flex-1">
                  <div className={`flex ${CLASSES.C}`}>
                    <h2
                      id={`${baseId}-heading-calendar`}
                      className={CLASSES.y}
                    >
                      <CalendarPlus className={`w-4 h-4 ${CLASSES.q}`} aria-hidden="true" />
                      <span>Calendar Integration &amp; Task Alarms</span>
                    </h2>
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded-md bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)]">
                      Two-way
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[var(--workspace-muted)]">
                      {isAllDayReminder
                        ? 'All day'
                        : hasValidReminderTime
                        ? effectiveReminderTime
                        : 'Time unset'}{' '}
                      ·{' '}
                      {calendarSync.alarmEnabled
                        ? `${selectedAlarmOffsets.length} alarm${selectedAlarmOffsets.length === 1 ? '' : 's'}`
                        : 'Alarms off'}
                    </span>
                  </div>
                  <p className={`${CLASSES.E} mt-0.5`}>
                    The app can read events from Google Calendar and send calendar events with alarms
                    out. The alarm rings only once you import the file or connect Google Calendar.
                  </p>
                </div>
                <span className={`inline-flex ${CLASSES.u}`}>
                  {subunitOpen.calendar ? (
                    <ChevronUp className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-4 h-4" aria-hidden="true" />
                  )}
                </span>
              </button>

              {subunitOpen.calendar && (
                <div
                  id={`${baseId}-panel-calendar`}
                  className={`space-y-5 pt-4 ${CLASSES.f}`}
                >
                  {/* Delivery Modes */}
                  <div className={`p-3.5 ${CLASSES.j} border ${CLASSES.J} text-xs`}>
                    <div className={CLASSES.c}>
                      Calendar Destination Mode
                    </div>

                    <div className="space-y-2">
                      {(
                        [
                          {
                            id: 'google_calendar' as CalendarDeliveryMode,
                            title: 'Google Calendar Web Links + .ICS Fallback',
                            desc: 'Preview tasks with online links and offline .ICS fallback.',
                          },
                          {
                            id: 'external_app_or_ics' as CalendarDeliveryMode,
                            title: 'External / Desktop Calendar App (Outlook, Apple, Android)',
                            desc: 'Hand .ICS to your device calendar app, no cloud connection needed.',
                          },
                          {
                            id: 'offline_ics' as CalendarDeliveryMode,
                            title: 'Offline .ICS File Download Only',
                            desc: 'Download standard .ICS files locally; no external account.',
                          },
                        ] as const
                      ).map((mode) => (
                        <label
                          key={mode.id}
                          className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                            calendarSync.deliveryMode === mode.id
                              ? 'border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)]/45'
                              : 'border-[var(--workspace-border)] bg-[var(--workspace-surface)]'
                          }`}
                        >
                          <input
                            type="radio"
                            name="calendar-delivery-mode"
                            checked={calendarSync.deliveryMode === mode.id}
                            onChange={() => updateCalendarSync({ deliveryMode: mode.id })}
                          />
                          <span>
                            <span className={`${CLASSES.c} block`}>
                              {mode.title}
                            </span>
                            <span className={`${CLASSES.b} block mt-0.5`}>
                              {mode.desc}
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>

                    {calendarSync.deliveryMode === 'google_calendar' && (
                      <div className={`p-3.5 ${CLASSES.j} border ${CLASSES.S} text-xs`}>
                        <div className={CLASSES.c}>
                          Google Calendar — connect and fetch
                        </div>
                        {!googleAuthConnected ? (
                          <div className="space-y-2.5">
                            <p className={`text-[11px] ${CLASSES.r}`}>
                              Connect your own Google account. Nothing leaves this device until you press
                              a button.
                            </p>
                            <p className={`text-[11px] ${CLASSES.r}`}>
                              What Google sees, only when you send or fetch: task titles, dates,
                              reminders and your calendar list. Consent is yours; the token stays in this
                              tab, and signing out forgets it.
                            </p>
                            {!shippedGoogleClientId && <GoogleSignInNotice />}
                            {shippedGoogleClientId ? (
                              <p className={`text-[11px] ${CLASSES.c}`}>
                                This build ships its own Google client — press Connect.
                              </p>
                            ) : (
                              <>
                                <label
                                  htmlFor="google-oauth-client-id"
                                  className={`text-[11px] ${CLASSES.c} block`}
                                >
                                  Google OAuth Client ID (Web application)
                                </label>
                                <input
                                  id="google-oauth-client-id"
                                  type="text"
                                  value={calendarSync.googleCalendarOAuthClientId}
                                  onChange={(e) =>
                                    updateCalendarSync({ googleCalendarOAuthClientId: e.target.value })
                                  }
                                  placeholder="apps.googleusercontent.com"
                                  title="1234-abcd.apps.googleusercontent.com"
                                  className={`w-full ${CLASSES.I} border ${CLASSES.e} text-xs`}
                                />
                                <p className={CLASSES.b}>
                                  Only a build without a shipped client needs this.
                                </p>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                void connectGoogleCalendarNow(
                                  calendarSync.googleCalendarOAuthClientId || undefined
                                )
                              }
                              disabled={
                                googleSyncBusy ||
                                (!calendarSync.googleCalendarOAuthClientId.trim() &&
                                  !shippedGoogleClientId)
                              }
                              className={`${CLASSES.g} min-h-[44px] px-3 py-2 ${CLASSES.s} ${CLASSES.h} disabled:opacity-50`}
                            >
                              Connect Google Calendar
                            </button>
                            <details className={`pt-1 ${CLASSES.f}`}>
                              <summary className={`min-h-[44px] text-[11px] ${CLASSES.c} cursor-pointer`}>
                                Advanced: paste a short-lived access token
                              </summary>
                              <div className="mt-1.5 space-y-1.5">
                                <p className={CLASSES.b}>
                                  For a wrapped build whose origin cannot complete the redirect.
                                </p>
                                <input
                                  id="google-access-token"
                                  type="text"
                                  value={googleTokenDraft}
                                  onChange={(e) => setGoogleTokenDraft(e.target.value)}
                                  placeholder="ya29.…"
                                  aria-label="Google access token"
                                  className={`w-full ${CLASSES.I} border ${CLASSES.e} text-xs font-mono`}
                                />
                                <button
                                  type="button"
                                  onClick={() => void applyGoogleTokenDraft()}
                                  disabled={googleSyncBusy || !googleTokenDraft.trim()}
                                  className={`${CLASSES.g} ${CLASSES.F} border ${CLASSES.z} font-semibold disabled:opacity-50`}
                                >
                                  Use access token
                                </button>
                              </div>
                            </details>
                            {googleEventsError && (
                              <p className="text-[11px] text-[var(--workspace-terracotta)]">
                                {googleEventsError}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            <div className={`flex flex-wrap ${CLASSES.m} gap-2`}>
                              <div className={`flex ${CLASSES.v} ${CLASSES.w} text-[var(--workspace-sage)]`}>
                                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                                <span>
                                  Connected{googleUserEmail ? ` as ${googleUserEmail}` : ' to Google Calendar'}
                                </span>
                              </div>
                              <div className={`flex ${CLASSES.v}`}>
                                {onRefreshGoogleCalendars && (
                                  <button
                                    type="button"
                                    onClick={() => void onRefreshGoogleCalendars()}
                                    disabled={googleSyncBusy}
                                    className={`${CLASSES.g} gap-1 min-h-[44px] px-2.5 py-1 rounded-lg ${CLASSES.a} ${CLASSES.P}`}
                                  >
                                    <RefreshCw className="w-3 h-3" aria-hidden="true" />
                                    Refresh
                                  </button>
                                )}
                                {onDisconnectGoogleCalendar && (
                                  <button
                                    type="button"
                                    onClick={() => void onDisconnectGoogleCalendar()}
                                    disabled={googleSyncBusy}
                                    className={`${CLASSES.g} gap-1 min-h-[44px] px-2.5 py-1 rounded-lg ${CLASSES.a} ${CLASSES.P}`}
                                  >
                                    <LogOut className="w-3 h-3" aria-hidden="true" />
                                    Sign out
                                  </button>
                                )}
                              </div>
                            </div>

                            {googleCalendars.length > 1 && (
                              <div className="space-y-1">
                                <label
                                  htmlFor="google-target-calendar"
                                  className={`text-[11px] ${CLASSES.c} block`}
                                >
                                  Target Google Calendar
                                </label>
                                <select
                                  id="google-target-calendar"
                                  value={calendarSync.googleCalendarId}
                                  onChange={(e) => {
                                    const picked = googleCalendars.find((c) => c.id === e.target.value);
                                    updateCalendarSync({
                                      googleCalendarId: e.target.value,
                                      googleCalendarName: picked?.summary || 'Google Calendar',
                                    });
                                  }}
                                  className={`w-full ${CLASSES.I} border ${CLASSES.e} text-xs`}
                                >
                                  {googleCalendars.map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.summary}
                                      {c.primary ? ' (Primary)' : ''}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}

                            <div className={`p-3 rounded-xl border ${CLASSES.k} space-y-2`}>
                              <div className="font-semibold text-[11px] text-[var(--workspace-ink)]">
                                Get your Google Calendar out
                              </div>
                              <p className={`text-[11px] ${CLASSES.r}`}>
                                Reads every calendar and event in this account, expands repeating
                                entries, and builds one .ics file on this device.
                              </p>
                              <div className={`flex ${CLASSES.C}`}>
                                <button
                                  type="button"
                                  onClick={() => void downloadGoogleCalendarIcs()}
                                  disabled={googleEventsBusy || googleSyncBusy}
                                  className={`${CLASSES.g} gap-1 min-h-[44px] px-3 py-1.5 ${CLASSES.s} ${CLASSES.w} disabled:opacity-50`}
                                >
                                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                  {googleEventsBusy
                                    ? 'Preparing Google Calendar…'
                                    : 'Download my Google Calendar (.ics)'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void importGoogleCalendarEvents()}
                                  disabled={googleEventsBusy || googleSyncBusy}
                                  className={`${CLASSES.g} ${CLASSES.I} border ${CLASSES.o} font-semibold hover:bg-[var(--workspace-subtle)] disabled:opacity-50`}
                                >
                                  Import from Google Calendar…
                                </button>
                              </div>
                              {googleCalendarNotice && (
                                <p className="text-[11px] text-[var(--workspace-sage)]">
                                  {googleCalendarNotice}
                                </p>
                              )}
                            </div>

                            <div className={`pt-2 ${CLASSES.f} space-y-2`}>
                              <button
                                type="button"
                                onClick={() => void readUpcomingGoogleEvents()}
                                disabled={googleEventsBusy}
                                className={`${CLASSES.g} gap-1 min-h-[44px] px-2.5 py-1 rounded-lg ${CLASSES.a} ${CLASSES.P} disabled:opacity-50`}
                              >
                                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                                {googleEventsBusy ? 'Reading Google Calendar…' : 'Fetch next 14 days'}
                              </button>
                              {googleEventsError && (
                                <p className="text-[11px] text-[var(--workspace-terracotta)]">
                                  {googleEventsError}
                                </p>
                              )}
                              {googleEvents.length > 0 && (
                                <button
                                  type="button"
                                  onClick={reviewGoogleCalendarEvents}
                                  className={`${CLASSES.g} min-h-[44px] px-2.5 py-1 rounded-lg ${CLASSES.a} ${CLASSES.P}`}
                                >
                                  Review these entries…
                                </button>
                              )}
                              {googleEvents.length > 0 && (
                                <ul
                                  role="region"
                                  tabIndex={0}
                                  aria-label="Upcoming Google Calendar events"
                                  className={`space-y-1 ${CLASSES.b} max-h-40 overflow-y-auto scrollbar-themed`}
                                >
                                  {googleEvents.map((event) => (
                                    <li
                                      key={event.id}
                                      className={`flex ${CLASSES.m} gap-2`}
                                    >
                                      <span className="truncate text-[var(--workspace-ink)]">
                                        {event.summary}
                                      </span>
                                      <span className="font-mono tabular-nums shrink-0">
                                        {event.allDay
                                          ? event.startIso
                                          : event.startIso.slice(0, 16).replace('T', ' ')}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                  {/* Reading a calendar back in is its own job, with its own heading: the card above
                      only sends chores out, and a keeper looking for the import found it there. */}
                  <div className={`p-3.5 ${CLASSES.j} border ${CLASSES.J} text-xs`}>
                    <div className={CLASSES.c}>
                      Calendar import &mdash; incoming
                    </div>
                    <p className={`text-[11px] ${CLASSES.r}`}>
                      Reads pairings from Google Calendar or a calendar file into your herd. Titles like{' '}
                      <code>RAB - bred Buck x Dam</code>, <code>Bred - Buck x Dam</code> or{' '}
                      <code>Due - Buck x Dam</code> become breeding records; other dated titles, such as
                      tasks and vet visits, stay unread.
                    </p>
                    <div className="space-y-2">
                      <div className={`text-[11px] ${CLASSES.c}`}>
                        Matching
                      </div>
                      <p className={`text-[11px] ${CLASSES.r}`}>
                        Each species code is set on its species page, beside the name. It only matches
                        an entry once a code has identified the species.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <label className={CLASSES.b}>
                          Entries name animals by
                          <select
                            value={calendarImport.identifierField}
                            onChange={(e) =>
                              updateCalendarImport({
                                identifierField: e.target
                                  .value as CalendarImportSettings['identifierField'],
                              })
                            }
                            className={`mt-1 w-full min-h-[44px] px-2 rounded-lg border ${CLASSES.e} text-xs`}
                          >
                            <option value="name">Animal name</option>
                            <option value="tattoo">Number / tattoo</option>
                            <option value="full">Full name and number</option>
                          </select>
                        </label>
                        <label className={CLASSES.b}>
                          Pairing order
                          <select
                            value={calendarImport.pairOrder}
                            onChange={(e) =>
                              updateCalendarImport({
                                pairOrder: e.target.value as CalendarImportSettings['pairOrder'],
                              })
                            }
                            className={`mt-1 w-full min-h-[44px] px-2 rounded-lg border ${CLASSES.e} text-xs`}
                          >
                            <option value="either">Either — read the sexes</option>
                            <option value="sire-first">Sire first</option>
                            <option value="dam-first">Dam first</option>
                          </select>
                        </label>
                        <label className="flex items-start gap-2 text-[11px] text-[var(--workspace-ink)] sm:col-span-2">
                          <input
                            type="checkbox"
                            checked={calendarImport.titlesHaveNoSpeciesCode}
                            onChange={(e) =>
                              updateCalendarImport({ titlesHaveNoSpeciesCode: e.target.checked })
                            }
                          />
                          <span>
                            <span className="font-semibold block">
                              My calendar titles have no species code
                            </span>
                            <span className={`${CLASSES.B} mt-0.5 leading-relaxed`}>
                              Entries like <code>Bred - Daisy x Buck</code> or{' '}
                              <code>Due - Daisy x Buck</code>. The species is settled from both animals
                              when both are in your herd; the species you pick here is used when a name
                              is missing.
                            </span>
                          </span>
                        </label>
                        {calendarImport.titlesHaveNoSpeciesCode && (
                          <label className={`${CLASSES.b} sm:col-span-2`}>
                            Species for titles without a code
                            <select
                              value={calendarImportFallbackSpecies(calendarImport, speciesChoices)}
                              onChange={(e) =>
                                updateCalendarImport({ defaultSpeciesName: e.target.value })
                              }
                              className={`mt-1 w-full min-h-[44px] px-2 rounded-lg border ${CLASSES.e} text-xs`}
                            >
                              <option value="">Choose a species…</option>
                              {speciesChoices.map((name) => (
                                <option key={name} value={name}>
                                  {name}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                      </div>
                      <div className="pt-1 space-y-1.5">
                        <div className={`text-[11px] ${CLASSES.c}`}>
                          Use a calendar file (.ics)
                        </div>
                        <p className={`text-[11px] ${CLASSES.r}`}>
                          To get a file out of Google Calendar: open Google Calendar settings → Export and
                          download the .ics zip. Google Tasks are not in that zip.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openCalendarImport()}
                        className={`${CLASSES.g} ${CLASSES.F} border ${CLASSES.z} font-semibold`}
                      >
                        Review a calendar file (.ics)…
                      </button>

                      <div className="mt-1.5 rounded-lg border border-dashed border-[var(--workspace-border)] p-2.5 space-y-1.5">
                        <div className={`text-[11px] ${CLASSES.c}`}>
                          Test the import
                        </div>
                        <p className={`text-[11px] ${CLASSES.r}`}>
                          Loads a small sample calendar from your herd — one match, one misspelt name,
                          one unknown code and one non-pairing — so you can walk the whole review
                          without a file. Nothing is saved. It needs an animal in the herd and a
                          species code, so it can match.
                        </p>
                        <button
                          type="button"
                          onClick={startSampleCalendarImport}
                          className={`${CLASSES.g} min-h-[44px] px-3 py-2 ${CLASSES.n} border ${CLASSES.z} font-semibold`}
                        >
                          Load the sample calendar
                        </button>
                      </div>
                    </div>

                    <CalendarImportModal
                      open={calendarImportOpen}
                      onClose={() => {
                        setCalendarImportOpen(false);
                        setCalendarImportSample(undefined);
                        setCalendarImportEvents(undefined);
                      }}
                      notice={calendarImportNotice}
                      speciesProfiles={speciesProfiles}
                      animals={snapshot.animals}
                      settings={calendarImport}
                      initialIcsText={calendarImportSample}
                      initialEvents={calendarImportEvents}
                      onCreateBreedings={onCreateCalendarBreedings}
                      tasks={snapshot.tasks}
                      breedings={snapshot.breedings}
                      onDeleteTask={deleteCalendarTask}
                      onDeleteTasks={deleteCalendarTasks}
                    />

                  </div>

                  {/* Automatic Task Dispatch Toggles (task records belong to the tasks module) */}
                  {tasksEnabled && (
                  <div className={`p-3.5 ${CLASSES.j} border ${CLASSES.S} text-xs`}>
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={calendarSync.autoAddNewTasks}
                        onChange={(e) => updateCalendarSync({ autoAddNewTasks: e.target.checked })}
                      />
                      <span>
                        <span className={`${CLASSES.c} block`}>
                          Automatically send newly added tasks to calendar
                        </span>
                        <span className={`${CLASSES.b} block mt-0.5`}>
                          New dated tasks use your selected calendar mode above.
                        </span>
                      </span>
                    </label>

                    <div className="pl-6 space-y-2 border-l-2 border-[var(--workspace-border)]">
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={calendarSync.includeBreedingTasks}
                          onChange={(e) =>
                            updateCalendarSync({ includeBreedingTasks: e.target.checked })
                          }
                        />
                        <span>Include tasks auto-generated from new breeding events</span>
                      </label>

                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={calendarSync.includeManualTasks}
                          onChange={(e) =>
                            updateCalendarSync({ includeManualTasks: e.target.checked })
                          }
                        />
                        <span>Include manually created tasks</span>
                      </label>
                    </div>
                  </div>
                  )}

                  {/* Time & Multi-Alarm Lead Times */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className={`p-3.5 ${CLASSES.j} ${CLASSES.a} space-y-1.5`}>
                      <label
                        htmlFor="calendar-reminder-time"
                        className={`${CLASSES.c} block`}
                      >
                        Scheduled local time on due date
                      </label>
                      <input
                        id="calendar-reminder-time"
                        type="time"
                        value={isAllDayReminder ? '' : calendarSync.reminderTimeLocal}
                        disabled={isAllDayReminder}
                        onChange={(e) =>
                          updateCalendarSync({
                            reminderTimeLocal: e.target.value || '08:00',
                          })
                        }
                        className={`w-full ${CLASSES.I} border ${CLASSES.k} text-sm font-mono disabled:opacity-55`}
                      />
                      <p className={CLASSES.b}>
                        {isAllDayReminder
                          ? 'All-day event reminder (no specific clock time).'
                          : 'Uses your device clock (30-minute task block).'}
                      </p>
                    </div>

                    <div className={`p-3.5 ${CLASSES.j} border ${CLASSES.J}`}>
                      <label className={`flex items-center gap-2 cursor-pointer ${CLASSES.c}`}>
                        <input
                          type="checkbox"
                          checked={calendarSync.alarmEnabled}
                          onChange={(e) => updateCalendarSync({ alarmEnabled: e.target.checked })}
                        />
                        <Bell className="w-3.5 h-3.5 text-[var(--workspace-terracotta)]" aria-hidden="true" />
                        <span>Calendar event with an alarm</span>
                      </label>

                      <div
                        role="group"
                        aria-label="Alarm lead times before scheduled task"
                        className="grid grid-cols-2 gap-1.5"
                      >
                        {CALENDAR_ALARM_LEAD_OPTIONS.map((opt) => {
                          const checked = selectedAlarmOffsets.includes(opt.minutes);
                          return (
                            <label
                              key={opt.minutes}
                              className={`flex ${CLASSES.v} px-2.5 ${CLASSES.G} text-[11px] transition-colors ${
                                !calendarSync.alarmEnabled
                                  ? 'opacity-50 cursor-not-allowed bg-[var(--workspace-surface)] border-[var(--workspace-border)]'
                                  : checked
                                  ? 'cursor-pointer bg-[var(--workspace-sage-tint)] border-[var(--workspace-sage)] font-semibold text-[var(--workspace-ink)]'
                                  : 'cursor-pointer bg-[var(--workspace-surface)] border-[var(--workspace-border)] text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={!calendarSync.alarmEnabled}
                                onChange={() => toggleAlarmOffset(opt.minutes)}
                              />
                              <span className="break-words whitespace-normal">{opt.label}</span>
                            </label>
                          );
                        })}
                      </div>
                      <p className={CLASSES.b}>
                        {formatCalendarAlarmSummary(calendarSync)}
                      </p>
                    </div>

                    <div className={`p-3.5 ${CLASSES.j} ${CLASSES.a} space-y-3 sm:col-span-2`}>
                      <p role="status" aria-live="polite" className="sr-only">
                        {quietHoursAnnouncement}
                      </p>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <label
                            htmlFor={quietToggleId}
                            className={`block text-xs ${CLASSES.c} cursor-pointer`}
                          >
                            Quiet Hours for Reminder Times
                          </label>
                          <p className={CLASSES.b}>
                            Shifts local and exported calendar reminder times out of your quiet window.
                          </p>
                        </div>
                        <button
                          id={quietToggleId}
                          type="button"
                          role="switch"
                          aria-checked={quietHours.quietHoursEnabled}
                          onClick={() => {
                            const nextEnabled = !quietHours.quietHoursEnabled;
                            updateQuietHours(
                              { quietHoursEnabled: nextEnabled },
                              nextEnabled ? 'Quiet hours turned on' : 'Quiet hours turned off'
                            );
                          }}
                          className={`min-h-11 min-w-11 px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 inline-flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] ${
                            quietHours.quietHoursEnabled
                              ? 'border-2 border-[var(--workspace-sage)] bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] underline underline-offset-4'
                              : 'border border-[var(--workspace-control-border)] bg-[var(--workspace-surface)] text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)]'
                          }`}
                        >
                          {quietHours.quietHoursEnabled ? 'On' : 'Off'}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label htmlFor={quietStartId} className={`block text-xs ${CLASSES.c}`}>
                            Quiet starts
                          </label>
                          <input
                            id={quietStartId}
                            type="time"
                            value={quietHours.quietStartLocal}
                            disabled={!quietHours.quietHoursEnabled}
                            onChange={(e) => {
                              if (e.target.value) {
                                updateQuietHours({ quietStartLocal: e.target.value });
                              }
                            }}
                            className={`w-full min-h-11 ${CLASSES.I} border ${CLASSES.k} text-sm font-mono disabled:opacity-55`}
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor={quietEndId} className={`block text-xs ${CLASSES.c}`}>
                            Quiet ends
                          </label>
                          <input
                            id={quietEndId}
                            type="time"
                            value={quietHours.quietEndLocal}
                            disabled={!quietHours.quietHoursEnabled}
                            onChange={(e) => {
                              if (e.target.value) {
                                updateQuietHours({ quietEndLocal: e.target.value });
                              }
                            }}
                            className={`w-full min-h-11 ${CLASSES.I} border ${CLASSES.k} text-sm font-mono disabled:opacity-55`}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-start justify-between gap-3 pt-1">
                        <div className="min-w-0 flex-1 space-y-1">
                          <label
                            htmlFor={digestToggleId}
                            className={`block text-xs ${CLASSES.c} cursor-pointer`}
                          >
                            Bundle into morning digest
                          </label>
                          <p className={CLASSES.b}>
                            Marks local and exported calendar reminder times to group in the morning.
                          </p>
                        </div>
                        <button
                          id={digestToggleId}
                          type="button"
                          role="switch"
                          aria-checked={quietHours.morningDigestOnly}
                          onClick={() => {
                            const nextDigest = !quietHours.morningDigestOnly;
                            updateQuietHours(
                              { morningDigestOnly: nextDigest },
                              nextDigest
                                ? 'Morning digest turned on'
                                : 'Morning digest turned off'
                            );
                          }}
                          className={`min-h-11 min-w-11 px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 inline-flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] ${
                            quietHours.morningDigestOnly
                              ? 'border-2 border-[var(--workspace-sage)] bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] underline underline-offset-4'
                              : 'border border-[var(--workspace-control-border)] bg-[var(--workspace-surface)] text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)]'
                          }`}
                        >
                          {quietHours.morningDigestOnly ? 'On' : 'Off'}
                        </button>
                      </div>

                      <p className="text-sm font-medium text-[var(--workspace-ink)]">
                        {quietPreviewText}
                      </p>
                    </div>
                  </div>

                  {/* Task Naming & Live Preview */}
                  {tasksEnabled && (
                  <div className={`p-3.5 ${CLASSES.j} border ${CLASSES.J} text-xs`}>
                    <div className={CLASSES.c}>
                      Task Naming Conventions
                    </div>

                    <div className="space-y-2">
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={calendarSync.includeAnimalName}
                          onChange={(e) => updateCalendarSync({ includeAnimalName: e.target.checked })}
                        />
                        <span>Include animal name in titles (uncheck to show ID only)</span>
                      </label>

                      <div className="pl-6 border-l-2 border-[var(--workspace-border)]">
                        <label
                          className={`flex items-center gap-2.5 ${
                            calendarSync.includeAnimalName
                              ? 'cursor-pointer'
                              : 'opacity-50 cursor-not-allowed'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={calendarSync.includeAnimalPrefix}
                            disabled={!calendarSync.includeAnimalName}
                            onChange={(e) =>
                              updateCalendarSync({ includeAnimalPrefix: e.target.checked })
                            }
                          />
                          <span>Include configured species / herd prefix</span>
                        </label>
                      </div>
                    </div>

                    {/* Live Preview Box */}
                    <div className={`p-3 rounded-xl ${CLASSES.t} ${CLASSES.o} space-y-1`}>
                      {(() => {
                        const activeSp = speciesProfiles.find(
                          (sp) => sp.name.toLowerCase() === activeSpeciesName.toLowerCase()
                        );
                        const spLabel = activeSp?.name || activeSpeciesName || 'Rabbit';
                        const samplePrefix = (activeSp?.defaultAnimalPrefix || '').trim() || 'Copper Creek';
                        const sampleDam = !calendarSync.includeAnimalName
                          ? 'NZR-102'
                          : calendarSync.includeAnimalPrefix
                            ? `${samplePrefix} Briar`
                            : 'Briar';
                        const sampleSire = !calendarSync.includeAnimalName
                          ? 'NZR-051'
                          : calendarSync.includeAnimalPrefix
                            ? `${samplePrefix} Marshal`
                            : 'Marshal';
                        const appSample = `Palpation Check: ${sampleDam} (× ${sampleSire})`;
                        return (
                          <>
                            <div>
                              <span className="text-[var(--workspace-muted)]">App preview:</span>{' '}
                              <span className="font-mono text-[var(--workspace-ink)] font-semibold">
                                {appSample}
                              </span>
                            </div>
                            <div>
                              <span className="text-[var(--workspace-muted)]">Calendar preview:</span>{' '}
                              <span className="font-mono text-[var(--workspace-ink)] font-semibold">
                                {`${appSample} [${spLabel}]`}
                              </span>
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  </div>
                  )}

                  {/* Bulk Export Tasks Button */}
                  {tasksEnabled && onExportTasksToCalendar && (
                    <div className={`flex flex-wrap ${CLASSES.m} gap-2 pt-2 ${CLASSES.f}`}>
                      <span className={CLASSES.b}>
                        {openDatedTasks.length === 0
                          ? 'No open task has a date yet, so add a date to a task in Tasks, then come back to export the calendar.'
                          : `${openDatedTasks.length} open dated ${openDatedTasks.length === 1 ? 'task' : 'tasks'} available`}
                      </span>
                      <button
                        type="button"
                        disabled={openDatedTasks.length === 0}
                        onClick={() => onExportTasksToCalendar(openDatedTasks, 'open-pedigree-tasks')}
                        className={`${CLASSES.g} gap-1.5 min-h-[44px] px-4 py-2 rounded-xl ${CLASSES.a} ${CLASSES.M} ${CLASSES.h} disabled:opacity-50 transition-colors`}
                      >
                        <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          Export {openDatedTasks.length} Open Tasks (.ICS)
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
    </>
  );
}
