/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Plain-English 3-2-1 backup safety check card with real vault check date,
 * honest Downloads reminder, keeper-logged USB/SD copy date, and short Android/computer copy steps.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * WO-30. Never fabricates unverified download or external USB/SD dates.
 */

import { useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  HelpCircle,
} from 'lucide-react';
import { todayDateIso } from '../../domain/models';
import {
  buildSafetyCheckSummary,
  clearExternalBackupDate,
  loadExternalBackupDate,
  saveExternalBackupDate,
  type BackupFreshness,
} from '../../domain/backupSafetyCheck';

interface BackupSafetyCheckCardProps {
  vaultLastIso?: string | null;
  downloadedLastIso?: string | null;
  todayIso?: string;
}

function FreshnessIcon({ freshness }: { freshness: BackupFreshness }) {
  if (freshness === 'recent') {
    return (
      <CheckCircle2
        className="w-4 h-4 text-[var(--workspace-sage)] shrink-0"
        aria-hidden="true"
      />
    );
  }
  if (freshness === 'aging') {
    return (
      <Clock
        className="w-4 h-4 text-[var(--workspace-terracotta)] shrink-0"
        aria-hidden="true"
      />
    );
  }
  if (freshness === 'overdue') {
    return (
      <AlertTriangle
        className="w-4 h-4 text-[var(--workspace-terracotta)] shrink-0"
        aria-hidden="true"
      />
    );
  }
  return (
    <HelpCircle
      className="w-4 h-4 text-[var(--workspace-muted)] shrink-0"
      aria-hidden="true"
    />
  );
}

function statusTextClass(freshness: BackupFreshness): string {
  if (freshness === 'recent') return 'text-[var(--workspace-sage)] font-medium';
  if (freshness === 'aging' || freshness === 'overdue') {
    return 'text-[var(--workspace-terracotta)] font-semibold';
  }
  return 'text-[var(--workspace-muted)]';
}

export function BackupSafetyCheckCard({
  vaultLastIso = null,
  downloadedLastIso = null,
  todayIso,
}: BackupSafetyCheckCardProps) {
  const guideId = useId();
  const effectiveToday = todayIso ?? todayDateIso();
  const [externalDateIso, setExternalDateIso] = useState<string | null>(() =>
    loadExternalBackupDate()
  );
  const [guideOpen, setGuideOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const rows = useMemo(
    () =>
      buildSafetyCheckSummary({
        vaultLastIso,
        downloadedLastIso,
        externalCopyDateIso: externalDateIso,
        todayIso: effectiveToday,
      }),
    [vaultLastIso, downloadedLastIso, externalDateIso, effectiveToday]
  );

  const handleMarkCopiedToday = () => {
    const ok = saveExternalBackupDate(effectiveToday);
    setExternalDateIso(effectiveToday);
    setNotice(
      ok
        ? `Logged external backup copy for ${effectiveToday}.`
        : `Could not save to device storage; noted ${effectiveToday} for this session only.`
    );
  };

  const handleClearDate = () => {
    const ok = clearExternalBackupDate();
    setExternalDateIso(null);
    setNotice(
      ok
        ? 'Cleared logged external backup copy date.'
        : 'Cleared for this session only — could not update device storage.'
    );
  };

  return (
    <section
      aria-label="3-2-1 backup safety check"
      className="rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] p-3.5 space-y-3"
    >
      <div className="space-y-1">
        <h4 className="text-sm font-semibold text-[var(--workspace-ink)]">
          3-2-1 Backup Safety Check
        </h4>
        <p className="text-sm text-[var(--workspace-muted)]">
          For peace of mind, keep copies in more than one place: inside this device, as a downloaded file, and on a USB stick, SD card, or second device.
        </p>
      </div>

      <ul className="divide-y divide-[var(--workspace-border)] rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)]">
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
          >
            <span className="inline-flex items-center gap-2 font-medium text-[var(--workspace-ink)] min-w-0">
              <FreshnessIcon freshness={row.freshness} />
              <span className="break-words">{row.label}</span>
            </span>
            <span className={`text-sm tabular-nums ${statusTextClass(row.freshness)}`}>
              {row.statusText}
            </span>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleMarkCopiedToday}
          className="min-h-11 min-w-11 px-4 py-2 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-sm font-semibold hover:opacity-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
        >
          I copied a backup today
        </button>
        {externalDateIso && (
          <button
            type="button"
            onClick={handleClearDate}
            className="min-h-11 min-w-11 px-3 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm font-medium text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
          >
            Clear date
          </button>
        )}
      </div>

      <p
        role="status"
        aria-live="polite"
        className={notice ? 'text-sm text-[var(--workspace-ink)]' : 'sr-only'}
      >
        {notice ?? ''}
      </p>

      <div>
        <button
          type="button"
          aria-expanded={guideOpen}
          aria-controls={guideId}
          onClick={() => setGuideOpen((prev) => !prev)}
          className="min-h-11 min-w-11 w-full sm:w-auto px-3 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm font-medium text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] inline-flex items-center justify-between sm:justify-center gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
        >
          <span>How to copy to USB / SD card</span>
          {guideOpen ? (
            <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
        </button>

        {guideOpen && (
          <ol
            id={guideId}
            className="mt-2.5 list-decimal list-inside space-y-1.5 text-sm text-[var(--workspace-ink)] bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-lg p-3"
          >
            <li>Download a Backup Copy (.zip) from this screen to your device.</li>
            <li>
              <strong>Android phone:</strong> Open <strong>Files</strong>, find the .zip in{' '}
              <strong>Downloads</strong>, tap the menu beside it, and choose <strong>Copy to</strong> your SD card or plugged-in USB stick.
            </li>
            <li>
              <strong>Computer:</strong> Plug in your USB stick, drag the .zip from{' '}
              <strong>Downloads</strong> onto the USB drive, then safely eject it before unplugging.
            </li>
            <li>
              Tap <strong>I copied a backup today</strong> above so you remember when you last made an off-device copy.
            </li>
          </ol>
        )}
      </div>
    </section>
  );
}
