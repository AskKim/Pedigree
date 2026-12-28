/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import {
  countELegVaultFilterRows,
  matchesELegVaultFilter,
  rowMatchesELegVaultFilter,
  validateELegAttachmentIntegrity,
} from '../eLegFilters';

// Minimal valid 1x1 PNG data URL with authentic PNG magic bytes (89 50 4E 47).
const VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2Z0AAAAASUVORK5CYII=';

// Minimal JPEG magic bytes header (/9j/4AAQ...)
const VALID_JPEG_DATA_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';

describe('eLegFilters', () => {
  it('matches all, missing-photo, and missing-cert filters strictly', () => {
    const complete = { certificateNumber: 'E-101', hasValidPhoto: true };
    const whitespaceCert = { certificateNumber: '   ', hasValidPhoto: true };
    const missingPhoto = { certificateNumber: 'E-202', hasValidPhoto: false };
    const missingBoth = { certificateNumber: null, hasValidPhoto: false };

    expect(matchesELegVaultFilter(complete, 'all')).toBe(true);
    expect(matchesELegVaultFilter(complete, 'missing-photo')).toBe(false);
    expect(matchesELegVaultFilter(complete, 'missing-cert')).toBe(false);

    expect(matchesELegVaultFilter(whitespaceCert, 'missing-cert')).toBe(true);
    expect(matchesELegVaultFilter(whitespaceCert, 'missing-photo')).toBe(false);

    expect(matchesELegVaultFilter(missingPhoto, 'missing-photo')).toBe(true);
    expect(matchesELegVaultFilter(missingPhoto, 'missing-cert')).toBe(false);

    expect(matchesELegVaultFilter(missingBoth, 'missing-photo')).toBe(true);
    expect(matchesELegVaultFilter(missingBoth, 'missing-cert')).toBe(true);
  });

  it('evaluates strictly per leg so a photo on one leg does not satisfy another leg', () => {
    const mixedLegs = [
      { certificateNumber: 'E-100', hasValidPhoto: true },
      { certificateNumber: 'E-101', hasValidPhoto: false },
    ];
    expect(rowMatchesELegVaultFilter(mixedLegs, 'missing-photo')).toBe(true);
    expect(rowMatchesELegVaultFilter(mixedLegs, 'missing-cert')).toBe(false);

    const completeLegs = [
      { certificateNumber: 'E-100', hasValidPhoto: true },
      { certificateNumber: 'E-101', hasValidPhoto: true },
    ];
    expect(rowMatchesELegVaultFilter(completeLegs, 'missing-photo')).toBe(false);
    expect(rowMatchesELegVaultFilter(completeLegs, 'missing-cert')).toBe(false);
  });

  it('treats refused, SVG, unsupported MIME, and corrupt attachments as missing with a reason', () => {
    expect(
      validateELegAttachmentIntegrity({ mimeType: 'image/png', dataUrl: VALID_PNG_DATA_URL })
    ).toEqual({ valid: true });

    expect(
      validateELegAttachmentIntegrity({ mimeType: 'image/jpeg', dataUrl: VALID_JPEG_DATA_URL })
    ).toEqual({ valid: true });

    const svgResult = validateELegAttachmentIntegrity({
      mimeType: 'image/svg+xml',
      dataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    });
    expect(svgResult.valid).toBe(false);
    expect(svgResult.reason).toBeTruthy();

    const badMime = validateELegAttachmentIntegrity({
      mimeType: 'application/pdf',
      dataUrl: VALID_PNG_DATA_URL,
    });
    expect(badMime.valid).toBe(false);
    expect(badMime.reason).toContain('application/pdf');

    const corruptBytes = validateELegAttachmentIntegrity({
      mimeType: 'image/png',
      dataUrl: 'data:image/png;base64,bm90LWFuLWltYWdl',
    });
    expect(corruptBytes.valid).toBe(false);
    expect(corruptBytes.reason).toBeTruthy();

    const emptyData = validateELegAttachmentIntegrity({
      mimeType: 'image/png',
      dataUrl: '',
    });
    expect(emptyData.valid).toBe(false);
    expect(emptyData.reason).toBeTruthy();
  });

  it('computes live row counts matching the filtered rows', () => {
    const rows = [
      [{ certificateNumber: 'E-1', hasValidPhoto: true }], // complete
      [
        { certificateNumber: 'E-2', hasValidPhoto: true },
        { certificateNumber: 'E-3', hasValidPhoto: false },
      ], // missing photo on leg 2
      [{ certificateNumber: '  ', hasValidPhoto: true }], // missing cert
      [{ certificateNumber: '', hasValidPhoto: false }], // missing both
      [], // no earned legs yet
    ];

    expect(countELegVaultFilterRows(rows)).toEqual({
      all: 5,
      missingPhoto: 2,
      missingCert: 2,
    });
  });

  it('rejects truncated base64 payloads and validates magic bytes in O(1) prefix', () => {
    const truncated = validateELegAttachmentIntegrity({
      mimeType: 'image/png',
      dataUrl: 'data:image/png;base64,iVB',
    });
    expect(truncated.valid).toBe(false);
    expect(truncated.reason).toBeTruthy();

    const nonBase64 = validateELegAttachmentIntegrity({
      mimeType: 'image/png',
      dataUrl: 'data:image/png,raw-not-base64',
    });
    expect(nonBase64.valid).toBe(false);
    expect(nonBase64.reason).toBeTruthy();
  });

  it('rejects declared MIME mismatch against actual raster magic bytes', () => {
    // Valid JPEG magic bytes (\xFF\xD8\xFF\xE0...) declared as image/png.
    const spoofed = validateELegAttachmentIntegrity({
      mimeType: 'image/png',
      dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/',
    });
    expect(spoofed.valid).toBe(false);
    expect(spoofed.reason).toMatch(/mismatch/i);

    // Same bypass when attachment.mimeType is omitted but data URL header lies.
    const headerSpoofed = validateELegAttachmentIntegrity({
      dataUrl: 'data:image/png;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/',
    });
    expect(headerSpoofed.valid).toBe(false);
    expect(headerSpoofed.reason).toMatch(/mismatch/i);
  });
});
