import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { SupportedCurrency } from 'pulpe-shared';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { accountCurrency } from '@common/utils/account-currency';
import { CurrencyService } from '@modules/currency/currency.service';

/**
 * A full conversion, or targetCurrency alone to clear previous source metadata
 * through the existing write use cases.
 */
export interface AgentAmount {
  readonly amount: number;
  readonly originalAmount?: number;
  readonly originalCurrency?: SupportedCurrency;
  readonly targetCurrency?: SupportedCurrency;
  readonly exchangeRate?: number;
}

@Injectable()
export class ResolveCurrencyUseCase {
  constructor(
    private readonly currency: CurrencyService,
    @InjectPinoLogger(ResolveCurrencyUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  /**
   * An agent says "42 euros" or just "42". Unnamed means the currency of the
   * user's settings, and explicitly clears any previous conversion. Named and
   * different means a real conversion: the stored amount is the converted one,
   * the quoted amount survives beside it. A currency Pulpe does not support
   * never reaches here — the tool schemas only accept CHF and EUR, so the call
   * is refused before anything is written.
   */
  async execute(
    amount: number,
    currency: SupportedCurrency | undefined,
    user: Pick<AuthenticatedUser, 'currency'>,
  ): Promise<AgentAmount> {
    const targetCurrency = accountCurrency(user.currency, this.logger);
    if (!currency || currency === targetCurrency) {
      return { amount, targetCurrency };
    }
    const { rate } = await this.currency.getRate(currency, targetCurrency);
    return {
      amount: Number((amount * rate).toFixed(2)),
      originalAmount: amount,
      originalCurrency: currency,
      targetCurrency,
      exchangeRate: rate,
    };
  }
}
