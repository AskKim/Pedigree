/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: A permanent scratch pad, kept separately for each species.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Species-Isolated Permanent Memo Pad (`SpeciesMemoScreen`).
 *
 * Provides each livestock species with its own permanent, user-alterable local scratch pad:
 * - Preserves native keyboard emoji and includes a basic formatting & emoji toolbar.
 * - Enforces strict data hygiene (`sanitizeSpeciesMemo`) and safe plain-text AST rendering
 *   with zero HTML interpretation or code execution.
 */

import {
  Bold,
  BookOpen,
  Calendar,
  Check,
  CheckSquare,
  Eye,
  FilePlus2,
  Heading2,
  Italic,
  List,
  Pencil,
  Pin,
  Save,
  Smile,
  Square,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { onBeforeUnload } from '@utils/browserUiHelpers';
import { BackControl } from './BackControl';
import { formatReadableDate, localDayIso, SpeciesProfile, todayDateIso } from '../domain/models';
import {
  appendMemoTemplate,
  loadMemoPinPreference,
  MEMO_STARTER_TEMPLATES,
  saveMemoPinPreference,
  type MemoTemplate,
} from '../domain/memoTemplates';
import {
  applyMemoFormatAction,
  MAX_SPECIES_MEMO_CHARS,
  MEMO_EMOJI_PALETTE,
  MemoFormatAction,
  MemoInlineToken,
  parseMemoBlocks,
  sanitizeSpeciesMemo,
  toggleMemoChecklistLine,
} from '../domain/speciesMemo';

const SHARED_CLASS_1 = 'min-h-[34px] px-2.5 py-1 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-xs font-medium inline-flex items-center gap-1';
const SHARED_CLASS_2 = 'bg-[var(--workspace-accent-fill)] text-[var(--workspace-accent-on-fill)]';
const SHARED_CLASS_3 = 'text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]';
const SHARED_CLASS_4 = 'text-xs text-[var(--workspace-muted)]';

type MemoScope = 'species' | 'all';

const ALL_SPECIES_MEMO_ID = '__all-species-memo__';
const ALL_SPECIES_MEMO_OPTION = '__all-species__';

interface SpeciesMemoScreenProps {
  speciesProfile: SpeciesProfile;
  onSaveMemo: (
    speciesId: string,
    memoText: string,
    options?: { silent?: boolean }
  ) => Promise<void> | void;
  onBackToHub: () => void;
  onOpenJournal?: () => void;
  /** Every species pad offered in the scope dropdown, beside the All species entry. */
  speciesProfiles?: readonly Pick<SpeciesProfile, 'id' | 'name'>[];
  /** Which pad is showing: the active species pad or the shared All species pad. */
  memoScope?: MemoScope;
  /** Called with 'all' or a species name when the scope dropdown changes. */
  onSelectMemoScope?: (scope: 'all' | string) => void;
  allSpeciesMemoText?: string;
  allSpeciesMemoUpdatedAt?: string;
  onUpdateSettings?: (
    patch: { allSpeciesMemoText: string; allSpeciesMemoUpdatedAt: string },
    options?: { silent?: boolean }
  ) => Promise<unknown> | void;
}

export function renderInlineTokens(tokens: MemoInlineToken[]) {
  const seen = new Map<string, number>();
  return tokens.map((tok) => {
    const baseKey = `${tok.type}:${tok.text}`;
    const occurrence = seen.get(baseKey) ?? 0;
    seen.set(baseKey, occurrence + 1);
    const key = `${baseKey}:${occurrence}`;
    if (tok.type === 'bold') {
      return (
        <strong key={key} className="font-semibold text-[var(--workspace-ink)]">
          {tok.text}
        </strong>
      );
    }
    if (tok.type === 'italic') {
      return (
        <em key={key} className="italic">
          {tok.text}
        </em>
      );
    }
    return <React.Fragment key={key}>{tok.text}</React.Fragment>;
  });
}

export function SpeciesMemoScreen({
  speciesProfile,
  onSaveMemo,
  onBackToHub,
  onOpenJournal,
  speciesProfiles,
  memoScope = 'species',
  onSelectMemoScope,
  allSpeciesMemoText,
  allSpeciesMemoUpdatedAt,
  onUpdateSettings,
}: SpeciesMemoScreenProps) {
  const isAllSpecies = memoScope === 'all';
  const targetId = isAllSpecies ? ALL_SPECIES_MEMO_ID : speciesProfile.id;
  const targetName = isAllSpecies ? 'All Species' : speciesProfile.name;
  const persistedMemo = sanitizeSpeciesMemo(
    isAllSpecies ? allSpeciesMemoText ?? '' : speciesProfile.memoText ?? ''
  );
  const persistedUpdatedAt = isAllSpecies
    ? allSpeciesMemoUpdatedAt
    : speciesProfile.memoUpdatedAt;
  const scopeOptions = (() => {
    const base =
      speciesProfiles && speciesProfiles.length > 0 ? [...speciesProfiles] : [speciesProfile];
    if (!isAllSpecies && !base.some((sp) => sp.name === speciesProfile.name)) {
      base.unshift(speciesProfile);
    }
    return base;
  })();
  const [draft, setDraft] = useState<string>(persistedMemo);
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>('edit');
  const [showEmojiBar, setShowEmojiBar] = useState<boolean>(true);
  const [confirmClear, setConfirmClear] = useState<boolean>(false);
  const [templateMenuOpen, setTemplateMenuOpen] = useState<boolean>(false);
  const [templateNotice, setTemplateNotice] = useState<string>('');
  const [pinToDashboard, setPinToDashboard] = useState<boolean>(() =>
    isAllSpecies ? false : loadMemoPinPreference(speciesProfile.name)
  );

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const templateButtonRef = useRef<HTMLButtonElement | null>(null);
  const templateMenuWrapRef = useRef<HTMLDivElement | null>(null);
  const pendingSelectionRef = useRef<{ start: number; end: number } | null>(null);
  const activeTargetIdRef = useRef<string>(targetId);
  const draftRef = useRef<string>(draft);
  const lastSavedRef = useRef<string>(persistedMemo);
  const wasConfirmClearRef = useRef(false);
  const onSaveTargetRef = useRef<
    (id: string, text: string, options?: { silent?: boolean }) => Promise<unknown> | void
  >(() => {});

  draftRef.current = draft;
  onSaveTargetRef.current = (id, text, options) => {
    if (id === ALL_SPECIES_MEMO_ID) {
      return onUpdateSettings?.(
        { allSpeciesMemoText: text, allSpeciesMemoUpdatedAt: new Date().toISOString() },
        options
      );
    }
    return onSaveMemo(id, text, options);
  };

  // Reset local editor cleanly when switching species or between a species pad and All species.
  // The store echoes our own save back as the persisted memo; when that echo equals the draft we
  // already saved, keep the newer draft (a toolbar tap made during the save) instead of resetting.
  useEffect(() => {
    const prevId = activeTargetIdRef.current;
    const targetChanged = prevId !== targetId;
    if (targetChanged && draftRef.current !== lastSavedRef.current) {
      void onSaveTargetRef.current(prevId, sanitizeSpeciesMemo(draftRef.current), { silent: true });
    }
    activeTargetIdRef.current = targetId;
    const clean = sanitizeSpeciesMemo(
      isAllSpecies ? allSpeciesMemoText ?? '' : speciesProfile.memoText ?? ''
    );
    if (!targetChanged && clean === lastSavedRef.current) return;
    lastSavedRef.current = clean;
    setDraft(clean);
    setConfirmClear(false);
    setTemplateMenuOpen(false);
    setTemplateNotice('');
    setPinToDashboard(isAllSpecies ? false : loadMemoPinPreference(speciesProfile.name));
  }, [targetId, isAllSpecies, speciesProfile.name, speciesProfile.memoText, allSpeciesMemoText]);

  // Close template menu when clicking outside
  useEffect(() => {
    if (!templateMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        templateMenuWrapRef.current &&
        !templateMenuWrapRef.current.contains(event.target as Node)
      ) {
        setTemplateMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [templateMenuOpen]);

  // Flush any pending unsaved text when navigating away (e.g. straight to Settings & Backups)
  useEffect(() => {
    return () => {
      const clean = sanitizeSpeciesMemo(draftRef.current);
      if (clean !== lastSavedRef.current) {
        lastSavedRef.current = clean;
        void onSaveTargetRef.current(activeTargetIdRef.current, clean, { silent: true });
      }
    };
  }, []);

  // Debounced local autosave while typing
  useEffect(() => {
    if (draft === lastSavedRef.current) return;
    const targetIdForSave = targetId;
    const nextValue = sanitizeSpeciesMemo(draft);
    const timer = window.setTimeout(() => {
      lastSavedRef.current = nextValue;
      void onSaveTargetRef.current(targetIdForSave, nextValue, { silent: true });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [draft, targetId]);

  // Restore cursor/selection cleanly after formatting bar action
  useEffect(() => {
    const pending = pendingSelectionRef.current;
    if (!pending || !textareaRef.current) return;
    pendingSelectionRef.current = null;
    const el = textareaRef.current;
    el.focus();
    el.setSelectionRange(pending.start, pending.end);
  }, [draft]);

  const flushSaveNow = (silent: boolean) => {
    const clean = sanitizeSpeciesMemo(draftRef.current);
    if (clean !== draftRef.current) {
      setDraft(clean);
    }
    lastSavedRef.current = clean;
    void onSaveTargetRef.current(targetId, clean, { silent });
  };

  const handleDraftChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const clean = sanitizeSpeciesMemo(e.target.value);
    setDraft(clean);
  };

  const handleFormat = (action: MemoFormatAction) => {
    if (viewMode !== 'edit') {
      setViewMode('edit');
    }
    const el = textareaRef.current;
    const selStart = el ? el.selectionStart : draft.length;
    const selEnd = el ? el.selectionEnd : draft.length;
    const res = applyMemoFormatAction(draft, selStart, selEnd, action);
    pendingSelectionRef.current = {
      start: res.nextSelectionStart,
      end: res.nextSelectionEnd,
    };
    setDraft(res.nextText);
  };

  const handleMemoKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
      const key = e.key.toLowerCase();
      if (key === 'b') {
        e.preventDefault();
        handleFormat({ type: 'bold' });
      } else if (key === 'i') {
        e.preventDefault();
        handleFormat({ type: 'italic' });
      } else if (key === 's') {
        e.preventDefault();
        flushSaveNow(false);
      }
    }
  };

  const handleTogglePreviewChecklist = (lineIndex: number) => {
    const next = toggleMemoChecklistLine(draft, lineIndex);
    setDraft(next);
    lastSavedRef.current = next;
    void onSaveTargetRef.current(targetId, next, { silent: true });
  };

  const handleInsertTemplate = (template: MemoTemplate) => {
    const result = appendMemoTemplate(draftRef.current, template.body, MAX_SPECIES_MEMO_CHARS);
    setTemplateMenuOpen(false);
    setViewMode('edit');
    setDraft(result.nextText);
    lastSavedRef.current = result.nextText;
    void onSaveTargetRef.current(targetId, result.nextText, { silent: true });
    pendingSelectionRef.current = {
      start: result.nextText.length,
      end: result.nextText.length,
    };
    if (result.truncated) {
      setTemplateNotice(
        `Added part of ${template.label} template — reached the ${MAX_SPECIES_MEMO_CHARS.toLocaleString('en-US')}-character limit. Existing notes were kept.`
      );
    } else {
      setTemplateNotice(`Added ${template.label} template below your note.`);
    }
  };

  const handleTogglePin = () => {
    if (isAllSpecies) return;
    const next = !pinToDashboard;
    setPinToDashboard(next);
    const ok = saveMemoPinPreference(speciesProfile.name, next);
    if (!ok) {
      setTemplateNotice(
        next
          ? 'Pinned for this session only — device storage is full or blocked.'
          : 'Unpinned for this session only — device storage is full or blocked.'
      );
    } else {
      setTemplateNotice(
        next
          ? `Pinned ${speciesProfile.name} memo excerpt to Dashboard.`
          : `Unpinned ${speciesProfile.name} memo excerpt from Dashboard.`
      );
    }
  };

  const handleClearMemo = () => {
    setDraft('');
    lastSavedRef.current = '';
    setConfirmClear(false);
    void onSaveTargetRef.current(targetId, '', { silent: false });
  };

  const hasUnsavedChanges = draft !== lastSavedRef.current;
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedChanges]);
  const blocks = parseMemoBlocks(draft);
  const todayLabel = formatReadableDate(todayDateIso());

  return (
    <div className="space-y-4">
      {/* Page Header & Back Link */}
      <section className="bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <BackControl
              place={isAllSpecies ? 'All Species' : `${speciesProfile.name} Hub`}
              onBack={() => {
                flushSaveNow(true);
                onBackToHub();
              }}
            />
            <h1
              id="page-title"
              className="font-display text-2xl sm:text-3xl font-semibold tracking-tight"
            >
              Memo Pad
            </h1>
            <p className={SHARED_CLASS_4}>
              {isAllSpecies
                ? 'Permanent local scratch pad shared across every species on this device. Saved automatically on this device.'
                : `Permanent local scratch pad for ${speciesProfile.name.toLowerCase()} notes, feed ratios, show reminders, and quick checklists. Saved automatically on this device.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full">
            <div className="flex items-center gap-2">
              <label
                htmlFor="memo-pad-scope"
                className={SHARED_CLASS_4}
              >
                Memo pad:
              </label>
              <select
                id="memo-pad-scope"
                aria-label="Memo pad scope"
                value={isAllSpecies ? ALL_SPECIES_MEMO_OPTION : speciesProfile.name}
                onChange={(e) => {
                  const value = e.target.value;
                  onSelectMemoScope?.(value === ALL_SPECIES_MEMO_OPTION ? 'all' : value);
                }}
                className="min-h-[38px] min-w-0 px-3 py-1.5 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs font-semibold"
              >
                {scopeOptions.map((sp) => (
                  <option key={sp.id} value={sp.name}>
                    {sp.name}
                  </option>
                ))}
                <option value={ALL_SPECIES_MEMO_OPTION}>All Species</option>
              </select>
            </div>
            <div
              role="group"
              aria-label="Memo view mode"
              className="flex items-center gap-2 p-0.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)]"
            >
              <button
                type="button"
                aria-pressed={viewMode === 'edit'}
                onClick={() => setViewMode('edit')}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  viewMode === 'edit'
                    ? SHARED_CLASS_2
                    : SHARED_CLASS_3
                }`}
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                Write
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'preview'}
                onClick={() => setViewMode('preview')}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  viewMode === 'preview'
                    ? SHARED_CLASS_2
                    : SHARED_CLASS_3
                }`}
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                Formatted View
              </button>
            </div>

            <button
              type="button"
              onClick={() => flushSaveNow(false)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {hasUnsavedChanges ? (
                <>
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  Save Memo
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  Saved
                </>
              )}
            </button>
            {onOpenJournal && !isAllSpecies && (
              <button
                type="button"
                onClick={() => {
                  flushSaveNow(true);
                  onOpenJournal();
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 text-[var(--workspace-sage)]" aria-hidden="true" />
                Personal Journal
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Formatting Bar + Emoji Strip + Scratchpad Surface */}
      <section className="bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl overflow-hidden">
        {/* Basic Formatting Toolbar */}
        <div
          role="toolbar"
          aria-label={`${targetName} memo formatting toolbar`}
          className="px-3 sm:px-4 py-2.5 border-b border-[var(--workspace-border)] bg-[var(--workspace-canvas)]/60 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => handleFormat({ type: 'bold' })}
                title="Bold (**text**)"
                aria-label="Bold"
                className="min-h-[34px] min-w-[34px] px-2.5 py-1 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-xs font-semibold inline-flex items-center gap-1"
              >
                <Bold className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Bold</span>
              </button>
              <button
                type="button"
                onClick={() => handleFormat({ type: 'italic' })}
                title="Italic (*text*)"
                aria-label="Italic"
                className="min-h-[34px] min-w-[34px] px-2.5 py-1 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-xs font-medium inline-flex items-center gap-1"
              >
                <Italic className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Italic</span>
              </button>
              <button
                type="button"
                onClick={() => handleFormat({ type: 'heading' })}
                title="Heading (## )"
                aria-label="Heading"
                className={SHARED_CLASS_1}
              >
                <Heading2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Heading</span>
              </button>
              <button
                type="button"
                onClick={() => handleFormat({ type: 'bullet' })}
                title="Bullet list (- )"
                aria-label="Bullet List"
                className={SHARED_CLASS_1}
              >
                <List className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">List</span>
              </button>
              <button
                type="button"
                onClick={() => handleFormat({ type: 'checklist' })}
                title="Checklist item (- [ ] )"
                aria-label="Checklist Item"
                className={SHARED_CLASS_1}
              >
                <CheckSquare className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Checklist</span>
              </button>
              <button
                type="button"
                onClick={() => handleFormat({ type: 'date', dateLabel: todayLabel })}
                title="Insert today's date stamp"
                aria-label="Insert Date"
                className={SHARED_CLASS_1}
              >
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Date</span>
              </button>
              <button
                type="button"
                onClick={() => setShowEmojiBar((v) => !v)}
                aria-expanded={showEmojiBar}
                aria-label="Toggle emoji buttons"
                className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 transition-colors ${
                  showEmojiBar
                    ? 'border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)]'
                    : 'border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)]'
                }`}
              >
                <Smile className="w-3.5 h-3.5" aria-hidden="true" />
                Emoji
              </button>

              <div ref={templateMenuWrapRef} className="relative">
                <button
                  ref={templateButtonRef}
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={templateMenuOpen}
                  onClick={() => setTemplateMenuOpen((v) => !v)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape' && templateMenuOpen) {
                      event.preventDefault();
                      setTemplateMenuOpen(false);
                      templateButtonRef.current?.focus();
                    }
                  }}
                  className="min-h-11 min-w-11 px-3 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-xs font-semibold inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                >
                  <FilePlus2 className="w-4 h-4 text-[var(--workspace-sage)]" aria-hidden="true" />
                  <span>Insert Template</span>
                </button>
                {templateMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Insert starter memo template"
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        event.preventDefault();
                        event.stopPropagation();
                        setTemplateMenuOpen(false);
                        templateButtonRef.current?.focus();
                      }
                    }}
                    className="absolute left-0 mt-1.5 z-20 w-60 max-w-[calc(100vw-3rem)] rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] shadow-lg p-1.5 space-y-1"
                  >
                    {MEMO_STARTER_TEMPLATES.map((template) => (
                      <button
                        key={template.id}
                        type="button"
                        role="menuitem"
                        onClick={() => handleInsertTemplate(template)}
                        className="w-full min-h-11 px-3 py-2 rounded-lg text-left text-sm font-medium text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                      >
                        {template.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {!isAllSpecies && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={pinToDashboard}
                  onClick={handleTogglePin}
                  className={`min-h-11 min-w-11 px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] ${
                    pinToDashboard
                      ? 'border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)]'
                      : 'border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)]'
                  }`}
                >
                  <Pin className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Pin excerpt to Dashboard</span>
                </button>
              )}
            </div>

            {draft.length > 0 && !confirmClear && (
              <button
                autoFocus={wasConfirmClearRef.current}
                type="button"
                onFocus={() => {
                  if (wasConfirmClearRef.current) wasConfirmClearRef.current = false;
                }}
                onClick={() => {
                  wasConfirmClearRef.current = true;
                  setConfirmClear(true);
                }}
                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[var(--workspace-border)] text-xs text-[var(--workspace-muted)] hover:text-[var(--workspace-danger)] hover:bg-[var(--workspace-subtle)] inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Clear Pad
              </button>
            )}
          </div>

          {templateNotice && (
            <div
              role="status"
              aria-live="polite"
              className="px-3 py-2 rounded-lg border border-[var(--workspace-sage)]/50 bg-[var(--workspace-sage-tint)] text-xs font-medium text-[var(--workspace-ink)]"
            >
              {templateNotice}
            </div>
          )}

          {showEmojiBar && (
            <div
              aria-label="Quick emoji insert bar"
              className="flex flex-wrap items-center gap-1 pt-1 border-t border-[var(--workspace-border)]/70"
            >
              {MEMO_EMOJI_PALETTE.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => handleFormat({ type: 'emoji', emoji: item.emoji })}
                  title={`Insert ${item.label} emoji`}
                  aria-label={`Insert ${item.label} emoji`}
                  className="min-h-[32px] min-w-[32px] px-1.5 rounded-lg hover:bg-[var(--workspace-subtle)] text-base leading-none flex items-center justify-center transition-colors"
                >
                  {item.emoji}
                </button>
              ))}
              <span className="text-[11px] text-[var(--workspace-muted)] ml-1">
                Keyboard emojis also supported
              </span>
            </div>
          )}

          {confirmClear && (
            <div
              onKeyDown={(event) => {
                if (event.key !== 'Escape') return;
                event.preventDefault();
                event.stopPropagation();
                setConfirmClear(false);
              }}
              className="p-2.5 rounded-xl bg-[var(--workspace-surface)] border border-[var(--workspace-danger)]/60 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <span className="text-[var(--workspace-ink)] font-medium">
                Clear all entries in the {targetName} Memo Pad?
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClearMemo}
                  className="min-h-[30px] px-3 py-1 rounded-lg bg-[var(--workspace-danger)] text-[var(--workspace-on-danger)] font-semibold"
                >
                  Confirm Clear
                </button>
                <button
                  autoFocus
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[30px] px-2.5 py-1 rounded-lg border border-[var(--workspace-border)]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Editor or Safe Formatted View */}
        {viewMode === 'edit' ? (
          <div className="p-3 sm:p-4 space-y-2">
            <label htmlFor="species-memo-textarea" className="sr-only">
              {targetName} Memo Pad
            </label>
            <textarea
              id="species-memo-textarea"
              ref={textareaRef}
              value={draft}
              onChange={handleDraftChange}
              onKeyDown={handleMemoKeyDown}
              onBlur={() => flushSaveNow(true)}
              rows={14}
              maxLength={MAX_SPECIES_MEMO_CHARS}
              placeholder={`Write permanent ${isAllSpecies ? 'notes for all species' : `${speciesProfile.name.toLowerCase()} scratch notes`} here...\n\nTips:\n## Section Heading\n**Bold** or *italic* text\n- Bullet item\n- [ ] Checklist item\nType any emoji from your keyboard or tap the bar above.`}
              className="w-full min-h-[320px] p-3.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] focus:outline-none focus:ring-2 focus:ring-[var(--workspace-sage)] text-sm leading-relaxed resize-y"
            />
            {draft.length === 0 && (
              <p className={SHARED_CLASS_4}>
                Nothing written in {targetName} Memo Pad yet. Start typing to add an entry.
              </p>
            )}
          </div>
        ) : (
          <div className="p-4 sm:p-6 min-h-[340px]">
            {blocks.length === 0 ? (
              <p className="text-sm text-[var(--workspace-muted)] italic">
                Nothing written in {targetName} Memo Pad yet. Switch to Write to add an entry.
              </p>
            ) : (
              <div className="space-y-2 text-sm leading-relaxed text-[var(--workspace-ink)] break-words">
                {blocks.map((block) => {
                  if (block.type === 'blank') {
                    return <div key={block.lineIndex} className="h-2" aria-hidden="true" />;
                  }
                  if (block.type === 'heading') {
                    return (
                      <h2
                        key={block.lineIndex}
                        className="font-display text-lg font-semibold pt-2 first:pt-0 text-[var(--workspace-ink)]"
                      >
                        {renderInlineTokens(block.tokens)}
                      </h2>
                    );
                  }
                  if (block.type === 'checklist') {
                    return (
                      <div key={block.lineIndex} className="flex items-start gap-2">
                        <button
                          type="button"
                          onClick={() => handleTogglePreviewChecklist(block.lineIndex)}
                          aria-label={
                            block.checked ? 'Mark checklist item incomplete' : 'Mark checklist item done'
                          }
                          className="mt-0.5 text-[var(--workspace-sage)] hover:opacity-80 shrink-0"
                        >
                          {block.checked ? (
                            <CheckSquare className="w-4 h-4" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                        <span
                          className={
                            block.checked ? 'line-through text-[var(--workspace-muted)]' : undefined
                          }
                        >
                          {renderInlineTokens(block.tokens)}
                        </span>
                      </div>
                    );
                  }
                  if (block.type === 'bullet') {
                    return (
                      <div key={block.lineIndex} className="flex items-start gap-2 pl-1">
                        <span aria-hidden="true" className="text-[var(--workspace-sage)] font-bold">
                          •
                        </span>
                        <span>{renderInlineTokens(block.tokens)}</span>
                      </div>
                    );
                  }
                  return <p key={block.lineIndex}>{renderInlineTokens(block.tokens)}</p>;
                })}
              </div>
            )}
          </div>
        )}

        {/* Footer Metadata */}
        <div className="px-4 py-2.5 border-t border-[var(--workspace-border)] bg-[var(--workspace-canvas)]/40 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--workspace-muted)] font-mono tabular-nums">
          <span>
            {draft.length.toLocaleString('en-US')} / {MAX_SPECIES_MEMO_CHARS.toLocaleString('en-US')} chars · Plain
            text only (scripts disabled)
          </span>
          <span>
            {persistedUpdatedAt
              ? `Last saved ${formatReadableDate(localDayIso(persistedUpdatedAt))}`
              : 'Stored locally on device'}
          </span>
        </div>
      </section>
    </div>
  );
}
