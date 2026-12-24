import { Inject, Injectable } from '@nestjs/common';
import type { SupportedCurrency } from 'pulpe-shared';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { accountCurrency } from '@common/utils/account-currency';
import { CurrencyService } from '@modules/currency/currency.service';
import {
  ASSET_REPOSITORY,
  type AssetRepositoryPort,
} from '../domain/ports/asset-repository.port';
import { computeNetWorth, movementsSince } from '../domain/asset.formulas';
import type { AssetMovements, NetWorth } from '../domain/asset.entity';

const NO_MOVEMENTS: AssetMovements = { lines: [], freeMovements: [] };

@Injectable()
export class GetNetWorthUseCase {
  constructor(
    @Inject(ASSET_REPOSITORY)
    private readonly repo: AssetRepositoryPort,
    private readonly currencyService: CurrencyService,
    @InjectPinoLogger(GetNetWorthUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(user: AuthenticatedUser): Promise<NetWorth> {
    const [categories, assets] = await Promise.all([
      this.repo.findAllCategories(),
      this.repo.findAllWithLatestValue(),
    ]);
    const baseCurrency = accountCurrency(user.currency, this.logger);

    const since = movementsSince(assets);
    const [movements, transfers] = since
      ? await Promise.all([
          this.repo.findMovementsSince(since),
          this.repo.findTransfers({ since }),
        ])
      : [NO_MOVEMENTS, []];

    const foreignCurrencies = [
      ...new Set(assets.map((asset) => asset.currency)),
    ].filter((currency) => currency !== baseCurrency);
    const rates: Partial<Record<SupportedCurrency, number>> = {};
    await Promise.all(
      foreignCurrencies.map(async (currency) => {
        try {
          const { rate } = await this.currencyService.getRate(
            currency,
            baseCurrency,
          );
          rates[currency] = rate;
        } catch (error) {
          // No rate: the formula leaves these assets out and flags `incomplete`.
          this.logger.warn(
            {
              operation: 'netWorth.get',
              userId: user.id,
              currency,
              err: error,
            },
            'Exchange rate unavailable, net worth is incomplete',
          );
        }
      }),
    );

    return computeNetWorth({
      baseCurrency,
      categories,
      assets,
      rates,
      movements,
      transfers,
    });
  }
}
