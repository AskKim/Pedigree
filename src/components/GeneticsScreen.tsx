/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The Genetics Lab: carrier status for every animal in the herd, the coat
 * sandbox, and side-by-side pairing outcomes for a chosen mating.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Genetics Lab (`src/components/GeneticsScreen.tsx`), mounted by `src/components/routes/genetics.tsx`
 * as the `genetics` route.
 *
 * Before this screen the `genetics` module had no surface of its own: the carrier engine shipped
 * inside breeding and the bench, so its switch hid nothing (see `adminModuleReference.ts`). The route
 * gives the switch something to remove — hiding `genetics` now drops this screen from the app and its
 * chunk from the release build, while the engine keeps shipping for breeding and the bench, which is
 * what `MODULE_SHARED_CODE` still records.
 *
 * Everything rendered here is composed from what already existed: `analyzeAnimalCarrierLineage` for
 * carrier status, `PairingComparisonMatrix` for pairing outcomes and `CoatExplorerSandbox` for the
 * coat sandbox. The screen holds no state beyond what those panels own.
 */

import { Dna } from 'lucide-react';
import { HubPageHeader } from './HubPageHeader';
import { useMemo, useState } from 'react';
import type { ActiveSpeciesData } from '../hooks/workspaceStore/storeFacades';
import { isAnimalArchived } from '../domain/models';
import { analyzeAnimalCarrierLineage } from '../domain/carrierGenetics';
import { rankCarrierTestCandidates } from '../domain/carrierTestCandidates';
import { PairingComparisonMatrix } from './PairingComparisonMatrix';
import { CoatExplorerSandbox } from './CoatExplorerSandbox';
import { SampleDataModuleNote } from './SampleDataModuleNote';

interface GeneticsScreenProps {
  activeData: ActiveSpeciesData;
  onBackToHub: () => void;
  /** The pairing matrix hands a chosen mating to the breeding lab, which owns the pairing logger. */
  onOpenBreeding: () => void;
  onOpenAnimal?: (animalId: string) => void;
}

export function GeneticsScreen({
  activeData,
  onBackToHub,
  onOpenBreeding,
  onOpenAnimal,
}: GeneticsScreenProps) {
  const { speciesProfile, animals } = activeData;
  const [showTestCandidatesOnly, setShowTestCandidatesOnly] = useState(false);
  const herdById = useMemo(() => new Map(animals.map((animal) => [animal.id, animal])), [animals]);
  const males = useMemo(
    () => animals.filter((animal) => animal.sex === 'Male' && !isAnimalArchived(animal)),
    [animals]
  );
  const females = useMemo(
    () => animals.filter((animal) => animal.sex === 'Female' && !isAnimalArchived(animal)),
    [animals]
  );

  const carrierRows = useMemo(
    () =>
      animals
        .map((animal) => ({
          animal,
          analysis: analyzeAnimalCarrierLineage(animal, herdById),
        }))
        .filter(
          ({ analysis }) =>
            analysis.confirmed.length > 0 ||
            analysis.suspected.length > 0 ||
            analysis.cleared.length > 0 ||
            analysis.genotypeCleared.length > 0 ||
            analysis.hasAnyLineagePotential
        ),
    [animals, herdById]
  );

  const testCandidates = useMemo(() => {
    const analysisById = new Map(carrierRows.map(({ animal, analysis }) => [animal.id, analysis]));
    return rankCarrierTestCandidates(animals, analysisById);
  }, [animals, carrierRows]);

  return (
    <div className="space-y-5">
      <HubPageHeader
        icon={Dna}
        title={`Genetics Lab — ${speciesProfile.name}`}
        description="Carrier status across the herd, the coat sandbox, and predicted pairing outcomes."
        onBack={onBackToHub}
      />

      <section
        aria-label="Carrier status"
        className="bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-semibold">Carrier status &amp; genotypes</h2>
          <button
            type="button"
            aria-pressed={showTestCandidatesOnly}
            onClick={() => setShowTestCandidatesOnly((prev) => !prev)}
            className={`min-h-11 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)] ${
              showTestCandidatesOnly
                ? 'bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] border-[var(--workspace-sage)]'
                : 'bg-[var(--workspace-canvas)] text-[var(--workspace-ink)] border-[var(--workspace-border)] hover:bg-[var(--workspace-subtle)]'
            }`}
          >
            Test Candidates ({testCandidates.length})
          </button>
        </div>

        <p role="status" aria-live="polite" className="text-[11px] text-[var(--workspace-muted)]">
          {showTestCandidatesOnly
            ? `Showing ${testCandidates.length} active test ${testCandidates.length === 1 ? 'candidate' : 'candidates'} ranked by offspring count.`
            : `${carrierRows.length} carrier ${carrierRows.length === 1 ? 'record' : 'records'} shown · ${testCandidates.length} active test ${testCandidates.length === 1 ? 'candidate' : 'candidates'}.`}
        </p>

        {showTestCandidatesOnly ? (
          testCandidates.length === 0 ? (
            <p className="text-sm text-[var(--workspace-muted)]">
              No active animals currently have unconfirmed suspected carrier traits.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--workspace-border)]">
              {testCandidates.map((candidate) => {
                const rowContent = (
                  <>
                    <span className="min-w-0 flex-1 flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[var(--workspace-ink)]">
                        {candidate.name}
                      </span>
                      <span className="text-[var(--workspace-muted)]">
                        {candidate.tattoo || 'No ID'}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)] font-medium">
                        {candidate.offspringCount} offspring
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5">
                      {candidate.suspectedTraits.map((trait) => (
                        <span
                          key={trait}
                          className="px-2 py-0.5 rounded bg-[var(--workspace-subtle)] border border-[var(--workspace-border)] font-medium"
                        >
                          Suspected · {trait}
                        </span>
                      ))}
                    </span>
                  </>
                );

                return (
                  <li key={candidate.animalId} className="py-1.5 text-xs">
                    {onOpenAnimal ? (
                      <button
                        type="button"
                        onClick={() => onOpenAnimal(candidate.animalId)}
                        className="w-full min-h-11 px-2 py-1.5 rounded-lg flex flex-wrap items-center justify-between gap-2 text-left hover:bg-[var(--workspace-subtle)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--workspace-sage)]"
                      >
                        {rowContent}
                      </button>
                    ) : (
                      <div className="min-h-11 px-2 py-1.5 flex flex-wrap items-center justify-between gap-2">
                        {rowContent}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )
        ) : carrierRows.length === 0 ? (
          <>
            <p className="text-sm text-[var(--workspace-muted)]">
              No carrier disclosures, cleared proofs or genotype records yet — add them on an animal
              record and they appear here.
            </p>
            <SampleDataModuleNote />
          </>
        ) : (
          <ul className="divide-y divide-[var(--workspace-border)]">
            {carrierRows.map(({ animal, analysis }) => (
              <li key={animal.id} className="py-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-[var(--workspace-ink)]">{animal.name}</span>
                <span className="text-[var(--workspace-muted)]">{animal.id}</span>
                {analysis.confirmed.map((trait) => (
                  <span
                    key={`confirmed-${trait}`}
                    className="px-2 py-0.5 rounded bg-[var(--workspace-terracotta-tint)] text-[var(--workspace-terracotta)] font-semibold"
                  >
                    Carrier · {trait}
                  </span>
                ))}
                {analysis.suspected.map((trait) => (
                  <span
                    key={`suspected-${trait}`}
                    className="px-2 py-0.5 rounded bg-[var(--workspace-subtle)] border border-[var(--workspace-border)] font-medium"
                  >
                    Suspected · {trait}
                  </span>
                ))}
                {analysis.genotypeCleared.map((entry) => (
                  <span
                    key={`genotype-${entry.trait}-${entry.locus}`}
                    className="px-2 py-0.5 rounded bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)] font-medium"
                  >
                    {entry.trait} {entry.pair}
                  </span>
                ))}
                {analysis.cleared.map((entry) => (
                  <span
                    key={`cleared-${entry.trait}`}
                    className="px-2 py-0.5 rounded bg-[var(--workspace-sage-tint)] font-medium"
                  >
                    Cleared · {entry.trait}
                  </span>
                ))}
                {analysis.hasAnyLineagePotential && (
                  <span className="px-2 py-0.5 rounded bg-[var(--workspace-subtle)] border border-dashed border-[var(--workspace-border)]">
                    Lineage potential
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <PairingComparisonMatrix
        speciesProfile={speciesProfile}
        males={males}
        females={females}
        herdById={herdById}
        onLoadPairingInLogger={() => onOpenBreeding()}
      />

      <CoatExplorerSandbox speciesProfile={speciesProfile} males={males} females={females} />
    </div>
  );
}
