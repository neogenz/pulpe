import { getLoggerToken } from 'nestjs-pino';
import { describe, it, expect, beforeEach, jest } from 'bun:test';
import { Test } from '@nestjs/testing';
import { Buffer } from 'node:buffer';
import { UpdateTemplateLineUseCase } from './update-template-line.use-case';
import { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import { CurrencyService } from '@modules/currency/currency.service';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { TemplateLine } from '../domain/budget-template.entity';

const mockUser: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('key'),
};

const templateLine: TemplateLine = {
  id: 'line-1',
  templateId: 'template-1',
  savingsGoalId: null,
  assetId: null,
  accountId: null,
  tagIds: [],
  name: 'Salaire',
  amount: 5000,
  originalAmount: null,
  originalCurrency: null,
  targetCurrency: null,
  exchangeRate: null,
  kind: 'income',
  recurrence: 'fixed',
  description: '',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

describe('UpdateTemplateLineUseCase', () => {
  let useCase: UpdateTemplateLineUseCase;
  let mockRepo: {
    validateLineAccess: ReturnType<typeof jest.fn>;
    updateLine: ReturnType<typeof jest.fn>;
    findSideAccounts: ReturnType<typeof jest.fn>;
  };
  let mockCurrency: { overrideExchangeRate: ReturnType<typeof jest.fn> };

  beforeEach(async () => {
    mockRepo = {
      validateLineAccess: jest.fn().mockResolvedValue(templateLine),
      updateLine: jest.fn().mockResolvedValue(templateLine),
      findSideAccounts: jest.fn().mockResolvedValue([
        {
          id: '8a0f6c80-1234-4e5f-89ab-444444444444',
          direction: 'owe',
          archivedAt: null,
          separatedFromBudget: false,
        },
        {
          id: '8a0f6c80-1234-4e5f-89ab-555555555555',
          direction: 'own',
          archivedAt: null,
          separatedFromBudget: false,
        },
        {
          id: '8a0f6c80-1234-4e5f-89ab-777777777777',
          direction: 'own',
          archivedAt: null,
          separatedFromBudget: true,
        },
        {
          id: '8a0f6c80-1234-4e5f-89ab-888888888888',
          direction: 'own',
          archivedAt: '2026-10-01T00:00:00.000Z',
          separatedFromBudget: false,
        },
      ]),
    };
    mockCurrency = {
      overrideExchangeRate: jest.fn().mockImplementation((dto) => dto),
    };

    const module = await Test.createTestingModule({
      providers: [
        UpdateTemplateLineUseCase,
        { provide: SupabaseBudgetTemplateRepository, useValue: mockRepo },
        { provide: CurrencyService, useValue: mockCurrency },
        {
          provide: getLoggerToken(UpdateTemplateLineUseCase.name),
          useValue: {
            info: () => {},
            debug: () => {},
            warn: () => {},
            trace: () => {},
          },
        },
      ],
    }).compile();

    useCase = module.get(UpdateTemplateLineUseCase);
  });

  it('uses the current kind to reject link-only patches on non-saving lines', async () => {
    await useCase.execute(
      templateLine.id,
      { savingsGoalId: '8a0f6c80-1234-4e5f-89ab-333333333333' },
      mockUser,
    );

    expect(mockRepo.updateLine).toHaveBeenCalledWith(
      templateLine.id,
      expect.objectContaining({ savingsGoalId: null }),
    );
  });

  describe('asset link', () => {
    const assetId = '8a0f6c80-1234-4e5f-89ab-444444444444';
    const patchSentToRepo = () => mockRepo.updateLine.mock.calls[0][1];

    it('keeps the link when the patch carries neither assetId nor a new kind', async () => {
      await useCase.execute(templateLine.id, { name: 'Paie' }, mockUser);

      expect(patchSentToRepo().assetId).toBeUndefined();
    });

    it('keeps the link when the line current kind is sent again', async () => {
      await useCase.execute(templateLine.id, { kind: 'income' }, mockUser);

      expect(patchSentToRepo().assetId).toBeUndefined();
    });

    it('clears the link on a kind change without a new asset', async () => {
      await useCase.execute(templateLine.id, { kind: 'expense' }, mockUser);

      expect(patchSentToRepo().assetId).toBeNull();
    });

    it('writes the new asset, with or without a kind change', async () => {
      await useCase.execute(
        templateLine.id,
        { kind: 'expense', assetId },
        mockUser,
      );

      expect(patchSentToRepo().assetId).toBe(assetId);
    });

    it('unlinks on an explicit null', async () => {
      await useCase.execute(templateLine.id, { assetId: null }, mockUser);

      expect(patchSentToRepo().assetId).toBeNull();
    });
  });

  describe('account (PUL-378)', () => {
    const revolutId = '8a0f6c80-1234-4e5f-89ab-555555555555';
    const patchSentToRepo = () => mockRepo.updateLine.mock.calls[0][1];

    it('CA26: an update without the account keeps it, with or without tags', async () => {
      await useCase.execute(templateLine.id, { name: 'Paie' }, mockUser);
      await useCase.execute(
        templateLine.id,
        { name: 'Paie', tagIds: ['8a0f6c80-1234-4e5f-89ab-666666666666'] },
        mockUser,
      );

      expect(mockRepo.updateLine.mock.calls[0][1].accountId).toBeUndefined();
      expect(mockRepo.updateLine.mock.calls[1][1].accountId).toBeUndefined();
    });

    // PUL-388: only a choice being set or changed is checked.
    it('accepts a separated account', async () => {
      await useCase.execute(
        templateLine.id,
        { accountId: '8a0f6c80-1234-4e5f-89ab-777777777777' },
        mockUser,
      );

      expect(patchSentToRepo().accountId).toBe(
        '8a0f6c80-1234-4e5f-89ab-777777777777',
      );
    });

    it('refuses an archived account being set, keeps the one already stored', async () => {
      const archivedId = '8a0f6c80-1234-4e5f-89ab-888888888888';
      await expect(
        useCase.execute(templateLine.id, { accountId: archivedId }, mockUser),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
      expect(mockRepo.updateLine).not.toHaveBeenCalled();

      mockRepo.validateLineAccess.mockResolvedValue({
        ...templateLine,
        accountId: archivedId,
      });
      await useCase.execute(
        templateLine.id,
        { accountId: archivedId },
        mockUser,
      );
      expect(patchSentToRepo().accountId).toBe(archivedId);
    });

    it('writes the account, kept across a kind change, and clears it on null', async () => {
      await useCase.execute(
        templateLine.id,
        { kind: 'expense', accountId: revolutId },
        mockUser,
      );
      expect(patchSentToRepo().accountId).toBe(revolutId);

      await useCase.execute(templateLine.id, { accountId: null }, mockUser);
      expect(mockRepo.updateLine.mock.calls[1][1].accountId).toBeNull();
    });
  });

  describe('counterpart (PUL-392)', () => {
    const livretId = '8a0f6c80-1234-4e5f-89ab-555555555555';

    it('refuses a counterpart the list does not offer and writes nothing', async () => {
      await expect(
        useCase.execute(
          templateLine.id,
          { kind: 'expense', assetId: livretId },
          mockUser,
        ),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
      expect(mockRepo.updateLine).not.toHaveBeenCalled();
    });

    it('accepts « Aucun » with a counterpart that only « Aucun » offers', async () => {
      const chantierId = '8a0f6c80-1234-4e5f-89ab-777777777777';
      mockRepo.validateLineAccess.mockResolvedValue({
        ...templateLine,
        kind: 'expense',
        accountId: chantierId,
      });

      await useCase.execute(
        templateLine.id,
        { accountId: null, assetId: chantierId },
        mockUser,
      );

      expect(mockRepo.updateLine).toHaveBeenCalled();
    });

    it('keeps a stored choice the list no longer offers, without reading any account', async () => {
      mockRepo.validateLineAccess.mockResolvedValue({
        ...templateLine,
        kind: 'expense',
        assetId: livretId,
      });

      await useCase.execute(
        templateLine.id,
        { name: 'Courses', assetId: livretId },
        mockUser,
      );

      expect(mockRepo.updateLine).toHaveBeenCalled();
      expect(mockRepo.findSideAccounts).not.toHaveBeenCalled();
    });
  });
});
