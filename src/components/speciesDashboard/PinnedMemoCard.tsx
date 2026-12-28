/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Shows a short read-only preview of your pinned species memo note on the Dashboard.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Renders pinned memo excerpt strictly through `parseMemoBlocks` + `renderInlineTokens`
 * (zero HTML rendering). Returns `null` when pin is OFF, route `memo` is disabled, or memo is blank.
 */

import { useEffect, useState } from 'react';
import { Pin, StickyNote } from 'lucide-react';
import { isAppRouteEnabled } from '@app/ModuleHider';
import {
  buildPinnedMemoExcerpt,
  getMemoPinStorageKey,
  loadMemoPinPreference,
} from '../../domain/memoTemplates';
import type { SpeciesProfile } from '../../domain/models';
import { parseMemoBlocks } from '../../domain/speciesMemo';
import { renderInlineTokens } from '../SpeciesMemoScreen';

interface PinnedMemoCardProps {
  speciesProfile: Pick<SpeciesProfile, 'name' | 'memoText'>;
  onOpenMemo: () => void;
}

export function PinnedMemoCard({ speciesProfile, onOpenMemo }: PinnedMemoCardProps) {
  const [pinState, setPinState] = useState<{ species: string; pinned: boolean }>(() => ({
    species: speciesProfile.name,
    pinned: loadMemoPinPreference(speciesProfile.name),
  }));

  useEffect(() => {
    const refresh = () => {
      setPinState({
        species: speciesProfile.name,
        pinned: loadMemoPinPreference(speciesProfile.name),
      });
    };
    refresh();
    const expectedKey = getMemoPinStorageKey(speciesProfile.name);
    const onStorage = (event: StorageEvent) => {
      if (event.key === expectedKey || event.key === null) {
        refresh();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [speciesProfile.name]);

  const isPinned =
    pinState.species === speciesProfile.name
      ? pinState.pinned
      : loadMemoPinPreference(speciesProfile.name);

  if (!isAppRouteEnabled('memo') || !isPinned) return null;

  const excerpt = buildPinnedMemoExcerpt(speciesProfile.memoText ?? '', 5, 320);
  if (!excerpt) return null;

  const blocks = parseMemoBlocks(excerpt);
  if (blocks.length === 0) return null;

  return (
    <section
      aria-label={`Pinned ${speciesProfile.name} memo`}
      className="rounded-2xl border border-[var(--workspace-sage)]/50 bg-[var(--workspace-surface)] p-4 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Pin className="w-4 h-4 text-[var(--workspace-sage)] shrink-0" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-[var(--workspace-ink)]">
            Pinned {speciesProfile.name} Memo
          </h2>
        </div>
        <button
          type="button"
          onClick={onOpenMemo}
          className="min-h-11 min-w-11 px-3.5 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] text-sm font-semibold inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
        >
          <StickyNote className="w-4 h-4 text-[var(--workspace-sage)] shrink-0" aria-hidden="true" />
          <span>Open Memo</span>
        </button>
      </div>

      <div className="space-y-1 text-sm leading-relaxed text-[var(--workspace-ink)] break-words">
        {blocks.map((block) => {
          if (block.type === 'blank') {
            return <div key={block.lineIndex} className="h-1" aria-hidden="true" />;
          }
          if (block.type === 'heading') {
            return (
              <div key={block.lineIndex} className="font-semibold text-[var(--workspace-ink)]">
                {renderInlineTokens(block.tokens)}
              </div>
            );
          }
          if (block.type === 'checklist') {
            return (
              <div key={block.lineIndex} className="flex items-start gap-2">
                <span aria-hidden="true" className="font-mono text-[var(--workspace-sage)] shrink-0">
                  {block.checked ? '[x]' : '[ ]'}
                </span>
                <span className={block.checked ? 'line-through text-[var(--workspace-muted)]' : undefined}>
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
    </section>
  );
}
