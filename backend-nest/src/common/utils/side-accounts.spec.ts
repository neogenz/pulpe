import { describe, expect, it, mock } from 'bun:test';
import type { SideAccount } from 'pulpe-shared';
import { BusinessException } from '@common/exceptions/business.exception';
import { assertAccountChoice } from './side-accounts';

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
