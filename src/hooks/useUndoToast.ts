/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: A reusable 8-second Undo notification that lets you take back a recent
 * reversible change with one tap, and shows a clear message if the change could not be undone.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Domain-agnostic undo toast hook (`src/hooks/useUndoToast.ts`).
 *
 * Key invariants:
 * - Tracks wall-clock `expiresAt` (`Date.now() + durationMs`) so throttled/backgrounded tabs expire
 *   accurately on resume (`visibilitychange` / `focus`).
 * - Double-tap safe: `triggerUndo` clears `current` synchronously via ref before awaiting `onUndo`.
 * - Replacing an active toast clears the previous timer and makes the prior action non-undoable.
 * - Cleans up timers and listeners on unmount.
 * - Never swallows errors thrown by `onUndo`; surfaces a plain-English error string.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export interface PendingUndoAction {
  id: string;
  message: string;
  undoLabel?: string;
  expiresAt: number;
  onUndo: () => void | Promise<void>;
}

export interface UseUndoToastResult {
  current: PendingUndoAction | null;
  error: string | null;
  dismissError: () => void;
  dismiss: () => void;
  triggerUndo: () => Promise<void>;
  showUndo: (
    message: string,
    onUndo: () => void | Promise<void>,
    undoLabel?: string
  ) => void;
}

const DEFAULT_DURATION_MS = 8000;

function nextUndoId(seq: number): string {
  return `undo-${Date.now()}-${seq}`;
}

export function useUndoToast(durationMs = DEFAULT_DURATION_MS): UseUndoToastResult {
  const [current, setCurrent] = useState<PendingUndoAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const currentRef = useRef<PendingUndoAction | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seqRef = useRef(0);
  const mountedRef = useRef(true);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const dismiss = useCallback(() => {
    clearTimer();
    currentRef.current = null;
    if (mountedRef.current) {
      setCurrent(null);
    }
  }, [clearTimer]);

  const dismissError = useCallback(() => {
    if (mountedRef.current) {
      setError(null);
    }
  }, []);

  const scheduleExpiryCheck = useCallback(
    (actionId: string, expiresAt: number) => {
      clearTimer();
      const remaining = Math.max(0, expiresAt - Date.now());
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (currentRef.current?.id === actionId) {
          currentRef.current = null;
          if (mountedRef.current) {
            setCurrent(null);
          }
        }
      }, remaining);
    },
    [clearTimer]
  );

  const showUndo = useCallback(
    (message: string, onUndo: () => void | Promise<void>, undoLabel?: string) => {
      clearTimer();
      seqRef.current += 1;
      const expiresAt = Date.now() + Math.max(0, durationMs);
      const next: PendingUndoAction = {
        id: nextUndoId(seqRef.current),
        message,
        ...(undoLabel ? { undoLabel } : {}),
        expiresAt,
        onUndo,
      };
      currentRef.current = next;
      if (mountedRef.current) {
        setError(null);
        setCurrent(next);
      }
      scheduleExpiryCheck(next.id, expiresAt);
    },
    [clearTimer, durationMs, scheduleExpiryCheck]
  );

  const triggerUndo = useCallback(async () => {
    const active = currentRef.current;
    if (!active) return;
    if (Date.now() >= active.expiresAt) {
      dismiss();
      return;
    }
    // Clear synchronously before awaiting so a second tap cannot fire `onUndo` twice.
    clearTimer();
    currentRef.current = null;
    if (mountedRef.current) {
      setCurrent(null);
      setError(null);
    }
    try {
      await active.onUndo();
    } catch (err) {
      const detail =
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : 'Could not undo that change. Please check the current record.';
      if (mountedRef.current) {
        setError(detail);
      }
    }
  }, [clearTimer, dismiss]);

  // Re-check wall-clock expiry when a backgrounded tab becomes visible or regains focus.
  useEffect(() => {
    mountedRef.current = true;
    const checkExpiry = () => {
      const active = currentRef.current;
      if (!active) return;
      if (Date.now() >= active.expiresAt) {
        clearTimer();
        currentRef.current = null;
        if (mountedRef.current) {
          setCurrent(null);
        }
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', checkExpiry);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', checkExpiry);
    }
    return () => {
      mountedRef.current = false;
      clearTimer();
      currentRef.current = null;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', checkExpiry);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', checkExpiry);
      }
    };
  }, [clearTimer]);

  return { current, error, dismissError, dismiss, triggerUndo, showUndo };
}
