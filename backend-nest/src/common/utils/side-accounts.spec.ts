import { describe, expect, it, mock } from 'bun:test';
import type { SideAccount } from 'pulpe-shared';
import { BusinessException } from '@common/exceptions/business.exception';
import {
  assertAccountChoice,
  assertFollowable,
  type FollowableAccount,
} from './side-accounts';

const account = (
  id: string,
  overrides: Partial<SideAccount> = {},
): SideAccount => ({
  id,
  direction: 'own',
  archivedAt: null,
  separatedFromBudget: false,
  ...overrides,
});

const accounts = [
  account('courant'),
  account('chantier', { separatedFromBudget: true }),
  account('ancien', { archivedAt: '2026-10-01T00:00:00Z' }),
];

const check = (requested: string | null | undefined, stored: string | null) =>
  assertAccountChoice(async () => accounts, requested, stored, {});

describe('assertAccountChoice', () => {
  it('accepts a budget account and a separated account', async () => {
    await check('courant', null);
    await check('chantier', null);
  });

  it('refuses an archived account being set', async () => {
    const error = await check('ancien', null).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BusinessException);
    expect((error as BusinessException).code).toBe(
      'ERR_BUSINESS_RULE_VIOLATION',
    );
    expect((error as BusinessException).getStatus()).toBe(400);
  });

  it('keeps an archived account that is already stored', async () => {
    await check('ancien', 'ancien');
  });

  it('refuses an archived account when another one was stored', async () => {
    await expect(check('ancien', 'courant')).rejects.toBeInstanceOf(
      BusinessException,
    );
  });

  it('accepts null and undefined without reading any account', async () => {
    const load = mock(async () => accounts);
    await assertAccountChoice(load, null, 'ancien', {});
    await assertAccountChoice(load, undefined, 'ancien', {});
    expect(load).not.toHaveBeenCalled();
  });

  it('refuses an account the caller does not own', async () => {
    await expect(check('inconnu', null)).rejects.toBeInstanceOf(
      BusinessException,
    );
  });
});

describe('assertFollowable (PUL-391 CA1)', () => {
  const comptePro: FollowableAccount = {
    direction: 'own',
    archivedAt: null,
    separatedFromBudget: false,
    currency: 'CHF',
    inPulpe: true,
  };
  const chantier: FollowableAccount = {
    ...comptePro,
    separatedFromBudget: true,
    inPulpe: false,
  };
  const follow =
    (
      stored: FollowableAccount,
      patch: Parameters<typeof assertFollowable>[1],
    ) =>
    () =>
      assertFollowable(stored, patch, {});

  it('refuses to follow a separated account', () => {
    expect(follow(chantier, { inPulpe: true })).toThrow(
      expect.objectContaining({ code: 'ERR_BUSINESS_RULE_VIOLATION' }),
    );
  });

  it('follows a budget account, in any currency', () => {
    expect(
      follow(
        { ...comptePro, inPulpe: false, currency: 'EUR' },
        { inPulpe: true },
      ),
    ).not.toThrow();
    expect(
      follow(
        { ...comptePro, inPulpe: false, direction: 'owe' },
        { inPulpe: true },
      ),
    ).not.toThrow();
  });

  it('follows a separated account put back in the budget by the same patch', () => {
    expect(
      follow(chantier, { separatedFromBudget: false, inPulpe: true }),
    ).not.toThrow();
  });

  it('refuses to keep following an account the same patch separates or archives', () => {
    expect(
      follow(comptePro, { separatedFromBudget: true, inPulpe: true }),
    ).toThrow(BusinessException);
    expect(follow(comptePro, { archived: true, inPulpe: true })).toThrow(
      BusinessException,
    );
  });

  it('never checks a patch that does not follow, nor the stored following', () => {
    expect(follow(chantier, {})).not.toThrow();
    expect(follow(chantier, { inPulpe: false })).not.toThrow();
    expect(follow(comptePro, { separatedFromBudget: true })).not.toThrow();
    expect(
      follow({ ...chantier, inPulpe: true }, { inPulpe: true }),
    ).not.toThrow();
  });
});
