import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import type { ConfigService } from '@nestjs/config';
import type { InfoLogger } from '@common/logger';
import { HttpLinearIssueDeletionAdapter } from './http-linear-issue-deletion.adapter';

const deleted = { data: { issueDelete: { success: true } } };

const adapterWith = (config: Record<string, string>) => {
  const logger = { warn: mock(() => {}) };
  const adapter = new HttpLinearIssueDeletionAdapter(
    logger as unknown as InfoLogger,
    { get: (key: string) => config[key] } as unknown as ConfigService,
  );
  return { adapter, logger };
};

describe('HttpLinearIssueDeletionAdapter', () => {
  let originalFetch: typeof globalThis.fetch;
  let fetchMock: ReturnType<typeof mock>;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    fetchMock = mock(async () => Response.json(deleted));
    globalThis.fetch = fetchMock as unknown as typeof globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('makes no call and reports disabled without LINEAR_API_KEY', async () => {
    const { adapter } = adapterWith({});

    expect(await adapter.deleteIssues(['PUL-500'])).toEqual({
      ok: false,
      reason: 'disabled',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('moves each issue to the trash with the raw key', async () => {
    const { adapter } = adapterWith({ LINEAR_API_KEY: 'linear-test-key' });

    expect(await adapter.deleteIssues(['PUL-500', 'PUL-501'])).toEqual({
      ok: true,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.linear.app/graphql');
    expect(init.headers).toEqual({
      Authorization: 'linear-test-key',
      'Content-Type': 'application/json',
    });
    const body = JSON.parse(init.body as string);
    expect(body.query).toContain('issueDelete(id: $id)');
    expect(body.query).not.toContain('permanentlyDelete');
    expect(body.variables).toEqual({ id: 'PUL-500' });
    const [, second] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(JSON.parse(second.body as string).variables).toEqual({
      id: 'PUL-501',
    });
  });

  it.each([
    ['a GraphQL error', () => Response.json({ errors: [{ message: 'no' }] })],
    ['an HTTP error', () => new Response('down', { status: 500 })],
    [
      'success false',
      () => Response.json({ data: { issueDelete: { success: false } } }),
    ],
    [
      'a timeout',
      () =>
        Promise.reject(
          new DOMException('The operation timed out.', 'TimeoutError'),
        ),
    ],
  ])('keeps going and returns the failed issue on %s', async (_, failure) => {
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) =>
      JSON.parse(init.body as string).variables.id === 'PUL-500'
        ? failure()
        : Response.json(deleted),
    );
    const { adapter, logger } = adapterWith({
      LINEAR_API_KEY: 'linear-test-key',
    });

    expect(await adapter.deleteIssues(['PUL-500', 'PUL-501'])).toEqual({
      ok: false,
      reason: 'failed',
      failedIssueIds: ['PUL-500'],
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });
});
