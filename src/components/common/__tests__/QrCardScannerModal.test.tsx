// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkQrCameraSupport, QrCardScannerModal } from '../QrCardScannerModal';

const originalIsSecureContext = Object.getOwnPropertyDescriptor(window, 'isSecureContext');
const originalMediaDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
const originalBarcodeDetector = (window as unknown as Record<string, unknown>).BarcodeDetector;

afterEach(() => {
  if (originalIsSecureContext) {
    Object.defineProperty(window, 'isSecureContext', originalIsSecureContext);
  }
  if (originalMediaDevices) {
    Object.defineProperty(navigator, 'mediaDevices', originalMediaDevices);
  }
  if (originalBarcodeDetector === undefined) {
    delete (window as unknown as Record<string, unknown>).BarcodeDetector;
  } else {
    (window as unknown as Record<string, unknown>).BarcodeDetector = originalBarcodeDetector;
  }
  vi.restoreAllMocks();
});

describe('checkQrCameraSupport', () => {
  it('falls back when window.isSecureContext is false', async () => {
    Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true });
    const res = await checkQrCameraSupport();
    expect(res.supported).toBe(false);
  });

  it('falls back when BarcodeDetector lacks qr_code format', async () => {
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: vi.fn() },
      configurable: true,
    });
    (window as unknown as Record<string, unknown>).BarcodeDetector = class {
      static async getSupportedFormats() {
        return ['ean_13'];
      }
    };
    const res = await checkQrCameraSupport();
    expect(res.supported).toBe(false);
  });
});

describe('QrCardScannerModal', () => {
  const animals = [{ id: 'a1', name: 'Clover' }];
  const cages = [{ id: 'c1', label: 'Pen 1', section: 'Row A' }];

  it('handles manual paste fallback for valid animal, valid cage, unknown record, and invalid links', async () => {
    Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true });
    const onSelectAnimal = vi.fn();
    const onClose = vi.fn();

    render(
      <QrCardScannerModal
        open={true}
        onClose={onClose}
        animals={animals}
        cages={cages}
        onSelectAnimal={onSelectAnimal}
      />
    );

    const input = await screen.findByLabelText(/card link or qr text/i);
    fireEvent.change(input, { target: { value: 'javascript:alert(1)' } });
    fireEvent.click(screen.getByRole('button', { name: /open card/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/not a valid/i);
    expect(onSelectAnimal).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '?route=herd&animalId=missing' } });
    fireEvent.click(screen.getByRole('button', { name: /open card/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/no record found/i);

    fireEvent.change(input, { target: { value: '?route=dashboard&cageId=c1' } });
    fireEvent.click(screen.getByRole('button', { name: /open card/i }));
    expect(await screen.findByText(/Row A · Pen 1/i)).toBeTruthy();

    fireEvent.change(input, { target: { value: '?route=herd&animalId=a1' } });
    fireEvent.click(screen.getByRole('button', { name: /open card/i }));
    expect(onSelectAnimal).toHaveBeenCalledWith('a1');
    expect(onClose).toHaveBeenCalled();
  });

  it('stops late getUserMedia stream if modal closes before promise resolves', async () => {
    const stopTrack = vi.fn();
    let resolveStream!: (stream: MediaStream) => void;
    const getUserMedia = vi.fn(
      () =>
        new Promise<MediaStream>((resolve) => {
          resolveStream = resolve;
        })
    );

    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia },
      configurable: true,
    });
    (window as unknown as Record<string, unknown>).BarcodeDetector = class {
      static async getSupportedFormats() {
        return ['qr_code'];
      }
      async detect() {
        return [];
      }
    };

    const { rerender } = render(
      <QrCardScannerModal
        open={true}
        onClose={vi.fn()}
        animals={animals}
        cages={cages}
        onSelectAnimal={vi.fn()}
      />
    );

    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1));

    rerender(
      <QrCardScannerModal
        open={false}
        onClose={vi.fn()}
        animals={animals}
        cages={cages}
        onSelectAnimal={vi.fn()}
      />
    );

    resolveStream({
      getTracks: () => [{ stop: stopTrack } as unknown as MediaStreamTrack],
    } as MediaStream);

    await waitFor(() => expect(stopTrack).toHaveBeenCalledTimes(1));
  });

  it('does not restart the camera when parent re-renders with new inline callbacks', async () => {
    const stopTrack = vi.fn();
    const getUserMedia = vi.fn(async () => ({
      getTracks: () => [{ stop: stopTrack } as unknown as MediaStreamTrack],
    }) as MediaStream);

    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia },
      configurable: true,
    });
    (window as unknown as Record<string, unknown>).BarcodeDetector = class {
      static async getSupportedFormats() {
        return ['qr_code'];
      }
      async detect() {
        return [];
      }
    };

    const { rerender, unmount } = render(
      <QrCardScannerModal
        open={true}
        onClose={() => {}}
        animals={animals}
        cages={cages}
        onSelectAnimal={() => {}}
      />
    );

    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1));

    rerender(
      <QrCardScannerModal
        open={true}
        onClose={() => {}}
        animals={[...animals]}
        cages={[...cages]}
        onSelectAnimal={() => {}}
      />
    );

    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1));
    expect(stopTrack).not.toHaveBeenCalled();

    unmount();
    expect(stopTrack).toHaveBeenCalledTimes(1);
  });
});
