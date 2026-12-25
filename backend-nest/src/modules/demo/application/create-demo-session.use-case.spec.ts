import { describe, it, expect, mock } from 'bun:test';
import type { SupabaseDemoCredentialsAdapter } from '../infrastructure/auth/supabase-demo-credentials.adapter';
import type { SupabaseDemoRepository } from '../infrastructure/persistence/supabase-demo.repository';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { CreateDemoSessionUseCase } from './create-demo-session.use-case';
import { GenerateDemoDataUseCase } from './generate-demo-data.use-case';
import type { SupabaseService } from '../../supabase/supabase.service';
import { createMockPinoLogger } from '@/test/test-mocks';

function build() {
  const mockCreds = {
    generateCredentials: mock(() => ({
      email: 'demo-uuid@pulpe.app',
      password: 'some-password',
    })),
    createDemoUser: mock(async () => ({
      userId: 'test-user-id',
      user: { id: 'test-user-id' },
    })),
    signInDemoUser: mock(async () => ({
      session: {
        access_token: 'mock-access-token',
        refresh_token: 'mock-refresh-token',
        expires_in: 3600,
        expires_at: 9999999999,
        user: { created_at: '2024-01-01T00:00:00.000Z' },
      },
      user: { id: 'test-user-id' },
    })),
    bindDemoUserToRequest: mock(() => {}),
    deleteUser: mock(async () => {}),
    listExpiredDemoUsers: mock(async () => []),
    bulkDeleteUsers: mock(async () => ({ fulfilled: [], rejected: [] })),
  };
  const generateDemoData = new GenerateDemoDataUseCase(
    {
      insertTemplates: mock(async () => []),
      insertTemplateLines: mock(async () => []),
      insertBudgets: mock(async () => []),
      insertBudgetLines: mock(async () => {}),
      insertTransactions: mock(async () => {}),
    } as unknown as SupabaseDemoRepository,
    {
      recalculate: async () => {},
    } as unknown as RecalculateBudgetBalancesUseCase,
    createMockPinoLogger(),
  );
  const useCase = new CreateDemoSessionUseCase(
    mockCreds as unknown as SupabaseDemoCredentialsAdapter,
    generateDemoData,
    {
      createAuthenticatedClient: mock(() => ({})),
    } as unknown as SupabaseService,
    createMockPinoLogger(),
  );
  return { mockCreds, useCase, generateDemoData };
}

describe('CreateDemoSessionUseCase', () => {
  describe('execute - successful flow', () => {
    it('should return a valid DemoSessionResponse with JWT tokens', async () => {
      const { useCase } = build();

      const result = await useCase.execute();

      expect(result.success).toBe(true);
      expect(result.message).toBe('Demo session created successfully');
      expect(result.data.session.access_token).toBe('mock-access-token');
      expect(result.data.session.refresh_token).toBe('mock-refresh-token');
      expect(result.data.session.token_type).toBe('bearer');
      expect(result.data.session.user.id).toBe('test-user-id');
    });

    it('should call generateCredentials and createDemoUser', async () => {
      const { mockCreds, useCase } = build();

      await useCase.execute();

      expect(mockCreds.generateCredentials).toHaveBeenCalled();
      expect(mockCreds.createDemoUser).toHaveBeenCalledWith(
        'demo-uuid@pulpe.app',
        'some-password',
      );
    });

    it('binds the demo user to the request before seeding, since recalculation reads it from there', async () => {
      const { mockCreds, useCase, generateDemoData } = build();

      const calls: string[] = [];
      mockCreds.bindDemoUserToRequest = mock(() => calls.push('bind'));
      generateDemoData.execute = mock(async () => {
        calls.push('seed');
      });

      await useCase.execute();

      expect(mockCreds.bindDemoUserToRequest).toHaveBeenCalledWith(
        'test-user-id',
        'demo-uuid@pulpe.app',
        'mock-access-token',
        expect.anything(),
      );
      expect(calls).toEqual(['bind', 'seed']);
    });
  });

  describe('execute - graceful degradation', () => {
    it('should return session even if data seeding fails', async () => {
      const { useCase, generateDemoData } = build();
      generateDemoData.execute = mock(async () => {
        throw new Error('Seed failed');
      });

      const result = await useCase.execute();

      expect(result.success).toBe(true);
      expect(result.data.session.access_token).toBe('mock-access-token');
    });
  });

  describe('execute - error handling', () => {
    it('should delete user and rethrow if sign-in fails after user creation', async () => {
      const { mockCreds, useCase } = build();
      mockCreds.signInDemoUser = mock(async () => {
        throw new Error('Sign-in failed');
      });

      await expect(useCase.execute()).rejects.toThrow('Sign-in failed');
      expect(mockCreds.deleteUser).toHaveBeenCalledWith('test-user-id');
    });
  });
});
