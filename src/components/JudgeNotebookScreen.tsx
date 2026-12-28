/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: An optional workspace for show judges to record placements and remarks on the day.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Species-Isolated Show Judge Workspace (`src/components/JudgeNotebookScreen.tsx`).
 *
 * Strictly optional module ("The Judge's Notebook") for show judges to manage:
 * - Assigned show dates & double-booking conflict alerts
 * - Bid pipeline & judging contract terms + printable `.HTM`/PDF agreements
 * - Host club & show secretary directory
 * - Travel mileage (linking directly with `MileageLog` trips) & judging expenses/reimbursements
 * - Year-scoped CSV & printable annual judging tax/earnings summaries
 */

import { ArrowLeft, CheckCircle2, Gavel } from 'lucide-react';
import { FormEvent, useCallback, useDeferredValue, useId, useMemo, useState } from 'react';
import { buildJudgeCsvFileName, countJudgeQuickFilters, createJudgeAssignmentDraft, createJudgeClubDraft, createJudgeExpenseDraft, detectJudgeDateConflicts, exportJudgeAssignmentsCsv, exportJudgeExpensesCsv, filterJudgeAssignments, generateJudgeContractHtml, generateJudgeSummaryReportHtml, getAvailableJudgeYears, matchesJudgeQuickFilter, summarizeJudgeNotebook, type JudgeQuickFilterMode } from '../domain/judgeNotebook';
import { WorkspaceSettings, DEFAULT_IRS_MILEAGE_RATE_CENTS, JudgeAssignment, JudgeBidStatus, JudgeClubContact, JudgeContractStatus, JudgeExpense, JudgeExpenseCategory, normalizeCurrencyCode, parseDollarsToCents, todayDateIso } from '../domain/models';
import type { ActiveSpeciesData } from '../hooks/workspaceStore/storeFacades';
import { useAccessibleDialog } from '@utils/useAccessibleDialog';
import { useAsyncKeyedLock, useAsyncSubmitLock } from '@utils/useAsyncSubmitLock';
import { downloadTextFile } from '@utils/webFileActions';
import { JudgeHeader } from './judge/JudgeHeader';
import { JudgeShowsTab } from './judge/JudgeShowsTab';
import { JudgeContractsTab } from './judge/JudgeContractsTab';
import { JudgeExpensesTab } from './judge/JudgeExpensesTab';
import { JudgeClubsTab } from './judge/JudgeClubsTab';
import { JudgeAssignmentModal } from './judge/JudgeAssignmentModal';
import { JudgeClubModal } from './judge/JudgeClubModal';
import { JudgeExpenseModal } from './judge/JudgeExpenseModal';
import { JudgePrintPreviews } from './judge/JudgePrintPreviews';
import { getBidStatusToneClass } from './judge/judgeStatusTone';
import type {
  AssignmentFormState,
  ClubFormState,
  ExpenseFormState,
  JudgeTabId,
} from './judge/judgeNotebookTypes';

interface JudgeNotebookScreenProps {
  activeData: ActiveSpeciesData;
  settings: WorkspaceSettings;
  onBackToHub: () => void;
  onUpdateSettings: (
    patch: Partial<WorkspaceSettings>,
    options?: { silent?: boolean }
  ) => Promise<void> | void;
  onOpenEconomics?: () => void;
  onSaveJudgeClub: (
    draft: Omit<JudgeClubContact, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<string | null> | Promise<boolean> | void;
  onDeleteJudgeClub: (id: string) => Promise<void> | void;
  onSaveJudgeAssignment: (
    draft: Omit<JudgeAssignment, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<string | null> | Promise<boolean> | void;
  onDeleteJudgeAssignment: (id: string) => Promise<void> | void;
  onSaveJudgeExpense: (
    draft: Omit<JudgeExpense, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<string | null> | Promise<boolean> | void;
  onDeleteJudgeExpense: (id: string) => Promise<void> | void;
}

function formatCentsInput(cents: number): string {
  return cents > 0 ? (cents / 100).toFixed(2) : '';
}

function parseNonNegNumber(raw: string, decimals = 1): number {
  const num = Number.parseFloat(raw.trim());
  if (!Number.isFinite(num) || num < 0) return 0;
  return Number(num.toFixed(decimals));
}

function makeEmptyAssignmentForm(species: string, club?: JudgeClubContact): AssignmentFormState {
  const draft = createJudgeAssignmentDraft(species);
  return {
    showName: '',
    clubId: club?.id || '',
    clubName: club?.clubName || '',
    sanctioningBody: club?.sanctioningBody || draft.sanctioningBody,
    showDateIso: draft.showDateIso,
    endDateIso: '',
    location: club?.cityState || '',
    venueAddress: club?.venueName || '',
    assignmentRole: draft.assignmentRole,
    breedsAssigned: '',
    bidStatus: draft.bidStatus,
    bidSubmittedDateIso: draft.bidSubmittedDateIso,
    bidResponseDueIso: '',
    contractStatus: draft.contractStatus,
    contractNumber: '',
    contractSignedDateIso: '',
    judgingFeeDollars: '',
    perDiemDollars: '',
    hotelProvided: false,
    mileageReimbursementRateCents: String(DEFAULT_IRS_MILEAGE_RATE_CENTS),
    estimatedMiles: '',
    actualMiles: '',
    linkedMileageLogId: '',
    feePaid: false,
    feePaidDateIso: '',
    contractTermsSummary: '',
    notes: '',
  };
}

function assignmentToForm(a: JudgeAssignment): AssignmentFormState {
  return {
    id: a.id,
    showName: a.showName,
    clubId: a.clubId || '',
    clubName: a.clubName,
    sanctioningBody: a.sanctioningBody,
    showDateIso: a.showDateIso,
    endDateIso: a.endDateIso,
    location: a.location,
    venueAddress: a.venueAddress,
    assignmentRole: a.assignmentRole,
    breedsAssigned: a.breedsAssigned,
    bidStatus: a.bidStatus,
    bidSubmittedDateIso: a.bidSubmittedDateIso,
    bidResponseDueIso: a.bidResponseDueIso,
    contractStatus: a.contractStatus,
    contractNumber: a.contractNumber,
    contractSignedDateIso: a.contractSignedDateIso,
    judgingFeeDollars: formatCentsInput(a.judgingFeeCents),
    perDiemDollars: formatCentsInput(a.perDiemCents),
    hotelProvided: a.hotelProvided,
    mileageReimbursementRateCents: String(a.mileageReimbursementRateCents),
    estimatedMiles: a.estimatedMiles > 0 ? String(a.estimatedMiles) : '',
    actualMiles: a.actualMiles > 0 ? String(a.actualMiles) : '',
    linkedMileageLogId: a.linkedMileageLogId || '',
    feePaid: a.feePaid,
    feePaidDateIso: a.feePaidDateIso,
    contractTermsSummary: a.contractTermsSummary,
    notes: a.notes,
  };
}

function makeEmptyClubForm(species: string): ClubFormState {
  const draft = createJudgeClubDraft(species);
  return {
    clubName: '',
    sanctioningBody: draft.sanctioningBody,
    contactPerson: '',
    roleTitle: draft.roleTitle,
    email: '',
    phone: '',
    cityState: '',
    venueName: '',
    notes: '',
  };
}

function clubToForm(c: JudgeClubContact): ClubFormState {
  return {
    id: c.id,
    clubName: c.clubName,
    sanctioningBody: c.sanctioningBody,
    contactPerson: c.contactPerson,
    roleTitle: c.roleTitle,
    email: c.email,
    phone: c.phone,
    cityState: c.cityState,
    venueName: c.venueName,
    notes: c.notes,
  };
}

function makeEmptyExpenseForm(species: string, assignmentId = ''): ExpenseFormState {
  const draft = createJudgeExpenseDraft(species);
  return {
    assignmentId,
    dateIso: draft.dateIso,
    category: draft.category,
    description: '',
    vendor: '',
    amountDollars: '',
    reimbursable: true,
    reimbursed: false,
    reimbursedDateIso: '',
    taxDeductible: true,
    notes: '',
  };
}

function expenseToForm(e: JudgeExpense): ExpenseFormState {
  return {
    id: e.id,
    assignmentId: e.assignmentId || '',
    dateIso: e.dateIso,
    category: e.category,
    description: e.description,
    vendor: e.vendor,
    amountDollars: formatCentsInput(e.amountCents),
    reimbursable: e.reimbursable,
    reimbursed: e.reimbursed,
    reimbursedDateIso: e.reimbursedDateIso,
    taxDeductible: e.taxDeductible,
    notes: e.notes,
  };
}

export function JudgeNotebookScreen({
  activeData,
  settings,
  onBackToHub,
  onUpdateSettings,
  onOpenEconomics,
  onSaveJudgeClub,
  onDeleteJudgeClub,
  onSaveJudgeAssignment,
  onDeleteJudgeAssignment,
  onSaveJudgeExpense,
  onDeleteJudgeExpense,
}: JudgeNotebookScreenProps) {
  const { speciesProfile, judgeClubs, judgeAssignments, judgeExpenses, mileageLogs } = activeData;
  const currencyCode = normalizeCurrencyCode(settings.currencyCode, 'USD');
  const baseId = useId();
  const isEnabled = Boolean(settings.enableJudgeNotebook);
  const hasAnyJudgeRecords =
    judgeAssignments.length > 0 || judgeClubs.length > 0 || judgeExpenses.length > 0;

  const availableYears = useMemo(
    () => getAvailableJudgeYears(judgeAssignments, judgeExpenses),
    [judgeAssignments, judgeExpenses]
  );

  const [yearFilter, setYearFilter] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<JudgeTabId>('assignments');
  const [searchQuery, setSearchQuery] = useState('');
  const [bidStatusFilter, setBidStatusFilter] = useState<'all' | JudgeBidStatus>('all');
  const [contractStatusFilter, setContractStatusFilter] = useState<'all' | JudgeContractStatus>(
    'all'
  );
  const [timeframeFilter, setTimeframeFilter] = useState<'all' | 'upcoming' | 'past' | 'unpaid'>(
    'all'
  );
  const [quickFilterMode, setQuickFilterMode] = useState<JudgeQuickFilterMode>('all');
  const [clubSearch, setClubSearch] = useState('');
  const [expenseSearch, setExpenseSearch] = useState('');
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState<'all' | JudgeExpenseCategory>(
    'all'
  );
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const deferredClubSearch = useDeferredValue(clubSearch);
  const deferredExpenseSearch = useDeferredValue(expenseSearch);

  // Modal editors
  const [assignmentModalOpen, setAssignmentModalOpen] = useState(false);
  const [assignmentForm, setAssignmentForm] = useState<AssignmentFormState>(() =>
    makeEmptyAssignmentForm(speciesProfile.name)
  );
  const [assignmentError, setAssignmentError] = useState<string | null>(null);

  const [clubModalOpen, setClubModalOpen] = useState(false);
  const [clubForm, setClubForm] = useState<ClubFormState>(() =>
    makeEmptyClubForm(speciesProfile.name)
  );
  const [clubError, setClubError] = useState<string | null>(null);

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expenseForm, setExpenseForm] = useState<ExpenseFormState>(() =>
    makeEmptyExpenseForm(speciesProfile.name)
  );
  const [expenseError, setExpenseError] = useState<string | null>(null);

  // Inline delete confirmation states (zero window.confirm)
  const [confirmDeleteAssignmentId, setConfirmDeleteAssignmentId] = useState<string | null>(null);
  const [confirmDeleteClubId, setConfirmDeleteClubId] = useState<string | null>(null);
  const [confirmDeleteExpenseId, setConfirmDeleteExpenseId] = useState<string | null>(null);

  // PrintPreview modals
  const [previewContractAssignmentId, setPreviewContractAssignmentId] = useState<string | null>(
    null
  );
  const [printSummaryOpen, setPrintSummaryOpen] = useState(false);

  const submitLock = useAsyncSubmitLock({ postSettleCooldownMs: 200 });
  const actionLock = useAsyncKeyedLock();

  const closeAssignmentModal = useCallback(() => {
    setAssignmentError(null);
    setAssignmentModalOpen(false);
  }, []);
  const closeClubModal = useCallback(() => {
    setClubError(null);
    setClubModalOpen(false);
  }, []);
  const closeExpenseModal = useCallback(() => {
    setExpenseError(null);
    setExpenseModalOpen(false);
  }, []);

  const assignmentDialogRef = useAccessibleDialog({
    isOpen: assignmentModalOpen,
    onClose: closeAssignmentModal,
  });
  const clubDialogRef = useAccessibleDialog({
    isOpen: clubModalOpen,
    onClose: closeClubModal,
  });
  const expenseDialogRef = useAccessibleDialog({
    isOpen: expenseModalOpen,
    onClose: closeExpenseModal,
  });

  const dateConflicts = useMemo(
    () => detectJudgeDateConflicts(judgeAssignments),
    [judgeAssignments]
  );

  const summary = useMemo(
    () =>
      summarizeJudgeNotebook(
        judgeAssignments,
        judgeExpenses,
        judgeClubs,
        mileageLogs,
        todayDateIso(),
        yearFilter
      ),
    [judgeAssignments, judgeExpenses, judgeClubs, mileageLogs, yearFilter]
  );

  const filteredAssignments = useMemo(
    () =>
      filterJudgeAssignments(judgeAssignments, {
        query: deferredSearchQuery,
        bidStatus: bidStatusFilter,
        contractStatus: contractStatusFilter,
        year: yearFilter,
        timeframe: timeframeFilter,
      }),
    [judgeAssignments, deferredSearchQuery, bidStatusFilter, contractStatusFilter, yearFilter, timeframeFilter]
  );

  const scopedAssignmentsForReport = useMemo(
    () => filterJudgeAssignments(judgeAssignments, { year: yearFilter }),
    [judgeAssignments, yearFilter]
  );

  const quickFilterCounts = useMemo(
    () => countJudgeQuickFilters(scopedAssignmentsForReport),
    [scopedAssignmentsForReport]
  );

  const quickFilteredAssignments = useMemo(
    () => filteredAssignments.filter((a) => matchesJudgeQuickFilter(a, quickFilterMode)),
    [filteredAssignments, quickFilterMode]
  );

  const assignmentById = useMemo(
    () => new Map(judgeAssignments.map((a) => [a.id, a])),
    [judgeAssignments]
  );
  const clubById = useMemo(() => new Map(judgeClubs.map((c) => [c.id, c])), [judgeClubs]);
  const mileageLogById = useMemo(() => new Map(mileageLogs.map((m) => [m.id, m])), [mileageLogs]);

  const filteredExpenses = useMemo(() => {
    const q = deferredExpenseSearch.trim().toLowerCase();
    return judgeExpenses
      .filter((e) => {
        if (yearFilter !== 'all' && !e.dateIso.startsWith(yearFilter)) return false;
        if (expenseCategoryFilter !== 'all' && e.category !== expenseCategoryFilter) return false;
        if (!q) return true;
        const linked = e.assignmentId ? assignmentById.get(e.assignmentId) : undefined;
        const hay = [
          e.description,
          e.vendor,
          e.category,
          e.notes,
          linked?.showName || '',
          linked?.clubName || '',
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .slice()
      .sort((a, b) => b.dateIso.localeCompare(a.dateIso));
  }, [judgeExpenses, yearFilter, expenseCategoryFilter, deferredExpenseSearch, assignmentById]);

  const filteredClubs = useMemo(() => {
    const q = deferredClubSearch.trim().toLowerCase();
    return judgeClubs
      .filter((c) => {
        if (!q) return true;
        return [
          c.clubName,
          c.sanctioningBody,
          c.contactPerson,
          c.roleTitle,
          c.email,
          c.phone,
          c.cityState,
          c.venueName,
          c.notes,
        ]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .slice()
      .sort((a, b) => a.clubName.localeCompare(b.clubName));
  }, [judgeClubs, deferredClubSearch]);

  const previewContractAssignment = previewContractAssignmentId
    ? assignmentById.get(previewContractAssignmentId)
    : undefined;
  const previewContractClub = previewContractAssignment?.clubId
    ? clubById.get(previewContractAssignment.clubId)
    : undefined;

  const contractHtml = useMemo(() => {
    if (!previewContractAssignment) return '';
    return generateJudgeContractHtml(previewContractAssignment, previewContractClub, settings);
  }, [previewContractAssignment, previewContractClub, settings]);

  const annualSummaryHtml = useMemo(() => {
    if (!printSummaryOpen) return '';
    return generateJudgeSummaryReportHtml({
      summary,
      assignments: scopedAssignmentsForReport,
      expenses:
        yearFilter === 'all'
          ? judgeExpenses
          : judgeExpenses.filter((e) => e.dateIso.startsWith(yearFilter)),
      mileageLogs,
      settings,
      scopeLabel: speciesProfile.name,
    });
  }, [
    printSummaryOpen,
    summary,
    scopedAssignmentsForReport,
    yearFilter,
    judgeExpenses,
    mileageLogs,
    settings,
    speciesProfile.name,
  ]);

  const handleEnableNotebook = () => {
    void actionLock.runKeyLocked('enable-notebook', () =>
      onUpdateSettings({ enableJudgeNotebook: true })
    );
  };

  const handleOpenNewAssignment = (club?: JudgeClubContact) => {
    setAssignmentError(null);
    setAssignmentForm(makeEmptyAssignmentForm(speciesProfile.name, club));
    setAssignmentModalOpen(true);
  };

  const handleOpenEditAssignment = (assignment: JudgeAssignment) => {
    setAssignmentError(null);
    setAssignmentForm(assignmentToForm(assignment));
    setAssignmentModalOpen(true);
  };

  const handleSubmitAssignment = async (e: FormEvent) => {
    e.preventDefault();
    if (!assignmentForm.showName.trim()) {
      setAssignmentError('Show or convention name is required.');
      return;
    }
    if (assignmentForm.endDateIso && assignmentForm.endDateIso < assignmentForm.showDateIso) {
      setAssignmentError('End date cannot be earlier than the show start date.');
      return;
    }
    setAssignmentError(null);
    await submitLock.runLocked(async () => {
      const rateCents = Math.max(
        0,
        Math.round(Number.parseFloat(assignmentForm.mileageReimbursementRateCents) || 0)
      );
      await onSaveJudgeAssignment({
        ...(assignmentForm.id ? { id: assignmentForm.id } : {}),
        species: speciesProfile.name,
        showName: assignmentForm.showName.trim(),
        ...(assignmentForm.clubId ? { clubId: assignmentForm.clubId } : {}),
        clubName: assignmentForm.clubName.trim(),
        sanctioningBody: assignmentForm.sanctioningBody.trim() || 'ARBA',
        showDateIso: assignmentForm.showDateIso || todayDateIso(),
        endDateIso: assignmentForm.endDateIso,
        location: assignmentForm.location.trim(),
        venueAddress: assignmentForm.venueAddress.trim(),
        assignmentRole: assignmentForm.assignmentRole.trim(),
        breedsAssigned: assignmentForm.breedsAssigned.trim(),
        bidStatus: assignmentForm.bidStatus,
        bidSubmittedDateIso: assignmentForm.bidSubmittedDateIso,
        bidResponseDueIso: assignmentForm.bidResponseDueIso,
        contractStatus: assignmentForm.contractStatus,
        contractNumber: assignmentForm.contractNumber.trim(),
        contractSignedDateIso: assignmentForm.contractSignedDateIso,
        judgingFeeCents: parseDollarsToCents(assignmentForm.judgingFeeDollars),
        perDiemCents: parseDollarsToCents(assignmentForm.perDiemDollars),
        hotelProvided: assignmentForm.hotelProvided,
        mileageReimbursementRateCents: rateCents,
        estimatedMiles: parseNonNegNumber(assignmentForm.estimatedMiles, 1),
        actualMiles: parseNonNegNumber(assignmentForm.actualMiles, 1),
        ...(assignmentForm.linkedMileageLogId
          ? { linkedMileageLogId: assignmentForm.linkedMileageLogId }
          : {}),
        feePaid: assignmentForm.feePaid,
        feePaidDateIso: assignmentForm.feePaid
          ? assignmentForm.feePaidDateIso || todayDateIso()
          : '',
        contractTermsSummary: assignmentForm.contractTermsSummary.trim(),
        notes: assignmentForm.notes.trim(),
      });
      closeAssignmentModal();
    });
  };

  const handleQuickAssignmentPatch = (
    assignment: JudgeAssignment,
    patch: Partial<JudgeAssignment>,
    lockKey: string
  ) => {
    void actionLock.runKeyLocked(`${lockKey}:${assignment.id}`, async () => {
      await onSaveJudgeAssignment({
        ...assignment,
        ...patch,
      });
    });
  };

  const handleOpenNewClub = () => {
    setClubError(null);
    setClubForm(makeEmptyClubForm(speciesProfile.name));
    setClubModalOpen(true);
  };

  const handleOpenEditClub = (club: JudgeClubContact) => {
    setClubError(null);
    setClubForm(clubToForm(club));
    setClubModalOpen(true);
  };

  const handleSubmitClub = async (e: FormEvent) => {
    e.preventDefault();
    if (!clubForm.clubName.trim()) {
      setClubError('Club or host organization name is required.');
      return;
    }
    setClubError(null);
    await submitLock.runLocked(async () => {
      await onSaveJudgeClub({
        ...(clubForm.id ? { id: clubForm.id } : {}),
        species: speciesProfile.name,
        clubName: clubForm.clubName.trim(),
        sanctioningBody: clubForm.sanctioningBody.trim() || 'ARBA',
        contactPerson: clubForm.contactPerson.trim(),
        roleTitle: clubForm.roleTitle.trim(),
        email: clubForm.email.trim(),
        phone: clubForm.phone.trim(),
        cityState: clubForm.cityState.trim(),
        venueName: clubForm.venueName.trim(),
        notes: clubForm.notes.trim(),
      });
      closeClubModal();
    });
  };

  const handleOpenNewExpense = (assignmentId = '') => {
    setExpenseError(null);
    setExpenseForm(makeEmptyExpenseForm(speciesProfile.name, assignmentId));
    setExpenseModalOpen(true);
  };

  const handleOpenEditExpense = (expense: JudgeExpense) => {
    setExpenseError(null);
    setExpenseForm(expenseToForm(expense));
    setExpenseModalOpen(true);
  };

  const handleSubmitExpense = async (e: FormEvent) => {
    e.preventDefault();
    if (!expenseForm.description.trim()) {
      setExpenseError('Expense description is required.');
      return;
    }
    const amountCents = parseDollarsToCents(expenseForm.amountDollars);
    if (amountCents <= 0) {
      setExpenseError('Enter a valid amount greater than zero.');
      return;
    }
    setExpenseError(null);
    await submitLock.runLocked(async () => {
      await onSaveJudgeExpense({
        ...(expenseForm.id ? { id: expenseForm.id } : {}),
        species: speciesProfile.name,
        ...(expenseForm.assignmentId ? { assignmentId: expenseForm.assignmentId } : {}),
        dateIso: expenseForm.dateIso || todayDateIso(),
        category: expenseForm.category,
        description: expenseForm.description.trim(),
        vendor: expenseForm.vendor.trim(),
        amountCents,
        reimbursable: expenseForm.reimbursable,
        reimbursed: expenseForm.reimbursable && expenseForm.reimbursed,
        reimbursedDateIso:
          expenseForm.reimbursable && expenseForm.reimbursed
            ? expenseForm.reimbursedDateIso || todayDateIso()
            : '',
        taxDeductible: expenseForm.taxDeductible,
        notes: expenseForm.notes.trim(),
      });
      closeExpenseModal();
    });
  };

  const handleQuickMarkExpenseReimbursed = (expense: JudgeExpense) => {
    void actionLock.runKeyLocked(`reimburse:${expense.id}`, async () => {
      await onSaveJudgeExpense({
        ...expense,
        reimbursable: true,
        reimbursed: !expense.reimbursed,
        reimbursedDateIso: !expense.reimbursed ? todayDateIso() : '',
      });
    });
  };

  const handleDownloadAssignmentsCsv = () => {
    const csv = exportJudgeAssignmentsCsv(
      filteredAssignments,
      judgeExpenses,
      mileageLogs,
      currencyCode
    );
    downloadTextFile(
      buildJudgeCsvFileName('assignments', speciesProfile.name),
      csv,
      'text/csv;charset=utf-8'
    );
  };

  const handleDownloadExpensesCsv = () => {
    const csv = exportJudgeExpensesCsv(filteredExpenses, judgeAssignments, currencyCode);
    downloadTextFile(
      buildJudgeCsvFileName('expenses', speciesProfile.name),
      csv,
      'text/csv;charset=utf-8'
    );
  };

  // Strictly optional activation gate when disabled and empty
  if (!isEnabled && !hasAnyJudgeRecords) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToHub}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-surface)] hover:bg-[var(--workspace-subtle)] text-xs font-medium inline-flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to {speciesProfile.name} Hub</span>
          </button>
        </div>

        <section className="max-w-2xl mx-auto bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[var(--workspace-sage-tint)] border border-[var(--workspace-sage)]/40 text-[var(--workspace-sage)] flex items-center justify-center shrink-0">
              <Gavel className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h1 id="page-title" className="font-display text-2xl font-semibold">
                The Judge&apos;s Notebook
              </h1>
              <p className="text-xs sm:text-sm text-[var(--workspace-muted)]">
                Optional workspace for licensed show judges officiating {speciesProfile.name} events.
                Keep your judging calendar, club contacts, bid pipeline, contracts, travel mileage,
                and judging expenses cleanly organized offline alongside your workspace records.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] space-y-1">
              <div className="font-semibold text-[var(--workspace-ink)]">Show Schedule &amp; Conflict Alerts</div>
              <p className="text-[var(--workspace-muted)]">
                Track inquiries, bids, and contracted weekends with automatic double-booking overlap checks.
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] space-y-1">
              <div className="font-semibold text-[var(--workspace-ink)]">Contracts &amp; Fee Ledger</div>
              <p className="text-[var(--workspace-muted)]">
                Store contract numbers, judging fees, per diem, lodging terms, and print/PDF agreements.
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] space-y-1">
              <div className="font-semibold text-[var(--workspace-ink)]">Travel Mileage &amp; Reimbursements</div>
              <p className="text-[var(--workspace-muted)]">
                Link assignments to Mileage Tax trips and separate reimbursable club expenses from tax deductions.
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] space-y-1">
              <div className="font-semibold text-[var(--workspace-ink)]">Host Club Directory</div>
              <p className="text-[var(--workspace-muted)]">
                Keep show secretary contacts, venue addresses, and sanctioning bodies ready for quick bids.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={actionLock.isKeyLocked('enable-notebook')}
              onClick={handleEnableNotebook}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)] text-xs font-semibold hover:opacity-95 disabled:opacity-60 inline-flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>Enable The Judge&apos;s Notebook</span>
            </button>
            <button
              type="button"
              onClick={onBackToHub}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[var(--workspace-border)] hover:bg-[var(--workspace-subtle)] text-xs font-medium"
            >
              Not Right Now
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <JudgeHeader
        {...{
          actionLock,
          activeTab,
          availableYears,
          currencyCode,
          dateConflicts,
          filteredAssignments,
          filteredExpenses,
          handleDownloadAssignmentsCsv,
          handleDownloadExpensesCsv,
          handleEnableNotebook,
          isEnabled,
          setActiveTab,
          setPrintSummaryOpen,
          setYearFilter,
          summary,
          yearFilter,
          judgeAssignments,
          judgeClubs,
          judgeExpenses,
          onBackToHub,
          speciesProfile,
        }}
      />

      <JudgeShowsTab
        {...{
          actionLock,
          activeTab,
          bidStatusFilter,
          confirmDeleteAssignmentId,
          contractStatusFilter,
          currencyCode,
          filteredAssignments: quickFilteredAssignments,
          handleOpenEditAssignment,
          handleOpenNewAssignment,
          handleOpenNewExpense,
          handleQuickAssignmentPatch,
          mileageLogById,
          onOpenEconomics,
          quickFilterCounts,
          quickFilterMode,
          searchQuery,
          setActiveTab,
          setBidStatusFilter,
          setConfirmDeleteAssignmentId,
          setContractStatusFilter,
          setPreviewContractAssignmentId,
          setQuickFilterMode,
          setSearchQuery,
          setTimeframeFilter,
          summary,
          timeframeFilter,
          getBidStatusToneClass,
          judgeExpenses,
          mileageLogs,
          onDeleteJudgeAssignment,
        }}
      />

      <JudgeContractsTab
        {...{
          activeTab,
          currencyCode,
          handleOpenEditAssignment,
          handleOpenNewAssignment,
          scopedAssignmentsForReport,
          setPreviewContractAssignmentId,
        }}
      />

      <JudgeExpensesTab
        {...{
          actionLock,
          activeTab,
          assignmentById,
          confirmDeleteExpenseId,
          currencyCode,
          expenseCategoryFilter,
          expenseSearch,
          filteredExpenses,
          handleOpenEditExpense,
          handleOpenNewExpense,
          handleQuickMarkExpenseReimbursed,
          setConfirmDeleteExpenseId,
          setExpenseCategoryFilter,
          setExpenseSearch,
          summary,
          mileageLogs,
          onDeleteJudgeExpense,
          onOpenEconomics,
        }}
      />

      <JudgeClubsTab
        {...{
          actionLock,
          activeTab,
          clubSearch,
          confirmDeleteClubId,
          filteredClubs,
          handleOpenEditClub,
          handleOpenNewAssignment,
          handleOpenNewClub,
          setActiveTab,
          setClubSearch,
          setConfirmDeleteClubId,
          judgeAssignments,
          onDeleteJudgeClub,
        }}
      />

      <JudgeAssignmentModal
        {...{
          assignmentDialogRef,
          assignmentError,
          assignmentForm,
          assignmentModalOpen,
          baseId,
          closeAssignmentModal,
          clubById,
          currencyCode,
          handleSubmitAssignment,
          setAssignmentForm,
          submitLock,
          judgeClubs,
          mileageLogs,
        }}
      />

      <JudgeClubModal
        {...{
          baseId,
          closeClubModal,
          clubDialogRef,
          clubError,
          clubForm,
          clubModalOpen,
          handleSubmitClub,
          setClubForm,
          submitLock,
        }}
      />

      <JudgeExpenseModal
        {...{
          baseId,
          closeExpenseModal,
          currencyCode,
          expenseDialogRef,
          expenseError,
          expenseForm,
          expenseModalOpen,
          handleSubmitExpense,
          setExpenseForm,
          submitLock,
          judgeAssignments,
        }}
      />

      <JudgePrintPreviews
        {...{
          annualSummaryHtml,
          contractHtml,
          previewContractAssignment,
          printSummaryOpen,
          setPreviewContractAssignmentId,
          setPrintSummaryOpen,
          summary,
          speciesProfile,
        }}
      />
    </div>
  );
}
