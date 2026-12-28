/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Shows a simple, print-ready emergency list of your animals
 * (name, tag, sex, parents, birth date, status) with no extra downloads required.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Dependency-light Emergency Print Herd Summary dialog (WO-10 Slice D).
 * Does NOT touch `qr-codes` module manifest state.
 */

import { useId, useMemo, useRef, useState } from 'react';
import { Copy, Printer, X } from 'lucide-react';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import type { Animal } from '../../domain/models';
import { buildEmergencyHerdSummaryRows } from '../../domain/transferPacket';

interface EmergencySummaryDialogProps {
  open: boolean;
  onClose: () => void;
  speciesName: string;
  animals: Animal[];
}

export function EmergencySummaryDialog({
  open,
  onClose,
  speciesName,
  animals,
}: EmergencySummaryDialogProps) {
  const baseId = useId();
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useAccessibleDialog<HTMLDivElement>({
    isOpen: open,
    onClose,
    initialFocusRef: closeBtnRef,
  });
  const [notice, setNotice] = useState('');

  const rows = useMemo(
    () => buildEmergencyHerdSummaryRows(animals, speciesName),
    [animals, speciesName]
  );

  if (!open) return null;

  const summaryText = [
    `${speciesName} Emergency Herd Summary (${rows.length} animals)`,
    ...rows.map(
      (r) =>
        `${r.name} | Tag: ${r.tattoo} | ${r.sex} | Born: ${r.birthDateIso} | Sire: ${r.sireLabel} | Dam: ${r.damLabel} | ${r.status}`
    ),
  ].join('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(summaryText);
      setNotice('Copied plain-text herd summary.');
    } catch {
      setNotice('Copy blocked in this browser. Print or select the table below.');
    }
  };

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${baseId}-title`}
      className="fixed inset-0 kb-overlay z-(--z-modal) bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-3"
    >
      <div className="w-full max-w-3xl max-h-[90vh] bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl shadow-xl overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-[var(--workspace-border)] flex items-center justify-between gap-2">
          <h2 id={`${baseId}-title`} className="font-display text-lg font-semibold">
            Emergency Print Summary — {speciesName}
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close emergency print summary"
            className="min-h-11 min-w-11 rounded-xl border border-[var(--workspace-border)] hover:bg-[var(--workspace-subtle)] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto scrollbar-themed flex-1">
          <p className="text-sm text-[var(--workspace-muted)]">
            Simple offline snapshot of {rows.length} {speciesName.toLowerCase()} record
            {rows.length === 1 ? '' : 's'} — useful when normal file export is unavailable.
          </p>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-11 min-w-11 px-4 py-2 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-sm font-semibold inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
            >
              <Printer className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Print Summary</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="min-h-11 min-w-11 px-4 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-sm font-medium hover:bg-[var(--workspace-subtle)] inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
            >
              <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Copy Plain Text</span>
            </button>
          </div>

          {notice && (
            <p role="status" aria-live="polite" className="text-sm font-medium text-[var(--workspace-ink)]">
              {notice}
            </p>
          )}

          <div className="overflow-x-auto border border-[var(--workspace-border)] rounded-xl">
            <table className="w-full text-left text-sm border-collapse">
              <thead className="bg-[var(--workspace-canvas)] border-b border-[var(--workspace-border)]">
                <tr>
                  <th className="px-3 py-2 font-semibold">Animal</th>
                  <th className="px-3 py-2 font-semibold">Tag</th>
                  <th className="px-3 py-2 font-semibold">Sex</th>
                  <th className="px-3 py-2 font-semibold">Parents</th>
                  <th className="px-3 py-2 font-semibold">Born</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-[var(--workspace-border)]/60 last:border-b-0"
                  >
                    <td className="px-3 py-2 font-medium text-[var(--workspace-ink)]">{row.name}</td>
                    <td className="px-3 py-2 font-mono">{row.tattoo}</td>
                    <td className="px-3 py-2">{row.sex}</td>
                    <td className="px-3 py-2">
                      S: {row.sireLabel} · D: {row.damLabel}
                    </td>
                    <td className="px-3 py-2 font-mono">{row.birthDateIso}</td>
                    <td className="px-3 py-2">{row.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
