import { Service, inject } from '@angular/core';
import { type Observable } from 'rxjs';
import {
  type EncryptionValidateKeyRequest,
  type EncryptionVerifyRecoveryKeyRequest,
  encryptionSaltResponseSchema,
  encryptionSetupRecoveryResponseSchema,
  encryptionValidateKeyRequestSchema,
  encryptionVerifyRecoveryKeyRequestSchema,
  encryptionRecoverRequestSchema,
  encryptionRecoverResponseSchema,
  encryptionChangePinRequestSchema,
  encryptionChangePinResponseSchema,
} from 'pulpe-shared';
import { ApiClient } from '@core/api/api-client';

@Service()
export class EncryptionApi {
  readonly #api = inject(ApiClient);

  getSalt$() {
    return this.#api.get$('/encryption/salt', encryptionSaltResponseSchema);
  }

  /**
   * Validates the client key against the stored key_check.
   * Fails closed when no key_check has been initialized.
   */
  validateKey$(clientKeyHex: string): Observable<void> {
    return this.#api.postVoid$<EncryptionValidateKeyRequest>(
      '/encryption/validate-key',
      { clientKey: clientKeyHex },
      encryptionValidateKeyRequestSchema,
    );
  }

  verifyRecoveryKey$(recoveryKey: string): Observable<void> {
    return this.#api.postVoid$<EncryptionVerifyRecoveryKeyRequest>(
      '/encryption/verify-recovery-key',
      { recoveryKey },
      encryptionVerifyRecoveryKeyRequestSchema,
    );
  }

  setupRecoveryKey$() {
    return this.#api.post$(
      '/encryption/setup-recovery',
      {},
      encryptionSetupRecoveryResponseSchema,
    );
  }

  regenerateRecoveryKey$() {
    return this.#api.post$(
      '/encryption/regenerate-recovery',
      {},
      encryptionSetupRecoveryResponseSchema,
    );
  }

  recover$(recoveryKey: string, newClientKeyHex: string) {
    return this.#api.post$(
      '/encryption/recover',
      { recoveryKey, newClientKey: newClientKeyHex },
      encryptionRecoverResponseSchema,
      encryptionRecoverRequestSchema,
    );
  }

  changePin$(oldClientKey: string, newClientKey: string) {
    return this.#api.post$(
      '/encryption/change-pin',
      { oldClientKey, newClientKey },
      encryptionChangePinResponseSchema,
      encryptionChangePinRequestSchema,
    );
  }
}
