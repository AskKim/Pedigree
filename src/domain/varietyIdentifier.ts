/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Pure deterministic matcher for the 3-step guided variety identifier.
 * Zero DOM/React imports. Scores only against caller-supplied species presets
 * so unsupported/custom species always yield `[]` and rabbit rules never leak.
 */

export type KitBaseShade =
  | 'dark-black'
  | 'chocolate-brown'
  | 'blue-gray'
  | 'lilac'
  | 'red-orange-fawn'
  | 'cream-frost'
  | 'white-light'
  | 'unsure';

export type KitPattern =
  | 'solid'
  | 'broken-spotted'
  | 'shaded-pointed'
  | 'agouti-ringed'
  | 'tan-otter-marten'
  | 'unsure';

export type KitDetail =
  | 'dark-eyes'
  | 'ruby-blue-eyes'
  | 'light-belly-eyecircles'
  | 'dark-ears-nose'
  | 'unsure';

export interface VarietyIdentifierAnswers {
  baseShade: KitBaseShade;
  pattern: KitPattern;
  detail: KitDetail;
}

export interface VarietySuggestion {
  variety: string;
  matchScore: number;
  note: string;
  genotypeHint?: string;
}

export interface VarietyPresetInput {
  variety: string;
  conservativeGenotype?: string;
}

const MAX_SUGGESTIONS = 8;
const ALL_UNSURE_NOTE = 'Pick any step above to narrow matches.';
const GENOTYPE_HINT_NOTE = 'Typical starting code — may carry hidden recessives';

const BASE_SHADE_KEYWORDS: Record<Exclude<KitBaseShade, 'unsure'>, readonly string[]> = {
  'dark-black': ['black', 'seal', 'sable', 'angus', 'velvet'],
  'chocolate-brown': ['chocolate', 'moorit', 'chestnut', 'brown', 'sable'],
  'blue-gray': ['blue', 'grey', 'gray', 'chinchilla', 'violet', 'roan', 'silver'],
  'lilac': ['lilac', 'violet', 'dove'],
  'red-orange-fawn': ['red', 'fawn', 'gold', 'orange', 'duroc', 'yellow', 'tortoise', 'harlequin', 'hereford'],
  'cream-frost': ['cream', 'frost', 'fawn', 'silver', 'whiteface'],
  'white-light': ['white', 'rew', 'bew', 'albino', 'californian', 'himalayan', 'yorkshire', 'wilson', 'blaze'],
};

const PATTERN_KEYWORDS: Record<Exclude<KitPattern, 'unsure'>, readonly string[]> = {
  solid: ['solid', 'self', 'true black', 'black', 'blue', 'chocolate', 'red', 'white', 'fawn', 'rew', 'bew', 'albino', 'angus', 'duroc', 'yorkshire', 'wool', 'violet', 'grey', 'gray', 'lilac', 'cream', 'silver'],
  'broken-spotted': ['broken', 'dutch', 'harlequin', 'merle', 'dalmatian', 'roan', 'belted', 'panda', 'blaze', 'whiteface', 'wilson', 'tortoise'],
  'shaded-pointed': ['sable', 'siamese', 'seal point', 'californian', 'himalayan', 'point'],
  'agouti-ringed': ['agouti', 'chestnut', 'chinchilla', 'tabby', 'swiss', 'oberhasli', 'chamoisee', 'badgerface'],
  'tan-otter-marten': ['otter', 'marten', 'tan', 'badgerface', 'blaze'],
};

const DETAIL_KEYWORDS: Record<Exclude<KitDetail, 'unsure'>, readonly string[]> = {
  'dark-eyes': [],
  'ruby-blue-eyes': ['ruby-eyed', 'rew', 'blue-eyed', 'bew', 'albino', 'californian', 'himalayan', 'white'],
  'light-belly-eyecircles': ['otter', 'marten', 'tan', 'chestnut', 'chinchilla', 'agouti', 'dutch', 'whiteface', 'badgerface', 'swiss'],
  'dark-ears-nose': ['californian', 'himalayan', 'sable', 'siamese', 'seal point', 'point', 'panda', 'badgerface'],
};

const LIGHT_EYE_KEYWORDS = ['ruby-eyed', 'rew', 'blue-eyed', 'bew', 'albino'];
const EXCLUDE_FROM_SOLID = ['broken', 'dutch', 'harlequin', 'merle', 'dalmatian', 'roan', 'belted', 'panda', 'blaze', 'otter', 'marten', 'tan', 'tabby', 'agouti', 'californian', 'himalayan', 'sable', 'siamese', 'point', 'badgerface', 'chinchilla', 'chestnut', 'tortoise'];

const KEYWORD_REGEX_CACHE = new Map<string, RegExp>();

function matchesKeyword(haystack: string, keyword: string): boolean {
  let re = KEYWORD_REGEX_CACHE.get(keyword);
  if (!re) {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    re = new RegExp(`\\b${escaped}\\b`, 'i');
    KEYWORD_REGEX_CACHE.set(keyword, re);
  }
  return re.test(haystack);
}

function hasAnyKeyword(haystack: string, keywords: readonly string[]): boolean {
  for (const kw of keywords) {
    if (matchesKeyword(haystack, kw)) return true;
  }
  return false;
}

function scorePreset(nameLower: string, answers: VarietyIdentifierAnswers): number {
  let score = 0;

  if (answers.baseShade !== 'unsure') {
    if (hasAnyKeyword(nameLower, BASE_SHADE_KEYWORDS[answers.baseShade])) {
      score += 3;
    }
  }

  if (answers.pattern !== 'unsure') {
    if (answers.pattern === 'solid') {
      const hasExplicitSolid = matchesKeyword(nameLower, 'solid') || matchesKeyword(nameLower, 'self');
      const isPatterned = hasAnyKeyword(nameLower, EXCLUDE_FROM_SOLID);
      if (hasExplicitSolid) {
        score += 3;
      } else if (!isPatterned && hasAnyKeyword(nameLower, PATTERN_KEYWORDS.solid)) {
        score += 2;
      }
    } else if (hasAnyKeyword(nameLower, PATTERN_KEYWORDS[answers.pattern])) {
      score += 3;
    }
  }

  if (answers.detail !== 'unsure') {
    if (answers.detail === 'dark-eyes') {
      if (!hasAnyKeyword(nameLower, LIGHT_EYE_KEYWORDS)) {
        score += 1;
      }
    } else if (hasAnyKeyword(nameLower, DETAIL_KEYWORDS[answers.detail])) {
      score += 2;
    }
  }

  return score;
}

export function suggestMatchingVarieties(
  answers: VarietyIdentifierAnswers,
  availablePresets?: ReadonlyArray<VarietyPresetInput>
): VarietySuggestion[] {
  if (!availablePresets || availablePresets.length === 0) {
    return [];
  }

  const allUnsure =
    answers.baseShade === 'unsure' &&
    answers.pattern === 'unsure' &&
    answers.detail === 'unsure';

  if (allUnsure) {
    return availablePresets.slice(0, MAX_SUGGESTIONS).map((preset) => {
      const hint = preset.conservativeGenotype?.trim();
      return {
        variety: preset.variety,
        matchScore: 0,
        note: hint ? `${ALL_UNSURE_NOTE} ${GENOTYPE_HINT_NOTE}.` : ALL_UNSURE_NOTE,
        ...(hint ? { genotypeHint: hint } : {}),
      };
    });
  }

  const scored: VarietySuggestion[] = [];
  for (const preset of availablePresets) {
    const score = scorePreset(preset.variety.toLowerCase(), answers);
    if (score === 0) continue;
    const hint = preset.conservativeGenotype?.trim();
    scored.push({
      variety: preset.variety,
      matchScore: score,
      note: hint ? GENOTYPE_HINT_NOTE : 'Possible match based on your selections',
      ...(hint ? { genotypeHint: hint } : {}),
    });
  }

  scored.sort((a, b) => {
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
    return a.variety.localeCompare(b.variety, undefined, { sensitivity: 'base' });
  });

  return scored.slice(0, MAX_SUGGESTIONS);
}
