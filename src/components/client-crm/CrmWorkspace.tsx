/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: the tab bar, search box and per-tab filters that frame the three CRM workspaces.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * Workspace chrome (tabs, CSV export, search, filters) and the tab panels it frames.
 *
 * Split out of `src/components/ClientCrmScreen.tsx`; the screen keeps every hook, handler,
 * lock and dialog ref and passes a `Pick<CrmBindings, …>` slice in. Move markup between the
 * panels and the screen freely, but keep the pick list honest — it is the module's inputs.
 */

import type { CrmBindings } from './crmTypes';
import { ClientsTab } from './ClientsTab';
import { ReservationsTab } from './ReservationsTab';
import { SourceBreedersPanel } from './SourceBreedersPanel';
import { WaitlistTab } from './WaitlistTab';
import { CLIENT_KINDS, ClientKind } from '../../domain/models';
import { Download, Search } from 'lucide-react';
import type { ReservationFilter, WaitlistFilter } from './crmTypes';

export function CrmWorkspace({ bindings }: { bindings: CrmBindings }) {
  const { activeTab, animalReservations, clientContacts, clientKindFilter, downloadCrmCsv, reservationFilter, searchQuery, setActiveTab, setClientKindFilter, setPendingDeleteKey, setReservationFilter, setSearchQuery, setWaitlistFilter, waitlistEntries, waitlistFilter } = bindings;
  return (
    <>
        <div className="bg-[var(--workspace-surface)] border border-[var(--workspace-border)] rounded-2xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--workspace-border)] pb-3">
            <div role="tablist" aria-label="CRM Workspace Tabs" className="flex flex-wrap gap-2">
              {(
                [
                  {
                    id: 'reservations',
                    label: `Reservations & Deposits (${animalReservations.length})`,
                  },
                  {
                    id: 'waitlist',
                    label: `Buyer Waitlist (${waitlistEntries.length})`,
                  },
                  {
                    id: 'clients',
                    label: `Client Directory (${clientContacts.length})`,
                  },
                  {
                    id: 'source_breeders',
                    label: 'Source Breeders',
                  },
                ] as const
              ).map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    onClick={() => {
                      setActiveTab(tab.id);
                      setPendingDeleteKey(null);
                    }}
                    className={`min-h-11 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                      selected
                        ? 'bg-[var(--workspace-sage)] text-[var(--workspace-on-sage)]'
                        : 'border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {activeTab !== 'source_breeders' && (
              <button
                type="button"
                onClick={downloadCrmCsv}
                className="min-h-11 px-3 py-1.5 rounded-xl border border-[var(--workspace-border)] bg-[var(--workspace-canvas)] hover:bg-[var(--workspace-subtle)] text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-[var(--workspace-sage)]" aria-hidden="true" />
                Export {activeTab === 'clients' ? 'Clients' : activeTab === 'waitlist' ? 'Waitlist' : 'Reservations'} (.CSV)
              </button>
            )}
          </div>

          {/* Search & Tab Filter Controls */}
          {activeTab !== 'source_breeders' && (
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-0 sm:min-w-[200px]">
                <Search
                  className="w-4 h-4 text-[var(--workspace-muted)] absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={`Search ${activeTab} by buyer, animal, breed, or notes...`}
                  aria-label="Search CRM records"
                  className="w-full min-h-11 pl-9 pr-3 py-1.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs"
                />
              </div>

              {activeTab === 'reservations' && (
                <select
                  aria-label="Filter reservations by status"
                  value={reservationFilter}
                  onChange={(e) => setReservationFilter(e.target.value as ReservationFilter)}
                  className="min-h-11 px-3 py-1.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs font-medium"
                >
                  <option value="all">All Reservations</option>
                  <option value="active">Active Holds &amp; Deposits</option>
                  <option value="pending_deposit">Pending Deposit / Hold</option>
                  <option value="paid_ready">Deposited / Paid / Ready</option>
                  <option value="completed">Picked Up / Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              )}

              {activeTab === 'waitlist' && (
                <select
                  aria-label="Filter waitlist by status"
                  value={waitlistFilter}
                  onChange={(e) => setWaitlistFilter(e.target.value as WaitlistFilter)}
                  className="min-h-11 px-3 py-1.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs font-medium"
                >
                  <option value="all">All Waitlist Entries</option>
                  <option value="active_matched">Active &amp; Matched</option>
                  <option value="deposited">Deposited</option>
                  <option value="fulfilled">Fulfilled</option>
                  <option value="paused_cancelled">Paused / Cancelled</option>
                </select>
              )}

              {activeTab === 'clients' && (
                <select
                  aria-label="Filter clients by type"
                  value={clientKindFilter}
                  onChange={(e) => setClientKindFilter(e.target.value as 'all' | ClientKind)}
                  className="min-h-11 px-3 py-1.5 rounded-xl bg-[var(--workspace-canvas)] border border-[var(--workspace-border)] text-xs font-medium"
                >
                  <option value="all">All Client Types</option>
                  {CLIENT_KINDS.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <ReservationsTab bindings={bindings} />
          <WaitlistTab bindings={bindings} />
          <ClientsTab bindings={bindings} />
          <SourceBreedersPanel bindings={bindings} />
        </div>
    </>
  );
}
