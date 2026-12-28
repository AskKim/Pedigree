/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: inspect the ZIP manifest and merge the reviewed import into the workspace.
 * PART 2 — FOR AI / DEVELOPERS: the diagnostics inspector and the merge button with its running progress.
 */
import { useId } from 'react';
import { CLASSES } from '../hub/hubClasses';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
} from 'lucide-react';
import type {
  ExternalImporterBindings,
} from './useExternalImporterBindings';

type ImportCommitSectionProps = Pick<
  ExternalImporterBindings,
  | 'showDiagnostics'
  | 'setShowDiagnostics'
  | 'copiedReport'
  | 'manualCopyDiagnostic'
  | 'isImporting'
  | 'importAndOptimizePhotos'
  | 'photoProgress'
  | 'preview'
  | 'handleCopyDiagnostic'
  | 'commitImportPreview'
  | 'hasImportableRecords'
  | 'markNewPedigreePending'
  | 'setMarkNewPedigreePending'
>;
export function ImportCommitSection(props: ImportCommitSectionProps) {
  const { showDiagnostics, setShowDiagnostics, copiedReport, manualCopyDiagnostic, isImporting, importAndOptimizePhotos, photoProgress, preview, handleCopyDiagnostic, commitImportPreview, hasImportableRecords, markNewPedigreePending, setMarkNewPedigreePending } = props;
  const pendingPedigreeId = useId();

  if (!preview) return null;

  // Breedings and care rows in the file. A weight is not one of them, so they only get a clause
  // when the file brings at least one: a zero here reads as if nothing is coming.
  const animalWord = preview.animals.length === 1 ? 'Animal' : 'Animals';
  const fileRecordCount = preview.breedings.length + preview.careLogs.length;
  const tableCount = preview.diagnostics.length;

  return (
    <>
          {/* Privacy-Safe ZIP Manifest & Column Header QA Inspector */}
          <div className={`${CLASSES.a} ${CLASSES.m} overflow-hidden`}>
            <button
              type="button"
              aria-expanded={showDiagnostics}
              onClick={() => setShowDiagnostics((v) => !v)}
              className={`w-full min-h-[44px] px-3.5 py-2.5 ${CLASSES.v} flex items-center justify-between hover:bg-[var(--workspace-subtle)] transition-colors`}
            >
              <span>
                View file details and column names ({tableCount} table
                {tableCount === 1 ? '' : 's'})
              </span>
              {showDiagnostics ? (
                <ChevronUp className="w-4 h-4 text-[var(--workspace-muted)]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[var(--workspace-muted)]" />
              )}
            </button>

            {showDiagnostics && (
              <div className="p-3.5 border-t border-[var(--workspace-border)] space-y-2.5 text-base">
                <div className="flex items-center justify-between gap-2">
                  <span className={CLASSES.b}>
                    File names and column names only. No animal details.
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyDiagnostic}
                    className={`${CLASSES.G} border ${CLASSES.d} ${CLASSES.v} inline-flex items-center gap-1 hover:bg-[var(--workspace-subtle)] shrink-0`}
                  >
                    {copiedReport ? (
                      <>
                        <Check className="w-3 h-3 text-[var(--workspace-sage)]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copy file details
                      </>
                    )}
                  </button>
                </div>

                {manualCopyDiagnostic ? (
                  <div className="space-y-1.5">
                    <p role="status" className="text-base text-[var(--workspace-terracotta)] font-medium">
                      Copy is blocked in this browser. Tap the box below, then copy the text.
                    </p>
                    <textarea
                      readOnly
                      aria-label="File details text"
                      value={preview.schemaDiagnosticReport}
                      onFocus={(e) => e.currentTarget.select()}
                      onClick={(e) => e.currentTarget.select()}
                      rows={8}
                      className={`w-full p-2.5 ${CLASSES.A} ${CLASSES.a} font-mono text-[11px]`}
                    />
                  </div>
                ) : (
                  <pre
                    role="region"
                    tabIndex={0}
                    aria-label="Schema diagnostic report"
                    className={`max-h-48 overflow-auto p-2.5 ${CLASSES.A} ${CLASSES.a} font-mono text-[11px] whitespace-pre-wrap scrollbar-themed`}
                  >
                    {preview.schemaDiagnosticReport}
                  </pre>
                )}
              </div>
            )}
          </div>

          {preview.animals.length > 0 && (
            <div className={`${CLASSES.a} ${CLASSES.m} px-3.5 py-2.5 flex items-start gap-2.5`}>
              <input
                id={pendingPedigreeId}
                type="checkbox"
                checked={markNewPedigreePending}
                onChange={(e) => setMarkNewPedigreePending(e.target.checked)}
                className="mt-1 h-5 w-5 accent-[var(--workspace-sage)]"
              />
              <label
                htmlFor={pendingPedigreeId}
                className="min-h-11 flex flex-col justify-center cursor-pointer text-xs text-[var(--workspace-ink)]"
              >
                <span className="font-medium">
                  Mark newly imported animals as waiting on paper pedigree
                </span>
                <span className="text-[var(--workspace-muted)]">
                  Applies only to newly created animals; existing matched animals are left unchanged.
                </span>
              </label>
            </div>
          )}

          <button
            type="button"
            disabled={!hasImportableRecords || isImporting}
            onClick={() => {
              void commitImportPreview();
            }}
            className={`w-full min-h-[44px] px-5 py-2.5 rounded-xl ${CLASSES.r} ${CLASSES.o} hover:opacity-95 disabled:opacity-40 disabled:pointer-events-none transition-opacity`}
          >
            {isImporting
              ? photoProgress
                ? `Optimizing Photos (${photoProgress.completed}/${photoProgress.total}) & Merging...`
                : 'Merging Into Local SQLite...'
              : `Merge ${preview.animals.length} ${animalWord}${
                  preview.conflicts.length > 0
                    ? ` (${preview.conflicts.length} Conflict Choices Applied)`
                    : ''
                }${
                  importAndOptimizePhotos && preview.stagedPhotos.length > 0
                    ? `, ${preview.stagedPhotos.length} Optimized Photos`
                    : ''
                }${fileRecordCount > 0 ? ` & ${fileRecordCount} Records` : ''} Into This App`}
          </button>
    </>
  );
}
