/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The small bottom bar offering a one-tap Undo button after a reversible
 * change, or showing a plain message if Undo could not run.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Domain-agnostic Undo toast banner (`src/components/common/UndoToastBanner.tsx`).
 *
 * - Positioned above `MobileBottomNav` (`bottom-20 md:bottom-6`), centered, `max-w-md`, `z-40`
 *   (strictly below modal dialogs at `z-50`).
 * - `role="status"` `aria-live="polite"` (never `assertive`); never steals focus on appear.
 * - `Escape` dismisses when keyboard focus is inside the banner.
 * - Touch targets are `>= 44px` (`min-h-11 min-w-11`).
 * - Quiet non-animated countdown bar under `prefers-reduced-motion: reduce`.
 */
import { useEffect, useState, type KeyboardEvent } from 'react';
import { Undo2, X } from 'lucide-react';
import type { PendingUndoAction } from '../../hooks/useUndoToast';

interface UndoToastBannerProps {
  action: PendingUndoAction | null;
  error?: string | null;
  durationMs?: number;
  onUndo: () => void | Promise<void>;
  onDismiss: () => void;
  onDismissError?: () => void;
}

export function UndoToastBanner({
  action,
  error = null,
  durationMs = 8000,
  onUndo,
  onDismiss,
  onDismissError,
}: UndoToastBannerProps) {
  const [remainingSeconds, setRemainingSeconds] = useState<number>(
    Math.ceil(durationMs / 1000)
  );
  const [progressPct, setProgressPct] = useState<number>(100);

  useEffect(() => {
    if (!action) return;
    const total = Math.max(1, durationMs);
    const update = () => {
      const leftMs = Math.max(0, action.expiresAt - Date.now());
      setRemainingSeconds(Math.ceil(leftMs / 1000));
      setProgressPct(Math.max(0, Math.min(100, (leftMs / total) * 100)));
    };
    update();
    const interval = setInterval(update, 250);
    return () => clearInterval(interval);
  }, [action, durationMs]);

  if (!action && !error) return null;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      if (action) onDismiss();
      else onDismissError?.();
    }
  };

  if (action) {
    return (
      <div
        role="status"
        aria-live="polite"
        onKeyDown={handleKeyDown}
        className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 w-[calc(100%-1.5rem)] max-w-md z-40 rounded-2xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-[var(--workspace-ink)] shadow-lg overflow-hidden"
      >
        <div className="flex items-center gap-2 px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium break-words">{action.message}</p>
            <p className="text-[11px] text-[var(--workspace-muted)] tabular-nums">
              {remainingSeconds}s left to undo
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onUndo()}
            className="min-h-11 min-w-11 px-3 py-1.5 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
            {action.undoLabel || 'Undo'}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notification"
            className="min-h-11 min-w-11 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)] inline-flex items-center justify-center shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div
          aria-hidden="true"
          className="h-1 w-full bg-[var(--workspace-subtle)] motion-reduce:hidden"
        >
          <div
            className="h-full bg-[var(--workspace-sage)] transition-[width] duration-200 ease-linear motion-reduce:transition-none"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      onKeyDown={handleKeyDown}
      className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 w-[calc(100%-1.5rem)] max-w-md z-40 rounded-2xl border border-[var(--workspace-danger)]/50 bg-[var(--workspace-surface)] text-[var(--workspace-ink)] shadow-lg"
    >
      <div className="flex items-center gap-2 px-3 py-2">
        <p className="min-w-0 flex-1 text-xs font-medium text-[var(--workspace-danger)] break-words">
          {error}
        </p>
        <button
          type="button"
          onClick={() => onDismissError?.()}
          aria-label="Dismiss notification"
          className="min-h-11 min-w-11 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)] inline-flex items-center justify-center shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
