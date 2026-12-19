import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import type { ConfigService } from '@nestjs/config';
import { createMockPinoLogger } from '@/test/test-mocks';
import { HttpPostHogErrorReporterAdapter } from './http-posthog-error-reporter.adapter';

const context = {
  operation: 'suggestion.linear_issue',
  suggestionId: 'b9c1f6c2-6e1a-4f55-9d0c-2f9a3e7b1c11',
};

const adapterWith = (config: Record<string, string>) =>
  new HttpPostHogErrorReporterAdapter(createMockPinoLogger(), {
    get: (key: string) => config[key],
  } as unknown as ConfigService);

describe('HttpPostHogErrorReporterAdapter', () => {
  let originalFetch: typeof globalThis.fetch;
  let fetchMock: ReturnType<typeof mock>;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    fetchMock = mock(async () => new Response(null, { status: 200 }));
    globalThis.fetch = fetchMock as unknown as typeof globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('sends nothing without POSTHOG_PROJECT_TOKEN', async () => {
    await adapterWith({
      POSTHOG_HOST: 'https://eu.posthog.com',
    }).captureException(new Error('boom'), context);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('posts one $exception event to the ingestion host of POSTHOG_HOST', async () => {
    await adapterWith({
      POSTHOG_PROJECT_TOKEN: 'phc_test',
      POSTHOG_HOST: 'https://eu.posthog.com',
    }).captureException(new Error('Linear issueCreate responded 500'), context);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://eu.i.posthog.com/i/v0/e/');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(init.body as string)).toEqual({
      api_key: 'phc_test',
      event: '$exception',
      properties: {
        distinct_id: 'pulpe-backend',
        $process_person_profile: false,
        $exception_list: [
          {
            type: 'Error',
            value: 'Linear issueCreate responded 500',
            mechanism: { handled: true, synthetic: false },
          },
        ],
        operation: 'suggestion.linear_issue',
        suggestion_id: 'b9c1f6c2-6e1a-4f55-9d0c-2f9a3e7b1c11',
      },
    });
  });

  it('defaults to the EU ingestion host without POSTHOG_HOST', async () => {
    await adapterWith({ POSTHOG_PROJECT_TOKEN: 'phc_test' }).captureException(
      new DOMException('The operation timed out.', 'TimeoutError'),
      context,
    );

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://eu.i.posthog.com/i/v0/e/');
    expect(
      JSON.parse(init.body as string).properties.$exception_list[0].type,
    ).toBe('TimeoutError');
  });

  it('never throws when PostHog fails or refuses', async () => {
    const adapter = adapterWith({ POSTHOG_PROJECT_TOKEN: 'phc_test' });

    fetchMock.mockImplementation(async () => {
      throw new TypeError('fetch failed');
    });
    await expect(
      adapter.captureException(new Error('boom'), context),
    ).resolves.toBeUndefined();

    fetchMock.mockImplementation(
      async () => new Response(null, { status: 400 }),
    );
    await expect(
      adapter.captureException(new Error('boom'), context),
    ).resolves.toBeUndefined();
  });
});
