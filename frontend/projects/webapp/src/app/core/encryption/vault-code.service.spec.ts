import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DERIVE_CLIENT_KEY } from './crypto.utils';
import { EncryptionApi } from './encryption-api';
import { VaultCodeService } from './vault-code.service';

describe('VaultCodeService', () => {
  const api = {
    getSalt$: vi.fn(() => of({ salt: 'ab', kdfIterations: 7 })),
    validateKey$: vi.fn(),
  };
  const derive = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    derive.mockResolvedValue('the-key');
    TestBed.configureTestingModule({
      providers: [
        { provide: EncryptionApi, useValue: api },
        { provide: DERIVE_CLIENT_KEY, useValue: derive },
      ],
    });
  });

  it('derives the key with the salt of the account, without asking the server to check it', async () => {
    await expect(
      TestBed.inject(VaultCodeService).deriveKey('1234'),
    ).resolves.toBe('the-key');

    expect(derive).toHaveBeenCalledWith('1234', 'ab', 7);
    expect(api.validateKey$).not.toHaveBeenCalled();
  });

  it('gives the key only once the server recognised it', async () => {
    api.validateKey$.mockReturnValueOnce(of(undefined));
    const service = TestBed.inject(VaultCodeService);

    await expect(service.verify('1234')).resolves.toBe('the-key');
    expect(api.validateKey$).toHaveBeenCalledExactlyOnceWith('the-key');

    const refusal = new Error('wrong code');
    api.validateKey$.mockReturnValueOnce(throwError(() => refusal));
    await expect(service.verify('9999')).rejects.toBe(refusal);
  });
});
