/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/**
 * PART 1 — FOR HUMANS: Self-service database health check and auto-repair.
 * PART 2 — FOR AI / DEVELOPERS: `DiagnosticsDatabaseHealthCard` moved verbatim out of `DiagnosticsAndSupportPanel`; it takes
 * a `Pick<DiagnosticsBindings, …>` slice of the panel's bindings and renders only.
 */
import {
  Check,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { type ComponentProps, useMemo, useRef, useState } from 'react';
import { lazyNamedRoute } from '@utils/lazyRoute';
import { analyzeWorkspaceDataHealth } from '../../domain/dataHealthCheck';
import { buildTidyGroups, countTotalTidyItems } from '../../domain/dataHealthFixers';

import type { DiagnosticsBindings } from './useDiagnosticsBindings';

const HerdTidyWizardModal = lazyNamedRoute<
  ComponentProps<typeof import('./HerdTidyWizardModal')['HerdTidyWizardModal']>
>(() => import('./HerdTidyWizardModal'), 'HerdTidyWizardModal', 'Tidy Herd Wizard');

type DiagnosticsDatabaseHealthCardProps = Pick<
  DiagnosticsBindings,
  | 'actionLock'
  | 'busyAction'
  | 'healthRepairsList'
  | 'healthReport'
  | 'onLocateConflicts'
  | 'onRepairDatabaseHealth'
  | 'onScanDatabaseHealth'
  | 'setHealthRepairsList'
  | 'setHealthReport'
  | 'snapshot'
>;

export function DiagnosticsDatabaseHealthCard(props: DiagnosticsDatabaseHealthCardProps) {
  const {
    actionLock,
    busyAction,
    healthRepairsList,
    healthReport,
    onLocateConflicts,
    onRepairDatabaseHealth,
    onScanDatabaseHealth,
    setHealthRepairsList,
    setHealthReport,
    snapshot,
  } = props;

  const [tidyOpen, setTidyOpen] = useState(false);
  const tidyOpenerRef = useRef<HTMLButtonElement | null>(null);
  const activeSpecies = snapshot.settings.defaultSpecies || snapshot.speciesProfiles[0]?.name || 'Rabbit';
  const activeSpeciesProfile = snapshot.speciesProfiles.find(
    (p) => p.name.toLowerCase() === activeSpecies.toLowerCase()
  );

  const effectiveReport = useMemo(
    () => healthReport ?? analyzeWorkspaceDataHealth(snapshot),
    [
      healthReport,
      snapshot.animals,
      snapshot.breedings,
      snapshot.careLogs,
      snapshot.animalPhotos,
      snapshot.speciesProfiles,
      snapshot.settings,
      snapshot.woolHarvests,
    ]
  );
  const tidyCount = useMemo(
    () => countTotalTidyItems(buildTidyGroups(effectiveReport, activeSpecies, snapshot)),
    [effectiveReport, activeSpecies, snapshot.animals, snapshot.speciesProfiles]
  );

  return (
    <>
      {/* Self-Service Database Health Check & Non-Destructive Auto-Repair */}
      <div className="p-4 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-[var(--workspace-ink)]">
              Self-Service Database Health Check &amp; Auto-Repair
            </div>
            <p className="text-[11px] text-[var(--workspace-muted)] mt-0.5">
              Scans for hidden species records, broken/circular parent links, or missing cover
              photos and fixes them safely without deleting any records.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {tidyCount > 0 && (
              <button
                ref={tidyOpenerRef}
                type="button"
                onClick={() => setTidyOpen(true)}
                className="min-h-11 min-w-11 max-w-full px-3 py-1.5 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Tidy Herd ({tidyCount})</span>
              </button>
            )}
            <button
              type="button"
              disabled={busyAction}
              onClick={() => {
                setHealthRepairsList(null);
                void onScanDatabaseHealth().then((report) => setHealthReport(report));
              }}
              className="min-h-11 min-w-11 max-w-full px-3 py-1.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] text-xs font-semibold hover:bg-[var(--workspace-subtle)] inline-flex items-center gap-1.5"
            >
              <Wrench className="w-3.5 h-3.5 text-[var(--workspace-sage)] shrink-0" aria-hidden="true" />
              <span>Scan Herd &amp; DB Health</span>
            </button>
          </div>
        </div>

        {tidyOpen && (
          <HerdTidyWizardModal
            report={effectiveReport}
            activeSpecies={activeSpecies}
            speciesProfile={activeSpeciesProfile}
            snapshot={snapshot}
            onClose={() => {
              setTidyOpen(false);
              queueMicrotask(() => tidyOpenerRef.current?.focus());
            }}
          />
        )}

        {healthReport && (
          <div
            className={`p-3 rounded-xl border text-xs space-y-2 ${
              healthReport.healthy
                ? 'bg-[var(--workspace-sage-tint)] border-[var(--workspace-sage)]'
                : 'bg-[var(--workspace-terracotta-tint)] border-[var(--workspace-terracotta)]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold flex items-center gap-1.5">
                {healthReport.healthy ? (
                  <>
                    <Check className="w-4 h-4 text-[var(--workspace-sage)] shrink-0" aria-hidden="true" />
                    All Clear — {snapshot.animals.length} animals,{' '}
                    {(snapshot.animalPhotos ?? []).length} photos, and{' '}
                    {snapshot.speciesProfiles.length} species hubs passed all integrity checks.
                  </>
                ) : (
                  <>
                    <ShieldAlert
                      className="w-4 h-4 text-[var(--workspace-terracotta)] shrink-0"
                      aria-hidden="true"
                    />
                    Found {healthReport.totalIssueCount} structural issue(s) across{' '}
                    {healthReport.issues.length} check(s)
                  </>
                )}
              </div>

              {healthReport.autoRepairableCount > 0 && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() =>
                    void actionLock.runLocked(async () => {
                      const res = await onRepairDatabaseHealth();
                      if (res) {
                        setHealthReport(res.reportAfter);
                        setHealthRepairsList(res.repairsApplied);
                      }
                    })
                  }
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-[11px] font-semibold whitespace-nowrap disabled:opacity-60"
                >
                  Save Snapshot &amp; Auto-Repair (Zero Data Loss)
                </button>
              )}
            </div>

            {!healthReport.healthy && (
              <ul className="space-y-1.5 text-[11px]">
                {healthReport.issues.map((issue) => (
                  <li
                    key={issue.code}
                    className="p-2 rounded-lg bg-[var(--workspace-surface)] border border-[var(--workspace-border)] flex flex-wrap items-start justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-[var(--workspace-ink)]">{issue.title}</div>
                      <div className="text-[var(--workspace-muted)]">{issue.detail}</div>
                      {issue.examples && issue.examples.length > 0 && (
                        <ul className="list-disc pl-4 mt-1 text-[10px] text-[var(--workspace-muted)] space-y-0.5">
                          {issue.examples.map((example, index) => (
                            <li key={`${index}-${example}`}>{example}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                    {onLocateConflicts &&
                      (issue.code === 'DUPLICATE_SPECIES_TATTOO' ||
                        issue.code === 'PARENT_SEX_MISMATCH') && (
                        <button
                          type="button"
                          onClick={onLocateConflicts}
                          className="min-h-[30px] max-w-full px-2.5 py-1 rounded-lg bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-[11px] font-semibold"
                        >
                          Locate Conflicts in Herd
                        </button>
                      )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {healthRepairsList && healthRepairsList.length > 0 && (
          <div className="p-3 rounded-xl bg-[var(--workspace-sage-tint)] border border-[var(--workspace-sage)] text-xs space-y-1">
            <div className="font-semibold">
              Applied {healthRepairsList.length} safe repair(s) (Backup Copy saved first):
            </div>
            <ul className="list-disc pl-4 text-[11px] space-y-0.5">
              {healthRepairsList.slice(0, 10).map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </>
  );
}
