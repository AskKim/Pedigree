/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Scans a printed cage or animal QR card using your camera when supported, or lets you paste the card link by hand.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Lazy-loaded in-app QR card scanner modal (`src/components/common/QrCardScannerModal.tsx`).
 * Uses native `BarcodeDetector` only (zero third-party camera/QR dependencies) with manual link
 * paste fallback everywhere else. Guarantees `MediaStream` tracks and timers are stopped on hit,
 * close, error, hidden tab, unmount, or late `getUserMedia` resolution after close.
 */

import { Camera, Keyboard, X } from 'lucide-react';
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import { parseAppQrDeepLink } from '../../domain/qrCardDeepLink';
import type { Animal, CageLocation } from '../../domain/models';
import { DialogShell } from '../DialogShell';

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
}

interface BarcodeDetectorCtor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}

export type QrCameraSupport =
  | { supported: true; ctor: BarcodeDetectorCtor }
  | { supported: false; reason: string };

/**
 * Checks whether native QR camera scanning is available in the current environment.
 * Exported for unit tests covering insecure HTTP and missing `qr_code` format support.
 */
export async function checkQrCameraSupport(): Promise<QrCameraSupport> {
  try {
    if (typeof window === 'undefined' || !window.isSecureContext) {
      return {
        supported: false,
        reason: 'Camera scanning requires a secure (HTTPS) connection. Paste the card link below instead.',
      };
    }
    if (typeof navigator === 'undefined' || typeof navigator.mediaDevices?.getUserMedia !== 'function') {
      return {
        supported: false,
        reason: 'Camera access is not available in this browser. Paste the card link below instead.',
      };
    }
    const maybeCtor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (!maybeCtor) {
      return {
        supported: false,
        reason: 'This browser does not have built-in QR scanning. Paste the card link below instead.',
      };
    }
    if (typeof maybeCtor.getSupportedFormats === 'function') {
      const formats = await maybeCtor.getSupportedFormats();
      if (!Array.isArray(formats) || !formats.includes('qr_code')) {
        return {
          supported: false,
          reason: 'Built-in QR code detection is not supported on this device. Paste the card link below instead.',
        };
      }
    }
    return { supported: true, ctor: maybeCtor };
  } catch {
    return {
      supported: false,
      reason: 'Could not start camera scanning. Paste the card link below instead.',
    };
  }
}

export interface QrCardScannerModalProps {
  open: boolean;
  onClose: () => void;
  animals: readonly Pick<Animal, 'id' | 'name'>[];
  cages: readonly Pick<CageLocation, 'id' | 'label' | 'section'>[];
  onSelectAnimal: (animalId: string) => void;
  onSelectCage?: ((cage: Pick<CageLocation, 'id' | 'label' | 'section'>) => void) | undefined;
}

const NOT_FOUND_MESSAGE = 'No record found for that card in this workspace.';

export function QrCardScannerModal({
  open,
  onClose,
  animals,
  cages,
  onSelectAnimal,
  onSelectCage,
}: QrCardScannerModalProps) {
  const titleId = useId();
  const manualInputId = useId();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const activeRef = useRef(false);

  const [mode, setMode] = useState<'camera' | 'manual'>('camera');
  const [manualValue, setManualValue] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [cameraStatus, setCameraStatus] = useState<string>('Checking camera support…');
  const [cameraReady, setCameraReady] = useState(false);

  const stopCamera = useCallback(() => {
    activeRef.current = false;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Track may already be stopped.
        }
      }
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const handleClose = useCallback(() => {
    stopCamera();
    onClose();
  }, [onClose, stopCamera]);

  const dialogRef = useAccessibleDialog({
    isOpen: open,
    onClose: handleClose,
  });

  const handleDecodedValue = useCallback(
    (rawValue: string) => {
      const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
      const parsed = parseAppQrDeepLink(rawValue, origin);
      if (parsed.kind === 'invalid') {
        setInfoMsg(null);
        setErrorMsg(parsed.reason);
        return false;
      }

      if (parsed.kind === 'animal') {
        const match = animals.find((a) => a.id === parsed.animalId);
        if (!match) {
          setInfoMsg(null);
          setErrorMsg(NOT_FOUND_MESSAGE);
          return false;
        }
        stopCamera();
        onClose();
        onSelectAnimal(match.id);
        return true;
      }

      const cage = cages.find((c) => c.id === parsed.cageId);
      if (!cage) {
        setInfoMsg(null);
        setErrorMsg(NOT_FOUND_MESSAGE);
        return false;
      }
      stopCamera();
      if (onSelectCage) {
        onClose();
        onSelectCage(cage);
        return true;
      }
      const label = [cage.section, cage.label].filter(Boolean).join(' · ') || cage.id;
      setErrorMsg(null);
      setInfoMsg(`Found cage card: ${label}. Open the Facility Board to manage this cage.`);
      return true;
    },
    [animals, cages, onClose, onSelectAnimal, onSelectCage, stopCamera]
  );

  const handleDecodedValueRef = useRef(handleDecodedValue);
  useEffect(() => {
    handleDecodedValueRef.current = handleDecodedValue;
  }, [handleDecodedValue]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setManualValue('');
      setErrorMsg(null);
      setInfoMsg(null);
      setMode('camera');
      return;
    }
    if (mode !== 'camera') {
      stopCamera();
      return;
    }

    activeRef.current = true;
    setErrorMsg(null);
    setInfoMsg(null);
    setCameraStatus('Starting camera…');

    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        stopCamera();
        setMode('manual');
        setCameraStatus('Camera paused while tab was hidden. Paste the card link below or switch back to Camera.');
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    let detector: BarcodeDetectorLike | null = null;

    const scheduleScan = () => {
      if (!activeRef.current) return;
      timerRef.current = window.setTimeout(async () => {
        if (!activeRef.current) return;
        const video = videoRef.current;
        if (video && detector && video.readyState >= 2) {
          try {
            const hits = await detector.detect(video);
            if (!activeRef.current) return;
            const raw = hits.find((h) => typeof h.rawValue === 'string' && h.rawValue.trim())?.rawValue;
            if (raw) {
              const handled = handleDecodedValueRef.current(raw);
              if (handled) return;
            }
          } catch {
            // Keep manual fallback available if a single frame fails.
          }
        }
        scheduleScan();
      }, 280);
    };

    void (async () => {
      const support = await checkQrCameraSupport();
      if (!activeRef.current) return;
      if (!support.supported) {
        setMode('manual');
        setCameraStatus(support.reason);
        return;
      }

      try {
        detector = new support.ctor({ formats: ['qr_code'] });
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (!activeRef.current) {
          for (const track of stream.getTracks()) {
            try {
              track.stop();
            } catch {
              // Ignore late track stop errors.
            }
          }
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          try {
            await videoRef.current.play()?.catch?.(() => {});
          } catch {
            // Autoplay restrictions or headless environments may throw synchronously.
          }
        }
        setCameraReady(true);
        setCameraStatus('Point the camera at a printed cage or animal QR card.');
        scheduleScan();
      } catch {
        if (!activeRef.current) return;
        stopCamera();
        setMode('manual');
        setCameraStatus('Camera permission was denied or unavailable. Paste the card link below instead.');
      }
    })();

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      stopCamera();
    };
  }, [open, mode, stopCamera]);

  if (!open) return null;

  const handleManualSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    handleDecodedValue(manualValue);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) handleClose();
      }}
    >
      <DialogShell
        dialogRef={dialogRef}
        ariaLabelledBy={titleId}
        className="w-full max-w-md rounded-2xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] p-5 shadow-xl space-y-4 text-[var(--workspace-ink)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 id={titleId} className="font-display text-lg font-semibold">
              Scan Cage or Animal Card
            </h2>
            <p className="text-xs text-[var(--workspace-muted)]">
              Opens matching animal profiles and cage cards inside this workspace only.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close card scanner"
            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-[var(--workspace-border)] hover:bg-[var(--workspace-subtle)] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div
          role="group"
          aria-label="Card scanner input mode"
          className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] p-1"
        >
          <button
            type="button"
            aria-pressed={mode === 'camera'}
            onClick={() => {
              setErrorMsg(null);
              setInfoMsg(null);
              setMode('camera');
            }}
            className={`min-h-11 px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] ${
              mode === 'camera'
                ? 'bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)]'
                : 'text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]'
            }`}
          >
            <Camera className="w-4 h-4" aria-hidden="true" />
            <span>Camera</span>
          </button>
          <button
            type="button"
            aria-pressed={mode === 'manual'}
            onClick={() => {
              stopCamera();
              setCameraStatus('Paste a cage-card or animal link from this app below.');
              setMode('manual');
            }}
            className={`min-h-11 px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] ${
              mode === 'manual'
                ? 'bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)]'
                : 'text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]'
            }`}
          >
            <Keyboard className="w-4 h-4" aria-hidden="true" />
            <span>Paste Link</span>
          </button>
        </div>

        {mode === 'camera' ? (
          <div className="space-y-2.5">
            <div className="relative overflow-hidden rounded-xl border border-[var(--workspace-border)] bg-black aspect-[4/3]">
              <video
                ref={videoRef}
                muted
                playsInline
                className="h-full w-full object-cover"
                aria-label="Live QR camera preview"
              />
              {!cameraReady && (
                <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-xs text-white/90">
                  {cameraStatus}
                </div>
              )}
            </div>
            <p className="text-xs text-[var(--workspace-muted)]" role="status" aria-live="polite">
              {cameraStatus}
            </p>
          </div>
        ) : (
          <form onSubmit={handleManualSubmit} className="space-y-3">
            <p className="text-xs text-[var(--workspace-muted)]">{cameraStatus}</p>
            <div className="space-y-1.5">
              <label htmlFor={manualInputId} className="block text-xs font-semibold">
                Card link or QR text
              </label>
              <input
                id={manualInputId}
                type="text"
                value={manualValue}
                onChange={(event) => {
                  setManualValue(event.target.value);
                  if (errorMsg) setErrorMsg(null);
                  if (infoMsg) setInfoMsg(null);
                }}
                placeholder="?route=herd&animalId=..."
                autoComplete="off"
                className="w-full min-h-11 px-3 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-11 px-4 py-2 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
            >
              Open Card
            </button>
          </form>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--workspace-terracotta)] bg-[var(--workspace-terracotta-tint)] px-3 py-2.5 text-xs text-[var(--workspace-ink)]"
          >
            {errorMsg}
          </div>
        )}

        {infoMsg && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] px-3 py-2.5 text-xs text-[var(--workspace-ink)]"
          >
            {infoMsg}
          </div>
        )}
      </DialogShell>
    </div>
  );
}
