/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The hooks, handlers and memos the feed-ledger screen owns: tab state, the batch editor and OCR flow, the allocation form, the biosecurity purge, lot trace and manufacturer directory, and the tag-photo lightbox, all returned in one `FeedLedgerBindings` bag.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Feed Inventory Ledger, Pre-Compression Tag Lot-Number OCR & Biosecurity Auto-Purge
 * (`src/components/FeedLedgerScreen.tsx`).
 *
 * Features:
 * - Strictly species-isolated Feed Batch purchases & Intake Allocations linked to
 *   Cages/Pens, Active Litters, Animals, or General Facility.
 * - Pre-compression client-side OCR (`captureFeedTagWithPreCompressionOcr`) on feed tag
 *   photos to index mill lot numbers, mill codes, net weights, crude protein %, and brands,
 *   with clickable candidate chips and full manual override for faded mill stamps.
 * - Biosecurity Auto-Purge policy (30 / 60 / 90 days or Manual Only) that reclaims heavy
 *   tag photo storage once a lot number is indexed while preserving all lot metadata.
 * - Offline Manufacturer Emergency Directory & Lot Traceability lookup across pens/litters.
 */

import { ChangeEvent, FormEvent, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  evaluateFeedInventorySummary,
  formatFeedLedgerCsv,
  isFeedBatchLowStock,
  traceFeedLotToCagesAndLitters,
} from '../../domain/feedInventory';
import {
  FeedDirectoryCategory,
  filterFeedManufacturerDirectory,
  matchManufacturerForBrand,
} from '../../domain/feedManufacturerDirectory';

import {
  FeedAllocationTargetType,
  FeedBatch,
  normalizeFeedPurgeWindowDays,
  todayDateIso,
} from '../../domain/models';
import { SLUG_NON_ALNUM_PATTERN } from '../../domain/inputSanitization';

import {
  captureFeedTagWithPreCompressionOcr,
  FeedTagCaptureResult,
} from '../../app/ports/feedTagOcr';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import { useSpeciesReset } from '../../hooks/useSpeciesReset';
import { useAsyncKeyedLock, useAsyncSubmitLock } from '@utils/useAsyncSubmitLock';
import { copyTextWithFallback, downloadTextFile } from '@utils/webFileActions';

import type { BatchFilter, BatchFormDraft, FeedLedgerScreenProps, FeedLedgerTab } from './feedLedgerTypes';
import { batchToFormDraft, makeEmptyBatchDraft } from './feedLedgerTypes';

export function useFeedLedgerBindings({
  activeData,
  settings,
  onBackToHub,
  onOpenAnimal,
  onSaveFeedBatch,
  onDeleteFeedBatch,
  onLogFeedAllocation,
  onDeleteFeedAllocation,
  onRunBiosecurityPurge,
  onUpdateSettings,
  onLoadFullTagPhoto,
}: FeedLedgerScreenProps) {
  const { speciesProfile, feedBatches, feedAllocations, cages, breedings, activeAnimals } =
    activeData;
  const purgeWindowDays = normalizeFeedPurgeWindowDays(settings.feedTagPurgeWindowDays);

  const [activeTab, setActiveTab] = useState<FeedLedgerTab>('inventory');
  const [batchSearch, setBatchSearch] = useState('');
  const [batchFilter, setBatchFilter] = useState<BatchFilter>('all');

  // Batch Editor + OCR Modal state
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchDraft, setBatchDraft] = useState<BatchFormDraft>(makeEmptyBatchDraft);
  const [ocrProgress, setOcrProgress] = useState<{
    busy: boolean;
    stage: string;
    pct: number;
  }>({ busy: false, stage: '', pct: 0 });
  const [ocrResult, setOcrResult] = useState<FeedTagCaptureResult | null>(null);
  const [showRawOcrText, setShowRawOcrText] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Photo Lightbox state
  const [lightboxBatch, setLightboxBatch] = useState<FeedBatch | null>(null);
  const [hydratedLightboxTagPhoto, setHydratedLightboxTagPhoto] = useState<{
    batchId: string;
    dataUrl: string;
  } | null>(null);

  // Inline delete & recall confirm state
  const [confirmDeleteBatchId, setConfirmDeleteBatchId] = useState<string | null>(null);
  const [confirmDeleteAllocId, setConfirmDeleteAllocId] = useState<string | null>(null);
  const [recallEditBatchId, setRecallEditBatchId] = useState<string | null>(null);
  const [recallNoteDraft, setRecallNoteDraft] = useState('');
  const [exposureModalBatch, setExposureModalBatch] = useState<FeedBatch | null>(null);

  // Allocation Form state
  const [allocBatchId, setAllocBatchId] = useState('');
  const [allocTargetType, setAllocTargetType] = useState<FeedAllocationTargetType>('cage');
  const [allocTargetId, setAllocTargetId] = useState('');
  const [allocCustomLabel, setAllocCustomLabel] = useState('Whole Facility');
  const [allocQty, setAllocQty] = useState('');
  const [allocUnit, setAllocUnit] = useState('lbs');
  const [allocDateIso, setAllocDateIso] = useState(todayDateIso());
  const [allocNotes, setAllocNotes] = useState('');
  const [syncLinkedCageFeed, setSyncLinkedCageFeed] = useState(true);
  const [allocFeedback, setAllocFeedback] = useState<string | null>(null);

  // Biosecurity / Lot Tracing / Manufacturer Directory state
  const [lotTraceQuery, setLotTraceQuery] = useState('');
  const [dirSearch, setDirSearch] = useState('');
  const deferredBatchSearch = useDeferredValue(batchSearch);
  const deferredLotTraceQuery = useDeferredValue(lotTraceQuery);
  const deferredDirSearch = useDeferredValue(dirSearch);
  const [dirCategory, setDirCategory] = useState<FeedDirectoryCategory | 'all'>('all');
  const [dirSpeciesOnly, setDirSpeciesOnly] = useState(true);
  const [copiedPhoneId, setCopiedPhoneId] = useState<string | null>(null);
  const copiedPhoneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copiedPhoneTimerRef.current !== null) clearTimeout(copiedPhoneTimerRef.current);
    },
    []
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const batchBrandInputRef = useRef<HTMLInputElement | null>(null);

  const batchSubmitLock = useAsyncSubmitLock({ postSettleCooldownMs: 250 });
  const allocSubmitLock = useAsyncSubmitLock({ postSettleCooldownMs: 250 });
  const purgeSubmitLock = useAsyncSubmitLock({ postSettleCooldownMs: 300 });
  const rowActionLock = useAsyncKeyedLock();

  const batchDialogRef = useAccessibleDialog({
    isOpen: batchModalOpen,
    onClose: () => {
      if (!batchSubmitLock.isSubmitting && !ocrProgress.busy) {
        setBatchModalOpen(false);
      }
    },
    initialFocusRef: batchBrandInputRef,
  });

  const lightboxDialogRef = useAccessibleDialog({
    isOpen: lightboxBatch !== null,
    onClose: () => setLightboxBatch(null),
  });

  // Reset species-scoped selections cleanly if active species switches
  useSpeciesReset(speciesProfile.name, () => {
    setBatchSearch('');
    setBatchFilter('all');
    setBatchModalOpen(false);
    setLightboxBatch(null);
    setHydratedLightboxTagPhoto(null);
    setConfirmDeleteBatchId(null);
    setConfirmDeleteAllocId(null);
    setRecallEditBatchId(null);
    setAllocBatchId('');
    setAllocTargetId('');
    setLotTraceQuery('');
  });

  useEffect(() => {
    if (!lightboxBatch || lightboxBatch.tagPhotoDataUrl || !onLoadFullTagPhoto) {
      return;
    }
    if (hydratedLightboxTagPhoto?.batchId === lightboxBatch.id) {
      return;
    }
    let cancelled = false;
    void onLoadFullTagPhoto(lightboxBatch.id).then((resolved) => {
      if (!cancelled && resolved) {
        setHydratedLightboxTagPhoto({ batchId: lightboxBatch.id, dataUrl: resolved });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [lightboxBatch, onLoadFullTagPhoto, hydratedLightboxTagPhoto]);

  // Keep allocation target defaults aligned with available species batches & targets
  useEffect(() => {
    if (!allocBatchId || !feedBatches.some((b) => b.id === allocBatchId)) {
      const preferred =
        feedBatches.find((b) => b.remainingQuantity > 0) || feedBatches[0] || null;
      if (preferred) {
        setAllocBatchId(preferred.id);
        setAllocUnit(preferred.bagWeightUnit || 'lbs');
      } else {
        setAllocBatchId('');
      }
    }
  }, [feedBatches, allocBatchId]);

  useEffect(() => {
    if (allocTargetType === 'cage') {
      if (!cages.some((c) => c.id === allocTargetId)) {
        setAllocTargetId(cages[0]?.id || '');
      }
    } else if (allocTargetType === 'litter') {
      if (!breedings.some((b) => b.id === allocTargetId)) {
        setAllocTargetId(breedings[0]?.id || '');
      }
    } else if (allocTargetType === 'animal') {
      if (!activeAnimals.some((a) => a.id === allocTargetId)) {
        setAllocTargetId(activeAnimals[0]?.id || '');
      }
    } else {
      setAllocTargetId('');
    }
  }, [allocTargetType, cages, breedings, activeAnimals, allocTargetId]);

  const summary = useMemo(
    () =>
      evaluateFeedInventorySummary({
        batches: feedBatches,
        allocations: feedAllocations,
        speciesName: speciesProfile.name,
        purgeWindowDays,
      }),
    [feedBatches, feedAllocations, speciesProfile.name, purgeWindowDays]
  );

  const batchById = useMemo(
    () => new Map<string, FeedBatch>(feedBatches.map((b) => [b.id, b] as [string, FeedBatch])),
    [feedBatches]
  );

  const allocationCountByBatchId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const al of feedAllocations) {
      counts.set(al.feedBatchId, (counts.get(al.feedBatchId) || 0) + 1);
    }
    return counts;
  }, [feedAllocations]);

  const filteredBatches = useMemo(() => {
    const q = deferredBatchSearch.trim().toLowerCase();
    return feedBatches.filter((batch) => {
      if (batchFilter === 'active' && batch.remainingQuantity <= 0) return false;
      // Match the KPI: a depleted lot is badged Depleted, not Low Stock.
      if (
        batchFilter === 'low_stock' &&
        (batch.remainingQuantity <= 0 || !isFeedBatchLowStock(batch))
      ) {
        return false;
      }
      if (batchFilter === 'recalled' && !batch.recallFlagged) return false;
      if (
        batchFilter === 'has_photo' &&
        !batch.tagPhotoDataUrl &&
        !batch.tagPhotoThumbnailDataUrl
      ) {
        return false;
      }
      if (!q) return true;
      return [
        batch.brand,
        batch.productName,
        batch.lotNumber,
        batch.millCode,
        batch.supplierName,
        batch.notes,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [feedBatches, batchFilter, deferredBatchSearch]);

  const lotTraces = useMemo(
    () =>
      traceFeedLotToCagesAndLitters({
        lotQuery: deferredLotTraceQuery,
        batches: feedBatches,
        allocations: feedAllocations,
        cages,
        breedings,
        animals: activeData.animals,
      }),
    [deferredLotTraceQuery, feedBatches, feedAllocations, cages, breedings, activeData.animals]
  );

  const directoryMatches = useMemo(
    () =>
      filterFeedManufacturerDirectory({
        query: deferredDirSearch,
        speciesName: dirSpeciesOnly ? speciesProfile.name : 'all',
        category: dirCategory,
      }),
    [deferredDirSearch, dirSpeciesOnly, speciesProfile.name, dirCategory]
  );

  const matchedManufacturerHint = useMemo(
    () => matchManufacturerForBrand(batchDraft.brand),
    [batchDraft.brand]
  );

  const distinctIndexedLots = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ lotNumber: string; recallFlagged: boolean }> = [];
    for (const b of feedBatches) {
      const lot = b.lotNumber.trim();
      if (!lot) continue;
      const key = lot.toUpperCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ lotNumber: lot, recallFlagged: Boolean(b.recallFlagged) });
    }
    return out;
  }, [feedBatches]);

  const openNewBatchModal = () => {
    setBatchDraft(makeEmptyBatchDraft());
    setOcrResult(null);
    setOcrProgress({ busy: false, stage: '', pct: 0 });
    setShowRawOcrText(false);
    setModalError(null);
    setBatchModalOpen(true);
  };

  const openEditBatchModal = (batch: FeedBatch) => {
    setBatchDraft(batchToFormDraft(batch));
    setOcrResult(null);
    setOcrProgress({ busy: false, stage: '', pct: 0 });
    setShowRawOcrText(false);
    setModalError(null);
    setBatchModalOpen(true);
  };

  const updateBagMath = (
    patch: Partial<Pick<BatchFormDraft, 'bagCount' | 'bagWeightValue' | 'bagWeightUnit'>>
  ) => {
    setBatchDraft((prev) => {
      const nextCountStr = patch.bagCount ?? prev.bagCount;
      const nextWeightStr = patch.bagWeightValue ?? prev.bagWeightValue;
      const nextUnit = patch.bagWeightUnit ?? prev.bagWeightUnit;
      const c = Math.max(0, Number(nextCountStr) || 0);
      const w = Math.max(0, Number(nextWeightStr) || 0);
      const computed = c > 0 && w > 0 ? String(Math.round(c * w * 100) / 100) : prev.totalQuantity;
      return {
        ...prev,
        ...patch,
        bagWeightUnit: nextUnit,
        totalQuantity: prev.totalManuallyEdited ? prev.totalQuantity : computed,
        remainingQuantity: prev.remainingManuallyEdited ? prev.remainingQuantity : computed,
      };
    });
  };

  const handleTagPhotoSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setModalError(null);
    setOcrProgress({ busy: true, stage: 'Preparing full-resolution tag scan...', pct: 5 });

    try {
      const capture = await captureFeedTagWithPreCompressionOcr(file, (stage, pct) => {
        setOcrProgress({ busy: true, stage, pct: pct ?? 35 });
      });
      setOcrResult(capture);
      setBatchDraft((prev) => {
        const nextBagWeight = capture.parsed.detectedBagWeight
          ? String(capture.parsed.detectedBagWeight.value)
          : prev.bagWeightValue;
        const nextUnit = capture.parsed.detectedBagWeight
          ? capture.parsed.detectedBagWeight.unit
          : prev.bagWeightUnit;
        const bagCountNum = Math.max(0, Number(prev.bagCount) || 1);
        const weightNum = Math.max(0, Number(nextBagWeight) || 0);
        const computedQty =
          bagCountNum > 0 && weightNum > 0
            ? String(Math.round(bagCountNum * weightNum * 100) / 100)
            : prev.totalQuantity;

        return {
          ...prev,
          tagPhotoDataUrl: capture.optimizedImage.dataUrl,
          tagPhotoThumbnailDataUrl: capture.optimizedImage.thumbnailDataUrl,
          tagPhotoMimeType: capture.optimizedImage.mimeType,
          tagPhotoBytes: capture.optimizedImage.storedBytes,
          tagPhotoCapturedDateIso: capture.capturedDateIso,
          tagPhotoPurgedAtIso: undefined,
          ocrRawText: capture.rawText,
          ocrConfidence: capture.confidence,
          lotNumber: prev.ocrManualOverride
            ? prev.lotNumber
            : capture.parsed.bestLotNumber || prev.lotNumber,
          millCode: prev.millCode || capture.parsed.millCode,
          manufactureDateIso: prev.manufactureDateIso || capture.parsed.manufactureDateIso,
          brand: prev.brand || capture.parsed.detectedBrand,
          bagWeightValue:
            !prev.id && capture.parsed.detectedBagWeight ? nextBagWeight : prev.bagWeightValue,
          bagWeightUnit:
            !prev.id && capture.parsed.detectedBagWeight ? nextUnit : prev.bagWeightUnit,
          totalQuantity:
            !prev.id && !prev.totalManuallyEdited && capture.parsed.detectedBagWeight
              ? computedQty
              : prev.totalQuantity,
          remainingQuantity:
            !prev.id && !prev.remainingManuallyEdited && capture.parsed.detectedBagWeight
              ? computedQty
              : prev.remainingQuantity,
          proteinPercent:
            prev.proteinPercent ||
            (capture.parsed.detectedProteinPercent
              ? String(capture.parsed.detectedProteinPercent)
              : ''),
        };
      });
    } catch (err) {
      // The tag-photo modal shows this line, so the failure is reported to the keeper here.
      setModalError(
        err instanceof Error
          ? err.message
          : 'Could not read that tag image. Choose a JPG or PNG photo.'
      );
    } finally {
      setOcrProgress({ busy: false, stage: '', pct: 0 });
    }
  };

  const handleSubmitBatch = async (e: FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!batchDraft.brand.trim() && !batchDraft.productName.trim()) {
      setModalError('Enter a feed brand or product name before saving.');
      return;
    }

    await batchSubmitLock.runLocked(async () => {
      const costNum = Number(batchDraft.totalCost.trim());
      const totalCostCents =
        batchDraft.totalCost.trim() && Number.isFinite(costNum) && costNum >= 0
          ? Math.round(costNum * 100)
          : undefined;
      const proteinNum = Number(batchDraft.proteinPercent.trim());
      const proteinPercent =
        batchDraft.proteinPercent.trim() && Number.isFinite(proteinNum) && proteinNum > 0
          ? Math.round(proteinNum * 10) / 10
          : undefined;

      const ok = await onSaveFeedBatch({
        id: batchDraft.id,
        species: speciesProfile.name,
        brand: batchDraft.brand.trim(),
        productName: batchDraft.productName.trim(),
        lotNumber: batchDraft.lotNumber.trim(),
        millCode: batchDraft.millCode.trim(),
        manufactureDateIso: batchDraft.manufactureDateIso.trim(),
        purchaseDateIso: batchDraft.purchaseDateIso || todayDateIso(),
        bagCount: Math.max(0, Number(batchDraft.bagCount) || 0),
        bagWeightValue: Math.max(0, Number(batchDraft.bagWeightValue) || 0),
        bagWeightUnit: batchDraft.bagWeightUnit.trim() || 'lbs',
        totalQuantity: Math.max(0, Number(batchDraft.totalQuantity) || 0),
        remainingQuantity: Math.max(0, Number(batchDraft.remainingQuantity) || 0),
        lowStockThreshold: Math.max(0, Number(batchDraft.lowStockThreshold) || 0),
        totalCostCents,
        supplierName: batchDraft.supplierName.trim(),
        proteinPercent,
        notes: batchDraft.notes.trim(),
        tagPhotoDataUrl: batchDraft.tagPhotoDataUrl,
        tagPhotoThumbnailDataUrl: batchDraft.tagPhotoThumbnailDataUrl,
        tagPhotoMimeType: batchDraft.tagPhotoMimeType,
        tagPhotoBytes: batchDraft.tagPhotoBytes,
        tagPhotoCapturedDateIso: batchDraft.tagPhotoCapturedDateIso,
        tagPhotoPurgedAtIso: batchDraft.tagPhotoPurgedAtIso,
        tagPhotoBytesReclaimed: batchDraft.tagPhotoBytesReclaimed,
        ocrRawText: batchDraft.ocrRawText,
        ocrConfidence: batchDraft.ocrConfidence,
        ocrManualOverride: batchDraft.ocrManualOverride,
        recallFlagged: batchDraft.recallFlagged,
        recallNote: batchDraft.recallFlagged ? batchDraft.recallNote.trim() : undefined,
      });

      if (ok) {
        setBatchModalOpen(false);
      }
    });
  };

  const handleSubmitAllocation = async (e: FormEvent) => {
    e.preventDefault();
    setAllocFeedback(null);
    const batch = batchById.get(allocBatchId);
    if (!batch) {
      setAllocFeedback('Select a feed batch first.');
      return;
    }
    const qtyNum = Number(allocQty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setAllocFeedback('Enter a quantity greater than 0.');
      return;
    }

    let resolvedTargetId = '';
    let resolvedTargetLabel = allocCustomLabel.trim() || 'General Facility';

    if (allocTargetType === 'cage') {
      const cage = cages.find((c) => c.id === allocTargetId);
      if (!cage) {
        setAllocFeedback('Choose a cage / pen or switch target type to Whole Facility.');
        return;
      }
      resolvedTargetId = cage.id;
      resolvedTargetLabel = cage.section ? `${cage.label} (${cage.section})` : cage.label;
    } else if (allocTargetType === 'litter') {
      const br = breedings.find((b) => b.id === allocTargetId);
      if (!br) {
        setAllocFeedback('Choose an active breeding / litter record.');
        return;
      }
      const female = activeData.herdById.get(br.damId)?.name || speciesProfile.femaleLabel;
      const male = activeData.herdById.get(br.sireId)?.name || speciesProfile.maleLabel;
      resolvedTargetId = br.id;
      resolvedTargetLabel = `${female} × ${male} (${br.status} · ${br.actualBirthDateIso || br.bredDateIso})`;
    } else if (allocTargetType === 'animal') {
      const animal = activeAnimals.find((a) => a.id === allocTargetId);
      if (!animal) {
        setAllocFeedback('Choose an animal record.');
        return;
      }
      resolvedTargetId = animal.id;
      resolvedTargetLabel = animal.tattoo ? `${animal.name} (${animal.tattoo})` : animal.name;
    }

    await allocSubmitLock.runLocked(async () => {
      const ok = await onLogFeedAllocation(
        {
          species: speciesProfile.name,
          feedBatchId: batch.id,
          targetType: allocTargetType,
          targetId: resolvedTargetId,
          targetLabel: resolvedTargetLabel,
          dateIso: allocDateIso || todayDateIso(),
          quantity: Math.round(qtyNum * 100) / 100,
          unit: allocUnit.trim() || batch.bagWeightUnit || 'lbs',
          notes: allocNotes.trim(),
        },
        { syncLinkedCageFeed: allocTargetType === 'cage' && syncLinkedCageFeed }
      );
      if (ok) {
        setAllocQty('');
        setAllocNotes('');
      }
    });
  };

  const handleSaveRecallFlag = async (batch: FeedBatch, nextFlagged: boolean, noteText: string) => {
    await rowActionLock.runKeyLocked(`recall:${batch.id}`, async () => {
      const ok = await onSaveFeedBatch({
        ...batch,
        recallFlagged: nextFlagged,
        recallNote: nextFlagged ? noteText.trim() || 'Flagged for lot trace check' : undefined,
      });
      if (ok) {
        setRecallEditBatchId(null);
        setRecallNoteDraft('');
      }
    });
  };

  const downloadFeedLedgerCsv = async () => {
    const csv = formatFeedLedgerCsv(
      feedBatches,
      feedAllocations,
      settings.currencyCode || 'USD'
    );
    const slug = speciesProfile.name.toLowerCase().replace(SLUG_NON_ALNUM_PATTERN, '-');
    await downloadTextFile(`${slug}-feed-ledger-${todayDateIso()}.csv`, csv, 'text/csv');
  };

  const handleCopyPhone = async (entryId: string, phone: string) => {
    await copyTextWithFallback(phone);
    setCopiedPhoneId(entryId);
    if (copiedPhoneTimerRef.current !== null) clearTimeout(copiedPhoneTimerRef.current);
    copiedPhoneTimerRef.current = setTimeout(() => {
      copiedPhoneTimerRef.current = null;
      setCopiedPhoneId((curr) => (curr === entryId ? null : curr));
    }, 2200);
  };

  const stockSummaryText =
    summary.totalsByUnit.length > 0
      ? summary.totalsByUnit.map((t) => `${t.remaining} ${t.unit}`).join(' · ')
      : '0 lbs';

  return {
    activeAnimals,
    activeData,
    activeTab,
    allocBatchId,
    allocCustomLabel,
    allocDateIso,
    allocFeedback,
    allocNotes,
    allocQty,
    allocSubmitLock,
    allocTargetId,
    allocTargetType,
    allocUnit,
    allocationCountByBatchId,
    batchBrandInputRef,
    batchById,
    batchDialogRef,
    batchDraft,
    batchFilter,
    batchModalOpen,
    batchSearch,
    batchSubmitLock,
    breedings,
    cages,
    confirmDeleteAllocId,
    confirmDeleteBatchId,
    copiedPhoneId,
    dirCategory,
    dirSearch,
    dirSpeciesOnly,
    directoryMatches,
    distinctIndexedLots,
    exposureModalBatch,
    feedAllocations,
    feedBatches,
    fileInputRef,
    filteredBatches,
    handleCopyPhone,
    downloadFeedLedgerCsv,
    handleSaveRecallFlag,
    setExposureModalBatch,
    handleSubmitAllocation,
    handleSubmitBatch,
    handleTagPhotoSelected,
    hydratedLightboxTagPhoto,
    lightboxBatch,
    lightboxDialogRef,
    lotTraceQuery,
    lotTraces,
    matchedManufacturerHint,
    modalError,
    ocrProgress,
    ocrResult,
    onBackToHub,
    onDeleteFeedAllocation,
    onDeleteFeedBatch,
    onOpenAnimal,
    onRunBiosecurityPurge,
    onUpdateSettings,
    openEditBatchModal,
    openNewBatchModal,
    purgeSubmitLock,
    purgeWindowDays,
    recallEditBatchId,
    recallNoteDraft,
    rowActionLock,
    setActiveTab,
    setAllocBatchId,
    setAllocCustomLabel,
    setAllocDateIso,
    setAllocNotes,
    setAllocQty,
    setAllocTargetId,
    setAllocTargetType,
    setAllocUnit,
    setBatchDraft,
    setBatchFilter,
    setBatchModalOpen,
    setBatchSearch,
    setConfirmDeleteAllocId,
    setConfirmDeleteBatchId,
    setDirCategory,
    setDirSearch,
    setDirSpeciesOnly,
    setLightboxBatch,
    setLotTraceQuery,
    setRecallEditBatchId,
    setRecallNoteDraft,
    setShowRawOcrText,
    setSyncLinkedCageFeed,
    settings,
    showRawOcrText,
    speciesProfile,
    stockSummaryText,
    summary,
    syncLinkedCageFeed,
    updateBagMath,
  };
}

export type FeedLedgerBindings = ReturnType<typeof useFeedLedgerBindings>;
