import { expect, it, mock } from 'bun:test';
import type { SupabaseService } from '@modules/supabase/supabase.service';
import { createMockPinoLogger, doubleOf } from '@/test/test-mocks';
import { SupabaseMcpActivityRepository } from './supabase-mcp-activity.repository';

const failure = new Error('Sensitive upstream message');

it.each([
  ['answers an error', async () => ({ error: failure })],
  ['cannot be reached', () => Promise.reject(failure)],
])(
  'an executed write is never retried because the database %s',
  async (_, answer) => {
    const insert = mock(answer);
    const logger = createMockPinoLogger();
    const repository = new SupabaseMcpActivityRepository(
      doubleOf<SupabaseService>({
        getServiceRoleClient: () => ({ from: () => ({ insert }) }) as never,
      }),
      logger,
    );

    await repository.record({
      connectionId: 'connection',
      userId: 'owner',
      tool: 'add_movement',
      outcome: 'ok',
    });

    expect(insert).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      { operation: 'mcpActivity.record', userId: 'owner' },
      'Agent activity could not be recorded',
    );
  },
);
