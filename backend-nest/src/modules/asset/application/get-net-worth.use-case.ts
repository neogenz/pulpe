import { Inject, Injectable } from '@nestjs/common';
import type { SupportedCurrency } from 'pulpe-shared';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  USER_REPOSITORY,
  type UserRepositoryPort,
} from '@modules/user/domain/ports/user-repository.port';
import {
  ASSET_REPOSITORY,
  type AssetRepositoryPort,
} from '../domain/ports/asset-repository.port';
import {
  EXCHANGE_RATE_PORT,
  type ExchangeRatePort,
} from '../domain/ports/exchange-rate.port';
import { computeNetWorth, movementsSince } from '../domain/asset.formulas';
import type { AssetMovements, NetWorth } from '../domain/asset.entity';

const NO_MOVEMENTS: AssetMovements = { lines: [], freeMovements: [] };

@Injectable()
export class GetNetWorthUseCase {
  constructor(
    @Inject(ASSET_REPOSITORY)
    private readonly repo: AssetRepositoryPort,
    @Inject(USER_REPOSITORY)
    private readonly userRepo: UserRepositoryPort,
    @Inject(EXCHANGE_RATE_PORT)
    private readonly exchangeRates: ExchangeRatePort,
    @InjectPinoLogger(GetNetWorthUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(user: AuthenticatedUser): Promise<NetWorth> {
    const [categories, assets, settings] = await Promise.all([
      this.repo.findAllCategories(),
      this.repo.findAllWithLatestValue(),
      this.userRepo.findSettings(),
    ]);
    const baseCurrency = settings.currency;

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
          rates[currency] = await this.exchangeRates.getRate(
            currency,
            baseCurrency,
          );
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
