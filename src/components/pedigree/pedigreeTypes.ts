/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The pedigree explorer: browse three to eight generations of ancestry for one species.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Interactive 3- to 8-Generation Pedigree Tree Explorer (`Pedigree`).
 *
 * Strictly scoped to `activeData.speciesProfile.name`. Features:
 * - 3/4/5/6/7/8-gen depth selector (three is the floor for every device; a QR code also stops at three)
 * - Native two-finger pinch-to-zoom (`touch-action: none`) + pan & +/- zoom controls (25%–200%)
 * - Active-first parent linking with optional "Include Archived" toggle
 * - Optional primary animal photo embedding in exported formal `.HTM` / PDF pedigrees
 */

import type { ActiveSpeciesData } from '../../hooks/workspaceStore/storeFacades';
import type { AnimalSaveDraft } from '../../domain/animalConflicts';
import type { OptimizedImagePayload } from '../../domain/imageOptimizationSpec';
import type {
  Animal,
  AnimalConflictKind,
  PedigreeGenerationDepth,
  SpeciesProfile,
  WorkspaceSettings,
} from '../../domain/models';
import type { PedigreeScreenBindings } from './usePedigreeScreenBindings';

export interface PedigreeScreenProps {
  activeData: ActiveSpeciesData;
  allAnimals: Animal[];
  speciesProfiles: SpeciesProfile[];
  settings: WorkspaceSettings;
  selectedSubjectId: string | null;
  generations: PedigreeGenerationDepth;
  onSelectSubject: (id: string) => void;
  onChangeGenerations: (gens: PedigreeGenerationDepth) => void;
  onOpenAnimalInHerd: (id: string) => void;
  onToggleIncludePhotoOnPedigree: (include: boolean) => void;
  onSaveAnimal: (
    draft: AnimalSaveDraft,
    linkParentTarget?: { childId: string; asSire: boolean },
    pendingPhotos?: Array<OptimizedImagePayload & { caption?: string }>
  ) => Promise<string | null | void> | string | void;
  onIgnoreConflicts?: (animalId: string, kinds: AnimalConflictKind[]) => void;
  onRestoreConflictAlert?: (animalId: string, kinds?: AnimalConflictKind[]) => void;
  onLoadFullPhoto?: (photoId: string) => Promise<string | null>;
  onLoadFullPhotosBatch?: (photoIds: string[]) => Promise<Record<string, string>>;
  onLoadPedigreeNeighborhood?: (rootIds: string[], maxDepth: number) => Promise<Animal[]>;
  onCheckPedigreeBranchesHaveAncestors?: (
    animalIds: string[]
  ) => Promise<Record<string, boolean>>;
  onUpdateBreederLogo?: (dataUrl: string | undefined) => void;
}

/**
 * Everything a panel may read: the props the route passes in plus the values the screen's one
 * bindings hook derives from them (state, memos, handlers, refs).
 */
export type PedigreeScreenModel = PedigreeScreenProps & PedigreeScreenBindings;

export const MIN_TREE_ZOOM = 0.2;
export const MAX_TREE_ZOOM = 2.0;

/**
 * Viewport width (px) below which the tree opens at its drawn size: phones and tablets. 1024 px is the
 * same line the offline notice uses, so the two screens agree on where a small screen starts.
 */
const READABLE_TREE_VIEWPORT_MAX_WIDTH = 1024;

/**
 * The zoom a small screen opens at: the chart at its drawn size. Box words are drawn at 10.5 px or
 * less, so a chart fitted into a 390 px screen draws them at about 3.7 px and no keeper can read one
 * name; a 768 px tablet fits them at about 8 px, which is no better.
 */
const READABLE_TREE_ZOOM = 1;

export function clampTreeZoom(value: number): number {
  return Math.min(MAX_TREE_ZOOM, Math.max(MIN_TREE_ZOOM, value));
}

/**
 * The plain heading over a generation in the tree. Gen 0 is the subject; the words for the rest
 * follow the printed certificate's own columns.
 */
export function pedigreeGenerationLabel(generation: number): string {
  if (generation <= 0) return 'Subject (Gen 0)';
  if (generation === 1) return 'Parents (Gen 1)';
  if (generation === 2) return 'Grandparents (Gen 2)';
  if (generation === 3) return 'Great-Grandparents (Gen 3)';
  return `${generation}th Generation (Gen ${generation})`;
}

/**
 * The zoom the tree opens at. A phone or a tablet opens at the drawn size so the box words are
 * readable, and pans for the rest of the chart; 1024 px and wider keeps the fitted view (the whole
 * chart when it fits). The explicit `Fit` button still fits the whole chart at any width.
 */
export function resolveOpeningTreeZoom(viewportWidth: number, canvasWidth: number): number {
  const availableWidth = Math.max(240, viewportWidth - 24);
  const fit = clampTreeZoom(Math.min(1, availableWidth / canvasWidth));
  if (viewportWidth < READABLE_TREE_VIEWPORT_MAX_WIDTH) {
    return clampTreeZoom(Math.max(fit, READABLE_TREE_ZOOM));
  }
  return fit;
}

/**
 * The scroll a phone or tablet opens at: the subject card centered in the chart window, so the first
 * view shows the animal instead of empty canvas. Desktop widths keep the top-left opening scroll.
 */
export function resolveOpeningTreeScroll(input: {
  viewportWidth: number;
  viewportHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  zoom: number;
  subjectX: number;
  subjectY: number;
  cardWidth: number;
  cardHeight: number;
}): { scrollLeft: number; scrollTop: number } {
  const {
    viewportWidth,
    viewportHeight,
    canvasWidth,
    canvasHeight,
    zoom,
    subjectX,
    subjectY,
    cardWidth,
    cardHeight,
  } = input;
  if (viewportWidth >= READABLE_TREE_VIEWPORT_MAX_WIDTH) {
    return { scrollLeft: 0, scrollTop: 0 };
  }
  const padding = 12;
  const maxLeft = Math.max(0, canvasWidth * zoom + padding * 2 - viewportWidth);
  const maxTop = Math.max(0, canvasHeight * zoom + padding * 2 - viewportHeight);
  const subjectCenterX = (subjectX + cardWidth / 2) * zoom + padding;
  const subjectCenterY = (subjectY + cardHeight / 2) * zoom + padding;
  return {
    scrollLeft: Math.min(maxLeft, Math.max(0, subjectCenterX - viewportWidth / 2)),
    scrollTop: Math.min(maxTop, Math.max(0, subjectCenterY - viewportHeight / 2)),
  };
}
