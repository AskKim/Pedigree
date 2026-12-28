/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: the shared shapes and the small field helpers the Client CRM panels need.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Props, tab/filter unions, the three editor drafts, the cents parsers and the one shared
 * `CrmBindings` surface that `ClientCrmScreen` builds once and every panel `Pick`s from.
 *
 * `CrmBindings` is deliberately the screen's whole surface: a panel's `Pick<…>` list is its
 * honest input list, so keep it exact when markup moves between the screen and a panel.
 */

import type { Dispatch, FormEvent, RefObject, SetStateAction } from 'react';
import type { CrmFollowUpReminder, WaitlistMatchCandidate } from '../../domain/clientCrm';
import { evaluateCrmFollowUpReminders } from '../../domain/clientCrm';
import type {
  AnimalReservation,
  ClientContact,
  ClientKind,
  PreferredContactMethod,
  ReservationStatus,
  WaitlistEntry,
  WaitlistIntent,
  WaitlistStatus,
  WorkspaceSettings,
} from '../../domain/models';
import type { ActiveSpeciesData } from '../../hooks/workspaceStore/storeFacades';

import type { useAsyncKeyedLock, useAsyncSubmitLock } from '@utils/useAsyncSubmitLock';
import type { evaluateAnimalActiveWithdrawal } from '../../domain/alerts';
import { formatCentsToInput } from '../economics/ledgerDrafts';

export interface ClientCrmScreenProps {
  activeData: ActiveSpeciesData;
  settings: WorkspaceSettings;
  onBackToHub: () => void;
  onOpenAnimal: (animalId: string) => void;
  onOpenReports: () => void;
  onSaveClient: (
    draft: Omit<ClientContact, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<string | null>;
  onDeleteClient: (id: string) => Promise<void> | void;
  onSaveWaitlistEntry: (
    draft: Omit<WaitlistEntry, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<string | null>;
  onDeleteWaitlistEntry: (id: string) => Promise<void> | void;
  onSaveReservation: (
    draft: Omit<AnimalReservation, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<string | null>;
  onDeleteReservation: (id: string) => Promise<void> | void;
  onCompleteReservationSale: (params: {
    reservationId: string;
    completedDateIso?: string;
    markAnimalSold?: boolean;
    recordLedgerIncome?: boolean;
  }) => Promise<boolean>;
  onCreateReminderTask: (speciesName: string, reminder: CrmFollowUpReminder) => Promise<boolean>;
}

export type CrmTab = 'reservations' | 'waitlist' | 'clients' | 'source_breeders';
export type ReservationFilter =
  | 'all'
  | 'active'
  | 'pending_deposit'
  | 'paid_ready'
  | 'completed'
  | 'cancelled';
export type WaitlistFilter = 'all' | 'active_matched' | 'deposited' | 'fulfilled' | 'paused_cancelled';

export interface ClientFormDraft {
  id?: string;
  fullName: string;
  ranchOrHerdName: string;
  email: string;
  phone: string;
  preferredContact: PreferredContactMethod;
  clientKind: ClientKind;
  cityState: string;
  shippingAddress: string;
  tagsText: string;
  notes: string;
}

export interface WaitlistFormDraft {
  id?: string;
  clientId: string;
  clientName: string;
  priorityRank: string;
  status: WaitlistStatus;
  intent: WaitlistIntent;
  desiredBreed: string;
  desiredVariety: string;
  preferredSex: 'Any' | 'Male' | 'Female';
  preferredBreedingId: string;
  requestedByDateIso: string;
  inquiryDateIso: string;
  followUpDateIso: string;
  lastContactedDateIso: string;
  maxBudget: string;
  notes: string;
}

export interface ReservationFormDraft {
  id?: string;
  agreementNumber: string;
  clientId: string;
  clientName: string;
  waitlistEntryId: string;
  animalId: string;
  breedingId: string;
  pickOrder: string;
  itemLabel: string;
  status: ReservationStatus;
  reservedDateIso: string;
  holdExpiresDateIso: string;
  totalPrice: string;
  depositRequired: string;
  depositPaid: string;
  depositDueDateIso: string;
  depositPaidDateIso: string;
  pickupScheduledDateIso: string;
  balanceReminderDateIso: string;
  paymentMethod: string;
  termsSummary: string;
  healthGuaranteeNotes: string;
  notes: string;
}

export function centsToInputString(cents: number | undefined): string {
  return formatCentsToInput(cents);
}

export function parseInputToCents(raw: string): number {
  const clean = raw.replace(/[^0-9.-]/g, '').trim();
  if (!clean) return 0;
  const num = Number(clean);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export function buildEmptyClientDraft(): ClientFormDraft {
  return {
    fullName: '',
    ranchOrHerdName: '',
    email: '',
    phone: '',
    preferredContact: 'sms',
    clientKind: 'pet_buyer',
    cityState: '',
    shippingAddress: '',
    tagsText: '',
    notes: '',
  };
}

/** Every value, lock and handler `ClientCrmScreen` owns, built once and sliced by each panel. */
export interface CrmBindings {
  activeData: ActiveSpeciesData;
  settings: WorkspaceSettings;
  onBackToHub: ClientCrmScreenProps['onBackToHub'];
  onOpenAnimal: ClientCrmScreenProps['onOpenAnimal'];
  onOpenReports: ClientCrmScreenProps['onOpenReports'];
  onSaveClient: ClientCrmScreenProps['onSaveClient'];
  onDeleteClient: ClientCrmScreenProps['onDeleteClient'];
  onSaveWaitlistEntry: ClientCrmScreenProps['onSaveWaitlistEntry'];
  onDeleteWaitlistEntry: ClientCrmScreenProps['onDeleteWaitlistEntry'];
  onSaveReservation: ClientCrmScreenProps['onSaveReservation'];
  onDeleteReservation: ClientCrmScreenProps['onDeleteReservation'];
  onCompleteReservationSale: ClientCrmScreenProps['onCompleteReservationSale'];
  onCreateReminderTask: ClientCrmScreenProps['onCreateReminderTask'];
  speciesName: string;
  speciesProfile: ActiveSpeciesData['speciesProfile'];
  currencyCode: string;
  todayIso: string;
  animals: ActiveSpeciesData['animals'];
  breedings: ActiveSpeciesData['breedings'];
  herdById: ActiveSpeciesData['herdById'];
  clientContacts: ActiveSpeciesData['clientContacts'];
  waitlistEntries: ActiveSpeciesData['waitlistEntries'];
  animalReservations: ActiveSpeciesData['animalReservations'];
  clientById: Map<string, ClientContact>;
  crmSummary: ReturnType<typeof evaluateCrmFollowUpReminders>;
  availableAnimals: ActiveSpeciesData['animals'];
  activeBreedings: ActiveSpeciesData['breedings'];
  filteredReservations: AnimalReservation[];
  filteredWaitlist: WaitlistEntry[];
  filteredClients: ClientContact[];
  reservationFilterActive: boolean;
  waitlistFilterActive: boolean;
  clientKindFilterActive: boolean;
  activeTab: CrmTab;
  setActiveTab: Dispatch<SetStateAction<CrmTab>>;
  searchQuery: string;
  setSearchQuery: Dispatch<SetStateAction<string>>;
  reservationFilter: ReservationFilter;
  setReservationFilter: Dispatch<SetStateAction<ReservationFilter>>;
  waitlistFilter: WaitlistFilter;
  setWaitlistFilter: Dispatch<SetStateAction<WaitlistFilter>>;
  clientKindFilter: 'all' | ClientKind;
  setClientKindFilter: Dispatch<SetStateAction<'all' | ClientKind>>;
  expandedMatchWaitlistId: string | null;
  setExpandedMatchWaitlistId: Dispatch<SetStateAction<string | null>>;
  pendingDeleteKey: string | null;
  setPendingDeleteKey: Dispatch<SetStateAction<string | null>>;
  clientDraft: ClientFormDraft | null;
  setClientDraft: Dispatch<SetStateAction<ClientFormDraft | null>>;
  waitlistDraft: WaitlistFormDraft | null;
  setWaitlistDraft: Dispatch<SetStateAction<WaitlistFormDraft | null>>;
  reservationDraft: ReservationFormDraft | null;
  setReservationDraft: Dispatch<SetStateAction<ReservationFormDraft | null>>;
  paymentModalRes: AnimalReservation | null;
  setPaymentModalRes: Dispatch<SetStateAction<AnimalReservation | null>>;
  paymentAmountInput: string;
  setPaymentAmountInput: Dispatch<SetStateAction<string>>;
  paymentDateInput: string;
  setPaymentDateInput: Dispatch<SetStateAction<string>>;
  paymentMethodInput: string;
  setPaymentMethodInput: Dispatch<SetStateAction<string>>;
  completeSaleRes: AnimalReservation | null;
  setCompleteSaleRes: Dispatch<SetStateAction<AnimalReservation | null>>;
  completeSaleDate: string;
  setCompleteSaleDate: Dispatch<SetStateAction<string>>;
  completeMarkAnimalSold: boolean;
  setCompleteMarkAnimalSold: Dispatch<SetStateAction<boolean>>;
  completeRecordLedger: boolean;
  setCompleteRecordLedger: Dispatch<SetStateAction<boolean>>;
  printAgreementRes: AnimalReservation | null;
  setPrintAgreementRes: Dispatch<SetStateAction<AnimalReservation | null>>;
  printAgreementHtml: string;
  completeSaleWithdrawal: ReturnType<typeof evaluateAnimalActiveWithdrawal> | null;
  clientSubmitLock: ReturnType<typeof useAsyncSubmitLock>;
  waitlistSubmitLock: ReturnType<typeof useAsyncSubmitLock>;
  reservationSubmitLock: ReturnType<typeof useAsyncSubmitLock>;
  paymentSubmitLock: ReturnType<typeof useAsyncSubmitLock>;
  completeSaleSubmitLock: ReturnType<typeof useAsyncSubmitLock>;
  reminderActionLock: ReturnType<typeof useAsyncKeyedLock>;
  quickActionLock: ReturnType<typeof useAsyncKeyedLock>;
  clientDialogRef: RefObject<HTMLDivElement | null>;
  waitlistDialogRef: RefObject<HTMLDivElement | null>;
  reservationDialogRef: RefObject<HTMLDivElement | null>;
  paymentDialogRef: RefObject<HTMLDivElement | null>;
  completeSaleDialogRef: RefObject<HTMLDivElement | null>;
  openNewClientModal: () => void;
  openEditClientModal: (client: ClientContact) => void;
  openNewWaitlistModal: (prefillClient?: ClientContact) => void;
  openEditWaitlistModal: (entry: WaitlistEntry) => void;
  openNewReservationModal: (opts?: {
    client?: ClientContact;
    waitlistEntry?: WaitlistEntry;
    matchCandidate?: WaitlistMatchCandidate;
  }) => void;
  openEditReservationModal: (reservation: AnimalReservation) => void;
  handleSaveClientForm: (event: FormEvent) => Promise<void>;
  handleSaveWaitlistForm: (event: FormEvent) => Promise<void>;
  handleSaveReservationForm: (event: FormEvent) => Promise<void>;
  openRecordPaymentModal: (reservation: AnimalReservation) => void;
  handleRecordPaymentSubmit: (event: FormEvent) => Promise<void>;
  openCompleteSaleModal: (reservation: AnimalReservation) => void;
  handleCompleteSaleSubmit: (event: FormEvent) => Promise<void>;
  handleDeleteWithConfirm: (key: string, onConfirm: () => Promise<void> | void) => void;
  downloadCrmCsv: () => void;
}
