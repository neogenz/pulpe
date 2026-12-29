import { describe, expect, it } from 'bun:test';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { lastValueFrom, of, throwError, type Observable } from 'rxjs';
import { ClientKeyCleanupInterceptor } from './client-key-cleanup.interceptor';

describe('ClientKeyCleanupInterceptor', () => {
  it.each<[string, Observable<string>, string]>([
    ['answered', of('ok'), 'ok'],
    ['failed', throwError(() => 'refused'), 'refused'],
  ])(
    'wipes the vault key once the request has %s, not before',
    async (_case, answer, outcome) => {
      const clientKey = Buffer.alloc(32, 7);
      const context = new ExecutionContextHost([{ user: { clientKey } }]);

      const response = new ClientKeyCleanupInterceptor().intercept(context, {
        handle: () => answer,
      });
      expect(clientKey).toEqual(Buffer.alloc(32, 7));

      expect(
        await lastValueFrom(response).catch((error: unknown) => error),
      ).toBe(outcome);
      expect(clientKey).toEqual(Buffer.alloc(32));
    },
  );
});
