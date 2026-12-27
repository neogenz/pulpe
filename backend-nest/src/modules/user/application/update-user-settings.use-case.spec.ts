import { describe, it, expect, mock } from 'bun:test';
import {
  createMockAuthenticatedUser,
  createMockPinoLogger,
} from '@/test/test-mocks';
import type { SupabaseUserRepository } from '../infrastructure/persistence/supabase-user.repository';
import { UpdateUserSettingsUseCase } from './update-user-settings.use-case';

const sideAccount = (
  id: string,
  separated: boolean,
  archivedAt: string | null,
) => ({
  id,
  name: id,
  direction: 'own' as const,
  archivedAt,
  separatedFromBudget: separated,
  currency: 'CHF' as const,
});

function build() {
  const mockRepo = {
    updateSettings: mock(async () => ({})),
    findSideAccounts: mock(async () => [
      sideAccount('courant', false, null),
      sideAccount('chantier', true, null),
      sideAccount('ancien', true, '2026-01-01'),
    ]),
  };
  const mockLogger = createMockPinoLogger();
  const useCase = new UpdateUserSettingsUseCase(
    mockRepo as unknown as SupabaseUserRepository,
    mockLogger,
  );
  return { mockRepo, mockLogger, useCase };
}

describe('UpdateUserSettingsUseCase', () => {
  it('forwards (userId, patch) to the repository and logs success', async () => {
    const { mockRepo, mockLogger, useCase } = build();

    const settings = {
      payDayOfMonth: 28,
      currency: 'EUR' as const,
      showCurrencySelector: false,
      locale: 'fr' as const,
      defaultAccountId: null,
    };
    mockRepo.updateSettings = mock(async () => settings);

    const user = createMockAuthenticatedUser();
    const result = await useCase.execute({ payDayOfMonth: 28 }, user);

    expect(result).toEqual(settings);
    expect(mockRepo.updateSettings).toHaveBeenCalledWith(user.id, {
      payDayOfMonth: 28,
    });
    expect(mockLogger.info).toHaveBeenCalled();
  });

  it('passes the locale through untouched', async () => {
    const { mockRepo, useCase } = build();

    const settings = {
      payDayOfMonth: null,
      currency: 'CHF' as const,
      showCurrencySelector: false,
      locale: 'de' as const,
      defaultAccountId: null,
    };
    mockRepo.updateSettings = mock(async () => settings);

    const user = createMockAuthenticatedUser();
    const result = await useCase.execute({ locale: 'de' }, user);

    expect(result.locale).toBe('de');
    expect(mockRepo.updateSettings).toHaveBeenCalledWith(user.id, {
      locale: 'de',
    });
  });

  // CA5: a separated account is refused, whatever the app that sends it.
  it('refuses a separated default account with a 400 and writes nothing', async () => {
    const { mockRepo, useCase } = build();

    await expect(
      useCase.execute(
        { defaultAccountId: 'chantier' },
        createMockAuthenticatedUser(),
      ),
    ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
    expect(mockRepo.updateSettings).not.toHaveBeenCalled();
  });

  it.each(['ancien', 'inconnu'])(
    'refuses the archived or unknown default account %p with a 404 and writes nothing',
    async (defaultAccountId) => {
      const { mockRepo, useCase } = build();

      await expect(
        useCase.execute(
          { defaultAccountId, payDayOfMonth: 5 },
          createMockAuthenticatedUser(),
        ),
      ).rejects.toMatchObject({
        code: 'ERR_ASSET_NOT_FOUND',
        details: { id: defaultAccountId },
        loggingContext: { operation: 'user.updateDefaultAccount' },
      });
      expect(mockRepo.updateSettings).not.toHaveBeenCalled();
    },
  );

  it.each(['courant', null])(
    'leaves default account %p to the repository',
    async (defaultAccountId) => {
      const { mockRepo, useCase } = build();

      await useCase.execute(
        { defaultAccountId },
        createMockAuthenticatedUser(),
      );

      expect(mockRepo.updateSettings).toHaveBeenCalledTimes(1);
    },
  );
});
