/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { type Animal } from '../models';
import { findBiggestPayoffPedigreeGaps } from '../pedigreeGapFinder';

function makeAnimal(overrides: Partial<Animal> & { id: string; name: string }): Animal {
  return {
    tattoo: '',
    species: 'Rabbit',
    breed: 'Holland Lop',
    variety: 'Black',
    sex: 'Female',
    status: 'Active',
    birthDateIso: '2025-05-10',
    weightGrams: 1650,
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
    createdAt: '2025-05-10T12:00:00.000Z',
    updatedAt: '2025-05-10T12:00:00.000Z',
    ...overrides,
  };
}

describe('findBiggestPayoffPedigreeGaps (WO-36)', () => {
  it('excludes 14/14 complete and 0/14 blank animals and counts them accurately', () => {
    const animals: Animal[] = [];
    const buildTree = (prefix: string) => {
      const mk = (id: string, sex: 'Male' | 'Female', sireId = '', damId = '') => {
        animals.push(makeAnimal({ id: `${prefix}-${id}`, name: `${prefix}-${id}`, sex, sireId, damId }));
      };
      // Gen 3
      for (const g3 of ['sss', 'ssd', 'sds', 'sdd', 'dss', 'dsd', 'dds', 'ddd']) {
        mk(g3, g3.endsWith('s') ? 'Male' : 'Female');
      }
      // Gen 2
      mk('ss', 'Male', `${prefix}-sss`, `${prefix}-ssd`);
      mk('sd', 'Female', `${prefix}-sds`, `${prefix}-sdd`);
      mk('ds', 'Male', `${prefix}-dss`, `${prefix}-dsd`);
      mk('dd', 'Female', `${prefix}-dds`, `${prefix}-ddd`);
      // Gen 1
      mk('s', 'Male', `${prefix}-ss`, `${prefix}-sd`);
      mk('d', 'Female', `${prefix}-ds`, `${prefix}-dd`);
      // Root
      mk('root', 'Female', `${prefix}-s`, `${prefix}-d`);
    };

    buildTree('full');
    animals.push(makeAnimal({ id: 'blank', name: 'Blank' }));

    const report = findBiggestPayoffPedigreeGaps(animals, { speciesName: 'Rabbit' });
    expect(report.completeCount).toBe(1);
    // 14 ancestors of 'full' have <14 slots (12 of them are 6/14, 2/14, or 0/14)
    expect(report.items.some((i) => i.animalId === 'full-root')).toBe(false);
    expect(report.items.some((i) => i.animalId === 'blank')).toBe(false);
    expect(report.blankCount).toBeGreaterThanOrEqual(1);
  });

  it('reports only the highest-level missing ancestor instead of dumping 7 redundant slots', () => {
    const dam = makeAnimal({ id: 'dam', name: 'Dam', sex: 'Female' });
    const subject = makeAnimal({ id: 'subj', name: 'Subj', sireId: '', damId: 'dam' });
    const report = findBiggestPayoffPedigreeGaps([dam, subject], { speciesName: 'Rabbit' });
    const item = report.items.find((i) => i.animalId === 'subj');
    expect(item).toBeDefined();
    expect(item?.known3Gen).toBe(1);
    expect(item?.missingCount).toBe(13);
    // Sire (gen 1) missing -> only 1 sire-side root label; Dam's parents (gen 2) missing -> 2 labels
    expect(item?.topMissingRootLabels).toHaveLength(3);
    expect(item?.missingSlotLabels).toHaveLength(13);
  });

  it('handles cycles and dangling or cross-species parent IDs safely', () => {
    const a = makeAnimal({ id: 'a', name: 'Alpha', sex: 'Male', sireId: 'b', damId: 'missing-id' });
    const b = makeAnimal({ id: 'b', name: 'Beta', sex: 'Male', sireId: 'a', damId: 'cross-species' });
    const other = makeAnimal({ id: 'cross-species', name: 'Goat', species: 'Goat', sex: 'Female' });
    const report = findBiggestPayoffPedigreeGaps([a, b, other], { speciesName: 'Rabbit' });
    expect(report.items.map((i) => i.animalId).sort()).toEqual(['a', 'b']);
    expect(report.items.find((i) => i.animalId === 'a')?.known3Gen).toBe(1);
  });

  it('excludes deleted, cold-stored, archived, and sample-managed animals by default', () => {
    const sire = makeAnimal({ id: 'sire', name: 'Sire', sex: 'Male' });
    const archived = makeAnimal({ id: 'arch', name: 'Archived', sireId: 'sire', archived: true });
    const deleted = makeAnimal({ id: 'del', name: 'Deleted', sireId: 'sire', deletedAtIso: '2026-01-01T00:00:00Z' });
    const cold = makeAnimal({ id: 'cold', name: 'Cold', sireId: 'sire', offloadedColdKey: 'cold-1' });
    const sampleParent = makeAnimal({ id: 'seed-p', name: 'SampleParent' });
    const sampleChild = makeAnimal({ id: 'sample-c', name: 'SampleChild', sireId: 'seed-p' });
    const active = makeAnimal({ id: 'act', name: 'Active', sireId: 'sire' });

    const report = findBiggestPayoffPedigreeGaps(
      [sire, archived, deleted, cold, sampleParent, sampleChild, active],
      { speciesName: 'Rabbit' }
    );
    expect(report.items.map((i) => i.animalId)).toEqual(['act']);
  });

  it('sorts deterministically by known3Gen DESC, name ASC, id ASC and caps at 15', () => {
    const p1 = makeAnimal({ id: 'p1', name: 'P1', sex: 'Male' });
    const p2 = makeAnimal({ id: 'p2', name: 'P2', sex: 'Female' });
    const animals: Animal[] = [p1, p2];
    for (let i = 0; i < 18; i += 1) {
      animals.push(
        makeAnimal({
          id: `a-${String(i).padStart(2, '0')}`,
          name: i < 2 ? 'A Same' : `Bun ${String(i).padStart(2, '0')}`,
          sireId: 'p1',
          damId: i === 5 ? 'p2' : '',
        })
      );
    }
    const report = findBiggestPayoffPedigreeGaps(animals, { speciesName: 'Rabbit' });
    expect(report.totalWithGaps).toBe(18);
    expect(report.items).toHaveLength(15);
    expect(report.items[0].animalId).toBe('a-05'); // 2/14 beats 1/14
    expect(report.items.slice(1, 3).map((i) => i.animalId)).toEqual(['a-00', 'a-01']); // tie on 'A Same' sorted by ID

    const zeroCap = findBiggestPayoffPedigreeGaps(animals, {
      speciesName: 'Rabbit',
      maxResults: 0,
    });
    expect(zeroCap.items).toEqual([]);
    expect(zeroCap.totalWithGaps).toBe(18);
  });
});
