/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Shows optional custom fields defined for this species inside the animal
 * editor form. Hidden completely when the species defines no custom fields.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * WO-05 Slice C section. Preserves orphan dropdown values and hidden removed-field values; never
 * reinterprets `9#5`-style weight text as a decimal number.
 */

import { useId } from 'react';
import {
  formatCustomFieldValue,
  type CustomFieldDefinition,
} from '../../domain/customSpeciesFields';

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] focus-visible:ring-offset-1';

export type CustomFieldDraftMap = Record<string, string>;

export interface AnimalEditorCustomFieldsSectionProps {
  fields: readonly CustomFieldDefinition[] | undefined;
  values: CustomFieldDraftMap;
  errors: Record<string, string>;
  onChange: (fieldId: string, value: string) => void;
}

export function customFieldsToDraftMap(
  defs: readonly CustomFieldDefinition[] | undefined,
  raw: Record<string, string | number | boolean> | undefined
): CustomFieldDraftMap {
  if (!defs || defs.length === 0 || !raw) return {};
  const draft: CustomFieldDraftMap = {};
  for (const def of defs) {
    const val = raw[def.id];
    if (val === undefined) continue;
    draft[def.id] = formatCustomFieldValue(def, val);
  }
  return draft;
}

export function AnimalEditorCustomFieldsSection({
  fields,
  values,
  errors,
  onChange,
}: AnimalEditorCustomFieldsSectionProps) {
  const baseId = useId();
  if (!fields || fields.length === 0) return null;

  return (
    <fieldset className="pt-4 border-t border-[var(--workspace-border)] space-y-3">
      <legend className="text-sm font-semibold text-[var(--workspace-ink)]">
        Custom Fields
      </legend>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {fields.map((field) => {
          const inputId = `${baseId}-${field.id}`;
          const errorId = `${baseId}-${field.id}-err`;
          const rawValue = values[field.id] ?? '';
          const errorText = errors[field.id] ?? '';
          const choices = field.choices ?? [];
          const isOrphanChoice =
            field.type === 'choice' &&
            Boolean(rawValue) &&
            !choices.some((choice) => choice.toLowerCase() === rawValue.toLowerCase());

          return (
            <div key={field.id} className="space-y-1 min-w-0">
              <label
                htmlFor={inputId}
                className="block text-xs font-medium text-[var(--workspace-ink)]"
              >
                {field.label}
              </label>

              {field.type === 'text' && (
                <input
                  id={inputId}
                  type="text"
                  value={rawValue}
                  onChange={(e) => onChange(field.id, e.target.value)}
                  aria-invalid={Boolean(errorText) || undefined}
                  aria-describedby={errorText ? errorId : undefined}
                  className={`w-full min-h-11 px-3 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm text-[var(--workspace-ink)] ${FOCUS_RING}`}
                />
              )}

              {field.type === 'number' && (
                <input
                  id={inputId}
                  type="text"
                  inputMode="decimal"
                  value={rawValue}
                  onChange={(e) => onChange(field.id, e.target.value)}
                  placeholder="Enter a number"
                  aria-invalid={Boolean(errorText) || undefined}
                  aria-describedby={errorText ? errorId : undefined}
                  className={`w-full min-h-11 px-3 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm text-[var(--workspace-ink)] ${FOCUS_RING}`}
                />
              )}

              {field.type === 'choice' && (
                <select
                  id={inputId}
                  value={rawValue}
                  onChange={(e) => onChange(field.id, e.target.value)}
                  aria-invalid={Boolean(errorText) || undefined}
                  aria-describedby={errorText ? errorId : undefined}
                  className={`w-full min-h-11 px-3 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm text-[var(--workspace-ink)] ${FOCUS_RING}`}
                >
                  <option value="">Not set</option>
                  {isOrphanChoice && (
                    <option value={rawValue}>{rawValue} (saved value)</option>
                  )}
                  {choices.map((choice) => (
                    <option key={choice} value={choice}>
                      {choice}
                    </option>
                  ))}
                </select>
              )}

              {field.type === 'yesno' && (
                <select
                  id={inputId}
                  value={rawValue}
                  onChange={(e) => onChange(field.id, e.target.value)}
                  aria-invalid={Boolean(errorText) || undefined}
                  aria-describedby={errorText ? errorId : undefined}
                  className={`w-full min-h-11 px-3 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm text-[var(--workspace-ink)] ${FOCUS_RING}`}
                >
                  <option value="">Not set</option>
                  <option value="Yes">Yes</option>
                  <option value="No">No</option>
                </select>
              )}

              {errorText && (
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
    </fieldset>
  );
}
