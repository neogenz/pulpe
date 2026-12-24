import { supportedCurrencySchema, type SupportedCurrency } from 'pulpe-shared';
import type { InfoLogger } from '@common/logger';

const DEFAULT_CURRENCY: SupportedCurrency = 'CHF';

/** The account currency from its raw `user_metadata` value, CHF when it is absent or unknown. */
export function accountCurrency(
  raw: unknown,
  logger: Pick<InfoLogger, 'warn'>,
): SupportedCurrency {
  if (raw === undefined) return DEFAULT_CURRENCY;

  const parsed = supportedCurrencySchema.safeParse(raw);
  if (parsed.success) return parsed.data;

  logger.warn(
    { rawCurrency: raw },
    'Invalid currency in user_metadata, falling back to default',
  );
  return DEFAULT_CURRENCY;
}
