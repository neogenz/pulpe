import { TestBed } from '@angular/core/testing';
import { provideApiForTest, testRoutes } from '@app/testing/api-testing';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { EncryptionApi } from './encryption-api';

const CLIENT_KEY = 'ab'.repeat(32);
const RECOVERY_KEY = 'ABCD-EFGH-IJKL-MNOP';

describe('EncryptionApi', () => {
  let api: EncryptionApi;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideApiForTest()] });
    api = TestBed.inject(EncryptionApi);
  });

  testRoutes([
    {
      call: () => api.getSalt$(),
      sends: 'GET /encryption/salt',
      answer: {
        salt: 'c0ffee',
        kdfIterations: 600000,
        hasRecoveryKey: false,
      },
    },
    {
      call: () => api.validateKey$(CLIENT_KEY),
      sends: 'POST /encryption/validate-key',
      body: { clientKey: CLIENT_KEY },
      answer: null,
    },
    {
      call: () => api.setupRecoveryKey$(),
      sends: 'POST /encryption/setup-recovery',
      body: {},
      answer: { recoveryKey: RECOVERY_KEY },
    },
    {
      call: () => api.regenerateRecoveryKey$(),
      sends: 'POST /encryption/regenerate-recovery',
      body: {},
      answer: { recoveryKey: RECOVERY_KEY },
    },
    {
      call: () => api.recover$(RECOVERY_KEY, CLIENT_KEY),
      sends: 'POST /encryption/recover',
      body: { recoveryKey: RECOVERY_KEY, newClientKey: CLIENT_KEY },
      answer: { success: true },
    },
  ]);

  it.each([
    ['validateKey$', () => api.validateKey$('not-a-key')],
    ['recover$', () => api.recover$(RECOVERY_KEY, 'not-a-key')],
  ])('%s refuses a malformed key before any request', async (_, call) => {
    await expect(firstValueFrom<unknown>(call())).rejects.toMatchObject({
      code: 'ZOD_PARSE_ERROR',
    });
  });
});
