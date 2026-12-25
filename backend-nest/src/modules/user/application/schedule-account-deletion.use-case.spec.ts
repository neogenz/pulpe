import { describe, it, expect, mock } from 'bun:test';
import { createMockAuthenticatedUser } from '@/test/test-mocks';
import { ScheduleAccountDeletionUseCase } from './schedule-account-deletion.use-case';

function setup({ signOutError }: { signOutError?: Error } = {}) {
  const calls: unknown[][] = [];
  const useCase = new ScheduleAccountDeletionUseCase(
    {
      scheduleDeletion: mock(async (...args: unknown[]) => {
        calls.push(['schedule', ...args]);
        return '2026-05-08T12:00:00.000Z';
      }),
      signOutGlobally: mock(async (...args: unknown[]) => {
        calls.push(['signOut', ...args]);
        if (signOutError) throw signOutError;
      }),
    } as never,
    {
      revokeAll: mock(async (...args: unknown[]) => {
        calls.push(['revokeAgents', ...args]);
      }),
    } as never,
    { info: mock(() => {}) } as never,
  );
  return { useCase, calls };
}

describe('ScheduleAccountDeletionUseCase', () => {
  const user = createMockAuthenticatedUser();

  it('schedules the deletion, revokes the agents, then signs out globally', async () => {
    const { useCase, calls } = setup();

    expect(await useCase.execute(user)).toBe('2026-05-08T12:00:00.000Z');

    expect(calls).toEqual([
      ['schedule', user.id],
      ['revokeAgents', user.id, user.accessToken],
      ['signOut', user.accessToken],
    ]);
  });

  it('does not catch signOut errors (let them propagate so the controller can map to 500)', async () => {
    const { useCase } = setup({
      signOutError: new Error('admin sign-out failure'),
    });

    await expect(useCase.execute(user)).rejects.toThrow(
      'admin sign-out failure',
    );
  });
});
