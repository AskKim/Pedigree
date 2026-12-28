/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The animal editor's genetics block — the species genotype (locus builder when
 * the species has one), the rufus intensity reading, and the hidden-trait carrier disclosures with
 * their clearance proofs.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Presentational: every value, setter and handler is the modal's own and arrives as a prop, so the
 * markup is the block moved verbatim out of `AnimalEditorModal` (IMP-525).
 */

import React, { Dispatch, SetStateAction, useState } from 'react';
import { HelpCircle } from 'lucide-react';
import {
  extractHomozygousCoatClearances,
  reconcileCarrierTraitLists,
} from '../../domain/carrierGenetics';
import {
  buildPresetGenotypeWithConfirmations,
  getGeneticsSpecForSpecies,
  parseGenotypeStringWithUnmatchedTokens,
  setLocusInGenotypeString,
  VarietyPresetDefinition,
} from '../../domain/geneticsEngine';
import {
  BiologicalSex,
  CLEARED_CARRIER_PROOF_LABELS,
  ClearedCarrierProofType,
  ClearedCarrierRecord,
  normalizeRufusLevel,
  RUFUS_LEVEL_OPTIONS,
  RufusLevel,
  SpeciesProfile,
} from '../../domain/models';
import { isAppRouteEnabled } from '@app/ModuleHider';
import { CarrierTraitCombobox } from '../CarrierTraitCombobox';
import { ColorGeneticsNotice } from '../ColorGeneticsNotice';
import { VarietyIdentifierModal } from '../common/VarietyIdentifierModal';
import { CARD_BODY_CLASS, CHECKBOX_CLASS, FIELD_HINT_BLOCK_CLASS, FIELD_INPUT_CLASS, FIELD_LABEL_CLASS, INK_SEMIBOLD_CLASS, MONO_INPUT_SMALL_CLASS, MUTED_TEXT_11_CLASS, MUTED_TEXT_XS_MEDIUM_CLASS, ROW_BETWEEN_CLASS, ROW_CLASS, SECTION_DIVIDER_CLASS, TEXT_INK_CLASS } from './animalEditorClasses';

export interface AnimalEditorGeneticsSectionProps {
  speciesProfile: SpeciesProfile;
  baseId: string;
  sex: BiologicalSex;
  speciesGeneticsSpec: ReturnType<typeof getGeneticsSpecForSpecies>;
  speciesVarietyPresets: VarietyPresetDefinition[];
  parsedLocusPairsByCode: Map<string, { allele1: string; allele2: string }>;
  genotypeRaw: string;
  setGenotypeRaw: Dispatch<SetStateAction<string>>;
  setVariety?: Dispatch<SetStateAction<string>>;
  showLocusBuilder: boolean;
  setShowLocusBuilder: Dispatch<SetStateAction<boolean>>;
  rufusLevel: RufusLevel;
  setRufusLevel: Dispatch<SetStateAction<RufusLevel>>;
  stagedPreset: VarietyPresetDefinition | null;
  setStagedPreset: Dispatch<SetStateAction<VarietyPresetDefinition | null>>;
  stagedPresetChecks: Record<string, boolean>;
  setStagedPresetChecks: Dispatch<SetStateAction<Record<string, boolean>>>;
  handleSelectVarietyPreset: (varietyName: string) => void;
  applyAnimalEditorPreset: () => void;
  carrierTraitSuggestions: string[];
  suspectedCarrierOf: string[];
  setSuspectedCarrierOf: Dispatch<SetStateAction<string[]>>;
  confirmedCarrierOf: string[];
  setConfirmedCarrierOf: Dispatch<SetStateAction<string[]>>;
  clearedCarrierOf: ClearedCarrierRecord[];
  setClearedCarrierOf: Dispatch<SetStateAction<ClearedCarrierRecord[]>>;
  handleClearedTraitsChange: (nextTraits: string[]) => void;
  updateClearedProof: (
    trait: string,
    patch: Partial<Pick<ClearedCarrierRecord, 'proofType' | 'testBreedingCount'>>
  ) => void;
  liveHomozygousClearances: ReturnType<typeof extractHomozygousCoatClearances>;
}

export const AnimalEditorGeneticsSection: React.FC<AnimalEditorGeneticsSectionProps> = ({
  speciesProfile,
  baseId,
  sex,
  speciesGeneticsSpec,
  speciesVarietyPresets,
  parsedLocusPairsByCode,
  genotypeRaw,
  setGenotypeRaw,
  setVariety,
  showLocusBuilder,
  setShowLocusBuilder,
  rufusLevel,
  setRufusLevel,
  stagedPreset,
  setStagedPreset,
  stagedPresetChecks,
  setStagedPresetChecks,
  handleSelectVarietyPreset,
  applyAnimalEditorPreset,
  carrierTraitSuggestions,
  suspectedCarrierOf,
  setSuspectedCarrierOf,
  confirmedCarrierOf,
  setConfirmedCarrierOf,
  clearedCarrierOf,
  setClearedCarrierOf,
  handleClearedTraitsChange,
  updateClearedProof,
  liveHomozygousClearances,
}) => {
  const [varietyHelperOpen, setVarietyHelperOpen] = useState(false);
  const geneticsEnabled = isAppRouteEnabled('genetics');

  return (
<div className={SECTION_DIVIDER_CLASS}>
  <div className={ROW_BETWEEN_CLASS}>
    <div className={ROW_CLASS}>
      <label
        htmlFor={`${baseId}-genotype`}
        className={MUTED_TEXT_XS_MEDIUM_CLASS}
      >
        {speciesGeneticsSpec
          ? `${speciesProfile.name} Coat Color Genotype Loci (${speciesGeneticsSpec.loci.map((l) => l.locus).join(', ')})`
          : `${speciesProfile.name} Color / DNA Genotype Notes`}
      </label>
      <ColorGeneticsNotice compact />
    </div>
    {speciesVarietyPresets.length > 0 && (
      <div className="flex flex-wrap items-center gap-2">
        {geneticsEnabled && setVariety && (
          <button
            type="button"
            onClick={() => setVarietyHelperOpen(true)}
            className="min-h-11 px-2.5 py-1.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] text-xs font-medium text-[var(--workspace-ink)] inline-flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
          >
            <HelpCircle className="w-3.5 h-3.5 text-[var(--workspace-sage)]" aria-hidden="true" />
            Help identify color
          </button>
        )}
        <select
          aria-label={`Apply ${speciesProfile.name} variety genotype preset`}
          value=""
          onChange={(e) => handleSelectVarietyPreset(e.target.value)}
          className="min-h-11 px-2.5 py-1 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs"
        >
          <option value="">
            Conservative baseline from {speciesProfile.name} variety...
          </option>
          {speciesVarietyPresets.map((preset) => (
            <option key={preset.variety} value={preset.variety}>
              {preset.variety} ({preset.conservativeGenotype})
            </option>
          ))}
        </select>
      </div>
    )}
  </div>

  {geneticsEnabled && speciesVarietyPresets.length > 0 && setVariety && (
    <VarietyIdentifierModal
      open={varietyHelperOpen}
      onClose={() => setVarietyHelperOpen(false)}
      speciesName={speciesProfile.name}
      varietyPresets={speciesVarietyPresets}
      onSelectVariety={(variety) => setVariety(variety)}
    />
  )}

  {stagedPreset && (
    <div className="p-3.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-sage)] space-y-2.5 text-xs">
      <div className={ROW_BETWEEN_CLASS}>
        <div>
          <div className={INK_SEMIBOLD_CLASS}>
            Verify Optional Modifiers for &ldquo;{stagedPreset.variety}&rdquo;
          </div>
          <div className={MUTED_TEXT_11_CLASS}>
            Conservative baseline:{' '}
            <code className="font-mono text-[var(--workspace-ink)]">
              {buildPresetGenotypeWithConfirmations(
                stagedPreset,
                Object.entries(stagedPresetChecks)
                  .filter(([, v]) => v)
                  .map(([k]) => k),
                speciesProfile.name
              )}
            </code>
          </div>
        </div>
      </div>
      {(stagedPreset.optionalConfirmations || []).map((opt) => (
        <label
          key={opt.locus}
          className="flex items-start gap-2.5 p-2 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] cursor-pointer"
        >
          <input
            type="checkbox"
            checked={Boolean(stagedPresetChecks[opt.locus])}
            onChange={(e) =>
              setStagedPresetChecks((prev) => ({
                ...prev,
                [opt.locus]: e.target.checked,
              }))
            }
            className={CHECKBOX_CLASS}
          />
          <span>
            <strong className={TEXT_INK_CLASS}>{opt.label}</strong>
            <span className={FIELD_HINT_BLOCK_CLASS}>
              {opt.explanation}
            </span>
          </span>
        </label>
      ))}
      {stagedPreset.note && (
        <p className={MUTED_TEXT_11_CLASS}>{stagedPreset.note}</p>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={() => {
            setStagedPreset(null);
            setStagedPresetChecks({});
          }}
          className="min-h-[34px] px-3 py-1 rounded-lg border border-[var(--workspace-border)] text-xs"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={applyAnimalEditorPreset}
          className="min-h-[34px] px-3.5 py-1 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold"
        >
          Apply Preset
        </button>
      </div>
    </div>
  )}

  <div className="flex flex-col sm:flex-row gap-2">
    <input
      id={`${baseId}-genotype`}
      type="text"
      placeholder={
        speciesGeneticsSpec
          ? `e.g. ${speciesVarietyPresets[0]?.conservativeGenotype || speciesGeneticsSpec.loci.map(() => '__').join(' ')}`
          : 'Custom species plain-text genotype or DNA notes (stored verbatim)'
      }
      value={genotypeRaw}
      onChange={(e) => setGenotypeRaw(e.target.value)}
      className="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-sm font-mono"
    />
    {speciesGeneticsSpec && (
      <button
        type="button"
        onClick={() => setShowLocusBuilder((v) => !v)}
        aria-expanded={showLocusBuilder}
        className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] text-xs font-medium whitespace-nowrap shrink-0"
      >
        {showLocusBuilder
          ? 'Hide Locus Builder'
          : `Locus Builder (${speciesGeneticsSpec.loci.length} Loci)`}
      </button>
    )}
  </div>

  {speciesGeneticsSpec &&
    (() => {
      const { unmatchedTokens } = parseGenotypeStringWithUnmatchedTokens(
        genotypeRaw,
        speciesProfile.name
      );
      if (unmatchedTokens.length === 0) return null;
      return (
        <p
          role="status"
          className="text-[11px] leading-snug px-2.5 py-1.5 rounded-lg bg-[var(--workspace-terracotta-tint)] border border-[var(--workspace-terracotta)] text-[var(--workspace-ink)]"
        >
          Not matched to a {speciesProfile.name} locus:{' '}
          <code className="font-mono">{unmatchedTokens.join(', ')}</code> — kept in the
          genotype text, ignored by the genetics engine. Check the spelling, or set it in the
          Locus Builder.
        </p>
      );
    })()}

  {speciesGeneticsSpec && showLocusBuilder && (
    <div className={CARD_BODY_CLASS}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className={INK_SEMIBOLD_CLASS}>
          {speciesProfile.name} Locus Allele Builder
        </span>
        {genotypeRaw.trim() && (
          <button
            type="button"
            onClick={() => setGenotypeRaw('')}
            className="text-[11px] text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)] underline"
          >
            Clear all loci
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {speciesGeneticsSpec.loci.map((locusDef) => {
          const pair = parsedLocusPairsByCode.get(locusDef.locus);
          const isXLinkedMale =
            locusDef.inheritanceMode === 'x_linked' && sex === 'Male';
          const a1 = pair?.allele1 || '_';
          const a2 = isXLinkedMale ? 'Y' : pair?.allele2 || '_';
          const modeNote =
            locusDef.inheritanceMode === 'x_linked'
              ? 'X-linked'
              : locusDef.inheritanceMode === 'codominant'
              ? 'Codominant'
              : locusDef.inheritanceMode === 'incomplete_dominant'
              ? 'Incomplete dom.'
              : '';

          // Both allele selects list the same options from the same locus, so one renderer keeps the
          // two lists from drifting apart. It reads `locusDef` only.
          const renderGeneticsAlleleOptions = () => (
            <>
              <option value="_">_ (Unverified)</option>
              {locusDef.alleles.map((al) => (
                <option key={al} value={al}>
                  {al}
                </option>
              ))}
            </>
          );

          return (
            <div
              key={locusDef.locus}
              className="p-2.5 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] space-y-1.5"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-semibold text-[var(--workspace-ink)] truncate">
                  <span className="font-mono">{locusDef.locus}</span> · {locusDef.name}
                </span>
                {modeNote && (
                  <span className="text-[10px] text-[var(--workspace-muted)] shrink-0">
                    {modeNote}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  aria-label={`${locusDef.name} allele 1`}
                  value={a1}
                  onChange={(e) =>
                    setGenotypeRaw((prev) =>
                      setLocusInGenotypeString(
                        prev,
                        locusDef.locus,
                        e.target.value,
                        a2,
                        speciesProfile.name,
                        sex
                      )
                    )
                  }
                  className={MONO_INPUT_SMALL_CLASS}
                >
                  {renderGeneticsAlleleOptions()}
                </select>
                {isXLinkedMale ? (
                  <span className="min-h-[34px] px-2.5 py-1 rounded-md bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs font-mono text-[var(--workspace-muted)] inline-flex items-center">
                    Y
                  </span>
                ) : (
                  <select
                    aria-label={`${locusDef.name} allele 2`}
                    value={a2}
                    onChange={(e) =>
                      setGenotypeRaw((prev) =>
                        setLocusInGenotypeString(
                          prev,
                          locusDef.locus,
                          a1,
                          e.target.value,
                          speciesProfile.name,
                          sex
                        )
                      )
                    }
                    className={MONO_INPUT_SMALL_CLASS}
                  >
                    {renderGeneticsAlleleOptions()}
                  </select>
                )}
              </div>
              <p className="text-[10px] text-[var(--workspace-muted)] leading-snug">
                {locusDef.description}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  )}

  {!speciesGeneticsSpec && (
    <p className={MUTED_TEXT_11_CLASS}>
      Custom species stores genotypes as plain-text breeder notes without Rabbit locus assumptions.
    </p>
  )}

  {(speciesGeneticsSpec?.supportsRufusIntensity || rufusLevel) && (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
      <div>
        <label
          htmlFor="editor-rufus-select"
          className={FIELD_LABEL_CLASS}
        >
          Rufus Intensity (Polygenic Pigment Richness)
        </label>
        <select
          id="editor-rufus-select"
          value={rufusLevel}
          onChange={(e) => setRufusLevel(normalizeRufusLevel(e.target.value))}
          className={FIELD_INPUT_CLASS}
        >
          {RUFUS_LEVEL_OPTIONS.map((opt) => (
            <option key={opt.value || 'none'} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-end">
        <p className="text-[11px] text-[var(--workspace-muted)] pb-1">
          Tracked separately from Mendelian Wide-Band (<code className="font-mono">W / w</code>): rich Reds can have High Rufus without being proven{' '}
          <code className="font-mono">ww</code>.
        </p>
      </div>
    </div>
  )}

  <div className="pt-2 space-y-3">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <span className={MUTED_TEXT_XS_MEDIUM_CLASS}>
        Hidden Genetic Traits, Carrier Disclosures &amp; Branch Clearances
      </span>
      <span className={MUTED_TEXT_11_CLASS}>
        Displayed compactly on this animal&apos;s and descendants&apos; pedigrees
      </span>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <CarrierTraitCombobox
        label="Suspected Carrier Of"
        tone="suspected"
        selected={suspectedCarrierOf}
        suggestions={carrierTraitSuggestions}
        disabledTraits={[
          ...confirmedCarrierOf,
          ...clearedCarrierOf.map((c) => c.trait),
        ]}
        disabledReason="Confirmed or Cleared"
        placeholder="Select or type suspected recessive/trait..."
        helperText="Possible carrier from lineage, phenotype clues, or partial test breedings."
        onChange={(next) => {
          const reconciled = reconcileCarrierTraitLists(
            next,
            confirmedCarrierOf,
            clearedCarrierOf
          );
          setSuspectedCarrierOf(reconciled.suspectedCarrierOf);
        }}
      />
      <CarrierTraitCombobox
        label="Confirmed Carrier Of"
        tone="confirmed"
        selected={confirmedCarrierOf}
        suggestions={carrierTraitSuggestions}
        placeholder="Select or type confirmed recessive/trait..."
        helperText="Verified via DNA test, pedigree certainty, or offspring produced."
        onChange={(next) => {
          const reconciled = reconcileCarrierTraitLists(
            suspectedCarrierOf,
            next,
            clearedCarrierOf,
            'confirmed'
          );
          setConfirmedCarrierOf(reconciled.confirmedCarrierOf);
          setSuspectedCarrierOf(reconciled.suspectedCarrierOf);
          setClearedCarrierOf(reconciled.clearedCarrierOf);
        }}
      />
    </div>

    <div className="pt-1 space-y-2">
      <CarrierTraitCombobox
        label="Cleared / Verified Non-Carrier Of (Stops Ancestral Propagation)"
        tone="cleared"
        selected={clearedCarrierOf.map((c) => c.trait)}
        suggestions={carrierTraitSuggestions}
        placeholder="Select or type trait cleared by test breeding or DNA..."
        helperText="Marks this animal proven non-carrier on its branch so earlier ancestral suspicions do not pass forward to offspring."
        onChange={handleClearedTraitsChange}
      />

      {clearedCarrierOf.length > 0 && (
        <div className="space-y-1.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] p-3">
          <div className="text-[11px] font-medium text-[var(--workspace-muted)]">
            Clearance Verification Details
          </div>
          {clearedCarrierOf.map((rec) => (
            <div
              key={rec.trait}
              className="flex flex-wrap items-center justify-between gap-2 text-xs py-1 border-b last:border-b-0 border-[var(--workspace-border)]/60"
            >
              <span className="font-medium text-[var(--workspace-ink)]">{rec.trait}</span>
              <div className="flex items-center gap-2">
                <select
                  aria-label={`Proof type for ${rec.trait}`}
                  value={rec.proofType}
                  onChange={(e) =>
                    updateClearedProof(rec.trait, {
                      proofType: e.target.value as ClearedCarrierProofType,
                    })
                  }
                  className="min-h-[34px] px-2 py-1 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-xs"
                >
                  {Object.entries(CLEARED_CARRIER_PROOF_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
                {rec.proofType === 'test_bred' && (
                  <label className="inline-flex items-center gap-1 text-[11px] text-[var(--workspace-muted)]">
                    <span>Matings:</span>
                    <input
                      type="number"
                      aria-label={`Test breedings count for ${rec.trait}`}
                      min="1"
                      max="99"
                      value={rec.testBreedingCount ?? 2}
                      onChange={(e) =>
                        updateClearedProof(rec.trait, {
                          testBreedingCount: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      className="w-14 min-h-[34px] px-2 py-1 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] font-mono tabular-nums text-xs"
                    />
                  </label>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {liveHomozygousClearances.length > 0 && (
        <p className="text-[11px] text-[var(--workspace-sage)]">
          Explicit homozygous genotype loci also clear ancestral alerts automatically:{' '}
          <span className="font-mono">
            {liveHomozygousClearances.map((g) => `${g.trait} (${g.pair})`).join(', ')}
          </span>
        </p>
      )}
    </div>
  </div>
</div>
  );
};
