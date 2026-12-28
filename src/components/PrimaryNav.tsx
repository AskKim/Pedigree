/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The row of screen links in the top bar on a wide screen.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * PrimaryNav — the desktop primary navigation. Real anchors keep the prerendered screens a crawlable link graph; in-app clicks stay instant; a nested route lights its parent. Renders nothing when no entry is enabled.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search } from 'lucide-react';
import { isAppRouteEnabled } from '@app/ModuleHider';
import { routeHrefFor } from '../domain/routePaths';
import { resolveActiveNavRoute } from '../app/activeNavParent';
import { requestQuickJumpOpen } from '@utils/quickJumpTrigger';
import { ROUTES } from './routes';
import type { WorkspaceRoute } from '../hooks/workspaceStore/workspaceRoutes';

const PRIMARY_NAV_ITEMS = [
  [ROUTES.home, 'All Species', 'h'],
  [ROUTES.dashboard, 'Dashboard', 'd'],
  [ROUTES.herd, 'Herd', 'r'],
  [ROUTES.bench, 'Bench', 'k'],
  [ROUTES.breeding, 'Breeding Record', 'b'],
  [ROUTES.growth, 'Growth', null],
  [ROUTES.pedigree, 'Pedigree', 'p'],
  [ROUTES.memo, 'Memo Pad', null],
  [ROUTES.reports, 'Reports', 'o'],
] as const;

const TABLET_MORE_ROUTES: ReadonlySet<WorkspaceRoute> = new Set([
  ROUTES.bench,
  ROUTES.growth,
  ROUTES.memo,
]);

export function PrimaryNav({
  route,
  onNavigate,
}: {
  route: WorkspaceRoute;
  onNavigate: (route: WorkspaceRoute) => void;
}) {
  const activeRoute = resolveActiveNavRoute(route);
  const menuId = useId();
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number }>({ top: 56, right: 16 });

  const enabledItems = useMemo(
    () => PRIMARY_NAV_ITEMS.filter(([id]) => isAppRouteEnabled(id)),
    []
  );
  const tabletMoreItems = useMemo(
    () => enabledItems.filter(([id]) => TABLET_MORE_ROUTES.has(id)),
    [enabledItems]
  );
  const activeInTabletMore = tabletMoreItems.some(([id]) => id === activeRoute);

  const updateMenuPosition = useCallback(() => {
    const el = moreBtnRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const maxRight = Math.max(8, window.innerWidth - 184);
    setMenuPos({
      top: Math.round(rect.bottom + 6),
      right: Math.min(Math.max(8, Math.round(window.innerWidth - rect.right)), maxRight),
    });
  }, []);

  const closeMore = useCallback((returnFocus = false) => {
    setMoreOpen(false);
    if (returnFocus) moreBtnRef.current?.focus();
  }, []);

  useEffect(() => {
    setMoreOpen(false);
  }, [route]);

  useEffect(() => {
    if (!moreOpen) return;
    updateMenuPosition();
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (moreBtnRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      closeMore(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMore(true);
        return;
      }
      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Home' ||
        event.key === 'End'
      ) {
        const items = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
        if (!items || items.length === 0) return;
        event.preventDefault();
        const activeEl = document.activeElement as HTMLElement | null;
        const currentIndex = activeEl ? Array.from(items).indexOf(activeEl) : -1;
        let nextIndex = 0;
        if (event.key === 'ArrowDown') {
          nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
        } else if (event.key === 'ArrowUp') {
          nextIndex = currentIndex < 0 ? items.length - 1 : (currentIndex - 1 + items.length) % items.length;
        } else if (event.key === 'Home') {
          nextIndex = 0;
        } else if (event.key === 'End') {
          nextIndex = items.length - 1;
        }
        items[nextIndex]?.focus();
      }
    };
    const handleReposition = () => updateMenuPosition();
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, { passive: true, capture: true });
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, { capture: true });
    };
  }, [moreOpen, updateMenuPosition, closeMore]);

  if (enabledItems.length === 0) return null;

  return (
    <nav
      aria-label="Primary Navigation"
      className="hidden md:flex items-center md:gap-2 xl:gap-4 text-xs lg:text-sm font-medium min-w-0"
    >
      <div className="flex items-center md:gap-2.5 xl:gap-5 min-w-0 overflow-x-auto scrollbar-themed">
      {enabledItems.map(([id, label, shortcut]) => {
        const active = activeRoute === id;
        // Bench, Growth and Memo only fit from xl (1280 px). At 1024 the Manual Offline pill grows
        // the right zone to 391 px, so the five original links stay alone with the 10 px gap.
        const responsiveClass = TABLET_MORE_ROUTES.has(id) ? 'hidden xl:inline-flex' : 'inline-flex';
        return (
          <a
            key={id}
            href={routeHrefFor(id, import.meta.env.BASE_URL)}
            onClick={(event) => {
              if (
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              ) {
                return;
              }
              event.preventDefault();
              onNavigate(id);
            }}
            aria-current={active ? 'page' : undefined}
            aria-keyshortcuts={shortcut ?? undefined}
            title={shortcut ? `${label} (Shortcut: ${shortcut.toUpperCase()})` : label}
            className={`min-h-11 min-w-11 items-center justify-center py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${responsiveClass} ${
              active
                ? 'border-(--workspace-sage) text-(--workspace-ink) font-semibold'
                : 'border-transparent text-(--workspace-muted) hover:text-(--workspace-ink)'
            }`}
          >
            {label}
          </a>
        );
      })}
      </div>
      {tabletMoreItems.length > 0 && (
        <button
          ref={moreBtnRef}
          type="button"
          aria-expanded={moreOpen}
          aria-controls={menuId}
          aria-haspopup="menu"
          onClick={() => {
            if (!moreOpen) updateMenuPosition();
            setMoreOpen((prev) => !prev);
          }}
          className={`xl:hidden min-h-11 min-w-11 inline-flex items-center justify-center gap-1 px-2 py-1 border-b-2 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--workspace-sage) ${
            moreOpen || activeInTabletMore
              ? 'border-(--workspace-sage) text-(--workspace-ink) font-semibold'
              : 'border-transparent text-(--workspace-muted) hover:text-(--workspace-ink)'
          }`}
        >
          <span>More</span>
          <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
      {moreOpen &&
        tabletMoreItems.length > 0 &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label="More navigation links"
            style={{ top: `${menuPos.top}px`, right: `${menuPos.right}px` }}
            className="xl:hidden fixed z-50 min-w-44 rounded-xl border border-(--workspace-border) bg-(--workspace-surface) p-1.5 shadow-lg space-y-1"
          >
            {tabletMoreItems.map(([id, label]) => {
              const active = activeRoute === id;
              return (
                <a
                  key={id}
                  role="menuitem"
                  href={routeHrefFor(id, import.meta.env.BASE_URL)}
                  onClick={(event) => {
                    if (
                      event.button !== 0 ||
                      event.metaKey ||
                      event.ctrlKey ||
                      event.shiftKey ||
                      event.altKey
                    ) {
                      return;
                    }
                    event.preventDefault();
                    closeMore(false);
                    onNavigate(id);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`min-h-11 px-3 py-2 rounded-lg text-sm flex items-center whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--workspace-sage) ${
                    active
                      ? 'bg-(--workspace-sage-tint) text-(--workspace-ink) font-semibold'
                      : 'text-(--workspace-ink) hover:bg-(--workspace-subtle)'
                  }`}
                >
                  {label}
                </a>
              );
            })}
          </div>,
          document.body
        )}
      <button
        type="button"
        onClick={requestQuickJumpOpen}
        aria-label="Quick jump search"
        aria-keyshortcuts="/ Control+k Meta+k"
        title="Quick jump finder (/ or Ctrl+K)"
        className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-(--workspace-border) hover:bg-(--workspace-subtle) text-(--workspace-muted) hover:text-(--workspace-ink) transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--workspace-sage)"
      >
        <Search className="w-4 h-4" aria-hidden="true" />
      </button>
    </nav>
  );
}
