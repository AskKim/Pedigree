/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Saved 1-tap filter view chips above the Herd filter tabs, plus an
 * inline "+ Save View" form and inline delete confirmation.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * WO-03 UI bar. Keeps all controls >=44px (`min-h-11 min-w-11`), explicit `<label htmlFor>`,
 * `aria-pressed` + checkmark on active chips, `Cancel` focus + Escape cancel on inline confirms,
 * polite live-region announcements, and zero horizontal page overflow at 360px.
 */

import { useEffect, useId, useRef, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import {
  MAX_SAVED_VIEW_NAME_LENGTH,
  MAX_SAVED_VIEWS_PER_SCOPE,
  type SavedViewRecord,
} from '../../domain/savedViews';
import type { PersistedHerdFilter, SavePresetOutcome } from './useHerdFilterState';

export interface HerdSavedViewsBarProps {
  scopeKey?: string;
  presets: SavedViewRecord<PersistedHerdFilter>[];
  activePresetId: string | null;
  currentQuery: string;
  warning?: string | null;
  onSavePreset: (name: string, includeSearch: boolean) => SavePresetOutcome;
  onApplyPreset: (id: string) => SavedViewRecord<PersistedHerdFilter> | null;
  onDeletePreset: (id: string) => SavedViewRecord<PersistedHerdFilter> | null;
}

function prefersReducedMotion(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

function scrollChipIntoView(node: HTMLElement | null) {
  if (!node || typeof node.scrollIntoView !== 'function') return;
  node.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    inline: 'nearest',
    block: 'nearest',
  });
}

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] focus-visible:ring-offset-1';

export function HerdSavedViewsBar({
  scopeKey,
  presets,
  activePresetId,
  currentQuery,
  warning,
  onSavePreset,
  onApplyPreset,
  onDeletePreset,
}: HerdSavedViewsBarProps) {
  const baseId = useId();
  const nameInputId = `${baseId}-view-name`;
  const includeSearchId = `${baseId}-include-search`;
  const deleteTitleId = `${baseId}-delete-title`;
  const formErrorId = `${baseId}-form-error`;

  const [formOpen, setFormOpen] = useState(false);
  const [viewName, setViewName] = useState('');
  const [includeSearch, setIncludeSearch] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<{ text: string; seq: number }>({
    text: '',
    seq: 0,
  });

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const cancelDeleteRef = useRef<HTMLButtonElement | null>(null);
  const saveButtonRef = useRef<HTMLButtonElement | null>(null);
  const deleteButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const announce = (text: string) => {
    setAnnouncement((prev) => ({ text, seq: prev.seq + 1 }));
  };

  useEffect(() => {
    if (!formOpen) return;
    nameInputRef.current?.focus();
  }, [formOpen]);

  useEffect(() => {
    setFormOpen(false);
    setViewName('');
    setIncludeSearch(false);
    setFormError(null);
    setPendingDeleteId(null);
  }, [scopeKey]);

  useEffect(() => {
    if (!pendingDeleteId) return;
    cancelDeleteRef.current?.focus();
  }, [pendingDeleteId]);

  const closeForm = (restoreFocus = false) => {
    setFormOpen(false);
    setViewName('');
    setIncludeSearch(false);
    setFormError(null);
    if (restoreFocus) saveButtonRef.current?.focus();
  };

  const handleOpenForm = () => {
    setPendingDeleteId(null);
    setFormError(null);
    setIncludeSearch(false);
    setViewName('');
    setFormOpen(true);
  };

  const handleSubmitSave = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const outcome = onSavePreset(viewName, includeSearch);
    if (!outcome.ok) {
      setFormError(outcome.message);
      nameInputRef.current?.focus();
      return;
    }
    announce(`Saved view: ${outcome.record.name}`);
    closeForm(true);
  };

  const handleApply = (preset: SavedViewRecord<PersistedHerdFilter>) => {
    setPendingDeleteId(null);
    const applied = onApplyPreset(preset.id);
    if (applied) {
      announce(`Applied view: ${applied.name}`);
    }
  };

  const cancelPendingDelete = (presetId: string) => {
    setPendingDeleteId(null);
    (deleteButtonRefs.current[presetId] ?? saveButtonRef.current)?.focus();
  };

  const handleConfirmDelete = (preset: SavedViewRecord<PersistedHerdFilter>) => {
    const deleted = onDeletePreset(preset.id);
    setPendingDeleteId(null);
    saveButtonRef.current?.focus();
    if (deleted) {
      announce(`Deleted view: ${deleted.name}`);
    }
  };

  const pendingDeletePreset = pendingDeleteId
    ? presets.find((item) => item.id === pendingDeleteId) ?? null
    : null;
  const atLimit = presets.length >= MAX_SAVED_VIEWS_PER_SCOPE;

  return (
    <div className="max-sm:order-2 w-full max-w-full space-y-2">
      <div className="sr-only" role="status" aria-live="polite">
        <span key={announcement.seq}>{announcement.text}</span>
      </div>

      <div
        role="group"
        aria-label="Saved herd views"
        className="flex items-center gap-2 overflow-x-auto max-w-full py-1.5 px-1.5"
      >
        {presets.map((preset) => {
          const isActive = activePresetId === preset.id;
          return (
            <div
              key={preset.id}
              className={`inline-flex items-center rounded-xl border shrink-0 transition-colors ${
                isActive
                  ? 'border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)]'
                  : 'border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-[var(--workspace-ink)]'
              }`}
            >
              <button
                type="button"
                aria-pressed={isActive}
                onFocus={(e) => scrollChipIntoView(e.currentTarget.parentElement)}
                onClick={() => handleApply(preset)}
                className={`min-h-11 min-w-11 pl-3 pr-2 rounded-l-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${FOCUS_RING}`}
              >
                {isActive && (
                  <Check
                    className="w-3.5 h-3.5 text-[var(--workspace-sage)] shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span>{preset.name}</span>
              </button>
              <button
                ref={(node) => {
                  if (node) deleteButtonRefs.current[preset.id] = node;
                  else delete deleteButtonRefs.current[preset.id];
                }}
                type="button"
                aria-label={`Delete saved view ${preset.name}`}
                onFocus={(e) => scrollChipIntoView(e.currentTarget.parentElement)}
                onClick={() => {
                  closeForm(false);
                  setPendingDeleteId(preset.id);
                }}
                className={`min-h-11 min-w-11 rounded-r-xl text-[var(--workspace-muted)] hover:text-[var(--workspace-terracotta)] hover:bg-[var(--workspace-terracotta-tint)] inline-flex items-center justify-center shrink-0 ${FOCUS_RING}`}
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}

        <button
          ref={saveButtonRef}
          type="button"
          aria-expanded={formOpen}
          onFocus={(e) => scrollChipIntoView(e.currentTarget)}
          onClick={() => (formOpen ? closeForm(false) : handleOpenForm())}
          className={`min-h-11 min-w-11 px-3 rounded-xl border border-dashed border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-semibold text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${FOCUS_RING}`}
        >
          <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Save View</span>
        </button>
      </div>

      {pendingDeletePreset && (
        <div
          role="alertdialog"
          aria-labelledby={deleteTitleId}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              cancelPendingDelete(pendingDeletePreset.id);
            }
          }}
          className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl border border-[var(--workspace-terracotta)] bg-[var(--workspace-surface)]"
        >
          <span
            id={deleteTitleId}
            className="text-xs text-[var(--workspace-ink)] flex-1 min-w-[160px] break-words"
          >
            Delete saved view <strong>{pendingDeletePreset.name}</strong>?
          </span>
          <button
            ref={cancelDeleteRef}
            type="button"
            onClick={() => cancelPendingDelete(pendingDeletePreset.id)}
            className={`min-h-11 min-w-11 px-3 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-medium text-[var(--workspace-ink)] ${FOCUS_RING}`}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => handleConfirmDelete(pendingDeletePreset)}
            className={`min-h-11 min-w-11 px-3 rounded-lg border border-[var(--workspace-terracotta)] bg-[var(--workspace-terracotta-tint)] text-xs font-semibold text-[var(--workspace-terracotta)] ${FOCUS_RING}`}
          >
            Delete
          </button>
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={handleSubmitSave}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              closeForm(true);
            }
          }}
          className="p-3 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] space-y-2.5 max-w-full"
        >
          <div className="flex flex-col sm:flex-row sm:items-end gap-2">
            <div className="flex-1 min-w-0 space-y-1">
              <label
                htmlFor={nameInputId}
                className="block text-xs font-medium text-[var(--workspace-ink)]"
              >
                View name
              </label>
              <input
                ref={nameInputRef}
                id={nameInputId}
                type="text"
                value={viewName}
                maxLength={MAX_SAVED_VIEW_NAME_LENGTH}
                onChange={(e) => {
                  setViewName(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="For Sale, Active Withdrawal…"
                aria-invalid={Boolean(formError) || undefined}
                aria-describedby={formError ? formErrorId : undefined}
                className={`w-full min-h-11 px-3 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-sm text-[var(--workspace-ink)] ${FOCUS_RING}`}
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                className={`min-h-11 min-w-11 px-3.5 rounded-lg bg-[var(--workspace-accent-fill)] text-[var(--workspace-accent-on-fill)] text-xs font-semibold ${FOCUS_RING}`}
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => closeForm(true)}
                className={`min-h-11 min-w-11 px-3 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-medium text-[var(--workspace-ink)] ${FOCUS_RING}`}
              >
                Cancel
              </button>
            </div>
          </div>

          <label
            htmlFor={includeSearchId}
            className="min-h-11 inline-flex items-center gap-2 text-xs text-[var(--workspace-ink)] cursor-pointer select-none max-w-full"
          >
            <input
              id={includeSearchId}
              type="checkbox"
              checked={includeSearch}
              onChange={(e) => setIncludeSearch(e.target.checked)}
              className={`w-5 h-5 shrink-0 accent-[var(--workspace-sage)] ${FOCUS_RING}`}
            />
            <span className="break-words min-w-0">
              Include search text
              {currentQuery.trim() ? ` ("${currentQuery.trim().slice(0, 24)}")` : ''}
            </span>
          </label>

          {atLimit && !formError && (
            <p className="text-xs text-[var(--workspace-terracotta)]">
              You have reached the limit of {MAX_SAVED_VIEWS_PER_SCOPE} saved views for this species. Delete one to add another.
            </p>
          )}
          {formError && (
            <p
              id={formErrorId}
              role="alert"
              className="text-xs font-medium text-[var(--workspace-terracotta)]"
            >
              {formError}
            </p>
          )}
        </form>
      )}

      {warning && (
        <p role="status" aria-live="polite" className="text-xs text-[var(--workspace-terracotta)]">
          {warning}
        </p>
      )}
    </div>
  );
}
