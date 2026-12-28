/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The search matcher for the Quick-Jump Finder (`/` or `Ctrl/Cmd+K`).
 * Matches screens, animals (name, ear #, tattoo), open tasks, and memo notes offline,
 * putting exact matches first.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure quick-jump ranking index (`src/domain/quickJumpIndex.ts`).
 * Zero DOM, React, or fuzzy-library dependencies. All matching is literal and case-insensitive
 * so `#` and regex metacharacters (`+`, `(`, `)`, `[`, `]`, `.`, `*`, `?`, `^`, `$`, `\`)
 * match verbatim without regex compilation.
 *
 * Optimization: normalized lowercase strings are cached per `items` array reference in a WeakMap
 * (auto-freed when the dialog unmounts), and bounded top-K insertion avoids allocating/sorting
 * thousands of matches on 25k herds while keeping exact deterministic ordering.
 */

export type QuickJumpGroup = 'screen' | 'animal' | 'task' | 'note';

export interface QuickJumpItem {
  id: string;
  group: QuickJumpGroup;
  title: string;
  subtitle?: string;
  keywords: string;
  species?: string;
}

interface PreparedEntry {
  readonly item: QuickJumpItem;
  readonly titleLower: string;
  readonly keywordsLower: string;
  readonly groupOrder: number;
  readonly index: number;
}

interface ScoredEntry {
  readonly entry: PreparedEntry;
  readonly score: number;
  readonly exactTitle: boolean;
}

const GROUP_ORDER: Readonly<Record<QuickJumpGroup, number>> = Object.freeze({
  screen: 0,
  animal: 1,
  task: 2,
  note: 3,
});

const PREPARED_CACHE = new WeakMap<readonly QuickJumpItem[], readonly PreparedEntry[]>();

function getPreparedEntries(items: readonly QuickJumpItem[]): readonly PreparedEntry[] {
  const cached = PREPARED_CACHE.get(items);
  if (cached && cached.length === items.length) return cached;

  const prepared: PreparedEntry[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]!;
    prepared.push({
      item,
      titleLower: item.title.toLowerCase(),
      keywordsLower: item.keywords.toLowerCase(),
      groupOrder: GROUP_ORDER[item.group],
      index: i,
    });
  }
  PREPARED_CACHE.set(items, prepared);
  return prepared;
}

function isSeparatorChar(ch: string | undefined, needleEdgeChar: string): boolean {
  if (ch === undefined) return true;
  if (ch === '#' && needleEdgeChar !== '#') return true;
  const code = ch.charCodeAt(0);
  const isDigit = code >= 48 && code <= 57;
  const isLower = code >= 97 && code <= 122;
  const isUpper = code >= 65 && code <= 90;
  if (isDigit || isLower || isUpper) return false;
  return ch !== '#';
}

function hasWordBoundaryLiteralMatch(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  const firstNeedleChar = needle[0] ?? '';
  const lastNeedleChar = needle[needle.length - 1] ?? '';
  let fromIndex = 0;

  while (fromIndex <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, fromIndex);
    if (idx === -1) return false;
    const end = idx + needle.length;
    const leftOk = idx === 0 || isSeparatorChar(haystack[idx - 1], firstNeedleChar);
    const rightOk = end === haystack.length || isSeparatorChar(haystack[end], lastNeedleChar);
    if (leftOk && rightOk) return true;
    fromIndex = idx + 1;
  }

  return false;
}

function compareStringsDeterministic(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function compareScoredEntries(a: ScoredEntry, b: ScoredEntry): number {
  if (b.score !== a.score) return b.score - a.score;
  if (a.exactTitle !== b.exactTitle) return a.exactTitle ? -1 : 1;
  const groupDiff = a.entry.groupOrder - b.entry.groupOrder;
  if (groupDiff !== 0) return groupDiff;
  if (a.entry.titleLower.length !== b.entry.titleLower.length) {
    return a.entry.titleLower.length - b.entry.titleLower.length;
  }
  const titleCmp = compareStringsDeterministic(a.entry.titleLower, b.entry.titleLower);
  if (titleCmp !== 0) return titleCmp;
  const idCmp = compareStringsDeterministic(a.entry.item.id, b.entry.item.id);
  if (idCmp !== 0) return idCmp;
  return a.entry.index - b.entry.index;
}

function scorePreparedEntry(entry: PreparedEntry, queryLower: string): number {
  if (entry.titleLower.startsWith(queryLower)) return 100;
  if (hasWordBoundaryLiteralMatch(entry.keywordsLower, queryLower)) return 70;
  if (entry.titleLower.includes(queryLower)) return 50;
  if (entry.keywordsLower.includes(queryLower)) return 25;
  return 0;
}

/**
 * Ranks quick-jump items deterministically for `query`.
 *
 * Weights (case-insensitive, literal — `#` and regex chars never treated as patterns):
 * - exact prefix on `title` = 100
 * - word-boundary / tattoo match in `keywords` = 70
 * - substring on `title` = 50
 * - substring on `keywords` = 25
 *
 * Blank query returns active screens first, followed by other groups, capped at `limit`.
 */
export function rankQuickJumpItems(
  items: readonly QuickJumpItem[],
  query: string,
  limit = 25
): QuickJumpItem[] {
  if (!Number.isFinite(limit)) return [];
  const maxResults = Math.max(0, Math.floor(limit));
  if (maxResults === 0 || items.length === 0) return [];

  const normalizedQuery = query.trim().toLowerCase();

  if (normalizedQuery === '') {
    const screens: QuickJumpItem[] = [];
    const others: QuickJumpItem[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i]!;
      if (item.group === 'screen') {
        screens.push(item);
        if (screens.length >= maxResults) return screens;
      } else if (others.length < maxResults) {
        others.push(item);
      }
    }
    const needed = maxResults - screens.length;
    return needed > 0 ? screens.concat(others.slice(0, needed)) : screens;
  }

  const prepared = getPreparedEntries(items);

  // Bounded top-K insertion for typical caps (<= 64): avoids O(N log N) sorting & large temp arrays on 25k herds.
  if (maxResults <= 64) {
    const top: ScoredEntry[] = [];
    for (let i = 0; i < prepared.length; i += 1) {
      const entry = prepared[i]!;
      const score = scorePreparedEntry(entry, normalizedQuery);
      if (score === 0) continue;

      const candidate: ScoredEntry = {
        entry,
        score,
        exactTitle: entry.titleLower === normalizedQuery,
      };

      if (top.length === maxResults && compareScoredEntries(candidate, top[maxResults - 1]!) >= 0) {
        continue;
      }

      let insertAt = top.length < maxResults ? top.length : maxResults - 1;
      while (insertAt > 0 && compareScoredEntries(candidate, top[insertAt - 1]!) < 0) {
        if (insertAt < maxResults) {
          top[insertAt] = top[insertAt - 1]!;
        }
        insertAt -= 1;
      }
      top[insertAt] = candidate;
    }

    const out: QuickJumpItem[] = [];
    for (let i = 0; i < top.length; i += 1) {
      out.push(top[i]!.entry.item);
    }
    return out;
  }

  const scored: ScoredEntry[] = [];
  for (let i = 0; i < prepared.length; i += 1) {
    const entry = prepared[i]!;
    const score = scorePreparedEntry(entry, normalizedQuery);
    if (score > 0) {
      scored.push({
        entry,
        score,
        exactTitle: entry.titleLower === normalizedQuery,
      });
    }
  }

  scored.sort(compareScoredEntries);

  const outLength = Math.min(maxResults, scored.length);
  const out: QuickJumpItem[] = [];
  for (let i = 0; i < outLength; i += 1) {
    out.push(scored[i]!.entry.item);
  }
  return out;
}
