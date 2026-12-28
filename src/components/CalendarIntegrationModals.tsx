/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The dialogs for sending workspace tasks to Google Calendar, including the offline fallback for when you would rather not sign in.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Official "Sign in with Google" button + Explicit Confirmation & Offline Fallback
 * Modal for syncing workspace tasks to Google Calendar or handing off to desktop/offline
 * calendar apps (.ICS).
 */

import { AlertTriangle, CalendarPlus, CheckCircle2, Download, ExternalLink, X } from 'lucide-react';

import {
  buildExternalCalendarWebUrls,
  CalendarExportContext,
  formatCalendarAlarmSummary,
  formatExternalCalendarTaskSummary,
  type PendingGoogleCalendarSync,
} from '../domain/calendarExport';
import { CalendarSyncSettings, YMD_DATE, formatReadableDate } from '../domain/models';
import { loadQuietHoursPrefs, resolveEffectiveReminderTime } from '../domain/quietHours';
import { P_GOOGLE_BLUE, P_GOOGLE_GREEN, P_GOOGLE_RED, P_GOOGLE_YELLOW } from '../domain/themePaletteGoogle';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import { DialogShell } from './DialogShell';
import { GoogleSignInNotice } from './ActionNotice';
import { ModuleBadge } from './ModuleBadgeInspector';

function SignInWithGoogleButton({
  onClick,
  disabled,
  label = 'Sign in with Google',
}: {
  onClick: () => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center justify-center gap-3 min-h-[42px] px-4 py-2 rounded-xl border border-[#747775] bg-white text-[#1f1f1f] hover:bg-[#f8f9fa] active:bg-[#f1f3f4] text-sm font-medium shadow-xs transition-colors disabled:opacity-50"
    >
      <span className="w-[18px] h-[18px] shrink-0 block" aria-hidden="true">
        <svg
          version="1.1"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 48 48"
          style={{ display: 'block' }}
        >
          <path
            fill={P_GOOGLE_RED}
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill={P_GOOGLE_BLUE}
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill={P_GOOGLE_YELLOW}
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill={P_GOOGLE_GREEN}
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
          <path fill="none" d="M0 0h48v48H0z" />
        </svg>
      </span>
      <span>{label}</span>
    </button>
  );
}

export type { PendingGoogleCalendarSync };

interface CalendarSyncConfirmModalProps {
  pending: PendingGoogleCalendarSync | null;
  config: CalendarSyncSettings;
  workspaceName: string;
  context: CalendarExportContext;
  isSignedIn: boolean;
  userEmail?: string | null;
  isBusy: boolean;
  isOnline: boolean;
  onSignIn: (clientId?: string) => Promise<boolean>;
  onConfirmGoogleSync: () => Promise<void>;
  onFallbackOfflineIcs: () => void;
  onCancel: () => void;
}

export function CalendarSyncConfirmModal({
  pending,
  config,
  workspaceName,
  context,
  isSignedIn,
  userEmail,
  isBusy,
  isOnline,
  onSignIn,
  onConfirmGoogleSync,
  onFallbackOfflineIcs,
  onCancel,
}: CalendarSyncConfirmModalProps) {
  const datedTasks =
    pending && pending.tasks.length > 0
      ? pending.tasks.filter((t) => YMD_DATE.test(t.dueDateIso || ''))
      : [];
  const isModalOpen = datedTasks.length > 0;
  const dialogRef = useAccessibleDialog({
    isOpen: isModalOpen,
    onClose: () => {
      if (!isBusy) onCancel();
    },
    closeOnEscape: !isBusy,
  });

  if (!isModalOpen) return null;

  const effectiveReminderTime = resolveEffectiveReminderTime(
    config.reminderTimeLocal,
    context?.quietHours ?? loadQuietHoursPrefs()
  );
  const singleTaskUrls =
    datedTasks.length === 1 && isOnline
      ? buildExternalCalendarWebUrls(datedTasks[0], config, workspaceName, context)
      : null;

  return (
    <DialogShell
      dialogRef={dialogRef}
      ariaLabel="Confirm Online Calendar Sync"
      className="fixed inset-0 z-(--z-modal) bg-black/60 backdrop-blur-xs flex items-center justify-center kb-overlay cal-sync-ov"
    >
      <div className="relative bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl w-full max-w-lg kb-sheet-88 flex flex-col overflow-hidden cal-sync-sheet">
        <ModuleBadge moduleId="ics-calendar" />
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[var(--workspace-border)] cal-sync-header">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold flex items-center gap-2">
              <CalendarPlus className="w-5 h-5 text-[var(--workspace-sage)] shrink-0" aria-hidden="true" />
              <span>
                Add {datedTasks.length} {datedTasks.length === 1 ? 'Task' : 'Tasks'} to Calendar
              </span>
            </h2>
            <p className="text-xs text-[var(--workspace-muted)] mt-0.5">
              Target calendar:{' '}
              <span className="font-semibold text-[var(--workspace-ink)]">
                {config.googleCalendarName || 'Primary Google Calendar'}
              </span>{' '}
              · {effectiveReminderTime === 'VALUE=DATE' ? 'All Day' : `${effectiveReminderTime} local`}
              {` · ${formatCalendarAlarmSummary(config)}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isBusy}
            aria-label="Close calendar confirmation"
            className="min-h-[38px] min-w-[38px] rounded-lg border border-[var(--workspace-border)] flex items-center justify-center text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs scrollbar-themed cal-sync-body">
          <GoogleSignInNotice />
          {!isOnline && (
            <div className="p-3 rounded-xl bg-[var(--workspace-terracotta)]/10 border border-[var(--workspace-terracotta)]/40 flex items-start gap-2.5 text-[var(--workspace-ink)]">
              <AlertTriangle
                className="w-4 h-4 text-[var(--workspace-terracotta)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <div className="font-semibold">Device appears offline</div>
                <p className="text-[var(--workspace-muted)] mt-0.5">
                  Online Google Calendar sync cannot connect right now. Use{' '}
                  <strong>Download Offline .ICS</strong> below for desktop Outlook, Apple Calendar,
                  or your local calendar app.
                </p>
              </div>
            </div>
          )}

          <div
            role="region"
            tabIndex={0}
            aria-label="Tasks scheduled for this date"
            className="rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] divide-y divide-[var(--workspace-border)] max-h-48 overflow-y-auto scrollbar-themed cal-sync-list"
          >
            {datedTasks.map((t) => {
              const title = formatExternalCalendarTaskSummary(t, config, context);
              return (
                <div key={t.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 cal-sync-row">
                  <span className="font-medium text-[var(--workspace-ink)] min-w-0 break-words cal-sync-title">
                    {title}
                  </span>
                  {datedTasks.length > 1 && isOnline && (
                    <a
                      href={
                        buildExternalCalendarWebUrls(t, config, workspaceName, context)!
                          .googleWebUrl
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline cal-sync-link"
                    >
                      Google Calendar Web
                    </a>
                  )}
                  <span className="font-mono tabular-nums text-[var(--workspace-muted)] shrink-0 cal-sync-date">
                    {formatReadableDate(t.dueDateIso)}
                  </span>
                </div>
              );
            })}
          </div>

          {isOnline && !isSignedIn && (
            <div className="p-3.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] space-y-1.5">
              <div className="font-semibold text-[var(--workspace-ink)]">
                Offline .ICS &amp; Web Calendar Templates Ready
              </div>
              <p className="text-[var(--workspace-muted)]">
                Download <strong>Offline .ICS</strong> below for any calendar app, or a browser
                link per chore.
              </p>
              <SignInWithGoogleButton
                onClick={() => {
                  void onSignIn(config.googleCalendarOAuthClientId);
                }}
                disabled={isBusy}
                label="Sign in with Google"
              />
            </div>
          )}

          {isOnline && isSignedIn && userEmail && (
            <div className="flex items-center gap-2 text-[11px] text-[var(--workspace-sage)] font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Connected to Google Calendar as {userEmail}</span>
            </div>
          )}

          {singleTaskUrls && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--workspace-muted)]">
              <span>Quick browser templates:</span>
              <a
                href={singleTaskUrls.googleWebUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 underline hover:text-[var(--workspace-ink)]"
              >
                Google Calendar Web
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
              <span aria-hidden="true">·</span>
              <a
                href={singleTaskUrls.outlookWebUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 underline hover:text-[var(--workspace-ink)]"
              >
                Outlook Web
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[var(--workspace-border)] bg-[var(--workspace-canvas)]/50 flex flex-wrap items-center justify-end gap-2 cal-sync-footer">
          <button
            type="button"
            onClick={onCancel}
            disabled={isBusy}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-[var(--workspace-border)] text-xs font-semibold hover:bg-[var(--workspace-subtle)]"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={onFallbackOfflineIcs}
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download Offline .ICS
          </button>

          {isOnline && isSignedIn && (
            <button
              type="button"
              onClick={() => {
                void onConfirmGoogleSync();
              }}
              disabled={isBusy}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold hover:opacity-95 disabled:opacity-50"
            >
              <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
              {isBusy
                ? 'Adding to Google Calendar...'
                : `Add ${datedTasks.length} to Google Calendar`}
            </button>
          )}
        </div>
      </div>
    </DialogShell>
  );
}
