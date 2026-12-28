/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * 3-step guided variety identifier modal (WO-53).
 * Never auto-saves or overwrites genotypeRaw — invokes `onSelectVariety(variety)`
 * only when the keeper explicitly clicks `Use "<variety>"`.
 */

import { Check, ChevronLeft, HelpCircle, RotateCcw, X } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import {
  suggestMatchingVarieties,
  type KitBaseShade,
  type KitDetail,
  type KitPattern,
  type VarietyPresetInput,
} from '../../domain/varietyIdentifier';
import { DialogScrollBody, DialogShell } from '../DialogShell';

export interface VarietyIdentifierModalProps {
  open: boolean;
  onClose: () => void;
  speciesName: string;
  varietyPresets: ReadonlyArray<VarietyPresetInput>;
  onSelectVariety: (variety: string) => void;
}

const BASE_SHADE_OPTIONS: ReadonlyArray<{ value: KitBaseShade; label: string; hint: string }> = [
  { value: 'dark-black', label: 'Dark / Black', hint: 'Charcoal, jet, or very dark coat' },
  { value: 'chocolate-brown', label: 'Chocolate / Brown', hint: 'Warm dark brown or chestnut tone' },
  { value: 'blue-gray', label: 'Blue / Gray', hint: 'Slate blue, silver, or cool gray' },
  { value: 'lilac', label: 'Lilac', hint: 'Soft pinky-dove gray' },
  { value: 'red-orange-fawn', label: 'Red / Orange / Fawn', hint: 'Rufus red, golden, or warm tan' },
  { value: 'cream-frost', label: 'Cream / Frost', hint: 'Very pale buff or frosted tint' },
  { value: 'white-light', label: 'White / Very light', hint: 'Mostly white or snow-colored' },
  { value: 'unsure', label: 'Unsure / Skip', hint: 'Keep all base shades open' },
];

const PATTERN_OPTIONS: ReadonlyArray<{ value: KitPattern; label: string; hint: string }> = [
  { value: 'solid', label: 'Solid / Self', hint: 'One even color all over' },
  { value: 'broken-spotted', label: 'Broken / Spotted', hint: 'White patches, spots, or belt' },
  { value: 'shaded-pointed', label: 'Shaded / Pointed', hint: 'Darker nose, ears, or fading coat' },
  { value: 'agouti-ringed', label: 'Agouti / Ringed', hint: 'Banded hairs, ticked, or wild look' },
  { value: 'tan-otter-marten', label: 'Tan / Otter / Marten', hint: 'Solid top with pale belly & trim' },
  { value: 'unsure', label: 'Unsure / Skip', hint: 'Keep all patterns open' },
];

const DETAIL_OPTIONS: ReadonlyArray<{ value: KitDetail; label: string; hint: string }> = [
  { value: 'dark-eyes', label: 'Dark eyes', hint: 'Brown or dark eyes' },
  { value: 'ruby-blue-eyes', label: 'Ruby or blue eyes', hint: 'Pink/reddish or bright blue eyes' },
  { value: 'light-belly-eyecircles', label: 'Light belly / eye circles', hint: 'Pale underside, inner ears, or rings' },
  { value: 'dark-ears-nose', label: 'Dark ears / nose points', hint: 'Noticeably darker extremities' },
  { value: 'unsure', label: 'Unsure / Skip', hint: 'No detail filter applied' },
];

export function VarietyIdentifierModal({
  open,
  onClose,
  speciesName,
  varietyPresets,
  onSelectVariety,
}: VarietyIdentifierModalProps) {
  const titleId = useId();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [baseShade, setBaseShade] = useState<KitBaseShade>('unsure');
  const [pattern, setPattern] = useState<KitPattern>('unsure');
  const [detail, setDetail] = useState<KitDetail>('unsure');

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setBaseShade('unsure');
    setPattern('unsure');
    setDetail('unsure');
  }, [open, speciesName]);

  const dialogRef = useAccessibleDialog({
    isOpen: open,
    onClose,
  });

  const suggestions = useMemo(
    () => suggestMatchingVarieties({ baseShade, pattern, detail }, varietyPresets),
    [baseShade, pattern, detail, varietyPresets]
  );

  if (!open) return null;

  const resetAll = () => {
    setStep(1);
    setBaseShade('unsure');
    setPattern('unsure');
    setDetail('unsure');
  };

  const skipCurrentStep = () => {
    if (step === 1) {
      setBaseShade('unsure');
      setStep(2);
    } else if (step === 2) {
      setPattern('unsure');
      setStep(3);
    } else {
      setDetail('unsure');
    }
  };

  const handleUseVariety = (variety: string) => {
    onSelectVariety(variety);
    onClose();
  };

  const stepLabel =
    step === 1
      ? 'Step 1 of 3 — Base shade'
      : step === 2
        ? 'Step 2 of 3 — Pattern'
        : 'Step 3 of 3 — Belly, eyes & ears';

  return (
    <DialogShell
      dialogRef={dialogRef}
      ariaLabelledBy={titleId}
      onBackdropDismiss={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4"
    >
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-2xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] shadow-xl overflow-hidden">
        <div className="flex items-start justify-between gap-2 px-4 py-3 border-b border-[var(--workspace-border)]">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="font-display text-base font-semibold text-[var(--workspace-ink)] flex items-center gap-1.5"
            >
              <HelpCircle className="w-4 h-4 text-[var(--workspace-sage)] shrink-0" aria-hidden="true" />
              Help identify color ({speciesName})
            </h2>
            <p className="text-[11px] text-[var(--workspace-muted)] mt-0.5">
              {stepLabel} — suggestions only, nothing is saved until you choose.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close color identifier"
            className="min-h-11 min-w-11 shrink-0 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] inline-flex items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <DialogScrollBody className="px-4 py-3" contentClassName="space-y-4">
          {(baseShade !== 'unsure' || pattern !== 'unsure' || detail !== 'unsure') && (
            <div
              aria-label="Selected traits"
              className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--workspace-muted)]"
            >
              <span className="font-medium text-[var(--workspace-ink)]">Selected:</span>
              {baseShade !== 'unsure' && (
                <span className="rounded-md border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] px-2 py-0.5 text-[var(--workspace-ink)]">
                  {BASE_SHADE_OPTIONS.find((o) => o.value === baseShade)?.label}
                </span>
              )}
              {pattern !== 'unsure' && (
                <span className="rounded-md border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] px-2 py-0.5 text-[var(--workspace-ink)]">
                  {PATTERN_OPTIONS.find((o) => o.value === pattern)?.label}
                </span>
              )}
              {detail !== 'unsure' && (
                <span className="rounded-md border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] px-2 py-0.5 text-[var(--workspace-ink)]">
                  {DETAIL_OPTIONS.find((o) => o.value === detail)?.label}
                </span>
              )}
            </div>
          )}
          {step === 1 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="group" aria-label="Base shade">
              {BASE_SHADE_OPTIONS.map((opt) => {
                const selected = baseShade === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setBaseShade(opt.value);
                      setStep(2);
                    }}
                    className={`min-h-11 p-2.5 rounded-xl border text-left transition-colors flex items-start justify-between gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)] ${
                      selected
                        ? 'border-2 border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)]'
                        : 'border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)]'
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-[var(--workspace-ink)]">
                        {opt.label}
                      </span>
                      <span className="block text-[11px] text-[var(--workspace-muted)]">
                        {opt.hint}
                      </span>
                    </span>
                    {selected && (
                      <Check className="w-4 h-4 shrink-0 text-[var(--workspace-sage)] mt-0.5" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {step === 2 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="group" aria-label="Pattern">
              {PATTERN_OPTIONS.map((opt) => {
                const selected = pattern === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setPattern(opt.value);
                      setStep(3);
                    }}
                    className={`min-h-11 p-2.5 rounded-xl border text-left transition-colors flex items-start justify-between gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)] ${
                      selected
                        ? 'border-2 border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)]'
                        : 'border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)]'
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-[var(--workspace-ink)]">
                        {opt.label}
                      </span>
                      <span className="block text-[11px] text-[var(--workspace-muted)]">
                        {opt.hint}
                      </span>
                    </span>
                    {selected && (
                      <Check className="w-4 h-4 shrink-0 text-[var(--workspace-sage)] mt-0.5" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {step === 3 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="group" aria-label="Belly, eyes, and ears">
              {DETAIL_OPTIONS.map((opt) => {
                const selected = detail === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setDetail(opt.value)}
                    className={`min-h-11 p-2.5 rounded-xl border text-left transition-colors flex items-start justify-between gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)] ${
                      selected
                        ? 'border-2 border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)]'
                        : 'border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)]'
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-[var(--workspace-ink)]">
                        {opt.label}
                      </span>
                      <span className="block text-[11px] text-[var(--workspace-muted)]">
                        {opt.hint}
                      </span>
                    </span>
                    {selected && (
                      <Check className="w-4 h-4 shrink-0 text-[var(--workspace-sage)] mt-0.5" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          <div className="space-y-2 border-t border-[var(--workspace-border)] pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[var(--workspace-ink)]">
                Closest matches ({suggestions.length})
              </h3>
              <p role="status" aria-live="polite" className="text-[11px] text-[var(--workspace-muted)]">
                {suggestions.length === 0
                  ? 'No direct match — try skipping a step.'
                  : `${suggestions.length} ${suggestions.length === 1 ? 'suggestion' : 'suggestions'} shown`}
              </p>
            </div>

            {suggestions.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--workspace-border)] bg-[var(--workspace-canvas)] p-3 text-xs text-[var(--workspace-muted)]">
                No presets matched all selected traits. Tap Back, Skip step, or Start over to broaden results.
              </p>
            ) : (
              <ul className="space-y-2">
                {suggestions.map((item) => (
                  <li
                    key={item.variety}
                    className="rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-xs font-semibold text-[var(--workspace-ink)] break-words">
                        {item.variety}
                      </div>
                      <div className="text-[11px] text-[var(--workspace-muted)]">{item.note}</div>
                      {item.genotypeHint && (
                        <code className="inline-block text-[10px] font-mono text-[var(--workspace-ink)] bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded px-1.5 py-0.5">
                          {item.genotypeHint}
                        </code>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUseVariety(item.variety)}
                      className="min-h-11 px-3 py-1.5 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
                    >
                      Use &ldquo;{item.variety}&rdquo;
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </DialogScrollBody>

        <div className="px-4 py-3 border-t border-[var(--workspace-border)] bg-[var(--workspace-canvas)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={step === 1}
              onClick={() => setStep((prev) => (prev === 3 ? 2 : 1))}
              className="min-h-11 px-3 py-1.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-medium inline-flex items-center gap-1 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back
            </button>
            <button
              type="button"
              onClick={skipCurrentStep}
              className="min-h-11 px-3 py-1.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
            >
              Skip step
            </button>
          </div>
          <button
            type="button"
            onClick={resetAll}
            className="min-h-11 px-3 py-1.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-medium inline-flex items-center gap-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--workspace-sage)]"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Start over
          </button>
        </div>
      </div>
    </DialogShell>
  );
}
