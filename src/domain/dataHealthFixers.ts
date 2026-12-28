/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Turns herd health checks into a calm, step-by-step tidy list with plain-English wording, inline quick fixes, and pedigree cycle protection.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure pipeline for WO-09 (Guided Data-Health Wizard). Zero React/DOM imports.
 * Does NOT rewrite `dataHealthCheck.ts` math or break its existing auto-repair contract.
 */

import type { HealthReport } from './dataHealthCheck';
import {
  formatSexForSpecies,
  isSameSpecies,
  isValidYmdIso,
  type Animal,
  type BiologicalSex,
  type SpeciesProfile,
  type WorkspaceSnapshot,
} from './models';
import { buildSpeciesHerdMap, wouldCreateCycle } from './pedigreeCalculator';

export const TIDY_GROUP_VISIBLE_LIMIT = 10;

export type QuickFixInputKind = 'date' | 'text' | 'select-sex' | 'open-profile';

export interface DataHealthFixStep {
  id: string;
  code: string;
  groupTitle: string;
  explanation: string;
  inputKind: QuickFixInputKind;
  animalId?: string;
  animalName?: string;
  tattoo?: string;
  species: string;
  currentValue?: string;
  updatedAtSnapshot?: string;
  hint?: string;
  brokenParentFields?: Array<'sireId' | 'damId'>;
}

export interface DataHealthStepGroup {
  code: string;
  groupTitle: string;
  explanation: string;
  items: DataHealthFixStep[];
}

const PLAIN_ISSUE_COPY: Record<string, { title: string; explanation: string }> = {
  DANGLING_PARENT_LINK: {
    title: 'Missing parent record',
    explanation: 'One or more animals point to a sire or dam that is no longer in your herd list. Open the profile to relink, clear the link, or skip.',
  },
  CROSS_SPECIES_PARENT_LINK: {
    title: 'Parent in a different species',
    explanation: 'A parent link points to an animal stored under another species hub. Open the profile to review before changing anything.',
  },
  CYCLIC_PARENT_LINK: {
    title: 'Pedigree loop found',
    explanation: 'An animal appears in its own family tree as an ancestor. Open the profile to fix the parent link safely.',
  },
  PARENT_SEX_MISMATCH: {
    title: 'Parent sex mismatch',
    explanation: 'A sire is marked female or a dam is marked male. Open the profile to verify which record needs editing.',
  },
  DUPLICATE_SPECIES_TATTOO: {
    title: 'Duplicate ear tags',
    explanation: 'Two or more animals in this species share the same ear tag or tattoo. Open the profile to give each animal its own tag.',
  },
  PARENT_BORN_AFTER_CHILD: {
    title: 'Birth date order check',
    explanation: 'A parent has a later birth date than one of its offspring. Open the profile to check both birth dates.',
  },
  CARE_LOG_BEFORE_BIRTH: {
    title: 'Care log dated before birth',
    explanation: 'A care or weight entry is dated earlier than the animal’s recorded birth date. Open the profile to review the dates.',
  },
  KINDLING_BEFORE_DAM_BIRTH: {
    title: 'Litter dated before dam’s birth',
    explanation: 'A birth/kindling record is dated earlier than the mother’s birth date. Open the profile to check both dates.',
  },
  BREEDING_MISSING_PARENT: {
    title: 'Breeding missing parent',
    explanation: 'A breeding entry references a parent record that is missing. Open the record to review.',
  },
  BREEDING_PARENT_ARCHIVED: {
    title: 'Breeding references archived parent',
    explanation: 'An active breeding entry references an archived parent. Review before updating.',
  },
  ORPHANED_SPECIES: {
    title: 'Unmatched species records',
    explanation: 'Some records belong to a species name without an active species hub. Use Database Repair or review them.',
  },
  DUPLICATE_SPECIES_PROFILE: {
    title: 'Duplicate species hub entries',
    explanation: 'Two species profiles share the same name. Use Database Repair to consolidate safely.',
  },
  PHOTO_PRIMARY_MISMATCH: {
    title: 'Primary photo check',
    explanation: 'An animal’s cover photo pointer is out of sync. Use Database Repair to pick a valid cover photo.',
  },
  ORPHANED_PHOTO: {
    title: 'Unlinked photos',
    explanation: 'A stored photo points to a removed animal record. Review in Photo Maintenance.',
  },
  ORPHANED_CARE_LOG: {
    title: 'Unlinked care logs',
    explanation: 'A care log points to an animal record that is no longer present.',
  },
  ORPHANED_WOOL_HARVEST: {
    title: 'Unlinked wool harvest entries',
    explanation: 'A wool harvest entry points to an animal record that is no longer present.',
  },
  INVALID_SETTINGS_SPECIES: {
    title: 'Default species check',
    explanation: 'Your saved default species does not match an active hub. Use Database Repair to fix the pointer.',
  },
  NEGATIVE_NUMERIC_FIELD: {
    title: 'Negative number check',
    explanation: 'A weight or count field holds a negative value. Open the record to correct it.',
  },
};

function isActiveSpeciesAnimal(animal: Animal, activeSpecies: string): boolean {
  if (animal.archived || animal.deletedAtIso) return false;
  return isSameSpecies(animal.species, activeSpecies);
}

/**
 * Checks whether a HealthIssue example line likely belongs to a different species when other
 * species exist. If it clearly names only another species, we exclude it for strict isolation.
 */
function exampleMatchesSpecies(
  example: string,
  activeSpecies: string,
  knownSpeciesNames: ReadonlyArray<string>
): boolean {
  const lower = example.toLowerCase();
  const activeLower = activeSpecies.trim().toLowerCase();
  if (activeLower && lower.includes(activeLower)) return true;
  for (const name of knownSpeciesNames) {
    const other = name.trim().toLowerCase();
    if (!other || other === activeLower) continue;
    if (lower.includes(`(${other})`) || lower.includes(`[${other}]`) || lower.includes(`${other}:`)) {
      return false;
    }
  }
  return true;
}

/**
 * Builds plain-English, species-isolated tidy wizard groups from a `HealthReport` and (optionally)
 * the live `WorkspaceSnapshot` for inline quick-fix rows (missing DOB, missing ear tag, unknown sex,
 * ambiguity flags, and duplicate ear tags).
 */
export function buildTidyGroups(
  report: HealthReport,
  activeSpecies: string,
  snapshot?: WorkspaceSnapshot
): DataHealthStepGroup[] {
  const groups: DataHealthStepGroup[] = [];
  const trimmedSpecies = activeSpecies.trim();
  if (!trimmedSpecies) return groups;

  if (snapshot) {
    const speciesAnimals = snapshot.animals
      .filter((a) => isActiveSpeciesAnimal(a, trimmedSpecies))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

    // 1. Missing birth dates (inline date fix)
    const missingDob = speciesAnimals.filter((a) => !a.birthDateIso || !isValidYmdIso(a.birthDateIso));
    if (missingDob.length > 0) {
      groups.push({
        code: 'MISSING_BIRTH_DATE',
        groupTitle: 'Add missing birth dates',
        explanation: 'Fill in birth dates so age badges, breeding checks, and show divisions stay accurate.',
        items: missingDob.map((a) => ({
          id: `dob:${a.id}`,
          code: 'MISSING_BIRTH_DATE',
          groupTitle: 'Add missing birth dates',
          explanation: 'Enter a valid birth date (YYYY-MM-DD), or skip for now if you do not know it.',
          inputKind: 'date',
          animalId: a.id,
          animalName: a.name || '(Unnamed animal)',
          tattoo: a.tattoo || undefined,
          species: a.species,
          currentValue: a.birthDateIso || '',
          updatedAtSnapshot: a.updatedAt,
        })),
      });
    }

    // 2. Missing ear tags / tattoos (inline text fix)
    const missingTattoo = speciesAnimals.filter((a) => !a.tattoo || !a.tattoo.trim());
    if (missingTattoo.length > 0) {
      groups.push({
        code: 'MISSING_TATTOO',
        groupTitle: 'Add missing ear tags',
        explanation: 'Adding an ear tag or ID makes animals faster to find and prevents mix-ups on the bench.',
        items: missingTattoo.map((a) => ({
          id: `tattoo:${a.id}`,
          code: 'MISSING_TATTOO',
          groupTitle: 'Add missing ear tags',
          explanation: 'Enter the ear tag or tattoo for this animal.',
          inputKind: 'text',
          animalId: a.id,
          animalName: a.name || '(Unnamed animal)',
          species: a.species,
          currentValue: '',
          updatedAtSnapshot: a.updatedAt,
        })),
      });
    }

    // 3. Unknown biological sex (inline select fix)
    const unknownSex = speciesAnimals.filter((a) => a.sex === 'Unknown' || !a.sex);
    if (unknownSex.length > 0) {
      groups.push({
        code: 'MISSING_SEX',
        groupTitle: 'Set biological sex',
        explanation: 'Setting sex unlocks accurate sire/dam checks and breeding pairing filters.',
        items: unknownSex.map((a) => ({
          id: `sex:${a.id}`,
          code: 'MISSING_SEX',
          groupTitle: 'Set biological sex',
          explanation: 'Choose the animal’s sex, or leave as Unknown if it is too young to tell.',
          inputKind: 'select-sex',
          animalId: a.id,
          animalName: a.name || '(Unnamed animal)',
          tattoo: a.tattoo || undefined,
          species: a.species,
          currentValue: a.sex || 'Unknown',
          updatedAtSnapshot: a.updatedAt,
        })),
      });
    }

    // 4. Slice C — Ambiguity fixer (flagged records requiring human choice)
    const flagged = speciesAnimals.filter((a) => a.needsAttention || a.needsFixLater);
    if (flagged.length > 0) {
      groups.push({
        code: 'AMBIGUITY_REVIEW',
        groupTitle: 'Review flagged readings',
        explanation: 'These records were saved with an uncertain value, ear-tag collision, or warning. You choose which reading is right — nothing is silently guessed.',
        items: flagged.map((a) => ({
          id: `ambig:${a.id}`,
          code: 'AMBIGUITY_REVIEW',
          groupTitle: 'Review flagged readings',
          explanation: a.needsFixLater
            ? 'Saved with a possible duplicate ear tag. Open the profile to confirm or update the tag.'
            : 'Flagged for your review (check birth date, weight reading, or parent link in the profile).',
          inputKind: 'open-profile',
          animalId: a.id,
          animalName: a.name || '(Unnamed animal)',
          tattoo: a.tattoo || undefined,
          species: a.species,
          updatedAtSnapshot: a.updatedAt,
        })),
      });
    }
  }

  // Structural checks from HealthReport (open-profile fallback — never invent blind repairs)
  const knownSpeciesNames = snapshot
    ? snapshot.speciesProfiles.map((p) => p.name)
    : [];
  const activeAnimalIds = new Set(
    snapshot
      ? snapshot.animals
          .filter((a) => isActiveSpeciesAnimal(a, trimmedSpecies))
          .map((a) => a.id)
      : []
  );

  for (const issue of report.issues) {
    if (issue.count <= 0) continue;
    const copy = PLAIN_ISSUE_COPY[issue.code] ?? {
      title: issue.title || 'Record check',
      explanation: issue.detail || 'Open the full record to review this item.',
    };

    const filteredExamples = (issue.examples ?? []).filter((ex) =>
      exampleMatchesSpecies(ex, trimmedSpecies, knownSpeciesNames)
    );

    if (snapshot && issue.examples && issue.examples.length > 0 && filteredExamples.length === 0) {
      continue;
    }

    // For animal-level orphan/cycle/duplicate issues with a snapshot, show species-scoped rows
    let items: DataHealthFixStep[] = [];
    if (snapshot && issue.code === 'DUPLICATE_SPECIES_TATTOO') {
      const seen = new Map<string, Animal[]>();
      for (const a of snapshot.animals) {
        if (!isActiveSpeciesAnimal(a, trimmedSpecies)) continue;
        const key = (a.tattoo || '').trim().toLowerCase();
        if (!key) continue;
        const list = seen.get(key) ?? [];
        list.push(a);
        seen.set(key, list);
      }
      for (const [, dupes] of seen.entries()) {
        if (dupes.length < 2) continue;
        for (const animal of dupes) {
          items.push({
            id: `duptag:${animal.id}`,
            code: issue.code,
            groupTitle: copy.title,
            explanation: `Shares ear tag "${animal.tattoo}" with ${dupes.length - 1} other ${trimmedSpecies.toLowerCase()} record(s).`,
            inputKind: 'open-profile',
            animalId: animal.id,
            animalName: animal.name || '(Unnamed animal)',
            tattoo: animal.tattoo || undefined,
            species: animal.species,
            updatedAtSnapshot: animal.updatedAt,
          });
        }
      }
    } else if (
      snapshot &&
      (issue.code === 'DANGLING_PARENT_LINK' ||
        issue.code === 'CYCLIC_PARENT_LINK' ||
        issue.code === 'CROSS_SPECIES_PARENT_LINK' ||
        issue.code === 'PARENT_SEX_MISMATCH')
    ) {
      const herdMap = buildSpeciesHerdMap(snapshot.animals, trimmedSpecies);
      const allById = new Map(snapshot.animals.map((a) => [a.id, a]));
      for (const a of herdMap.values()) {
        if (!activeAnimalIds.has(a.id)) continue;
        let reason: string | null = null;
        const brokenFields: Array<'sireId' | 'damId'> = [];
        if (issue.code === 'DANGLING_PARENT_LINK') {
          if (a.sireId && !allById.has(a.sireId)) brokenFields.push('sireId');
          if (a.damId && !allById.has(a.damId)) brokenFields.push('damId');
          if (brokenFields.length > 0) {
            reason = 'A linked parent record is missing. Relink safely, clear the broken link, or skip.';
          }
        } else if (issue.code === 'CYCLIC_PARENT_LINK') {
          if (a.sireId && wouldCreateCycle(a.id, a.sireId, herdMap)) brokenFields.push('sireId');
          if (a.damId && wouldCreateCycle(a.id, a.damId, herdMap)) brokenFields.push('damId');
          if (brokenFields.length > 0) {
            reason = 'Parent link creates a pedigree loop. Clear the loop link or relink to a valid ancestor.';
          }
        } else if (issue.code === 'CROSS_SPECIES_PARENT_LINK') {
          const sire = a.sireId ? allById.get(a.sireId) : undefined;
          const dam = a.damId ? allById.get(a.damId) : undefined;
          if (
            (sire && !isSameSpecies(sire.species, a.species)) ||
            (dam && !isSameSpecies(dam.species, a.species))
          ) {
            reason = 'Linked parent belongs to another species hub.';
          }
        } else if (issue.code === 'PARENT_SEX_MISMATCH') {
          const sire = a.sireId ? allById.get(a.sireId) : undefined;
          const dam = a.damId ? allById.get(a.damId) : undefined;
          if ((sire && sire.sex === 'Female') || (dam && dam.sex === 'Male')) {
            reason = 'Linked parent sex does not match its sire/dam role.';
          }
        }
        if (reason) {
          items.push({
            id: `${issue.code}:${a.id}`,
            code: issue.code,
            groupTitle: copy.title,
            explanation: reason,
            inputKind: 'open-profile',
            animalId: a.id,
            animalName: a.name || '(Unnamed animal)',
            tattoo: a.tattoo || undefined,
            species: a.species,
            updatedAtSnapshot: a.updatedAt,
            ...(brokenFields.length > 0 ? { brokenParentFields: brokenFields } : {}),
          });
        }
      }
    } else {
      items = (filteredExamples.length > 0 ? filteredExamples : [copy.explanation]).map((ex, idx) => ({
        id: `${issue.code}:${idx}`,
        code: issue.code,
        groupTitle: copy.title,
        explanation: ex,
        inputKind: 'open-profile',
        species: trimmedSpecies,
      }));
    }

    if (items.length > 0) {
      groups.push({
        code: issue.code,
        groupTitle: copy.title,
        explanation: copy.explanation,
        items,
      });
    }
  }

  return groups;
}

/**
 * Counts the total number of tidy items across all groups.
 */
export function countTotalTidyItems(groups: ReadonlyArray<DataHealthStepGroup>): number {
  let total = 0;
  for (const group of groups) {
    total += group.items.length;
  }
  return total;
}

/**
 * Guards against relinking a parent that would introduce a pedigree cycle or self-parent loop.
 */
export function canSafelyRelinkParent(
  childId: string,
  candidateParentId: string,
  animals: ReadonlyArray<Animal>,
  species: string
): { allowed: boolean; reason?: string } {
  if (!candidateParentId) {
    return { allowed: true };
  }
  if (childId === candidateParentId) {
    return {
      allowed: false,
      reason: 'An animal cannot be linked as its own parent.',
    };
  }
  const herdById = buildSpeciesHerdMap([...animals], species);
  if (wouldCreateCycle(childId, candidateParentId, herdById)) {
    return {
      allowed: false,
      reason: 'That link would create a pedigree loop (this animal is already an ancestor of the selected parent).',
    };
  }
  return { allowed: true };
}

/**
 * Validates inline quick-fix values before saving. Rejects impossible calendar dates (no rollover).
 */
export function validateQuickFixInput(
  kind: QuickFixInputKind,
  rawValue: string
): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = rawValue.trim();
  if (kind === 'date') {
    if (!trimmed) {
      return { ok: false, error: 'Enter a birth date (YYYY-MM-DD) or tap Skip for now.' };
    }
    if (!isValidYmdIso(trimmed)) {
      return { ok: false, error: `"${trimmed}" is not a real calendar date. Use YYYY-MM-DD (for example 2025-04-15).` };
    }
    return { ok: true, value: trimmed };
  }
  if (kind === 'text') {
    if (!trimmed) {
      return { ok: false, error: 'Enter an ear tag or tattoo, or tap Skip for now.' };
    }
    return { ok: true, value: trimmed };
  }
  if (kind === 'select-sex') {
    if (trimmed === 'Unknown') {
      return {
        ok: false,
        error: 'Choose Male or Female to save a sex, or tap Skip for now to keep Unknown.',
      };
    }
    if (trimmed !== 'Male' && trimmed !== 'Female') {
      return { ok: false, error: 'Choose Male or Female.' };
    }
    return { ok: true, value: trimmed };
  }
  return { ok: false, error: 'This item needs to be opened in the full profile.' };
}

/**
 * Returns species-appropriate sex labels (e.g. Buck/Doe for rabbits) for inline quick-fix selects.
 */
export function getSexSelectOptions(speciesProfile?: SpeciesProfile): Array<{ value: BiologicalSex; label: string }> {
  return [
    { value: 'Male', label: formatSexForSpecies('Male', speciesProfile) },
    { value: 'Female', label: formatSexForSpecies('Female', speciesProfile) },
    { value: 'Unknown', label: formatSexForSpecies('Unknown', speciesProfile) },
  ];
}
