/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Optional collapsible editor allowing up to 5 extra fields per species
 * (Text, Number, Dropdown list, or Yes / No).
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * WO-05 Slice B component mounted in `SpeciesEditorModal`. Collapsed by default, >=44px controls,
 * explicit labels, `role="alert"` validation messages linked via `aria-describedby`.
 */

import { useEffect, useId, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import {
  MAX_CUSTOM_FIELD_LABEL_LENGTH,
  MAX_CUSTOM_FIELDS_PER_SPECIES,
  type CustomFieldType,
} from '../../domain/customSpeciesFields';
import type { SpeciesEditorFormState } from './useSpeciesEditorForm';

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] focus-visible:ring-offset-1';

const TYPE_OPTIONS: ReadonlyArray<{ value: CustomFieldType; label: string }> = [
  { value: 'text', label: 'Text' },
  { value: 'number', label: 'Number' },
  { value: 'choice', label: 'Dropdown list' },
  { value: 'yesno', label: 'Yes / No' },
];

export function SpeciesCustomFieldsSection({ form }: { form: SpeciesEditorFormState }) {
  const baseId = useId();
  const panelId = `${baseId}-custom-fields-panel`;
  const [isOpen, setIsOpen] = useState(false);

  const {
    customFields,
    customFieldChoicesDraft,
    customFieldErrors,
    addCustomField,
    updateCustomFieldLabel,
    updateCustomFieldType,
    updateCustomFieldChoicesText,
    removeCustomField,
  } = form;

  const atLimit = customFields.length >= MAX_CUSTOM_FIELDS_PER_SPECIES;
  const hasErrors = Object.keys(customFieldErrors).length > 0;

  useEffect(() => {
    if (hasErrors) setIsOpen(true);
  }, [hasErrors]);

  return (
    <section className="pt-4 border-t border-[var(--workspace-border)] space-y-3">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full min-h-11 px-3 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] flex items-center justify-between gap-2 text-sm font-semibold text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] ${FOCUS_RING}`}
      >
        <span>
          Optional Custom Fields ({customFields.length} / {MAX_CUSTOM_FIELDS_PER_SPECIES})
        </span>
        {isOpen ? (
          <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
        )}
      </button>

      {isOpen && (
        <div id={panelId} className="space-y-3">
          <p className="text-xs text-[var(--workspace-muted)] leading-relaxed">
            Add optional fields like Horn Status or Fleece Micron. Removing hides this field on forms; saved animal values stay safe until exported.
          </p>

          {customFields.length > 0 && (
            <div className="space-y-3">
              {customFields.map((field, index) => {
                const labelInputId = `${baseId}-cf-label-${index}`;
                const typeSelectId = `${baseId}-cf-type-${index}`;
                const choicesInputId = `${baseId}-cf-choices-${index}`;
                const errorId = `${baseId}-cf-err-${index}`;
                const errorText = customFieldErrors[field.id] ?? '';
                const choiceText = customFieldChoicesDraft[field.id] ?? (field.choices ?? []).join(', ');
                const displayLabel = field.label.trim() || `field ${index + 1}`;
                const isLabelError = Boolean(errorText && /name|character/i.test(errorText));
                const isChoiceError = Boolean(errorText && /option/i.test(errorText));

                return (
                  <div
                    key={field.id}
                    className="p-3 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] space-y-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-2 items-end">
                      <div className="space-y-1 min-w-0">
                        <label
                          htmlFor={labelInputId}
                          className="block text-xs font-medium text-[var(--workspace-ink)]"
                        >
                          Field label
                        </label>
                        <input
                          id={labelInputId}
                          type="text"
                          value={field.label}
                          maxLength={MAX_CUSTOM_FIELD_LABEL_LENGTH}
                          onChange={(e) => updateCustomFieldLabel(field.id, e.target.value)}
                          placeholder="Horn Status, Fleece Micron…"
                          aria-invalid={isLabelError || undefined}
                          aria-describedby={isLabelError ? errorId : undefined}
                          className={`w-full min-h-11 px-3 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm text-[var(--workspace-ink)] ${FOCUS_RING}`}
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor={typeSelectId}
                          className="block text-xs font-medium text-[var(--workspace-ink)]"
                        >
                          Type
                        </label>
                        <select
                          id={typeSelectId}
                          value={field.type}
                          onChange={(e) =>
                            updateCustomFieldType(field.id, e.target.value as CustomFieldType)
                          }
                          className={`w-full min-h-11 px-3 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm text-[var(--workspace-ink)] ${FOCUS_RING}`}
                        >
                          {TYPE_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <button
                        type="button"
                        aria-label={`Remove custom field ${displayLabel}`}
                        onClick={() => removeCustomField(field.id)}
                        className={`min-h-11 min-w-11 px-3 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-medium text-[var(--workspace-terracotta)] hover:bg-[var(--workspace-terracotta-tint)] inline-flex items-center justify-center gap-1 ${FOCUS_RING}`}
                      >
                        <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="sm:sr-only">Remove</span>
                      </button>
                    </div>

                    {isLabelError && (
                      <p
                        id={errorId}
                        role="alert"
                        className="text-xs font-medium text-[var(--workspace-terracotta)]"
                      >
                        {errorText}
                      </p>
                    )}

                    {field.type === 'choice' && (
                      <div className="space-y-1">
                        <label
                          htmlFor={choicesInputId}
                          className="block text-xs font-medium text-[var(--workspace-ink)]"
                        >
                          Dropdown options (comma-separated, up to 12)
                        </label>
                        <input
                          id={choicesInputId}
                          type="text"
                          value={choiceText}
                          onChange={(e) => updateCustomFieldChoicesText(field.id, e.target.value)}
                          placeholder="Polled, Horned, Scurred"
                          aria-invalid={isChoiceError || undefined}
                          aria-describedby={isChoiceError ? errorId : undefined}
                          className={`w-full min-h-11 px-3 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm text-[var(--workspace-ink)] ${FOCUS_RING}`}
                        />
                        {isChoiceError && (
                          <p
                            id={errorId}
                            role="alert"
                            className="text-xs font-medium text-[var(--workspace-terracotta)]"
                          >
                            {errorText}
                          </p>
                        )}
                      </div>
                    )}

                    {errorText && !isLabelError && !isChoiceError && (
                      <p
                        id={errorId}
                        role="alert"
                        className="text-xs font-medium text-[var(--workspace-terracotta)]"
                      >
                        {errorText}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={atLimit}
              onClick={addCustomField}
              className={`min-h-11 min-w-11 px-3.5 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm font-semibold text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] disabled:opacity-50 inline-flex items-center gap-1.5 ${FOCUS_RING}`}
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>+ Add Custom Field</span>
            </button>
            {atLimit && (
              <span className="text-xs text-[var(--workspace-muted)]">
                Maximum {MAX_CUSTOM_FIELDS_PER_SPECIES} custom fields per species.
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
