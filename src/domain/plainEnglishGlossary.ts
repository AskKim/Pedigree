/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Plain-English explanations and short farm examples for technical breeding,
 * pedigree, and barn measurement terms, available completely offline.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure dictionary for WO-24 (`src/domain/plainEnglishGlossary.ts`). Zero DOM or React imports.
 * Every entry contains plain text only (no HTML tags), with a concise explanation (<= 2 short
 * sentences) and one short farm example.
 */

export type GlossaryTermId =
  | 'coi'
  | 'linebreeding'
  | 'outcross'
  | 'locus'
  | 'allele'
  | 'bcs'
  | 'adg'
  | 'dress-out';

export interface GlossaryEntry {
  id: GlossaryTermId;
  label: string;
  shortTitle: string;
  explanation: string;
  example: string;
}

export const ALL_GLOSSARY_TERM_IDS: readonly GlossaryTermId[] = [
  'coi',
  'linebreeding',
  'outcross',
  'locus',
  'allele',
  'bcs',
  'adg',
  'dress-out',
];

const GLOSSARY_ENTRIES: Record<GlossaryTermId, GlossaryEntry> = {
  coi: {
    id: 'coi',
    label: 'COI',
    shortTitle: 'Inbreeding (COI)',
    explanation:
      'Coefficient of Inbreeding measures how closely related an animal’s parents are. Higher percentages mean more shared ancestors and a greater chance of hidden traits showing up.',
    example: 'A 0.00% COI means no shared ancestors in the recorded pedigree.',
  },
  linebreeding: {
    id: 'linebreeding',
    label: 'Linebreeding',
    shortTitle: 'Linebreeding',
    explanation:
      'Pairing animals that share a standout ancestor a few generations back to keep desirable traits consistent. It is milder than close inbreeding, though you should still watch COI and health.',
    example: 'Breeding two cousins that both trace back to the same grand champion buck.',
  },
  outcross: {
    id: 'outcross',
    label: 'Outcross',
    shortTitle: 'Outcross',
    explanation:
      'Pairing two unrelated animals with no shared ancestors in the recorded pedigree. Breeders use outcrosses to bring in fresh genetics and improve vigor.',
    example: 'Crossing a homegrown doe with a buck purchased from an unrelated herd.',
  },
  locus: {
    id: 'locus',
    label: 'Locus',
    shortTitle: 'Locus (Gene Spot)',
    explanation:
      'A locus is the specific spot on DNA where a single trait gene lives. Each animal carries two copies of the gene at that spot, one from each parent.',
    example: 'The A locus controls whether a rabbit shows an agouti, tan, or self pattern.',
  },
  allele: {
    id: 'allele',
    label: 'Allele',
    shortTitle: 'Allele (Gene Version)',
    explanation:
      'An allele is one version of a gene at a given locus. Different allele pairs decide which coat color or trait actually shows up.',
    example: 'At the B locus, B gives black pigment while b gives chocolate pigment.',
  },
  bcs: {
    id: 'bcs',
    label: 'BCS',
    shortTitle: 'Body Condition Score (BCS)',
    explanation:
      'A hands-on score that rates how thin or fleshy an animal feels over its ribs, spine, and hips. Scoring regularly helps you spot feed or health issues early.',
    example: 'A doe that feels smoothly covered with no sharp bones scores right in the middle.',
  },
  adg: {
    id: 'adg',
    label: 'ADG',
    shortTitle: 'Average Daily Gain (ADG)',
    explanation:
      'The average amount of weight a growing animal puts on per day between two weigh-ins. Higher ADG helps compare how efficiently litters or feeders grow.',
    example: 'Gaining 1.4 lb over 14 days works out to 0.10 lb ADG.',
  },
  'dress-out': {
    id: 'dress-out',
    label: 'Dress-Out %',
    shortTitle: 'Dress-Out Percentage',
    explanation:
      'The share of an animal’s live weight left as usable carcass weight after processing. It is calculated by dividing carcass weight by live weight.',
    example: 'A 5.0 lb live animal that yields a 2.8 lb carcass has a 56% dress-out.',
  },
};

export function getGlossaryEntry(id: GlossaryTermId): GlossaryEntry {
  return GLOSSARY_ENTRIES[id];
}
