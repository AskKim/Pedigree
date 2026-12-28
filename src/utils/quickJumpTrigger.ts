/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Lets the Find buttons open the Quick-Jump Finder without pulling its dialog
 * into the initial download.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Lightweight window event helper so `PrimaryNav` and `MobileBottomNav` can open the lazy
 * `QuickJumpDialog` mounted inside `AppShellModals` without editing the boot-locked `src/App.tsx`.
 */

export const QUICK_JUMP_OPEN_EVENT = 'pedigree:open-quick-jump';

export function requestQuickJumpOpen(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(QUICK_JUMP_OPEN_EVENT));
}
