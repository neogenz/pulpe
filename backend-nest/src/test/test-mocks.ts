import { expect, mock } from 'bun:test';
import type { ConfigService } from '@nestjs/config';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { CurrencyService } from '@modules/currency/currency.service';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';

export const MOCK_USER_ID = '550e8400-e29b-41d4-a716-446655440001';

// Simple factory functions
export const createMockAuthenticatedUser = (
  overrides?: Partial<AuthenticatedUser>,
): AuthenticatedUser => ({
  id: MOCK_USER_ID,
  email: 'test@example.com',
  firstName: 'John',
  lastName: 'Doe',
  accessToken: 'mock-access-token',
  clientKey: Buffer.from('ab'.repeat(32), 'hex'),
  payDayOfMonth: null,
  ...overrides,
});

// Only `auth.getUser` is mocked: it is all the two guard specs need.
export class MockSupabaseClient {
  #mockData: unknown = null;
  #mockError: unknown = null;

  auth = {
    getUser: () =>
      Promise.resolve({
        data: { user: this.#mockData },
        error: this.#mockError,
      }),
  };

  setMockData(data: unknown) {
    this.#mockData = data;
    return this;
  }

  setMockError(error: unknown) {
    this.#mockError = error;
    return this;
  }
}

export const createMockSupabaseClient = () => {
  const mockClient = new MockSupabaseClient();
  return {
    client: mockClient as unknown as AuthenticatedSupabaseClient,
    mockClient,
  };
};

/** A double of a class with private members: only the given members exist, each typed by the class. */
export const doubleOf = <T>(members: Partial<T>): T => members as T;

/** Knows these variables only: a real ConfigService also reads the environment of the machine. */
export const createMockConfigService = (
  variables: Record<string, string | undefined>,
): ConfigService =>
  ({ get: (key: string) => variables[key] }) as unknown as ConfigService;

// Simple test helpers
export const expectErrorThrown = async (
  promiseFunction: () => Promise<unknown>,
  expectedErrorType: new (...args: any[]) => any,
  expectedMessage?: string,
): Promise<void> => {
  try {
    await promiseFunction();
    throw new Error('Expected function to throw an error');
  } catch (error) {
    expect(error).toBeInstanceOf(expectedErrorType);
    if (expectedMessage) {
      expect((error as Error).message).toContain(expectedMessage);
    }
  }
};

/** Silent, and records its calls. */
export const createMockPinoLogger = () => ({
  info: mock((..._args: unknown[]) => {}),
  error: mock((..._args: unknown[]) => {}),
  warn: mock((..._args: unknown[]) => {}),
  debug: mock((..._args: unknown[]) => {}),
  trace: mock((..._args: unknown[]) => {}),
  fatal: mock((..._args: unknown[]) => {}),
  setContext: mock((..._args: unknown[]) => {}),
});

export const createMockExchangeRate = (
  rate: number,
): Awaited<ReturnType<CurrencyService['getRate']>> => ({
  base: 'EUR',
  target: 'CHF',
  rate,
  date: '2026-01-01',
});

/** Answers the same rate for every pair of currencies. */
export const createMockCurrencyService = (rate = 1): CurrencyService =>
  doubleOf<CurrencyService>({
    getRate: async () => createMockExchangeRate(rate),
  });
