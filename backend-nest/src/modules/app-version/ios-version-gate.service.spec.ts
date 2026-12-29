import { describe, it, expect, beforeEach, afterEach, mock } from 'bun:test';
import {
  createMockConfigService,
  createMockPinoLogger,
} from '@/test/test-mocks';
import { IosVersionGateService } from './ios-version-gate.service';

const BASE_ENV = {
  MIN_IOS_VERSION: '1.0.0',
  LATEST_IOS_VERSION: '1.3.0',
  IOS_STORE_URL: 'https://apps.apple.com/app/id6758464920',
};

function lookupResponse(version: string) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ results: [{ version }] }),
  };
}

async function flushPendingRefresh(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

const createService = (env: Record<string, string> = BASE_ENV) =>
  new IosVersionGateService(
    createMockConfigService(env),
    createMockPinoLogger(),
  );

describe('IosVersionGateService', () => {
  const mockFetch = mock();
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = mockFetch as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    mockFetch.mockReset();
  });

  it('should serve the configured versions without waiting for the App Store lookup', async () => {
    mockFetch.mockResolvedValue(lookupResponse('1.3.1'));
    const service = createService();

    const gate = service.resolve();

    expect(gate).toEqual({ minVersion: '1.0.0', latestVersion: '1.3.0' });
    await flushPendingRefresh();
  });

  it('should pin the lookup to a storefront, since the country-less one lags behind', async () => {
    mockFetch.mockResolvedValue(lookupResponse('1.3.1'));
    const service = createService();

    service.resolve();
    await flushPendingRefresh();

    expect(mockFetch).toHaveBeenCalledWith(
      'https://itunes.apple.com/lookup?id=6758464920&country=ch',
      expect.anything(),
    );
  });

  it('should prime the App Store version at bootstrap, before any request', async () => {
    mockFetch.mockResolvedValue(lookupResponse('1.3.1'));
    const service = createService();

    service.onApplicationBootstrap();
    await flushPendingRefresh();

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(service.resolve().latestVersion).toBe('1.3.1');
  });

  it('should adopt the App Store version once the lookup resolves', async () => {
    mockFetch.mockResolvedValue(lookupResponse('1.3.1'));
    const service = createService();

    service.resolve();
    await flushPendingRefresh();

    expect(service.resolve().latestVersion).toBe('1.3.1');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('should keep the configured version when the App Store lookup fails', async () => {
    mockFetch.mockRejectedValue(new Error('network down'));
    const service = createService();

    service.resolve();
    await flushPendingRefresh();

    expect(service.resolve().latestVersion).toBe('1.3.0');
  });

  it('should keep the configured version when the App Store reports an older one', async () => {
    mockFetch.mockResolvedValue(lookupResponse('1.2.1'));
    const service = createService();

    service.resolve();
    await flushPendingRefresh();

    expect(service.resolve().latestVersion).toBe('1.3.0');
  });

  it('should skip the lookup when IOS_STORE_URL carries no App Store identifier', async () => {
    const service = createService({
      ...BASE_ENV,
      IOS_STORE_URL: 'https://apps.apple.com/app/pulpe',
    });

    service.resolve();
    await flushPendingRefresh();

    expect(service.resolve().latestVersion).toBe('1.3.0');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('should ignore an App Store version that is not semver-shaped', async () => {
    mockFetch.mockResolvedValue(lookupResponse('1.3'));
    const service = createService();

    service.resolve();
    await flushPendingRefresh();

    expect(service.resolve().latestVersion).toBe('1.3.0');
  });

  it('should clamp the floor to the version the App Store actually serves', async () => {
    mockFetch.mockResolvedValue(lookupResponse('1.3.0'));
    const service = createService({ ...BASE_ENV, MIN_IOS_VERSION: '1.4.0' });

    service.resolve();
    await flushPendingRefresh();

    expect(service.resolve()).toEqual({
      minVersion: '1.3.0',
      latestVersion: '1.3.0',
    });
  });

  it('should apply the floor as soon as the App Store catches up', async () => {
    mockFetch.mockResolvedValue(lookupResponse('1.4.0'));
    const service = createService({ ...BASE_ENV, MIN_IOS_VERSION: '1.4.0' });

    service.resolve();
    await flushPendingRefresh();

    expect(service.resolve()).toEqual({
      minVersion: '1.4.0',
      latestVersion: '1.4.0',
    });
  });
});
