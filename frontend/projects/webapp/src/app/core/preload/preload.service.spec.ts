import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { PreloadService } from './preload.service';
import { AuthStore } from '../auth/auth-store';
import { BudgetApi } from '../budget/budget-api';
import { ClientKeyService } from '../encryption/client-key.service';
import { DemoModeService } from '../demo/demo-mode.service';
import { Logger } from '../logging/logger';

const mockLogger = {
  debug: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

function setup({
  authenticated = true,
  hasClientKey = true,
  isDemoMode = false,
}: {
  authenticated?: boolean;
  hasClientKey?: boolean;
  isDemoMode?: boolean;
} = {}) {
  const mockBudgetApi = {
    getAllBudgets$: vi.fn().mockReturnValue(of([])),
    getBudgetWithDetails$: vi.fn(),
    cache: {
      get: vi.fn().mockReturnValue(null),
      set: vi.fn(),
      has: vi.fn().mockReturnValue(false),
      invalidate: vi.fn(),
      prefetch: vi.fn((_key: string[], fn: () => Promise<unknown>) => fn()),
      clear: vi.fn(),
    },
  };

  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      PreloadService,
      {
        provide: AuthStore,
        useValue: { isAuthenticated: signal(authenticated) },
      },
      {
        provide: ClientKeyService,
        useValue: { hasClientKey: signal(hasClientKey) },
      },
      {
        provide: DemoModeService,
        useValue: { isDemoMode: () => isDemoMode },
      },
      { provide: BudgetApi, useValue: mockBudgetApi },
      { provide: Logger, useValue: mockLogger },
    ],
  });

  TestBed.inject(PreloadService);

  return { mockBudgetApi };
}

describe('PreloadService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should preload budgets when authenticated with client key', async () => {
    const { mockBudgetApi } = setup();

    await TestBed.flushEffects();

    await vi.waitFor(() => {
      expect(mockBudgetApi.getAllBudgets$).toHaveBeenCalled();
    });
  });

  it('should preload in demo mode even without client key', async () => {
    const { mockBudgetApi } = setup({
      hasClientKey: false,
      isDemoMode: true,
    });

    await TestBed.flushEffects();

    await vi.waitFor(() => {
      expect(mockBudgetApi.getAllBudgets$).toHaveBeenCalled();
    });
  });

  it('should not preload when not authenticated', async () => {
    const { mockBudgetApi } = setup({
      authenticated: false,
    });

    await TestBed.flushEffects();

    expect(mockBudgetApi.getAllBudgets$).not.toHaveBeenCalled();
  });

  it('should not preload when authenticated but no client key (vault code not entered)', async () => {
    const { mockBudgetApi } = setup({
      hasClientKey: false,
    });

    await TestBed.flushEffects();

    expect(mockBudgetApi.getAllBudgets$).not.toHaveBeenCalled();
  });

  it('stores the current month under its details key in the shape the budget page reads', async () => {
    const { mockBudgetApi } = setup();
    const now = new Date();
    const budget = {
      id: 'budget-now',
      month: now.getMonth() + 1,
      year: now.getFullYear(),
    };
    mockBudgetApi.cache.get.mockReturnValue({ data: [budget], fresh: true });
    mockBudgetApi.getBudgetWithDetails$.mockReturnValue(
      of({
        success: true,
        data: {
          budget,
          budgetLines: [{ id: 'line-1' }],
          transactions: [{ id: 'tx-1' }],
          separatedAccounts: [],
        },
      }),
    );

    await TestBed.flushEffects();

    await vi.waitFor(() => {
      expect(mockBudgetApi.cache.prefetch).toHaveBeenCalledWith(
        ['budget', 'details', 'budget-now'],
        expect.any(Function),
      );
    });
    const call = mockBudgetApi.cache.prefetch.mock.calls.findIndex(
      ([key]) => key.join('/') === 'budget/details/budget-now',
    );
    await expect(
      mockBudgetApi.cache.prefetch.mock.results[call].value,
    ).resolves.toEqual({
      ...budget,
      budgetLines: [{ id: 'line-1' }],
      transactions: [{ id: 'tx-1' }],
      separatedAccounts: [],
    });
  });

  it('should log warning when getAllBudgets fails', async () => {
    const { mockBudgetApi } = setup();
    mockBudgetApi.getAllBudgets$.mockReturnValue(
      throwError(() => new Error('Budget list failed')),
    );

    await TestBed.flushEffects();

    await vi.waitFor(() => {
      expect(mockLogger.warn).toHaveBeenCalledTimes(1);
      expect(mockLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining('getAllBudgets'),
        expect.anything(),
      );
    });
  });
});
