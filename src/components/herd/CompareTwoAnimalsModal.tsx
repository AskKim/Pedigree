/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Read-only side-by-side comparison table for two selected animals to help
 * pick holdbacks without editing either record.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * WO-38. Reuses `DialogShell`, `useAccessibleDialog`, `buildAnimalComparisonRows`,
 * `buildPedigreeSlots`, `formatWeight`, and `resolveAnimalAgeBadge`. Closes calmly if either
 * animal disappears from `herdById`.
 */

import { useEffect, useId, useMemo, useRef } from 'react';
import { X } from 'lucide-react';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import { DialogScrollBody, DialogShell } from '../DialogShell';
import {
  formatWeight,
  type Animal,
  type AnimalPhoto,
  type SpeciesProfile,
  type WeightUnit,
} from '../../domain/models';
import { resolveAnimalAgeBadge } from '../../domain/ageBadge';
import { buildPedigreeSlots } from '../../domain/pedigreeCalculator';
import { buildAnimalComparisonRows } from '../../domain/compareTwoAnimals';

interface CompareTwoAnimalsModalProps {
  open: boolean;
  onClose: () => void;
  animalA: Animal | null;
  animalB: Animal | null;
  herdById: Map<string, Animal>;
  photosByAnimalId: Map<string, AnimalPhoto[]>;
  primaryPhotoByAnimalId: Map<string, AnimalPhoto>;
  effectiveWeightUnit: WeightUnit;
  todayIso: string;
  speciesProfile: SpeciesProfile;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return Array.from(parts[0]).slice(0, 2).join('').toUpperCase();
  const first = Array.from(parts[0])[0] ?? '';
  const second = Array.from(parts[1])[0] ?? '';
  return `${first}${second}`.toUpperCase();
}

function compute3GenLabel(
  animal: Animal,
  herdById: Map<string, Animal>,
  speciesProfile: SpeciesProfile
): string {
  const slots = buildPedigreeSlots(animal, herdById, 3, speciesProfile);
  let filled = 0;
  for (const slot of slots) {
    if (slot.generation >= 1 && slot.generation <= 3 && slot.animal !== null) {
      filled += 1;
    }
  }
  return `${filled}/14`;
}

function AnimalHeaderBadge({
  animal,
  photo,
}: {
  animal: Animal;
  photo: AnimalPhoto | null;
}) {
  const thumb = photo?.thumbnailDataUrl || photo?.dataUrl || '';
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      {thumb ? (
        <img
          src={thumb}
          alt=""
          className="w-10 h-10 rounded-xl object-cover border border-[var(--workspace-border)] shrink-0"
        />
      ) : (
        <div
          aria-hidden="true"
          className="w-10 h-10 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] flex items-center justify-center text-xs font-semibold text-[var(--workspace-muted)] shrink-0"
        >
          {getInitials(animal.name)}
        </div>
      )}
      <div className="min-w-0">
        <div className="text-sm font-semibold text-[var(--workspace-ink)] break-words">
          {animal.name}
        </div>
        <div className="text-xs font-mono text-[var(--workspace-muted)]">
          {animal.tattoo.trim() || 'No ID'}
        </div>
      </div>
    </div>
  );
}

export function CompareTwoAnimalsModal({
  open,
  onClose,
  animalA,
  animalB,
  herdById,
  photosByAnimalId,
  primaryPhotoByAnimalId,
  effectiveWeightUnit,
  todayIso,
  speciesProfile,
}: CompareTwoAnimalsModalProps) {
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useAccessibleDialog<HTMLDivElement>({
    isOpen: open && Boolean(animalA) && Boolean(animalB),
    onClose,
    initialFocusRef: closeBtnRef,
  });

  useEffect(() => {
    if (open && (!animalA || !animalB)) {
      onClose();
    }
  }, [open, animalA, animalB, onClose]);

  const rows = useMemo(() => {
    if (!animalA || !animalB) return [];
    const ageA = resolveAnimalAgeBadge(animalA, todayIso)?.shortLabel ?? '';
    const ageB = resolveAnimalAgeBadge(animalB, todayIso)?.shortLabel ?? '';
    const weightA =
      animalA.weightGrams > 0 ? formatWeight(animalA.weightGrams, effectiveWeightUnit) : '';
    const weightB =
      animalB.weightGrams > 0 ? formatWeight(animalB.weightGrams, effectiveWeightUnit) : '';
    const sireNameA = animalA.sireId ? herdById.get(animalA.sireId)?.name ?? '' : '';
    const sireNameB = animalB.sireId ? herdById.get(animalB.sireId)?.name ?? '' : '';
    const damNameA = animalA.damId ? herdById.get(animalA.damId)?.name ?? '' : '';
    const damNameB = animalB.damId ? herdById.get(animalB.damId)?.name ?? '' : '';
    return buildAnimalComparisonRows(animalA, animalB, {
      ageA,
      ageB,
      weightA,
      weightB,
      sireNameA,
      sireNameB,
      damNameA,
      damNameB,
      pedigreeA: compute3GenLabel(animalA, herdById, speciesProfile),
      pedigreeB: compute3GenLabel(animalB, herdById, speciesProfile),
      photosA: photosByAnimalId.get(animalA.id)?.length ?? 0,
      photosB: photosByAnimalId.get(animalB.id)?.length ?? 0,
    });
  }, [animalA, animalB, herdById, photosByAnimalId, effectiveWeightUnit, todayIso, speciesProfile]);

  if (!open || !animalA || !animalB) return null;

  const photoA =
    primaryPhotoByAnimalId.get(animalA.id) ?? photosByAnimalId.get(animalA.id)?.[0] ?? null;
  const photoB =
    primaryPhotoByAnimalId.get(animalB.id) ?? photosByAnimalId.get(animalB.id)?.[0] ?? null;

  return (
    <DialogShell
      dialogRef={dialogRef}
      ariaLabelledBy={titleId}
      onBackdropDismiss={onClose}
      className="fixed inset-0 kb-overlay z-(--z-modal) bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-3"
    >
      <div className="w-full max-w-3xl max-h-[90vh] bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl shadow-xl overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-[var(--workspace-border)] flex items-center justify-between gap-2 shrink-0">
          <h2 id={titleId} className="font-display text-lg font-semibold text-[var(--workspace-ink)]">
            Compare Two Animals
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close comparison"
            className="min-h-11 min-w-11 shrink-0 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <DialogScrollBody className="p-4" contentClassName="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] p-2.5">
              <AnimalHeaderBadge animal={animalA} photo={photoA} />
            </div>
            <div className="rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] p-2.5">
              <AnimalHeaderBadge animal={animalB} photo={photoB} />
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[var(--workspace-border)]">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-[var(--workspace-canvas)]">
                <tr>
                  <th
                    scope="col"
                    className="px-3 py-2 text-left text-sm font-semibold text-[var(--workspace-muted)] border-b border-[var(--workspace-border)]"
                  >
                    Field
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2 text-left text-sm font-semibold text-[var(--workspace-ink)] border-b border-[var(--workspace-border)] break-words"
                  >
                    {animalA.name}
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2 text-left text-sm font-semibold text-[var(--workspace-ink)] border-b border-[var(--workspace-border)] break-words"
                  >
                    {animalB.name}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.label}
                    className={
                      row.isDifferent
                        ? 'bg-[var(--workspace-sage-tint)]/35 border-l-4 border-l-[var(--workspace-sage)]'
                        : ''
                    }
                  >
                    <th
                      scope="row"
                      className="px-3 py-2 text-left text-sm font-medium text-[var(--workspace-muted)] border-b border-[var(--workspace-border)] align-top whitespace-nowrap"
                    >
                      {row.label}
                      {row.isDifferent && <span className="sr-only"> (Diff)</span>}
                    </th>
                    <td
                      className={`px-3 py-2 border-b border-[var(--workspace-border)] align-top break-words text-sm ${
                        row.isDifferent
                          ? 'font-semibold text-[var(--workspace-ink)]'
                          : 'text-[var(--workspace-ink)]'
                      }`}
                    >
                      {row.left}
                    </td>
                    <td
                      className={`px-3 py-2 border-b border-[var(--workspace-border)] align-top break-words text-sm ${
                        row.isDifferent
                          ? 'font-semibold text-[var(--workspace-ink)]'
                          : 'text-[var(--workspace-ink)]'
                      }`}
                    >
                      {row.right}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DialogScrollBody>

        <div className="px-4 py-2.5 border-t border-[var(--workspace-border)] bg-[var(--workspace-canvas)] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 min-w-11 px-4 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
          >
            Close
          </button>
        </div>
      </div>
    </DialogShell>
  );
}
