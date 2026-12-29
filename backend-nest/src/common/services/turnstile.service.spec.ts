import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  spyOn,
  type Mock,
} from 'bun:test';
import {
  createMockConfigService,
  createMockPinoLogger,
} from '@/test/test-mocks';
import { TurnstileService } from './turnstile.service';

function build(nodeEnv: string, railwayEnvironmentName?: string) {
  const logger = createMockPinoLogger();
  const service = new TurnstileService(
    logger,
    createMockConfigService({
      NODE_ENV: nodeEnv,
      TURNSTILE_SECRET_KEY: 'prod-secret',
      RAILWAY_ENVIRONMENT_NAME: railwayEnvironmentName,
    }),
  );
  return { service, logger };
}

const answers = (body: object) => async () => Response.json(body);

describe('TurnstileService', () => {
  let cloudflare: Mock<(url: string, init: RequestInit) => Promise<Response>>;

  beforeEach(() => {
    cloudflare = spyOn(globalThis, 'fetch') as unknown as typeof cloudflare;
    cloudflare.mockRejectedValue(new Error('Unexpected call'));
  });

  afterEach(() => {
    cloudflare.mockRestore();
  });

  it.each(['test', 'local', 'development'])(
    'accepts any token in the %s environment, without a call',
    async (nodeEnv) => {
      const { service } = build(nodeEnv);

      expect(await service.verify('any-token')).toBe(true);
      expect(cloudflare).not.toHaveBeenCalled();
    },
  );

  it('verifies on the production Railway environment, whatever NODE_ENV says', async () => {
    cloudflare.mockImplementation(answers({ success: false }));
    const { service } = build('development', 'production');

    expect(await service.verify('invalid-token')).toBe(false);
  });

  it('accepts an empty token in production, bounded by the rate limit, without a call', async () => {
    const { service } = build('production');

    expect(await service.verify('')).toBe(true);
    expect(cloudflare).not.toHaveBeenCalled();
  });

  it('sends the token, the secret and the IP to Cloudflare, with a time limit', async () => {
    cloudflare.mockImplementation(
      answers({ success: true, hostname: 'pulpe.app' }),
    );
    const { service } = build('production');

    expect(await service.verify('test-token', '1.2.3.4')).toBe(true);
    expect(cloudflare.mock.calls).toEqual([
      [
        'https://challenges.cloudflare.com/turnstile/v0/siteverify',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            secret: 'prod-secret',
            response: 'test-token',
            remoteip: '1.2.3.4',
          }),
          signal: expect.any(AbortSignal),
        },
      ],
    ]);
  });

  it.each([
    [
      'Cloudflare refuses the token',
      answers({ success: false, 'error-codes': ['invalid-input-response'] }),
    ],
    [
      'the network fails',
      () => Promise.reject(new TypeError('Network request failed')),
    ],
    ['the answer is not JSON', async () => new Response('<html>')],
    [
      'the call times out',
      () => Promise.reject(new DOMException('Timed out', 'TimeoutError')),
    ],
  ])('refuses and warns when %s', async (_, answer) => {
    cloudflare.mockImplementation(answer);
    const { service, logger } = build('production');

    expect(await service.verify('test-token')).toBe(false);
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });
});
