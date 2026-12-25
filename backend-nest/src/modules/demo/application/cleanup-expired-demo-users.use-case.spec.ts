import { describe, it, expect, mock } from 'bun:test';
import type { SupabaseDemoCredentialsAdapter } from '../infrastructure/auth/supabase-demo-credentials.adapter';
import { CleanupExpiredDemoUsersUseCase } from './cleanup-expired-demo-users.use-case';
import { createMockPinoLogger } from '@/test/test-mocks';

function build() {
  const mockCreds = {
    generateCredentials: mock(() => ({})),
    createDemoUser: mock(async () => ({})),
    signInDemoUser: mock(async () => ({})),
    deleteUser: mock(async () => {}),
    listExpiredDemoUsers: mock(
      async (): Promise<{ id: string; email: string }[]> => [],
    ),
    bulkDeleteUsers: mock(async () => ({
      fulfilled: [] as string[],
      rejected: [] as string[],
    })),
  };
  const useCase = new CleanupExpiredDemoUsersUseCase(
    mockCreds as unknown as SupabaseDemoCredentialsAdapter,
    createMockPinoLogger(),
  );
  return { mockCreds, useCase };
}

describe('CleanupExpiredDemoUsersUseCase', () => {
  describe('execute - 24h retention policy', () => {
    it('should only delete users older than 24 hours', async () => {
      const { mockCreds, useCase } = build();

      const expiredUsers = [
        { id: 'user-1', email: 'demo-1@pulpe.app' },
        { id: 'user-2', email: 'demo-2@pulpe.app' },
      ];
      mockCreds.listExpiredDemoUsers = mock(async () => expiredUsers);
      mockCreds.bulkDeleteUsers = mock(async () => ({
        fulfilled: ['user-1', 'user-2'],
        rejected: [],
      }));

      await useCase.execute();

      expect(mockCreds.listExpiredDemoUsers).toHaveBeenCalledWith(
        expect.any(Date),
      );
      expect(mockCreds.bulkDeleteUsers).toHaveBeenCalledWith([
        'user-1',
        'user-2',
      ]);
    });

    it('should not call bulkDeleteUsers when no expired users exist', async () => {
      const { mockCreds, useCase } = build();
      mockCreds.listExpiredDemoUsers = mock(async () => []);

      await useCase.execute();

      expect(mockCreds.bulkDeleteUsers).not.toHaveBeenCalled();
    });
  });

  describe('execute - resilience', () => {
    it('should not throw if listExpiredDemoUsers fails (cron resilience)', async () => {
      const { mockCreds, useCase } = build();
      mockCreds.listExpiredDemoUsers = mock(async () => {
        throw new Error('Auth API unavailable');
      });

      await expect(useCase.execute()).resolves.toBeUndefined();
    });
  });
});
