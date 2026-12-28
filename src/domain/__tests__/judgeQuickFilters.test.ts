import { describe, expect, it } from 'vitest';
import type { JudgeAssignment } from '../models';
import {
  countJudgeQuickFilters,
  filterJudgeAssignments,
  matchesJudgeQuickFilter,
  summarizeJudgeNotebook,
} from '../judgeNotebook';

function makeAssignment(overrides: Partial<JudgeAssignment> & { id: string }): JudgeAssignment {
  return {
    species: 'Rabbit',
    showName: 'Spring Classic',
    clubName: 'County Club',
    sanctioningBody: 'ARBA',
    location: 'Fairgrounds',
    showDateIso: '2026-05-01',
    endDateIso: '2026-05-01',
    assignmentRole: 'All Breed',
    breedsAssigned: 'All',
    bidStatus: 'Contracted',
    contractStatus: 'Sent to Club',
    contractNumber: '',
    contractSignedDateIso: '',
    judgingFeeCents: 15000,
    perDiemCents: 5000,
    feePaid: false,
    feePaidDateIso: '',
    hotelProvided: true,
    estimatedMiles: 100,
    mileageRateCentsPerMile: 67,
    linkedMileageLogId: '',
    notes: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } as JudgeAssignment;
}

describe('judgeNotebook quick filters', () => {
  it('excludes Declined and Cancelled assignments from unpaid-fee and pending-contract', () => {
    const declined = makeAssignment({ id: 'd1', bidStatus: 'Declined', contractStatus: 'Not Sent' });
    const cancelled = makeAssignment({ id: 'c1', bidStatus: 'Cancelled', contractStatus: 'Draft' });

    expect(matchesJudgeQuickFilter(declined, 'unpaid-fee')).toBe(false);
    expect(matchesJudgeQuickFilter(declined, 'pending-contract')).toBe(false);
    expect(matchesJudgeQuickFilter(cancelled, 'unpaid-fee')).toBe(false);
    expect(matchesJudgeQuickFilter(cancelled, 'pending-contract')).toBe(false);
  });

  it('uses exact JudgeContractStatus literals for pending-contract', () => {
    expect(matchesJudgeQuickFilter(makeAssignment({ id: '1', contractStatus: 'Not Sent' }), 'pending-contract')).toBe(true);
    expect(matchesJudgeQuickFilter(makeAssignment({ id: '2', contractStatus: 'Draft' }), 'pending-contract')).toBe(true);
    expect(matchesJudgeQuickFilter(makeAssignment({ id: '3', contractStatus: 'Sent to Club' }), 'pending-contract')).toBe(true);
    expect(matchesJudgeQuickFilter(makeAssignment({ id: '4', contractStatus: 'Signed by Both' }), 'pending-contract')).toBe(false);
    expect(matchesJudgeQuickFilter(makeAssignment({ id: '5', contractStatus: 'Completed' }), 'pending-contract')).toBe(false);
    expect(matchesJudgeQuickFilter(makeAssignment({ id: '6', contractStatus: 'Void' }), 'pending-contract')).toBe(false);
  });

  it('excludes paid, zero-fee, negative, and NaN assignments from unpaid-fee', () => {
    const list = [
      makeAssignment({ id: 'paid', feePaid: true }),
      makeAssignment({ id: 'zero', judgingFeeCents: 0, perDiemCents: 0 }),
      makeAssignment({ id: 'nan', judgingFeeCents: Number.NaN, perDiemCents: Number.NaN }),
      makeAssignment({ id: 'neg', judgingFeeCents: -100, perDiemCents: 0 }),
      makeAssignment({ id: 'due', judgingFeeCents: 10000, perDiemCents: 0, contractStatus: 'Signed by Both' }),
    ];

    expect(countJudgeQuickFilters(list)).toEqual({
      all: 5,
      pendingContract: 4,
      unpaidFee: 1,
    });
    expect(filterJudgeAssignments(list, { timeframe: 'unpaid' }).map((a) => a.id)).toEqual(['due']);
  });

  it('produces clean zero summary for empty assignment list', () => {
    const summary = summarizeJudgeNotebook([], [], [], [], '2026-05-01', 'all');
    expect(summary.grossFeesCents).toBe(0);
    expect(summary.unpaidFeesCents).toBe(0);
    expect(summary.totalExpensesCents).toBe(0);
    expect(summary.netJudgingEarningsCents).toBe(0);
  });

  it('does not let NaN fee or expense cents poison yearly summary totals', () => {
    const valid = makeAssignment({ id: 'ok', judgingFeeCents: 15000, perDiemCents: 5000, feePaid: false });
    const bad = makeAssignment({ id: 'bad', judgingFeeCents: Number.NaN, perDiemCents: -50, feePaid: false });
    const summary = summarizeJudgeNotebook([valid, bad], [], [], [], '2026-05-01', 'all');
    expect(summary.grossFeesCents).toBe(20000);
    expect(summary.unpaidFeesCents).toBe(20000);
    expect(summary.netJudgingEarningsCents).toBe(20000);
  });
});
