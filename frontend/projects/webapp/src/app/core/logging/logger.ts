import { Service } from '@angular/core';
import { environment } from '@env/environment';

const REDACTED_VALUE = '***';
const KEY_SEPARATOR_PATTERN = /[_-]/g;

const SENSITIVE_KEY_SUBSTRINGS = ['password', 'secret', 'token'] as const;
const SENSITIVE_KEY_SUFFIXES = [
  'apikey',
  'anonkey',
  'servicerolekey',
  'privatekey',
  'encryptionkey',
  'clientkey',
  'authkey',
  'masterkey',
  'signingkey',
] as const;
const SENSITIVE_EXACT_KEYS = new Set(['key', 'userid', 'user_id', 'sub']);

function normalizeLogKey(key: string): string {
  return key.toLowerCase().replace(KEY_SEPARATOR_PATTERN, '');
}

function isSensitiveLogKey(key: string): boolean {
  const lowerKey = key.toLowerCase();
  const normalizedKey = normalizeLogKey(key);

  return (
    SENSITIVE_KEY_SUBSTRINGS.some((substring) =>
      lowerKey.includes(substring),
    ) ||
    SENSITIVE_KEY_SUFFIXES.some((suffix) => normalizedKey.endsWith(suffix)) ||
    SENSITIVE_EXACT_KEYS.has(lowerKey)
  );
}

/**
 * Centralized logging service for the application.
 * Provides environment-aware logging with automatic suppression in production.
 * Sanitizes sensitive data before logging.
 */
@Service()
export class Logger {
  debug(message: string, data?: unknown): void {
    if (!environment.production) this.#write('debug', message, data);
  }

  info(message: string, data?: unknown): void {
    if (!environment.production) this.#write('info', message, data);
  }

  warn(message: string, data?: unknown): void {
    if (!environment.production) this.#write('warn', message, data);
  }

  /** PostHog forwarding is GlobalErrorHandler's job, not this one's. */
  error(message: string, error?: unknown): void {
    this.#write('error', message, error);
  }

  #write(
    level: 'debug' | 'info' | 'warn' | 'error',
    message: string,
    data: unknown,
  ): void {
    const line = `[${new Date().toISOString()}] [${level.toUpperCase()}] ${message}`;
    if (data === undefined) {
      console[level](line);
    } else {
      console[level](line, this.#sanitize(data));
    }
  }

  /**
   * Sanitizes sensitive data from strings before logging
   */
  #sanitize(data: unknown): unknown {
    if (typeof data === 'string') {
      // Mask JWT tokens
      let sanitized = data.replace(
        /Bearer\s+[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+/gi,
        'Bearer ***',
      );

      // Mask Supabase anon keys (they start with 'eyJ')
      sanitized = sanitized.replace(
        /eyJ[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+/gi,
        '***MASKED_KEY***',
      );

      // Mask service role keys
      sanitized = sanitized.replace(
        /service_role_key[:=]["']?[A-Za-z0-9-_]+/gi,
        'service_role_key=***',
      );

      return sanitized;
    }

    if (typeof data === 'object' && data !== null) {
      // Deep clone and sanitize objects
      const sanitized: Record<string, unknown> | unknown[] = Array.isArray(data)
        ? []
        : {};

      for (const key in data) {
        if (Object.prototype.hasOwnProperty.call(data, key)) {
          if (isSensitiveLogKey(key)) {
            (sanitized as Record<string, unknown>)[key] = REDACTED_VALUE;
          } else {
            (sanitized as Record<string, unknown>)[key] = this.#sanitize(
              (data as Record<string, unknown>)[key],
            );
          }
        }
      }

      return sanitized;
    }

    return data;
  }
}
