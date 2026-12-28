/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: A small "?" button that opens a plain-English explanation and short farm
 * example for technical breeding or barn terms, with no internet required.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Reusable glossary dialog trigger for WO-24 (`src/components/common/GlossaryTermButton.tsx`).
 *
 * Renders the accessible dialog in a `document.body` portal so it never clips horizontally at
 * 360px inside narrow panels, stays topmost in the `useAccessibleDialog` stack, stops Escape from
 * dismissing enclosing non-dialog panels, and returns focus cleanly to the trigger button on close.
 */
import { HelpCircle, X } from 'lucide-react';
import { useCallback, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import { getGlossaryEntry, type GlossaryTermId } from '../../domain/plainEnglishGlossary';
import { DialogShell } from '../DialogShell';

export interface GlossaryTermButtonProps {
  termId: GlossaryTermId;
  className?: string;
}

export function GlossaryTermButton({ termId, className = '' }: GlossaryTermButtonProps) {
  const entry = getGlossaryEntry(termId);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();

  const handleClose = useCallback(() => {
    setOpen(false);
    queueMicrotask(() => {
      if (triggerRef.current && triggerRef.current.isConnected) {
        triggerRef.current.focus({ preventScroll: true });
      }
    });
  }, []);

  const dialogRef = useAccessibleDialog({
    isOpen: open,
    onClose: handleClose,
    initialFocusRef: closeBtnRef,
  });

  const handleDialogKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      handleClose();
    }
  };

  const portalTarget = typeof document !== 'undefined' ? document.body : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Explain ${entry.label}`}
        aria-expanded={open}
        className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-[var(--workspace-muted)] transition-colors hover:bg-[var(--workspace-subtle)] hover:text-[var(--workspace-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] ${className}`.trim()}
      >
        <HelpCircle className="h-4 w-4" aria-hidden="true" />
      </button>

      {open &&
        portalTarget &&
        createPortal(
          <DialogShell
            dialogRef={dialogRef}
            ariaLabelledBy={titleId}
            onBackdropDismiss={handleClose}
            className="fixed inset-0 z-(--z-modal) flex items-end justify-center bg-black/50 p-3 sm:items-center sm:p-4"
          >
            <div
              onKeyDown={handleDialogKeyDown}
              className="w-full max-w-sm rounded-2xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] p-4 text-left shadow-xl sm:p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <h2
                  id={titleId}
                  className="font-display text-base font-bold leading-snug text-[var(--workspace-ink)]"
                >
                  {entry.shortTitle}
                </h2>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Close explanation"
                  className="-mr-2 -mt-2 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-[var(--workspace-muted)] transition-colors hover:bg-[var(--workspace-subtle)] hover:text-[var(--workspace-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <p className="mt-2 text-sm leading-relaxed text-[var(--workspace-ink)]">
                {entry.explanation}
              </p>

              <p className="mt-3 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] px-3 py-2 text-xs leading-relaxed text-[var(--workspace-muted)]">
                <span className="font-semibold text-[var(--workspace-ink)]">Example: </span>
                {entry.example}
              </p>

              <div className="mt-4 flex justify-end">
                <button
                  ref={closeBtnRef}
                  type="button"
                  onClick={handleClose}
                  className="min-h-11 min-w-11 rounded-xl bg-[var(--workspace-sage)] px-4 py-2 text-xs font-semibold text-[var(--workspace-on-sage)] transition-colors hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] focus-visible:ring-offset-2"
                >
                  Close
                </button>
              </div>
            </div>
          </DialogShell>,
          portalTarget
        )}
    </>
  );
}
