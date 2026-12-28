/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The E-Legs screen — every animal's legs toward a Grand Championship, the
 * judges who gave them, the certificate numbers, the certificate photos and a button to log a leg.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * `src/components/ELegsScreen.tsx`, mounted by `src/components/routes/e-legs.tsx` as the `e-legs`
 * route.
 *
 * It is a read-only projection plus one write. The read side is the one rule in
 * `src/domain/showResults.ts` (`computeAnimalShowSummary`: `effectiveLegs = max(legsCount, show legs,
 * care-log legs)` against the 3-leg GC target), so this screen never re-derives a leg count. The
 * write side is one `CareLog` of type `Show / Leg` with `showLegEarned: true`, which is the store's
 * existing leg-log path; `Animal.legsCount` is never rewritten here.
 *
 * The vault lists the `eLegAttachments` of each show result (the source the profile and the show
 * editor already read), with the show and its certificate number alongside. Viewing a certificate
 * and adding one are gated behind the `e-legs` module; the route cannot mount while the module is
 * hidden.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Award, Check, Loader2, Plus, Upload } from 'lucide-react';
import { HubPageHeader } from './HubPageHeader';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import { useAsyncSubmitLock } from '@utils/useAsyncSubmitLock';
import { isAppRouteEnabled } from '@app/ModuleHider';
import { getImageOptimizerPort } from '@app/ports/imageOptimizer';
import { randomHexToken } from '@engine/primitives/randomToken';
import { nowEpochMs } from '../domain/models/helpers';
import { CertificateLightbox } from './speciesDashboard/CertificateLightbox';
import {
  formatReadableDate,
  type Animal,
  type CareLog,
  type ShowELegAttachment,
  type ShowEvent,
  type SpeciesProfile,
  type WorkspaceSettings,
} from '../domain/models';
import {
  computeAnimalShowSummary,
  formatLegCount,
  MAX_SHOW_ELEG_ATTACHMENTS_PER_RESULT,
  type AnimalELegVaultItem,
} from '../domain/showResults';
import {
  countELegVaultFilterRows,
  rowMatchesELegVaultFilter,
  validateELegAttachmentIntegrity,
  type ELegAttachmentCheckResult,
  type ELegCheckable,
  type ELegVaultFilter,
} from '../domain/eLegFilters';

export interface ELegsScreenProps {
  animals: Animal[];
  shows: ShowEvent[];
  careLogs: CareLog[];
  speciesProfile: SpeciesProfile;
  settings: WorkspaceSettings;
  today: string;
  onBackToHub: () => void;
  onOpenAnimal: (animalId: string) => void;
  /** Saves one show with its results: the only way a certificate photo is stored. */
  onSaveShow: (
    draft: Omit<ShowEvent, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<boolean>;
  /** Logs one care entry; `showLegEarned` is what adds a leg. */
  onLogCareEntry: (
    draft: Omit<CareLog, 'id' | 'createdAt' | 'updatedAt'>
  ) => Promise<boolean>;
}

type LegLightbox = { imageUrl: string; title: string; subtitle?: string };

/** One animal's line on this screen, all of it read from `computeAnimalShowSummary`. */
interface LegRow {
  animal: Animal;
  effectiveLegs: number;
  legsTarget: number;
  statusLabel: string;
  progressPercent: number;
  judgeNames: string[];
  certificateNumbers: string[];
  attachments: AnimalELegVaultItem[];
  legChecks: ELegCheckable[];
  attachmentChecks: Record<string, ELegAttachmentCheckResult>;
}

/** True for one word that looks like a certificate number (for example `E-48219`). */
function looksLikeCertificateNumber(token: string): boolean {
  return /^#?[A-Za-z]{0,4}-?\d{1,}(?:-\d+)*$/.test(token);
}

/** Splits the one "Judge, club or certificate number" field into its judge words and certificate numbers. */
function splitJudgeOrCertificate(raw: string): {
  judgeName: string;
  certificateNumbers: string[];
} {
  const judgeWords: string[] = [];
  const certificateNumbers: string[] = [];
  for (const token of raw.trim().split(/\s+/).filter(Boolean)) {
    if (looksLikeCertificateNumber(token)) {
      certificateNumbers.push(token.replace(/^#/, ''));
    } else {
      judgeWords.push(token);
    }
  }
  return { judgeName: judgeWords.join(' '), certificateNumbers };
}

const attachmentCheckCache = new WeakMap<ShowELegAttachment, ELegAttachmentCheckResult>();

function checkAttachmentIntegrityOnce(att: ShowELegAttachment): ELegAttachmentCheckResult {
  const cached = attachmentCheckCache.get(att);
  if (cached) return cached;
  const result = validateELegAttachmentIntegrity(att);
  attachmentCheckCache.set(att, result);
  return result;
}

function buildLegRows(
  animals: Animal[],
  shows: ShowEvent[],
  careLogs: CareLog[]
): LegRow[] {
  const showLegLogsByAnimal = new Map<string, CareLog[]>();
  for (const log of careLogs) {
    if (!log.showLegEarned || log.type !== 'Show / Leg') continue;
    const list = showLegLogsByAnimal.get(log.animalId);
    if (list) list.push(log);
    else showLegLogsByAnimal.set(log.animalId, [log]);
  }

  return animals.map((animal) => {
    const summary = computeAnimalShowSummary(animal, shows, careLogs);
    const judgeNames: string[] = [];
    const judgeSeen = new Set<string>();
    const certificateNumbers: string[] = [];
    const certSeen = new Set<string>();
    const legChecks: ELegCheckable[] = [];
    const attachmentChecks: Record<string, ELegAttachmentCheckResult> = {};
    for (const entry of summary.entries) {
      const judge = (entry.result?.judgeName || '').trim();
      if (judge) {
        const key = judge.toLowerCase();
        if (!judgeSeen.has(key)) {
          judgeSeen.add(key);
          judgeNames.push(judge);
        }
      }
      const rawCert = entry.result?.legCertificateNumber ?? '';
      const cert = rawCert.trim();
      if (cert && !certSeen.has(cert)) {
        certSeen.add(cert);
        certificateNumbers.push(cert);
      }
      if (entry.result) {
        const atts = entry.result.eLegAttachments ?? [];
        let validPhotoCount = 0;
        for (const att of atts) {
          const check = checkAttachmentIntegrityOnce(att);
          attachmentChecks[`${entry.showId}-${att.id}`] = check;
          if (check.valid) validPhotoCount += 1;
        }
        const isEarnedOrDocumented =
          entry.result.legsEarned > 0 || atts.length > 0 || Boolean(cert);
        if (isEarnedOrDocumented) {
          const slotCount = Math.max(1, Math.min(20, Math.floor(entry.result.legsEarned || 0)));
          for (let slot = 0; slot < slotCount; slot += 1) {
            legChecks.push({
              certificateNumber: rawCert,
              hasValidPhoto: slot < validPhotoCount,
            });
          }
        }
      }
    }
    // A leg logged on this screen keeps its typed judge or certificate number in the leg entry's
    // title, never its note; read that title here so the row shows it beside show-result values.
    const animalLegLogs = showLegLogsByAnimal.get(animal.id) ?? [];
    for (const log of animalLegLogs) {
      const label = (log.title || '').trim();
      let legCerts: string[] = [];
      if (label && label !== 'Show leg' && label !== `Show leg — ${animal.name}`) {
        const parsed = splitJudgeOrCertificate(label);
        legCerts = parsed.certificateNumbers;
        if (parsed.judgeName) {
          const key = parsed.judgeName.toLowerCase();
          if (!judgeSeen.has(key)) {
            judgeSeen.add(key);
            judgeNames.push(parsed.judgeName);
          }
        }
        for (const cert of legCerts) {
          if (cert && !certSeen.has(cert)) {
            certSeen.add(cert);
            certificateNumbers.push(cert);
          }
        }
      }
      legChecks.push({
        certificateNumber: legCerts[0] ?? '',
        hasValidPhoto: false,
      });
    }
    // Account for imported legs not yet backed by a show result or care log entry.
    for (let i = legChecks.length; i < summary.effectiveLegs; i += 1) {
      legChecks.push({
        certificateNumber: '',
        hasValidPhoto: false,
      });
    }
    return {
      animal,
      effectiveLegs: summary.effectiveLegs,
      legsTarget: summary.gcProgress.legsTarget,
      statusLabel: summary.gcProgress.statusLabel,
      progressPercent: summary.gcProgress.progressPercent,
      judgeNames,
      certificateNumbers,
      attachments: summary.eLegAttachments,
      legChecks,
      attachmentChecks,
    };
  });
}

/** A certificate the owner is adding: its optimized image and the show it belongs to. */
interface PendingCertificate {
  attachment: ShowELegAttachment;
  showId: string;
}

export function ELegsScreen({
  animals,
  shows,
  careLogs,
  speciesProfile,
  settings,
  today,
  onBackToHub,
  onOpenAnimal,
  onSaveShow,
  onLogCareEntry,
}: ELegsScreenProps) {
  const baseId = useId();
  const [vaultFilter, setVaultFilter] = useState<ELegVaultFilter>('all');
  const [filterAnnouncement, setFilterAnnouncement] = useState('');
  const [lightbox, setLightbox] = useState<LegLightbox | null>(null);
  const [loggingAnimalId, setLoggingAnimalId] = useState<string | null>(null);
  const [legDateIso, setLegDateIso] = useState(today);
  const [legNote, setLegNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const logSubmitLock = useAsyncSubmitLock({ postSettleCooldownMs: 250 });

  const [uploadAnimalId, setUploadAnimalId] = useState<string | null>(null);
  const [uploadShowId, setUploadShowId] = useState('');
  const [pendingCertificates, setPendingCertificates] = useState<PendingCertificate[]>([]);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadPanelRef = useRef<HTMLElement | null>(null);
  const uploadShowSelectRef = useRef<HTMLSelectElement | null>(null);
  const addCertButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // The upload panel renders after the whole ledger, so opening it must bring the panel into
  // view and put focus in its first field instead of leaving the keeper at the row.
  useEffect(() => {
    if (!uploadAnimalId) return;
    uploadShowSelectRef.current?.focus({ preventScroll: true });
    uploadPanelRef.current?.scrollIntoView?.({ block: 'center' });
  }, [uploadAnimalId]);

  const closeLightbox = useCallback(() => setLightbox(null), []);
  const lightboxRef = useAccessibleDialog({
    isOpen: Boolean(lightbox),
    onClose: closeLightbox,
  });

  const sortedShows = useMemo(
    () => [...shows].sort((a, b) => (b.eventDateIso || '').localeCompare(a.eventDateIso || '')),
    [shows]
  );

  const enteredShowsFor = useCallback(
    (animalId: string) =>
      sortedShows.filter(
        (show) =>
          (show.enteredAnimalIds ?? []).includes(animalId) ||
          (show.results ?? []).some((result) => result.animalId === animalId)
      ),
    [sortedShows]
  );

  const rows = useMemo(
    () =>
      buildLegRows(animals, shows, careLogs).sort(
        (a, b) =>
          b.effectiveLegs - a.effectiveLegs || a.animal.name.localeCompare(b.animal.name)
      ),
    [animals, shows, careLogs]
  );

  const filterCounts = useMemo(
    () => countELegVaultFilterRows(rows.map((row) => row.legChecks)),
    [rows]
  );

  const filteredRows = useMemo(
    () => rows.filter((row) => rowMatchesELegVaultFilter(row.legChecks, vaultFilter)),
    [rows, vaultFilter]
  );

  const selectVaultFilter = useCallback(
    (next: ELegVaultFilter) => {
      setVaultFilter(next);
      const count =
        next === 'missing-photo'
          ? filterCounts.missingPhoto
          : next === 'missing-cert'
          ? filterCounts.missingCert
          : filterCounts.all;
      const label =
        next === 'missing-photo'
          ? 'missing a certificate photo'
          : next === 'missing-cert'
          ? 'missing a certificate number'
          : 'in total';
      setFilterAnnouncement(`Showing ${count} ${count === 1 ? 'animal' : 'animals'} ${label}.`);
    },
    [filterCounts]
  );

  const gcCount = rows.filter((row) => row.effectiveLegs >= row.legsTarget).length;
  const certificateCount = rows.reduce((sum, row) => sum + row.certificateNumbers.length, 0);

  const openLogForm = (animalId: string) => {
    setLoggingAnimalId(animalId);
    setLegDateIso(today);
    setLegNote('');
    setFormError(null);
  };

  const closeLogForm = () => {
    setLoggingAnimalId(null);
    setFormError(null);
  };

  const submitLeg = async (animal: Animal) => {
    if (!legDateIso) {
      setFormError('Pick the show date first.');
      return;
    }
    const saved = await logSubmitLock.runLocked(() =>
      onLogCareEntry({
        species: speciesProfile.name,
        animalId: animal.id,
        dateIso: legDateIso,
        type: 'Show / Leg',
        title: legNote.trim() || `Show leg — ${animal.name}`,
        weightGrams: 0,
        showLegEarned: true,
        notes: '',
      })
    );
    if (saved) {
      setLoggingAnimalId(null);
      setLegNote('');
      setFormError(null);
    } else {
      setFormError('The leg was not saved. Try again.');
    }
  };

  const openUpload = (row: LegRow) => {
    const enteredShows = enteredShowsFor(row.animal.id);
    if (enteredShows.length === 0) return;
    setUploadAnimalId(row.animal.id);
    setPendingCertificates([]);
    setUploadError(null);
    setUploadShowId(enteredShows[0].id);
  };

  const closeUpload = () => {
    setUploadAnimalId(null);
    setPendingCertificates([]);
    setUploadError(null);
  };

  const uploadShows = uploadAnimalId ? enteredShowsFor(uploadAnimalId) : [];
  const uploadShow = uploadShows.find((show) => show.id === uploadShowId);

  const remainingSlots = (() => {
    if (!uploadShow || !uploadAnimalId) return 0;
    const existing = (uploadShow.results ?? []).find(
      (result) => result.animalId === uploadAnimalId
    );
    return Math.max(
      0,
      MAX_SHOW_ELEG_ATTACHMENTS_PER_RESULT - (existing?.eLegAttachments.length ?? 0)
    );
  })();

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const free = Math.max(0, remainingSlots - pendingCertificates.length);
    if (free <= 0) {
      setUploadError(
        `Maximum ${MAX_SHOW_ELEG_ATTACHMENTS_PER_RESULT} E-Leg certificates per animal per show reached.`
      );
      return;
    }
    setUploadBusy(true);
    setUploadError(null);
    const added: PendingCertificate[] = [];
    try {
      for (const file of Array.from(files).slice(0, free)) {
        const optimized = await getImageOptimizerPort().optimizeImageFile(
          file,
          settings.imageOptimizationPreset
        );
        added.push({
          showId: uploadShowId,
          attachment: {
            id: `eleg-${nowEpochMs().toString(36)}-${randomHexToken(3)}`,
            fileName: optimized.originalFileName || file.name || 'e-leg-certificate',
            mimeType: optimized.mimeType,
            width: optimized.width,
            height: optimized.height,
            storedBytes: optimized.storedBytes,
            thumbnailDataUrl: optimized.thumbnailDataUrl,
            dataUrl: optimized.dataUrl,
            addedAtIso: new Date().toISOString(),
          },
        });
      }
      if (added.length > 0) {
        setPendingCertificates((prev) => [...prev, ...added]);
      }
    } catch (err) {
      // Surfaced to the owner in the upload form's error line below, not swallowed.
      setUploadError(
        err instanceof Error ? err.message : 'Unable to process the certificate image.'
      );
    } finally {
      setUploadBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const saveCertificates = async () => {
    if (!uploadShow || !uploadAnimalId || pendingCertificates.length === 0) return;
    const show = uploadShow;
    const animalId = uploadAnimalId;
    const results = show.results ?? [];
    const existing = results.find((result) => result.animalId === animalId);
    const nextResult = {
      animalId,
      classPlacement: existing?.classPlacement ?? '',
      awards: existing?.awards ?? [],
      judgeName: existing?.judgeName ?? '',
      judgeNotes: existing?.judgeNotes ?? '',
      legsEarned: existing?.legsEarned ?? 0,
      pointsEarned: existing?.pointsEarned,
      legCertificateNumber: existing?.legCertificateNumber ?? '',
      eLegAttachments: [
        ...(existing?.eLegAttachments ?? []),
        ...pendingCertificates.map((entry) => entry.attachment),
      ].slice(0, MAX_SHOW_ELEG_ATTACHMENTS_PER_RESULT),
    };
    const nextResults = existing
      ? results.map((result) => (result.animalId === animalId ? nextResult : result))
      : [...results, nextResult];
    const saved = await onSaveShow({
      id: show.id,
      species: show.species,
      name: show.name,
      location: show.location,
      sanctioningBody: show.sanctioningBody,
      eventDateIso: show.eventDateIso,
      entryDeadlineIso: show.entryDeadlineIso,
      enteredAnimalIds: show.enteredAnimalIds,
      results: nextResults,
      notes: show.notes,
    });
    if (saved) {
      closeUpload();
      // Saving closes the panel at the bottom; return the keeper to this animal's row.
      const rowButton = addCertButtonRefs.current[animalId];
      rowButton?.focus({ preventScroll: true });
      rowButton?.scrollIntoView?.({ block: 'center' });
    } else {
      setUploadError('The certificate was not saved. Try again.');
    }
  };

  const vaultViewsOpen = isAppRouteEnabled('e-legs');

  return (
    <div className="space-y-5">
      <HubPageHeader
        icon={Award}
        title={`E-Legs — ${speciesProfile.name}`}
        description={
          <>
            {rows.length} animal{rows.length === 1 ? '' : 's'} · {gcCount} at {rows[0]?.legsTarget ?? 3}{' '}
            legs or more · {certificateCount} certificate
            {certificateCount === 1 ? '' : 's'} in the vault. Legs are the highest of the imported
            count, show legs and logged legs.
          </>
        }
        onBack={onBackToHub}
        backLabel="Back to Home"
      />

      {rows.length === 0 ? (
        <p className="p-5 bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl text-sm text-[var(--workspace-muted)]">
          No animals yet for {speciesProfile.name}. Add one in the herd first.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="sr-only" role="status" aria-live="polite">
            {filterAnnouncement}
          </div>
          <div
            role="group"
            aria-label="Filter legs by missing details"
            className="flex flex-wrap items-center gap-2 max-w-full"
          >
            {(
              [
                ['all', `All (${filterCounts.all})`],
                ['missing-photo', `Missing Photo (${filterCounts.missingPhoto})`],
                ['missing-cert', `Missing Cert # (${filterCounts.missingCert})`],
              ] as const
            ).map(([mode, label]) => {
              const active = vaultFilter === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={active}
                  onClick={() => selectVaultFilter(mode)}
                  className={`min-h-11 min-w-11 px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] focus-visible:ring-offset-1 ${
                    active
                      ? 'border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-[var(--workspace-ink)] font-semibold'
                      : 'border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]'
                  }`}
                >
                  {active && (
                    <Check
                      className="w-3.5 h-3.5 text-[var(--workspace-sage)] shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {filteredRows.length === 0 ? (
            <div className="p-5 bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-[var(--workspace-muted)]">
                {vaultFilter === 'missing-photo'
                  ? 'All logged legs have a certificate photo attached.'
                  : 'All logged legs have a certificate number.'}
              </p>
              <button
                type="button"
                onClick={() => selectVaultFilter('all')}
                className="min-h-11 min-w-11 px-3.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-semibold text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--workspace-sage)] focus-visible:ring-offset-1"
              >
                Show all
              </button>
            </div>
          ) : (
            <section
              aria-label="Leg ledger"
              className="bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl divide-y divide-[var(--workspace-border)]"
            >
              {filteredRows.map((row) => {
                const panelId = `${baseId}-log-${row.animal.id}`;
                return (
                  <article key={row.animal.id} className="p-3 sm:px-4 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpenAnimal(row.animal.id)}
                      className="min-h-[28px] text-sm font-semibold text-[var(--workspace-ink)] underline-offset-2 hover:underline text-left"
                    >
                      {row.animal.name}
                    </button>
                    <div className="text-[11px] text-[var(--workspace-muted)] flex flex-wrap gap-1.5">
                      <span className="font-mono">{row.animal.tattoo || 'No ID'}</span>
                      <span>·</span>
                      <span>{row.statusLabel}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded-md bg-[var(--workspace-sage-tint)] text-[var(--workspace-sage)] font-mono text-[10px] font-semibold">
                      {formatLegCount(row.effectiveLegs)}
                    </span>
                    <button
                      type="button"
                      aria-expanded={loggingAnimalId === row.animal.id}
                      aria-controls={panelId}
                      onClick={() =>
                        loggingAnimalId === row.animal.id
                          ? closeLogForm()
                          : openLogForm(row.animal.id)
                      }
                      className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[var(--workspace-sage)] bg-[var(--workspace-sage-tint)] text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      Log a leg
                    </button>
                  </div>
                </div>

                <div
                  className="h-1.5 rounded-full bg-[var(--workspace-subtle)] overflow-hidden"
                  role="progressbar"
                  aria-label={`${row.animal.name} legs toward ${row.legsTarget}`}
                  aria-valuemin={0}
                  aria-valuemax={row.legsTarget}
                  aria-valuenow={Math.min(row.effectiveLegs, row.legsTarget)}
                >
                  <div
                    className="h-full bg-[var(--workspace-sage)]"
                    style={{ width: `${row.progressPercent}%` }}
                  />
                </div>

                <div className="text-[11px] text-[var(--workspace-muted)] flex flex-wrap gap-x-3 gap-y-1">
                  <span>
                    Judges: {row.judgeNames.length > 0 ? row.judgeNames.join(', ') : 'none yet'}
                  </span>
                  <span>
                    Certificates:{' '}
                    {row.certificateNumbers.length > 0
                      ? row.certificateNumbers.map((cert) => `#${cert}`).join(', ')
                      : 'none yet'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {row.attachments.length === 0 ? (
                    <span className="text-[11px] text-[var(--workspace-muted)]">
                      No E-Leg certificates stored.
                    </span>
                  ) : (
                    row.attachments.map((attachment) => {
                      const checkKey = `${attachment.showId}-${attachment.id}`;
                      const check = row.attachmentChecks[checkKey];
                      if (check && !check.valid) {
                        return (
                          <div
                            key={checkKey}
                            className="px-2.5 py-1.5 rounded-lg border border-[var(--workspace-terracotta)] bg-[var(--workspace-terracotta-tint)] text-[11px] text-[var(--workspace-terracotta)] max-w-full break-words"
                          >
                            {attachment.fileName}: {check.reason ?? 'Invalid certificate photo.'}
                          </div>
                        );
                      }
                      return (
                        <button
                          key={checkKey}
                          type="button"
                          onClick={() =>
                            setLightbox({
                              imageUrl: attachment.dataUrl || attachment.thumbnailDataUrl,
                              title: `${row.animal.name} — ${attachment.showName}`,
                              subtitle: [
                                attachment.legCertificateNumber
                                  ? `Cert #${attachment.legCertificateNumber}`
                                  : '',
                                attachment.eventDateIso
                                  ? formatReadableDate(attachment.eventDateIso)
                                  : '',
                              ]
                                .filter(Boolean)
                                .join(' · '),
                            })
                          }
                          className="min-h-[56px] min-w-[56px] rounded-lg border border-[var(--workspace-border)] overflow-hidden"
                          aria-label={`View E-Leg certificate for ${row.animal.name} at ${attachment.showName}`}
                        >
                          {/* DEFECT "NO ALT": this certificate thumbnail was the one image in the app
                              with no alt text; the button's aria-label still names the action, and
                              this names the picture it opens. */}
                          <img
                            src={attachment.thumbnailDataUrl}
                            alt={`${row.animal.name} E-Leg certificate, ${attachment.showName}`}
                            className="w-14 h-14 object-cover"
                          />
                        </button>
                      );
                    })
                  )}
                  {vaultViewsOpen && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        ref={(node) => {
                          addCertButtonRefs.current[row.animal.id] = node;
                        }}
                        onClick={() => openUpload(row)}
                        disabled={enteredShowsFor(row.animal.id).length === 0}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[var(--workspace-border)] text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        Add certificate
                      </button>
                      {enteredShowsFor(row.animal.id).length === 0 && (
                        <p className="text-[11px] text-[var(--workspace-muted)]">
                          No certificate is in the vault yet. Add a certificate after you enter this animal in a show.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {loggingAnimalId === row.animal.id && (
                  <div
                    id={panelId}
                    className="rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="text-[11px] font-semibold flex flex-col gap-1">
                        Show date
                        <input
                          type="date"
                          value={legDateIso}
                          onChange={(event) => setLegDateIso(event.target.value)}
                          aria-invalid={formError === 'Pick the show date first.' || undefined}
                          aria-describedby={formError ? `${panelId}-error` : undefined}
                          className="min-h-[34px] px-2 py-1 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)]"
                        />
                      </label>
                      <label className="text-[11px] font-semibold flex flex-col gap-1 flex-1 min-w-[160px]">
                        Judge, club or certificate number (optional)
                        <input
                          type="text"
                          value={legNote}
                          onChange={(event) => setLegNote(event.target.value)}
                          aria-describedby={formError ? `${panelId}-error` : undefined}
                          className="min-h-[34px] px-2 py-1 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)]"
                        />
                      </label>
                    </div>
                    {formError && (
                      <p
                        id={`${panelId}-error`}
                        role="alert"
                        className="text-[11px] text-[var(--workspace-danger)]"
                      >
                        {formError}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void submitLeg(row.animal)}
                        disabled={logSubmitLock.isSubmitting}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-[var(--workspace-sage)] text-white text-xs font-semibold disabled:opacity-60"
                      >
                        {logSubmitLock.isSubmitting ? 'Saving…' : 'Save leg'}
                      </button>
                      <button
                        type="button"
                        onClick={closeLogForm}
                        className="min-h-[34px] px-3 py-1 rounded-lg border border-[var(--workspace-border)] text-xs font-medium"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </article>
                );
              })}
            </section>
          )}
        </div>
      )}

      {uploadAnimalId && uploadShow && (
        <section
          ref={uploadPanelRef}
          aria-label="Add an E-Leg certificate"
          className="bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold">
              Add certificate —{' '}
              {animals.find((animal) => animal.id === uploadAnimalId)?.name || 'animal'}
            </h2>
            <button
              type="button"
              onClick={closeUpload}
              className="min-h-[34px] px-3 py-1 rounded-lg border border-[var(--workspace-border)] text-xs font-medium"
            >
              Close
            </button>
          </div>
          <label className="text-[11px] font-semibold flex flex-col gap-1">
            Show
            <select
              ref={uploadShowSelectRef}
              value={uploadShowId}
              onChange={(event) => setUploadShowId(event.target.value)}
              className="min-h-[34px] px-2 py-1 rounded-lg bg-[var(--workspace-canvas)] border border-[var(--workspace-border)]"
            >
              {uploadShows.map((show) => (
                <option key={show.id} value={show.id}>
                  {show.name}
                  {show.eventDateIso ? ` — ${formatReadableDate(show.eventDateIso)}` : ''}
                </option>
              ))}
            </select>
          </label>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            aria-label="Certificate photos"
            aria-invalid={Boolean(uploadError) || undefined}
            aria-describedby={uploadError ? `${baseId}-cert-error` : undefined}
            disabled={uploadBusy || remainingSlots - pendingCertificates.length <= 0}
            onChange={(event) => void handleUploadFiles(event.target.files)}
            className="text-xs block w-full max-w-full min-w-0 sm:w-auto min-h-[44px]"
          />
          <p className="text-[11px] text-[var(--workspace-muted)]">
            {remainingSlots - pendingCertificates.length} slot
            {remainingSlots - pendingCertificates.length === 1 ? '' : 's'} left for this animal at
            this show. Photos are shrunk before they are stored.
          </p>
          {pendingCertificates.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {pendingCertificates.map((entry) => (
                <div key={entry.attachment.id} className="flex flex-col items-center gap-1">
                  <img
                    src={entry.attachment.thumbnailDataUrl}
                    alt={entry.attachment.fileName}
                    className="w-14 h-14 object-cover rounded-lg border border-[var(--workspace-border)]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setPendingCertificates((prev) =>
                        prev.filter((item) => item.attachment.id !== entry.attachment.id)
                      )
                    }
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[10px] text-[var(--workspace-danger)]"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
          {uploadError && (
            <p
              id={`${baseId}-cert-error`}
              role="alert"
              className="text-[11px] text-[var(--workspace-danger)]"
            >
              {uploadError}
            </p>
          )}
          <button
            type="button"
            onClick={() => void saveCertificates()}
            disabled={uploadBusy || pendingCertificates.length === 0}
            className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[var(--workspace-sage)] text-white text-xs font-semibold disabled:opacity-60 inline-flex items-center gap-1.5"
          >
            {uploadBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : null}
            {uploadBusy ? 'Processing…' : 'Save certificate'}
          </button>
        </section>
      )}

      {lightbox && (
        <CertificateLightbox
          eLegLightbox={lightbox}
          closeELegLightbox={closeLightbox}
          eLegLightboxRef={lightboxRef}
        />
      )}
    </div>
  );
}
