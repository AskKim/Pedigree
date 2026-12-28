/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: map the spreadsheet columns and check the parent links and device fit.
 * PART 2 — FOR AI / DEVELOPERS: the column mapper, the unresolved sire/dam links and the capability caution.
 */
import { CLASSES } from '../hub/hubClasses';
import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  FileSpreadsheet,
  RotateCcw,
} from 'lucide-react';
import {
  evaluateWorkloadForTier,
} from '../../domain/deviceCapability';
import {
  CSV_TARGET_FIELD_OPTIONS,
  makeCsvColumnOverrideKey,
} from '../../domain/importers/csvColumnMapper';
import {
  applyMappingRecipe,
  deleteMappingRecipe,
  loadMappingRecipes,
  MAX_RECIPE_NAME_LENGTH,
  saveMappingRecipes,
  upsertMappingRecipe,
  type CsvMappingRecipe,
} from '../../domain/importers/csvMappingRecipes';
import { isOwnHerdRosterExportPreview } from './ownHerdRosterExport';
import type {
  ExternalImporterBindings,
} from './useExternalImporterBindings';

type ImportMappingSectionProps = Pick<
  ExternalImporterBindings,
  | 'snapshot'
  | 'deviceCapabilityAssessment'
  | 'baseId'
  | 'csvColumnMapping'
  | 'setCsvColumnMapping'
  | 'createPlaceholdersForUnlinked'
  | 'setCreatePlaceholdersForUnlinked'
  | 'importAndOptimizePhotos'
  | 'importPreset'
  | 'setImportPreset'
  | 'preview'
  | 'previewDataIntegritySummary'
  | 'handleCsvColumnSelectionChange'
>;
const SEMIBOLD_INK = CLASSES.h;

export function ImportMappingSection(props: ImportMappingSectionProps) {
  const { snapshot, deviceCapabilityAssessment, baseId, csvColumnMapping, setCsvColumnMapping, createPlaceholdersForUnlinked, setCreatePlaceholdersForUnlinked, importAndOptimizePhotos, importPreset, setImportPreset, preview, previewDataIntegritySummary, handleCsvColumnSelectionChange } = props;
  const [showSelfExportColumns, setShowSelfExportColumns] = useState(false);
  const [recipes, setRecipes] = useState<CsvMappingRecipe[]>(() => loadMappingRecipes());
  const [selectedRecipeId, setSelectedRecipeId] = useState('');
  const [showSaveRecipeForm, setShowSaveRecipeForm] = useState(false);
  const [recipeNameInput, setRecipeNameInput] = useState('');
  const [recipeError, setRecipeError] = useState('');
  const [recipeNotice, setRecipeNotice] = useState('');
  const [confirmDeleteRecipeId, setConfirmDeleteRecipeId] = useState<string | null>(null);
  const cancelDeleteBtnRef = useRef<HTMLButtonElement | null>(null);
  const recipeNameInputRef = useRef<HTMLInputElement | null>(null);
  const fieldLabels = new Map(CSV_TARGET_FIELD_OPTIONS.map((option) => [option.key, option.label]));
  const stagedFileKey = preview ? preview.archiveNames.join('|') : '';

  useEffect(() => {
    setShowSelfExportColumns(false);
    setRecipeNotice('');
    setRecipeError('');
    setConfirmDeleteRecipeId(null);
  }, [stagedFileKey]);

  useEffect(() => {
    if (confirmDeleteRecipeId) {
      cancelDeleteBtnRef.current?.focus();
    }
  }, [confirmDeleteRecipeId]);

  useEffect(() => {
    if (showSaveRecipeForm) {
      recipeNameInputRef.current?.focus();
    }
  }, [showSaveRecipeForm]);

  if (!preview) return null;
  const animalWord = preview.animals.length === 1 ? 'Animal' : 'Animals';

  return (
    <>
          {/* Interactive Spreadsheet Column-Mapping Preview (Non-HerdBoss CSV/TSV) */}
          {preview.csvTables && preview.csvTables.length > 0 && (() => {
            const totalCols = preview.csvTables.reduce((sum, t) => sum + t.columns.length, 0);
            const rebuiltCols = preview.csvTables.reduce(
              (sum, t) => sum + t.columns.filter((c) => c.rebuiltByApp).length,
              0
            );
            const unmappedCols = preview.csvTables.reduce(
              (sum, t) => sum + t.columns.filter((c) => !c.assignedField && !c.rebuiltByApp).length,
              0
            );
            const dataCols = totalCols - rebuiltCols;
            const matchedCols = dataCols - unmappedCols;
            const unmappedNames = Array.from(
              new Set(
                preview.csvTables.flatMap((t) =>
                  t.columns
                    .filter((c) => !c.assignedField && !c.rebuiltByApp)
                    .map((c) => c.header)
                )
              )
            );
            const rebuiltNames = Array.from(
              new Set(
                preview.csvTables.flatMap((t) =>
                  t.columns.filter((c) => c.rebuiltByApp).map((c) => c.header)
                )
              )
            );
            const weightHint = preview.csvTables
              .flatMap((t) => t.columns)
              .find((c) => c.assignedField === 'weight' && c.weightUnitHint);
            const hasUserOverrides = Object.keys(csvColumnMapping).length > 0;
            const isSelfExport = isOwnHerdRosterExportPreview(preview, csvColumnMapping);
            const showFullColumnList = !isSelfExport || showSelfExportColumns;
            const identityOptions = CSV_TARGET_FIELD_OPTIONS.filter((o) => o.group === 'identity');
            const pedigreeOptions = CSV_TARGET_FIELD_OPTIONS.filter((o) => o.group === 'pedigree');
            const detailOptions = CSV_TARGET_FIELD_OPTIONS.filter((o) => o.group === 'details');

            return (
              <div
                role="region"
                aria-label="Spreadsheet Column Mapping"
                className={`p-4 ${CLASSES.m} border border-[var(--workspace-sage)]/60 space-y-3 text-base`}
              >
                <div className={`${CLASSES.L} gap-2`}>
                  <div className="flex items-start gap-2.5">
                    <FileSpreadsheet
                      className={`w-4 h-4 ${CLASSES.n} mt-0.5`}
                      aria-hidden="true"
                    />
                    <div className="space-y-0.5">
                      <div className={SEMIBOLD_INK}>
                        {unmappedCols > 0
                          ? `We matched ${matchedCols} of ${totalCols} columns — map the remaining ${unmappedCols}`
                          : rebuiltCols > 0
                            ? `All ${totalCols} columns are accounted for: ${matchedCols} mapped, ${rebuiltCols} rebuilt by the app.`
                            : `All ${totalCols} columns are mapped.`}
                      </div>
                      <p className={CLASSES.b}>
                        The app matched what it could; leave these columns as they are unless one
                        is wrong.
                      </p>
                      {(weightHint || unmappedNames.length > 0 || rebuiltNames.length > 0) && (
                        <p className={CLASSES.b}>
                          {weightHint
                            ? `Reading “${weightHint.header}” as ${
                                weightHint.weightUnitHint === 'kg'
                                  ? 'kilograms'
                                  : weightHint.weightUnitHint === 'g'
                                    ? 'grams'
                                    : 'pounds'
                              }; stored as pounds. Re-map the column to change it.`
                            : ''}
                          {unmappedNames.length > 0
                            ? `${weightHint ? ' ' : ''}Not imported: ${unmappedNames.join(', ')}.`
                            : ''}
                          {rebuiltNames.length > 0
                            ? `${weightHint || unmappedNames.length > 0 ? ' ' : ''}Rebuilt by the app: ${rebuiltNames.join(', ')}.`
                            : ''}
                        </p>
                      )}
                    </div>
                  </div>
                  {hasUserOverrides && (
                    <button
                      type="button"
                      onClick={() => setCsvColumnMapping({})}
                      className={`${CLASSES.G} border ${CLASSES.d} ${CLASSES.v} ${CLASSES.y} gap-1 shrink-0`}
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      Reset Auto-Mapping
                    </button>
                  )}
                </div>

                {isSelfExport && (
                  <div className={`p-3 rounded-lg bg-[var(--workspace-sage-tint)] border border-[var(--workspace-sage)]/50 ${CLASSES.s}`}>
                    <p className={CLASSES.x}>
                      <strong>This file is the app's own herd roster export.</strong> Use Merge{' '}
                      {preview.animals.length} {animalWord} Into This App below; the column list is still
                      here if you want to check it.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        aria-expanded={showSelfExportColumns}
                        onClick={() => setShowSelfExportColumns((v) => !v)}
                        className={`${CLASSES.G} border ${CLASSES.d} text-base ${CLASSES.B}`}
                      >
                        {showSelfExportColumns
                          ? `Hide ${totalCols} columns`
                          : `View ${totalCols} columns`}
                      </button>
                    </div>
                  </div>
                )}

                {(() => {
                  const availableHeaders = Array.from(
                    new Set(preview.csvTables!.flatMap((t) => t.columns.map((c) => c.header)))
                  );
                  const entryPaths = preview.csvTables!.map((t) => t.entryPath);
                  const selectedRecipe =
                    recipes.find((r) => r.id === selectedRecipeId) ?? recipes[0] ?? null;
                  const recipeSelectId = `${baseId}-mapping-recipe-select`;
                  const recipeNameId = `${baseId}-mapping-recipe-name`;
                  return (
                    <div className="rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] p-3 space-y-2.5">
                      <div className="flex flex-wrap items-end gap-2">
                        {recipes.length > 0 && (
                          <div className="flex-1 min-w-[180px] space-y-1">
                            <label
                              htmlFor={recipeSelectId}
                              className="block text-xs font-medium text-[var(--workspace-muted)]"
                            >
                              Saved Mapping Recipes
                            </label>
                            <select
                              id={recipeSelectId}
                              value={selectedRecipe?.id ?? ''}
                              onChange={(e) => {
                                setSelectedRecipeId(e.target.value);
                                setConfirmDeleteRecipeId(null);
                                setRecipeError('');
                              }}
                              className={`w-full min-h-11 ${CLASSES.G} ${CLASSES.e} ${CLASSES.f}`}
                            >
                              {recipes.map((recipe) => (
                                <option key={recipe.id} value={recipe.id}>
                                  {recipe.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                        {selectedRecipe && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                const applied = applyMappingRecipe(
                                  selectedRecipe,
                                  availableHeaders
                                );
                                setRecipeError('');
                                if (applied.matchedCount === 0) {
                                  setRecipeNotice(
                                    `No columns in '${selectedRecipe.name}' matched this file (${applied.skippedHeaders.length} skipped).`
                                  );
                                  return;
                                }
                                const scopedMapping: typeof csvColumnMapping = {};
                                for (const table of preview.csvTables!) {
                                  for (const col of table.columns) {
                                    if (Object.prototype.hasOwnProperty.call(applied.nextMapping, col.header)) {
                                      scopedMapping[makeCsvColumnOverrideKey(table.entryPath, col.header)] =
                                        applied.nextMapping[col.header];
                                    }
                                  }
                                }
                                setCsvColumnMapping(
                                  Object.keys(scopedMapping).length > 0 ? scopedMapping : applied.nextMapping
                                );
                                const colWord = applied.matchedCount === 1 ? 'column' : 'columns';
                                const skippedPart =
                                  applied.skippedHeaders.length > 0
                                    ? ` (${applied.skippedHeaders.length} skipped)`
                                    : '';
                                setRecipeNotice(
                                  `Applied '${selectedRecipe.name}' — matched ${applied.matchedCount} ${colWord}${skippedPart}.`
                                );
                              }}
                              className={`min-h-11 px-3.5 py-2 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold hover:opacity-95 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]`}
                            >
                              Apply
                            </button>
                            {confirmDeleteRecipeId === selectedRecipe.id ? (
                              <div
                                role="group"
                                aria-label={`Confirm deleting ${selectedRecipe.name}`}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') {
                                    e.stopPropagation();
                                    setConfirmDeleteRecipeId(null);
                                  }
                                }}
                                className="flex flex-wrap items-center gap-2"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = deleteMappingRecipe(recipes, selectedRecipe.id);
                                    setRecipes(next);
                                    const saved = saveMappingRecipes(next);
                                    setSelectedRecipeId(next[0]?.id ?? '');
                                    setConfirmDeleteRecipeId(null);
                                    setRecipeNotice(
                                      saved
                                        ? `Deleted '${selectedRecipe.name}'.`
                                        : `Deleted '${selectedRecipe.name}' for this session (storage unavailable).`
                                    );
                                  }}
                                  className="min-h-11 px-3 py-2 rounded-lg bg-[var(--workspace-terracotta)] text-white text-xs font-semibold whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                                >
                                  Confirm delete
                                </button>
                                <button
                                  ref={cancelDeleteBtnRef}
                                  type="button"
                                  onClick={() => setConfirmDeleteRecipeId(null)}
                                  className="min-h-11 px-3 py-2 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-medium whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteRecipeId(selectedRecipe.id)}
                                className="min-h-11 px-3 py-2 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-xs font-medium whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                              >
                                Delete
                              </button>
                            )}
                          </>
                        )}
                        {!showSaveRecipeForm && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowSaveRecipeForm(true);
                              setRecipeError('');
                              setConfirmDeleteRecipeId(null);
                            }}
                            className="min-h-11 px-3 py-2 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-xs font-medium whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                          >
                            Save current mapping
                          </button>
                        )}
                      </div>

                      {showSaveRecipeForm && (() => {
                        const commitSaveRecipe = () => {
                          const res = upsertMappingRecipe(
                            recipes,
                            recipeNameInput,
                            csvColumnMapping,
                            new Date().toISOString(),
                            { entryPaths }
                          );
                          if (!res.ok) {
                            setRecipeError(res.error);
                            return;
                          }
                          setRecipes(res.recipes);
                          const saved = saveMappingRecipes(res.recipes);
                          setSelectedRecipeId(res.recipe.id);
                          setRecipeNameInput('');
                          setShowSaveRecipeForm(false);
                          setRecipeError('');
                          setRecipeNotice(
                            saved
                              ? `${res.updated ? 'Updated' : 'Saved'} '${res.recipe.name}'.`
                              : `${res.updated ? 'Updated' : 'Saved'} '${res.recipe.name}' for this session (storage unavailable).`
                          );
                        };
                        return (
                        <div
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.stopPropagation();
                              setShowSaveRecipeForm(false);
                              setRecipeError('');
                            }
                          }}
                          className="flex flex-wrap items-end gap-2 pt-1"
                        >
                          <div className="flex-1 min-w-[180px] space-y-1">
                            <label
                              htmlFor={recipeNameId}
                              className="block text-xs font-medium text-[var(--workspace-muted)]"
                            >
                              Recipe name
                            </label>
                            <input
                              ref={recipeNameInputRef}
                              id={recipeNameId}
                              type="text"
                              maxLength={MAX_RECIPE_NAME_LENGTH}
                              value={recipeNameInput}
                              onChange={(e) => {
                                setRecipeNameInput(e.target.value);
                                if (recipeError) setRecipeError('');
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitSaveRecipe();
                                }
                              }}
                              placeholder="e.g. Show Entry Sheet"
                              className={`w-full min-h-11 ${CLASSES.G} ${CLASSES.e} ${CLASSES.f}`}
                            />
                          </div>
                          <button
                            type="button"
                            onClick={commitSaveRecipe}
                            className="min-h-11 px-3.5 py-2 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowSaveRecipeForm(false);
                              setRecipeNameInput('');
                              setRecipeError('');
                            }}
                            className="min-h-11 px-3 py-2 rounded-lg border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-medium whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)]"
                          >
                            Cancel
                          </button>
                        </div>
                        );
                      })()}

                      {recipeError && (
                        <p role="alert" className="text-xs font-medium text-[var(--workspace-terracotta)]">
                          {recipeError}
                        </p>
                      )}
                      {recipeNotice && (
                        <p
                          role="status"
                          aria-live="polite"
                          className="text-xs font-medium text-[var(--workspace-ink)]"
                        >
                          {recipeNotice}
                        </p>
                      )}
                    </div>
                  );
                })()}

                {showFullColumnList && (
                <div className="space-y-3">
                  {preview.csvTables.map((table) => {
                    const tableRebuilt = table.columns.filter(
                      (c) => c.rebuiltByApp && !c.assignedField
                    ).length;
                    const tableUnmapped = table.columns.filter(
                      (c) => !c.assignedField && !c.rebuiltByApp
                    ).length;
                    const tableMapped = table.columns.filter((c) => c.assignedField).length;
                    const tableMappedSummary = [
                      `${tableMapped} mapped`,
                      ...(tableRebuilt > 0 ? [`${tableRebuilt} rebuilt by the app`] : []),
                      ...(tableUnmapped > 0 ? [`${tableUnmapped} not imported`] : []),
                    ].join(', ');
                    const sortedCols = [...table.columns].sort((a, b) => {
                      const aUnmapped = a.assignedField || a.rebuiltByApp ? 1 : 0;
                      const bUnmapped = b.assignedField || b.rebuiltByApp ? 1 : 0;
                      return aUnmapped - bUnmapped;
                    });
                    return (
                      <div
                        key={table.entryPath}
                        className={`${CLASSES.O} ${CLASSES.a} overflow-hidden`}
                      >
                        <div className={`px-3 py-2 bg-[var(--workspace-subtle)]/40 border-b border-[var(--workspace-border)] ${CLASSES.s} text-base`}>
                          <span className={`font-mono ${CLASSES.h} truncate`}>
                            {table.entryPath}
                          </span>
                          <span className="text-[var(--workspace-muted)]">
                            {table.rowCount} row{table.rowCount === 1 ? '' : 's'} ·{' '}
                            {table.columns.length} column{table.columns.length === 1 ? '' : 's'}:{' '}
                            {tableMappedSummary}
                          </span>
                        </div>

                        <div className="max-h-72 overflow-y-auto divide-y divide-[var(--workspace-border)] scrollbar-themed">
                          {sortedCols.map((col, colIdx) => {
                            const selectId = `${baseId}-colmap-${table.entryPath}-${colIdx}`;
                            const isMapped = Boolean(col.assignedField);
                            const isRebuilt = Boolean(col.rebuiltByApp && !isMapped);
                            const columnLabel =
                              (col.assignedField && fieldLabels.get(col.assignedField)) || col.header;
                            return (
                              <div
                                key={`${table.entryPath}::${col.header}`}
                                className={`px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                                  !isMapped && !isRebuilt
                                    ? 'bg-[var(--workspace-terracotta-tint)]/40'
                                    : ''
                                }`}
                              >
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <label
                                      htmlFor={isRebuilt ? undefined : selectId}
                                      className={`font-mono ${CLASSES.h} truncate`}
                                    >
                                      {columnLabel}
                                    </label>
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                        isMapped
                                          ? 'bg-[var(--workspace-sage-tint)] text-[var(--workspace-sage)] border border-[var(--workspace-sage)]/40'
                                          : isRebuilt
                                            ? 'bg-[var(--workspace-canvas)] text-[var(--workspace-muted)] border border-[var(--workspace-border)]'
                                            : 'bg-[var(--workspace-terracotta-tint)] text-[var(--workspace-terracotta)] border border-[var(--workspace-terracotta)]/50'
                                      }`}
                                    >
                                      {isMapped
                                        ? col.isUserOverride
                                          ? 'Set by you'
                                          : 'Matched for you'
                                        : isRebuilt
                                          ? 'Rebuilt by the app'
                                          : 'Not mapped yet'}
                                    </span>
                                  </div>
                                  <div className={`${CLASSES.b} break-words`}>
                                    {col.sampleValues.length > 0
                                      ? `Samples: ${col.sampleValues.join(' · ')}`
                                      : 'No sample values in rows'}
                                  </div>
                                </div>

                                {isRebuilt ? (
                                  <p className={`sm:w-60 ${CLASSES.b}`}>
                                    {col.rebuiltByApp}
                                  </p>
                                ) : (
                                  <select
                                    id={selectId}
                                    value={col.assignedField}
                                    onChange={(e) =>
                                      handleCsvColumnSelectionChange(
                                        table.entryPath,
                                        col.header,
                                        col.autoMatchedField,
                                        e.target.value
                                      )
                                    }
                                    className={`sm:w-60 ${CLASSES.G} ${CLASSES.e} ${CLASSES.f} font-medium`}
                                  >
                                    <option value="">-- Ignore / Do not import --</option>
                                    <optgroup label="Animal Identity">
                                      {identityOptions.map((opt) => (
                                        <option key={opt.key} value={opt.key}>
                                          {opt.label}
                                        </option>
                                      ))}
                                    </optgroup>
                                    <optgroup label="Parentage & Pedigree">
                                      {pedigreeOptions.map((opt) => (
                                        <option key={opt.key} value={opt.key}>
                                          {opt.label}
                                        </option>
                                      ))}
                                    </optgroup>
                                    <optgroup label="Weight, Registry & Details">
                                      {detailOptions.map((opt) => (
                                        <option key={opt.key} value={opt.key}>
                                          {opt.label}
                                        </option>
                                      ))}
                                    </optgroup>
                                  </select>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
                )}
              </div>
            );
          })()}

          {/* Pre-Import Highlighting for Unresolved Sire/Dam Links on Non-HerdBoss CSV Imports */}
          {preview.unresolvedParentLinks && preview.unresolvedParentLinks.length > 0 && (
            <div
              role="region"
              aria-label="Unresolved Sire and Dam Links"
              className="p-4 rounded-xl bg-[var(--workspace-terracotta-tint)]/60 border border-[var(--workspace-terracotta)] space-y-3 text-base"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className="w-4 h-4 text-[var(--workspace-terracotta)] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-0.5 min-w-0">
                  <div className={SEMIBOLD_INK}>
                    Unresolved Sire / Dam Links Highlighted ({preview.unresolvedParentLinks.length})
                  </div>
                  <p className={CLASSES.b}>
                    These Sire or Dam values did not match any animal row in your CSV or your
                    existing workspace herd. Check the column mapping above or choose how to handle them
                    before importing:
                  </p>
                </div>
              </div>

              <label className={`flex items-start gap-2 cursor-pointer select-none text-base ${CLASSES.R} bg-[var(--workspace-surface)]/80 px-3 py-2 rounded-lg ${CLASSES.a}`}>
                <input
                  type="checkbox"
                  checked={createPlaceholdersForUnlinked}
                  onChange={(e) => setCreatePlaceholdersForUnlinked(e.target.checked)}
                  className={`mt-0.5 ${CLASSES.t}`}
                />
                <span>
                  Create placeholder ancestor records for unresolved Sire/Dam references (uncheck to
                  leave them unlinked instead of creating placeholder records)
                </span>
              </label>

              <div
                role="region"
                tabIndex={0}
                aria-label="Unresolved parent links"
                className={`max-h-52 overflow-y-auto divide-y divide-[var(--workspace-border)] ${CLASSES.O} ${CLASSES.a} scrollbar-themed`}
              >
                {preview.unresolvedParentLinks.map((link, idx) => (
                  <div
                    key={`${link.entryPath}-${link.rowNumber}-${link.role}-${idx}`}
                    className={`px-3 py-2 ${CLASSES.s} text-base`}
                  >
                    <div className="min-w-0">
                      <span className={`${CLASSES.I} mr-1.5`}>
                        Row {link.rowNumber}:
                      </span>
                      <span className={SEMIBOLD_INK}>
                        {link.childName}
                      </span>
                      {link.childTattoo && (
                        <span className={`${CLASSES.I} ml-1`}>
                          ({link.childTattoo})
                        </span>
                      )}
                      <span className="mx-1.5 text-[var(--workspace-muted)]">&rarr;</span>
                      <span className="font-semibold text-[var(--workspace-terracotta)] uppercase">
                        {link.role}
                      </span>{' '}
                      <span className={`font-mono bg-[var(--workspace-canvas)] px-1.5 py-0.5 rounded ${CLASSES.a}`}>
                        {link.rawReference}
                      </span>
                    </div>
                    <span className={`px-1.5 py-0.5 rounded bg-[var(--workspace-canvas)] ${CLASSES.a} text-[10px] ${CLASSES.M} shrink-0`}>
                      {link.placeholderCreated ? 'Placeholder Ancestor' : 'Left Unlinked'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {previewDataIntegritySummary && (
            <div
              role="status"
              className={`p-3 rounded-xl ${CLASSES.c} text-base flex items-start gap-2.5`}
            >
              <AlertTriangle
                className="w-4 h-4 text-[var(--workspace-terracotta)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-0.5">
                <div className={SEMIBOLD_INK}>
                  Conflict Review Notice (Import Allowed Without Data Loss)
                </div>
                <p className={CLASSES.b}>
                  Detected{' '}
                  {[
                    previewDataIntegritySummary.dupCount > 0
                      ? `${previewDataIntegritySummary.dupCount} record(s) with duplicate ID/tattoo`
                      : '',
                    previewDataIntegritySummary.sexMismatchCount > 0
                      ? `${previewDataIntegritySummary.sexMismatchCount} record(s) with parent sex mismatch`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' and ')}
                  . Importing will succeed and flag these profiles &amp; pedigrees for attention so
                  you can locate, review, or ignore them in Herd.
                </p>
              </div>
            </div>
          )}

          {/* Device Capability Memory Caution during Import Preview (Non-Blocking) */}
          {deviceCapabilityAssessment &&
            (() => {
              const projectedPhotos = importAndOptimizePhotos ? preview.stagedPhotos.length : 0;
              const projectedRecords =
                snapshot.animals.length +
                (snapshot.animalPhotos?.length ?? 0) +
                snapshot.breedings.length +
                snapshot.cages.length +
                snapshot.tasks.length +
                snapshot.careLogs.length +
                snapshot.shows.length +
                preview.animals.length +
                preview.breedings.length +
                projectedPhotos;
              const workload = evaluateWorkloadForTier(
                projectedRecords,
                deviceCapabilityAssessment
              );
              const showTier1Warning =
                deviceCapabilityAssessment.tier === 1 &&
                (preview.animals.length > 15 || projectedPhotos > 0);
              if (!showTier1Warning && workload.status === 'ok') return null;

              return (
                <div
                  role="note"
                  className={`p-3.5 rounded-xl ${CLASSES.c} text-base flex items-start gap-2.5`}
                >
                  <AlertTriangle
                    className="w-4 h-4 text-[var(--workspace-terracotta)] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-1 min-w-0">
                    <div className={SEMIBOLD_INK}>
                      {deviceCapabilityAssessment.definition.shortLabel}: Memory Caution
                    </div>
                    <p className={CLASSES.x}>
                      {workload.guidance || deviceCapabilityAssessment.definition.cautionNotice}
                    </p>
                    {importAndOptimizePhotos &&
                      preview.stagedPhotos.length > 0 &&
                      importPreset !== 'compact' && (
                        <button
                          type="button"
                          onClick={() => setImportPreset('compact')}
                          className={`min-h-[44px] px-2.5 py-1 ${CLASSES.A} border ${CLASSES.f} ${CLASSES.P}`}
                        >
                          Switch Import Photos to Compact (960px)
                        </button>
                      )}
                  </div>
                </div>
              );
            })()}

    </>
  );
}
