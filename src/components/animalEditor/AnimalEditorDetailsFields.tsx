/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The animal editor's folded field groups — ownership, sale, loss, visibility and cull on one side; genetics, registry numbers and notes on the other.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Moved verbatim out of `AnimalEditorModal`; each component receives the shared form, rules and state objects, so the rendered DOM is unchanged.
 */

import type { useAnimalEditorForm } from './useAnimalEditorForm';
import type { useAnimalEditorRules } from './useAnimalEditorRules';
import type { useAnimalEditorModalState } from './useAnimalEditorModalState';
import {
  FIELD_LABEL_CLASS,
  FIELD_INPUT_CLASS,
  FIELD_INPUT_MONO_CLASS,
  FIELD_ERROR_CLASS,
  DETAILS_CLASS,
  DETAILS_SUMMARY_CLASS,
  DETAILS_BODY_CLASS,
  NOTES_INPUT_CLASS,
} from './animalEditorClasses';
import { AnimalEditorGeneticsSection } from './AnimalEditorGeneticsSection';
import { ModuleOwned } from '../ModuleOwned';
import { RecordField } from '../RecordField';
import {
  AnimalEditorOwnershipFields,
  AnimalEditorSaleDetails,
  AnimalEditorLossDetails,
  AnimalEditorVisibilityToggles,
  AnimalEditorShowcasePanel,
  AnimalEditorCullPanel,
} from '../herd/AnimalEditorSections';
import { isAppRouteEnabled } from '../../app/ModuleHider';
import { SpeciesProfile } from '../../domain/models';
import { isValidCalendarIsoDate } from '../../domain/animalTimeline';

type Form = ReturnType<typeof useAnimalEditorForm>;
type Rules = ReturnType<typeof useAnimalEditorRules>;
type ModalState = ReturnType<typeof useAnimalEditorModalState>['state'];

export function AnimalEditorOptionalDetailsFields({ f: form, s: state }: { f: Form; s: ModalState }) {
const { status, archived, ownershipType, pedigreePending, pedigreeRequestedDate } = form;
const pedigreeRequestedDateTrimmed = pedigreeRequestedDate.trim();
const pedigreeRequestedDateError =
  pedigreePending &&
  pedigreeRequestedDateTrimmed.length > 0 &&
  !isValidCalendarIsoDate(pedigreeRequestedDateTrimmed)
    ? 'Enter a valid calendar date (YYYY-MM-DD).'
    : null;
const {
    m1: baseId, D: resolvedCurrency, g: setPendingCapacityWarning,
    C: idLabels, m: activeWithdrawal, e: setPendingWithdrawalWarning
  } = state;
  return (
    <details className={DETAILS_CLASS}>
      <summary className={DETAILS_SUMMARY_CLASS}>
        {isAppRouteEnabled('pedigree-cards')
          ? 'More details (optional) — owner, cost, sale and removal from breeding'
          : 'More details (optional) — owner, cost and sale'}
      </summary>
      <div className={DETAILS_BODY_CLASS}>
<AnimalEditorOwnershipFields
  {...form}
  baseId={baseId}
  resolvedCurrency={resolvedCurrency}
/>

{status === 'Sold' && (
<AnimalEditorSaleDetails
  {...form}
  baseId={baseId}
  resolvedCurrency={resolvedCurrency}
/>
)}

{status === 'Deceased' && (
<AnimalEditorLossDetails
  {...form}
  baseId={baseId}
/>
)}

<AnimalEditorVisibilityToggles
  {...form}
  baseId={baseId}
  pedigreeRequestedDateError={pedigreeRequestedDateError}
  setPendingCapacityWarning={setPendingCapacityWarning}
  idLabels={idLabels}
/>

{isAppRouteEnabled('pedigree-cards') &&
  status !== 'Sold' &&
  status !== 'Deceased' &&
  status !== 'Archived' &&
  !archived &&
  ownershipType !== 'Reference' && (
<AnimalEditorShowcasePanel
  {...form}
  baseId={baseId}
  resolvedCurrency={resolvedCurrency}
  activeWithdrawal={activeWithdrawal}
/>
  )}

<AnimalEditorCullPanel
  {...form}
  baseId={baseId}
  setPendingWithdrawalWarning={setPendingWithdrawalWarning}
/>
      </div>
    </details>
  );
}

export function AnimalEditorDetailsFields({
  f: form,
  r: rules,
  s: state,
  p: speciesProfile,
  n: notesLabel,
}: {
  f: Form;
  r: Rules;
  s: ModalState;
  p: SpeciesProfile;
  n: string;
}) {
const {
    registrationNumber, setRegistrationNumber, grandChampionNumber, setGrandChampionNumber,
    breederName, setBreederName, ownerName, setOwnerName, notes, setNotes
  } = form;
const {
    m1: baseId, B: showsEnabled, Q: grandChampionFieldError,
    R: setGrandChampionFieldError
  } = state;
const {
    w: speciesGeneticsSpec, x: speciesVarietyPresets, y: parsedLocusPairsByCode,
    B: handleSelectVarietyPreset, C: applyAnimalEditorPreset, A: carrierTraitSuggestions,
    D: handleClearedTraitsChange, E: updateClearedProof, z: liveHomozygousClearances
  } = rules;
  return (
    <details className={DETAILS_CLASS}>
      <summary className={DETAILS_SUMMARY_CLASS}>
        More details (optional) — genetics, registry numbers and notes
      </summary>
      <div className={DETAILS_BODY_CLASS}>
    <ModuleOwned moduleId="genetics" label="Animal Genetics & Carrier Records">
      <AnimalEditorGeneticsSection
        {...form}
        speciesProfile={speciesProfile}
        baseId={baseId}
        speciesGeneticsSpec={speciesGeneticsSpec}
        speciesVarietyPresets={speciesVarietyPresets}
        parsedLocusPairsByCode={parsedLocusPairsByCode}
        handleSelectVarietyPreset={handleSelectVarietyPreset}
        applyAnimalEditorPreset={applyAnimalEditorPreset}
        carrierTraitSuggestions={carrierTraitSuggestions}
        handleClearedTraitsChange={handleClearedTraitsChange}
        updateClearedProof={updateClearedProof}
        liveHomozygousClearances={liveHomozygousClearances}
      />
    </ModuleOwned>

<div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
      <RecordField
        htmlFor={`${baseId}-reg`}
        labelClassName={FIELD_LABEL_CLASS}
        label={<>Registration #</>}
      >
        <input
          id={`${baseId}-reg`}
          type="text"
          value={registrationNumber}
          onChange={(e) => setRegistrationNumber(e.target.value)}
          className={FIELD_INPUT_MONO_CLASS}
        />
      </RecordField>
      {showsEnabled && (
      <RecordField
        htmlFor={`${baseId}-gc`}
        labelClassName={FIELD_LABEL_CLASS}
        label={<>Grand Champion #</>}
      >
        <input
          id={`${baseId}-gc`}
          type="text"
          value={grandChampionNumber}
          onChange={(e) => {
            setGrandChampionNumber(e.target.value);
            setGrandChampionFieldError(null);
          }}
          aria-invalid={grandChampionFieldError ? true : undefined}
          aria-describedby={grandChampionFieldError ? `${baseId}-gc-error` : undefined}
          className={FIELD_INPUT_MONO_CLASS}
        />
        {grandChampionFieldError && (
          <p
            id={`${baseId}-gc-error`}
            role="alert"
            className={FIELD_ERROR_CLASS}
          >
            {grandChampionFieldError}
          </p>
        )}
      </RecordField>
      )}
      <RecordField
        htmlFor={`${baseId}-breeder`}
        labelClassName={FIELD_LABEL_CLASS}
        label={<>Breeder</>}
      >
        <input
          id={`${baseId}-breeder`}
          type="text"
          value={breederName}
          onChange={(e) => setBreederName(e.target.value)}
          className={FIELD_INPUT_CLASS}
        />
      </RecordField>
      <RecordField
        htmlFor={`${baseId}-owner`}
        labelClassName={FIELD_LABEL_CLASS}
        label={<>Owner</>}
      >
        <input
          id={`${baseId}-owner`}
          type="text"
          value={ownerName}
          onChange={(e) => setOwnerName(e.target.value)}
          className={FIELD_INPUT_CLASS}
        />
      </RecordField>
    </div>

    <RecordField
      htmlFor={`${baseId}-notes`}
      labelClassName={FIELD_LABEL_CLASS}
      label={<>{notesLabel}</>}
    >
      <textarea
        id={`${baseId}-notes`}
        rows={2}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        className={NOTES_INPUT_CLASS}
      />
    </RecordField>

      </div>
    </details>
  );
}
