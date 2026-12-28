/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Customizable phone bottom bar (up to 4 pinned screens) plus a "More" sheet
 * containing every remaining enabled screen, Quick Find, and slot customization.
 * PART 2 — FOR AI / DEVELOPERS: WO-46 Slice B. Keeps `md:hidden grid` as Tailwind classes so desktop
 * never renders a double nav. Uses `isAppRouteEnabled`, `resolveActiveNavRoute`, `useAccessibleDialog`,
 * and `requestQuickJumpOpen`.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  BookOpen,
  Calendar,
  CalendarCheck,
  Dna,
  DollarSign,
  FileBarChart2,
  GitFork,
  Home,
  ListChecks,
  ListFilter,
  Menu,
  Package,
  RotateCcw,
  Scale,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  TrendingUp,
  Trophy,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { isAppRouteEnabled } from '@app/ModuleHider';
import { resolveActiveNavRoute } from '../app/activeNavParent';
import { requestQuickJumpOpen } from '@utils/quickJumpTrigger';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import {
  DEFAULT_MOBILE_PINNED_SLOTS,
  loadMobileNavSlots,
  resolveMobileNavLayout,
  saveMobileNavSlots,
  swapMobileNavSlot,
} from '../domain/mobileNavPrefs';
import { ROUTES } from './routes';
import type { WorkspaceRoute } from '../hooks/workspaceStore/workspaceRoutes';

interface MobileNavEntry {
  id: WorkspaceRoute;
  label: string;
  Icon: LucideIcon;
}

const MOBILE_NAV_CATALOG: readonly MobileNavEntry[] = [
  { id: ROUTES.home, label: 'All Species', Icon: Home },
  { id: ROUTES.dashboard, label: 'Dashboard', Icon: CalendarCheck },
  { id: ROUTES.herd, label: 'Herd', Icon: ListFilter },
  { id: ROUTES.breeding, label: 'Breeding', Icon: Sparkles },
  { id: ROUTES.pedigree, label: 'Pedigree', Icon: GitFork },
  { id: ROUTES.reports, label: 'Reports', Icon: FileBarChart2 },
  { id: ROUTES.tasks, label: 'Tasks', Icon: ListChecks },
  { id: ROUTES.calendar, label: 'Calendar', Icon: Calendar },
  { id: ROUTES.shows, label: 'Shows', Icon: Trophy },
  { id: ROUTES.growth, label: 'Growth', Icon: TrendingUp },
  { id: ROUTES.bench, label: 'Bench', Icon: Scale },
  { id: ROUTES.memo, label: 'Memo', Icon: StickyNote },
  { id: ROUTES.genetics, label: 'Genetics', Icon: Dna },
  { id: ROUTES.feed, label: 'Feed', Icon: Package },
  { id: ROUTES.economics, label: 'Economics', Icon: DollarSign },
  { id: ROUTES.crm, label: 'CRM', Icon: Users },
  { id: ROUTES.journal, label: 'Journal', Icon: BookOpen },
  { id: ROUTES.importExport, label: 'Import', Icon: ArrowDownUp },
  { id: ROUTES.settings, label: 'Settings', Icon: Settings },
];

export function MobileBottomNav({
  route,
  onNavigate,
}: {
  route: WorkspaceRoute;
  onNavigate: (route: WorkspaceRoute) => void;
}) {
  const activeRoute = resolveActiveNavRoute(route);
  const sheetId = useId();
  const moreTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [savedSlots, setSavedSlots] = useState<string[] | null>(() => loadMobileNavSlots());
  const [moreOpen, setMoreOpen] = useState(false);
  const [customizing, setCustomizing] = useState(false);

  const closeMore = useCallback(() => {
    setMoreOpen(false);
    setCustomizing(false);
    moreTriggerRef.current?.focus();
  }, []);

  const dialogRef = useAccessibleDialog({
    isOpen: moreOpen,
    onClose: closeMore,
  });

  useEffect(() => {
    setMoreOpen(false);
    setCustomizing(false);
  }, [route]);

  const enabledEntries = useMemo(
    () => MOBILE_NAV_CATALOG.filter((entry) => isAppRouteEnabled(entry.id)),
    []
  );
  const entryById = useMemo(
    () => new Map<WorkspaceRoute, MobileNavEntry>(enabledEntries.map((entry) => [entry.id, entry])),
    [enabledEntries]
  );

  const { pinnedSlots, moreRoutes } = useMemo(
    () =>
      resolveMobileNavLayout(
        savedSlots,
        enabledEntries.map((entry) => entry.id),
        DEFAULT_MOBILE_PINNED_SLOTS as unknown as readonly WorkspaceRoute[]
      ),
    [savedSlots, enabledEntries]
  );

  if (enabledEntries.length === 0) return null;

  const activeIsInMore = moreRoutes.includes(activeRoute);

  const handleSwapSlot = (slotIndex: number, nextRouteId: WorkspaceRoute) => {
    const updated = swapMobileNavSlot(pinnedSlots, slotIndex, nextRouteId);
    setSavedSlots(updated);
    saveMobileNavSlots(updated);
  };

  const handleResetDefaults = () => {
    const defaults = [...DEFAULT_MOBILE_PINNED_SLOTS];
    setSavedSlots(defaults);
    saveMobileNavSlots(defaults);
  };

  const handleSelectRoute = (target: WorkspaceRoute) => {
    setMoreOpen(false);
    setCustomizing(false);
    onNavigate(target);
  };

  return (
    <>
      <nav
        aria-label="Mobile Bottom Navigation"
        // Keep `md:hidden grid` as Tailwind classes (never inline `display: grid`) so desktop hides this bar.
        className="md:hidden grid fixed bottom-0 left-0 right-0 z-(--z-chrome) safe-area-nav safe-area-bottom safe-area-edges bg-(--workspace-surface)/95 backdrop-blur-md border-t border-(--workspace-border) items-center"
        style={{ gridTemplateColumns: `repeat(${pinnedSlots.length + 1}, minmax(0, 1fr))` }}
      >
        {pinnedSlots.map((id) => {
          const entry = entryById.get(id);
          if (!entry) return null;
          const { label, Icon } = entry;
          const active = activeRoute === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleSelectRoute(id)}
              aria-current={active ? 'page' : undefined}
              className={`h-full min-h-12 min-w-0 px-0.5 py-1 flex flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--workspace-sage) ${
                active ? 'text-(--workspace-ink) font-semibold' : 'text-(--workspace-muted)'
              }`}
            >
              <span
                className={`px-2 py-0.5 rounded-full transition-colors ${
                  active ? 'bg-(--workspace-accent-fill) text-(--workspace-accent-on-fill)' : ''
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
              </span>
              <span className="max-w-full text-center leading-tight break-words">{label}</span>
            </button>
          );
        })}
        <button
          ref={moreTriggerRef}
          type="button"
          aria-expanded={moreOpen}
          aria-controls={sheetId}
          onClick={() => setMoreOpen((prev) => !prev)}
          className={`h-full min-h-12 min-w-0 px-0.5 py-1 flex flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--workspace-sage) ${
            moreOpen || activeIsInMore
              ? 'text-(--workspace-ink) font-semibold'
              : 'text-(--workspace-muted) hover:text-(--workspace-ink)'
          }`}
        >
          <span
            className={`px-2 py-0.5 rounded-full border transition-colors ${
              moreOpen || activeIsInMore
                ? 'bg-(--workspace-accent-fill) text-(--workspace-accent-on-fill) border-(--workspace-sage)'
                : 'border-transparent'
            }`}
          >
            <Menu className="w-4 h-4" aria-hidden="true" />
          </span>
          <span className="max-w-full text-center leading-tight">
            More
            {activeIsInMore && <span className="sr-only"> (current screen inside)</span>}
          </span>
        </button>
      </nav>

      {moreOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex flex-col justify-end bg-black/40"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeMore();
          }}
        >
          <div
            ref={dialogRef}
            id={sheetId}
            role="dialog"
            aria-modal="true"
            aria-label="More screens"
            tabIndex={-1}
            className="w-full max-h-[82vh] overflow-y-auto rounded-t-2xl border-t border-(--workspace-border) bg-(--workspace-surface) p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-4 shadow-xl focus:outline-none"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-(--workspace-ink)">More screens</h2>
              <button
                type="button"
                onClick={closeMore}
                aria-label="Close more screens"
                className="min-h-12 min-w-12 rounded-xl border border-(--workspace-border) bg-(--workspace-canvas) text-(--workspace-ink) inline-flex items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--workspace-sage)"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                setCustomizing(false);
                window.setTimeout(() => requestQuickJumpOpen(), 0);
              }}
              className="w-full min-h-12 px-3.5 py-2 rounded-xl border border-(--workspace-sage) bg-(--workspace-sage-tint) text-(--workspace-ink) text-sm font-semibold flex items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--workspace-sage)"
            >
              <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Find (quick jump search)</span>
            </button>

            {moreRoutes.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                {moreRoutes.map((id) => {
                  const entry = entryById.get(id);
                  if (!entry) return null;
                  const { label, Icon } = entry;
                  const active = activeRoute === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSelectRoute(id)}
                      aria-current={active ? 'page' : undefined}
                      className={`min-h-12 px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--workspace-sage) ${
                        active
                          ? 'border-(--workspace-sage) bg-(--workspace-sage-tint) text-(--workspace-ink) font-semibold'
                          : 'border-(--workspace-border) bg-(--workspace-canvas) text-(--workspace-ink) hover:bg-(--workspace-subtle)'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="break-words">{label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="border-t border-(--workspace-border) pt-3 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-expanded={customizing}
                  onClick={() => setCustomizing((prev) => !prev)}
                  className="min-h-12 px-3 py-2 rounded-xl border border-(--workspace-border) bg-(--workspace-canvas) text-xs font-semibold text-(--workspace-ink) inline-flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--workspace-sage)"
                >
                  <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
                  Customize bar
                </button>
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  className="min-h-12 px-3 py-2 rounded-xl border border-(--workspace-border) bg-(--workspace-canvas) text-xs font-medium text-(--workspace-muted) hover:text-(--workspace-ink) inline-flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--workspace-sage)"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  Reset to default
                </button>
              </div>

              {customizing && (
                <div className="space-y-2.5">
                  <p className="text-xs text-(--workspace-muted)">
                    Pick which enabled screens stay pinned to the bottom bar. Selecting an already pinned screen swaps its position.
                  </p>
                  {pinnedSlots.map((slotRouteId, idx) => {
                    const selectId = `${sheetId}-slot-${idx}`;
                    return (
                      <div key={idx} className="flex items-center justify-between gap-3">
                        <label
                          htmlFor={selectId}
                          className="text-xs font-medium text-(--workspace-ink) shrink-0"
                        >
                          Slot {idx + 1}
                        </label>
                        <select
                          id={selectId}
                          value={slotRouteId}
                          onChange={(e) =>
                            handleSwapSlot(idx, e.target.value as WorkspaceRoute)
                          }
                          className="flex-1 min-w-0 min-h-12 px-3 py-2 rounded-xl border border-(--workspace-border) bg-(--workspace-canvas) text-xs text-(--workspace-ink) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--workspace-sage)"
                        >
                          {enabledEntries.map((entry) => (
                            <option key={entry.id} value={entry.id}>
                              {entry.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
