/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from 'vitest';
import type { Animal } from '../models';
import {
  buildAnimalTransferPacket,
  buildEmergencyHerdSummaryRows,
  buildTransferPacketFileName,
  buildTransferPacketImportPreview,
  MAX_TRANSFER_PACKET_BYTES,
  planTransferPacketImport,
  TRANSFER_PACKET_FORMAT,
  TRANSFER_PACKET_VERSION,
  validateTransferPacket,
} from '../transferPacket';

// Minimal valid 1x1 PNG header + body bytes for MIME magic-byte verification tests.
const VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function makeAnimal(overrides: Partial<Animal> & { id: string; name: string }): Animal {
  return {
    tattoo: '',
    species: 'Rabbit',
    breed: 'Holland Lop',
    variety: 'Broken Tort',
    sex: 'Female',
    status: 'Active',
    birthDateIso: '2025-05-10',
    weightGrams: 1650,
    genotype: [],
    genotypeRaw: '',
    registrationNumber: '',
    grandChampionNumber: '',
    legsCount: 0,
    cageLocation: 'A-1',
    breederName: 'Clover Creek',
    ownerName: 'Private Owner',
    buyerName: 'Secret Buyer',
    salePriceCents: 25000,
    purchaseCostCents: 15000,
    askingPriceCents: 30000,
    saleNotes: 'DO NOT EXPORT SALE NOTE',
    sireId: '',
    damId: '',
    notes: 'DO NOT EXPORT PRIVATE NOTE',
    createdAt: '2025-05-10T12:00:00.000Z',
    updatedAt: '2025-05-10T12:00:00.000Z',
    ...overrides,
  };
}

function makeLinebredHerd(): Animal[] {
  // Common grandsire shared on both sire and dam lines to test deduplication.
  const sharedGs = makeAnimal({ id: 'gs', name: 'Founder Buck', tattoo: 'FB1', sex: 'Male' });
  const gd1 = makeAnimal({ id: 'gd1', name: 'Matriarch A', tattoo: 'MA1', sex: 'Female' });
  const gd2 = makeAnimal({ id: 'gd2', name: 'Matriarch B', tattoo: 'MB1', sex: 'Female' });
  const sire = makeAnimal({
    id: 's1',
    name: 'Sire One',
    tattoo: 'S1',
    sex: 'Male',
    sireId: 'gs',
    damId: 'gd1',
  });
  const dam = makeAnimal({
    id: 'd1',
    name: 'Dam One',
    tattoo: 'D1',
    sex: 'Female',
    sireId: 'gs',
    damId: 'gd2',
  });
  const subject = makeAnimal({
    id: 'sub',
    name: 'Show Star',
    tattoo: 'SS26-01',
    sex: 'Female',
    sireId: 's1',
    damId: 'd1',
    registrationNumber: 'REG-123',
    grandChampionNumber: 'GC-45',
    legsCount: 3,
    genotypeRaw: 'aa B_ C_ D_ ee',
  });
  const unrelated = makeAnimal({
    id: 'other',
    name: 'Unrelated Herd Mate',
    tattoo: 'ZZ9',
    sex: 'Male',
  });
  return [sharedGs, gd1, gd2, sire, dam, subject, unrelated];
}

describe('transferPacket (WO-10)', () => {
  it('builds a valid 3/4-gen packet, dedupes linebred ancestors, and excludes every private field', () => {
    const animals = makeLinebredHerd();
    const packet = buildAnimalTransferPacket({ animals, animalPhotos: [] }, 'sub', {
      maxGenerations: 4,
      includePhoto: true,
      subjectPhotoDataUrl: VALID_PNG_DATA_URL,
      nowIso: '2026-06-01T12:00:00.000Z',
    });

    expect(packet.format).toBe(TRANSFER_PACKET_FORMAT);
    expect(packet.version).toBe(TRANSFER_PACKET_VERSION);
    expect(packet.maxGenerations).toBe(4);
    expect(packet.nodes).toHaveLength(6); // sub + sire + dam + sharedGs (once!) + gd1 + gd2
    expect(packet.nodes.map((n) => n.name)).not.toContain('Unrelated Herd Mate');
    expect(packet.nodes[0].photoDataUrl).toBe(VALID_PNG_DATA_URL);
    expect(packet.nodes.slice(1).every((n) => n.photoDataUrl === undefined)).toBe(true);

    // Enumerated zero-private-field privacy check.
    const serialized = JSON.stringify(packet);
    const forbiddenFields = [
      'buyerName',
      'salePriceCents',
      'purchaseCostCents',
      'askingPriceCents',
      'saleNotes',
      'ownerName',
      'notes',
      'cageLocation',
      'Secret Buyer',
      'DO NOT EXPORT SALE NOTE',
      'DO NOT EXPORT PRIVATE NOTE',
      'Private Owner',
    ];
    for (const token of forbiddenFields) {
      expect(serialized).not.toContain(token);
    }

    const validated = validateTransferPacket(serialized);
    expect(validated.ok).toBe(true);
    expect(buildTransferPacketFileName('Show Star', 'SS26-01')).toBe(
      'show-star-ss26-01.pedigree-transfer.json'
    );
  });

  it('never fabricates homozygosity when genotype is absent', () => {
    const animals = [makeAnimal({ id: 'a1', name: 'Plain Bunny', genotypeRaw: '' })];
    const packet = buildAnimalTransferPacket({ animals, animalPhotos: [] }, 'a1', {
      maxGenerations: 3,
    });
    expect(packet.nodes[0].genotypeText).toBeUndefined();
  });

  it('rejects hostile inputs: version, size, spoofed MIME, __proto__, and ancestor cycles', () => {
    const valid = buildAnimalTransferPacket(
      { animals: makeLinebredHerd(), animalPhotos: [] },
      'sub',
      { maxGenerations: 3, nowIso: '2026-06-01T12:00:00.000Z' }
    );

    // Newer version
    expect(validateTransferPacket({ ...valid, version: 99 }).ok).toBe(false);

    // Oversized (> 2 MB)
    const oversized = JSON.stringify({ ...valid, pad: 'x'.repeat(MAX_TRANSFER_PACKET_BYTES + 10) });
    expect(validateTransferPacket(oversized).ok).toBe(false);

    // Spoofed photo MIME (SVG disguised as PNG)
    const svgBase64 = 'PHN2Zy8+AAAAAAAAAAAA';
    const spoofed = {
      ...valid,
      nodes: [{ ...valid.nodes[0], photoDataUrl: `data:image/png;base64,${svgBase64}` }, ...valid.nodes.slice(1)],
    };
    expect(validateTransferPacket(spoofed).ok).toBe(false);

    // Photo on non-subject node
    const ancestorPhoto = {
      ...valid,
      nodes: [valid.nodes[0], { ...valid.nodes[1], photoDataUrl: VALID_PNG_DATA_URL }, ...valid.nodes.slice(2)],
    };
    expect(validateTransferPacket(ancestorPhoto).ok).toBe(false);

    // Prototype pollution key in raw JSON
    const pollutedJson = JSON.stringify(valid).replace(
      '"format":',
      '"__proto__":{"polluted":true},"format":'
    );
    expect(validateTransferPacket(pollutedJson).ok).toBe(false);

    // Ancestor cycle (p1 -> p2 -> p1)
    const cyclic = {
      ...valid,
      nodes: [
        { packetLocalId: 'p1', name: 'A', species: 'Rabbit', sireLocalId: 'p2' },
        { packetLocalId: 'p2', name: 'B', species: 'Rabbit', sireLocalId: 'p1' },
      ],
    };
    const cycleRes = validateTransferPacket(cyclic);
    expect(cycleRes.ok).toBe(false);
    if (!cycleRes.ok) {
      expect(cycleRes.error).toMatch(/loop/i);
    }
  });

  it('refuses species mismatch, remaps IDs, clamps future dates, and flags duplicates/sample ancestors', () => {
    const packet = buildAnimalTransferPacket(
      { animals: makeLinebredHerd(), animalPhotos: [] },
      'sub',
      { maxGenerations: 3, nowIso: '2099-01-01T00:00:00.000Z' }
    );

    const mismatch = planTransferPacketImport(packet, 'Goat', []);
    expect(mismatch.ok).toBe(false);

    const existing = [
      makeAnimal({ id: 'seed-sample-1', name: 'Founder Buck', tattoo: 'FB1' }),
    ];
    let counter = 0;
    const plan = planTransferPacketImport(packet, 'Rabbit', existing, {
      nowMs: Date.parse('2026-12-01T00:00:00.000Z'),
      generateId: () => `new_${++counter}`,
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;

    expect(plan.timestampClamped).toBe(true);
    expect(plan.exportedAt).toBe('2026-12-01T00:00:00.000Z');
    expect(plan.subjectAnimalId).toBe('new_1');
    expect(plan.duplicateMatches).toHaveLength(1);
    expect(plan.duplicateMatches[0].isSampleMatch).toBe(true);
    expect(plan.sampleAncestorWarnings).toHaveLength(1);

    const preview = buildTransferPacketImportPreview(packet, plan, 'show-star.pedigree-transfer.json');
    expect(preview.animals).toHaveLength(6);
    expect(preview.parentLinksResolved).toBeGreaterThan(0);
  });

  it('builds concise emergency printable herd summary rows', () => {
    const rows = buildEmergencyHerdSummaryRows(makeLinebredHerd(), 'Rabbit');
    expect(rows.length).toBe(7);
    const star = rows.find((r) => r.id === 'sub');
    expect(star?.sireLabel).toBe('Sire One (S1)');
    expect(star?.damLabel).toBe('Dam One (D1)');
  });
});
