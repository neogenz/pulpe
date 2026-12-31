import {
  afterEach,
  describe,
  expect,
  it,
  mock,
  setSystemTime,
  spyOn,
} from 'bun:test';
import { randomBytes } from 'node:crypto';
import type { ClsService } from 'nestjs-cls';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import {
  createMockConfigService,
  createMockPinoLogger,
} from '@/test/test-mocks';
import type { SupabaseEncryptionKeyRepository } from '../persistence/supabase-encryption-key.repository';
import { AesGcmCryptoService } from './aes-gcm.crypto-service';

const USER = 'test-user-123';
/** What an app derives from the PIN code and sends with each request. */
const CLIENT_KEY = randomBytes(32);
const NEW_CLIENT_KEY = randomBytes(32);
const MASTER_KEY = 'a1'.repeat(32);
const SALT = 'ab'.repeat(16);
const RECOVERY_KEY_FORMAT = /^[A-Z2-7]{4}(-[A-Z2-7]{4})+$/;
const KEY_REFUSED = { code: 'ERR_ENCRYPTION_KEY_CHECK_FAILED' };
const TOO_MANY_KEYS = { code: 'HTTP_429', status: 429 };

const uuid = (index: number) =>
  `00000000-0000-4000-8000-${index.toString(16).padStart(12, '0')}`;
const isWiped = (key: Buffer) => key.every((byte) => byte === 0);

interface KeyRow {
  salt: string;
  wrapped_dek: string | null;
  key_check: string | null;
}

/** The key row of one user: a write is read back, as from the table. */
function keyRepository(initial: Partial<KeyRow> | null) {
  let row: KeyRow | null = initial && {
    salt: SALT,
    wrapped_dek: null,
    key_check: null,
    ...initial,
  };
  const write = (change: Partial<KeyRow>) => {
    row = { ...row!, ...change };
  };
  return {
    read: () => row,
    findSaltByUserId: mock(async (_userId: string) => row),
    findByUserId: mock(async (_userId: string) => row),
    upsertSalt: mock(async (_userId: string, salt: string) => {
      write({ salt, wrapped_dek: null, key_check: null });
    }),
    updateWrappedDEK: mock(async (_userId: string, wrappedDek: string | null) =>
      write({ wrapped_dek: wrappedDek }),
    ),
    updateWrappedDEKIfNull: mock(
      async (_userId: string, wrappedDek: string) => {
        if (row!.wrapped_dek) return false;
        write({ wrapped_dek: wrappedDek });
        return true;
      },
    ),
    updateKeyCheckIfNull: mock(async (_userId: string, keyCheck: string) =>
      write({ key_check: keyCheck }),
    ),
    initializeVaultIfEmpty: mock(
      async (_userId: string, keyCheck: string, wrappedDek: string) => {
        write({ key_check: keyCheck, wrapped_dek: wrappedDek });
        return true;
      },
    ),
    rekeyUserData: mock(
      async (
        _userId: string,
        _payload: Record<string, Record<string, string | null>[]>,
        keyCheck: string,
      ) => write({ key_check: keyCheck }),
    ),
  };
}

type Tables = Record<string, Record<string, unknown>[]>;

/** Filters and pages `tables`. The page that starts at `failure.from` has no rows. */
function dataClient(
  tables: Tables = {},
  failure?: { from: number; error: Error | null },
): AuthenticatedSupabaseClient {
  const from = (table: string) => {
    let rows = tables[table] ?? [];
    let isOrdered = false;
    const keep = (column: string, values: unknown[]) => {
      rows = rows.filter((row) => values.includes(row[column]));
      return request;
    };
    const request = {
      select: () => request,
      eq: (column: string, value: unknown) => keep(column, [value]),
      in: keep,
      order: () => {
        isOrdered = true;
        return request;
      },
      range: async (start: number, end: number) => {
        if (!isOrdered) throw new Error('A paged read needs an order');
        return failure?.from === start
          ? { data: null, error: failure.error }
          : { data: rows.slice(start, end + 1), error: null };
      },
    };
    return request;
  };
  return { from } as unknown as AuthenticatedSupabaseClient;
}

function build({
  row = {},
  masterKey = MASTER_KEY,
  wrappingKey = 'cd'.repeat(32),
  cls,
}: {
  row?: Partial<KeyRow> | null;
  masterKey?: string;
  wrappingKey?: string;
  cls?: ClsService;
} = {}) {
  const keys = keyRepository(row);
  const logger = createMockPinoLogger();
  const service = new AesGcmCryptoService(
    logger,
    createMockConfigService({
      ENCRYPTION_MASTER_KEY: masterKey,
      MCP_WRAPPING_KEY: wrappingKey,
    }),
    keys as unknown as SupabaseEncryptionKeyRepository,
    cls,
  );
  return { service, keys, logger };
}

/** The key check of a vault that opens with `clientKey`. */
async function keyCheckOf(clientKey: Buffer): Promise<string> {
  const { service } = build();
  return service.generateKeyCheck(await service.getUserDEK(USER, clientKey));
}

/** A vault opened by `CLIENT_KEY` that also has a recovery key. */
async function vaultWithRecoveryKey() {
  const vault = build();
  const { formatted } = await vault.service.createRecoveryKey(
    USER,
    CLIENT_KEY,
    dataClient(),
  );
  return { ...vault, recoveryKey: formatted };
}

describe('AesGcmCryptoService', () => {
  it('refuses a master key that is not 32 bytes long', () => {
    expect(() => build({ masterKey: 'a1'.repeat(16) })).toThrow(
      'ENCRYPTION_MASTER_KEY must be 32 bytes',
    );
  });

  // Written once with the code in production: a change of layout, derivation or
  // alphabet that breaks one of these locks people out of their own data.
  it('still opens a vault, an amount and a recovery key stored earlier', async () => {
    const { service } = build({
      row: {
        key_check: 'ZojP79XoyI6s55UzBOcTqTeI75fTlIKrXXl5JVo=',
        wrapped_dek:
          '1egKmrYBiMlevhMqDNOWum6XGXdVDgEamiHjtqHLTu0FObuM1hVHPJ9IwGcN8Drx0sOPA7Kw4M8n87Ru',
      },
    });

    const dek = await service.ensureUserDEK(
      USER,
      Buffer.from('c3'.repeat(32), 'hex'),
    );

    expect(
      service.decryptAmount(
        'knTdpvxfux4L6Pd4m64o3hznMeipeyLJieOB0pfEvsYACHQ=',
        dek,
      ),
    ).toBe(1234.56);
    await service.verifyRecoveryKey(
      USER,
      'F5W6-FTFE-KMNM-PPLT-EF7E-WLJV-BXOJ-4KFI-2XVY-QHF2-35A3-UGB2-EJYQ',
    );
  });

  describe('agent connection secrets', () => {
    it('round-trips a secret, and refuses another wrapping key', () => {
      const secret = randomBytes(32);
      const wrapped = build().service.wrapSecret(secret);

      expect(build().service.unwrapSecret(wrapped)).toEqual(secret);
      expect(() =>
        build({ wrappingKey: '12'.repeat(32) }).service.unwrapSecret(wrapped),
      ).toThrow();
    });

    it('refuses to wrap without a wrapping key', () => {
      expect(() =>
        build({ wrappingKey: '' }).service.wrapSecret(randomBytes(32)),
      ).toThrow('MCP_WRAPPING_KEY');
    });
  });

  describe('fingerprints of imported operations', () => {
    it('gives the same hex value each time, without the material in it', () => {
      const [first] = build().service.fingerprints(USER, ['v1|42.00|Café']);
      const [again] = build().service.fingerprints(USER, ['v1|42.00|Café']);

      expect(first).toMatch(/^[0-9a-f]{64}$/);
      expect(again).toBe(first!);
    });

    it('differs per user, per material and per master key', () => {
      const { service } = build();
      const rotated = build({ masterKey: 'b2'.repeat(32) }).service;

      expect(
        new Set([
          ...service.fingerprints(USER, ['a', 'b']),
          ...service.fingerprints('another-user', ['a']),
          ...rotated.fingerprints(USER, ['a']),
        ]).size,
      ).toBe(4);
    });
  });

  describe('amounts', () => {
    const { service, logger } = build();
    const dek = randomBytes(32);
    const flipByte = (ciphertext: string, index: number) => {
      const bytes = Buffer.from(ciphertext, 'base64');
      bytes[index]! ^= 0xff;
      return bytes.toString('base64');
    };

    it.each([1234.56, 0, 0.01, 99_999.99, -500.25])(
      'reads back %d, encrypted differently each time',
      (amount) => {
        const ciphertext = service.encryptAmount(amount, dek);

        expect(service.decryptAmount(ciphertext, dek)).toBe(amount);
        expect(service.encryptAmount(amount, dek)).not.toBe(ciphertext);
      },
    );

    it.each([
      ['a changed payload', flipByte(service.encryptAmount(100, dek), 28)],
      ['a changed tag', flipByte(service.encryptAmount(100, dek), 12)],
      ['text that is no ciphertext', 'not-valid-base64!!!'],
      ['another key', service.encryptAmount(100, randomBytes(32))],
    ])('refuses %s', (_case, ciphertext) => {
      expect(() => service.decryptAmount(ciphertext, dek)).toThrow();
      expect(service.validateKeyCheck(ciphertext, dek)).toBe(false);
    });

    it('falls back on an unreadable amount, and logs neither the amount nor the raw error', () => {
      const foreign = service.encryptAmount(100, randomBytes(32));

      expect(service.tryDecryptAmount(foreign, dek, 42.5)).toBe(42.5);

      expect(logger.warn.mock.calls).toEqual([
        [
          {
            op: 'crypto.decrypt.fallback',
            severity: 'critical',
            errorType: 'Error',
            ciphertextLength: foreign.length,
          },
          expect.any(String),
        ],
      ]);
    });

    it('takes neither a wrapped key for an amount nor an amount for a key', () => {
      const wrapped = service.wrapDEK(Buffer.from('no number'), dek);
      const amount = service.encryptAmount(100, dek);

      expect(() => service.decryptAmount(wrapped, dek)).toThrow('valid number');
      expect(() => service.unwrapDEK(amount, dek)).toThrow('invalid length');
    });

    it.each([null, ''])(
      'falls back on the absent amount %j silently',
      (absent) => {
        logger.warn.mockClear();

        expect(service.tryDecryptAmount(absent, dek, 0)).toBe(0);
        expect(service.tryDecryptAmount(absent, dek, null)).toBeNull();

        expect(logger.warn).not.toHaveBeenCalled();
      },
    );

    it('decrypts the two amounts of a row, and keeps its other fields', () => {
      const row = {
        id: 'x',
        amount: service.encryptAmount(100, dek),
        original_amount: service.encryptAmount(50, dek),
      };

      expect(service.decryptRowAmountFields(row, dek)).toEqual({
        id: 'x',
        amount: 100,
        original_amount: 50,
      });
    });

    it.each([
      ['empty', null],
      ['unreadable', service.encryptAmount(100, randomBytes(32))],
    ])('reads %s amounts of a row as 0 and null', (_case, stored) => {
      expect(
        service.decryptRowAmountFields(
          { amount: stored, original_amount: stored },
          dek,
        ),
      ).toEqual({ amount: 0, original_amount: null });
    });
  });

  describe('key of a user', () => {
    it('differs between two users with the same client key and salt', async () => {
      const { service } = build();
      const [mine, theirs] = await Promise.all([
        service.getUserDEK(USER, CLIENT_KEY),
        service.getUserDEK('another-user', CLIENT_KEY),
      ]);
      const amount = service.encryptAmount(100, mine);

      expect(() => service.decryptAmount(amount, theirs)).toThrow();
    });

    it('is refused for a write until the vault is set up, and the missing salt is stored', async () => {
      const { service, keys } = build({ row: null });

      await expect(
        service.ensureDekFor({ id: USER, clientKey: CLIENT_KEY }),
      ).rejects.toMatchObject(KEY_REFUSED);

      expect(keys.upsertSalt.mock.calls as unknown[][]).toEqual([
        [USER, expect.stringMatching(/^[0-9a-f]{32}$/), 600_000],
      ]);
    });

    it('names the user in the log context only when the salt cannot be read back', async () => {
      const { service, keys } = build({ row: null });
      keys.upsertSalt.mockImplementation(async () => {});

      await expect(
        service.ensureUserDEK(USER, CLIENT_KEY),
      ).rejects.toMatchObject({
        code: 'ERR_INTERNAL_SERVER',
        message: expect.not.stringContaining(USER),
        loggingContext: { userId: USER, operation: 'ensure_salt.race_lost' },
      });
    });

    it('is refused for a read without a key row, and names the user in the log context only', async () => {
      await expect(
        build({ row: null }).service.getUserDEK(USER, CLIENT_KEY),
      ).rejects.toMatchObject({
        ...KEY_REFUSED,
        message: expect.not.stringContaining(USER),
        loggingContext: { userId: USER, operation: 'getUserDEK.no_key_row' },
      });
    });

    it('lets a repository error through', async () => {
      const { service, keys } = build();
      keys.findSaltByUserId.mockRejectedValue(new Error('connection error'));

      await expect(service.ensureUserDEK(USER, CLIENT_KEY)).rejects.toThrow(
        'connection error',
      );
    });

    it('is checked again at each write outside a request', async () => {
      const { service, keys } = build({
        row: { key_check: await keyCheckOf(CLIENT_KEY) },
      });

      const first = await service.ensureUserDEK(USER, CLIENT_KEY);
      const second = await service.ensureUserDEK(USER, CLIENT_KEY);

      expect(second).toEqual(first);
      expect(keys.findSaltByUserId).toHaveBeenCalledTimes(2);
    });

    it('is checked once per request', async () => {
      const context = new Map<string, unknown>();
      const { service, keys } = build({
        row: { key_check: await keyCheckOf(CLIENT_KEY) },
        cls: {
          isActive: () => true,
          get: (key: string) => context.get(key),
          set: (key: string, value: unknown) => context.set(key, value),
        } as unknown as ClsService,
      });

      await service.ensureUserDEK(USER, CLIENT_KEY);
      await service.ensureUserDEK(USER, CLIENT_KEY);

      expect(keys.findSaltByUserId).toHaveBeenCalledTimes(1);
    });

    it('is wiped and refused once another server changed the vault', async () => {
      const { service, keys } = build({
        row: { key_check: await keyCheckOf(CLIENT_KEY) },
      });
      const dek = await service.ensureUserDEK(USER, CLIENT_KEY);
      await keys.updateKeyCheckIfNull(USER, await keyCheckOf(NEW_CLIENT_KEY));

      await expect(
        service.ensureUserDEK(USER, CLIENT_KEY),
      ).rejects.toMatchObject(KEY_REFUSED);

      expect(isWiped(dek)).toBe(true);
    });

    it('is not trusted by a write after a read refused it', async () => {
      const { service } = build({
        row: { key_check: await keyCheckOf(CLIENT_KEY) },
      });

      await expect(
        service.getDekFor({ id: USER, clientKey: NEW_CLIENT_KEY }),
      ).rejects.toMatchObject({
        ...KEY_REFUSED,
        loggingContext: { operation: 'getUserDEK.key_check_failed' },
      });
      await expect(
        service.ensureUserDEK(USER, NEW_CLIENT_KEY),
      ).rejects.toMatchObject(KEY_REFUSED);
    });

    it('is read but not remembered while the vault is not set up', async () => {
      const { service, keys } = build();
      await service.getUserDEK(USER, CLIENT_KEY);
      await keys.updateKeyCheckIfNull(USER, await keyCheckOf(NEW_CLIENT_KEY));

      await expect(service.getUserDEK(USER, CLIENT_KEY)).rejects.toMatchObject(
        KEY_REFUSED,
      );
    });

    it('stores the key check of a new demo vault', async () => {
      const { service, keys } = build({ row: null });

      const dek = await service.ensureDemoUserDEK(USER);

      expect(service.validateKeyCheck(keys.read()!.key_check!, dek)).toBe(true);
      expect(
        await build({ row: keys.read() }).service.ensureDemoUserDEK(USER),
      ).toEqual(dek);
    });

    it('refuses a demo vault that holds the key check of another key', async () => {
      const { service } = build({
        row: { key_check: await keyCheckOf(CLIENT_KEY) },
      });

      await expect(service.ensureDemoUserDEK(USER)).rejects.toMatchObject(
        KEY_REFUSED,
      );
    });
  });

  describe('number of different keys tried', () => {
    afterEach(() => {
      setSystemTime();
    });

    const openVault = async () =>
      build({ row: { key_check: await keyCheckOf(CLIENT_KEY) } }).service;
    /** The key as another request brings it: each one reads its own header. */
    const rightKey = () => Buffer.from(CLIENT_KEY);
    const wrongKeys = (count: number) =>
      Array.from({ length: count }, () => randomBytes(32));
    const answerOf = (attempt: Promise<unknown>) =>
      attempt.then(
        () => 'opened',
        (error: { code: string }) => error.code,
      );
    const readAll = (service: AesGcmCryptoService, keys: Buffer[]) =>
      Promise.all(keys.map((key) => answerOf(service.getUserDEK(USER, key))));

    type Open = (service: AesGcmCryptoService, key: Buffer) => Promise<unknown>;
    const routes: [string, Open][] = [
      ['a read', (service, key) => service.getUserDEK(USER, key)],
      ['a write', (service, key) => service.ensureUserDEK(USER, key)],
      [
        'the PIN screen',
        (service, key) => service.verifyExistingKeyCheck(USER, key),
      ],
      [
        'the PIN change',
        (service, key) =>
          service.changePinRekey(USER, key, NEW_CLIENT_KEY, dataClient()),
      ],
    ];

    it.each(routes)(
      'counts the keys of %s with the others, and refuses the sixth',
      async (_route, open) => {
        const service = await openVault();
        const [first, ...others] = wrongKeys(6);

        await answerOf(open(service, first));

        expect(await readAll(service, others)).toEqual([
          ...Array(4).fill(KEY_REFUSED.code),
          TOO_MANY_KEYS.code,
        ]);
      },
    );

    it.each(routes)(
      'refuses the right key too on %s, even remembered: its answer would give it away',
      async (_route, open) => {
        const service = await openVault();
        await service.getUserDEK(USER, rightKey());

        await readAll(service, wrongKeys(5));

        await expect(open(service, rightKey())).rejects.toMatchObject(
          TOO_MANY_KEYS,
        );
      },
    );

    it.each([
      ['remembered', true],
      ['not remembered', false],
    ])(
      'lets five through when fifty arrive at once, the right one %s in the middle',
      async (_case, isRemembered) => {
        const service = await openVault();
        if (isRemembered) await service.getUserDEK(USER, rightKey());
        const keys = wrongKeys(50);
        keys[25] = rightKey();

        expect(await readAll(service, keys)).toEqual([
          ...Array(5).fill(KEY_REFUSED.code),
          ...Array(45).fill(TOO_MANY_KEYS.code),
        ]);
      },
    );

    it('counts one old key once, however often a device sends it', async () => {
      const service = await openVault();
      const [oldKey] = wrongKeys(1);

      expect(await readAll(service, Array(50).fill(oldKey))).toEqual(
        Array(50).fill(KEY_REFUSED.code),
      );
      expect(await readAll(service, [rightKey()])).toEqual(['opened']);
    });

    it('does not count a key wiped at the end of its request', async () => {
      const service = await openVault();
      await readAll(service, [Buffer.alloc(32), ...wrongKeys(4)]);

      expect(await readAll(service, wrongKeys(1))).toEqual([KEY_REFUSED.code]);
    });

    it('does not count the right key, whose requests all pass after four mistakes', async () => {
      const service = await openVault();
      await readAll(service, wrongKeys(4));

      expect(
        await readAll(service, Array.from({ length: 10 }, rightKey)),
      ).toEqual(Array(10).fill('opened'));
      expect(await readAll(service, wrongKeys(1))).toEqual([KEY_REFUSED.code]);
    });

    it('does not count the key that has just created the vault', async () => {
      const { service } = build();
      await service.getUserDEK(USER, rightKey());
      await service.createRecoveryKey(USER, rightKey(), dataClient());

      await readAll(service, wrongKeys(5));

      expect(await readAll(service, [rightKey()])).toEqual([
        TOO_MANY_KEYS.code,
      ]);
    });

    it('accepts the new key right after a recovery, despite earlier mistakes', async () => {
      const { service, recoveryKey } = await vaultWithRecoveryKey();
      await readAll(service, wrongKeys(5));

      await service.recoverWithKey(
        USER,
        recoveryKey,
        NEW_CLIENT_KEY,
        dataClient(),
      );

      expect(await readAll(service, [NEW_CLIENT_KEY])).toEqual(['opened']);
    });

    it('accepts keys again a minute after the first mistakes', async () => {
      const service = await openVault();
      const start = new Date('2026-12-31T12:00:00Z');
      setSystemTime(start);
      await readAll(service, wrongKeys(5));

      setSystemTime(new Date(start.getTime() + 59_999));
      expect(await readAll(service, [rightKey()])).toEqual([
        TOO_MANY_KEYS.code,
      ]);

      setSystemTime(new Date(start.getTime() + 60_000));
      expect(await readAll(service, [rightKey()])).toEqual(['opened']);
    });

    it('leaves the other users alone', async () => {
      const service = await openVault();
      await readAll(service, wrongKeys(6));

      await expect(
        service.getUserDEK('another-user', rightKey()),
      ).rejects.toMatchObject(KEY_REFUSED);
    });

    it.each([
      ['new', false],
      ['remembered', true],
    ])(
      'lets a request finish once its %s key was accepted, even when the key is no longer remembered',
      async (_case, isRemembered) => {
        const service = await openVault();
        const start = new Date('2026-12-31T12:00:00Z');
        setSystemTime(start);
        if (isRemembered) await service.getUserDEK(USER, rightKey());
        const requestKey = rightKey();
        await service.getUserDEK(USER, requestKey);
        setSystemTime(new Date(start.getTime() + 5 * 60_000));

        await readAll(service, wrongKeys(5));

        expect(await answerOf(service.ensureUserDEK(USER, requestKey))).toBe(
          'opened',
        );
        expect(await answerOf(service.getUserDEK(USER, requestKey))).toBe(
          'opened',
        );
      },
    );
  });

  describe('getUserSalt', () => {
    it.each([
      ['without a recovery key', null, false],
      ['with a recovery key', 'wrapped', true],
    ])('returns the stored salt %s', async (_case, wrapped, expected) => {
      expect(
        await build({ row: { wrapped_dek: wrapped } }).service.getUserSalt(
          USER,
        ),
      ).toEqual({
        salt: SALT,
        kdfIterations: 600_000,
        hasRecoveryKey: expected,
      });
    });

    it('stores a new salt when there is none', async () => {
      const { service, keys } = build({ row: null });

      expect(await service.getUserSalt(USER)).toEqual({
        salt: keys.upsertSalt.mock.calls[0]![1],
        kdfIterations: 600_000,
        hasRecoveryKey: false,
      });
    });
  });

  describe('verifyExistingKeyCheck', () => {
    it('accepts the key of the vault, and remembers it', async () => {
      const { service, keys } = build({
        row: { key_check: await keyCheckOf(CLIENT_KEY) },
      });

      expect(await service.verifyExistingKeyCheck(USER, CLIENT_KEY)).toBe(true);

      await service.getUserDEK(USER, CLIENT_KEY);
      expect(keys.findSaltByUserId).not.toHaveBeenCalled();
    });

    it('refuses another key, and a write with it', async () => {
      const { service } = build({
        row: { key_check: await keyCheckOf(CLIENT_KEY) },
      });

      expect(await service.verifyExistingKeyCheck(USER, NEW_CLIENT_KEY)).toBe(
        false,
      );
      await expect(
        service.ensureUserDEK(USER, NEW_CLIENT_KEY),
      ).rejects.toMatchObject(KEY_REFUSED);
    });

    it.each([
      ['has no key row', null],
      ['has no key check yet', {}],
    ])('refuses when the user %s, and writes nothing', async (_case, row) => {
      const { service, keys } = build({ row });

      expect(await service.verifyExistingKeyCheck(USER, CLIENT_KEY)).toBe(
        false,
      );
      expect(keys.updateKeyCheckIfNull).not.toHaveBeenCalled();
      expect(keys.upsertSalt).not.toHaveBeenCalled();
    });

    it('lets a repository error through', async () => {
      const { service, keys } = build();
      keys.findByUserId.mockRejectedValue(new Error('connection error'));

      await expect(
        service.verifyExistingKeyCheck(USER, CLIENT_KEY),
      ).rejects.toThrow('connection error');
    });
  });

  describe('createRecoveryKey', () => {
    const create = (service: AesGcmCryptoService, client = dataClient()) =>
      service.createRecoveryKey(USER, CLIENT_KEY, client);

    it('sets up an empty vault in one write', async () => {
      const { service, keys } = build();
      const wrapDEK = spyOn(service, 'wrapDEK');

      const { formatted } = await create(service);

      expect(formatted).toMatch(RECOVERY_KEY_FORMAT);
      expect(keys.initializeVaultIfEmpty).toHaveBeenCalledTimes(1);
      expect(keys.updateWrappedDEKIfNull).not.toHaveBeenCalled();
      expect(keys.updateKeyCheckIfNull).not.toHaveBeenCalled();
      expect(isWiped(wrapDEK.mock.calls[0]![1])).toBe(true);
      expect(await service.verifyExistingKeyCheck(USER, CLIENT_KEY)).toBe(true);
      await service.verifyRecoveryKey(USER, formatted);
    });

    it('adds a recovery key to a vault already set up, once', async () => {
      const { service, keys } = build({
        row: { key_check: await keyCheckOf(CLIENT_KEY) },
      });

      const { formatted } = await create(service);

      await service.verifyRecoveryKey(USER, formatted);
      expect(keys.initializeVaultIfEmpty).not.toHaveBeenCalled();
      await expect(create(service)).rejects.toMatchObject({
        code: 'ERR_RECOVERY_KEY_ALREADY_EXISTS',
      });
    });

    it('says a recovery key exists when another request set up the vault first', async () => {
      const { service, keys } = build();
      keys.initializeVaultIfEmpty.mockResolvedValue(false);

      await expect(create(service)).rejects.toMatchObject({
        code: 'ERR_RECOVERY_KEY_ALREADY_EXISTS',
      });
    });

    it('refuses a wrong key before it wraps anything', async () => {
      const { service, keys } = build({
        row: { key_check: await keyCheckOf(NEW_CLIENT_KEY) },
      });

      await expect(create(service)).rejects.toMatchObject(KEY_REFUSED);
      expect(keys.updateWrappedDEKIfNull).not.toHaveBeenCalled();
    });

    it.each([
      ['without a key row', null],
      ['that only holds a recovery key', { wrapped_dek: 'existing' }],
    ])('refuses a vault %s, and leaves it as it is', async (_case, row) => {
      const { service, keys } = build({ row });

      await expect(create(service)).rejects.toMatchObject(KEY_REFUSED);
      expect(keys.initializeVaultIfEmpty).not.toHaveBeenCalled();
    });

    const mine = { id: uuid(1), user_id: USER };
    it.each<[string, Tables]>([
      ['a month', { monthly_budget: [{ ...mine, ending_balance: 'stored' }] }],
      ['an asset value', { asset_snapshot: [{ ...mine, value: 'stored' }] }],
      [
        'an asset transfer',
        { asset_transfer: [{ ...mine, amount: 'stored' }] },
      ],
      [
        'the 1,001st month',
        {
          monthly_budget: Array.from({ length: 1_001 }, (_, index) => ({
            id: uuid(index),
            user_id: USER,
            ending_balance: index === 1_000 ? 'stored' : null,
          })),
        },
      ],
    ])(
      'refuses to set up a vault when %s is already encrypted',
      async (_case, tables) => {
        const { service, keys } = build();

        await expect(create(service, dataClient(tables))).rejects.toMatchObject(
          KEY_REFUSED,
        );
        expect(keys.initializeVaultIfEmpty).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['query failed', new Error('query failed')],
      ['Ambiguous Supabase response', null],
    ])(
      'does not set up a vault when the data cannot be read (%s)',
      async (message, error) => {
        const { service, keys } = build();

        await expect(
          create(service, dataClient({}, { from: 0, error })),
        ).rejects.toThrow(message);
        expect(keys.initializeVaultIfEmpty).not.toHaveBeenCalled();
      },
    );
  });

  describe('regenerateRecoveryKey', () => {
    it.each([
      ['replaces the recovery key', 'existing'],
      ['creates the missing recovery key', null],
    ])('%s of a vault', async (_case, wrapped) => {
      const { service } = build({
        row: {
          key_check: await keyCheckOf(CLIENT_KEY),
          wrapped_dek: wrapped,
        },
      });
      const wrapDEK = spyOn(service, 'wrapDEK');

      const { formatted } = await service.regenerateRecoveryKey(
        USER,
        CLIENT_KEY,
      );

      expect(formatted).toMatch(RECOVERY_KEY_FORMAT);
      expect(isWiped(wrapDEK.mock.calls[0]![1])).toBe(true);
      await service.verifyRecoveryKey(USER, formatted);
    });

    it('makes the previous recovery key useless', async () => {
      const { service, recoveryKey } = await vaultWithRecoveryKey();
      await service.regenerateRecoveryKey(USER, CLIENT_KEY);

      await expect(
        service.verifyRecoveryKey(USER, recoveryKey),
      ).rejects.toMatchObject({ code: 'ERR_RECOVERY_KEY_INVALID' });
    });
  });

  describe.each([
    [
      'recover',
      'no_wrapped_dek',
      (service: AesGcmCryptoService, key: string) =>
        service.recoverWithKey(USER, key, NEW_CLIENT_KEY, dataClient()),
    ],
    [
      'verify_recovery_key',
      'not_configured',
      (service: AesGcmCryptoService, key: string) =>
        service.verifyRecoveryKey(USER, key),
    ],
  ])('recovery key given to %s', (flow, missing, use) => {
    it('is refused when the user has none', async () => {
      const { service } = build();

      await expect(use(service, 'AAAA-BBBB')).rejects.toMatchObject({
        code: 'ERR_RECOVERY_KEY_NOT_CONFIGURED',
        loggingContext: { userId: USER, operation: `${flow}.${missing}` },
      });
    });

    it.each([
      [
        'has a character of no recovery key',
        '!!!!-0000',
        'decode_failed',
        { cause: expect.any(Error) },
      ],
      ['is too short', 'AAAA-BBBB', 'invalid_length', {}],
      [
        'opens another vault',
        'AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG-HHHH-IIII-JJJJ-KKKK-LLLL-MNOP',
        'unwrap_failed',
        { cause: expect.any(Error) },
      ],
    ])('is refused when it %s', async (_case, key, reason, kept) => {
      const { service, keys } = await vaultWithRecoveryKey();

      await expect(use(service, key)).rejects.toMatchObject({
        code: 'ERR_RECOVERY_KEY_INVALID',
        loggingContext: { userId: USER, operation: `${flow}.${reason}` },
        ...kept,
      });
      expect(keys.updateWrappedDEK).not.toHaveBeenCalled();
    });
  });

  it('refuses a blank recovery key', async () => {
    const { service } = await vaultWithRecoveryKey();

    await expect(service.verifyRecoveryKey(USER, '  ')).rejects.toMatchObject({
      code: 'ERR_RECOVERY_KEY_INVALID',
      loggingContext: { operation: 'verify_recovery_key.empty_key' },
    });
  });

  type Vault = Awaited<ReturnType<typeof vaultWithRecoveryKey>>;

  describe.each([
    [
      'recoverWithKey',
      'recover',
      'recover.recovery_wrap_failed',
      ({ service, recoveryKey }: Vault): Promise<unknown> =>
        service.recoverWithKey(USER, recoveryKey, NEW_CLIENT_KEY, dataClient()),
    ],
    [
      'changePinRekey',
      'change_pin',
      'pin_change.recovery_wrap_failed',
      ({ service }: Vault): Promise<unknown> =>
        service.changePinRekey(USER, CLIENT_KEY, NEW_CLIENT_KEY, dataClient()),
    ],
  ])('%s', (_name, flow, partialFailure, rekey) => {
    const databaseFailure = () =>
      Object.assign(new Error('SECRET DETAIL'), { name: 'DatabaseFailure' });
    /** A request of the old PIN that reads during the rekey. */
    const readDuringRekey = ({ service, keys }: Vault) => {
      const store = keys.rekeyUserData.getMockImplementation()!;
      keys.rekeyUserData.mockImplementation(async (...args) => {
        await service.getUserDEK(USER, CLIENT_KEY);
        await store(...args);
      });
    };
    const expectOldKeyRefused = ({ service }: Vault) =>
      expect(service.getUserDEK(USER, CLIENT_KEY)).rejects.toMatchObject(
        KEY_REFUSED,
      );

    it('moves the vault to the new key, with no recovery key stored meanwhile', async () => {
      const vault = await vaultWithRecoveryKey();
      const { service, keys } = vault;
      let wrappedDuringRekey: string | null | undefined;
      readDuringRekey(vault);
      const store = keys.rekeyUserData.getMockImplementation()!;
      keys.rekeyUserData.mockImplementation(async (...args) => {
        wrappedDuringRekey = keys.read()!.wrapped_dek;
        await store(...args);
      });
      const rekeyData = spyOn(service, 'reEncryptAllUserData');
      const wrapDEK = spyOn(service, 'wrapDEK');

      await rekey(vault);

      expect(wrappedDuringRekey).toBeNull();
      expect(keys.updateWrappedDEK).toHaveBeenCalledTimes(2);
      expect(await service.verifyExistingKeyCheck(USER, NEW_CLIENT_KEY)).toBe(
        true,
      );
      await expectOldKeyRefused(vault);
      const [, oldDek, newDek] = rekeyData.mock.calls[0]!;
      const [, recoveryKey] = wrapDEK.mock.calls[0]!;
      expect([oldDek, newDek, recoveryKey].map(isWiped)).toEqual([
        true,
        true,
        true,
      ]);
    });

    it('puts the recovery key back when the data cannot be moved', async () => {
      const vault = await vaultWithRecoveryKey();
      const { service, keys } = vault;
      const before = keys.read();
      const rekeyData = spyOn(service, 'reEncryptAllUserData');
      keys.rekeyUserData.mockRejectedValue(new Error('RPC failed'));

      await expect(rekey(vault)).rejects.toThrow('RPC failed');

      expect(keys.updateWrappedDEK.mock.calls[0]).toEqual([USER, null]);
      expect(keys.read()).toEqual(before);
      const [, oldDek, newDek] = rekeyData.mock.calls[0]!;
      expect([oldDek, newDek].map(isWiped)).toEqual([true, true]);
    });

    it('logs a recovery key it cannot put back, without the raw error', async () => {
      const vault = await vaultWithRecoveryKey();
      vault.keys.rekeyUserData.mockRejectedValue(new Error('RPC failed'));
      vault.keys.updateWrappedDEK
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(databaseFailure());

      await expect(rekey(vault)).rejects.toThrow('RPC failed');

      expect(vault.logger.warn.mock.calls).toEqual([
        [
          {
            userId: USER,
            operation: `${flow}.restore_wrapped_dek_failed`,
            errorType: 'DatabaseFailure',
          },
          expect.stringContaining('Failed to restore wrapped_dek'),
        ],
      ]);
    });

    it('says only the recovery key is missing when it cannot be stored, and forgets the old key', async () => {
      const vault = await vaultWithRecoveryKey();
      readDuringRekey(vault);
      vault.keys.updateWrappedDEK
        .mockImplementationOnce(
          vault.keys.updateWrappedDEK.getMockImplementation()!,
        )
        .mockRejectedValueOnce(new Error('write failed'));

      await expect(rekey(vault)).rejects.toMatchObject({
        code: 'ERR_ENCRYPTION_REKEY_PARTIAL_FAILURE',
        cause: { message: 'write failed' },
        loggingContext: { userId: USER, operation: partialFailure },
      });

      expect(vault.keys.read()!.wrapped_dek).toBeNull();
      expect(vault.keys.updateWrappedDEK).toHaveBeenLastCalledWith(USER, null);
      await expectOldKeyRefused(vault);
    });

    it('logs when the failed recovery key cannot be cleared either, without the raw error', async () => {
      const vault = await vaultWithRecoveryKey();
      spyOn(vault.service, 'wrapDEK').mockImplementation(() => {
        throw new Error('wrap failed');
      });
      vault.keys.updateWrappedDEK
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(databaseFailure());

      await expect(rekey(vault)).rejects.toMatchObject({
        code: 'ERR_ENCRYPTION_REKEY_PARTIAL_FAILURE',
        cause: { message: 'wrap failed' },
      });

      expect(vault.logger.warn.mock.calls).toEqual([
        [
          {
            userId: USER,
            operation: `${flow}.nullify_wrapped_dek_failed`,
            errorType: 'DatabaseFailure',
          },
          expect.stringContaining('Failed to nullify wrapped_dek'),
        ],
      ]);
    });
  });

  it('keeps the recovery key that was used to recover', async () => {
    const { service, recoveryKey } = await vaultWithRecoveryKey();

    await service.recoverWithKey(
      USER,
      recoveryKey,
      NEW_CLIENT_KEY,
      dataClient(),
    );

    await service.verifyRecoveryKey(USER, recoveryKey);
  });

  describe('changePinRekey', () => {
    it('returns the stored key check and a new recovery key, even to a user who had none', async () => {
      const { service, keys } = build({
        row: { key_check: await keyCheckOf(CLIENT_KEY) },
      });

      const result = await service.changePinRekey(
        USER,
        CLIENT_KEY,
        NEW_CLIENT_KEY,
        dataClient(),
      );

      expect(result.keyCheck).toBe(keys.read()!.key_check!);
      expect(result.recoveryKey).toMatch(RECOVERY_KEY_FORMAT);
      await service.verifyRecoveryKey(USER, result.recoveryKey);
    });

    const keyOfVault = Buffer.from('c3'.repeat(32), 'hex');
    const storedKeyCheck = 'ZojP79XoyI6s55UzBOcTqTeI75fTlIKrXXl5JVo=';
    it.each<[string, Partial<KeyRow> | null, Buffer, Buffer, string, string]>([
      [
        'a user without a key row',
        null,
        CLIENT_KEY,
        NEW_CLIENT_KEY,
        'ERR_ENCRYPTION_KEY_CHECK_FAILED',
        'missing_encryption_row',
      ],
      [
        'a vault that is not set up',
        {},
        CLIENT_KEY,
        NEW_CLIENT_KEY,
        'ERR_ENCRYPTION_KEY_CHECK_FAILED',
        'key_check_not_initialized',
      ],
      [
        'a wrong current PIN',
        { key_check: storedKeyCheck },
        CLIENT_KEY,
        NEW_CLIENT_KEY,
        'ERR_ENCRYPTION_KEY_CHECK_FAILED',
        'key_check_failed',
      ],
      [
        'the same PIN',
        { key_check: storedKeyCheck },
        keyOfVault,
        Buffer.from(keyOfVault),
        'ERR_ENCRYPTION_SAME_KEY',
        'same_key_rejected',
      ],
      // Another answer here would tell whether a guessed PIN is the right one.
      [
        'the same wrong PIN, with the same answer',
        { key_check: storedKeyCheck },
        CLIENT_KEY,
        Buffer.from(CLIENT_KEY),
        'ERR_ENCRYPTION_SAME_KEY',
        'same_key_rejected',
      ],
    ])('refuses %s', async (_case, row, oldKey, newKey, code, reason) => {
      const { service, keys } = build({ row });

      await expect(
        service.changePinRekey(USER, oldKey, newKey, dataClient()),
      ).rejects.toMatchObject({
        code,
        loggingContext: { userId: USER, operation: `change_pin.${reason}` },
      });
      expect(keys.updateWrappedDEK).not.toHaveBeenCalled();
      expect(keys.rekeyUserData).not.toHaveBeenCalled();
    });
  });

  describe('reEncryptAllUserData', () => {
    const oldDek = randomBytes(32);
    const newDek = randomBytes(32);
    const { encryptAmount } = AesGcmCryptoService.prototype;
    const old = (amount: number) => encryptAmount(amount, oldDek);
    const budget = { id: uuid(1), user_id: USER, ending_balance: old(1) };
    const template = { id: uuid(2), user_id: USER };

    /** What the write receives, read with the new key. */
    const rekeyed = async (tables: Tables) => {
      const { service, keys, logger } = build();
      const keyCheck = await service.reEncryptAllUserData(
        USER,
        oldDek,
        newDek,
        dataClient(tables),
      );
      expect(keys.rekeyUserData).toHaveBeenCalledTimes(1);
      const [userId, payload, storedKeyCheck] =
        keys.rekeyUserData.mock.calls[0]!;
      expect(userId).toBe(USER);
      expect(storedKeyCheck).toBe(keyCheck);
      expect(service.validateKeyCheck(keyCheck, newDek)).toBe(true);
      const read = (value: string | null) =>
        value && service.decryptAmount(value, newDek);
      return {
        rows: Object.fromEntries(
          Object.entries(payload).map(([name, rows]) => [
            name,
            rows.map(({ id, ...amounts }) =>
              Object.fromEntries([
                ['id', id],
                ...Object.entries(amounts).map(([key, value]) => [
                  key,
                  read(value),
                ]),
              ]),
            ),
          ]),
        ),
        logged: logger.info.mock.calls[0],
      };
    };

    it('moves every encrypted amount of the user, and of nobody else', async () => {
      const mine = { user_id: USER };
      const foreign = { id: uuid(97), user_id: 'another-user' };
      const foreignLine = {
        id: uuid(98),
        budget_id: uuid(97),
        template_id: uuid(97),
        amount: old(1),
        original_amount: null,
      };

      const { rows, logged } = await rekeyed({
        monthly_budget: [budget, { ...foreign, ending_balance: old(1) }],
        template: [template, foreign],
        budget_line: [
          {
            id: uuid(3),
            budget_id: budget.id,
            amount: old(2),
            original_amount: old(3),
          },
          foreignLine,
        ],
        transaction: [
          {
            id: uuid(4),
            budget_id: budget.id,
            amount: old(4),
            original_amount: null,
          },
          foreignLine,
        ],
        template_line: [
          {
            id: uuid(5),
            template_id: template.id,
            amount: old(5),
            original_amount: old(6),
          },
          foreignLine,
        ],
        savings_goal: [
          {
            id: uuid(6),
            ...mine,
            target_amount: old(7),
            original_target_amount: old(8),
            initial_amount: old(9),
          },
          { ...foreign, target_amount: old(1) },
        ],
        savings_goal_plan_withdrawal: [
          { id: uuid(7), ...mine, amount: old(4_500) },
          { ...foreign, amount: old(1) },
        ],
        asset_snapshot: [
          { id: uuid(8), ...mine, value: old(-12_500.5) },
          { ...foreign, value: old(1) },
        ],
        asset_transfer: [
          { id: uuid(9), ...mine, to_asset_id: uuid(20), amount: old(600) },
          // Both accounts deleted: the row stays, and so must its amount.
          {
            id: uuid(10),
            ...mine,
            from_asset_id: null,
            to_asset_id: null,
            amount: old(3_000.5),
          },
          { ...foreign, amount: old(1) },
        ],
      });

      expect(rows).toEqual({
        monthly_budget: [{ id: uuid(1), ending_balance: 1 }],
        budget_line: [{ id: uuid(3), amount: 2, original_amount: 3 }],
        transaction: [{ id: uuid(4), amount: 4, original_amount: null }],
        template_line: [{ id: uuid(5), amount: 5, original_amount: 6 }],
        savings_goal: [
          {
            id: uuid(6),
            target_amount: 7,
            original_target_amount: 8,
            initial_amount: 9,
          },
        ],
        savings_goal_plan_withdrawal: [{ id: uuid(7), amount: 4_500 }],
        asset_snapshot: [{ id: uuid(8), value: -12_500.5 }],
        asset_transfer: [
          { id: uuid(9), amount: 600 },
          { id: uuid(10), amount: 3_000.5 },
        ],
      });
      expect(logged).toEqual([
        {
          userId: USER,
          operation: 'rekey.complete',
          counts: {
            monthly_budget: 1,
            budget_line: 1,
            transaction: 1,
            template_line: 1,
            savings_goal: 1,
            savings_goal_plan_withdrawal: 1,
            asset_snapshot: 1,
            asset_transfer: 2,
          },
        },
        'All user data re-encrypted',
      ]);
    });

    const manyMonths = Array.from({ length: 1_001 }, (_, index) => ({
      id: uuid(index),
      user_id: USER,
      ending_balance: old(index),
    }));

    it('moves the rows after the 1,000th too', async () => {
      const { rows } = await rekeyed({ monthly_budget: manyMonths });

      expect(rows.monthly_budget).toEqual(
        manyMonths.map(({ id }, index) => ({ id, ending_balance: index })),
      );
    });

    const unreadable = encryptAmount(100, randomBytes(32));
    it.each<[string, Tables]>([
      [
        'an asset transfer',
        { asset_transfer: [{ ...template, amount: unreadable }] },
      ],
      [
        'an asset value',
        { asset_snapshot: [{ ...template, value: unreadable }] },
      ],
    ])(
      'writes nothing when %s does not open with the old key',
      async (_case, tables) => {
        const { service, keys } = build();

        await expect(
          service.reEncryptAllUserData(
            USER,
            oldDek,
            newDek,
            dataClient(tables),
          ),
        ).rejects.toThrow('unable to authenticate data');
        expect(keys.rekeyUserData).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['second page failed', new Error('second page failed')],
      ['Ambiguous Supabase response', null],
    ])(
      'writes nothing when a later page cannot be read (%s)',
      async (message, error) => {
        const { service, keys } = build();

        await expect(
          service.reEncryptAllUserData(
            USER,
            oldDek,
            newDek,
            dataClient({ monthly_budget: manyMonths }, { from: 1_000, error }),
          ),
        ).rejects.toThrow(message);
        expect(keys.rekeyUserData).not.toHaveBeenCalled();
      },
    );
  });
});
