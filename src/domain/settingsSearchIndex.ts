/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The keyword index behind the Search settings box, so typing everyday words
 * (like "backup", "photo", "unit") or rescue terms (like "error log", "developer") opens the right
 * settings sections immediately.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure settings search index (`src/domain/settingsSearchIndex.ts`, zero DOM/React imports).
 * Performs case- and diacritic-insensitive matching, ranking title matches ahead of keyword matches
 * while preserving the default section order on blank queries and within each rank tier.
 */

/** Logical settings section identifiers indexed by the live Settings search box. */
export type SettingsSectionId =
  | 'identity'
  | 'species'
  | 'storage'
  | 'appearance'
  | 'calendar'
  | 'backup';

/** Search index entry mapping one Settings section to its visible title and search keywords. */
export interface SettingsSearchEntry {
  sectionId: SettingsSectionId;
  title: string;
  keywords: readonly string[];
}

/** Ordered list of all Settings sections and their everyday + troubleshooting search keywords. */
export const SETTINGS_SEARCH_INDEX: readonly SettingsSearchEntry[] = [
  {
    sectionId: 'identity',
    title: 'Farm & Breeder Identity',
    keywords: [
      'farm name',
      'farm',
      'rabbitry',
      'prefix',
      'owner',
      'breeder',
      'logo',
      'contact',
      'email',
      'phone',
      'address',
      'website',
      'privacy',
      'showcase',
      'signature',
    ],
  },
  {
    sectionId: 'species',
    title: 'Species & Pedigree Standards',
    keywords: [
      'species',
      'rabbit',
      'goat',
      'breed',
      'arba',
      'standard',
      'weight',
      'unit',
      'lb',
      'oz',
      'kg',
      'grams',
      'ear',
      'tattoo',
      'gestation',
      'weaning',
      'milestone',
      'nestbox',
      'variety',
      'currency',
      'generations',
      'custom species',
      'custom field',
      'custom fields',
    ],
  },
  {
    sectionId: 'storage',
    title: 'Device Storage, Photos & Memory',
    keywords: [
      'storage',
      'memory',
      'photo',
      'image',
      'size',
      'compress',
      'opfs',
      'indexeddb',
      'database',
      'clear',
      'reset',
      'factory reset',
      'wipe',
      'sample',
      'cache',
      'quota',
      'diagnostic',
      'error log',
      'rescue',
      'developer',
      'admin',
      'troubleshoot',
    ],
  },
  {
    sectionId: 'appearance',
    title: 'Appearance & Custom Color Studio',
    keywords: [
      'color',
      'colour',
      'theme',
      'dark',
      'light',
      'sunlight',
      'barn sunlight',
      'contrast',
      'high contrast',
      'outdoor',
      'font',
      'text',
      'text size',
      'scale',
      'motion',
      'animation',
      'calm',
      'look',
      'palette',
      'accessibility',
    ],
  },
  {
    sectionId: 'calendar',
    title: 'Calendar Integration & Task Alarms',
    keywords: [
      'calendar',
      'ics',
      'reminder',
      'alarm',
      'notification',
      'quiet',
      'quiet hours',
      'morning digest',
      'digest',
      'schedule',
      'due',
      'sync',
      'export',
      'time',
      'google',
    ],
  },
  {
    sectionId: 'backup',
    title: 'Backup, Install & Shortcuts',
    keywords: [
      'backup',
      'restore',
      'vault',
      'export',
      'import',
      'usb',
      'sd',
      'cold store',
      'zip',
      'file',
      'json',
      'csv',
      'shortcut',
      'keyboard',
      'install',
      'pwa',
      'offline',
      'rescue',
      'android',
      'apk',
    ],
  },
];

const TROUBLESHOOTING_TOOL_KEYWORDS: readonly string[] = [
  'developer',
  'admin',
  'diagnostic',
  'error log',
  'rescue',
  'troubleshoot',
  'troubleshooting',
  'factory reset',
  'reset',
  'wipe',
  'help guide',
  'about',
  'judge notebook',
  'health library',
];

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-_/.,!?;:'"()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface PreparedSettingsSearchEntry {
  readonly sectionId: SettingsSectionId;
  readonly normalizedTitle: string;
  readonly normalizedKeywords: readonly string[];
  readonly allHaystacks: readonly string[];
}

const PREPARED_SETTINGS_INDEX: readonly PreparedSettingsSearchEntry[] = SETTINGS_SEARCH_INDEX.map(
  (entry) => {
    const normalizedTitle = normalizeSearchText(entry.title);
    const normalizedKeywords = entry.keywords.map(normalizeSearchText);
    return {
      sectionId: entry.sectionId,
      normalizedTitle,
      normalizedKeywords,
      allHaystacks: [normalizedTitle, ...normalizedKeywords],
    };
  }
);

const NORMALIZED_TROUBLESHOOTING_KEYWORDS: readonly string[] =
  TROUBLESHOOTING_TOOL_KEYWORDS.map(normalizeSearchText);

function tokensMatchHaystacks(tokens: readonly string[], haystacks: readonly string[]): boolean {
  return tokens.every((token) => haystacks.some((h) => h.includes(token)));
}

/**
 * Matches Settings section IDs against a free-text query.
 * - Blank query returns all available section IDs in default order.
 * - Case-, diacritic-, and separator-insensitive substring matching.
 * - Title matches rank ahead of keyword-only matches.
 */
export function matchSettingsSections(
  query: string,
  availableSectionIds?: readonly SettingsSectionId[]
): SettingsSectionId[] {
  const allowed = availableSectionIds ? new Set(availableSectionIds) : null;
  const entries = allowed
    ? PREPARED_SETTINGS_INDEX.filter((entry) => allowed.has(entry.sectionId))
    : PREPARED_SETTINGS_INDEX;

  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) {
    return entries.map((entry) => entry.sectionId);
  }

  const tokens = normalizedQuery.split(' ').filter(Boolean);
  const titleMatches: SettingsSectionId[] = [];
  const keywordMatches: SettingsSectionId[] = [];

  for (const entry of entries) {
    if (
      entry.normalizedTitle.includes(normalizedQuery) ||
      (tokens.length > 1 && tokensMatchHaystacks(tokens, [entry.normalizedTitle]))
    ) {
      titleMatches.push(entry.sectionId);
      continue;
    }

    const matchesKeywordPhrase = entry.normalizedKeywords.some((kw) =>
      kw.includes(normalizedQuery)
    );
    const matchesAllTokens =
      tokens.length > 1 && tokensMatchHaystacks(tokens, entry.allHaystacks);

    if (matchesKeywordPhrase || matchesAllTokens) {
      keywordMatches.push(entry.sectionId);
    }
  }

  return [...titleMatches, ...keywordMatches];
}

/**
 * True when a non-blank query targets the Troubleshooting / Developer / Rescue / Quick Launcher
 * tools panel (`top_overview`) or Factory Reset panel.
 */
export function matchesSettingsTroubleshootingTools(query: string): boolean {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return false;
  const tokens = normalizedQuery.split(' ').filter(Boolean);
  return (
    NORMALIZED_TROUBLESHOOTING_KEYWORDS.some((kw) => kw.includes(normalizedQuery)) ||
    (tokens.length > 1 && tokensMatchHaystacks(tokens, NORMALIZED_TROUBLESHOOTING_KEYWORDS))
  );
}
