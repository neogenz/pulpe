import { HttpStatus, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
} from 'node:crypto';
import { BusinessException } from '@common/exceptions/business.exception';
import {
  ERROR_DEFINITIONS,
  type ErrorDefinition,
} from '@common/constants/error-definitions';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { sanitizeLogTechnicalValue } from '@common/utils/log-anonymization';
import {
  fetchAllPages,
  fetchRowsByParentIds,
} from '@common/utils/postgrest-pagination';
import { parseRpcPayload } from '@common/utils/rpc-payload';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import { DEMO_CLIENT_KEY_BUFFER } from '../../domain/encryption.constants';
import type {
  EncryptionPort,
  VaultOwner,
} from '../../domain/ports/encryption.port';
import { SupabaseEncryptionKeyRepository } from '../persistence/supabase-encryption-key.repository';
import {
  ENCRYPTED_TABLES,
  rekeyPayloadSchema,
  type EncryptedRow,
} from '../persistence/schemas/rpc-payload.schemas';
import { ClsService } from 'nestjs-cls';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const KEY_LENGTH = 32;
const SALT_LENGTH = 16;
const KDF_ITERATIONS = 600_000;
const HKDF_DIGEST = 'sha256';
const DEK_CACHE_TTL_MS = 5 * 60 * 1000;
const VAULT_VALIDATION_CONTEXT_KEY = 'encryption.validatedVaultCacheKey';
const MAX_WRONG_KEYS = 5;
const WRONG_KEYS_WINDOW_MS = 60_000;

// The code of the request limiter, which the apps already know: iOS takes any
// other one for a wrong key and turns Face ID off.
const TOO_MANY_WRONG_KEYS: ErrorDefinition = {
  code: 'HTTP_429',
  message: () => 'Too many wrong client keys',
  httpStatus: HttpStatus.TOO_MANY_REQUESTS,
};

// Base32 alphabet (RFC 4648, no padding) — avoids 0/O and 1/l ambiguity
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

interface CachedDEK {
  dek: Buffer;
  expiry: number;
}

const safeErrorType = (error: unknown): string =>
  sanitizeLogTechnicalValue(error instanceof Error ? error.name : undefined) ??
  'UnknownError';

@Injectable()
export class AesGcmCryptoService implements EncryptionPort {
  readonly #masterKey: Buffer;
  readonly #wrappingKey: Buffer;
  readonly #dekCache = new Map<string, CachedDEK>();
  /** Per user, when each key that has not opened the vault was first seen. */
  readonly #wrongKeys = new Map<string, Map<string, number>>();
  /** Each request has its own buffer: once accepted, it can finish. */
  readonly #acceptedKeys = new WeakSet<Buffer>();
  readonly #repository: SupabaseEncryptionKeyRepository;

  constructor(
    @InjectPinoLogger(AesGcmCryptoService.name)
    private readonly logger: InfoLogger,
    configService: ConfigService,
    repository: SupabaseEncryptionKeyRepository,
    @Optional() private readonly cls?: ClsService,
  ) {
    this.#masterKey = Buffer.from(
      configService.get<string>('ENCRYPTION_MASTER_KEY') ?? '',
      'hex',
    );
    // The seed script builds this service without the environment schema: a bad
    // key would encrypt the whole seed with a key the API then refuses.
    if (this.#masterKey.length !== KEY_LENGTH) {
      throw new Error('ENCRYPTION_MASTER_KEY must be 32 bytes');
    }
    // Absent while MCP is off outside production (environment schema); wrapping
    // then refuses in #requireWrappingKey. Tests build the service by hand.
    this.#wrappingKey = Buffer.from(
      configService.get<string>('MCP_WRAPPING_KEY') ?? '',
      'hex',
    );
    this.#repository = repository;
  }

  wrapSecret(secret: Buffer): string {
    return this.wrapDEK(secret, this.#requireWrappingKey());
  }

  unwrapSecret(wrapped: string): Buffer {
    return this.unwrapDEK(wrapped, this.#requireWrappingKey());
  }

  #requireWrappingKey(): Buffer {
    if (this.#wrappingKey.length !== KEY_LENGTH) {
      throw new Error('MCP_WRAPPING_KEY must be 32 bytes');
    }
    return this.#wrappingKey;
  }

  encryptAmount(amount: number, dek: Buffer): string {
    return seal(Buffer.from(amount.toString(), 'utf8'), dek);
  }

  decryptAmount(ciphertext: string, dek: Buffer): number {
    const value = parseFloat(unseal(ciphertext, dek).toString('utf8'));
    if (Number.isNaN(value)) {
      throw new Error('Decrypted amount is not a valid number');
    }
    return value;
  }

  tryDecryptAmount<Fallback extends number | null>(
    ciphertext: string | null,
    dek: Buffer,
    fallback: Fallback,
  ): number | Fallback {
    if (!ciphertext) return fallback;
    try {
      return this.decryptAmount(ciphertext, dek);
    } catch (error) {
      // Always use fallback, never throw - this prevents cascading failures
      // when data was encrypted with a different key (e.g., after password change
      // or salt rotation without re-encryption)
      this.logger.warn(
        {
          op: 'crypto.decrypt.fallback',
          severity: 'critical',
          errorType: safeErrorType(error),
          ciphertextLength: ciphertext.length,
        },
        'Decryption failed, using fallback amount — possible cross-DEK ciphertext or tamper',
      );
      return fallback;
    }
  }

  decryptRowAmountFields<
    T extends { amount: string | null; original_amount: string | null },
  >(
    row: T,
    dek: Buffer,
  ): Omit<T, 'amount' | 'original_amount'> & {
    amount: number;
    original_amount: number | null;
  } {
    return {
      ...row,
      amount: this.tryDecryptAmount(row.amount, dek, 0),
      original_amount: this.tryDecryptAmount(row.original_amount, dek, null),
    };
  }

  /**
   * Keyed fingerprints (HMAC-SHA256, hex) for one user. The key derives from
   * the master key alone, not from the DEK: a PIN change rekeys every amount
   * but must not make already-imported operations look new again.
   */
  fingerprints(userId: string, materials: readonly string[]): string[] {
    const key = Buffer.from(
      hkdfSync(
        HKDF_DIGEST,
        this.#masterKey,
        Buffer.alloc(0),
        `pulpe-fingerprint-${userId}`,
        KEY_LENGTH,
      ),
    );
    try {
      return materials.map((material) =>
        createHmac('sha256', key).update(material, 'utf8').digest('hex'),
      );
    } finally {
      key.fill(0);
    }
  }

  async ensureUserDEK(userId: string, clientKey: Buffer): Promise<Buffer> {
    const cacheKey = this.#buildCacheKey(userId, clientKey);
    const cached = this.#admitKey(userId, clientKey);
    if (cached && this.#isValidatedInCurrentRequest(cacheKey)) return cached;

    const row = await this.#ensureUserSalt(userId);
    if (
      cached &&
      row.key_check &&
      this.validateKeyCheck(row.key_check, cached)
    ) {
      this.#markValidatedInCurrentRequest(cacheKey);
      return cached;
    }

    this.#evictCachedDEK(cacheKey);
    const dek = this.#openVault(userId, clientKey, row);
    if (!dek) {
      throw new BusinessException(
        ERROR_DEFINITIONS.ENCRYPTION_KEY_CHECK_FAILED,
      );
    }
    this.#markValidatedInCurrentRequest(cacheKey);
    return dek;
  }

  async getUserDEK(userId: string, clientKey: Buffer): Promise<Buffer> {
    const cached = this.#admitKey(userId, clientKey);
    if (cached) return cached;

    const refused = (reason: string) =>
      new BusinessException(
        ERROR_DEFINITIONS.ENCRYPTION_KEY_CHECK_FAILED,
        undefined,
        { userId, operation: `getUserDEK.${reason}` },
      );
    const row = await this.#repository.findSaltByUserId(userId);
    if (!row) throw refused('no_key_row');

    // No canary yet (vault being set up): tolerated, but never cached.
    if (!row.key_check) return this.#deriveDEK(clientKey, row.salt, userId);

    const dek = this.#openVault(userId, clientKey, row);
    if (!dek) throw refused('key_check_failed');
    return dek;
  }

  async ensureDemoUserDEK(userId: string): Promise<Buffer> {
    const cached = this.#cachedDEK(
      this.#buildCacheKey(userId, DEMO_CLIENT_KEY_BUFFER),
    );
    if (cached) return cached;

    const row = await this.#ensureUserSalt(userId);
    if (row.key_check) {
      const dek = this.#openVault(userId, DEMO_CLIENT_KEY_BUFFER, row);
      if (dek) return dek;
      throw new BusinessException(
        ERROR_DEFINITIONS.ENCRYPTION_KEY_CHECK_FAILED,
      );
    }

    const dek = this.#deriveDEK(DEMO_CLIENT_KEY_BUFFER, row.salt, userId);
    await this.#repository.updateKeyCheckIfNull(
      userId,
      this.generateKeyCheck(dek),
    );
    this.#cacheDEK(userId, DEMO_CLIENT_KEY_BUFFER, dek);
    return dek;
  }

  getDekFor({ id, clientKey }: VaultOwner): Promise<Buffer> {
    return this.getUserDEK(id, clientKey);
  }

  ensureDekFor({ id, clientKey }: VaultOwner): Promise<Buffer> {
    return this.ensureUserDEK(id, clientKey);
  }

  async getUserSalt(
    userId: string,
  ): Promise<{ salt: string; kdfIterations: number; hasRecoveryKey: boolean }> {
    const row = await this.#repository.findByUserId(userId);
    const { salt } = row ?? (await this.#ensureUserSalt(userId));
    return {
      salt,
      kdfIterations: KDF_ITERATIONS,
      hasRecoveryKey: !!row?.wrapped_dek,
    };
  }

  generateRecoveryKey(): { raw: Buffer; formatted: string } {
    const raw = randomBytes(KEY_LENGTH);
    const formatted = formatRecoveryKey(encodeBase32(raw));
    return { raw, formatted };
  }

  wrapDEK(dek: Buffer, recoveryKey: Buffer): string {
    return seal(dek, recoveryKey);
  }

  unwrapDEK(wrappedDEK: string, recoveryKey: Buffer): Buffer {
    const dek = unseal(wrappedDEK, recoveryKey);
    if (dek.length !== KEY_LENGTH) {
      throw new Error('Unwrapped DEK has invalid length');
    }
    return dek;
  }

  generateKeyCheck(dek: Buffer): string {
    return this.encryptAmount(0, dek);
  }

  validateKeyCheck(keyCheck: string, dek: Buffer): boolean {
    try {
      this.decryptAmount(keyCheck, dek);
      return true;
    } catch {
      return false;
    }
  }

  async verifyExistingKeyCheck(
    userId: string,
    clientKey: Buffer,
  ): Promise<boolean> {
    this.#admitKey(userId, clientKey);
    const row = await this.#repository.findByUserId(userId);
    return row !== null && this.#openVault(userId, clientKey, row) !== null;
  }

  async createRecoveryKey(
    userId: string,
    clientKey: Buffer,
    supabase: AuthenticatedSupabaseClient,
  ): Promise<{ formatted: string }> {
    const existing = await this.#repository.findByUserId(userId);
    if (!existing) {
      throw new BusinessException(
        ERROR_DEFINITIONS.ENCRYPTION_KEY_CHECK_FAILED,
      );
    }

    const isInitialSetup = existing.key_check === null;
    if (
      isInitialSetup &&
      (existing.wrapped_dek !== null ||
        (await this.#hasEncryptedUserData(userId, supabase)))
    ) {
      throw new BusinessException(
        ERROR_DEFINITIONS.ENCRYPTION_KEY_CHECK_FAILED,
      );
    }

    const dek = isInitialSetup
      ? this.#deriveDEK(clientKey, existing.salt, userId)
      : await this.ensureUserDEK(userId, clientKey);
    const { raw, formatted } = this.generateRecoveryKey();

    try {
      const wrappedDEK = this.wrapDEK(dek, raw);
      const wasUpdated = isInitialSetup
        ? await this.#repository.initializeVaultIfEmpty(
            userId,
            this.generateKeyCheck(dek),
            wrappedDEK,
          )
        : await this.#repository.updateWrappedDEKIfNull(userId, wrappedDEK);

      if (!wasUpdated) {
        throw new BusinessException(
          ERROR_DEFINITIONS.RECOVERY_KEY_ALREADY_EXISTS,
        );
      }

      if (isInitialSetup) {
        this.#cacheDEK(userId, clientKey, dek);
      }
    } finally {
      raw.fill(0);
    }

    return { formatted };
  }

  async regenerateRecoveryKey(
    userId: string,
    clientKey: Buffer,
  ): Promise<{ formatted: string }> {
    const dek = await this.ensureUserDEK(userId, clientKey);
    const { raw, formatted } = this.generateRecoveryKey();

    try {
      const wrappedDEK = this.wrapDEK(dek, raw);
      await this.#repository.updateWrappedDEK(userId, wrappedDEK);
    } finally {
      raw.fill(0);
    }

    return { formatted };
  }

  async recoverWithKey(
    userId: string,
    recoveryKeyFormatted: string,
    newClientKey: Buffer,
    supabase: AuthenticatedSupabaseClient,
  ): Promise<void> {
    const row = await this.#repository.findByUserId(userId);
    if (!row?.wrapped_dek) {
      throw new BusinessException(
        ERROR_DEFINITIONS.RECOVERY_KEY_NOT_CONFIGURED,
        undefined,
        { userId, operation: 'recover.no_wrapped_dek' },
      );
    }

    const { recoveryKey, dek: oldDek } = this.#unwrapWithRecoveryKey(
      userId,
      row.wrapped_dek,
      recoveryKeyFormatted,
      'recover',
    );
    // Same salt: the client derived newClientKey with it.
    const newDek = this.#deriveDEK(newClientKey, row.salt, userId);

    try {
      // Wrapped again with the recovery key just used: the client asks for a
      // new one right after.
      await this.#rekeyVault('recover', {
        userId,
        oldDek,
        newDek,
        oldWrappedDEK: row.wrapped_dek,
        recoveryKey,
        supabase,
      });
    } finally {
      recoveryKey.fill(0);
      oldDek.fill(0);
      newDek.fill(0);
    }
  }

  async verifyRecoveryKey(
    userId: string,
    recoveryKeyFormatted: string,
  ): Promise<void> {
    const row = await this.#repository.findByUserId(userId);
    if (!row?.wrapped_dek) {
      throw new BusinessException(
        ERROR_DEFINITIONS.RECOVERY_KEY_NOT_CONFIGURED,
        undefined,
        { userId, operation: 'verify_recovery_key.not_configured' },
      );
    }

    const trimmedKey = recoveryKeyFormatted.trim();
    if (!trimmedKey) {
      throw new BusinessException(
        ERROR_DEFINITIONS.RECOVERY_KEY_INVALID,
        undefined,
        { userId, operation: 'verify_recovery_key.empty_key' },
      );
    }

    const { recoveryKey, dek } = this.#unwrapWithRecoveryKey(
      userId,
      row.wrapped_dek,
      trimmedKey,
      'verify_recovery_key',
    );
    recoveryKey.fill(0);
    dek.fill(0);
  }

  async changePinRekey(
    userId: string,
    oldClientKey: Buffer,
    newClientKey: Buffer,
    supabase: AuthenticatedSupabaseClient,
  ): Promise<{ keyCheck: string; recoveryKey: string }> {
    const refused = (
      definition: ErrorDefinition,
      reason: string,
    ): BusinessException =>
      new BusinessException(definition, undefined, {
        userId,
        operation: `change_pin.${reason}`,
      });

    this.#admitKey(userId, oldClientKey);
    const row = await this.#repository.findByUserId(userId);
    if (!row) {
      throw refused(
        ERROR_DEFINITIONS.ENCRYPTION_KEY_CHECK_FAILED,
        'missing_encryption_row',
      );
    }

    const oldDek = this.#deriveDEK(oldClientKey, row.salt, userId);
    let newDek: Buffer | null = null;
    let recoveryKey: Buffer | null = null;

    try {
      // Check same-key BEFORE key verification — prevents oracle: if checked after,
      // {old=X, new=X} would return ENCRYPTION_SAME_KEY when X is correct vs
      // ENCRYPTION_KEY_CHECK_FAILED when wrong, leaking PIN validity.
      if (oldClientKey.equals(newClientKey)) {
        throw refused(
          ERROR_DEFINITIONS.ENCRYPTION_SAME_KEY,
          'same_key_rejected',
        );
      }
      if (!row.key_check) {
        throw refused(
          ERROR_DEFINITIONS.ENCRYPTION_KEY_CHECK_FAILED,
          'key_check_not_initialized',
        );
      }
      if (!this.validateKeyCheck(row.key_check, oldDek)) {
        throw refused(
          ERROR_DEFINITIONS.ENCRYPTION_KEY_CHECK_FAILED,
          'key_check_failed',
        );
      }

      newDek = this.#deriveDEK(newClientKey, row.salt, userId);
      const { raw, formatted } = this.generateRecoveryKey();
      recoveryKey = raw;
      const keyCheck = await this.#rekeyVault('change_pin', {
        userId,
        oldDek,
        newDek,
        oldWrappedDEK: row.wrapped_dek,
        recoveryKey,
        supabase,
      });
      return { keyCheck, recoveryKey: formatted };
    } finally {
      oldDek.fill(0);
      newDek?.fill(0);
      recoveryKey?.fill(0);
    }
  }

  /** Opens the stored key with a recovery key. The caller wipes both buffers. */
  #unwrapWithRecoveryKey(
    userId: string,
    wrappedDEK: string,
    recoveryKeyFormatted: string,
    flow: 'recover' | 'verify_recovery_key',
  ): { recoveryKey: Buffer; dek: Buffer } {
    const invalid = (reason: string, cause?: unknown) =>
      new BusinessException(
        ERROR_DEFINITIONS.RECOVERY_KEY_INVALID,
        undefined,
        { userId, operation: `${flow}.${reason}` },
        cause === undefined ? undefined : { cause },
      );

    let recoveryKey: Buffer;
    try {
      recoveryKey = decodeBase32(recoveryKeyFormatted.replace(/-/g, ''));
    } catch (error) {
      throw invalid('decode_failed', error);
    }
    if (recoveryKey.length !== KEY_LENGTH) throw invalid('invalid_length');

    try {
      return { recoveryKey, dek: this.unwrapDEK(wrappedDEK, recoveryKey) };
    } catch (error) {
      recoveryKey.fill(0);
      throw invalid('unwrap_failed', error);
    }
  }

  /**
   * Moves the whole vault to `newDek`, then stores it wrapped with
   * `recoveryKey`. `wrapped_dek` is null during the rekey: a leaked recovery
   * key opens nothing in that window. Returns the new key check.
   */
  async #rekeyVault(
    flow: 'recover' | 'change_pin',
    vault: {
      userId: string;
      oldDek: Buffer;
      newDek: Buffer;
      oldWrappedDEK: string | null;
      recoveryKey: Buffer;
      supabase: AuthenticatedSupabaseClient;
    },
  ): Promise<string> {
    const { userId, oldDek, newDek, oldWrappedDEK, recoveryKey, supabase } =
      vault;
    this.#invalidateUserDEKCache(userId);
    // The vault was just opened: the new key must not pay for earlier mistakes.
    this.#wrongKeys.delete(userId);
    await this.#repository.updateWrappedDEK(userId, null);

    let keyCheck: string;
    try {
      keyCheck = await this.reEncryptAllUserData(
        userId,
        oldDek,
        newDek,
        supabase,
      );
    } catch (rekeyError) {
      try {
        await this.#repository.updateWrappedDEK(userId, oldWrappedDEK);
      } catch (restoreError) {
        this.logger.warn(
          {
            userId,
            operation: `${flow}.restore_wrapped_dek_failed`,
            errorType: safeErrorType(restoreError),
          },
          'Failed to restore wrapped_dek after rekey failure — stuck at null until recovery key regeneration',
        );
      }
      throw rekeyError;
    }

    // The data now reads with newDek only. A concurrent request may have cached
    // the old key during the rekey: evict it even if the wrap below fails.
    this.#invalidateUserDEKCache(userId);

    try {
      await this.#repository.updateWrappedDEK(
        userId,
        this.wrapDEK(newDek, recoveryKey),
      );
    } catch (wrapError) {
      try {
        await this.#repository.updateWrappedDEK(userId, null);
      } catch (nullifyError) {
        this.logger.warn(
          {
            userId,
            operation: `${flow}.nullify_wrapped_dek_failed`,
            errorType: safeErrorType(nullifyError),
          },
          'Failed to nullify wrapped_dek after wrap failure — stale wrapped_dek may remain until recovery key regeneration',
        );
      }
      // The new code works; only the recovery key is missing, which the client
      // asks the user to generate again.
      throw new BusinessException(
        ERROR_DEFINITIONS.ENCRYPTION_REKEY_PARTIAL_FAILURE,
        undefined,
        {
          userId,
          // Both names are the ones the logs always had.
          operation:
            flow === 'recover'
              ? 'recover.recovery_wrap_failed'
              : 'pin_change.recovery_wrap_failed',
        },
        { cause: wrapError },
      );
    }
    return keyCheck;
  }

  async reEncryptAllUserData(
    userId: string,
    oldDek: Buffer,
    newDek: Buffer,
    supabase: AuthenticatedSupabaseClient,
  ): Promise<string> {
    const tables = await this.#readEncryptedData(userId, supabase);
    // Strict: one amount the old key does not open stops the rekey before any write.
    const rekey = (ciphertext: string | null | undefined) =>
      ciphertext
        ? this.encryptAmount(this.decryptAmount(ciphertext, oldDek), newDek)
        : null;

    const payload = parseRpcPayload(
      rekeyPayloadSchema,
      Object.fromEntries(
        tables.map(({ table, columns, rows }) => [
          table,
          rows.map((row) => ({
            id: row.id,
            ...Object.fromEntries(columns.map((c) => [c, rekey(row[c])])),
          })),
        ]),
      ),
      ERROR_DEFINITIONS.ENCRYPTION_REKEY_FAILED,
      { userId, operation: 'rekey.payload_validation_failed' },
    );
    const keyCheck = this.generateKeyCheck(newDek);

    await this.#repository.rekeyUserData(userId, payload, keyCheck);

    this.logger.info(
      {
        userId,
        operation: 'rekey.complete',
        counts: Object.fromEntries(
          tables.map(({ table, rows }) => [table, rows.length]),
        ),
      },
      'All user data re-encrypted',
    );

    return keyCheck;
  }

  async #hasEncryptedUserData(
    userId: string,
    supabase: AuthenticatedSupabaseClient,
  ): Promise<boolean> {
    const tables = await this.#readEncryptedData(userId, supabase);
    return tables.some(({ columns, rows }) =>
      rows.some((row) => columns.some((column) => row[column] !== null)),
    );
  }

  /** Every amount of the user as it is stored. */
  async #readEncryptedData(
    userId: string,
    supabase: AuthenticatedSupabaseClient,
  ) {
    const ownedIds = async (table: 'monthly_budget' | 'template') => {
      const rows = await fetchAllPages((from, to) =>
        supabase
          .from(table)
          .select('id')
          .eq('user_id', userId)
          .order('id', { ascending: true })
          .range(from, to),
      );
      return rows.map((row) => row.id);
    };
    const [budgetIds, templateIds] = await Promise.all([
      ownedIds('monthly_budget'),
      ownedIds('template'),
    ]);
    const scopes = {
      user_id: [userId],
      budget_id: budgetIds,
      template_id: templateIds,
    };

    return Promise.all(
      ENCRYPTED_TABLES.map(async ({ table, scope, columns }) => {
        const names = Object.keys(columns);
        const rows = await fetchRowsByParentIds(
          scopes[scope],
          (ids, from, to) =>
            // A table name read from a list loses the row type.
            supabase
              .from(table as 'budget_line')
              .select(['id', ...names].join(', '))
              .in(scope, ids)
              .order('id', { ascending: true })
              .range(from, to) as unknown as PromiseLike<{
              data: EncryptedRow[] | null;
              error: unknown;
            }>,
        );
        return { table, columns: names, rows };
      }),
    );
  }

  #invalidateUserDEKCache(userId: string): void {
    for (const key of this.#dekCache.keys()) {
      if (key.startsWith(`${userId}:`)) this.#evictCachedDEK(key);
    }
  }

  /**
   * The remembered key, if any. Past the limit even the right one is refused:
   * accepted among refusals, it would give the PIN away. A new key counts as
   * wrong before the vault is read, so that keys sent together do not all pass;
   * `#cacheDEK` takes back the one that opens it.
   */
  #admitKey(userId: string, clientKey: Buffer): Buffer | undefined {
    const cacheKey = this.#buildCacheKey(userId, clientKey);
    const cached = this.#cachedDEK(cacheKey);
    // A request that was refused can still read once its key has been wiped.
    const isWiped = clientKey.every((byte) => byte === 0);
    if (isWiped || this.#acceptedKeys.has(clientKey)) return cached;

    const now = Date.now();
    const wrongKeys = this.#wrongKeys.get(userId) ?? new Map<string, number>();
    for (const [key, firstSeen] of wrongKeys) {
      if (now - firstSeen >= WRONG_KEYS_WINDOW_MS) wrongKeys.delete(key);
    }
    if (!wrongKeys.has(cacheKey) && wrongKeys.size >= MAX_WRONG_KEYS) {
      throw new BusinessException(TOO_MANY_WRONG_KEYS, undefined, {
        userId,
        operation: 'too_many_wrong_keys',
      });
    }
    if (cached) {
      this.#acceptedKeys.add(clientKey);
    } else if (!wrongKeys.has(cacheKey)) {
      this.#wrongKeys.set(userId, wrongKeys.set(cacheKey, now));
    }
    return cached;
  }

  /**
   * The key derived from this client key, or null when it does not open the
   * vault. Only a checked key is cached: a wrong one left behind would be
   * trusted by the next write.
   */
  #openVault(
    userId: string,
    clientKey: Buffer,
    row: { salt: string; key_check: string | null },
  ): Buffer | null {
    const dek = this.#deriveDEK(clientKey, row.salt, userId);
    if (!row.key_check || !this.validateKeyCheck(row.key_check, dek)) {
      dek.fill(0);
      return null;
    }
    this.#cacheDEK(userId, clientKey, dek);
    return dek;
  }

  #cacheDEK(userId: string, clientKey: Buffer, dek: Buffer): void {
    const cacheKey = this.#buildCacheKey(userId, clientKey);
    this.#wrongKeys.get(userId)?.delete(cacheKey);
    this.#acceptedKeys.add(clientKey);
    this.#dekCache.set(cacheKey, {
      dek,
      expiry: Date.now() + DEK_CACHE_TTL_MS,
    });
  }

  #cachedDEK(cacheKey: string): Buffer | undefined {
    const cached = this.#dekCache.get(cacheKey);
    return cached && cached.expiry > Date.now() ? cached.dek : undefined;
  }

  #evictCachedDEK(cacheKey: string): void {
    const cached = this.#dekCache.get(cacheKey);
    cached?.dek.fill(0);
    this.#dekCache.delete(cacheKey);
  }

  #isValidatedInCurrentRequest(cacheKey: string): boolean {
    return (
      this.cls?.isActive() === true &&
      this.cls.get<string>(VAULT_VALIDATION_CONTEXT_KEY) === cacheKey
    );
  }

  #markValidatedInCurrentRequest(cacheKey: string): void {
    if (this.cls?.isActive()) {
      this.cls.set(VAULT_VALIDATION_CONTEXT_KEY, cacheKey);
    }
  }

  #buildCacheKey(userId: string, clientKey: Buffer): string {
    const fingerprint = createHash('sha256').update(clientKey).digest('hex');
    return `${userId}:${fingerprint}`;
  }

  #deriveDEK(clientKey: Buffer, saltHex: string, userId: string): Buffer {
    const ikm = Buffer.concat([clientKey, this.#masterKey]);
    const salt = Buffer.from(saltHex, 'hex');
    const info = `pulpe-dek-${userId}`;
    const derived = hkdfSync(HKDF_DIGEST, ikm, salt, info, KEY_LENGTH);
    // Defense-in-depth: zero the concatenated copy to reduce key material lifetime in memory.
    // The original clientKey and masterKey remain — clientKey is zeroed by ClientKeyCleanupInterceptor.
    ikm.fill(0);
    return Buffer.from(derived);
  }

  async #ensureUserSalt(userId: string) {
    const existing = await this.#repository.findSaltByUserId(userId);
    if (existing) return existing;

    await this.#repository.upsertSalt(
      userId,
      randomBytes(SALT_LENGTH).toString('hex'),
      KDF_ITERATIONS,
    );

    // Re-read to get the winning salt (in case of concurrent insert)
    const winner = await this.#repository.findSaltByUserId(userId);
    if (!winner) {
      throw new BusinessException(
        ERROR_DEFINITIONS.INTERNAL_SERVER,
        undefined,
        { userId, operation: 'ensure_salt.race_lost' },
      );
    }
    return winner;
  }
}

/** base64(IV | tag | ciphertext): the layout of every stored amount and wrapped key. */
function seal(plaintext: Buffer, key: Buffer): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
}

function unseal(sealed: string, key: Buffer): Buffer {
  const payload = Buffer.from(sealed, 'base64');
  const iv = payload.subarray(0, IV_LENGTH);
  const authTag = payload.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
  const encrypted = payload.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

  const decipher = createDecipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

function encodeBase32(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let result = '';

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      result += BASE32_ALPHABET[(value >>> bits) & 0x1f];
    }
  }
  if (bits > 0) {
    result += BASE32_ALPHABET[(value << (5 - bits)) & 0x1f];
  }
  return result;
}

function decodeBase32(encoded: string): Buffer {
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const char of encoded.toUpperCase()) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) {
      throw new Error(`Invalid base32 character: ${char}`);
    }
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >>> bits) & 0xff);
    }
  }
  return Buffer.from(bytes);
}

function formatRecoveryKey(base32: string): string {
  const groups: string[] = [];
  for (let i = 0; i < base32.length; i += 4) {
    groups.push(base32.slice(i, i + 4));
  }
  return groups.join('-');
}
