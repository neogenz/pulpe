import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { PreloadService } from './preload.service';
import { AuthStore } from '../auth/auth-store';
import { BudgetApi } from '../budget/budget-api';
import { MoneyCache } from '../cache/money-cache';
import { ClientKeyService } from '../encryption/client-key.service';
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
}: {
  authenticated?: boolean;
  hasClientKey?: boolean;
} = {}) {
  const mockBudgetApi = {
    getAllBudgets$: vi.fn().mockReturnValue(of([])),
    getBudgetWithDetails$: vi.fn(),
  };
  const isKeySaved = signal(hasClientKey);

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
        useValue: { hasClientKey: isKeySaved },
      },
      { provide: BudgetApi, useValue: mockBudgetApi },
      { provide: Logger, useValue: mockLogger },
    ],
  });

  TestBed.inject(PreloadService);

  return { mockBudgetApi, isKeySaved, cache: TestBed.inject(MoneyCache) };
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

  it('stores the current month under its details key', async () => {
    const { mockBudgetApi, cache } = setup();
    const now = new Date();
    const budget = {
      id: 'budget-now',
      month: now.getMonth() + 1,
      year: now.getFullYear(),
    };
    const details = { ...budget, budgetLines: [], transactions: [] };
    mockBudgetApi.getAllBudgets$.mockReturnValue(of([budget]));
    mockBudgetApi.getBudgetWithDetails$.mockReturnValue(of(details));

    await TestBed.flushEffects();

    await vi.waitFor(() => {
      expect(cache.get(['budget', 'details', 'budget-now'])?.data).toEqual(
        details,
      );
    });
    expect(mockBudgetApi.getBudgetWithDetails$).toHaveBeenCalledExactlyOnceWith(
      'budget-now',
    );
  });

  it('ages what was read with the old vault key once a new one is entered', async () => {
    const { mockBudgetApi, isKeySaved, cache } = setup();
    await TestBed.flushEffects();
    await vi.waitFor(() => {
      expect(cache.get(['budget', 'list'])?.fresh).toBe(true);
    });

    isKeySaved.set(false);
    await TestBed.flushEffects();
    isKeySaved.set(true);
    await TestBed.flushEffects();

    expect(cache.get(['budget', 'list'])?.fresh).toBe(false);
    expect(mockBudgetApi.getAllBudgets$).toHaveBeenCalledOnce();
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
