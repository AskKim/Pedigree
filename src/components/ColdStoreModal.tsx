/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Lists retired herds that were packed into archive files, so you can see what was set aside and restore one if you need it.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Cold store Management Dialog (`ColdStoreModal`).
 *
 * Lists compressed `.cold.zip` bundles stored in OPFS `/cold` for retired,
 * sold, or deceased livestock. Supports searching, species filtering, 1-click full
 * restore (with original status or back to Active), `.ZIP` download, permanent
 * deletion, and toggling `autoOffloadRetiredToOpfs`.
 */

import {
  Archive,
  ArchiveRestore,
  Download,
  Eye,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ColdStoreIndexEntry, UnpackedColdStoreBundle } from '../domain/backupVaultMerge';
import {
  MAX_COLD_STORE_PEEK_ROWS,
  MAX_COLD_STORE_TAG_LENGTH,
  filterColdStorePreviewAnimals,
  loadColdStoreTags,
  saveColdStoreTag,
} from '../domain/coldStorePeek';
import { formatBreedVariety } from '../domain/models';
import { formatByteSizePure } from '../domain/imageOptimizationSpec';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import { ConfirmDeletePrompt } from './ConfirmDeletePrompt';
import { DialogScrollBody, DialogShell } from './DialogShell';

interface ColdStoreModalProps {
  isOpen: boolean;
  opfsSupported: boolean;
  coldBundles: ColdStoreIndexEntry[];
  autoOffloadEnabled: boolean;
  onToggleAutoOffload: (enabled: boolean) => void;
  onRestoreArchive: (
    coldKey: string,
    options?: { restoreToActiveStatus?: boolean; deleteColdBundleAfterRestore?: boolean }
  ) => Promise<void>;
  onDownloadArchive: (coldKey: string) => Promise<void>;
  onDeleteArchive: (coldKey: string) => Promise<void>;
  onPeekArchive?: (coldKey: string) => Promise<UnpackedColdStoreBundle | null>;
  onClose: () => void;
}

export function ColdStoreModal({
  isOpen,
  opfsSupported,
  coldBundles,
  autoOffloadEnabled,
  onToggleAutoOffload,
  onRestoreArchive,
  onDownloadArchive,
  onDeleteArchive,
  onPeekArchive,
  onClose,
}: ColdStoreModalProps) {
  const baseId = useId();
  const [query, setQuery] = useState('');
  const [speciesFilter, setSpeciesFilter] = useState('all');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [tags, setTags] = useState<Record<string, string>>(() => loadColdStoreTags());
  const [editingTagKey, setEditingTagKey] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState('');
  const [tagStatusMessage, setTagStatusMessage] = useState('');
  const [peekKey, setPeekKey] = useState<string | null>(null);
  const [peekLoading, setPeekLoading] = useState(false);
  const [peekError, setPeekError] = useState<string | null>(null);
  const [peekBundle, setPeekBundle] = useState<UnpackedColdStoreBundle | null>(null);
  const [peekQuery, setPeekQuery] = useState('');
  const mountedRef = useRef(true);
  const peekRequestIdRef = useRef(0);
  const peekTriggerRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const lastPeekTriggerKeyRef = useRef<string | null>(null);

  const closePeek = useCallback(() => {
    peekRequestIdRef.current += 1;
    setPeekKey(null);
    setPeekLoading(false);
    setPeekError(null);
    setPeekBundle(null);
    setPeekQuery('');
    const returnKey = lastPeekTriggerKeyRef.current;
    lastPeekTriggerKeyRef.current = null;
    if (returnKey) {
      queueMicrotask(() => {
        peekTriggerRefs.current.get(returnKey)?.focus({ preventScroll: true });
      });
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      peekRequestIdRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      setTags(loadColdStoreTags());
    } else {
      peekRequestIdRef.current += 1;
      setPeekKey(null);
      setPeekLoading(false);
      setPeekError(null);
      setPeekBundle(null);
      setPeekQuery('');
      setEditingTagKey(null);
      setTagDraft('');
    }
  }, [isOpen]);

  const dialogRef = useAccessibleDialog({
    isOpen: isOpen && !peekKey,
    onClose,
  });
  const peekDialogRef = useAccessibleDialog({
    isOpen: isOpen && Boolean(peekKey),
    onClose: closePeek,
  });

  const handleOpenPeek = async (coldKey: string) => {
    if (!onPeekArchive) return;
    const requestId = peekRequestIdRef.current + 1;
    peekRequestIdRef.current = requestId;
    lastPeekTriggerKeyRef.current = coldKey;
    setPeekKey(coldKey);
    setPeekQuery('');
    setPeekError(null);
    setPeekBundle(null);
    setPeekLoading(true);
    try {
      const unpacked = await onPeekArchive(coldKey);
      if (!mountedRef.current || peekRequestIdRef.current !== requestId) return;
      if (!unpacked) {
        setPeekError('Could not open this offloaded bundle. It may be missing or unreadable.');
        return;
      }
      setPeekBundle(unpacked);
    } catch {
      if (!mountedRef.current || peekRequestIdRef.current !== requestId) return;
      setPeekError('Could not read inside this offloaded bundle. Try again or download it.');
    } finally {
      if (mountedRef.current && peekRequestIdRef.current === requestId) {
        setPeekLoading(false);
      }
    }
  };

  const handleSaveTag = (coldKey: string) => {
    const { ok, tags: nextTags } = saveColdStoreTag(coldKey, tagDraft);
    setTags(nextTags);
    setEditingTagKey(null);
    setTagDraft('');
    if (ok) {
      setTagStatusMessage(nextTags[coldKey] ? 'Bundle tag saved.' : 'Bundle tag removed.');
    } else {
      setTagStatusMessage('Could not save bundle tag in this browser.');
    }
  };

  const filteredPeekAnimals = useMemo(
    () =>
      filterColdStorePreviewAnimals(
        peekBundle?.animals ?? [],
        peekQuery,
        MAX_COLD_STORE_PEEK_ROWS
      ),
    [peekBundle, peekQuery]
  );

  const availableSpecies = useMemo(() => {
    const set = new Set<string>();
    for (const entry of coldBundles) {
      for (const sp of entry.speciesSummary) {
        if (sp) set.add(sp);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [coldBundles]);

  const filteredArchives = useMemo(() => {
    const q = query.trim().toLowerCase();
    return coldBundles.filter((entry) => {
      if (
        speciesFilter !== 'all' &&
        !entry.speciesSummary.some((sp) => sp.toLowerCase() === speciesFilter.toLowerCase())
      ) {
        return false;
      }
      if (!q) return true;
      return (
        (tags[entry.coldKey] ?? '').toLowerCase().includes(q) ||
        entry.speciesSummary.some((sp) => sp.toLowerCase().includes(q)) ||
        entry.animals.some(
          (a) =>
            a.name.toLowerCase().includes(q) ||
            a.tattoo.toLowerCase().includes(q) ||
            a.breed.toLowerCase().includes(q) ||
            a.status.toLowerCase().includes(q) ||
            (a.buyerName || '').toLowerCase().includes(q)
        )
      );
    });
  }, [coldBundles, query, speciesFilter, tags]);

  if (!isOpen) return null;

  const handleRestore = async (coldKey: string, restoreToActiveStatus: boolean) => {
    setActionError(null);
    setBusyKey(coldKey);
    try {
      await onRestoreArchive(coldKey, {
        restoreToActiveStatus,
        deleteColdBundleAfterRestore: true,
      });
    } catch {
      // Surfaced to user via setActionError.
      setActionError('Could not restore the archived herd. Check device storage, then try again.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (coldKey: string) => {
    setActionError(null);
    setConfirmDeleteKey(null);
    setBusyKey(coldKey);
    try {
      await onDeleteArchive(coldKey);
      const { tags: nextTags } = saveColdStoreTag(coldKey, '');
      if (mountedRef.current) {
        setTags(nextTags);
      }
    } catch {
      if (mountedRef.current) {
        setActionError('Could not delete the offloaded bundle. Check device storage, then try again.');
      }
    } finally {
      if (mountedRef.current) {
        setBusyKey(null);
      }
    }
  };

  const peekBundleEntry = peekKey
    ? coldBundles.find((entry) => entry.coldKey === peekKey) ?? null
    : null;

  return (
    <>
    <DialogShell
      dialogRef={dialogRef}
      ariaLabelledBy="archived-herds-modal-title"
      onBackdropDismiss={onClose}
      className="fixed inset-0 kb-overlay z-(--z-modal) bg-black/60 backdrop-blur-xs flex items-center justify-center"
    >
      <div className="bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl w-full max-w-3xl kb-sheet-90vh flex flex-col overflow-hidden focus:outline-none">
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-[var(--workspace-border)]">
          <div className="space-y-0.5">
            <h2
              id="archived-herds-modal-title"
              className="font-display text-lg font-semibold flex items-center gap-2"
            >
              <Archive className="w-4 h-4 text-[var(--workspace-sage)]" aria-hidden="true" />
              <span>Offloaded animals</span>
            </h2>
            <p className="text-base text-[var(--workspace-muted)]">
              Offloaded animals are kept in this browser, not in your active herd. Their photos
              and care logs stay with them. Press Restore to Active to bring one back. Clearing
              this browser's site data removes them.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close offloaded animals dialog"
            className="min-h-[44px] min-w-[44px] rounded-lg hover:bg-[var(--workspace-subtle)] flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <DialogScrollBody className="p-6" contentClassName="space-y-4">
          <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-base cursor-pointer">
            <input
              type="checkbox"
              checked={autoOffloadEnabled}
              disabled={!opfsSupported}
              onChange={(e) => onToggleAutoOffload(e.target.checked)}
              className="mt-0.5 rounded border-[var(--workspace-border)] accent-[var(--workspace-sage)]"
            />
            <span>
              <strong className="text-[var(--workspace-ink)]">
                Automatically offload Sold &amp; Deceased animals when saved
              </strong>
              <span className="block text-base text-[var(--workspace-muted)] mt-0.5">
                Moves their photos and care logs out of your active herd in this browser. Restore
                them from here at any time.
              </span>
            </span>
          </label>

          {coldBundles.length > 0 && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-[var(--workspace-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search offloaded animals"
                  placeholder="Search by animal name, ID, breed, buyer, or status..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-base"
                />
              </div>

              <select
                aria-label="Filter offloaded animals by species"
                value={speciesFilter}
                onChange={(e) => setSpeciesFilter(e.target.value)}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-base font-medium"
              >
                <option value="all">All Species ({coldBundles.length})</option>
                {availableSpecies.map((sp) => (
                  <option key={sp} value={sp}>
                    {sp}
                  </option>
                ))}
              </select>
            </div>
          )}

          {actionError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[var(--workspace-terracotta-tint)] border border-[var(--workspace-terracotta)] text-base text-[var(--workspace-ink)]"
            >
              {actionError}
            </div>
          )}

          {!opfsSupported ? (
            <div className="p-5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-base text-[var(--workspace-muted)]">
              This browser cannot store offloaded animals, so Sold and Deceased stay in Herd → Archived. Use a newer browser.
            </div>
          ) : filteredArchives.length === 0 ? (
            <div className="p-6 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-center text-base text-[var(--workspace-muted)] space-y-3">
              {coldBundles.length === 0 ? (
                'No animals are offloaded yet. Open an animal, change its Herd Status to Sold or Deceased, and save; the app will offer to offload its photos and care logs.'
              ) : (
                <>
                  <p>
                    No offloaded animals match your current filter. Clear the search or set the
                    species filter to All Species to see them again.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setSpeciesFilter('all');
                    }}
                    className="min-h-[44px] px-4 py-1.5 rounded-lg border border-[var(--workspace-border)] hover:bg-[var(--workspace-subtle)] text-base font-medium"
                  >
                    Reset Offloaded Filter
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[var(--workspace-border)] border border-[var(--workspace-border)] rounded-xl bg-[var(--workspace-canvas)] overflow-hidden">
              {filteredArchives.map((bundle) => {
                const isBusy = busyKey === bundle.coldKey;
                const isConfirmDelete = confirmDeleteKey === bundle.coldKey;
                const stubCount = bundle.animals.filter((a) => a.hasPedigreeStubInDb).length;
                const savedTag = tags[bundle.coldKey] ?? '';
                const isEditingTag = editingTagKey === bundle.coldKey;
                const tagInputId = `${baseId}-tag-${bundle.coldKey}`;

                return (
                  <div key={bundle.coldKey} className="p-4 space-y-2.5 text-base">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 font-semibold text-[var(--workspace-ink)]">
                          <span>
                            {bundle.speciesSummary.join(', ')} · {bundle.animalCount} animal
                            {bundle.animalCount === 1 ? '' : 's'}
                          </span>
                          {savedTag && !isEditingTag && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--workspace-sage-tint)] border border-[var(--workspace-sage)]/40 text-xs font-medium text-[var(--workspace-ink)] break-words">
                              <Tag className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>{savedTag}</span>
                            </span>
                          )}
                        </div>
                        <div className="text-base font-mono tabular-nums text-[var(--workspace-muted)]">
                          Offloaded {new Date(bundle.createdAtIso).toLocaleString('en-US')} ·{' '}
                          {bundle.photoCount} photo{bundle.photoCount === 1 ? '' : 's'} ·{' '}
                          {bundle.careLogCount} care log{bundle.careLogCount === 1 ? '' : 's'} ·{' '}
                          {formatByteSizePure(bundle.byteSize)}
                          {stubCount > 0 ? ` · ${stubCount} linked pedigree record${stubCount === 1 ? '' : 's'}` : ''}
                        </div>
                        {isEditingTag && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <label htmlFor={tagInputId} className="sr-only">
                              Reason tag for {bundle.fileName}
                            </label>
                            <input
                              id={tagInputId}
                              type="text"
                              autoFocus
                              maxLength={MAX_COLD_STORE_TAG_LENGTH}
                              value={tagDraft}
                              onChange={(e) => setTagDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setEditingTagKey(null);
                                  setTagDraft('');
                                } else if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveTag(bundle.coldKey);
                                }
                              }}
                              placeholder="e.g. 2025 Foundation Line"
                              className="min-h-11 px-3 py-1.5 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-sm w-full sm:w-64"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveTag(bundle.coldKey)}
                              className="min-h-11 px-3 py-1.5 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
                            >
                              Save tag
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTagKey(null);
                                setTagDraft('');
                              }}
                              className="min-h-11 px-3 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm font-medium hover:bg-[var(--workspace-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 max-w-full">
                        {isConfirmDelete ? (
                          <ConfirmDeletePrompt
                            message={`Delete the offloaded animals from ${new Date(bundle.createdAtIso).toLocaleDateString('en-US')}? Their ${bundle.photoCount} photo${bundle.photoCount === 1 ? '' : 's'} and ${bundle.careLogCount} care log${bundle.careLogCount === 1 ? '' : 's'} go with them. This cannot be undone.`}
                            busy={isBusy}
                            onConfirm={() => {
                              void handleDelete(bundle.coldKey);
                            }}
                            onCancel={() => setConfirmDeleteKey(null)}
                          />
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRestore(bundle.coldKey, true)}
                              className="min-h-[44px] px-3 py-1.5 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-base font-semibold inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                            >
                              <ArchiveRestore className="w-3.5 h-3.5" aria-hidden="true" />
                              {isBusy ? 'Restoring...' : 'Restore to Active'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRestore(bundle.coldKey, false)}
                              className="min-h-[44px] px-3 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-base font-medium hover:bg-[var(--workspace-subtle)] whitespace-nowrap disabled:opacity-50"
                            >
                              Restore as Archived
                            </button>
                            {onPeekArchive && (
                              <button
                                type="button"
                                ref={(el) => {
                                  if (el) {
                                    peekTriggerRefs.current.set(bundle.coldKey, el);
                                  } else {
                                    peekTriggerRefs.current.delete(bundle.coldKey);
                                  }
                                }}
                                onClick={() => void handleOpenPeek(bundle.coldKey)}
                                aria-label={`Peek inside ${bundle.fileName}`}
                                className="min-h-11 min-w-11 px-2.5 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-base font-medium hover:bg-[var(--workspace-subtle)] inline-flex items-center justify-center gap-1"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Peek</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTagKey(bundle.coldKey);
                                setTagDraft(savedTag);
                              }}
                              aria-label={savedTag ? `Edit tag for ${bundle.fileName}` : `Add tag for ${bundle.fileName}`}
                              className="min-h-11 min-w-11 px-2.5 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-base font-medium hover:bg-[var(--workspace-subtle)] inline-flex items-center justify-center gap-1"
                            >
                              <Tag className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{savedTag ? 'Edit tag' : 'Tag'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDownloadArchive(bundle.coldKey)}
                              aria-label={`Download ${bundle.fileName}`}
                              className="min-h-[44px] min-w-[44px] px-2.5 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] inline-flex items-center justify-center"
                            >
                              <Download className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Download</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(bundle.coldKey)}
                              aria-label={`Delete offloaded animals ${bundle.fileName}`}
                              className="min-h-[44px] min-w-[44px] px-2.5 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-[var(--workspace-muted)] hover:text-[var(--workspace-danger)] hover:bg-[var(--workspace-subtle)] inline-flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1 pl-2 border-l border-[var(--workspace-border)]">
                      {bundle.animals.map((a) => (
                        <div
                          key={a.id}
                          className="text-base text-[var(--workspace-muted)] flex flex-wrap items-center gap-x-1.5"
                        >
                          <strong className="text-[var(--workspace-ink)] font-medium">{a.name}</strong>
                          <span className="font-mono">({a.tattoo || 'No ID'})</span>
                          <span>·</span>
                          <span>{a.status}</span>
                          {formatBreedVariety(a.breed, a.variety) && (
                            <>
                              <span>·</span>
                              <span>{formatBreedVariety(a.breed, a.variety)}</span>
                            </>
                          )}
                          {a.buyerName && (
                            <>
                              <span>·</span>
                              <span>Buyer: {a.buyerName}</span>
                            </>
                          )}
                          {a.deathCause && (
                            <>
                              <span>·</span>
                              <span>Cause: {a.deathCause}</span>
                            </>
                          )}
                          {a.hasPedigreeStubInDb && (
                            <>
                              <span>·</span>
                              <span className="text-[var(--workspace-sage)] font-medium">
                                Linked pedigree record kept
                              </span>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </DialogScrollBody>
      </div>
    </DialogShell>
    {tagStatusMessage && (
      <p role="status" aria-live="polite" className="sr-only">
        {tagStatusMessage}
      </p>
    )}
    {peekKey && (
      <DialogShell
        dialogRef={peekDialogRef}
        ariaLabelledBy={`${baseId}-peek-title`}
        onBackdropDismiss={closePeek}
        className="fixed inset-0 kb-overlay z-(--z-modal) bg-black/65 backdrop-blur-xs flex items-center justify-center"
      >
        <div className="bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl w-full max-w-2xl kb-sheet-90vh flex flex-col overflow-hidden focus:outline-none">
          <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[var(--workspace-border)]">
            <div className="space-y-0.5 min-w-0">
              <h3
                id={`${baseId}-peek-title`}
                className="font-display text-lg font-semibold flex items-center gap-2"
              >
                <Eye className="w-4 h-4 text-[var(--workspace-sage)] shrink-0" aria-hidden="true" />
                <span>Peek inside bundle (read-only)</span>
              </h3>
              {peekBundleEntry && (
                <p className="text-sm text-[var(--workspace-muted)] break-words">
                  {peekBundleEntry.fileName}
                  {tags[peekBundleEntry.coldKey] ? ` · ${tags[peekBundleEntry.coldKey]}` : ''}
                </p>
              )}
              {peekBundle?.refusedPhotos && peekBundle.refusedPhotos.length > 0 && (
                <p className="text-xs text-[var(--workspace-muted)]">
                  Note: {peekBundle.refusedPhotos.length} photo file
                  {peekBundle.refusedPhotos.length === 1 ? '' : 's'} could not be read as an image.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={closePeek}
              aria-label="Close bundle peek dialog"
              className="min-h-11 min-w-11 rounded-lg hover:bg-[var(--workspace-subtle)] flex items-center justify-center shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <DialogScrollBody className="p-5" contentClassName="space-y-3">
            {peekLoading ? (
              <p role="status" aria-live="polite" className="text-sm text-[var(--workspace-muted)]">
                Reading offloaded bundle...
              </p>
            ) : peekError ? (
              <div
                role="alert"
                className="p-3 rounded-xl bg-[var(--workspace-terracotta-tint)] border border-[var(--workspace-terracotta)] text-sm text-[var(--workspace-ink)]"
              >
                {peekError}
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor={`${baseId}-peek-search`} className="block text-xs font-medium text-[var(--workspace-muted)] mb-1">
                    Filter animals in this bundle
                  </label>
                  <input
                    id={`${baseId}-peek-search`}
                    type="search"
                    value={peekQuery}
                    onChange={(e) => setPeekQuery(e.target.value)}
                    placeholder="Search name, ID, species, breed, or variety..."
                    className="w-full min-h-11 px-3 py-2 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-sm"
                  />
                </div>
                {filteredPeekAnimals.items.length === 0 ? (
                  <p className="text-sm text-[var(--workspace-muted)]">
                    No animals in this bundle match your search.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--workspace-border)] border border-[var(--workspace-border)] rounded-xl bg-[var(--workspace-canvas)] overflow-hidden">
                    {filteredPeekAnimals.items.map((animal) => (
                      <div key={animal.id} className="p-3 text-sm space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <strong className="font-semibold text-[var(--workspace-ink)] break-words">
                            {animal.name || 'Unnamed'}
                          </strong>
                          <span className="font-mono text-[var(--workspace-muted)]">
                            {animal.tattoo || 'No ID'}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--workspace-muted)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>{animal.species || 'Unknown species'}</span>
                          <span aria-hidden="true">·</span>
                          <span>{animal.sex || 'Unknown sex'}</span>
                          <span aria-hidden="true">·</span>
                          <span>DOB: {animal.birthDateIso || 'Unknown'}</span>
                          <span aria-hidden="true">·</span>
                          <span>{animal.status || 'Unknown status'}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {filteredPeekAnimals.hiddenCount > 0 && (
                  <p role="status" aria-live="polite" className="text-xs text-[var(--workspace-muted)] font-medium">
                    + {filteredPeekAnimals.hiddenCount} more matching animal
                    {filteredPeekAnimals.hiddenCount === 1 ? '' : 's'}
                  </p>
                )}
              </>
            )}
          </DialogScrollBody>
        </div>
      </DialogShell>
    )}
    </>
  );
}
