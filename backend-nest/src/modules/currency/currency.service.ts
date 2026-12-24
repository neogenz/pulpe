import { Injectable } from '@nestjs/common';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { formatBusinessCalendarDate } from '@common/utils/business-calendar-date';
import type { ClearableFx, Fx } from '@common/utils/currency-metadata.mapper';
import type { CurrencyRateResponse, SupportedCurrency } from 'pulpe-shared';

type Rate = CurrencyRateResponse['data'];

const FX_KEYS = [
  'originalAmount',
  'originalCurrency',
  'targetCurrency',
  'exchangeRate',
] as const satisfies readonly (keyof Fx)[];

const TTL_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class CurrencyService {
  readonly #cache = new Map<string, { value: Rate; expiresAt: number }>();
  readonly #inFlight = new Map<string, Promise<Rate>>();

  constructor(
    @InjectPinoLogger(CurrencyService.name)
    private readonly logger: InfoLogger,
  ) {}

  async getRate(
    base: SupportedCurrency,
    target: SupportedCurrency,
  ): Promise<Rate> {
    if (base === target) {
      return { base, target, rate: 1, date: formatBusinessCalendarDate() };
    }

    const key = `${base}_${target}`;
    const cached = this.#cache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.value;

    let pending = this.#inFlight.get(key);
    if (!pending) {
      pending = this.#fetchAndCache(base, target, key).finally(() => {
        this.#inFlight.delete(key);
      });
      this.#inFlight.set(key, pending);
    }

    try {
      return await pending;
    } catch (error) {
      return this.#staleRateOrThrow(base, target, cached?.value, error);
    }
  }

  /** The server's rate replaces the one the client sent. */
  async overrideExchangeRate<T extends Fx>(dto: T): Promise<ClearableFx<T>> {
    const { originalCurrency, targetCurrency } = dto;
    if (
      originalCurrency &&
      targetCurrency &&
      originalCurrency !== targetCurrency
    ) {
      const { rate } = await this.getRate(originalCurrency, targetCurrency);
      return { ...dto, exchangeRate: rate };
    }

    // Nothing to convert: a write that names any FX field, even `targetCurrency`
    // alone, clears the three source columns. Left as they were, they could name
    // the target currency itself, which the fx_metadata_coherent CHECK refuses.
    const touchesFx = FX_KEYS.some((key) => dto[key] !== undefined);
    if (!touchesFx) return dto;
    return {
      ...dto,
      originalAmount: null,
      originalCurrency: null,
      exchangeRate: null,
    };
  }

  #staleRateOrThrow(
    base: SupportedCurrency,
    target: SupportedCurrency,
    stale: Rate | undefined,
    error: unknown,
  ): Rate {
    if (stale) {
      this.logger.warn(
        { operation: 'getRate', base, target, cachedDate: stale.date },
        'Currency API unavailable, returning stale cached rate',
      );
      return stale;
    }
    this.logger.warn(
      { operation: 'getRate', base, target, err: error },
      'Currency API unavailable and no cached rate, rejecting request',
    );
    throw new BusinessException(
      ERROR_DEFINITIONS.CURRENCY_RATE_FETCH_FAILED,
      { base, target },
      { operation: 'getRate' },
      { cause: error },
    );
  }

  async #fetchAndCache(
    base: SupportedCurrency,
    target: SupportedCurrency,
    key: string,
  ): Promise<Rate> {
    const { rate, date } = await this.#fetchRate(base, target);
    const value = { base, target, rate, date };
    this.#cache.set(key, { value, expiresAt: Date.now() + TTL_MS });

    this.logger.info(
      { operation: 'getRate', base, target, rate },
      'Currency rate fetched and cached',
    );
    return value;
  }

  async #fetchRate(
    base: SupportedCurrency,
    target: SupportedCurrency,
  ): Promise<{ rate: number; date: string }> {
    const response = await fetch(
      `https://api.frankfurter.dev/v1/latest?base=${base}&symbols=${target}`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!response.ok) {
      throw new Error(`Currency API answered ${response.status}`);
    }

    const data = (await response.json()) as {
      rates?: Record<string, number>;
      date?: string;
    };
    const rate = data.rates?.[target];
    if (rate === undefined || !Number.isFinite(rate) || rate <= 0) {
      throw new Error(`Currency API answered an unusable rate: ${rate}`);
    }

    return { rate, date: data.date ?? formatBusinessCalendarDate() };
  }
}
