/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The little label that goes on a cage and the flat record set the PDF builder
 * reads, split off from the backup and pedigree serialisers they used to share a file with.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Verbatim move out of `src/domain/syncAndExports.ts`; that module re-exports these exports, so
 * `ThermalCageCardOptions`, `generateThermalCageCardHtml` and `buildPdfReadyWorkspaceSnapshot`
 * keep their names, signatures and import path.
 *
 * 100% pure string/HTML builders with no browser DOM, like the module they came from, so the same
 * card prints from React Native / Expo. The `color-scheme: light only` and white-background rules
 * are what make a thermal label come out black-on-white instead of inverted by a dark theme.
 */

import {
  Animal,
  SpeciesProfile,
  WorkspaceSnapshot,
  WorkspaceSettings,
  formatBreedVariety,
  formatReadableDate,
  formatSexForSpecies,
  formatWeight,
  isSameSpecies,
  normalizeOwnershipType,
  nowIsoUtc,
  resolveSpeciesProfile,
  resolveSpeciesWeightUnit,
  countOpenTasks,
} from '../models';
import { formatGenotypeArray } from '../geneticsEngine';
import { formatCompactCarrierDisclosure } from '../carrierGenetics';
import { buildSpeciesHerdMap, createSpeciesCoiEvaluator } from '../pedigreeCalculator';
import { buildAnimalProfileDeepLink, renderQrSvg } from '../qrCode';
import { escapeSafeHtml as escapeHtml } from '../inputSanitization';
import { defaultHtmlMetaTags, renderHtmlDocument } from '@engine/render/htmlDocument';
import type { ThermalLabelPresetId } from './thermalLabelPresets';

export interface ThermalCageCardOptions {
  /** Embed a scannable QR code jumping straight to the animal's local PWA profile. */
  includeQrCode?: boolean;
  /** Origin + pathname of the PWA (e.g. `https://example.github.io/Pedigree/`). */
  appBaseUrl?: string;
  /** Optional ready-made preset identifier. */
  labelPreset?: ThermalLabelPresetId;
  /** Larger name/ID type with reduced secondary lines for fast barn reading. */
  largePrint?: boolean;
  /** Include a compact carrier disclosure line when carrier data exists. */
  showCarrierTag?: boolean;
}

/**
 * Generates a compact printable Cage Card / Bluetooth Thermal Label HTML layout (e.g. 4" x 2.25" label)
 * with an optional scannable QR code pointing straight to the animal's local PWA profile.
 */
export function generateThermalCageCardHtml(
  animal: Animal,
  allAnimals: Animal[],
  speciesProfiles: SpeciesProfile[],
  settings: WorkspaceSettings,
  options?: ThermalCageCardOptions
): string {
  const sp = resolveSpeciesProfile(animal.species, speciesProfiles);
  const herdById = buildSpeciesHerdMap(allAnimals, animal.species);
  const sire = animal.sireId ? herdById.get(animal.sireId) : undefined;
  const dam = animal.damId ? herdById.get(animal.damId) : undefined;
  const geno = animal.genotypeRaw || formatGenotypeArray(animal.genotype);
  const isLargePrint = options?.largePrint === true;
  const shouldShowCarrierTag = options?.showCarrierTag === true && !isLargePrint;
  const carrierDisclosure = shouldShowCarrierTag
    ? formatCompactCarrierDisclosure(animal, {
        herdById,
        includeCleared: true,
        includeLineage: true,
      })
    : '';
  const shouldIncludeQr = options?.includeQrCode !== false && Boolean(options?.appBaseUrl);
  const profileUrl = shouldIncludeQr
    ? buildAnimalProfileDeepLink(options?.appBaseUrl, animal)
    : '';
  const qrSvg = profileUrl
    ? renderQrSvg(profileUrl, {
        sizePx: 74,
        quietZone: 2,
        ariaLabel: `QR code to open ${animal.name || animal.tattoo || 'animal'} profile`,
        className: 'qr-svg',
      })
    : '';

  const largePrintStyles = isLargePrint
    ? `
  .card-large .tattoo { font-size: 26px; overflow-wrap: anywhere; }
  .card-large .cage { font-size: 14px; overflow-wrap: anywhere; }
  .card-large .name { font-size: 20px; line-height: 1.1; overflow-wrap: anywhere; }
  .card-large .row { font-size: 12.5px; }
  .card-large .mono { font-size: 11.5px; font-weight: bold; }`
    : '';
  const carrierTagStyles = carrierDisclosure
    ? `
  .carrier-tag { font-size: 9.5px; font-weight: bold; margin-top: 3px; padding: 2px 4px; border: 1px solid #000; display: inline-block; max-width: 100%; overflow-wrap: anywhere; }`
    : '';
  const cardClass = isLargePrint ? 'card card-large' : 'card';

  return renderHtmlDocument({
    title: `Cage Card - ${escapeHtml(animal.tattoo || animal.name)}`,
    styles: `
  @page { size: 4in 2.25in; margin: 0.12in; }
  :root, html, body { color-scheme: light only; background: #ffffff; color: #000000; }
  body { font-family: Arial, Helvetica, sans-serif; margin: 0; padding: 8px; }
  .card { border: 2px solid #000; padding: 8px 10px; max-width: 3.75in; background: #ffffff; color: #000000; }
  .top { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1.5px solid #000; padding-bottom: 4px; gap: 8px; }
  .tattoo { font-family: "Courier New", monospace; font-size: 18px; font-weight: bold; }
  .cage { font-family: "Courier New", monospace; font-size: 12px; font-weight: bold; text-align: right; }
  .content { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; margin-top: 4px; }
  .details { flex: 1; min-width: 0; }
  .name { font-size: 14.5px; font-weight: bold; line-height: 1.15; }
  .row { font-size: 10.5px; margin-top: 3px; display: flex; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
  .mono { font-family: "Courier New", monospace; font-size: 10px; margin-top: 4px; border-top: 1px solid #cccccc; padding-top: 3px; }
  .qr-box { flex-shrink: 0; display: flex; flex-direction: column; align-items: center; gap: 2px; border: 1px solid #cccccc; padding: 2px; background: #ffffff; }
  .qr-svg { display: block; width: 72px; height: 72px; }
  .qr-cap { font-family: "Courier New", monospace; font-size: 7px; font-weight: bold; letter-spacing: 0.04em; text-transform: uppercase; color: #111111; }${largePrintStyles}${carrierTagStyles}
  @media print {
    :root, html, body, .card, .qr-box {
      color-scheme: light only !important;
      background: #ffffff !important;
      background-color: #ffffff !important;
      color: #000000 !important;
    }
    * {
      -webkit-print-color-adjust: economy !important;
      print-color-adjust: economy !important;
    }
  }
`,
    body: `
  <div class="${cardClass}">
    <div class="top">
      <span class="tattoo">${escapeHtml(animal.tattoo || 'NO-ID')}</span>
      <span class="cage">${escapeHtml(animal.cageLocation || settings.workspaceName)}</span>
    </div>
    <div class="content">
      <div class="details">
        <div class="name">${escapeHtml(animal.name)}</div>
        <div class="row">
          <span>${escapeHtml(formatBreedVariety(animal.breed, animal.variety))}</span>
          <span><strong>${escapeHtml(formatSexForSpecies(animal.sex, sp))}</strong> &middot; DOB: ${escapeHtml(animal.birthDateIso || 'N/A')}</span>
        </div>${
          isLargePrint
            ? ''
            : `
        <div class="row">
          <span>Sire: ${escapeHtml(sire ? `${sire.name} (${sire.tattoo})` : 'Unknown')}</span>
        </div>
        <div class="row">
          <span>Dam: ${escapeHtml(dam ? `${dam.name} (${dam.tattoo})` : 'Unknown')}</span>
        </div>`
        }${
          carrierDisclosure
            ? `
        <div class="carrier-tag">Carrier: ${escapeHtml(carrierDisclosure)}</div>`
            : ''
        }
      </div>
      ${
        qrSvg
          ? `<div class="qr-box" data-qr-url="${escapeHtml(profileUrl)}">
              ${qrSvg}
              <span class="qr-cap">Scan Profile</span>
            </div>`
          : ''
      }
    </div>
    <div class="mono">
      Wt: ${escapeHtml(formatWeight(animal.weightGrams, resolveSpeciesWeightUnit(sp, settings)))}
      ${animal.registrationNumber ? ` | Reg: ${escapeHtml(animal.registrationNumber)}` : ''}
      ${!isLargePrint && geno ? ` | ${escapeHtml(geno)} (genetics in dev)` : ''}
    </div>
  </div>
`,
    metaTags: defaultHtmlMetaTags(),
  });
}

/**
 * Canonical normalized DTO projection preparing 100% of user-entered records for
 * structured JSON reporting and PDF document generation.
 */
interface PdfReadyWorkspaceReport {
  workspaceName: string;
  breederName: string;
  exportedAtIsoUtc: string;
  filterSpecies: string | null;
  totalAnimals: number;
  openTasksCount: number;
  activeBreedingsCount: number;
  animals: Array<{
    id: string;
    species: string;
    tattoo: string;
    name: string;
    sexLabel: string;
    breedAndVariety: string;
    birthDateFormatted: string;
    weightFormatted: string;
    coiPercent: string;
    genotype: string;
    carrierDisclosures: string;
    cageLocation: string;
    ownershipType: string;
    culled: boolean;
    soldDateIso: string;
    salePriceCents: number;
    deceasedDateIso: string;
    deathCause: string;
    sireSummary: string;
    damSummary: string;
  }>;
}

/** Projects a snapshot into PDF-ready report DTOs. */
export function buildPdfReadyWorkspaceSnapshot(
  snapshot: WorkspaceSnapshot,
  filterSpecies?: string
): PdfReadyWorkspaceReport {
  const scopedAnimals = filterSpecies
    ? snapshot.animals.filter((a) => isSameSpecies(a.species, filterSpecies))
    : snapshot.animals;
  const scopedTasks = filterSpecies
    ? snapshot.tasks.filter((t) => isSameSpecies(t.species, filterSpecies))
    : snapshot.tasks;
  const scopedBreedings = filterSpecies
    ? snapshot.breedings.filter((b) => isSameSpecies(b.species, filterSpecies))
    : snapshot.breedings;

  const speciesCache = new Map<
    string,
    {
      sp: SpeciesProfile;
      herdMap: Map<string, Animal>;
      evalCoi: ReturnType<typeof createSpeciesCoiEvaluator>;
    }
  >();
  const getSpeciesCtx = (speciesName: string) => {
    const key = (speciesName || '').trim().toLowerCase();
    let cached = speciesCache.get(key);
    if (!cached) {
      const sp = resolveSpeciesProfile(speciesName, snapshot.speciesProfiles);
      const herdMap = buildSpeciesHerdMap(snapshot.animals, speciesName);
      const evalCoi = createSpeciesCoiEvaluator(herdMap);
      cached = { sp, herdMap, evalCoi };
      speciesCache.set(key, cached);
    }
    return cached;
  };

  return {
    workspaceName: snapshot.settings.workspaceName,
    breederName: snapshot.settings.breederName,
    exportedAtIsoUtc: nowIsoUtc(),
    filterSpecies: filterSpecies || null,
    totalAnimals: scopedAnimals.length,
    openTasksCount: countOpenTasks(scopedTasks),
    activeBreedingsCount: scopedBreedings.filter((b) =>
      ['Planned', 'Bred', 'Palpated Positive', 'Born'].includes(b.status)
    ).length,
    animals: scopedAnimals.map((a) => {
      const { sp, herdMap, evalCoi } = getSpeciesCtx(a.species);
      const coi = evalCoi.calculateAnimalCoi(a);
      const sire = a.sireId ? herdMap.get(a.sireId) : undefined;
      const dam = a.damId ? herdMap.get(a.damId) : undefined;
      return {
        id: a.id,
        species: a.species,
        tattoo: a.tattoo,
        name: a.name,
        sexLabel: formatSexForSpecies(a.sex, sp),
        breedAndVariety: formatBreedVariety(a.breed, a.variety),
        birthDateFormatted: formatReadableDate(a.birthDateIso),
        weightFormatted: formatWeight(a.weightGrams, resolveSpeciesWeightUnit(sp, snapshot.settings)),
        coiPercent: `${coi.coiPercent.toFixed(2)}%`,
        genotype: a.genotypeRaw || formatGenotypeArray(a.genotype),
        carrierDisclosures: formatCompactCarrierDisclosure(a, {
          herdById: herdMap,
          includeCleared: true,
          includeLineage: true,
        }),
        cageLocation: a.cageLocation,
        ownershipType: normalizeOwnershipType(a.ownershipType, 'Owned'),
        culled: Boolean(a.culled),
        soldDateIso: a.soldDateIso || '',
        salePriceCents: a.salePriceCents || 0,
        deceasedDateIso: a.deceasedDateIso || '',
        deathCause: a.deathCause || '',
        sireSummary: sire ? `${sire.name} (${sire.tattoo})` : 'Unknown',
        damSummary: dam ? `${dam.name} (${dam.tattoo})` : 'Unknown',
      };
    }),
  };
}
