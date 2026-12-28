import { describe, expect, it } from 'vitest';
import { getSpeciesVarietyPresets } from '../geneticsEngine';
import { suggestMatchingVarieties } from '../varietyIdentifier';

describe('varietyIdentifier (WO-53)', () => {
  const rabbitPresets = getSpeciesVarietyPresets('Rabbit');

  it('returns [] for unsupported/custom species with empty presets', () => {
    expect(
      suggestMatchingVarieties(
        { baseShade: 'dark-black', pattern: 'solid', detail: 'dark-eyes' },
        []
      )
    ).toEqual([]);
    expect(
      suggestMatchingVarieties({ baseShade: 'unsure', pattern: 'unsure', detail: 'unsure' })
    ).toEqual([]);
  });

  it('returns up to 8 presets gracefully when all 3 steps are unsure', () => {
    const suggestions = suggestMatchingVarieties(
      { baseShade: 'unsure', pattern: 'unsure', detail: 'unsure' },
      rabbitPresets
    );
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions.length).toBeLessThanOrEqual(8);
    expect(suggestions[0].note).toContain('Pick any step above to narrow matches.');
  });

  it('matches real rabbit presets accurately including partial unsure answers', () => {
    const darkSolid = suggestMatchingVarieties(
      { baseShade: 'dark-black', pattern: 'solid', detail: 'unsure' },
      rabbitPresets
    );
    expect(darkSolid[0]?.variety).toBe('Black');

    const rubyWhite = suggestMatchingVarieties(
      { baseShade: 'white-light', pattern: 'unsure', detail: 'ruby-blue-eyes' },
      rabbitPresets
    );
    expect(rubyWhite.some((s) => s.variety.includes('Ruby-Eyed White'))).toBe(true);

    const otter = suggestMatchingVarieties(
      { baseShade: 'dark-black', pattern: 'tan-otter-marten', detail: 'light-belly-eyecircles' },
      rabbitPresets
    );
    expect(otter[0]?.variety).toBe('Black Otter');

    const pointed = suggestMatchingVarieties(
      { baseShade: 'white-light', pattern: 'shaded-pointed', detail: 'dark-ears-nose' },
      rabbitPresets
    );
    expect(pointed[0]?.variety).toBe('Californian / Himalayan');
  });

  it('includes genotypeHint only when conservativeGenotype is non-empty and caps at 8', () => {
    const custom = Array.from({ length: 12 }, (_, i) => ({
      variety: `Black Variant ${String(i).padStart(2, '0')}`,
      conservativeGenotype: i === 0 ? 'aa B_ C_ D_ E_' : '   ',
    }));
    const results = suggestMatchingVarieties(
      { baseShade: 'dark-black', pattern: 'solid', detail: 'unsure' },
      custom
    );
    expect(results).toHaveLength(8);
    expect(results[0].genotypeHint).toBe('aa B_ C_ D_ E_');
    expect(results[1].genotypeHint).toBeUndefined();
  });

  it('uses deterministic tie-breaking by score desc then variety name', () => {
    const results = suggestMatchingVarieties(
      { baseShade: 'blue-gray', pattern: 'unsure', detail: 'unsure' },
      [
        { variety: 'Blue Z' },
        { variety: 'Blue A' },
      ]
    );
    expect(results.map((r) => r.variety)).toEqual(['Blue A', 'Blue Z']);
  });

  it('uses word boundaries so "tan" does not match "Standard Grey" and solid matches grey', () => {
    const chinchillaPresets = getSpeciesVarietyPresets('Chinchilla');
    const tanMatches = suggestMatchingVarieties(
      { baseShade: 'unsure', pattern: 'tan-otter-marten', detail: 'unsure' },
      chinchillaPresets
    );
    expect(tanMatches.some((r) => r.variety === 'Standard Grey')).toBe(false);

    const solidGrey = suggestMatchingVarieties(
      { baseShade: 'blue-gray', pattern: 'solid', detail: 'unsure' },
      chinchillaPresets
    );
    const standardGreyMatch = solidGrey.find((r) => r.variety === 'Standard Grey');
    expect(standardGreyMatch?.matchScore).toBe(5);
  });
});
