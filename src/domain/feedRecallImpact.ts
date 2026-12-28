/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Pure builder for feed batch recall exposure impact summaries.
 * Zero DOM/React imports. Joins strictly by `alloc.feedBatchId === batch.id`
 * so batches with blank `lotNumber` still trace every linked cage, litter, animal, and buyer.
 */

import { escapeSafeHtml } from '@engine/primitives/index';
import {
  isAnimalArchived,
  type Animal,
  type BreedingRecord,
  type CageLocation,
  type FeedAllocation,
  type FeedBatch,
} from './models';

export interface FeedRecallCageRef {
  id: string;
  label: string;
  isMissingRecord?: boolean;
}

export interface FeedRecallLitterRef {
  id: string;
  label: string;
  damName?: string;
  isMissingRecord?: boolean;
}

export interface FeedRecallAnimalRef {
  id: string;
  name: string;
  tattoo: string;
  status: string;
  isSoldOrArchived: boolean;
  buyerName?: string;
}

export interface FeedRecallExposureSummary {
  batchId: string;
  brand: string;
  productName: string;
  lotNumber: string;
  recallNote?: string;
  allocationCount: number;
  cages: FeedRecallCageRef[];
  litters: FeedRecallLitterRef[];
  animals: FeedRecallAnimalRef[];
  buyerNames: string[];
}

export function buildFeedRecallExposure(
  batch: FeedBatch,
  allocations: readonly FeedAllocation[],
  cages: readonly CageLocation[],
  breedings: readonly BreedingRecord[],
  animals: readonly Animal[]
): FeedRecallExposureSummary {
  const cageById = new Map(cages.map((c) => [c.id, c]));
  const breedingById = new Map(breedings.map((br) => [br.id, br]));
  const animalById = new Map(animals.map((a) => [a.id, a]));

  const matchingAllocations = allocations.filter((alloc) => alloc.feedBatchId === batch.id);

  const seenCages = new Map<string, FeedRecallCageRef>();
  const seenLitters = new Map<string, FeedRecallLitterRef>();
  const seenAnimals = new Map<string, FeedRecallAnimalRef>();
  const seenBuyers = new Map<string, string>();

  const recordBuyer = (raw: string | undefined) => {
    const trimmed = (raw || '').trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (!seenBuyers.has(key)) {
      seenBuyers.set(key, trimmed);
    }
  };

  for (const alloc of matchingAllocations) {
    if (alloc.targetType === 'cage') {
      const cage = alloc.targetId ? cageById.get(alloc.targetId) : undefined;
      const key = alloc.targetId || alloc.id;
      if (seenCages.has(key)) continue;
      if (cage) {
        seenCages.set(key, {
          id: cage.id,
          label: cage.label || alloc.targetLabel || 'Unnamed cage',
        });
      } else {
        seenCages.set(key, {
          id: key,
          label: alloc.targetLabel || 'Removed cage',
          isMissingRecord: true,
        });
      }
      continue;
    }

    if (alloc.targetType === 'litter') {
      const breeding = alloc.targetId ? breedingById.get(alloc.targetId) : undefined;
      const key = alloc.targetId || alloc.id;
      if (seenLitters.has(key)) continue;
      if (breeding) {
        const pair = [breeding.damName, breeding.sireName].filter(Boolean).join(' × ');
        const dateSuffix = breeding.actualBirthDateIso
          ? ` (${breeding.actualBirthDateIso})`
          : breeding.bredDateIso
            ? ` (bred ${breeding.bredDateIso})`
            : '';
        seenLitters.set(key, {
          id: breeding.id,
          label: pair ? `${pair}${dateSuffix}` : alloc.targetLabel || 'Unnamed litter',
          ...(breeding.damName ? { damName: breeding.damName } : {}),
        });
      } else {
        seenLitters.set(key, {
          id: key,
          label: alloc.targetLabel || 'Removed litter',
          isMissingRecord: true,
        });
      }
      continue;
    }

    if (alloc.targetType === 'animal') {
      const animal = alloc.targetId ? animalById.get(alloc.targetId) : undefined;
      const key = alloc.targetId || alloc.id;
      if (seenAnimals.has(key)) continue;
      if (animal) {
        const buyerName = (animal.buyerName || '').trim() || undefined;
        const isSoldOrArchived =
          animal.status === 'Sold' || isAnimalArchived(animal) || Boolean(animal.deletedAtIso);
        if (buyerName) recordBuyer(buyerName);
        seenAnimals.set(key, {
          id: animal.id,
          name: (animal.name || '').trim() || 'Unnamed animal',
          tattoo: (animal.tattoo || '').trim(),
          status: animal.status,
          isSoldOrArchived,
          ...(buyerName ? { buyerName } : {}),
        });
      } else {
        seenAnimals.set(key, {
          id: key,
          name: alloc.targetLabel || 'Removed animal',
          tattoo: '',
          status: 'Removed',
          isSoldOrArchived: true,
        });
      }
    }
  }

  return {
    batchId: batch.id,
    brand: batch.brand,
    productName: batch.productName,
    lotNumber: batch.lotNumber,
    ...(batch.recallNote ? { recallNote: batch.recallNote } : {}),
    allocationCount: matchingAllocations.length,
    cages: [...seenCages.values()],
    litters: [...seenLitters.values()],
    animals: [...seenAnimals.values()],
    buyerNames: [...seenBuyers.values()],
  };
}

/**
 * Formats a recall exposure summary as plain text for copying/sharing.
 * Never includes HTML or invented dates.
 */
export function formatRecallExposureText(summary: FeedRecallExposureSummary): string {
  const title =
    [(summary.brand || '').trim(), (summary.productName || '').trim()].filter(Boolean).join(' — ') ||
    'Feed Batch';
  const lotTrimmed = (summary.lotNumber || '').trim();
  const lotLine = lotTrimmed ? `Lot #: ${lotTrimmed}` : 'Lot #: (not recorded)';
  const lines: string[] = [
    `RECALLED FEED IMPACT LIST`,
    title,
    lotLine,
  ];
  if (summary.recallNote?.trim()) {
    lines.push(`Recall note: ${summary.recallNote.trim()}`);
  }
  lines.push(`Recorded feed intakes: ${summary.allocationCount}`);

  if (summary.allocationCount === 0) {
    lines.push('', 'No feed intakes recorded for this batch yet.');
    return lines.join('\n');
  }

  if (summary.cages.length > 0) {
    lines.push('', `Cages / Pens (${summary.cages.length}):`);
    for (const c of summary.cages) {
      lines.push(`- ${c.label}${c.isMissingRecord ? ' (removed record)' : ''}`);
    }
  }

  if (summary.litters.length > 0) {
    lines.push('', `Litters (${summary.litters.length}):`);
    for (const l of summary.litters) {
      lines.push(`- ${l.label}${l.isMissingRecord ? ' (removed record)' : ''}`);
    }
  }

  if (summary.animals.length > 0) {
    lines.push('', `Animals (${summary.animals.length}):`);
    for (const a of summary.animals) {
      const idText = a.tattoo ? ` (${a.tattoo})` : '';
      const buyerText = a.buyerName ? ` — Buyer: ${a.buyerName}` : '';
      lines.push(`- ${a.name}${idText} [${a.status}]${buyerText}`);
    }
  }

  if (summary.buyerNames.length > 0) {
    lines.push('', `Buyer Heads-Up (${summary.buyerNames.length}):`);
    for (const buyer of summary.buyerNames) {
      lines.push(`- ${buyer}`);
    }
  }

  return lines.join('\n');
}

/**
 * Builds standalone printable HTML for a recall exposure summary with every dynamic value escaped.
 */
export function buildRecallExposurePrintHtml(summary: FeedRecallExposureSummary): string {
  const title =
    [(summary.brand || '').trim(), (summary.productName || '').trim()].filter(Boolean).join(' — ') ||
    'Feed Batch';
  const lotText = (summary.lotNumber || '').trim() || '(not recorded)';

  const renderList = (heading: string, items: readonly string[]) => {
    if (items.length === 0) return '';
    const lis = items.map((item) => `<li>${item}</li>`).join('');
    return `<section><h2>${escapeSafeHtml(heading)} (${items.length})</h2><ul>${lis}</ul></section>`;
  };

  const cagesHtml = renderList(
    'Cages / Pens',
    summary.cages.map(
      (c) => `${escapeSafeHtml(c.label)}${c.isMissingRecord ? ' <em>(removed record)</em>' : ''}`
    )
  );
  const littersHtml = renderList(
    'Litters',
    summary.litters.map(
      (l) => `${escapeSafeHtml(l.label)}${l.isMissingRecord ? ' <em>(removed record)</em>' : ''}`
    )
  );
  const animalsHtml = renderList(
    'Animals',
    summary.animals.map((a) => {
      const idPart = a.tattoo ? ` (${escapeSafeHtml(a.tattoo)})` : '';
      const buyerPart = a.buyerName ? ` — Buyer: ${escapeSafeHtml(a.buyerName)}` : '';
      return `${escapeSafeHtml(a.name)}${idPart} [${escapeSafeHtml(a.status)}]${buyerPart}`;
    })
  );
  const buyersHtml = renderList(
    'Buyer Heads-Up',
    summary.buyerNames.map((b) => escapeSafeHtml(b))
  );

  const emptyHtml =
    summary.allocationCount === 0
      ? '<p>No feed intakes recorded for this batch yet.</p>'
      : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>RECALLED — ${escapeSafeHtml(title)}</title>
<style>
body { font-family: system-ui, -apple-system, sans-serif; color: #1f2421; padding: 24px; line-height: 1.5; }
h1 { font-size: 20px; margin: 0 0 6px; }
h2 { font-size: 14px; margin: 18px 0 6px; border-bottom: 1px solid #d5d0c6; padding-bottom: 4px; }
.badge { display: inline-block; padding: 2px 8px; border: 1px solid #b42318; color: #b42318; font-weight: 700; font-size: 11px; border-radius: 4px; margin-bottom: 8px; }
.meta { font-size: 13px; color: #4a524c; margin: 0 0 12px; }
ul { margin: 0; padding-left: 20px; font-size: 13px; }
li { margin-bottom: 3px; }
</style>
</head>
<body>
<div class="badge">RECALLED FEED IMPACT LIST</div>
<h1>${escapeSafeHtml(title)}</h1>
<p class="meta">Lot #: <strong>${escapeSafeHtml(lotText)}</strong> &middot; Recorded feed intakes: <strong>${summary.allocationCount}</strong></p>
${summary.recallNote?.trim() ? `<p class="meta"><strong>Recall note:</strong> ${escapeSafeHtml(summary.recallNote.trim())}</p>` : ''}
${emptyHtml}
${cagesHtml}
${littersHtml}
${animalsHtml}
${buyersHtml}
</body>
</html>`;
}
