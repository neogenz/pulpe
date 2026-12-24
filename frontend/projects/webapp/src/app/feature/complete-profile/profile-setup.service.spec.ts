import { TestBed } from '@angular/core/testing';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { of, throwError } from 'rxjs';
import type { BudgetTemplateCreateFromOnboarding } from 'pulpe-shared';
import { ProfileSetupService } from './profile-setup.service';
import { ApiClient } from '@core/api/api-client';
import { BudgetApi } from '@core/budget';
import { Logger } from '@core/logging/logger';

const TEMPLATE: BudgetTemplateCreateFromOnboarding = {
  name: 'Mois Standard',
  isDefault: true,
  monthlyIncome: 3000,
  customTransactions: [],
};

describe('ProfileSetupService', () => {
  let service: ProfileSetupService;
  let mockApiClient: {
    post$: ReturnType<typeof vi.fn>;
    deleteVoid$: ReturnType<typeof vi.fn>;
  };
  let mockBudgetApi: {
    generateBudgets$: ReturnType<typeof vi.fn>;
    getAllBudgets$: ReturnType<typeof vi.fn>;
    cache: unknown;
  };
  let mockLogger: {
    info: ReturnType<typeof vi.fn>;
    warn: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockApiClient = {
      post$: vi.fn().mockReturnValue(
        of({
          data: { template: { id: 'template-123' } },
        }),
      ),
      deleteVoid$: vi.fn().mockReturnValue(of(undefined)),
    };

    mockBudgetApi = {
      generateBudgets$: vi.fn().mockReturnValue(
        of({
          success: true,
          data: { budgets: [{ id: 'budget-123' }], skippedMonths: [] },
        }),
      ),
      getAllBudgets$: vi
        .fn()
        .mockReturnValue(of([{ id: 'budget-123', remaining: 500 }])),
      cache: {
        invalidate: vi.fn(),
        prefetch: vi
          .fn()
          .mockImplementation(
            async (_key: string[], fn: () => Promise<unknown>) => {
              await fn();
            },
          ),
        clear: vi.fn(),
      },
    };

    mockLogger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        ProfileSetupService,
        { provide: ApiClient, useValue: mockApiClient },
        { provide: BudgetApi, useValue: mockBudgetApi },
        { provide: Logger, useValue: mockLogger },
      ],
    });

    service = TestBed.inject(ProfileSetupService);
  });

  it('sends the template as it is', async () => {
    await service.createInitialBudget(TEMPLATE, null);

    expect(mockApiClient.post$).toHaveBeenCalledWith(
      '/budget-templates/from-onboarding',
      TEMPLATE,
      expect.anything(),
      expect.anything(),
    );
  });

  describe('budget period computation', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('should pass payDayOfMonth to getBudgetPeriodForDate and use result', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-02-02'));

      await service.createInitialBudget(TEMPLATE, 4);

      expect(mockBudgetApi.generateBudgets$).toHaveBeenCalledWith(
        expect.objectContaining({
          startMonth: 1,
          startYear: 2026,
          count: 13,
        }),
      );
    });

    it('should use calendar month when payDayOfMonth is undefined', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-02-15'));

      await service.createInitialBudget(TEMPLATE, null);

      expect(mockBudgetApi.generateBudgets$).toHaveBeenCalledWith(
        expect.objectContaining({
          startMonth: 2,
          startYear: 2026,
          count: 13,
        }),
      );
    });

    it('should prefetch full budget list after create to align list amounts', async () => {
      await service.createInitialBudget(TEMPLATE, null);

      expect(
        (mockBudgetApi.cache as { invalidate: ReturnType<typeof vi.fn> })
          .invalidate,
      ).toHaveBeenCalledWith(['budget']);
      expect(mockBudgetApi.getAllBudgets$).toHaveBeenCalled();
      expect(
        (mockBudgetApi.cache as { prefetch: ReturnType<typeof vi.fn> })
          .prefetch,
      ).toHaveBeenCalledWith(['budget', 'list'], expect.any(Function));
    });

    it('should finish the setup when only the list prefetch fails', async () => {
      (
        mockBudgetApi.cache as { prefetch: ReturnType<typeof vi.fn> }
      ).prefetch.mockRejectedValue(new Error('offline'));

      await expect(
        service.createInitialBudget(TEMPLATE, null),
      ).resolves.toBeUndefined();
      expect(mockLogger.warn).toHaveBeenCalledOnce();
    });

    it('should request the current period and twelve future periods across a year boundary', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-01-02'));

      await service.createInitialBudget(TEMPLATE, 4);

      const request = mockBudgetApi.generateBudgets$.mock.calls[0]![0] as {
        startMonth: number;
        startYear: number;
        count: number;
      };
      const periods = Array.from({ length: request.count }, (_, offset) => {
        const monthIndex = request.startMonth - 1 + offset;
        return {
          month: (monthIndex % 12) + 1,
          year: request.startYear + Math.floor(monthIndex / 12),
        };
      });

      expect(periods).toEqual([
        { month: 12, year: 2025 },
        ...Array.from({ length: 12 }, (_, index) => ({
          month: index + 1,
          year: 2026,
        })),
      ]);
    });

    it('should pass templateId from template creation response', async () => {
      await service.createInitialBudget(TEMPLATE, null);

      expect(mockBudgetApi.generateBudgets$).toHaveBeenCalledWith(
        expect.objectContaining({ templateId: 'template-123' }),
      );
    });

    it('should return budget error when generate fails', async () => {
      mockBudgetApi.generateBudgets$.mockReturnValue(
        throwError(() => new Error('budget generation failed')),
      );

      await expect(
        service.createInitialBudget(TEMPLATE, null),
      ).rejects.toMatchObject({
        messageKey: 'completeProfile.budgetGenerateError',
      });
    });

    it('should return template error when template creation fails', async () => {
      mockApiClient.post$.mockReturnValue(
        throwError(() => new Error('template creation failed')),
      );

      await expect(
        service.createInitialBudget(TEMPLATE, null),
      ).rejects.toMatchObject({
        messageKey: 'completeProfile.templateCreateError',
      });

      expect(mockBudgetApi.generateBudgets$).not.toHaveBeenCalled();
    });
  });

  describe('orphan template cleanup on generate failure', () => {
    it('should delete the onboarding template when budget generation fails', async () => {
      mockBudgetApi.generateBudgets$.mockReturnValue(
        throwError(() => new Error('budget generation failed')),
      );

      await expect(
        service.createInitialBudget(TEMPLATE, null),
      ).rejects.toMatchObject({
        messageKey: 'completeProfile.budgetGenerateError',
      });

      expect(mockApiClient.deleteVoid$).toHaveBeenCalledWith(
        '/budget-templates/template-123',
      );
    });

    it('should still surface the budget error when template cleanup also fails', async () => {
      mockBudgetApi.generateBudgets$.mockReturnValue(
        throwError(() => new Error('budget generation failed')),
      );
      mockApiClient.deleteVoid$.mockReturnValue(
        throwError(() => new Error('cleanup failed')),
      );

      await expect(
        service.createInitialBudget(TEMPLATE, null),
      ).rejects.toMatchObject({
        messageKey: 'completeProfile.budgetGenerateError',
      });
    });

    it('should not delete the template when onboarding succeeds', async () => {
      await service.createInitialBudget(TEMPLATE, null);

      expect(mockApiClient.deleteVoid$).not.toHaveBeenCalled();
    });
  });
});
