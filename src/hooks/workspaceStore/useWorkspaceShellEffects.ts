/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The small things the app keeps in step while you use it — the theme colours,
 * the calendar connection, the outbox list only on the screens that show it, the route the diagnostic
 * log records, and the banner that clears itself after five seconds.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Workspace shell effects (Q7), extracted from `useWorkspaceStore` as one hook because each effect is
 * a dozen lines and they share the same "react to one piece of store state" shape.
 *
 * The two rules a refactor can silently break, and the reason this file exists as one unit:
 * 1. The Google Calendar auth listener is only started in `google_calendar` delivery mode. In `ics`
 *    mode the hook must clear the connection state and never import the client.
 * 2. The sync outbox is hydrated only on the routes that render it (`dashboard`, `importExport`) and
 *    released on every other route, so a long outbox cannot sit in memory on the herd screens.
 */
import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { isInterruptedActionNotice } from '../../domain/interruptedActionNotice';
import type { WorkspaceSnapshot } from '../../domain/models';
import type { SyncOperation } from '../../domain/syncOutbox';
import { resolveThemeCssVariables } from '../../domain/themePalette';
import { logDiagnosticEvent, setCurrentDiagnosticRoute } from '../../storage/crashLogger';
import {
  DISPLAY_PREFS_CHANGE_EVENT,
  applyDisplayPrefsToDocument,
  getScopedDisplayPrefsStorageKey,
  readDisplayPrefs,
} from '../../storage/displayPrefsStorage';
import { syncThemeColorMeta } from '../../storage/themeColorSync';
import {
  subscribeOAuthRedirect,
  type NativeOAuthRedirectResult,
} from '../../app/ports/oauthRedirect';
import type { WorkspaceRoute } from './workspaceRoutes';
import { loadPedigreeCalendarClient } from './slicePorts';
import { STATUS_MESSAGE_DURATION_MS } from '@utils/timingConstants';

export interface WorkspaceShellEffectsDeps {
  route: WorkspaceRoute;
  isLoading: boolean;
  snapshot: WorkspaceSnapshot | null;
  statusMessage: string | null;
  /** Changes on every notice, even when the text repeats, so the timer restarts. */
  statusMessageId: number;
  setStatusMessage: Dispatch<SetStateAction<string | null>>;
  setGoogleAuthConnected: Dispatch<SetStateAction<boolean>>;
  setGoogleUserEmail: Dispatch<SetStateAction<string | null>>;
  syncOperationsRef: MutableRefObject<SyncOperation[]>;
  syncOperationsHydratedRef: MutableRefObject<boolean>;
  setSyncOperations: Dispatch<SetStateAction<SyncOperation[]>>;
  loadSyncOperationsFromIdbAndIndex: () => Promise<SyncOperation[]>;
}

/** Only the screens that show the outbox pay for loading it. */
export function usesSyncOperationsRoute(route: WorkspaceRoute): boolean {
  return route === 'importExport' || route === 'dashboard';
}

/** Direct Google Calendar mode is the only mode that starts the auth listener. */
export function shouldTrackGoogleCalendar(deliveryMode: string | null | undefined): boolean {
  return deliveryMode === 'google_calendar';
}

export function useWorkspaceShellEffects(deps: WorkspaceShellEffectsDeps): void {
  const {
    route,
    isLoading,
    snapshot,
    statusMessage,
    statusMessageId,
    setStatusMessage,
    setGoogleAuthConnected,
    setGoogleUserEmail,
    syncOperationsRef,
    syncOperationsHydratedRef,
    setSyncOperations,
    loadSyncOperationsFromIdbAndIndex,
  } = deps;

  // Sync active route into diagnostic logger
  useEffect(() => {
    setCurrentDiagnosticRoute(route);
  }, [route]);

  // Monitor Google Calendar auth state only when direct Google Calendar mode is enabled
  const calendarDeliveryMode = snapshot?.settings.calendarSync?.deliveryMode;
  useEffect(() => {
    if (!shouldTrackGoogleCalendar(calendarDeliveryMode)) {
      setGoogleAuthConnected(false);
      setGoogleUserEmail(null);
      return;
    }
    let cancelled = false;
    // No-Firebase sign-in: this page is either coming back from Google's consent screen (finish the
    // PKCE exchange, which leaves the token in memory) or not, in which case there is nothing to do.
    // The Android wrapper delivers that result through the OAuth redirect port instead of a URL.
    // A silent retry that Google refused is not an error: the next press of Connect opens the screen.
    const finishCalendarOAuthCallback = (nativeResult?: NativeOAuthRedirectResult) => {
      void loadPedigreeCalendarClient()
        .then(async ({ consumeGoogleCalendarOAuthCallback }) => {
          const result = await consumeGoogleCalendarOAuthCallback(nativeResult);
          if (cancelled || !result.handled) return;
          if (result.needsInteraction) {
            setStatusMessage('Google Calendar: reconnect');
            return;
          }
          if (result.error) {
            setGoogleAuthConnected(false);
            logDiagnosticEvent({ level: 'warn', category: 'runtime', message: result.error });
            setStatusMessage('Google Calendar did not connect. Try connecting again.');
            return;
          }
          if (!result.user) return;
          setGoogleAuthConnected(true);
          setGoogleUserEmail(result.user.email || result.user.displayName || 'Google Account');
        })
        .catch(() => {
          // Deliberately silent: no callback in the URL is the normal case, not an error.
        });
    };
    finishCalendarOAuthCallback();
    const stopOAuth = subscribeOAuthRedirect(finishCalendarOAuthCallback);
    return () => {
      cancelled = true;
      stopOAuth();
    };
  }, [calendarDeliveryMode, setGoogleAuthConnected, setGoogleUserEmail, setStatusMessage]);

  // Hydrate full syncOperations array only on routes that render sync/outbox UI; release on other routes
  const isSyncOperationsRoute = usesSyncOperationsRoute(route);
  useEffect(() => {
    if (isLoading) return;
    if (!isSyncOperationsRoute) {
      syncOperationsHydratedRef.current = false;
      syncOperationsRef.current = [];
      setSyncOperations((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    let active = true;
    syncOperationsHydratedRef.current = true;
    void loadSyncOperationsFromIdbAndIndex()
      .then((ops) => {
        if (!active || !syncOperationsHydratedRef.current) return;
        syncOperationsRef.current = ops;
        setSyncOperations(ops);
      })
      .catch(() => {
        // Non-fatal; outbox remains safely in IndexedDB
      });
    return () => {
      active = false;
    };
  }, [
    isLoading,
    isSyncOperationsRoute,
    loadSyncOperationsFromIdbAndIndex,
    setSyncOperations,
    syncOperationsHydratedRef,
    syncOperationsRef,
  ]);

  // Sync light/dark class, resolved warm/custom CSS variables, and display readability prefs on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (!snapshot) {
      const initialPrefs = readDisplayPrefs();
      if (initialPrefs.barnSunlight) {
        root.classList.remove('dark');
      }
      applyDisplayPrefsToDocument(initialPrefs, document);
      return;
    }
    const vars = resolveThemeCssVariables(
      snapshot.settings.themeMode,
      snapshot.settings.customColors
    );
    for (const [prop, val] of Object.entries(vars)) {
      root.style.setProperty(prop, val);
    }
    const applyDisplayAndChrome = () => {
      const displayPrefs = readDisplayPrefs();
      // Pause `.dark` while Barn Sunlight is ON so `dark:*` utilities never paint pale ink on white paper.
      root.classList.toggle('dark', snapshot.settings.themeMode === 'dark' && !displayPrefs.barnSunlight);
      // Restore the mode's theme-color first; applyDisplayPrefsToDocument overrides to white when Sunlight is ON.
      syncThemeColorMeta(snapshot.settings.themeMode);
      applyDisplayPrefsToDocument(displayPrefs, document);
    };
    applyDisplayAndChrome();
    const prefsKey = getScopedDisplayPrefsStorageKey();
    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === prefsKey) {
        applyDisplayAndChrome();
      }
    };
    window.addEventListener(DISPLAY_PREFS_CHANGE_EVENT, applyDisplayAndChrome);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(DISPLAY_PREFS_CHANGE_EVENT, applyDisplayAndChrome);
      window.removeEventListener('storage', handleStorage);
    };
  }, [snapshot]);

  // Auto-clear transient status banner after 5s. A repeated identical notice gets a new id,
  // so it restarts this timer instead of inheriting the first notice's remaining time.
  useEffect(() => {
    if (!statusMessage) return;
    // The interrupted-action line stays until the keeper presses Dismiss.
    if (isInterruptedActionNotice(statusMessage)) return;
    const timer = setTimeout(() => setStatusMessage(null), STATUS_MESSAGE_DURATION_MS);
    return () => clearTimeout(timer);
  }, [statusMessage, statusMessageId, setStatusMessage]);
}
