import { describe, expect, it } from 'vitest';
import {
  buildFeedRecallExposure,
  buildRecallExposurePrintHtml,
  formatRecallExposureText,
} from '../feedRecallImpact';
import { traceFeedLotToCagesAndLitters } from '../feedInventory';
import type { Animal, BreedingRecord, CageLocation, FeedAllocation, FeedBatch } from '../models';

const baseBatch: FeedBatch = {
  id: 'batch-1',
  species: 'Rabbit',
  brand: 'Valley Mill',
  productName: '16% Show Pellets',
  lotNumber: '',
  millCode: '',
  manufactureDateIso: '',
  purchaseDateIso: '2025-05-01',
  bagCount: 2,
  bagWeightValue: 50,
  bagWeightUnit: 'lbs',
  totalQuantity: 100,
  remainingQuantity: 40,
  lowStockThreshold: 20,
  supplierName: 'Co-op',
  notes: '',
  recallFlagged: true,
  recallNote: 'Mold odor <script>alert(1)</script>',
  createdAt: '2025-05-01T00:00:00.000Z',
  updatedAt: '2025-05-01T00:00:00.000Z',
};

function makeAlloc(overrides: Partial<FeedAllocation> & { id: string }): FeedAllocation {
  return {
    species: 'Rabbit',
    feedBatchId: 'batch-1',
    targetType: 'cage',
    targetId: 'cage-1',
    targetLabel: 'Cage A1',
    dateIso: '2025-05-02',
    quantity: 5,
    unit: 'lbs',
    notes: '',
    createdAt: '2025-05-02T00:00:00.000Z',
    updatedAt: '2025-05-02T00:00:00.000Z',
    ...overrides,
  };
}

describe('feedRecallImpact (WO-54)', () => {
  it('traces allocations by feedBatchId even when lotNumber is blank', () => {
    const cages: CageLocation[] = [
      {
        id: 'cage-1',
        species: 'Rabbit',
        label: 'Row A-1',
        section: 'Main Barn',
        capacity: 1,
        notes: '',
        createdAt: '',
        updatedAt: '',
      },
    ];
    const breedings: BreedingRecord[] = [
      {
        id: 'br-1',
        species: 'Rabbit',
        sireId: 's1',
        damId: 'd1',
        sireName: 'Buck',
        damName: 'Doe',
        bredDateIso: '2025-04-01',
        expectedDueDateIso: '2025-05-02',
        actualBirthDateIso: '2025-05-01',
        projectedCoiPercent: 0,
        liveCount: 6,
        stillbornCount: 0,
        fosteredCount: 0,
        weanedCount: 0,
        offspringCreated: false,
        notes: '',
        status: 'Born',
        createdAt: '',
        updatedAt: '',
      },
    ];
    const animals: Animal[] = [
      {
        id: 'an-1',
        tattoo: 'R1',
        name: 'Clover',
        species: 'Rabbit',
        breed: 'Rex',
        variety: 'Black',
        sex: 'Female',
        status: 'Sold',
        buyerName: 'Jane Doe',
        birthDateIso: '2025-01-01',
        weightGrams: 3200,
        genotype: [],
        genotypeRaw: '',
        registrationNumber: '',
        grandChampionNumber: '',
        legsCount: 0,
        cageLocation: '',
        breederName: '',
        ownerName: '',
        sireId: '',
        damId: '',
        notes: '',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'an-2',
        tattoo: 'R2',
        name: 'Bramble',
        species: 'Rabbit',
        breed: 'Rex',
        variety: 'Blue',
        sex: 'Male',
        status: 'Sold',
        buyerName: 'jane doe',
        birthDateIso: '2025-01-01',
        weightGrams: 3400,
        genotype: [],
        genotypeRaw: '',
        registrationNumber: '',
        grandChampionNumber: '',
        legsCount: 0,
        cageLocation: '',
        breederName: '',
        ownerName: '',
        sireId: '',
        damId: '',
        notes: '',
        createdAt: '',
        updatedAt: '',
      },
    ];

    const allocations: FeedAllocation[] = [
      makeAlloc({ id: 'al-1', targetType: 'cage', targetId: 'cage-1', targetLabel: 'Row A-1' }),
      makeAlloc({ id: 'al-2', targetType: 'cage', targetId: 'cage-1', targetLabel: 'Row A-1' }),
      makeAlloc({ id: 'al-3', targetType: 'litter', targetId: 'br-1', targetLabel: 'Doe litter' }),
      makeAlloc({ id: 'al-4', targetType: 'animal', targetId: 'an-1', targetLabel: 'Clover' }),
      makeAlloc({ id: 'al-5', targetType: 'animal', targetId: 'an-2', targetLabel: 'Bramble' }),
      makeAlloc({
        id: 'al-other',
        feedBatchId: 'batch-other',
        targetType: 'cage',
        targetId: 'cage-other',
        targetLabel: 'Ignore Me',
      }),
    ];

    const summary = buildFeedRecallExposure(baseBatch, allocations, cages, breedings, animals);
    expect(summary.allocationCount).toBe(5);
    expect(summary.cages).toHaveLength(1);
    expect(summary.litters).toHaveLength(1);
    expect(summary.animals).toHaveLength(2);
    expect(summary.buyerNames).toEqual(['Jane Doe']);
    expect(summary.animals[0].isSoldOrArchived).toBe(true);
  });

  it('preserves allocations targeting removed cages, litters, and animals', () => {
    const allocations: FeedAllocation[] = [
      makeAlloc({ id: 'al-c', targetType: 'cage', targetId: 'gone-c', targetLabel: 'Old Hut <b>' }),
      makeAlloc({ id: 'al-l', targetType: 'litter', targetId: 'gone-l', targetLabel: 'Spring Litter' }),
      makeAlloc({ id: 'al-a', targetType: 'animal', targetId: 'gone-a', targetLabel: 'Sold Buck' }),
    ];

    const summary = buildFeedRecallExposure(baseBatch, allocations, [], [], []);
    expect(summary.cages[0]).toEqual({
      id: 'gone-c',
      label: 'Old Hut <b>',
      isMissingRecord: true,
    });
    expect(summary.litters[0]).toEqual({
      id: 'gone-l',
      label: 'Spring Litter',
      isMissingRecord: true,
    });
    expect(summary.animals[0]).toEqual({
      id: 'gone-a',
      name: 'Sold Buck',
      tattoo: '',
      status: 'Removed',
      isSoldOrArchived: true,
    });

    const html = buildRecallExposurePrintHtml(summary);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('Old Hut &lt;b&gt;');
  });

  it('formats a calm empty state when there are zero allocations', () => {
    const summary = buildFeedRecallExposure(
      { ...baseBatch, recallNote: 'Possible mold odor' },
      [],
      [],
      [],
      []
    );
    expect(summary.allocationCount).toBe(0);
    const text = formatRecallExposureText(summary);
    expect(text).toContain('No feed intakes recorded for this batch yet.');
    expect(text).toContain('Recall note: Possible mold odor');
    expect(text).not.toContain('<p>');
  });

  it('trims whitespace brand/productName and marks soft-deleted animals as archived', () => {
    const summary = buildFeedRecallExposure(
      { ...baseBatch, brand: '   ', productName: '  ' },
      [
        makeAlloc({
          id: 'al-del',
          targetType: 'animal',
          targetId: 'an-del',
          targetLabel: 'Ghost',
        }),
      ],
      [],
      [],
      [
        {
          id: 'an-del',
          tattoo: '  ',
          name: '  ',
          species: 'Rabbit',
          breed: 'Rex',
          variety: 'Black',
          sex: 'Female',
          status: 'Active',
          deletedAtIso: '2026-03-02T00:00:00Z',
          birthDateIso: '',
          weightGrams: 0,
          genotype: [],
          genotypeRaw: '',
          registrationNumber: '',
          grandChampionNumber: '',
          legsCount: 0,
          cageLocation: '',
          breederName: '',
          ownerName: '',
          sireId: '',
          damId: '',
          notes: '',
          createdAt: '',
          updatedAt: '',
        },
      ]
    );
    expect(summary.animals[0]).toMatchObject({
      name: 'Unnamed animal',
      tattoo: '',
      isSoldOrArchived: true,
    });
    expect(formatRecallExposureText(summary)).toContain('\nFeed Batch\n');
  });

  it('includes blank-lot recalled batches in traceFeedLotToCagesAndLitters without colliding groups', () => {
    const b1: FeedBatch = { ...baseBatch, id: 'blank-1', lotNumber: '', recallFlagged: true };
    const b2: FeedBatch = { ...baseBatch, id: 'blank-2', lotNumber: '  ', recallFlagged: true };
    const cages: CageLocation[] = [
      {
        id: 'cage-empty-lot',
        species: 'Rabbit',
        label: 'Cage Z',
        section: 'West',
        capacity: 1,
        feedLotName: '',
        notes: '',
        createdAt: '',
        updatedAt: '',
      },
    ];
    const results = traceFeedLotToCagesAndLitters({
      lotQuery: '',
      batches: [b1, b2],
      allocations: [makeAlloc({ id: 'al-b1', feedBatchId: 'blank-1', targetType: 'cage', targetId: 'cage-empty-lot' })],
      cages,
      breedings: [],
      animals: [],
    });
    expect(results).toHaveLength(2);
    expect(results.map((r) => r.lotKey).sort()).toEqual(['BATCH:blank-1', 'BATCH:blank-2']);
    expect(results.find((r) => r.lotKey === 'BATCH:blank-1')?.linkedCages.map((c) => c.id)).toEqual([
      'cage-empty-lot',
    ]);
    expect(results.find((r) => r.lotKey === 'BATCH:blank-2')?.linkedCages).toEqual([]);
  });
});
