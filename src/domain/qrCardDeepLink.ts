/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Checks that a scanned cage-card QR code points to an animal or cage inside this app, and blocks unsafe or outside links.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure TypeScript QR card deep-link validator & parser (`src/domain/qrCardDeepLink.ts`).
 *
 * Wraps `parseAppDeepLinkParams` from `./deepLinkRoutes` rather than reimplementing query parsing.
 * Zero DOM or React imports so unit tests and native wrappers share the exact same checks.
 */

import { parseAppDeepLinkParams } from './deepLinkRoutes';

export const MAX_QR_DEEP_LINK_LENGTH = 512;

export type ParsedQrCardLink =
  | { kind: 'animal'; animalId: string; species?: string }
  | { kind: 'cage'; cageId: string; species?: string }
  | { kind: 'invalid'; reason: string };

const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/;
const SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const HTTP_SCHEME_PATTERN = /^https?:/i;
const INVALID_LINK_REASON = 'That link is not a valid cage-card or animal link for this app.';

/**
 * Validates and parses a raw scanned QR payload or pasted deep link for this app.
 * Accepts only same-origin `http(s):` URLs (when `expectedOrigin` is supplied), `?query`, or
 * `route=...` query strings targeting an animal (`route=herd&animalId=...`) or cage
 * (`route=dashboard&cageId=...`).
 */
export function parseAppQrDeepLink(rawValue: string, expectedOrigin?: string): ParsedQrCardLink {
  if (typeof rawValue !== 'string' || CONTROL_CHAR_PATTERN.test(rawValue)) {
    return { kind: 'invalid', reason: INVALID_LINK_REASON };
  }
  const trimmed = rawValue.trim();
  if (!trimmed || trimmed.length > MAX_QR_DEEP_LINK_LENGTH) {
    return { kind: 'invalid', reason: INVALID_LINK_REASON };
  }
  if (trimmed.startsWith('//')) {
    return { kind: 'invalid', reason: INVALID_LINK_REASON };
  }
  if (SCHEME_PATTERN.test(trimmed) && !HTTP_SCHEME_PATTERN.test(trimmed)) {
    return { kind: 'invalid', reason: INVALID_LINK_REASON };
  }

  let search = '';
  if (HTTP_SCHEME_PATTERN.test(trimmed)) {
    let url: URL;
    try {
      url = new URL(trimmed);
    } catch {
      return { kind: 'invalid', reason: INVALID_LINK_REASON };
    }
    if (url.username || url.password) {
      return { kind: 'invalid', reason: INVALID_LINK_REASON };
    }
    if (expectedOrigin && url.origin !== expectedOrigin) {
      return { kind: 'invalid', reason: 'That link belongs to a different website, not this app.' };
    }
    search = url.search;
  } else if (trimmed.startsWith('?') || trimmed.startsWith('route=')) {
    search = trimmed.startsWith('?') ? trimmed : `?${trimmed}`;
  } else {
    return { kind: 'invalid', reason: INVALID_LINK_REASON };
  }

  // Reject malformed percent-encoding and decoded control characters without letting decode errors escape.
  let decodedSearch = '';
  try {
    decodedSearch = decodeURIComponent(search.replace(/\+/g, ' '));
  } catch {
    return { kind: 'invalid', reason: INVALID_LINK_REASON };
  }
  if (CONTROL_CHAR_PATTERN.test(decodedSearch)) {
    return { kind: 'invalid', reason: INVALID_LINK_REASON };
  }

  const parsed = parseAppDeepLinkParams(search);
  if (parsed.route === 'herd' && parsed.animalId) {
    return {
      kind: 'animal',
      animalId: parsed.animalId,
      ...(parsed.species ? { species: parsed.species } : {}),
    };
  }
  if (parsed.route === 'dashboard' && parsed.cageId) {
    return {
      kind: 'cage',
      cageId: parsed.cageId,
      ...(parsed.species ? { species: parsed.species } : {}),
    };
  }

  return { kind: 'invalid', reason: INVALID_LINK_REASON };
}
