import { describe, expect, it } from 'bun:test';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ThrottlerException,
  ThrottlerGuard,
  ThrottlerStorageService,
} from '@nestjs/throttler';
import { BudgetController } from '@modules/budget/infrastructure/http/budget.controller';
import { BudgetTemplateController } from '@modules/budget-template/infrastructure/http/budget-template.controller';
import { DemoController } from '@modules/demo/infrastructure/http/demo.controller';
import { EncryptionModule } from '@modules/encryption/encryption.module';
import { SuggestionController } from '@modules/suggestion/infrastructure/http/suggestion.controller';
import { TransactionImportController } from '@modules/transaction-import/infrastructure/http/transaction-import.controller';

const MINUTE = 60_000;
const HOUR = 3_600_000;

// The other modules may not import the classes of the encryption module.
const [encryptionController] = Reflect.getMetadata(
  'controllers',
  EncryptionModule,
);
const encryption = encryptionController.prototype;
const imports = TransactionImportController.prototype;

describe('throttled routes', () => {
  it.each([
    // The answer says whether a PIN is right: a loose limit lets it be guessed.
    ['validateKey (PIN oracle)', encryption.validateKey, 5, MINUTE],
    ['setupRecovery', encryption.setupRecovery, 5, HOUR],
    ['regenerateRecovery', encryption.regenerateRecovery, 5, HOUR],
    ['recover', encryption.recover, 5, HOUR],
    ['changePin', encryption.changePin, 5, HOUR],
    [
      'verifyRecoveryKey (high-entropy key, typo retries)',
      encryption.verifyRecoveryKey,
      30,
      MINUTE,
    ],
    ['generate', BudgetController.prototype.generate, 5, MINUTE],
    [
      'createFromOnboarding',
      BudgetTemplateController.prototype.createFromOnboarding,
      5,
      MINUTE,
    ],
    ['import preview', imports.preview, 20, MINUTE],
    ['import confirm', imports.confirm, 10, MINUTE],
    ['suggestion submit', SuggestionController.prototype.submit, 10, HOUR],
    [
      'demo createSession',
      DemoController.prototype.createSession,
      30,
      HOUR,
      'demo',
    ],
  ])('%s', async (_, handler, limit, windowMs, throttler = 'default') => {
    // The guard ignores a route limit whose throttler it does not register.
    const guard = new ThrottlerGuard(
      { throttlers: [{ name: throttler, ttl: MINUTE, limit: 1000 }] },
      new ThrottlerStorageService(),
      new Reflector(),
    );
    await guard.onModuleInit();
    const call = () =>
      guard.canActivate({
        getHandler: () => handler,
        getClass: () => class {},
        switchToHttp: () => ({
          getRequest: () => ({ ip: '127.0.0.1', headers: {} }),
          getResponse: () => ({ header: () => undefined }),
        }),
      } as unknown as ExecutionContext);

    for (let i = 0; i < limit; i += 1) await call();
    await expect(call()).rejects.toBeInstanceOf(ThrottlerException);
    expect(Reflect.getMetadata(`THROTTLER:TTL${throttler}`, handler)).toBe(
      windowMs,
    );
  });
});
