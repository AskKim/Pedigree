/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { describe, expect, it } from 'vitest';
import {
  ALL_GLOSSARY_TERM_IDS,
  getGlossaryEntry,
  type GlossaryTermId,
} from '../plainEnglishGlossary';

const EXPECTED_IDS: readonly GlossaryTermId[] = [
  'coi',
  'linebreeding',
  'outcross',
  'locus',
  'allele',
  'bcs',
  'adg',
  'dress-out',
];

describe('plainEnglishGlossary', () => {
  it('defines all 8 required GlossaryTermId entries', () => {
    expect([...ALL_GLOSSARY_TERM_IDS]).toEqual(EXPECTED_IDS);
    for (const id of ALL_GLOSSARY_TERM_IDS) {
      const entry = getGlossaryEntry(id);
      expect(entry.id).toBe(id);
      expect(entry.label.trim().length).toBeGreaterThan(0);
      expect(entry.shortTitle.trim().length).toBeGreaterThan(0);
      expect(entry.explanation.trim().length).toBeGreaterThan(0);
      expect(entry.example.trim().length).toBeGreaterThan(0);
    }
  });

  it('keeps all fields strictly plain text with no HTML tags', () => {
    const htmlTagPattern = /<[^>]+>/;
    for (const id of ALL_GLOSSARY_TERM_IDS) {
      const entry = getGlossaryEntry(id);
      expect(entry.label).not.toMatch(htmlTagPattern);
      expect(entry.shortTitle).not.toMatch(htmlTagPattern);
      expect(entry.explanation).not.toMatch(htmlTagPattern);
      expect(entry.example).not.toMatch(htmlTagPattern);
    }
  });

  it('keeps explanations concise (<= 2 sentences)', () => {
    for (const id of ALL_GLOSSARY_TERM_IDS) {
      const entry = getGlossaryEntry(id);
      const sentenceCount = entry.explanation
        .split(/[.!?]+/)
        .map((s) => s.trim())
        .filter(Boolean).length;
      expect(sentenceCount).toBeLessThanOrEqual(2);
    }
  });
});
