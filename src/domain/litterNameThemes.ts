/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Pure, offline helper for generating optional litter naming themes.
 * Zero DOM/React imports so it can be unit-tested and reused cleanly.
 */

import { isSameSpecies } from './models';

export interface LitterNameThemeOption {
  readonly id: string;
  readonly label: string;
  readonly kind: 'pool' | 'letter' | 'custom';
  readonly fallbackPrefix: string;
  readonly names?: readonly string[];
}

export const LITTER_NAME_THEMES: readonly LitterNameThemeOption[] = [
  {
    id: 'herbs',
    label: 'Herbs',
    kind: 'pool',
    fallbackPrefix: 'Herb',
    names: [
      'Basil',
      'Sage',
      'Thyme',
      'Mint',
      'Rosemary',
      'Dill',
      'Chive',
      'Fennel',
      'Sorrel',
      'Tansy',
      'Marjoram',
      'Oregano',
      'Cilantro',
      'Lavender',
      'Chamomile',
      'Tarragon',
      'Parsley',
      'Lovage',
      'Borage',
      'Verbena',
    ],
  },
  {
    id: 'mountains',
    label: 'Mountains',
    kind: 'pool',
    fallbackPrefix: 'Peak',
    names: [
      'Aspen',
      'Ridge',
      'Summit',
      'Shasta',
      'Rainier',
      'Denali',
      'Alpine',
      'Mesa',
      'Canyon',
      'Sierra',
      'Glacier',
      'Granite',
      'Slate',
      'Peak',
      'Crag',
      'Basin',
      'Crest',
      'Timber',
      'Lookout',
      'Cascade',
    ],
  },
  {
    id: 'trees',
    label: 'Trees',
    kind: 'pool',
    fallbackPrefix: 'Tree',
    names: [
      'Birch',
      'Cedar',
      'Maple',
      'Willow',
      'Alder',
      'Oak',
      'Pine',
      'Juniper',
      'Linden',
      'Rowan',
      'Hazel',
      'Cypress',
      'Poplar',
      'Spruce',
      'Beech',
      'Elm',
      'Sycamore',
      'Hawthorne',
      'Chestnut',
      'Magnolia',
    ],
  },
  {
    id: 'stars',
    label: 'Stars',
    kind: 'pool',
    fallbackPrefix: 'Star',
    names: [
      'Vega',
      'Nova',
      'Orion',
      'Lyra',
      'Atlas',
      'Rigel',
      'Sirius',
      'Polaris',
      'Comet',
      'Draco',
      'Altair',
      'Castor',
      'Pollux',
      'Deneb',
      'Capella',
      'Aries',
      'Leo',
      'Luna',
      'Solstice',
      'Aurora',
    ],
  },
  {
    id: 'flowers',
    label: 'Flowers',
    kind: 'pool',
    fallbackPrefix: 'Bloom',
    names: [
      'Clover',
      'Daisy',
      'Poppy',
      'Iris',
      'Violet',
      'Zinnia',
      'Dahlia',
      'Aster',
      'Briar',
      'Lotus',
      'Peony',
      'Marigold',
      'Jasmine',
      'Bluebell',
      'Tulip',
      'Primrose',
      'Lilac',
      'Thistle',
      'Blossom',
      'Cosmos',
    ],
  },
  {
    id: 'letter',
    label: 'Letter Prefix (A–Z)',
    kind: 'letter',
    fallbackPrefix: 'A',
  },
  {
    id: 'custom',
    label: 'Custom Prefix',
    kind: 'custom',
    fallbackPrefix: 'Kit',
  },
];

export const LITTER_ALPHABET: readonly string[] = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
];

export interface GenerateLitterThemeNamesOptions {
  themeId: string;
  customPrefix?: string;
  letter?: string;
  count: number;
  existingNames: readonly string[];
}

export interface ExistingAnimalNameRecord {
  readonly name: string;
  readonly species: string;
  readonly deletedAtIso?: string;
}

/**
 * Returns non-tombstone animal names matching `speciesName` via `isSameSpecies`.
 */
export function collectExistingSpeciesAnimalNames(
  animals: readonly ExistingAnimalNameRecord[],
  speciesName: string
): string[] {
  return animals
    .filter((animal) => !animal.deletedAtIso && isSameSpecies(animal.species, speciesName))
    .map((animal) => animal.name);
}

const MAX_GENERATED_LITTER_NAMES = 200;
const MAX_CUSTOM_PREFIX_LENGTH = 32;

function normalizeNameKey(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function sanitizeCustomLitterPrefix(value?: string): string {
  return (value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, MAX_CUSTOM_PREFIX_LENGTH)
    .trim();
}

function formatNumberedPrefix(prefix: string, num: number): string {
  const clean = prefix.trim();
  if (!clean) return `Kit ${num}`;
  return /[-_:/#']$/.test(clean) ? `${clean}${num}` : `${clean} ${num}`;
}

function normalizeLetter(letter?: string): string {
  const trimmed = (letter ?? '').trim().toUpperCase();
  if (/^[A-Z]/.test(trimmed)) return trimmed[0];
  return 'A';
}

function collectPoolMatchesForLetter(letter: string): string[] {
  const seen = new Set<string>();
  const matches: string[] = [];
  for (const theme of LITTER_NAME_THEMES) {
    if (theme.kind !== 'pool' || !theme.names) continue;
    for (const candidate of theme.names) {
      if (!candidate.toUpperCase().startsWith(letter)) continue;
      const key = normalizeNameKey(candidate);
      if (seen.has(key)) continue;
      seen.add(key);
      matches.push(candidate);
    }
  }
  return matches;
}

/**
 * Generates up to `count` unique kit names for a litter, deduplicating case-insensitively
 * against `existingNames` and within the returned batch. Always terminates cleanly using
 * numbered `<Prefix> <n>` fallback suffixes once any static pool is exhausted.
 */
export function generateLitterThemeNames(opts: GenerateLitterThemeNamesOptions): string[] {
  const targetCount = Number.isFinite(opts.count)
    ? Math.min(MAX_GENERATED_LITTER_NAMES, Math.floor(opts.count))
    : 0;
  if (targetCount <= 0) return [];

  const used = new Set<string>();
  for (const existing of opts.existingNames) {
    const key = normalizeNameKey(existing);
    if (key) used.add(key);
  }

  const theme =
    LITTER_NAME_THEMES.find((item) => item.id === opts.themeId) ?? LITTER_NAME_THEMES[0];

  let pool: readonly string[] = [];
  let fallbackPrefix = theme.fallbackPrefix;

  if (theme.kind === 'pool') {
    pool = theme.names ?? [];
  } else if (theme.kind === 'letter') {
    const letter = normalizeLetter(opts.letter);
    pool = collectPoolMatchesForLetter(letter);
    fallbackPrefix = letter;
  } else {
    const custom = sanitizeCustomLitterPrefix(opts.customPrefix);
    fallbackPrefix = custom || theme.fallbackPrefix;
    pool = [];
  }

  const results: string[] = [];
  for (const candidate of pool) {
    if (results.length >= targetCount) break;
    const trimmed = candidate.trim();
    const key = normalizeNameKey(trimmed);
    if (!key || used.has(key)) continue;
    used.add(key);
    results.push(trimmed);
  }

  // Hard cap guarantees termination even with adversarial pre-populated lists.
  const maxAttempts = used.size + targetCount + 100;
  let seq = 1;
  while (results.length < targetCount && seq <= maxAttempts) {
    const candidate = formatNumberedPrefix(fallbackPrefix, seq);
    const key = normalizeNameKey(candidate);
    seq += 1;
    if (!key || used.has(key)) continue;
    used.add(key);
    results.push(candidate);
  }

  return results;
}

/**
 * Checks whether a draft row's name is either blank or still equals the exact untouched
 * auto-generated placeholder created when opening an unsaved litter slot.
 * Callers must pass `isExistingSavedKit = true` for kits already in the herd so saved
 * animals are never treated as replaceable placeholders.
 */
export function isFillableLitterDraftName(opts: {
  currentName: string;
  defaultPlaceholderName: string;
  isExistingSavedKit: boolean;
}): boolean {
  const current = opts.currentName.trim();
  if (!current) return true;
  if (opts.isExistingSavedKit) return false;
  const placeholder = opts.defaultPlaceholderName.trim();
  return Boolean(placeholder) && current === placeholder;
}

export interface FillBlankLitterNamesResult<T extends { name: string }> {
  rows: T[];
  filledCount: number;
}

/**
 * Returns updated draft rows with only blank (or explicitly flagged fillable) slots
 * populated from the chosen theme. Typed and saved names remain untouched and are included
 * in the deduplication set.
 */
export function fillBlankLitterNames<T extends { name: string }>(opts: {
  rows: readonly T[];
  isSlotFillable: (row: T, index: number) => boolean;
  existingNames: readonly string[];
  themeId: string;
  customPrefix?: string;
  letter?: string;
}): FillBlankLitterNamesResult<T> {
  const fillableIndices: number[] = [];
  const reservedNames: string[] = [...opts.existingNames];

  opts.rows.forEach((row, index) => {
    if (opts.isSlotFillable(row, index)) {
      fillableIndices.push(index);
    } else if (row.name.trim()) {
      reservedNames.push(row.name);
    }
  });

  if (fillableIndices.length === 0) {
    return { rows: [...opts.rows], filledCount: 0 };
  }

  const generated = generateLitterThemeNames({
    themeId: opts.themeId,
    customPrefix: opts.customPrefix,
    letter: opts.letter,
    count: fillableIndices.length,
    existingNames: reservedNames,
  });

  const nameByIndex = new Map<number, string>();
  fillableIndices.forEach((rowIndex, genIdx) => {
    const nextName = generated[genIdx];
    if (nextName) nameByIndex.set(rowIndex, nextName);
  });

  const nextRows = opts.rows.map((row, index) => {
    const nextName = nameByIndex.get(index);
    return nextName ? { ...row, name: nextName } : row;
  });

  return { rows: nextRows, filledCount: nameByIndex.size };
}
