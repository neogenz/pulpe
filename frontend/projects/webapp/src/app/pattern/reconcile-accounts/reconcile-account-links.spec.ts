import { describe, expect, it } from 'vitest';
import {
  isEmptyPlan,
  planAccountLinks,
  type AccountLinkRow,
} from './reconcile-account-links';

const BCGE = 'bcge';
const REVOLUT = 'revolut';

const asset = (id: string): AccountLinkRow => ({
  account: { kind: 'asset', id },
});
const free: AccountLinkRow = { account: { kind: 'free' } };

describe('planAccountLinks', () => {
  it('should write no balance for a followed account', () => {
    const plan = planAccountLinks([asset(BCGE)], [BCGE]);

    expect(plan).toEqual({ links: [], unlinks: [] });
    expect(plan).not.toHaveProperty('snapshots');
  });

  it('should link an account picked for the first time', () => {
    const plan = planAccountLinks([asset(BCGE), asset(REVOLUT)], [BCGE]);

    expect(plan.links).toEqual([REVOLUT]);
    expect(plan.unlinks).toEqual([]);
  });

  it('should unlink exactly once a followed account whose row is gone', () => {
    expect(planAccountLinks([free], [BCGE]).unlinks).toEqual([BCGE]);
  });

  it('should keep following an account left without a balance', () => {
    expect(isEmptyPlan(planAccountLinks([asset(BCGE)], [BCGE]))).toBe(true);
  });

  it('should write nothing for a free row', () => {
    expect(isEmptyPlan(planAccountLinks([free], []))).toBe(true);
  });

  it('should link an account held by two rows once', () => {
    expect(planAccountLinks([asset(BCGE), asset(BCGE)], []).links).toEqual([
      BCGE,
    ]);
  });
});
