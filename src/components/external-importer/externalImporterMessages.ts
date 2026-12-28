/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Plain keeper sentences and receipt row counts for an external import.
 * PART 2 — FOR AI / DEVELOPERS: Extracted module; see parent panel/hook for wiring.
 */

import type { LikelyMatchChoice } from '../../domain/importers/conflictResolver';
import type { PlatformImportPreview } from '../../domain/importers/importerTypes';

/**
 * The one refusals this app writes for a file it could not read. A keeper may read these: each names
 * what is wrong and what to try. Anything else — a browser NotReadableError, a worker Invalid
 * zip, a stack — is replaced below by a sentence that says the same in the app's own words.
 */
const READER_OWNED_REFUSALS: readonly RegExp[] = [
  /^CSV ends inside a quoted field opened on row \d+/,
  /^Spreadsheet table ends inside a quoted field opened on row \d+/,
  /^File ".+" is empty \(\d+ bytes\) and cannot be imported\.$/,
  /^Text table is over the \d+ MB limit and cannot be imported\.$/,
  /^Spreadsheet table exceeds the [\d,]+-row safety limit\.$/,
];

/** Ids of likely-match rows the keeper left on Skip (the starting choice). */
export const likelyMatchSkippedIds = (
  matches: { animalId: string }[] | undefined,
  choices: Record<string, LikelyMatchChoice>
) => new Set((matches ?? []).filter((m) => choices[m.animalId] !== 'import').map((m) => m.animalId));

export type ExternalImportFailureStage = 'stage' | 'parse' | 'template' | 'commit';

/**
 * One sentence a keeper can read for a failed import step, and never a parser message.
 *
 * The quoted-field refusal is kept because it names the row the file stopped on; every other
 * failure is answered with the app's own words, because a browser or worker message (The requested
 * file could not be read or Invalid zip data) tells a keeper nothing they can act on.
 */
export function describeExternalImportFailure(
  stage: ExternalImportFailureStage,
  fileName: string,
  err: unknown
): string {
  const raw = err instanceof Error ? err.message : '';
  if (stage === 'parse' && READER_OWNED_REFUSALS.some((pattern) => pattern.test(raw))) {
    if (/is empty \(\d+ bytes\)/.test(raw)) {
      return `${raw} Pick a file that has data in it, then try again.`;
    }
    if (/^Text table is over /.test(raw)) {
      return `${raw} Split it into smaller files, then try again.`;
    }
    return `${raw} Open the file in a spreadsheet app and fix that row, then try again.`;
  }
  const named = fileName ? `"${fileName}"` : 'That file';
  if (stage === 'parse' && raw === 'Not a table, JSON pedigree or CSV file') {
    return `${named} is not a table, JSON pedigree or CSV, so Import from a file cannot import it. Nothing in your records were changed. Pick a CSV, TSV, JSON or ZIP file instead.`;
  }
  const newerSchema =
    stage === 'parse'
      ? /written by a newer version of the app \(schema v(\d+); this build reads up to v(\d+)\)/i.exec(raw)
      : null;
  if (newerSchema) {
    return `${named} was written by a newer version of the app (schema v${newerSchema[1]}; this build reads up to v${newerSchema[2]}). Update the app, then open the file again. Nothing in your records were changed.`;
  }
  switch (stage) {
    case 'stage':
      return `Could not read ${named} from this device. Pick the file again, or copy it to this device first.`;
    case 'parse':
      if (/\.vault\.zip$|^pedigree-(?:full-|pre-upgrade-|recovery-)?backup-.*\.(?:json|zip)$|^pedigree-(?:archive|photos)-.*\.zip$/i.test(fileName)) {
        return `${named} is a damaged Backup Copy from this app: it cannot be read. Nothing in your records were changed. If you have another Backup Copy, pick that one.`;
      }
      return `Could not read ${named} as a spreadsheet: no readable table or JSON pedigree was found. Open it in a spreadsheet app to check it saves as CSV, then try again.`;
    case 'template':
      return 'Could not save the starter spreadsheet to this device. Try the download again.';
    default:
      return `The import of ${named} did not finish. Look at your herd to see what arrived, then try the file again if anything is missing.`;
  }
}

/** What one merge receipt shows, in the order a keeper reads it. */
export interface ExternalImportReceipt {
  platformName: string;
  fileRows: number;
  rowsRead: number;
  rowsRefused: number;
  rowsAdded: number;
  rowsMatched: number;
  rowsRepeated: number;
  rowsSkipped: number;
  rowsLeftOutByDateWindow: number;
  sampleRemovedNote: string;
  ownHerdCsv: boolean;
  batchId?: string;
}

function sumAnimalTableRows(preview: PlatformImportPreview, readRows: boolean): number {
  const tables = preview.diagnostics.filter(
    (table) => table.classification === 'animals' && typeof table.animalsRead === 'number'
  );
  return tables.length > 0
    ? tables.reduce((total, table) => total + (readRows ? table.animalsRead ?? 0 : table.rowCount), 0)
    : preview.animals.length;
}

/** Every data row in the file's animal table; falls back to the animal count when rows are not counted. */
export const countImportFileRows = (preview: PlatformImportPreview): number =>
  sumAnimalTableRows(preview, false);

/** Animal rows the reader took from the file. */
export const countImportRowsRead = (preview: PlatformImportPreview): number =>
  sumAnimalTableRows(preview, true);

/** Rows in a table that named no animal and were left behind by the reader, not date-window rows. */
export function countSkippedImportRows(preview: PlatformImportPreview): number {
  return Math.max(
    0,
    countImportFileRows(preview) -
      countImportRowsRead(preview) -
      (preview.csvDateWindowLeftOutCount ?? 0) -
      (preview.duplicateRowsDropped ?? 0)
  );
}

/** The receipt's plain sentence for the rows that did not become animals. */
export function describeImportLeftOutRows(
  rowsSkipped: number,
  rowsLeftOutByDateWindow: number
): string {
  const rowWord = (count: number) => (count === 1 ? 'row' : 'rows');
  if (rowsLeftOutByDateWindow > 0) {
    const total = rowsSkipped + rowsLeftOutByDateWindow;
    if (rowsSkipped === 0) {
      return `Left out: ${total} ${rowWord(total)} — outside the date window, so ${
        total === 1 ? 'it was' : 'they were'
      } left out.`;
    }
    return `Left out: ${total} ${rowWord(total)} — ${rowsLeftOutByDateWindow} outside the date window, and ${rowsSkipped} had no animal name or ear tag.`;
  }
  if (rowsSkipped === 0) {
    return 'Left out: 0 rows — every row had an animal name or ear tag.';
  }
  return rowsSkipped === 1
    ? 'Left out: 1 row — no animal name or ear tag, so it was skipped.'
    : `Left out: ${rowsSkipped} rows — no animal name or ear tag, so they were skipped.`;
}
