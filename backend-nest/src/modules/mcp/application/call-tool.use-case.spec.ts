import { describe, expect, it, mock } from 'bun:test';
import { createMockAuthenticatedUser } from '@/test/test-mocks';
import type { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type { McpTool } from '../domain/mcp-tool.entity';
import type { SupabaseMcpActivityRepository } from '../infrastructure/persistence/supabase-mcp-activity.repository';
import type { ActiveMcpConnection } from '../domain/mcp-connection.entity';
import { CallToolUseCase } from './call-tool.use-case';
import { ListToolsUseCase } from './list-tools.use-case';

const connection: ActiveMcpConnection = {
  id: 'connection',
  mode: 'read_write',
};

const user = createMockAuthenticatedUser({ id: 'owner' });

function setup(execute: McpTool['execute'], mode = 'read_write') {
  const tool = { name: 'add_movement', mode, execute } as unknown as McpTool;
  const record = mock(async (..._args: unknown[]) => undefined);
  const useCase = new CallToolUseCase(
    { record } as unknown as SupabaseMcpActivityRepository,
    { user } as unknown as AuthenticatedSupabaseProvider,
  );
  const outcomes = () =>
    record.mock.calls.map((call) => (call[0] as { outcome: string }).outcome);
  const call = () => useCase.execute(connection, tool, {});
  return { call, record, outcomes };
}

describe('CallToolUseCase', () => {
  it('records a write once, as ok, and returns the tool reply', async () => {
    const execute = mock(async (..._args: unknown[]) => ({ text: 'Ajouté.' }));
    const { call, record, outcomes } = setup(execute);

    const result = await call();

    expect(result.text).toBe('Ajouté.');
    expect(execute).toHaveBeenCalledWith({}, user);
    expect(record.mock.calls[0]![0]).toMatchObject({
      userId: 'owner',
      tool: 'add_movement',
    });
    expect(outcomes()).toEqual(['ok']);
  });

  it('records a refused write as error and rethrows the tool error', async () => {
    const refusal = new Error('refused');
    const { call, outcomes } = setup(async () => {
      throw refusal;
    });

    await expect(call()).rejects.toBe(refusal);
    expect(outcomes()).toEqual(['error']);
  });

  it('records nothing for a reply that changed nothing', async () => {
    const { call, outcomes } = setup(async () => ({
      text: 'Information manquante',
      wrote: false,
    }));

    await call();

    expect(outcomes()).toEqual([]);
  });

  it('records nothing for a read tool', async () => {
    const { call, outcomes } = setup(async () => ({ text: 'Mois' }), 'read');

    await call();

    expect(outcomes()).toEqual([]);
  });

  it('lists the write tools to a write connection only', () => {
    const list = new ListToolsUseCase([
      { name: 'get_month', mode: 'read' },
      { name: 'add_movement', mode: 'read_write' },
    ] as McpTool[]);
    const names = (mode: ActiveMcpConnection['mode']) =>
      list.execute(mode).map((tool) => tool.name);

    expect(names('read')).toEqual(['get_month']);
    expect(names('read_write')).toEqual(['get_month', 'add_movement']);
  });
});
