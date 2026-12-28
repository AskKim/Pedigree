/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The keyboard-shortcut quick reference — the `?` key and the Settings door open
 * it. It lists every single-key jump, and it offers a way into the documentation and species guides
 * while that section is switched on.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Keyboard-shortcut quick reference (`ShortcutsHelpDialog`), in its own lazy chunk.
 *
 * It used to share `HelpDocumentationModal.tsx` with the docs modal, which meant one lazy chunk and
 * one graph edge. The docs section became a hideable module (`documentation`), and a build stub
 * replaces a whole module file — so sharing the file would have taken the shortcuts dialog out of
 * the release with the guides. Two files, two chunks: hiding the guides leaves this dialog alone.
 *
 * The "Open Full Documentation & Species Guides" button is gated on `isRouteEnabled('documentation')`,
 * because a hidden module must have no reaching button, including the one inside its own dialog.
 */

import { ArrowRight, BookOpen, X } from 'lucide-react';
import React from 'react';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';

/** The sixteen rows the dialog prints; a route row is dropped while that screen is hidden. */
const SHORTCUT_HELP_ENTRIES: ReadonlyArray<{
  key: string;
  label: string;
  desc: string;
  route?: string;
}> = [
  { key: 'H', label: 'All Species Home', desc: 'View workspace summary & species hub list', route: 'home' },
  { key: 'D', label: 'Species Dashboard', desc: 'Open active species overview & tasks', route: 'dashboard' },
  { key: 'R', label: 'Herd Registry', desc: 'Open Herd (or Select Livestock Herd from Home)', route: 'herd' },
  { key: 'K', label: 'Bench', desc: 'Fast sequential cage-row entry for weights, BCS, trims & moves', route: 'bench' },
  { key: 'B', label: 'Breeding Record', desc: 'COI pairing check, Punnett predictions & births', route: 'breeding' },
  { key: 'P', label: 'Pedigree Explorer', desc: 'Interactive 3–8 generation ancestry tree', route: 'pedigree' },
  { key: 'F', label: 'Feed & Lot Ledger', desc: 'Feed purchases, tag OCR lot indexing & biosecurity purge', route: 'feed' },
  { key: 'E', label: 'Economics & 4-H Ledger', desc: 'Expenses, receipts, P&L margins, meat/pelt yields, mileage tax & 4-H/FFA books', route: 'economics' },
  { key: 'C', label: 'Client CRM & Waitlist', desc: 'Buyer contacts, ranked waitlist matching, deposits & sales agreements', route: 'crm' },
  { key: 'J', label: 'Personal Journal', desc: 'Date-organized journal with rich notes, color tags, ratings & search', route: 'journal' },
  { key: 'G', label: "The Judge's Notebook", desc: 'Optional show judge schedule, bids, contracts, club directory & travel expenses', route: 'judge' },
  { key: 'O', label: 'Reports', desc: 'Reports, printable herd rosters & inventory summaries', route: 'reports' },
  { key: 'I', label: 'Import/Export', desc: 'System backups, native restores, sync & external exporters', route: 'importExport' },
  { key: 'S', label: 'Settings', desc: 'App preferences, calendar sync, appearance & diagnostics', route: 'settings' },
  { key: '/ or Ctrl+K', label: 'Quick-Jump Finder', desc: 'Search active screens, animals, open tasks & memo notes' },
  { key: '?', label: 'Shortcuts Help', desc: 'Open this quick keyboard reference' },
  { key: 'Tab / Esc', label: 'Dialog Controls', desc: 'Cycle controls inside modals or press Esc to close' },
];

export function ShortcutsHelpDialog({
  onClose,
  onOpenHelpDocs,
  isRouteEnabled,
}: {
  /** Kept for callers that still hold a shell ref; the dialog owns its focus trap now. */
  dialogRef?: React.RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onOpenHelpDocs: () => void;
  isRouteEnabled: (route: string) => boolean;
}) {
  // This dialog loads as a lazy chunk, so the hook runs when the dialog mounts and its ref exists.
  const dialogRef = useAccessibleDialog<HTMLDivElement>({ isOpen: true, onClose });
  const entries = SHORTCUT_HELP_ENTRIES.filter(
    (entry) => entry.route === undefined || isRouteEnabled(entry.route)
  ).map((entry) => {
    let desc = entry.desc;
    if (entry.route === 'bench' && !isRouteEnabled('cages')) {
      desc = 'Fast sequential animal entry for weights, BCS & nail trims';
    } else if (entry.route === 'breeding' && !isRouteEnabled('genetics')) {
      desc = 'Log pairings, record births & schedule tasks';
    } else if (
      entry.route === 'importExport' &&
      !isRouteEnabled('p2p-sync') &&
      !isRouteEnabled('cloud-sync')
    ) {
      desc = 'System backups, native restores & external exporters';
    } else if (entry.route === 'settings' && !isRouteEnabled('calendar')) {
      desc = 'App preferences, appearance & diagnostics';
    }
    return desc === entry.desc ? entry : { ...entry, desc };
  });
  const docsEnabled = isRouteEnabled('documentation');

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="keyboard-shortcuts-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 kb-overlay z-(--z-modal) bg-black/60 backdrop-blur-xs flex items-center justify-center"
    >
      <div className="bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl w-full max-w-md p-6 space-y-4 focus:outline-none">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="keyboard-shortcuts-title" className="font-display text-xl font-semibold">
              Keyboard Shortcuts &amp; Navigation
            </h2>
            <p className="text-xs text-[var(--workspace-muted)] mt-0.5">
              Single-key navigation works anywhere outside text inputs or open modals.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts help"
            className="min-h-[38px] min-w-[38px] rounded-lg hover:bg-[var(--workspace-subtle)] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {docsEnabled && (
          <button
            type="button"
            onClick={onOpenHelpDocs}
            className="w-full min-h-[38px] px-3 py-2 rounded-xl border border-[var(--workspace-sage)]/55 bg-[var(--workspace-sage-tint)] hover:opacity-90 text-xs font-semibold text-[var(--workspace-ink)] inline-flex items-center justify-between gap-2"
          >
            <span className="inline-flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[var(--workspace-sage)]" aria-hidden="true" />
              Open Full Documentation &amp; Species Guides
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-[var(--workspace-sage)]" aria-hidden="true" />
          </button>
        )}

        <div className="divide-y divide-[var(--workspace-border)] border border-[var(--workspace-border)] rounded-xl text-xs bg-[var(--workspace-canvas)]">
          {entries.map((item) => (
            <div key={item.key} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold text-[var(--workspace-ink)]">{item.label}</div>
                <div className="text-[11px] text-[var(--workspace-muted)]">{item.desc}</div>
              </div>
              <kbd className="px-2 py-1 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] font-mono text-[11px] font-semibold text-[var(--workspace-ink)] shrink-0">
                {item.key}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
