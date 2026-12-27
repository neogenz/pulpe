import { describe, expect, it, mock } from 'bun:test';
import type { Request, Response } from 'express';
import { createMockConfigService } from '@/test/test-mocks';
import { MaintenanceMiddleware } from './maintenance.middleware';

describe('MaintenanceMiddleware', () => {
  const use = (mode: string | undefined) => {
    const next = mock(() => {});
    const json = mock((_body: unknown) => {});
    const status = mock((_code: number) => ({ json }));
    new MaintenanceMiddleware(
      createMockConfigService({ MAINTENANCE_MODE: mode }),
    ).use({} as Request, { status } as unknown as Response, next);
    return { next, status, json };
  };

  it.each([undefined, 'false', ''])(
    'lets the request through when MAINTENANCE_MODE is %p',
    (mode) => {
      const { next, status } = use(mode);

      expect(next).toHaveBeenCalledTimes(1);
      expect(status).not.toHaveBeenCalled();
    },
  );

  it('answers 503 with the code the apps read when MAINTENANCE_MODE is true', () => {
    const { next, status, json } = use('true');

    expect(next).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith({
      statusCode: 503,
      code: 'MAINTENANCE',
      message: 'Application en maintenance — réessaie plus tard',
    });
  });
});
