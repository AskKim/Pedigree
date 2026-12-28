/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Calm step-by-step "Clean Up My Herd" card so you can fix missing birth dates, ear tags, and sex without hunting through profiles.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Lazy-loaded dialog for WO-09 Slices B & C. Strictly species-isolated, validates inline edits,
 * re-checks concurrent edits via `_concurrentBase` and `updatedAt`, uses `open-profile` fallback
 * for structural checks without safe blind fixes, and caps each group at 10 visible items + "Show more".
 */

import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { AnimalSaveDraft } from '../../domain/animalConflicts';
import {
  buildTidyGroups,
  canSafelyRelinkParent,
  countTotalTidyItems,
  getSexSelectOptions,
  TIDY_GROUP_VISIBLE_LIMIT,
  validateQuickFixInput,
  type DataHealthFixStep,
} from '../../domain/dataHealthFixers';
import type { HealthReport } from '../../domain/dataHealthCheck';
import {
  isSameSpecies,
  type Animal,
  type BiologicalSex,
  type SpeciesProfile,
  type WorkspaceSnapshot,
} from '../../domain/models';

export interface HerdTidyWizardModalProps {
  report: HealthReport;
  activeSpecies: string;
  speciesProfile?: SpeciesProfile;
  snapshot: WorkspaceSnapshot;
  onSaveAnimalDraft?: (draft: AnimalSaveDraft) => Promise<string | null>;
  onOpenAnimal?: (animalId: string) => void;
  onClose: () => void;
}

export function HerdTidyWizardModal({
  report,
  activeSpecies,
  speciesProfile,
  snapshot,
  onSaveAnimalDraft,
  onOpenAnimal,
  onClose,
}: HerdTidyWizardModalProps) {
  const titleId = useId();
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const [groupIndex, setGroupIndex] = useState(0);
  const [skippedIds, setSkippedIds] = useState<Set<string>>(() => new Set());
  const [resolvedIds, setResolvedIds] = useState<Set<string>>(() => new Set());
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [relinkChoices, setRelinkChoices] = useState<Record<string, string>>({});
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const sexOptions = useMemo(() => getSexSelectOptions(speciesProfile), [speciesProfile]);
  const speciesCandidateParents = useMemo(
    () =>
      snapshot.animals
        .filter((a) => !a.archived && !a.deletedAtIso && isSameSpecies(a.species, activeSpecies))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })),
    [snapshot.animals, activeSpecies]
  );

  const rawGroups = useMemo(
    () => buildTidyGroups(report, activeSpecies, snapshot),
    [report, activeSpecies, snapshot]
  );

  const activeGroups = useMemo(() => {
    return rawGroups
      .map((group) => ({
        ...group,
        items: group.items.filter(
          (item) => !skippedIds.has(item.id) && !resolvedIds.has(item.id)
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [rawGroups, skippedIds, resolvedIds]);

  const totalRemaining = useMemo(() => countTotalTidyItems(activeGroups), [activeGroups]);
  const safeGroupIndex =
    activeGroups.length === 0 ? 0 : Math.min(groupIndex, activeGroups.length - 1);
  const currentGroup = activeGroups[safeGroupIndex] ?? null;

  useEffect(() => {
    closeBtnRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const findLiveAnimal = (animalId: string | undefined): Animal | undefined => {
    if (!animalId) return undefined;
    return snapshot.animals.find((a) => a.id === animalId);
  };

  const getLabelForStep = (step: DataHealthFixStep): string => {
    const name = step.animalName || 'this animal';
    if (step.inputKind === 'date') return `Birth date for ${name}`;
    if (step.inputKind === 'text') return `Ear tag for ${name}`;
    if (step.inputKind === 'select-sex') return `Sex for ${name}`;
    return `Review ${name}`;
  };

  const handleSaveStep = async (step: DataHealthFixStep) => {
    if (!step.animalId || !onSaveAnimalDraft) return;
    const rawValue = draftValues[step.id] ?? step.currentValue ?? '';
    const check = validateQuickFixInput(step.inputKind, rawValue);
    if (!check.ok) {
      setRowErrors((prev) => ({ ...prev, [step.id]: check.error }));
      return;
    }

    const liveAnimal = findLiveAnimal(step.animalId);
    if (!liveAnimal || liveAnimal.archived || liveAnimal.deletedAtIso) {
      setResolvedIds((prev) => new Set(prev).add(step.id));
      setStatusMessage(
        `${step.animalName || 'This record'} was already updated or archived elsewhere.`
      );
      return;
    }

    // Check if already resolved in another tab before attempting save
    const alreadyFixed =
      (step.code === 'MISSING_BIRTH_DATE' && Boolean(liveAnimal.birthDateIso)) ||
      (step.code === 'MISSING_TATTOO' && Boolean(liveAnimal.tattoo.trim())) ||
      (step.code === 'MISSING_SEX' && liveAnimal.sex !== 'Unknown');
    if (alreadyFixed) {
      setResolvedIds((prev) => new Set(prev).add(step.id));
      setStatusMessage(
        `${step.animalName || 'This record'} was already fixed in another tab.`
      );
      return;
    }

    setRowErrors((prev) => {
      const next = { ...prev };
      delete next[step.id];
      return next;
    });
    setSavingId(step.id);

    try {
      const { createdAt, updatedAt: _u, ...rest } = liveAnimal;
      const draft: AnimalSaveDraft = {
        ...rest,
        id: liveAnimal.id,
        createdAt,
        _concurrentBase: liveAnimal,
      };
      let savedWhat = 'record';
      if (step.code === 'MISSING_BIRTH_DATE') {
        draft.birthDateIso = check.value;
        savedWhat = 'birth date';
      } else if (step.code === 'MISSING_TATTOO') {
        draft.tattoo = check.value;
        savedWhat = 'ear tag';
      } else if (step.code === 'MISSING_SEX') {
        draft.sex = check.value as BiologicalSex;
        savedWhat = 'sex';
      }

      const savedId = await onSaveAnimalDraft(draft);
      if (!isMountedRef.current) return;
      if (!savedId) {
        setRowErrors((prev) => ({
          ...prev,
          [step.id]:
            'Could not save right now (another tab may have edited this record). Reload and try again.',
        }));
        return;
      }

      setResolvedIds((prev) => new Set(prev).add(step.id));
      const remainingAfter = Math.max(0, totalRemaining - 1);
      setStatusMessage(
        `Saved ${savedWhat} for ${step.animalName || 'animal'}. ${remainingAfter} left.`
      );
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setRowErrors((prev) => ({
        ...prev,
        [step.id]:
          err instanceof Error && err.message
            ? err.message
            : 'Could not save this change. Try again or open the full profile.',
      }));
    } finally {
      if (isMountedRef.current) {
        setSavingId(null);
      }
    }
  };

  const handleParentLinkRepair = async (
    step: DataHealthFixStep,
    field: 'sireId' | 'damId',
    nextParentId: string
  ) => {
    if (!step.animalId || !onSaveAnimalDraft) return;
    const liveAnimal = findLiveAnimal(step.animalId);
    if (!liveAnimal || liveAnimal.archived || liveAnimal.deletedAtIso) {
      setResolvedIds((prev) => new Set(prev).add(step.id));
      setStatusMessage(
        `${step.animalName || 'This record'} was already updated or archived elsewhere.`
      );
      return;
    }

    if (nextParentId) {
      const guard = canSafelyRelinkParent(
        liveAnimal.id,
        nextParentId,
        snapshot.animals,
        activeSpecies
      );
      if (!guard.allowed) {
        setRowErrors((prev) => ({
          ...prev,
          [step.id]: guard.reason || 'That parent link would create a pedigree loop.',
        }));
        return;
      }
    }

    setRowErrors((prev) => {
      const next = { ...prev };
      delete next[step.id];
      return next;
    });
    setSavingId(step.id);

    try {
      const { createdAt, updatedAt: _u, ...rest } = liveAnimal;
      const draft: AnimalSaveDraft = {
        ...rest,
        id: liveAnimal.id,
        createdAt,
        _concurrentBase: liveAnimal,
        [field]: nextParentId,
      };
      const savedId = await onSaveAnimalDraft(draft);
      if (!isMountedRef.current) return;
      if (!savedId) {
        setRowErrors((prev) => ({
          ...prev,
          [step.id]:
            'Could not save right now (another tab may have edited this record). Reload and try again.',
        }));
        return;
      }
      setResolvedIds((prev) => new Set(prev).add(step.id));
      const remainingAfter = Math.max(0, totalRemaining - 1);
      const roleLabel = field === 'sireId' ? 'sire' : 'dam';
      setStatusMessage(
        nextParentId
          ? `Updated ${roleLabel} link for ${step.animalName || 'animal'}. ${remainingAfter} left.`
          : `Cleared broken ${roleLabel} link for ${step.animalName || 'animal'}. ${remainingAfter} left.`
      );
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setRowErrors((prev) => ({
        ...prev,
        [step.id]:
          err instanceof Error && err.message
            ? err.message
            : 'Could not update parent link. Try again or open the full profile.',
      }));
    } finally {
      if (isMountedRef.current) {
        setSavingId(null);
      }
    }
  };

  const handleSkip = (step: DataHealthFixStep) => {
    setSkippedIds((prev) => new Set(prev).add(step.id));
    setStatusMessage(`Skipped ${step.animalName || 'item'} for now.`);
  };

  const isExpanded = currentGroup ? Boolean(expandedGroups[currentGroup.code]) : false;
  const visibleItems = currentGroup
    ? isExpanded
      ? currentGroup.items
      : currentGroup.items.slice(0, TIDY_GROUP_VISIBLE_LIMIT)
    : [];
  const hiddenCount = currentGroup ? currentGroup.items.length - visibleItems.length : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-[var(--workspace-ink)] shadow-xl overflow-hidden"
      >
        <div className="p-4 border-b border-[var(--workspace-border)] flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h2 id={titleId} className="font-display text-lg font-semibold flex items-center gap-2">
              <Sparkles
                className="w-5 h-5 text-[var(--workspace-sage)] shrink-0"
                aria-hidden="true"
              />
              <span>Tidy Herd · {activeSpecies}</span>
            </h2>
            <p className="text-xs text-[var(--workspace-muted)]">
              {currentGroup
                ? `Step ${safeGroupIndex + 1} of ${activeGroups.length} · ${totalRemaining} quick item${totalRemaining === 1 ? '' : 's'} left`
                : 'All clear! Your herd records look tidy.'}
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close Tidy Herd wizard"
            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4">
          {statusMessage && (
            <div
              role="status"
              aria-live="polite"
              className="p-3 rounded-xl border border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-sm text-[var(--workspace-ink)]"
            >
              {statusMessage}
            </div>
          )}

          {!currentGroup ? (
            <div className="p-6 rounded-xl border border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-center space-y-2">
              <CheckCircle2
                className="w-8 h-8 text-[var(--workspace-sage)] mx-auto"
                aria-hidden="true"
              />
              <p className="text-base font-semibold">All clear! Your herd records look tidy.</p>
              <p className="text-sm text-[var(--workspace-muted)]">
                No remaining {activeSpecies.toLowerCase()} quick fixes in this session.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-[var(--workspace-ink)]">
                  {currentGroup.groupTitle} ({currentGroup.items.length})
                </h3>
                <p className="text-sm text-[var(--workspace-muted)]">{currentGroup.explanation}</p>
              </div>

              <ul className="space-y-3">
                {visibleItems.map((step) => {
                  const inputId = `${titleId}-${step.id}`;
                  const labelText = getLabelForStep(step);
                  const value = draftValues[step.id] ?? step.currentValue ?? '';
                  const err = rowErrors[step.id];
                  const isBusy = savingId === step.id;
                  const canSaveInline =
                    step.inputKind !== 'open-profile' && Boolean(onSaveAnimalDraft);

                  return (
                    <li
                      key={step.id}
                      className="p-3.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] space-y-2.5"
                    >
                      <div className="space-y-0.5">
                        <div className="text-sm font-semibold text-[var(--workspace-ink)] break-words">
                          {step.animalName || currentGroup.groupTitle}
                          {step.tattoo ? (
                            <span className="ml-1.5 font-mono text-xs text-[var(--workspace-muted)]">
                              #{step.tattoo}
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs text-[var(--workspace-muted)]">{step.explanation}</p>
                      </div>

                      {canSaveInline && (
                        <div className="flex flex-col sm:flex-row sm:items-end gap-2">
                          <div className="flex-1 min-w-0 space-y-1">
                            <label
                              htmlFor={inputId}
                              className="block text-xs font-medium text-[var(--workspace-ink)]"
                            >
                              {labelText}
                            </label>
                            {step.inputKind === 'date' && (
                              <input
                                id={inputId}
                                type="date"
                                value={value}
                                onChange={(e) => {
                                  setDraftValues((prev) => ({ ...prev, [step.id]: e.target.value }));
                                  setRowErrors((prev) => {
                                    if (!prev[step.id]) return prev;
                                    const next = { ...prev };
                                    delete next[step.id];
                                    return next;
                                  });
                                }}
                                className="w-full min-h-11 px-3 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm font-mono"
                              />
                            )}
                            {step.inputKind === 'text' && (
                              <input
                                id={inputId}
                                type="text"
                                value={value}
                                placeholder="e.g. A12"
                                onChange={(e) => {
                                  setDraftValues((prev) => ({ ...prev, [step.id]: e.target.value }));
                                  setRowErrors((prev) => {
                                    if (!prev[step.id]) return prev;
                                    const next = { ...prev };
                                    delete next[step.id];
                                    return next;
                                  });
                                }}
                                className="w-full min-h-11 px-3 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm"
                              />
                            )}
                            {step.inputKind === 'select-sex' && (
                              <select
                                id={inputId}
                                value={value || 'Unknown'}
                                onChange={(e) => {
                                  setDraftValues((prev) => ({ ...prev, [step.id]: e.target.value }));
                                  setRowErrors((prev) => {
                                    if (!prev[step.id]) return prev;
                                    const next = { ...prev };
                                    delete next[step.id];
                                    return next;
                                  });
                                }}
                                className="w-full min-h-11 px-3 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm"
                              >
                                {sexOptions.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSaveStep(step)}
                            className="min-h-11 min-w-11 px-4 py-2 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-sm font-semibold disabled:opacity-50"
                          >
                            {isBusy ? 'Saving…' : 'Save'}
                          </button>
                        </div>
                      )}

                      {step.brokenParentFields &&
                        step.brokenParentFields.length > 0 &&
                        step.animalId &&
                        onSaveAnimalDraft && (
                          <div className="space-y-2">
                            {step.brokenParentFields.map((field) => {
                              const roleLabel = field === 'sireId' ? 'Sire' : 'Dam';
                              const choiceKey = `${step.id}:${field}`;
                              const selectedParentId = relinkChoices[choiceKey] ?? '';
                              const relinkSelectId = `${inputId}-${field}`;
                              return (
                                <div
                                  key={field}
                                  className="flex flex-col sm:flex-row sm:items-end gap-2"
                                >
                                  <div className="flex-1 min-w-0 space-y-1">
                                    <label
                                      htmlFor={relinkSelectId}
                                      className="block text-xs font-medium text-[var(--workspace-ink)]"
                                    >
                                      Relink {roleLabel} for {step.animalName || 'this animal'}
                                    </label>
                                    <select
                                      id={relinkSelectId}
                                      value={selectedParentId}
                                      onChange={(e) => {
                                        setRelinkChoices((prev) => ({
                                          ...prev,
                                          [choiceKey]: e.target.value,
                                        }));
                                        setRowErrors((prev) => {
                                          if (!prev[step.id]) return prev;
                                          const next = { ...prev };
                                          delete next[step.id];
                                          return next;
                                        });
                                      }}
                                      className="w-full min-h-11 px-3 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm"
                                    >
                                      <option value="">Choose a replacement {roleLabel.toLowerCase()}…</option>
                                      {speciesCandidateParents.map((cand) => (
                                        <option key={cand.id} value={cand.id}>
                                          {cand.name}
                                          {cand.tattoo ? ` (#${cand.tattoo})` : ''}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={isBusy || !selectedParentId}
                                      onClick={() =>
                                        void handleParentLinkRepair(step, field, selectedParentId)
                                      }
                                      className="min-h-11 min-w-11 px-3.5 py-2 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold disabled:opacity-50"
                                    >
                                      Relink
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleParentLinkRepair(step, field, '')}
                                      className="min-h-11 min-w-11 px-3.5 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-xs font-semibold disabled:opacity-50"
                                    >
                                      Clear {roleLabel.toLowerCase()} link
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                      {err && (
                        <div
                          role="alert"
                          className="p-2.5 rounded-lg border border-[var(--workspace-terracotta)] bg-[var(--workspace-terracotta-tint)] text-xs flex items-start gap-1.5"
                        >
                          <AlertTriangle
                            className="w-4 h-4 text-[var(--workspace-terracotta)] shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <span>{err}</span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleSkip(step)}
                          className="min-h-11 min-w-11 px-3 py-1.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-xs font-medium"
                        >
                          Skip for now
                        </button>
                        {step.animalId && onOpenAnimal && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenAnimal(step.animalId as string);
                            }}
                            className="min-h-11 min-w-11 px-3 py-1.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-xs font-medium inline-flex items-center gap-1.5"
                          >
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Open full profile</span>
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              {hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setExpandedGroups((prev) => ({ ...prev, [currentGroup.code]: true }))
                  }
                  className="min-h-11 min-w-11 w-full px-4 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] text-sm font-semibold"
                >
                  Show more ({hiddenCount} more)
                </button>
              )}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-[var(--workspace-border)] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2">
            {activeGroups.length > 1 && (
              <>
                <button
                  type="button"
                  disabled={safeGroupIndex === 0}
                  onClick={() => setGroupIndex((i) => Math.max(0, i - 1))}
                  className="min-h-11 min-w-11 px-3 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] text-sm font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  disabled={safeGroupIndex >= activeGroups.length - 1}
                  onClick={() => setGroupIndex((i) => Math.min(activeGroups.length - 1, i + 1))}
                  className="min-h-11 min-w-11 px-3 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] text-sm font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <span>Next group</span>
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 min-w-11 px-4 py-2 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-sm font-semibold"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
