/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Lets you import a single-animal `.pedigree-transfer.json`
 * packet safely, showing what will come in and requiring confirmation before saving.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * WO-10 Slice C import door mounted inside `ExternalImporterPanel`.
 * Validates untrusted JSON via `validateTransferPacket`, checks species match,
 * flags duplicates and sample animals, clamps future timestamps, gates commit
 * behind a mandatory safety checkbox, and commits via the existing `onCommitImport`
 * handler so atomic save and WO-04 `importBatchId` rollback work automatically.
 */

import { useId, useRef, useState } from 'react';
import { AlertTriangle, FileJson2, Upload, X } from 'lucide-react';
import { getImageOptimizerPort } from '../../app/ports/imageOptimizer';
import type { AnimalPhoto, WorkspaceSnapshot } from '../../domain/models';
import type {
  PlatformImportApplySummary,
  PlatformImportPreview,
} from '../../domain/importers/importerTypes';
import type { ConflictSelectionMap } from '../../domain/importers/conflictResolver';
import {
  buildTransferPacketImportPreview,
  MAX_TRANSFER_PACKET_BYTES,
  planTransferPacketImport,
  TRANSFER_PACKET_EXTENSION,
  validateTransferPacket,
  type PedigreeTransferPacketV1,
  type TransferPacketImportPlan,
} from '../../domain/transferPacket';

interface TransferPacketImportSectionProps {
  snapshot: WorkspaceSnapshot;
  activeSpeciesName: string;
  onCommitImport: (
    preview: PlatformImportPreview,
    optimizedPhotos: AnimalPhoto[],
    conflictSelections: ConflictSelectionMap
  ) => Promise<PlatformImportApplySummary | void>;
  onImportCommitted?: (summary: PlatformImportApplySummary | null) => void;
}

export function TransferPacketImportSection({
  snapshot,
  activeSpeciesName,
  onCommitImport,
  onImportCommitted,
}: TransferPacketImportSectionProps) {
  const baseId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [packet, setPacket] = useState<PedigreeTransferPacketV1 | null>(null);
  const [plan, setPlan] = useState<Extract<TransferPacketImportPlan, { ok: true }> | null>(null);
  const [error, setError] = useState<string>('');
  const [safetyAccepted, setSafetyAccepted] = useState<boolean>(false);
  const [importing, setImporting] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>('');

  const resetSelection = () => {
    setFileName('');
    setPacket(null);
    setPlan(null);
    setError('');
    setSafetyAccepted(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileChange = async (file: File | undefined) => {
    setError('');
    setStatusMessage('');
    setPacket(null);
    setPlan(null);
    setSafetyAccepted(false);
    if (!file) return;

    setFileName(file.name);
    if (file.size > MAX_TRANSFER_PACKET_BYTES) {
      setError('This transfer packet is too large (maximum size is 2 MB).');
      return;
    }

    try {
      const text = await file.text();
      const validated = validateTransferPacket(text);
      if (!validated.ok) {
        setError(validated.error);
        return;
      }
      const planned = planTransferPacketImport(
        validated.packet,
        activeSpeciesName,
        snapshot.animals
      );
      if (!planned.ok) {
        setError(planned.error);
        return;
      }
      setPacket(validated.packet);
      setPlan(planned);
    } catch {
      setError('Could not read the selected transfer packet file.');
    }
  };

  const handleCommit = async () => {
    if (!packet || !plan || !safetyAccepted || importing) return;
    setImporting(true);
    setError('');
    setStatusMessage('');
    try {
      const preview = buildTransferPacketImportPreview(
        packet,
        plan,
        fileName || `animal${TRANSFER_PACKET_EXTENSION}`
      );
      let optimizedPhotos: AnimalPhoto[] = [];
      if (preview.stagedPhotos.length > 0) {
        const batchResult = await getImageOptimizerPort().optimizeStagedImporterPhotos(
          preview.stagedPhotos,
          snapshot.settings.imageOptimizationPreset || 'balanced',
          () => {}
        );
        optimizedPhotos = batchResult.photos;
      }
      const summary = await onCommitImport(preview, optimizedPhotos, {});
      onImportCommitted?.(summary ?? null);
      setStatusMessage(
        `Imported ${plan.animals.length} animal${plan.animals.length === 1 ? '' : 's'} from ${fileName || 'transfer packet'}.`
      );
      resetSelection();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not save this transfer packet.'
      );
    } finally {
      setImporting(false);
    }
  };

  const subjectNode =
    packet && plan
      ? packet.nodes.find((n) => n.packetLocalId === packet.subjectLocalId) ?? packet.nodes[0]
      : null;

  return (
    <div className="rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <FileJson2 className="w-4 h-4 text-[var(--workspace-sage)] shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-[var(--workspace-ink)]">
            Single-Animal Transfer Packet ({TRANSFER_PACKET_EXTENSION})
          </h3>
        </div>
        {(packet || error) && (
          <button
            type="button"
            onClick={resetSelection}
            aria-label="Clear selected transfer packet"
            className="min-h-11 min-w-11 px-2.5 rounded-lg border border-[var(--workspace-border)] hover:bg-[var(--workspace-subtle)] text-xs font-medium inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
            <span>Clear</span>
          </button>
        )}
      </div>

      <p className="text-sm text-[var(--workspace-muted)]">
        Import one animal and its 3–4 generation pedigree sent offline from another device.
        Files over 2 MB, unsafe properties, loops, or wrong species are blocked automatically.
      </p>

      <div>
        <label
          htmlFor={`${baseId}-file`}
          className="inline-flex min-h-11 min-w-11 items-center gap-2 px-4 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-sm font-semibold text-[var(--workspace-ink)] cursor-pointer focus-within:ring-2 focus-within:ring-[var(--workspace-sage)]"
        >
          <Upload className="w-4 h-4 text-[var(--workspace-sage)] shrink-0" aria-hidden="true" />
          <span>Choose .pedigree-transfer.json</span>
          <input
            ref={fileInputRef}
            id={`${baseId}-file`}
            type="file"
            accept=".json,.pedigree-transfer.json,application/json"
            onChange={(e) => {
              void handleFileChange(e.target.files?.[0]);
            }}
            className="sr-only"
          />
        </label>
        {fileName && (
          <span className="ml-2 text-xs font-mono text-[var(--workspace-muted)] break-all">
            {fileName}
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-xl border border-[var(--workspace-terracotta)] bg-[var(--workspace-terracotta-tint)] text-sm font-medium text-[var(--workspace-terracotta)] flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {statusMessage && (
        <p
          role="status"
          aria-live="polite"
          className="p-3 rounded-xl border border-[var(--workspace-sage)]/60 bg-[var(--workspace-sage-tint)] text-sm font-medium text-[var(--workspace-ink)]"
        >
          {statusMessage}
        </p>
      )}

      {packet && plan && subjectNode && (
        <div className="space-y-3 pt-2 border-t border-[var(--workspace-border)]">
          <div className="text-sm space-y-1 text-[var(--workspace-ink)]">
            <p>
              <strong>Subject:</strong> {subjectNode.name}
              {subjectNode.tattoo ? ` (${subjectNode.tattoo})` : ''} · {packet.species} ·{' '}
              {packet.maxGenerations}-gen packet
            </p>
            <p>
              <strong>Records to add:</strong> {plan.animals.length} animal
              {plan.animals.length === 1 ? '' : 's'} ({plan.parentLinksResolved} parent links)
              {plan.subjectPhotoDataUrl ? ' · includes 1 photo' : ''}
            </p>
            {plan.timestampClamped && (
              <p className="text-sm text-[var(--workspace-muted)]">
                Future export timestamp on this file was clamped to today.
              </p>
            )}
          </div>

          {plan.duplicateMatches.length > 0 && (
            <div
              role="alert"
              className="p-3 rounded-xl border border-[var(--workspace-terracotta)]/70 bg-[var(--workspace-surface)] text-sm space-y-1 text-[var(--workspace-ink)]"
            >
              <div className="font-semibold flex items-center gap-1.5 text-[var(--workspace-terracotta)]">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Possible duplicate matches ({plan.duplicateMatches.length})</span>
              </div>
              <ul className="list-disc pl-5 space-y-0.5 text-sm">
                {plan.duplicateMatches.slice(0, 5).map((m) => (
                  <li key={m.packetLocalId}>
                    Incoming <strong>{m.incomingName}</strong> matches existing{' '}
                    <strong>{m.existingName}</strong> by {m.matchReason}
                    {m.isSampleMatch ? ' (sample animal)' : ''}.
                  </li>
                ))}
              </ul>
            </div>
          )}

          {plan.sampleAncestorWarnings.length > 0 && (
            <div
              role="alert"
              className="p-3 rounded-xl border border-[var(--workspace-terracotta)]/70 bg-[var(--workspace-surface)] text-sm text-[var(--workspace-ink)]"
            >
              {plan.sampleAncestorWarnings[0]}
            </div>
          )}

          <label
            htmlFor={`${baseId}-safety`}
            className="min-h-11 flex items-start gap-2.5 p-3 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm text-[var(--workspace-ink)] cursor-pointer"
          >
            <input
              id={`${baseId}-safety`}
              type="checkbox"
              checked={safetyAccepted}
              onChange={(e) => setSafetyAccepted(e.target.checked)}
              className="w-5 h-5 mt-0.5 accent-[var(--workspace-sage)] shrink-0"
            />
            <span>
              I reviewed this offline transfer packet from another device. Add these records as
              fresh copies without deleting or overwriting my existing animals.
            </span>
          </label>

          <button
            type="button"
            disabled={!safetyAccepted || importing}
            onClick={() => void handleCommit()}
            className="min-h-11 min-w-11 px-5 py-2.5 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-sm font-semibold disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
          >
            {importing
              ? 'Importing Transfer Packet...'
              : `Import ${plan.animals.length} Animal${plan.animals.length === 1 ? '' : 's'}`}
          </button>
        </div>
      )}
    </div>
  );
}
