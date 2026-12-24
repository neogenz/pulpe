import { getLoggerToken } from 'nestjs-pino';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import { Test, type TestingModule } from '@nestjs/testing';
import { createMockAuthenticatedUser } from '@/test/test-mocks';
import { SupabaseUserRepository } from '../infrastructure/persistence/supabase-user.repository';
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

describe('UpdateUserSettingsUseCase', () => {
  let useCase: UpdateUserSettingsUseCase;
  let mockRepo: {
    updateSettings: ReturnType<typeof mock>;
    findSideAccounts: ReturnType<typeof mock>;
  };
  let mockLogger: {
    info: ReturnType<typeof mock>;
    warn: ReturnType<typeof mock>;
  };

  beforeEach(async () => {
    mockRepo = {
      updateSettings: mock(async () => ({})),
      findSideAccounts: mock(async () => [
        sideAccount('courant', false, null),
        sideAccount('chantier', true, null),
        sideAccount('ancien', true, '2026-01-01'),
      ]),
    };
    mockLogger = { info: mock(() => {}), warn: mock(() => {}) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UpdateUserSettingsUseCase,
        { provide: SupabaseUserRepository, useValue: mockRepo },
        {
          provide: getLoggerToken(UpdateUserSettingsUseCase.name),
          useValue: mockLogger,
        },
      ],
    }).compile();

    useCase = module.get(UpdateUserSettingsUseCase);
  });

  it('forwards (userId, patch) to the repository and logs success', async () => {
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
    await expect(
      useCase.execute(
        { defaultAccountId: 'chantier' },
        createMockAuthenticatedUser(),
      ),
    ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
    expect(mockRepo.updateSettings).not.toHaveBeenCalled();
  });

  it.each(['courant', 'ancien', 'inconnu', null])(
    'leaves default account %p to the repository',
    async (defaultAccountId) => {
      await useCase.execute(
        { defaultAccountId },
        createMockAuthenticatedUser(),
      );

      expect(mockRepo.updateSettings).toHaveBeenCalledTimes(1);
    },
  );
});
