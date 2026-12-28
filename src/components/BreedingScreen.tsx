/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: The breeding workspace: pick a sire and dam of the same species, see the possible coat colors, and log the pairing.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Species-Isolated Breeding Simulator, Coat Color Punnett Lab & Master Task List Logger (`Breeding`).
 *
 * Strictly filters Sire (`Male`) and Dam (`Female`) candidates to `activeData.speciesProfile.name`.
 * Logging a breeding automatically cascades downstream chores via the `Master Task List`.
 */

import { CalendarDays, TrendingUp } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { PrintPreviewModal } from './PrintPreviewModal';
import { buildBreedingCertificateFileName, generateBreedingCertificateHtml } from '../domain/alternativeCertificates';
import { BreedingCalendarModal } from './breeding/BreedingCalendarModal';
import { BreedingLabsPanels } from './breeding/BreedingLabsPanels';
import { BreedingLedgerSection } from './breeding/BreedingLedgerSection';
import { GeneticsBreakdownSection } from './breeding/GeneticsBreakdownSection';
import { LitterOutcomeModal } from './breeding/LitterOutcomeModal';
import { PairingLoggerSection } from './breeding/PairingLoggerSection';
import { SaveFailureNotice } from './SaveFailureNotice';
import { ModuleOwned } from './ModuleOwned';
import {
  getSandboxModuleOverrides,
  isModulePanelOn,
  subscribeSandboxModuleOverrides,
} from '../app/moduleHiderIds';
import { useBreedingBindings } from './breeding/useBreedingBindings';
import { KindlingCsvImportCard } from './breeding/KindlingCsvImportCard';
import { NestboxPlannerStrip } from './breeding/NestboxPlannerStrip';
import type { BreedingScreenDeps, BreedingScreenProps } from './breeding/useBreedingBindings';

export function BreedingScreen(props: BreedingScreenProps) {
  const [calendarModalOpen, setCalendarModalOpen] = useState(false);
  // The logger gives up its right-hand columns only while the genetics card below is actually
  // mounted beside it, so the span reads the same switch `ModuleOwned` reads — and re-reads it when
  // a browser sandbox override flips the module.
  useSyncExternalStore(
    subscribeSandboxModuleOverrides,
    getSandboxModuleOverrides,
    getSandboxModuleOverrides
  );
  const geneticsPanelOn = isModulePanelOn('genetics');
  const bindings: BreedingScreenDeps = useBreedingBindings(props);
  const {
    speciesProfile,
    breedingCertPreview,
    setBreedingCertPreview,
    animals,
    herdById,
    breedings,
    onSaveImportedBreedings,
    serviceFeeDirection,
    effectiveWeightUnit,
    settings,
    resolvedCurrency,
    usingQuickSire,
    usingQuickDam,
    status,
    selectedSire,
    selectedDam,
    notes,
    bredDateIso,
    females,
    baseId,
    tasks,
    males,
  } = bindings;

  // One certificate document for the preview and the `.PDF` download, so the button cannot print a
  // document the screen is not showing. The workspace name stays empty here: the domain resolver
  // falls back to the breeder name, then to the project name.
  const buildCertificateHtml = (preview: {
    breeding: Parameters<typeof generateBreedingCertificateHtml>[0];
    customNotes: string;
  }): string =>
    generateBreedingCertificateHtml(
      preview.breeding,
      herdById.get(preview.breeding.sireId),
      herdById.get(preview.breeding.damId),
      speciesProfile,
      settings ?? {
        id: 'default',
        workspaceName: '',
        breederName: '',
        preferredUnit: 'lbs_oz',
        defaultSpecies: speciesProfile.name,
        pinnedLandingSpecies: '',
        defaultGenerations: 5,
        themeMode: 'light',
        updatedAt: '',
      },
      { serviceNotes: preview.customNotes }
    );

  return (
    <div className="space-y-6">
      {onSaveImportedBreedings && (
        <KindlingCsvImportCard animals={animals} breedings={breedings} onSave={onSaveImportedBreedings} />
      )}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <PairingLoggerSection
        animals={animals}
        archivedCount={bindings.archivedCount}
        archivedDamSelection={bindings.archivedDamSelection}
        archivedSireSelection={bindings.archivedSireSelection}
        autoCascade={bindings.autoCascade}
        baseId={baseId}
        bredDateIso={bredDateIso}
        breedingDraftRestored={bindings.breedingDraftRestored}
        breedingSubmitLock={bindings.breedingSubmitLock}
        canSubmitBreeding={bindings.canSubmitBreeding}
        cancelEditPairing={bindings.cancelEditPairing}
        damId={bindings.damId}
        editingPairing={bindings.editingPairing}
        females={females}
        geneticsPanelOn={geneticsPanelOn}
        handleLogSubmit={bindings.handleLogSubmit}
        includeArchivedParents={bindings.includeArchivedParents}
        loggerSectionRef={bindings.loggerSectionRef}
        males={males}
        notes={notes}
        previewTasks={bindings.previewTasks}
        quickDamName={bindings.quickDamName}
        quickSireName={bindings.quickSireName}
        resolvedCurrency={resolvedCurrency}
        resolvedSchedule={bindings.resolvedSchedule}
        serviceFeeDirection={serviceFeeDirection}
        serviceFeeInput={bindings.serviceFeeInput}
        setAutoCascade={bindings.setAutoCascade}
        setBredDateIso={bindings.setBredDateIso}
        setDamId={bindings.setDamId}
        setIncludeArchivedParents={bindings.setIncludeArchivedParents}
        setNotes={bindings.setNotes}
        setQuickAddDam={bindings.setQuickAddDam}
        setQuickAddSire={bindings.setQuickAddSire}
        setQuickDamName={bindings.setQuickDamName}
        setQuickSireName={bindings.setQuickSireName}
        setServiceFeeDirection={bindings.setServiceFeeDirection}
        setServiceFeeInput={bindings.setServiceFeeInput}
        setSireId={bindings.setSireId}
        setStatus={bindings.setStatus}
        sireId={bindings.sireId}
        speciesProfile={speciesProfile}
        status={status}
        tasks={tasks}
        usingQuickDam={usingQuickDam}
        usingQuickSire={usingQuickSire}
        rebreedNotice={bindings.rebreedNotice}
        breedings={breedings}
      />
      <ModuleOwned moduleId="genetics" label="Wright COI & Punnett Breakdown">
        <GeneticsBreakdownSection
          coiAnalysis={bindings.coiAnalysis}
          damProvenance={bindings.damProvenance}
          geneticsPreview={bindings.geneticsPreview}
          pairingCarrierRisks={bindings.pairingCarrierRisks}
          selectedDam={selectedDam}
          selectedSire={selectedSire}
          sireProvenance={bindings.sireProvenance}
          speciesProfile={speciesProfile}
          usingQuickDam={usingQuickDam}
          usingQuickSire={usingQuickSire}
        />
      </ModuleOwned>
      </div>
      <SaveFailureNotice scope="breeding" />
      <div className="flex flex-wrap items-center gap-2.5">
        {props.onOpenGrowthLab && (
          <ModuleOwned moduleId="growth" label="Growth & Survival Lab">
            <button
              type="button"
              onClick={props.onOpenGrowthLab}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm font-medium text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] transition-colors"
            >
              <TrendingUp className="w-4 h-4 text-[var(--workspace-sage)]" aria-hidden="true" />
              <span>Growth &amp; Survival Lab</span>
            </button>
          </ModuleOwned>
        )}
        <button
          type="button"
          onClick={() => setCalendarModalOpen(true)}
          className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-sm font-medium text-[var(--workspace-ink)] hover:bg-[var(--workspace-subtle)] transition-colors"
        >
          <CalendarDays className="w-4 h-4 text-[var(--workspace-terracotta)]" aria-hidden="true" />
          <span>Breeding Calendar</span>
        </button>
      </div>
      <NestboxPlannerStrip breedings={breedings} speciesName={speciesProfile.name} />
      <BreedingLabsPanels
        activeData={bindings.activeData}
        animals={animals}
        breedings={breedings}
        effectiveWeightUnit={effectiveWeightUnit}
        females={females}
        handleLoadPairingFromMatrix={bindings.handleLoadPairingFromMatrix}
        herdById={herdById}
        males={males}
        selectedDam={selectedDam}
        selectedSire={selectedSire}
        speciesProfile={speciesProfile}
      />
      <BreedingCalendarModal
        isOpen={calendarModalOpen}
        onClose={() => setCalendarModalOpen(false)}
        speciesProfile={speciesProfile}
        breedings={breedings}
        tasks={tasks}
        shows={bindings.shows}
        animals={animals}
        settings={settings}
        onUpdateSettings={bindings.onUpdateSettings}
      />
      <BreedingLedgerSection
        addWeanedKitsToHerd={bindings.addWeanedKitsToHerd}
        animals={animals}
        bredDateIso={bredDateIso}
        breedingVirtual={bindings.breedingVirtual}
        breedings={breedings}
        filteredBreedings={bindings.filteredBreedings}
        kindlingKitsResultByBreedingId={bindings.kindlingKitsResultByBreedingId}
        ledgerQuery={bindings.ledgerQuery}
        ledgerStatusFilter={bindings.ledgerStatusFilter}
        notes={notes}
        onDeleteBreeding={bindings.onDeleteBreeding}
        onGoToHerd={props.onGoToHerd}
        onRebreedPair={bindings.handleRebreedPair}
        onRecalculatePostBirthTasks={bindings.onRecalculatePostBirthTasks}
        openOutcomeModal={bindings.openOutcomeModal}
        pendingDeleteBreedingId={bindings.pendingDeleteBreedingId}
        recalcTasksLock={bindings.recalcTasksLock}
        resolvedCurrency={resolvedCurrency}
        serviceFeeDirection={serviceFeeDirection}
        setBreedingCertPreview={setBreedingCertPreview}
        setLedgerQuery={bindings.setLedgerQuery}
        setLedgerStatusFilter={bindings.setLedgerStatusFilter}
        setPendingDeleteBreedingId={bindings.setPendingDeleteBreedingId}
        speciesProfile={speciesProfile}
        stalePostBirthByBreedingId={bindings.stalePostBirthByBreedingId}
        status={status}
        weanedKitBusyId={bindings.weanedKitBusyId}
        weanedKitsResultByBreedingId={bindings.weanedKitsResultByBreedingId}
        windowedBreedings={bindings.windowedBreedings}
      />
      <LitterOutcomeModal
        animals={animals}
        baseId={baseId}
        closeOutcomeModal={bindings.closeOutcomeModal}
        editingRecord={bindings.editingRecord}
        effectiveWeightUnit={effectiveWeightUnit}
        hasLitterTattooConflict={bindings.hasLitterTattooConflict}
        idLabels={bindings.idLabels}
        litterTattooConflicts={bindings.litterTattooConflicts}
        notes={notes}
        onGoToHerd={props.onGoToHerd}
        outBirthIso={bindings.outBirthIso}
        outConflictError={bindings.outConflictError}
        outExistingLitterKitCount={bindings.outExistingLitterKitCount}
        outFostered={bindings.outFostered}
        outKitCount={bindings.outKitCount}
        outKitInheritance={bindings.outKitInheritance}
        outLive={bindings.outLive}
        outMilestones={bindings.outMilestones}
        outNotes={bindings.outNotes}
        outOffspringDrafts={bindings.outOffspringDrafts}
        outOverrideInput={bindings.outOverrideInput}
        outAddKitsToHerd={bindings.outAddKitsToHerd}
        setAddKitsToHerd={bindings.setAddKitsToHerd}
        outRegisterCount={bindings.outRegisterCount}
        outShiftPostBirthTasks={bindings.outShiftPostBirthTasks}
        outStatus={bindings.outStatus}
        outStillborn={bindings.outStillborn}
        outUltrasoundDateIso={bindings.outUltrasoundDateIso}
        outUltrasoundFetalCount={bindings.outUltrasoundFetalCount}
        outUltrasoundProjectedDueIso={bindings.outUltrasoundProjectedDueIso}
        outUltrasoundResult={bindings.outUltrasoundResult}
        outWeaned={bindings.outWeaned}
        outWeanedDateIso={bindings.outWeanedDateIso}
        outcomeDialogRef={bindings.outcomeDialogRef}
        outcomeMissedCleanupCount={bindings.outcomeMissedCleanupCount}
        outcomeStalePostBirth={bindings.outcomeStalePostBirth}
        outcomeSubmitLock={bindings.outcomeSubmitLock}
        setBreedingCertPreview={setBreedingCertPreview}
        setOutBirthIso={bindings.setOutBirthIso}
        setOutConflictError={bindings.setOutConflictError}
        setOutFostered={bindings.setOutFostered}
        setOutLive={bindings.setOutLive}
        setOutMilestones={bindings.setOutMilestones}
        setOutNotes={bindings.setOutNotes}
        setOutOffspringDrafts={bindings.setOutOffspringDrafts}
        setOutOverrideInput={bindings.setOutOverrideInput}
        setOutShiftPostBirthTasks={bindings.setOutShiftPostBirthTasks}
        setOutStatus={bindings.setOutStatus}
        setOutStillborn={bindings.setOutStillborn}
        setOutUltrasoundDateIso={bindings.setOutUltrasoundDateIso}
        setOutUltrasoundFetalCount={bindings.setOutUltrasoundFetalCount}
        setOutUltrasoundProjectedDueIso={bindings.setOutUltrasoundProjectedDueIso}
        setOutUltrasoundResult={bindings.setOutUltrasoundResult}
        setOutWeaned={bindings.setOutWeaned}
        setOutWeanedDateIso={bindings.setOutWeanedDateIso}
        speciesProfile={speciesProfile}
        status={status}
        submitOutcome={bindings.submitOutcome}
        syncOffspringDraftCount={bindings.syncOffspringDraftCount}
        weightInputMeta={bindings.weightInputMeta}
      />
      {breedingCertPreview && (
        <PrintPreviewModal
          title={`Breeding Certificate — ${breedingCertPreview.breeding.damName} × ${breedingCertPreview.breeding.sireName}`}
          filename={buildBreedingCertificateFileName(breedingCertPreview.breeding)}
          htmlContent={buildCertificateHtml(breedingCertPreview)}
          onDownloadPdf={async () => {
            const current = breedingCertPreview;
            if (!current) return;
            const { buildAndDownloadCertificatePdf } = await import('../app/pedigreePdfActions');
            await buildAndDownloadCertificatePdf({
              breeding: current.breeding,
              sire: herdById.get(current.breeding.sireId),
              dam: herdById.get(current.breeding.damId),
              speciesProfile: speciesProfile,
              settings: settings ?? {
                id: 'default',
                workspaceName: '',
                breederName: '',
                preferredUnit: 'lbs_oz',
                defaultSpecies: speciesProfile.name,
                pinnedLandingSpecies: '',
                defaultGenerations: 5,
                themeMode: 'light',
                updatedAt: '',
              },
              options: { serviceNotes: current.customNotes },
              pdfFilename: buildBreedingCertificateFileName(current.breeding).replace(
                /\.html?$/i,
                '.pdf'
              ),
            });
          }}
          extraToolbarContent={
            <div className="flex flex-wrap items-center gap-2 max-[24rem]:-mx-3 max-[24rem]:flex-col max-[24rem]:items-stretch">
              <span className="max-[24rem]:ml-3 text-[11px] font-medium text-[var(--workspace-muted)]">
                Certificate Note:
              </span>
              <input
                type="text"
                value={breedingCertPreview.customNotes}
                onChange={(e) =>
                  setBreedingCertPreview((prev) =>
                    prev ? { ...prev, customNotes: e.target.value } : null
                  )
                }
                placeholder="Optional note for recipient"
                aria-label="Optional breeding certificate note"
                className="flex-1 min-w-[200px] max-[24rem]:w-full min-h-[30px] px-2.5 py-0.5 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] text-xs"
              />
            </div>
          }
          onClose={() => setBreedingCertPreview(null)}
        />
      )}
    </div>
  );
}
