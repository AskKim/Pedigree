/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: the contract the importer sections share.
 * PART 2 — FOR AI / DEVELOPERS: the props interface only.
 */

import type { AnimalPhoto, WorkspaceSnapshot } from '../../domain/models';
import type { DeviceCapabilityAssessment } from '../../domain/deviceCapability';
import type {
  PlatformImportApplySummary,
  PlatformImportPreview,
} from '../../domain/importers/importerTypes';
import type { ConflictSelectionMap } from '../../domain/importers/conflictResolver';

export interface ExternalImporterPanelProps {
  snapshot: WorkspaceSnapshot;
  activeSpeciesName: string;
  deviceCapabilityAssessment?: DeviceCapabilityAssessment;
  externalOcrPreview?: {
    key: string;
    preview: PlatformImportPreview;
  } | null;
  onClearExternalOcrPreview?: () => void;
  /** The app's own roster CSV picked at the native door in 2A; the panel stages it in the CSV reader. */
  nativeCsvSeed?: { key: string; file: File } | null;
  /** Platform importer ids whose modules are active; omitted means every registered importer. */
  availablePlatformIds?: readonly string[];
  onCommitImport: (
    preview: PlatformImportPreview,
    optimizedPhotos: AnimalPhoto[],
    conflictSelections: ConflictSelectionMap
  ) => Promise<PlatformImportApplySummary | void>;
  /** Rolls back newly added animals from a recorded import batch with a mandatory safety copy. */
  onRollbackImportBatch?: (batchId: string) => Promise<{
    ok: boolean;
    removedCount: number;
    keptBecauseReferenced: Array<{ id: string; name: string; reason: string }>;
    alreadyUndone?: boolean;
    error?: string;
  }>;
  /**
   * A keeper picked a file for this importer. The hub clears the restore door's own refusal here:
   * that red sentence belongs to the attempt that raised it, and the other action is a new attempt.
   */
  onImportAttempted?: () => void;
  /**
   * The merge finished. The hub writes the one sentence that says the import worked, with the counts
   * the herd gained; `null` means the store reported no counts, so the sentence stays general.
   */
  onImportCommitted?: (summary: PlatformImportApplySummary | null) => void;
  /**
   * Whether the staged file is the app's own Herd Records Spreadsheet, so the hub can hide the 2B
   * other-platforms lines for that review.
   */
  onOwnExportChange?: (isOwnExport: boolean) => void;
}
