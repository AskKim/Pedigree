/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Builds and checks single-animal offline transfer files
 * (`.pedigree-transfer.json`) so one animal and its 3- or 4-generation pedigree
 * can move between devices with zero cloud and zero private seller data.
 *
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Pure TypeScript transfer packet codec (`src/domain/transferPacket.ts`).
 * Zero DOM/React imports. Documented format contract:
 *
 * Format: `free-pedigree-transfer`, Version: `1`, Max size: `2 MB` UTF-8.
 * Nodes are flat (`nodes[]`, max 15 for 3-gen / 31 for 4-gen), deduplicated for
 * linebred shared ancestors, linked via `sireLocalId` / `damLocalId` referencing
 * `packetLocalId`. Optional `photoDataUrl` is allowed ONLY on the subject node
 * and strictly validated as base64 `image/jpeg`, `image/png`, or `image/webp`
 * including decoded magic-byte verification.
 *
 * Privacy contract: NEVER includes CRM data, buyer contacts, sale/purchase/asking
 * prices, sale notes, private care/internal notes, unrelated herd animals, or
 * fabricated genotypes.
 */

import { randomHexToken } from '@engine/primitives/randomToken';
import { formatCompactCarrierDisclosure } from './carrierGenetics';
import { formatGrandChampionNumber } from './grandChampionLabel';
import type { PlatformImportPreview, StagedImportedPhoto } from './importers/importerTypes';
import {
  collectSampleManagedAnimalIds,
  isSameSpecies,
  isSampleTestingId,
  normalizeBreedKey,
  type Animal,
  type BiologicalSex,
  type WorkspaceSnapshot,
} from './models';
import { buildPedigreeSlots, buildSpeciesHerdMap } from './pedigreeCalculator';
import { formatLegCount } from './showResults';

export const TRANSFER_PACKET_FORMAT = 'free-pedigree-transfer' as const;
export const TRANSFER_PACKET_VERSION = 1 as const;
export const MAX_TRANSFER_PACKET_BYTES = 2 * 1024 * 1024;
export const TRANSFER_PACKET_EXTENSION = '.pedigree-transfer.json' as const;
export const TRANSFER_PACKET_PLATFORM_ID = 'transfer-packet' as const;

export const ALLOWED_TRANSFER_PHOTO_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export interface TransferAnimalNode {
  packetLocalId: string;
  name: string;
  species: string;
  breed?: string;
  variety?: string;
  sex?: string;
  dob?: string;
  tattoo?: string;
  weight?: string;
  sireLocalId?: string;
  damLocalId?: string;
  sourceFarm?: string;
  regNumber?: string;
  genotypeText?: string;
  carrierDisclosures?: string[];
  showHonors?: string[];
  photoDataUrl?: string; // Subject only
}

export interface PedigreeTransferPacketV1 {
  format: typeof TRANSFER_PACKET_FORMAT;
  version: typeof TRANSFER_PACKET_VERSION;
  exportedAt: string;
  species: string;
  maxGenerations: 3 | 4;
  subjectLocalId: string;
  nodes: TransferAnimalNode[]; // Max 15 for 3-gen, max 31 for 4-gen
}

export type TransferPacketValidationResult =
  | { ok: true; packet: PedigreeTransferPacketV1 }
  | { ok: false; error: string };

export interface TransferPacketDuplicateMatch {
  packetLocalId: string;
  incomingName: string;
  incomingTattoo: string;
  existingAnimalId: string;
  existingName: string;
  existingTattoo: string;
  matchReason: 'tattoo' | 'name';
  isSampleMatch: boolean;
}

export type TransferPacketImportPlan =
  | {
      ok: true;
      targetSpecies: string;
      exportedAt: string;
      timestampClamped: boolean;
      subjectAnimalId: string;
      idMap: Record<string, string>;
      animals: Animal[];
      duplicateMatches: TransferPacketDuplicateMatch[];
      sampleAncestorWarnings: string[];
      subjectPhotoDataUrl?: string;
      parentLinksResolved: number;
    }
  | {
      ok: false;
      error: string;
    };

export interface BuildTransferPacketOptions {
  maxGenerations: 3 | 4;
  includePhoto?: boolean;
  subjectPhotoDataUrl?: string | null;
  nowIso?: string;
}

function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code <= 0x7f) bytes += 1;
    else if (code <= 0x7ff) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

function cleanOptionalText(raw: string | undefined | null, maxLen = 200): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, maxLen);
  return trimmed ? trimmed : undefined;
}

function sanitizeSafeFileStem(raw: string): string {
  const cleaned = (raw || 'animal')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'animal';
}

export function buildTransferPacketFileName(animalName: string, tattoo?: string): string {
  const stem = sanitizeSafeFileStem(
    [animalName, tattoo].filter((part) => Boolean(part && part.trim())).join('-')
  );
  return `${stem}${TRANSFER_PACKET_EXTENSION}`;
}

export function clampTransferTimestamp(rawIso: string, nowMs: number = Date.now()): {
  iso: string;
  clamped: boolean;
} {
  const parsed = Date.parse(rawIso);
  if (!Number.isFinite(parsed)) {
    return { iso: new Date(nowMs).toISOString(), clamped: true };
  }
  if (parsed > nowMs) {
    return { iso: new Date(nowMs).toISOString(), clamped: true };
  }
  return { iso: new Date(parsed).toISOString(), clamped: false };
}

function decodeBase64Prefix(b64: string, maxBytes: number): Uint8Array | null {
  const clean = b64.replace(/\s+/g, '');
  if (!clean || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean) || clean.length % 4 === 1) {
    return null;
  }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const out: number[] = [];
  for (let i = 0; i < clean.length && out.length < maxBytes; i += 4) {
    const c1 = clean[i];
    const c2 = clean[i + 1];
    const c3 = clean[i + 2];
    const c4 = clean[i + 3];
    const v1 = alphabet.indexOf(c1);
    const v2 = alphabet.indexOf(c2);
    if (v1 < 0 || v2 < 0) return null;
    const v3 = c3 === '=' || c3 === undefined ? -1 : alphabet.indexOf(c3);
    const v4 = c4 === '=' || c4 === undefined ? -1 : alphabet.indexOf(c4);
    if ((c3 && c3 !== '=' && v3 < 0) || (c4 && c4 !== '=' && v4 < 0)) return null;
    out.push((v1 << 2) | (v2 >> 4));
    if (v3 >= 0 && out.length < maxBytes) {
      out.push(((v2 & 15) << 4) | (v3 >> 2));
    }
    if (v4 >= 0 && out.length < maxBytes) {
      out.push(((v3 & 3) << 6) | v4);
    }
  }
  return new Uint8Array(out);
}

/**
 * Verifies a photo data URL has an allowed MIME type AND matching binary magic bytes.
 */
export function isValidTransferPhotoDataUrl(dataUrl: string): boolean {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return false;
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
  if (!match) return false;
  const mime = match[1].toLowerCase();
  const payload = match[2];
  const header = decodeBase64Prefix(payload, 16);
  if (!header || header.length < 12) return false;

  if (mime === 'image/jpeg') {
    return header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  }
  if (mime === 'image/png') {
    return (
      header[0] === 0x89 &&
      header[1] === 0x50 &&
      header[2] === 0x4e &&
      header[3] === 0x47 &&
      header[4] === 0x0d &&
      header[5] === 0x0a &&
      header[6] === 0x1a &&
      header[7] === 0x0a
    );
  }
  if (mime === 'image/webp') {
    return (
      header[0] === 0x52 &&
      header[1] === 0x49 &&
      header[2] === 0x46 &&
      header[3] === 0x46 &&
      header[8] === 0x57 &&
      header[9] === 0x45 &&
      header[10] === 0x42 &&
      header[11] === 0x50
    );
  }
  return false;
}

function decodeBase64ToBytes(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const clean = match[2].replace(/\s+/g, '');
  const maxBytes = Math.ceil((clean.length * 3) / 4);
  const bytes = decodeBase64Prefix(clean, maxBytes);
  if (!bytes) return null;
  return { mime, bytes };
}

function hasForbiddenKeysDeep(value: unknown, seen = new Set<unknown>()): boolean {
  if (!value || typeof value !== 'object') return false;
  if (seen.has(value)) return false;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      if (hasForbiddenKeysDeep(item, seen)) return true;
    }
    return false;
  }
  const names = Object.getOwnPropertyNames(value);
  for (const key of names) {
    if (FORBIDDEN_OBJECT_KEYS.has(key)) return true;
    if (hasForbiddenKeysDeep((value as Record<string, unknown>)[key], seen)) return true;
  }
  return false;
}

function rawJsonHasForbiddenKey(rawJson: string): boolean {
  return /"(?:__proto__|constructor|prototype)"\s*:/.test(rawJson);
}

function buildShowHonorsList(animal: Animal): string[] | undefined {
  const honors: string[] = [];
  const gc = formatGrandChampionNumber(animal.grandChampionNumber);
  if (gc) honors.push(gc);
  if (Number.isFinite(animal.legsCount) && animal.legsCount > 0) {
    honors.push(formatLegCount(animal.legsCount));
  }
  return honors.length > 0 ? honors : undefined;
}

function buildCarrierDisclosureList(
  animal: Animal,
  herdById: Map<string, Animal>
): string[] | undefined {
  const compact = formatCompactCarrierDisclosure(animal, {
    herdById,
    includeLineage: false,
    includeCleared: true,
  });
  if (!compact) return undefined;
  const items = compact
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length > 0 ? items : undefined;
}

/**
 * Builds a single-animal `.pedigree-transfer.json` packet with 3- or 4-gen closure.
 * Deduplicates linebred shared ancestors and excludes every private seller field.
 */
export function buildAnimalTransferPacket(
  snapshot: Pick<WorkspaceSnapshot, 'animals' | 'animalPhotos'>,
  subjectAnimalId: string,
  options: BuildTransferPacketOptions
): PedigreeTransferPacketV1 {
  const subject = snapshot.animals.find((a) => a.id === subjectAnimalId);
  if (!subject) {
    throw new Error('Selected animal was not found in this herd.');
  }
  const maxGenerations: 3 | 4 = options.maxGenerations === 4 ? 4 : 3;
  const herdById = buildSpeciesHerdMap(snapshot.animals, subject.species);
  const slots = buildPedigreeSlots(subject, herdById, maxGenerations);

  // Dedupe linebred shared ancestors while preserving stable order (subject first).
  const orderedAnimals: Animal[] = [subject];
  const seenIds = new Set<string>([subject.id]);
  for (const slot of slots) {
    if (!slot.animal || seenIds.has(slot.animal.id)) continue;
    if (orderedAnimals.length >= (maxGenerations === 3 ? 15 : 31)) break;
    seenIds.add(slot.animal.id);
    orderedAnimals.push(slot.animal);
  }

  const localIdByAnimalId = new Map<string, string>();
  orderedAnimals.forEach((animal, idx) => {
    localIdByAnimalId.set(animal.id, `p${idx + 1}`);
  });

  // Optional subject-only photo.
  let safePhotoUrl: string | undefined;
  if (options.includePhoto) {
    const candidatePhoto =
      options.subjectPhotoDataUrl ??
      snapshot.animalPhotos?.find((p) => p.animalId === subject.id && p.isPrimary)?.dataUrl ??
      snapshot.animalPhotos?.find((p) => p.animalId === subject.id)?.dataUrl;
    if (candidatePhoto && isValidTransferPhotoDataUrl(candidatePhoto)) {
      safePhotoUrl = candidatePhoto;
    }
  }

  const nodes: TransferAnimalNode[] = orderedAnimals.map((animal) => {
    const isSubject = animal.id === subject.id;
    const node: TransferAnimalNode = {
      packetLocalId: localIdByAnimalId.get(animal.id) ?? 'p1',
      name: animal.name.trim() || animal.tattoo.trim() || 'Unnamed',
      species: animal.species.trim(),
    };
    const breed = cleanOptionalText(animal.breed, 100);
    const variety = cleanOptionalText(animal.variety, 100);
    const sex = cleanOptionalText(animal.sex, 24);
    const dob = cleanOptionalText(animal.birthDateIso, 20);
    const tattoo = cleanOptionalText(animal.tattoo, 64);
    const sourceFarm = cleanOptionalText(animal.breederName, 120);
    const regNumber = cleanOptionalText(animal.registrationNumber, 80);
    // Never fabricate homozygosity when genotype is absent.
    const genotypeText = cleanOptionalText(animal.genotypeRaw, 200);
    const carrierDisclosures = buildCarrierDisclosureList(animal, herdById);
    const showHonors = buildShowHonorsList(animal);

    if (breed) node.breed = breed;
    if (variety) node.variety = variety;
    if (sex) node.sex = sex;
    if (dob) node.dob = dob;
    if (tattoo) node.tattoo = tattoo;
    if (Number.isFinite(animal.weightGrams) && animal.weightGrams > 0) {
      node.weight = `${Math.round(animal.weightGrams)}g`;
    }
    const sireLocalId = animal.sireId ? localIdByAnimalId.get(animal.sireId) : undefined;
    const damLocalId = animal.damId ? localIdByAnimalId.get(animal.damId) : undefined;
    if (sireLocalId && sireLocalId !== node.packetLocalId) node.sireLocalId = sireLocalId;
    if (damLocalId && damLocalId !== node.packetLocalId) node.damLocalId = damLocalId;
    if (sourceFarm) node.sourceFarm = sourceFarm;
    if (regNumber) node.regNumber = regNumber;
    if (genotypeText) node.genotypeText = genotypeText;
    if (carrierDisclosures) node.carrierDisclosures = carrierDisclosures;
    if (showHonors) node.showHonors = showHonors;
    if (isSubject && safePhotoUrl) node.photoDataUrl = safePhotoUrl;

    return node;
  });

  const packet: PedigreeTransferPacketV1 = {
    format: TRANSFER_PACKET_FORMAT,
    version: TRANSFER_PACKET_VERSION,
    exportedAt: options.nowIso ?? new Date().toISOString(),
    species: subject.species.trim(),
    maxGenerations,
    subjectLocalId: 'p1',
    nodes,
  };

  // If photo pushed packet above 2 MB, omit photo automatically so packet stays shareable.
  if (safePhotoUrl && utf8ByteLength(JSON.stringify(packet)) > MAX_TRANSFER_PACKET_BYTES) {
    delete packet.nodes[0].photoDataUrl;
  }

  return packet;
}

function detectAncestorCycle(nodesById: Map<string, TransferAnimalNode>): boolean {
  // 0 = unvisited, 1 = visiting, 2 = done
  const state = new Map<string, 0 | 1 | 2>();

  const dfs = (id: string): boolean => {
    const current = state.get(id) ?? 0;
    if (current === 1) return true;
    if (current === 2) return false;
    state.set(id, 1);
    const node = nodesById.get(id);
    if (node) {
      if (node.sireLocalId && dfs(node.sireLocalId)) return true;
      if (node.damLocalId && dfs(node.damLocalId)) return true;
    }
    state.set(id, 2);
    return false;
  };

  for (const id of nodesById.keys()) {
    if (dfs(id)) return true;
  }
  return false;
}

/**
 * Strictly validates an untrusted transfer packet (JSON string or parsed value).
 */
export function validateTransferPacket(raw: unknown): TransferPacketValidationResult {
  let parsed: unknown;
  if (typeof raw === 'string') {
    if (utf8ByteLength(raw) > MAX_TRANSFER_PACKET_BYTES) {
      return {
        ok: false,
        error: 'This transfer packet is too large (maximum size is 2 MB).',
      };
    }
    if (rawJsonHasForbiddenKey(raw)) {
      return {
        ok: false,
        error: 'This file contains unsafe property names and was rejected.',
      };
    }
    try {
      parsed = JSON.parse(raw);
    } catch {
      return {
        ok: false,
        error: 'This file is not valid JSON. Pick a .pedigree-transfer.json file.',
      };
    }
  } else {
    try {
      const serialized = JSON.stringify(raw);
      if (typeof serialized !== 'string') {
        return { ok: false, error: 'This transfer packet could not be read.' };
      }
      if (utf8ByteLength(serialized) > MAX_TRANSFER_PACKET_BYTES) {
        return {
          ok: false,
          error: 'This transfer packet is too large (maximum size is 2 MB).',
        };
      }
    } catch {
      return { ok: false, error: 'This transfer packet could not be read.' };
    }
    parsed = raw;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'This transfer packet must be a JSON object.' };
  }

  if (hasForbiddenKeysDeep(parsed)) {
    return {
      ok: false,
      error: 'This file contains unsafe property names and was rejected.',
    };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.format !== TRANSFER_PACKET_FORMAT) {
    return {
      ok: false,
      error: 'This file is not a Free Pedigree transfer packet.',
    };
  }
  if (typeof obj.version !== 'number' || obj.version !== TRANSFER_PACKET_VERSION) {
    if (typeof obj.version === 'number' && obj.version > TRANSFER_PACKET_VERSION) {
      return {
        ok: false,
        error: `This transfer packet uses a newer version (v${obj.version}). Update the app before importing it.`,
      };
    }
    return {
      ok: false,
      error: 'This transfer packet version is not supported.',
    };
  }
  if (obj.maxGenerations !== 3 && obj.maxGenerations !== 4) {
    return {
      ok: false,
      error: 'Transfer packet generation depth must be 3 or 4.',
    };
  }
  if (typeof obj.species !== 'string' || !obj.species.trim()) {
    return { ok: false, error: 'Transfer packet is missing its species.' };
  }
  if (typeof obj.exportedAt !== 'string' || !Number.isFinite(Date.parse(obj.exportedAt))) {
    return { ok: false, error: 'Transfer packet has an invalid export date.' };
  }
  if (typeof obj.subjectLocalId !== 'string' || !obj.subjectLocalId.trim()) {
    return { ok: false, error: 'Transfer packet is missing the subject animal ID.' };
  }
  if (!Array.isArray(obj.nodes) || obj.nodes.length === 0) {
    return { ok: false, error: 'Transfer packet does not contain any animal records.' };
  }

  const maxNodes = obj.maxGenerations === 3 ? 15 : 31;
  if (obj.nodes.length > maxNodes) {
    return {
      ok: false,
      error: `Transfer packet contains too many animals (${obj.nodes.length} for ${obj.maxGenerations} generations; max ${maxNodes}).`,
    };
  }

  const nodesById = new Map<string, TransferAnimalNode>();
  const cleanNodes: TransferAnimalNode[] = [];
  for (const rawNode of obj.nodes) {
    if (!rawNode || typeof rawNode !== 'object' || Array.isArray(rawNode)) {
      return { ok: false, error: 'Transfer packet contains a malformed animal record.' };
    }
    const rec = rawNode as Record<string, unknown>;
    if (typeof rec.packetLocalId !== 'string' || !rec.packetLocalId.trim()) {
      return { ok: false, error: 'An animal record in this packet is missing its local ID.' };
    }
    const localId = rec.packetLocalId.trim();
    if (nodesById.has(localId)) {
      return { ok: false, error: `Duplicate local ID "${localId}" found inside this packet.` };
    }
    if (typeof rec.name !== 'string' || !rec.name.trim()) {
      return { ok: false, error: `Animal "${localId}" is missing a name.` };
    }
    if (typeof rec.species !== 'string' || !rec.species.trim()) {
      return { ok: false, error: `Animal "${rec.name.trim()}" is missing its species.` };
    }
    if (!isSameSpecies(rec.species, obj.species)) {
      return {
        ok: false,
        error: `Animal "${rec.name.trim()}" has species "${rec.species.trim()}", which does not match packet species "${obj.species.trim()}".`,
      };
    }

    let photoDataUrl: string | undefined;
    if (rec.photoDataUrl !== undefined) {
      if (localId !== obj.subjectLocalId.trim()) {
        return {
          ok: false,
          error: 'Only the main subject animal may include a photo in a transfer packet.',
        };
      }
      if (typeof rec.photoDataUrl !== 'string' || !isValidTransferPhotoDataUrl(rec.photoDataUrl)) {
        return {
          ok: false,
          error: 'Embedded photo has an unsupported or invalid format (allowed: JPEG, PNG, WebP).',
        };
      }
      photoDataUrl = rec.photoDataUrl;
    }

    const cleanNode: TransferAnimalNode = {
      packetLocalId: localId,
      name: rec.name.trim().slice(0, 160),
      species: rec.species.trim().slice(0, 64),
    };
    const breed = cleanOptionalText(rec.breed as string | undefined, 100);
    const variety = cleanOptionalText(rec.variety as string | undefined, 100);
    const sex = cleanOptionalText(rec.sex as string | undefined, 24);
    const dob = cleanOptionalText(rec.dob as string | undefined, 20);
    const tattoo = cleanOptionalText(rec.tattoo as string | undefined, 64);
    const weight = cleanOptionalText(rec.weight as string | undefined, 40);
    const sireLocalId = cleanOptionalText(rec.sireLocalId as string | undefined, 64);
    const damLocalId = cleanOptionalText(rec.damLocalId as string | undefined, 64);
    const sourceFarm = cleanOptionalText(rec.sourceFarm as string | undefined, 120);
    const regNumber = cleanOptionalText(rec.regNumber as string | undefined, 80);
    const genotypeText = cleanOptionalText(rec.genotypeText as string | undefined, 200);

    if (breed) cleanNode.breed = breed;
    if (variety) cleanNode.variety = variety;
    if (sex) cleanNode.sex = sex;
    if (dob) cleanNode.dob = dob;
    if (tattoo) cleanNode.tattoo = tattoo;
    if (weight) cleanNode.weight = weight;
    if (sireLocalId) cleanNode.sireLocalId = sireLocalId;
    if (damLocalId) cleanNode.damLocalId = damLocalId;
    if (sourceFarm) cleanNode.sourceFarm = sourceFarm;
    if (regNumber) cleanNode.regNumber = regNumber;
    if (genotypeText) cleanNode.genotypeText = genotypeText;
    if (Array.isArray(rec.carrierDisclosures)) {
      const cleanCarriers = rec.carrierDisclosures
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim().slice(0, 120))
        .slice(0, 20);
      if (cleanCarriers.length > 0) cleanNode.carrierDisclosures = cleanCarriers;
    }
    if (Array.isArray(rec.showHonors)) {
      const cleanHonors = rec.showHonors
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim().slice(0, 120))
        .slice(0, 20);
      if (cleanHonors.length > 0) cleanNode.showHonors = cleanHonors;
    }
    if (photoDataUrl) cleanNode.photoDataUrl = photoDataUrl;

    nodesById.set(localId, cleanNode);
    cleanNodes.push(cleanNode);
  }

  const subjectLocalId = obj.subjectLocalId.trim();
  if (!nodesById.has(subjectLocalId)) {
    return { ok: false, error: 'Transfer packet subject ID was not found in its animal list.' };
  }

  for (const node of cleanNodes) {
    if (node.sireLocalId && !nodesById.has(node.sireLocalId)) {
      return {
        ok: false,
        error: `Animal "${node.name}" references a missing sire (${node.sireLocalId}).`,
      };
    }
    if (node.damLocalId && !nodesById.has(node.damLocalId)) {
      return {
        ok: false,
        error: `Animal "${node.name}" references a missing dam (${node.damLocalId}).`,
      };
    }
    if (node.sireLocalId === node.packetLocalId || node.damLocalId === node.packetLocalId) {
      return {
        ok: false,
        error: `Animal "${node.name}" cannot list itself as a parent.`,
      };
    }
  }

  if (detectAncestorCycle(nodesById)) {
    return {
      ok: false,
      error: 'Transfer packet contains an ancestor loop and was rejected.',
    };
  }

  return {
    ok: true,
    packet: {
      format: TRANSFER_PACKET_FORMAT,
      version: TRANSFER_PACKET_VERSION,
      exportedAt: obj.exportedAt,
      species: obj.species.trim(),
      maxGenerations: obj.maxGenerations,
      subjectLocalId,
      nodes: cleanNodes,
    },
  };
}

function normalizeSex(raw?: string): BiologicalSex {
  if (raw === 'Male' || raw === 'Female' || raw === 'Unknown') return raw;
  return 'Unknown';
}

function parseWeightGramsFromPacket(raw?: string): number {
  if (!raw) return 0;
  const gMatch = /^(\d+(?:\.\d+)?)\s*g$/i.exec(raw.trim());
  if (!gMatch) return 0;
  const num = Number.parseFloat(gMatch[1]);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
}

/**
 * Plans importing a validated packet into `targetSpecies`.
 * Refuses species mismatch, assigns fresh local IDs, flags duplicates & sample ancestors,
 * and clamps future timestamps without ever converting or deleting existing animals.
 */
export function planTransferPacketImport(
  packet: PedigreeTransferPacketV1,
  targetSpecies: string,
  existingAnimals: readonly Animal[],
  options?: {
    nowMs?: number;
    generateId?: () => string;
  }
): TransferPacketImportPlan {
  if (!isSameSpecies(packet.species, targetSpecies)) {
    return {
      ok: false,
      error: `Species mismatch: this packet is for ${packet.species}, not ${targetSpecies}. Switch to ${packet.species} before importing.`,
    };
  }

  const nowMs = options?.nowMs ?? Date.now();
  const { iso: exportedAt, clamped: timestampClamped } = clampTransferTimestamp(
    packet.exportedAt,
    nowMs
  );
  const nowIso = new Date(nowMs).toISOString();
  const makeId = options?.generateId ?? (() => `tp_${randomHexToken(6)}`);

  const idMap: Record<string, string> = {};
  for (const node of packet.nodes) {
    idMap[node.packetLocalId] = makeId();
  }

  const sameSpeciesExisting = existingAnimals.filter((a) => isSameSpecies(a.species, targetSpecies));
  const sampleIds = collectSampleManagedAnimalIds(existingAnimals);
  const duplicateMatches: TransferPacketDuplicateMatch[] = [];
  const sampleAncestorWarnings: string[] = [];

  let parentLinksResolved = 0;
  const animals: Animal[] = packet.nodes.map((node) => {
    const newId = idMap[node.packetLocalId];
    const sireId = node.sireLocalId ? idMap[node.sireLocalId] ?? '' : '';
    const damId = node.damLocalId ? idMap[node.damLocalId] ?? '' : '';
    if (sireId) parentLinksResolved += 1;
    if (damId) parentLinksResolved += 1;

    const tatKey = normalizeBreedKey(node.tattoo || '');
    const nameKey = normalizeBreedKey(node.name || '');

    for (const existing of sameSpeciesExisting) {
      const existingTatKey = normalizeBreedKey(existing.tattoo || '');
      const existingNameKey = normalizeBreedKey(existing.name || '');
      const matchedByTattoo = Boolean(tatKey && existingTatKey && tatKey === existingTatKey);
      const matchedByName = !matchedByTattoo && Boolean(nameKey && existingNameKey && nameKey === existingNameKey);
      if (matchedByTattoo || matchedByName) {
        const isSampleMatch = isSampleTestingId(existing.id) || sampleIds.has(existing.id);
        duplicateMatches.push({
          packetLocalId: node.packetLocalId,
          incomingName: node.name,
          incomingTattoo: node.tattoo || '',
          existingAnimalId: existing.id,
          existingName: existing.name,
          existingTattoo: existing.tattoo || '',
          matchReason: matchedByTattoo ? 'tattoo' : 'name',
          isSampleMatch,
        });
        if (isSampleMatch) {
          sampleAncestorWarnings.push(
            `Incoming "${node.name}" matches sample animal "${existing.name}". Your existing sample animal will not be changed or deleted.`
          );
        }
        break;
      }
    }

    const publicSummaryParts: string[] = [];
    if (node.carrierDisclosures && node.carrierDisclosures.length > 0) {
      publicSummaryParts.push(`Disclosures: ${node.carrierDisclosures.join(', ')}`);
    }
    if (node.showHonors && node.showHonors.length > 0) {
      publicSummaryParts.push(`Show Honors: ${node.showHonors.join(', ')}`);
    }

    return {
      id: newId,
      tattoo: node.tattoo || '',
      name: node.name,
      species: targetSpecies.trim(),
      breed: node.breed || '',
      variety: node.variety || '',
      sex: normalizeSex(node.sex),
      status: node.packetLocalId === packet.subjectLocalId ? 'Active' : 'Archived',
      archived: node.packetLocalId !== packet.subjectLocalId,
      birthDateIso: node.dob || '',
      weightGrams: parseWeightGramsFromPacket(node.weight),
      genotype: [],
      genotypeRaw: node.genotypeText || '',
      registrationNumber: node.regNumber || '',
      grandChampionNumber: '',
      legsCount: 0,
      cageLocation: '',
      breederName: node.sourceFarm || '',
      ownerName: '',
      sireId,
      damId,
      notes: publicSummaryParts.join('\n'),
      createdAt: exportedAt,
      updatedAt: nowIso,
    };
  });

  const subjectNode = packet.nodes.find((n) => n.packetLocalId === packet.subjectLocalId);
  return {
    ok: true,
    targetSpecies: targetSpecies.trim(),
    exportedAt,
    timestampClamped,
    subjectAnimalId: idMap[packet.subjectLocalId],
    idMap,
    animals,
    duplicateMatches,
    sampleAncestorWarnings,
    subjectPhotoDataUrl: subjectNode?.photoDataUrl,
    parentLinksResolved,
  };
}

/**
 * Converts a validated packet import plan into the existing `PlatformImportPreview`
 * contract so committing reuses the atomic importer save path (and WO-04 `importBatchId` rollback).
 */
export function buildTransferPacketImportPreview(
  packet: PedigreeTransferPacketV1,
  plan: Extract<TransferPacketImportPlan, { ok: true }>,
  fileName: string
): PlatformImportPreview {
  const stagedPhotos: StagedImportedPhoto[] = [];
  if (plan.subjectPhotoDataUrl) {
    const decoded = decodeBase64ToBytes(plan.subjectPhotoDataUrl);
    const subject = plan.animals.find((a) => a.id === plan.subjectAnimalId);
    if (decoded && subject) {
      const ext =
        decoded.mime === 'image/png' ? 'png' : decoded.mime === 'image/webp' ? 'webp' : 'jpg';
      stagedPhotos.push({
        id: `tp_photo_${randomHexToken(4)}`,
        species: plan.targetSpecies,
        animalId: subject.id,
        animalName: subject.name,
        isPrimary: true,
        sortOrder: 0,
        caption: '',
        originalFileName: `${sanitizeSafeFileStem(subject.name)}.${ext}`,
        entryPath: fileName,
        mimeHint: decoded.mime,
        bytes: decoded.bytes,
      });
    }
  }

  const warnings: string[] = [];
  if (plan.timestampClamped) {
    warnings.push('Future export date on this packet was adjusted to today.');
  }
  for (const warn of plan.sampleAncestorWarnings) {
    warnings.push(warn);
  }
  if (plan.duplicateMatches.length > 0) {
    warnings.push(
      `${plan.duplicateMatches.length} incoming animal${plan.duplicateMatches.length === 1 ? '' : 's'} matched an existing tattoo or name. Imported copies get fresh local IDs so nothing is overwritten.`
    );
  }

  return {
    platformId: TRANSFER_PACKET_PLATFORM_ID,
    platformName: 'Transfer Packet',
    archiveNames: [fileName],
    diagnostics: [
      {
        archiveName: fileName,
        entryPath: fileName,
        classification: 'animals',
        rowCount: plan.animals.length,
        animalsRead: plan.animals.length,
        headers: ['name', 'tattoo', 'species', 'sex', 'dob', 'breed', 'variety', 'sire', 'dam'],
        matchedColumns: ['name', 'tattoo', 'species', 'sex', 'dob', 'breed', 'variety', 'sire', 'dam'],
        unmappedColumns: [],
      },
    ],
    stagedPhotos,
    stagedPhotosRawBytes: stagedPhotos.reduce((acc, p) => acc + p.bytes.byteLength, 0),
    missingPhotoZipRefsCount: 0,
    deferredMediaCount: 0,
    deferredMediaBytes: 0,
    deferredMediaSampleNames: [],
    deferredManifestRowCount: 0,
    animalsWithMultipleImagesCount: 0,
    warnings,
    speciesDetected: [packet.species],
    newSpeciesProfiles: [],
    animals: plan.animals,
    matchedExistingAnimalsCount: 0,
    conflicts: [],
    parentLinksResolved: plan.parentLinksResolved,
    placeholderAncestorsCreated: 0,
    cages: [],
    breedings: [],
    tasks: [],
    careLogs: [],
    shows: [],
    schemaDiagnosticReport: `Transfer Packet v${packet.version} · ${packet.maxGenerations}-gen · ${plan.animals.length} nodes`,
  };
}

export interface EmergencyHerdSummaryRow {
  id: string;
  name: string;
  tattoo: string;
  sex: string;
  sireLabel: string;
  damLabel: string;
  birthDateIso: string;
  status: string;
}

/**
 * Dependency-light emergency printable summary rows for a single species (Slice D).
 */
export function buildEmergencyHerdSummaryRows(
  animals: readonly Animal[],
  species: string
): EmergencyHerdSummaryRow[] {
  const sameSpecies = animals.filter((a) => isSameSpecies(a.species, species));
  const byId = new Map(sameSpecies.map((a) => [a.id, a]));
  const formatParent = (id: string): string => {
    if (!id) return '—';
    const parent = byId.get(id);
    if (!parent) return '—';
    return parent.tattoo ? `${parent.name} (${parent.tattoo})` : parent.name;
  };
  return sameSpecies
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((animal) => ({
      id: animal.id,
      name: animal.name,
      tattoo: animal.tattoo || '—',
      sex: animal.sex,
      sireLabel: formatParent(animal.sireId),
      damLabel: formatParent(animal.damId),
      birthDateIso: animal.birthDateIso || '—',
      status: animal.archived ? 'Archived' : animal.status,
    }));
}
