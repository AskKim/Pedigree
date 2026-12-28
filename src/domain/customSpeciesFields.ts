/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Lets each species add up to 5 optional extra fields (like Horn Status or
 * Fleece Micron) without changing species that don't need them.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * WO-05 pure schema & helpers for per-species custom fields. Zero React/DOM imports.
 */

export type CustomFieldType = 'text' | 'number' | 'choice' | 'yesno';

export interface CustomFieldDefinition {
  id: string;
  label: string;
  type: CustomFieldType;
  choices?: string[];
}

export type CustomFieldValue = string | number | boolean;
export type AnimalCustomFieldsMap = Record<string, CustomFieldValue>;

export const MAX_CUSTOM_FIELDS_PER_SPECIES = 5;
export const MAX_CUSTOM_FIELD_LABEL_LENGTH = 32;
export const MAX_CUSTOM_FIELD_CHOICES = 12;
export const CUSTOM_FIELD_CSV_PREFIX = 'custom:';

const VALID_FIELD_TYPES: ReadonlySet<string> = new Set<CustomFieldType>([
  'text',
  'number',
  'choice',
  'yesno',
]);

const STRICT_NUMBER_RE = /^-?\d+(?:\.\d+)?$/;

function slugifyLabel(label: string): string {
  const cleaned = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  return cleaned || 'field';
}

/**
 * Mints a stable `cf_<slug>` identifier. Pass every active and previously removed ID in
 * `existingIds` so deleting and re-adding a field with the same label mints a new ID and never
 * resurrects old hidden values.
 */
export function createCustomFieldId(
  label: string,
  existingIds: Iterable<string> = []
): string {
  const used = new Set(existingIds);
  const base = `cf_${slugifyLabel(label)}`;
  if (!used.has(base)) return base;
  let suffix = 2;
  while (used.has(`${base}_${suffix}`)) {
    suffix += 1;
  }
  return `${base}_${suffix}`;
}

export function normalizeChoiceList(choices: readonly string[] | undefined): string[] {
  if (!Array.isArray(choices)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of choices) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

/** Validates one custom field definition; returns a plain-English error or `null` if valid. */
export function validateCustomFieldDef(def: Partial<CustomFieldDefinition>): string | null {
  const label = typeof def.label === 'string' ? def.label.trim() : '';
  if (!label) {
    return 'Enter a field name.';
  }
  if (label.length > MAX_CUSTOM_FIELD_LABEL_LENGTH) {
    return `Field name must be ${MAX_CUSTOM_FIELD_LABEL_LENGTH} characters or fewer.`;
  }
  if (!def.type || !VALID_FIELD_TYPES.has(def.type)) {
    return 'Choose a valid field type.';
  }
  if (def.type === 'choice') {
    const choices = normalizeChoiceList(def.choices);
    if (choices.length === 0) {
      return 'Add at least one dropdown option (separated by commas).';
    }
    if (choices.length > MAX_CUSTOM_FIELD_CHOICES) {
      return `Use ${MAX_CUSTOM_FIELD_CHOICES} dropdown options or fewer.`;
    }
  }
  return null;
}

/** Sanitizes persisted species custom field definitions (caps at MAX_CUSTOM_FIELDS_PER_SPECIES). */
export function sanitizeCustomFieldDefinitions(raw: unknown): CustomFieldDefinition[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: CustomFieldDefinition[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    const label = typeof obj.label === 'string' ? obj.label.trim().slice(0, MAX_CUSTOM_FIELD_LABEL_LENGTH) : '';
    const type = typeof obj.type === 'string' && VALID_FIELD_TYPES.has(obj.type)
      ? (obj.type as CustomFieldType)
      : null;
    if (!id || !label || !type || seen.has(id)) continue;
    seen.add(id);
    if (type === 'choice') {
      const choices = normalizeChoiceList(
        Array.isArray(obj.choices) ? obj.choices.filter((c): c is string => typeof c === 'string') : []
      ).slice(0, MAX_CUSTOM_FIELD_CHOICES);
      result.push({ id, label, type, choices });
    } else {
      result.push({ id, label, type });
    }
    if (result.length >= MAX_CUSTOM_FIELDS_PER_SPECIES) break;
  }
  return result;
}

/**
 * Sanitizes an animal's custom field values map:
 * - For defined fields, enforces type safety WITHOUT reinterpreting weight-like strings (e.g. `9#5`
 *   is never parsed as `9` in a `number` field; it is preserved as-is or rejected without coercion).
 * - Preserves values for removed/hidden field IDs so saved keeper data is never silently lost.
 */
export function sanitizeAnimalCustomFields(
  defs: readonly CustomFieldDefinition[] | undefined,
  raw: unknown
): AnimalCustomFieldsMap | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const source = raw as Record<string, unknown>;
  const defById = new Map<string, CustomFieldDefinition>();
  for (const def of defs ?? []) {
    defById.set(def.id, def);
  }

  const out: AnimalCustomFieldsMap = {};
  let hasAny = false;

  for (const [key, value] of Object.entries(source)) {
    if (!key || value === undefined || value === null) continue;
    const def = defById.get(key);
    if (!def) {
      // Preserve hidden/removed field values safely until exported.
      if (typeof value === 'boolean') {
        out[key] = value;
        hasAny = true;
      } else if (typeof value === 'number' && Number.isFinite(value)) {
        out[key] = value;
        hasAny = true;
      } else if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed) {
          out[key] = trimmed;
          hasAny = true;
        }
      }
      continue;
    }

    switch (def.type) {
      case 'yesno': {
        if (typeof value === 'boolean') {
          out[key] = value;
          hasAny = true;
        } else if (value === 'true' || value === 'Yes' || value === 'yes') {
          out[key] = true;
          hasAny = true;
        } else if (value === 'false' || value === 'No' || value === 'no') {
          out[key] = false;
          hasAny = true;
        }
        break;
      }
      case 'number': {
        if (typeof value === 'number' && Number.isFinite(value)) {
          out[key] = value;
          hasAny = true;
        } else if (typeof value === 'string') {
          const trimmed = value.trim();
          if (!trimmed) break;
          // Never reinterpret pound-ounce strings like "9#5" as decimal numbers.
          if (STRICT_NUMBER_RE.test(trimmed)) {
            const parsed = Number(trimmed);
            if (Number.isFinite(parsed)) {
              out[key] = parsed;
              hasAny = true;
            }
          }
        }
        break;
      }
      case 'choice':
      case 'text': {
        if (typeof value === 'string') {
          const trimmed = value.trim();
          if (trimmed) {
            out[key] = trimmed;
            hasAny = true;
          }
        } else if (typeof value === 'number' && Number.isFinite(value)) {
          out[key] = String(value);
          hasAny = true;
        } else if (typeof value === 'boolean') {
          out[key] = value ? 'Yes' : 'No';
          hasAny = true;
        }
        break;
      }
    }
  }

  return hasAny ? out : undefined;
}

/** Formats a custom field value for display/search/CSV (orphan choices display as-is). */
export function formatCustomFieldValue(
  def: Pick<CustomFieldDefinition, 'type'>,
  value: CustomFieldValue | undefined
): string {
  if (value === undefined || value === null) return '';
  if (def.type === 'yesno') {
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (value === 'true') return 'Yes';
    if (value === 'false') return 'No';
    return String(value).trim();
  }
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value).trim();
}

/** Case-insensitive substring search across a species' defined custom fields. */
export function animalMatchesCustomFieldQuery(
  defs: readonly CustomFieldDefinition[] | undefined,
  values: AnimalCustomFieldsMap | undefined,
  query: string
): boolean {
  if (!defs || defs.length === 0 || !values) return false;
  const q = query.trim().toLowerCase();
  if (!q) return false;
  for (const def of defs) {
    const value = values[def.id];
    if (value === undefined) continue;
    const formatted = formatCustomFieldValue(def, value).toLowerCase();
    if (formatted && formatted.includes(q)) return true;
  }
  return false;
}

export function customFieldCsvColumnName(fieldId: string): string {
  return `${CUSTOM_FIELD_CSV_PREFIX}${fieldId}`;
}
