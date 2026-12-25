import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DERIVE_CLIENT_KEY } from './crypto.utils';
import { EncryptionApi } from './encryption-api';

/** From the vault code someone types to the client key that opens their data. */
@Service()
export class VaultCodeService {
  readonly #api = inject(EncryptionApi);
  readonly #deriveClientKey = inject(DERIVE_CLIENT_KEY);

  /** The key of this code, right or wrong: nobody has checked it yet. */
  async deriveKey(vaultCode: string): Promise<string> {
    const { salt, kdfIterations } = await firstValueFrom(this.#api.getSalt$());
    return this.#deriveClientKey(vaultCode, salt, kdfIterations);
  }

  /** The key of this code once the server recognised it; throws its refusal. */
  async verify(vaultCode: string): Promise<string> {
    const clientKeyHex = await this.deriveKey(vaultCode);
    await firstValueFrom(this.#api.validateKey$(clientKeyHex));
    return clientKeyHex;
  }
}
