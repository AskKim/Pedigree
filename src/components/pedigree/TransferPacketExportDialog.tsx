/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Exports one animal and its 3- or 4-generation pedigree
 * as an offline `.pedigree-transfer.json` file with zero private seller data.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Accessible export dialog for WO-10 Slice B (`src/components/pedigree/TransferPacketExportDialog.tsx`).
 */

import { useEffect, useId, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import { downloadTextFile } from '@utils/webFileActions';
import type { Animal, AnimalPhoto } from '../../domain/models';
import {
  buildAnimalTransferPacket,
  buildTransferPacketFileName,
  isValidTransferPhotoDataUrl,
} from '../../domain/transferPacket';

interface TransferPacketExportDialogProps {
  open: boolean;
  onClose: () => void;
  subject: Animal;
  animals: Animal[];
  subjectPrimaryPhoto?: AnimalPhoto;
  hydratedPhotoDataUrl?: string | null;
  onLoadFullPhoto?: (photoId: string) => Promise<string | null>;
}

export function TransferPacketExportDialog({
  open,
  onClose,
  subject,
  animals,
  subjectPrimaryPhoto,
  hydratedPhotoDataUrl,
  onLoadFullPhoto,
}: TransferPacketExportDialogProps) {
  const baseId = useId();
  const initialFocusRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useAccessibleDialog<HTMLDivElement>({
    isOpen: open,
    onClose,
    initialFocusRef,
  });

  const [maxGenerations, setMaxGenerations] = useState<3 | 4>(4);
  const [includePhoto, setIncludePhoto] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    setStatusMessage('');
    setErrorMessage('');
    setIncludePhoto(false);
  }, [open, subject.id]);

  if (!open) return null;

  const hasPhoto = Boolean(subjectPrimaryPhoto);

  const handleDownload = async () => {
    setExporting(true);
    setErrorMessage('');
    setStatusMessage('');
    try {
      let resolvedPhoto: string | null = null;
      if (includePhoto && subjectPrimaryPhoto) {
        if (hydratedPhotoDataUrl && isValidTransferPhotoDataUrl(hydratedPhotoDataUrl)) {
          resolvedPhoto = hydratedPhotoDataUrl;
        } else if (subjectPrimaryPhoto.dataUrl && isValidTransferPhotoDataUrl(subjectPrimaryPhoto.dataUrl)) {
          resolvedPhoto = subjectPrimaryPhoto.dataUrl;
        } else if (onLoadFullPhoto) {
          const loaded = await onLoadFullPhoto(subjectPrimaryPhoto.id);
          if (loaded && isValidTransferPhotoDataUrl(loaded)) {
            resolvedPhoto = loaded;
          }
        }
      }

      const packet = buildAnimalTransferPacket(
        { animals, animalPhotos: [] },
        subject.id,
        {
          maxGenerations,
          includePhoto: Boolean(resolvedPhoto),
          subjectPhotoDataUrl: resolvedPhoto,
        }
      );
      const fileName = buildTransferPacketFileName(subject.name, subject.tattoo);
      const json = JSON.stringify(packet, null, 2);
      await downloadTextFile(fileName, json, 'application/json');
      const photoOmitted = includePhoto && !packet.nodes[0].photoDataUrl;
      setStatusMessage(
        photoOmitted
          ? `Downloaded ${fileName} (${packet.nodes.length} animals; photo skipped to stay under 2 MB or unsupported format).`
          : `Downloaded ${fileName} (${packet.nodes.length} animals, ${maxGenerations} generations).`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not build the transfer file.'
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${baseId}-title`}
      className="fixed inset-0 kb-overlay z-(--z-modal) bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-3"
    >
      <div className="w-full max-w-md bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl shadow-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--workspace-border)] flex items-center justify-between gap-2">
          <h2 id={`${baseId}-title`} className="font-display text-lg font-semibold">
            Export Transfer Packet
          </h2>
          <button
            ref={initialFocusRef}
            type="button"
            onClick={onClose}
            aria-label="Close transfer packet export dialog"
            className="min-h-11 min-w-11 rounded-xl border border-[var(--workspace-border)] hover:bg-[var(--workspace-subtle)] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <p className="text-sm text-[var(--workspace-ink)]">
            Creates one offline <span className="font-mono">.pedigree-transfer.json</span> file for{' '}
            <strong>{subject.name}</strong>
            {subject.tattoo ? ` (${subject.tattoo})` : ''} and its ancestors.
          </p>

          <p className="text-sm rounded-xl border border-[var(--workspace-sage)]/50 bg-[var(--workspace-sage-tint)] px-3 py-2 text-[var(--workspace-ink)]">
            No prices, buyer info, or private notes included.
          </p>

          <div className="space-y-2">
            <span className="block text-sm font-medium text-[var(--workspace-ink)]">
              Pedigree depth
            </span>
            <div className="flex items-center gap-2" role="group" aria-label="Pedigree depth">
              {([3, 4] as const).map((depth) => (
                <button
                  key={depth}
                  type="button"
                  aria-pressed={maxGenerations === depth}
                  onClick={() => setMaxGenerations(depth)}
                  className={`min-h-11 min-w-11 px-4 py-2 rounded-xl border text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] ${
                    maxGenerations === depth
                      ? 'border-[var(--workspace-sage)] bg-[var(--workspace-accent-fill)] text-[var(--workspace-accent-on-fill)]'
                      : 'border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)]'
                  }`}
                >
                  {depth} Generations
                </button>
              ))}
            </div>
          </div>

          <label
            htmlFor={`${baseId}-include-photo`}
            className={`min-h-11 flex items-center gap-2.5 text-sm ${
              hasPhoto ? 'text-[var(--workspace-ink)] cursor-pointer' : 'text-[var(--workspace-muted)]'
            }`}
          >
            <input
              id={`${baseId}-include-photo`}
              type="checkbox"
              disabled={!hasPhoto}
              checked={hasPhoto && includePhoto}
              onChange={(e) => setIncludePhoto(e.target.checked)}
              className="w-5 h-5 accent-[var(--workspace-sage)]"
            />
            <span>
              {hasPhoto
                ? 'Include subject photo (JPEG, PNG, or WebP; max 2 MB total)'
                : 'Include subject photo (none attached)'}
            </span>
          </label>

          {errorMessage && (
            <p
              role="alert"
              className="p-3 rounded-xl border border-[var(--workspace-terracotta)] bg-[var(--workspace-terracotta-tint)] text-sm text-[var(--workspace-terracotta)] font-medium"
            >
              {errorMessage}
            </p>
          )}

          {statusMessage && (
            <p
              role="status"
              aria-live="polite"
              className="p-3 rounded-xl border border-[var(--workspace-sage)]/60 bg-[var(--workspace-sage-tint)] text-sm text-[var(--workspace-ink)] font-medium"
            >
              {statusMessage}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 min-w-11 px-4 py-2 rounded-xl border border-[var(--workspace-border)] text-sm font-medium hover:bg-[var(--workspace-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
            >
              Close
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleDownload()}
              className="min-h-11 min-w-11 px-4 py-2 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
            >
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{exporting ? 'Building...' : 'Download Packet'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
