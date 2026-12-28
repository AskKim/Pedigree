/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Edits the biological schedule of a species - gestation length, milestones - and its master task list.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Custom Livestock & Species Biological Schedule / Master Task List Milestone Editor Modal.
 *
 * Portable UI Note: Maps cleanly to React Native `Modal` + `ScrollView` + `TextInput` + `Pressable`.
 */

import { X } from 'lucide-react';
import {
  Animal,
  DEFAULT_EAR_NUMBER_UNIQUENESS,
  EAR_NUMBER_UNIQUENESS_EXAMPLES,
  EAR_NUMBER_UNIQUENESS_LEVELS,
  SpeciesProfile,
} from '../domain/models';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import { DialogScrollBody, DialogShell } from './DialogShell';
import {
  BORDER_CLASS,
  CHECK_ROW_CLASS,
  DIVIDER_SECTION_CLASS,
  HOVER_SUBTLE_CLASS,
  INK_TEXT_CLASS,
  LIST_GROUP_CLASS,
  MUTED_11_CLASS,
  MUTED_TEXT_CLASS,
  MUTED_XS_CLASS,
  SURFACE_BG_CLASS,
} from './speciesEditor/speciesEditorClasses';
import { useSpeciesEditorForm } from './speciesEditor/useSpeciesEditorForm';
import { SpeciesEditorFormFields } from './speciesEditor/SpeciesEditorFormFields';
import { SpeciesEditorRulesSection } from './speciesEditor/SpeciesEditorRulesSection';
import { SpeciesCustomFieldsSection } from './speciesEditor/SpeciesCustomFieldsSection';
import { SpeciesEditorFooter } from './speciesEditor/SpeciesEditorFooter';

interface SpeciesEditorModalProps {
  initialProfile: SpeciesProfile | null;
  existingNames: string[];
  recordCount?: number;
  onSave: (profile: SpeciesProfile) => Promise<boolean | void> | boolean | void;
  onDelete?: (profile: SpeciesProfile) => void;
  onDownloadTimestampedBackup?: (speciesName: string) => void;
  /**
   * The calendar-import code editor is host-supplied, not store-aware: the host passes this species'
   * current code, the uniqueness lookup and the writer, so this modal imports none of the domain
   * rules and a host with no settings writer simply gets no editor.
   */
  initialCalendarCode?: string;
  /** The species that already owns a code (case-insensitive), or null when the code is free. */
  calendarCodeOwner?: (code: string, speciesName: string) => string | null;
  /** Persists the code for a species name (the same `calendarImport` extra JSON Settings writes). */
  onSaveCalendarCode?: (speciesName: string, code: string) => void;
  /** This species' animals, so the section can list the ear numbers they already share. */
  speciesAnimals?: Animal[];
  onClose: () => void;
}

export function SpeciesEditorModal({
  initialProfile,
  existingNames,
  recordCount = 0,
  onSave,
  onDelete,
  onDownloadTimestampedBackup,
  initialCalendarCode,
  calendarCodeOwner,
  onSaveCalendarCode,
  speciesAnimals,
  onClose,
}: SpeciesEditorModalProps) {
  const form = useSpeciesEditorForm({
    initialProfile,
    existingNames,
    initialCalendarCode,
    calendarCodeOwner,
    onSave,
    onSaveCalendarCode,
    speciesAnimals,
    onClose,
  });
  const {
    baseId, submitLock, isEditing,
    earNumberUniqueness, setEarNumberUniqueness, earNumberClashes,
    recordStillbornOffspring, setRecordStillbornOffspring,
    birthEventLabel, offspringLabel,
  } = form;
  const dialogRef = useAccessibleDialog({
    isOpen: true,
    onClose: () => {
      if (!submitLock.isLockedNow()) onClose();
    },
  });
  const canDeleteEmptySpecies =
    isEditing && Boolean(onDelete) && recordCount === 0 && existingNames.length > 1;

  return (
    <DialogShell
      dialogRef={dialogRef}
      ariaLabel={isEditing ? `Configure ${initialProfile?.name}` : 'Add Livestock Species'}
      className="fixed inset-0 kb-overlay z-(--z-modal) bg-black/60 backdrop-blur-xs flex items-center justify-center"
    >
      <div className={`${SURFACE_BG_CLASS} border ${BORDER_CLASS} rounded-2xl w-full max-w-2xl kb-sheet-90vh flex flex-col overflow-hidden`}>
        <div className={`flex items-center justify-between px-6 py-4 border-b ${BORDER_CLASS}`}>
          <div>
            <h2 className="font-display text-lg font-semibold">
              {isEditing
                ? `Edit ${initialProfile?.name} Livestock Schedule`
                : 'Add Livestock Species'}
            </h2>
            <p className={`${MUTED_XS_CLASS} mt-0.5`}>
              Start from a preset template, or define a custom species: name, prefix, gestation/weaning dates, sex terms, breeds, and Master Task List rules
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className={`min-h-[40px] min-w-[40px] rounded-lg ${HOVER_SUBTLE_CLASS} flex items-center justify-center`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={form.submitSpeciesEditor} className="flex-1 flex flex-col min-h-0">
          <DialogScrollBody className="p-6" contentClassName="space-y-5">
            <SpeciesEditorFormFields
              form={form}
              isEditing={isEditing}
              initialProfile={initialProfile}
            />

          <fieldset className={`${DIVIDER_SECTION_CLASS}`}>
            <legend className="text-sm font-semibold">Ear number uniqueness</legend>
            <p className={`${MUTED_XS_CLASS}`}>
              How strictly an ear number must be unique in this species.
            </p>
            <div className="space-y-1.5">
              {EAR_NUMBER_UNIQUENESS_LEVELS.map((level) => {
                const isDefault = level === DEFAULT_EAR_NUMBER_UNIQUENESS;
                return (
                  <label
                    key={level}
                    htmlFor={`${baseId}-ear-unique-${level.replace(/\s+/g, '-').toLowerCase()}`}
                    className={`${CHECK_ROW_CLASS}`}
                  >
                    <input
                      id={`${baseId}-ear-unique-${level.replace(/\s+/g, '-').toLowerCase()}`}
                      type="radio"
                      name={`${baseId}-ear-unique`}
                      className="mt-0.5"
                      value={level}
                      checked={earNumberUniqueness === level}
                      onChange={() => setEarNumberUniqueness(level)}
                    />
                    <span className="min-w-0">
                      <span className={`block text-xs font-semibold ${INK_TEXT_CLASS}`}>
                        {level}
                        {isDefault && (
                          <>{' '}<span className={`font-normal ${MUTED_TEXT_CLASS}`}>
                            (default)
                          </span></>
                        )}
                      </span>
                      <span className={`block ${MUTED_11_CLASS} leading-relaxed`}>
                        {EAR_NUMBER_UNIQUENESS_EXAMPLES[level]}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
            {speciesAnimals && speciesAnimals.length > 0 && (
              <div className="space-y-1.5">
                <div className={`text-xs font-medium ${MUTED_TEXT_CLASS}`}>
                  Current clashes at this level
                </div>
                {earNumberClashes.length === 0 ? (
                  <p className={`${MUTED_11_CLASS}`}>
                    No current clashes at this level.
                  </p>
                ) : (
                  <ul className={LIST_GROUP_CLASS}>
                    {earNumberClashes.map((clash) => (
                      <li
                        key={clash.tattoo}
                        className="px-3.5 py-2.5 text-xs flex flex-wrap items-baseline gap-x-2 gap-y-0.5"
                      >
                        <span className="font-mono font-semibold">{clash.tattoo}</span>
                        <span className={`${MUTED_TEXT_CLASS}`}>
                          {clash.animalIds
                            .map((id) => {
                              const match = speciesAnimals.find((a) => a.id === id);
                              return match && match.name.trim() ? match.name.trim() : id;
                            })
                            .join(', ')}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </fieldset>

          <fieldset className={`${DIVIDER_SECTION_CLASS}`}>
            <legend className="text-sm font-semibold">Stillborn records</legend>
            <label className={`${CHECK_ROW_CLASS}`}>
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-[var(--workspace-sage)]"
                checked={recordStillbornOffspring}
                onChange={(e) => setRecordStillbornOffspring(e.target.checked)}
              />
              <span className="min-w-0">
                <span className={`block text-xs font-semibold ${INK_TEXT_CLASS}`}>
                  Create a record for each stillborn {(offspringLabel.trim() || 'offspring').toLowerCase()}
                </span>
                <span className={`block ${MUTED_11_CLASS} leading-relaxed`}>
                  Off by default. When on, each stillborn {(offspringLabel.trim() || 'offspring').toLowerCase()} is
                  saved as an animal marked Deceased with the birth date. When off, stillbirths stay as a
                  count on the {(birthEventLabel.trim() || 'birth').toLowerCase()} event only.
                </span>
              </span>
            </label>
          </fieldset>

            <SpeciesCustomFieldsSection form={form} />

            <SpeciesEditorRulesSection form={form} />

            <SpeciesEditorFooter
              form={form}
              initialProfile={initialProfile}
              onDelete={onDelete}
              onDownloadTimestampedBackup={onDownloadTimestampedBackup}
              onClose={onClose}
              canDeleteEmptySpecies={canDeleteEmptySpecies}
              recordCount={recordCount}
            />
          </DialogScrollBody>
        </form>
      </div>
    </DialogShell>
  );
}

