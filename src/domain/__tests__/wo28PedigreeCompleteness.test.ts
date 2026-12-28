/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import { countThreeGenKnownSlots } from '../pedigreeCalculator';
import type { Animal } from '../models';

function makeAnimal(id: string, sex: 'Male' | 'Female', sireId = '', damId = ''): Animal {
  return {
    id,
    species: 'Rabbit',
    name: id,
    tattoo: '',
    sex,
    breed: 'Holland Lop',
    variety: 'Solid',
    status: 'Active',
    birthDateIso: '2025-01-01',
    sireId,
    damId,
    weightGrams: 1500,
    genotype: [],
    genotypeRaw: '',
    legsCount: 0,
    registrationNumber: '',
    grandChampionNumber: '',
    cageLocation: '',
    breederName: '',
    ownerName: '',
    notes: '',
    createdAt: '2025-01-01T00:00:00Z',
    updatedAt: '2025-01-01T00:00:00Z',
  };
}

describe('WO-28 countThreeGenKnownSlots', () => {
  it('returns 0/14 with no parents and 2/14 with parents only', () => {
    const solo = makeAnimal('solo', 'Female');
    expect(countThreeGenKnownSlots(solo, new Map([['solo', solo]]))).toEqual({
      known: 0,
      total: 14,
    });

    const sire = makeAnimal('s', 'Male');
    const dam = makeAnimal('d', 'Female');
    const kid = makeAnimal('k', 'Female', 's', 'd');
    const map = new Map<string, Animal>([
      ['k', kid],
      ['s', sire],
      ['d', dam],
    ]);
    expect(countThreeGenKnownSlots(kid, map)).toEqual({ known: 2, total: 14 });
  });

  it('returns 14/14 for a complete 3-generation pedigree and counts linebred repeats', () => {
    const map = new Map<string, Animal>();
    const ggs: Animal[] = [];
    for (let i = 0; i < 8; i += 1) {
      const a = makeAnimal(`gg-${i}`, i % 2 === 0 ? 'Male' : 'Female');
      ggs.push(a);
      map.set(a.id, a);
    }
    const gs: Animal[] = [];
    for (let i = 0; i < 4; i += 1) {
      const a = makeAnimal(`g-${i}`, i % 2 === 0 ? 'Male' : 'Female', ggs[i * 2].id, ggs[i * 2 + 1].id);
      gs.push(a);
      map.set(a.id, a);
    }
    const sire = makeAnimal('s', 'Male', gs[0].id, gs[1].id);
    const dam = makeAnimal('d', 'Female', gs[2].id, gs[3].id);
    const subject = makeAnimal('subj', 'Male', sire.id, dam.id);
    map.set(sire.id, sire);
    map.set(dam.id, dam);
    map.set(subject.id, subject);
    expect(countThreeGenKnownSlots(subject, map)).toEqual({ known: 14, total: 14 });

    // Linebred: same grandsire in both sire and dam side still fills both slots
    const sharedGs = makeAnimal('shared-gs', 'Male');
    const s2 = makeAnimal('s2', 'Male', sharedGs.id, '');
    const d2 = makeAnimal('d2', 'Female', sharedGs.id, '');
    const subj2 = makeAnimal('subj2', 'Female', s2.id, d2.id);
    const linebredMap = new Map<string, Animal>([
      [subj2.id, subj2],
      [s2.id, s2],
      [d2.id, d2],
      [sharedGs.id, sharedGs],
    ]);
    expect(countThreeGenKnownSlots(subj2, linebredMap)).toEqual({ known: 4, total: 14 });
  });

  it('handles cycles and dangling parent IDs safely without infinite loops', () => {
    const a = makeAnimal('a', 'Male', 'b', 'missing-dam');
    const b = makeAnimal('b', 'Male', 'a', '');
    const map = new Map<string, Animal>([
      ['a', a],
      ['b', b],
    ]);
    // b fills generation 1 sire slot; b.sireId = a repeats subject on path so stops safely
    expect(countThreeGenKnownSlots(a, map)).toEqual({ known: 1, total: 14 });
  });
});
