import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import type { ConfigService } from '@nestjs/config';
import type { LinearIssueInput } from '../../domain/suggestion.entity';
import { HttpLinearIssueAdapter } from './http-linear-issue.adapter';

const input: LinearIssueInput = {
  id: 'b9c1f6c2-6e1a-4f55-9d0c-2f9a3e7b1c11',
  teamId: 'team',
  stateId: 'triage',
  labelIds: ['label'],
  title: 'Salut',
  description: 'Salut\n\n---\nCatégorie : Non classé',
};

const created = {
  data: { issueCreate: { success: true, issue: { identifier: 'PUL-500' } } },
};

const adapterWith = (config: Record<string, string>) =>
  new HttpLinearIssueAdapter({
    get: (key: string) => config[key],
  } as unknown as ConfigService);

describe('HttpLinearIssueAdapter', () => {
  let originalFetch: typeof globalThis.fetch;
  let fetchMock: ReturnType<typeof mock>;

  const answer = (body: unknown, status = 200) => {
    fetchMock.mockImplementation(async () => Response.json(body, { status }));
  };

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    fetchMock = mock(async () => Response.json(created));
    globalThis.fetch = fetchMock as unknown as typeof globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('makes no HTTP call and returns null without LINEAR_API_KEY', async () => {
    expect(await adapterWith({}).createIssue(input)).toBeNull();
    expect(
      await adapterWith({ LINEAR_API_KEY: '' }).createIssue(input),
    ).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the raw key and the issueCreate input, then returns the identifier', async () => {
    const identifier = await adapterWith({
      LINEAR_API_KEY: 'linear-test-key',
    }).createIssue(input);

    expect(identifier).toBe('PUL-500');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.linear.app/graphql');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      Authorization: 'linear-test-key',
      'Content-Type': 'application/json',
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const body = JSON.parse(init.body as string);
    expect(body.query).toContain('issueCreate(input: $input)');
    expect(body.query).toContain('success issue { identifier }');
    expect(body.variables).toEqual({ input });
  });

  it.each([
    ['a non-2xx status', { message: 'nope' }, 500, 'responded 500'],
    [
      'GraphQL errors',
      { errors: [{ message: 'Argument Validation Error' }], data: null },
      200,
      'did not create the issue',
    ],
    [
      'GraphQL errors beside data',
      { errors: [{ message: 'partial' }], ...created },
      200,
      'did not create the issue',
    ],
    [
      'success false',
      { data: { issueCreate: { success: false, issue: null } } },
      200,
      'did not create the issue',
    ],
  ])('throws on %s', async (_, body, status, message) => {
    answer(body, status);

    await expect(
      adapterWith({ LINEAR_API_KEY: 'linear-test-key' }).createIssue(input),
    ).rejects.toThrow(message);
  });

  it('throws when the request times out', async () => {
    fetchMock.mockImplementation(async () => {
      throw new DOMException('The operation timed out.', 'TimeoutError');
    });

    await expect(
      adapterWith({ LINEAR_API_KEY: 'linear-test-key' }).createIssue(input),
    ).rejects.toThrow('timed out');
  });
});
