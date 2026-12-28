/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Pure filter and attachment-integrity checks for the E-Legs screen
 * ("All", "Missing Photo", "Missing Cert #") evaluated strictly per leg.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Zero React/DOM imports. Reuses `isSvgImageInput`, `sanitizeSafeRasterImageDataUrl`, and
 * `rasterMimeTypeFromBytes` from `inputSanitization.ts` so refused or corrupt attachments are
 * treated as missing and carry a plain-language reason.
 */

import {
  isSvgImageInput,
  rasterMimeTypeFromBytes,
  sanitizeSafeRasterImageDataUrl,
} from './inputSanitization';

export type ELegVaultFilter = 'all' | 'missing-photo' | 'missing-cert';

export interface ELegCheckable {
  certificateNumber?: string | null;
  hasValidPhoto: boolean;
}

export interface ELegAttachmentCandidate {
  mimeType?: string | null;
  dataUrl?: string | null;
  thumbnailDataUrl?: string | null;
}

export interface ELegAttachmentCheckResult {
  valid: boolean;
  reason?: string;
}

const ALLOWED_RASTER_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/avif',
]);

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeDataUrlHeaderBytes(dataUrl: string, maxBytes = 16): Uint8Array | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return null;
  const header = dataUrl.slice(0, commaIdx).toLowerCase();
  if (!header.includes(';base64')) return null;

  // Inspect only a small leading slice so multi-megabyte data URLs are checked in O(1) time.
  const charsNeeded = Math.ceil(maxBytes / 3) * 4;
  const rawPrefix = dataUrl.slice(commaIdx + 1, commaIdx + 1 + charsNeeded * 3);
  const compact = rawPrefix.replace(/\s+/g, '');
  const alignedLen = Math.floor(Math.min(compact.length, charsNeeded) / 4) * 4;
  if (alignedLen < 4) return null;

  const sample = compact.slice(0, alignedLen);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(sample)) return null;

  const out: number[] = [];
  for (let i = 0; i < sample.length; i += 4) {
    const c1 = sample[i];
    const c2 = sample[i + 1];
    const c3 = sample[i + 2];
    const c4 = sample[i + 3];
    const e1 = BASE64_ALPHABET.indexOf(c1);
    const e2 = BASE64_ALPHABET.indexOf(c2);
    const e3 = c3 === '=' ? -1 : BASE64_ALPHABET.indexOf(c3);
    const e4 = c4 === '=' ? -1 : BASE64_ALPHABET.indexOf(c4);
    if (e1 < 0 || e2 < 0 || (c3 !== '=' && e3 < 0) || (c4 !== '=' && e4 < 0)) {
      return null;
    }
    out.push((e1 << 2) | (e2 >> 4));
    if (e3 >= 0) out.push(((e2 & 15) << 4) | (e3 >> 2));
    if (e4 >= 0) out.push(((e3 & 3) << 6) | e4);
  }
  return new Uint8Array(out);
}

/** Validates one certificate photo attachment against MIME, SVG, data-URL, and magic-byte checks. */
export function validateELegAttachmentIntegrity(
  attachment: ELegAttachmentCandidate | null | undefined
): ELegAttachmentCheckResult {
  if (!attachment) {
    return { valid: false, reason: 'No certificate photo attached.' };
  }

  const declaredMime = (attachment.mimeType ?? '').trim().toLowerCase();
  const rawPrimary = (attachment.dataUrl ?? '').trim();
  const rawThumb = (attachment.thumbnailDataUrl ?? '').trim();
  const candidateUrl = rawPrimary || rawThumb;

  if (!candidateUrl) {
    return { valid: false, reason: 'Certificate photo data is missing.' };
  }

  if (isSvgImageInput(declaredMime) || isSvgImageInput(candidateUrl)) {
    return { valid: false, reason: 'SVG files are not accepted as certificate photos.' };
  }

  if (declaredMime && !ALLOWED_RASTER_MIMES.has(declaredMime)) {
    return { valid: false, reason: `Unsupported photo format (${declaredMime}).` };
  }

  const safeUrl = sanitizeSafeRasterImageDataUrl(candidateUrl);
  if (!safeUrl) {
    return { valid: false, reason: 'Certificate photo was refused or uses an invalid data URL.' };
  }

  const headerBytes = decodeDataUrlHeaderBytes(safeUrl);
  const detectedMime = headerBytes ? rasterMimeTypeFromBytes(headerBytes) : null;
  if (!detectedMime) {
    return { valid: false, reason: 'Certificate photo file appears corrupt or unreadable.' };
  }

  const normalizedDeclared = declaredMime === 'image/jpg' ? 'image/jpeg' : declaredMime;
  if (normalizedDeclared && normalizedDeclared !== detectedMime) {
    return {
      valid: false,
      reason: `Certificate photo format mismatch (declared ${declaredMime}, actual ${detectedMime}).`,
    };
  }

  const headerMimeMatch = /^data:([^;,]+)/i.exec(safeUrl);
  const rawDataUrlMime = headerMimeMatch ? headerMimeMatch[1].trim().toLowerCase() : '';
  const normalizedDataUrlMime = rawDataUrlMime === 'image/jpg' ? 'image/jpeg' : rawDataUrlMime;
  if (normalizedDataUrlMime && normalizedDataUrlMime !== detectedMime) {
    return {
      valid: false,
      reason: `Certificate photo format mismatch (declared ${rawDataUrlMime}, actual ${detectedMime}).`,
    };
  }

  return { valid: true };
}

/** Checks whether a single leg matches the selected E-Legs missing-details filter. */
export function matchesELegVaultFilter(item: ELegCheckable, mode: ELegVaultFilter): boolean {
  if (mode === 'missing-photo') return !item.hasValidPhoto;
  if (mode === 'missing-cert') return !(item.certificateNumber ?? '').trim();
  return true;
}

/** True when any leg belonging to a row matches the selected filter mode. */
export function rowMatchesELegVaultFilter(
  legs: ReadonlyArray<ELegCheckable>,
  mode: ELegVaultFilter
): boolean {
  if (mode === 'all') return true;
  return legs.some((leg) => matchesELegVaultFilter(leg, mode));
}

export interface ELegVaultFilterCounts {
  all: number;
  missingPhoto: number;
  missingCert: number;
}

/** Counts rows matching each E-Legs quick filter so chip labels always match the rendered list. */
export function countELegVaultFilterRows(
  rows: ReadonlyArray<ReadonlyArray<ELegCheckable>>
): ELegVaultFilterCounts {
  let missingPhoto = 0;
  let missingCert = 0;
  for (const legs of rows) {
    if (rowMatchesELegVaultFilter(legs, 'missing-photo')) missingPhoto += 1;
    if (rowMatchesELegVaultFilter(legs, 'missing-cert')) missingCert += 1;
  }
  return {
    all: rows.length,
    missingPhoto,
    missingCert,
  };
}
