import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import type { Fx } from '@common/utils/currency-metadata.mapper';
import { createMockPinoLogger } from '@/test/test-mocks';
import { CurrencyService } from './currency.service';

type FxDto = Fx & { amount?: number; name?: string };

const DAY_MS = 24 * 60 * 60 * 1000;
const FRANKFURTER_ANSWER = { date: '2026-03-05', rates: { EUR: 0.94 } };
const RATE = {
  base: 'CHF',
  target: 'EUR',
  rate: 0.94,
  date: '2026-03-05',
} as const;

describe('CurrencyService', () => {
  let service: CurrencyService;
  let logger: ReturnType<typeof createMockPinoLogger>;
  let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, 'fetch'>>;

  const answer = (body: unknown, status = 200) =>
    fetchSpy.mockImplementation(
      (async () =>
        new Response(JSON.stringify(body), {
          status,
        })) as unknown as typeof fetch,
    );

  beforeEach(() => {
    logger = createMockPinoLogger();
    service = new CurrencyService(logger);
    fetchSpy = spyOn(globalThis, 'fetch');
    answer(FRANKFURTER_ANSWER);
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  describe('getRate', () => {
    it('answers 1 between a currency and itself, without a call', async () => {
      expect(await service.getRate('CHF', 'CHF')).toMatchObject({
        base: 'CHF',
        target: 'CHF',
        rate: 1,
      });
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('fetches the rate with its date once, then reads it from the cache', async () => {
      expect(await service.getRate('CHF', 'EUR')).toEqual(RATE);
      expect(await service.getRate('CHF', 'EUR')).toEqual(RATE);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('answers the expired rate to concurrent callers when the API is down, with one call for both', async () => {
      await service.getRate('CHF', 'EUR');
      const now = Date.now();
      const clock = spyOn(Date, 'now').mockReturnValue(now + DAY_MS + 60_000);
      fetchSpy.mockClear();
      fetchSpy.mockRejectedValue(new Error('Network error'));

      const rates = await Promise.all([
        service.getRate('CHF', 'EUR'),
        service.getRate('CHF', 'EUR'),
      ]);
      clock.mockRestore();

      expect(rates).toEqual([RATE, RATE]);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(logger.warn).toHaveBeenCalled();
    });

    it.each([
      ['the API is down', () => fetchSpy.mockRejectedValue(new Error('down'))],
      ['the API answers 500', () => answer(FRANKFURTER_ANSWER, 500)],
      ['the rate is missing', () => answer({ date: '2026-03-05', rates: {} })],
      ['the rate is zero', () => answer({ rates: { EUR: 0 } })],
    ])('refuses when %s and nothing is cached', async (_, given) => {
      given();

      await expect(service.getRate('CHF', 'EUR')).rejects.toMatchObject({
        code: 'ERR_CURRENCY_RATE_FETCH_FAILED',
        details: { base: 'CHF', target: 'EUR' },
      });
      expect(logger.warn).toHaveBeenCalledTimes(1);
    });
  });

  describe('overrideExchangeRate', () => {
    it('replaces the rate the client sent, and keeps every other key', async () => {
      const dto: FxDto = {
        amount: 94,
        name: 'Rent',
        originalAmount: 100,
        originalCurrency: 'CHF',
        targetCurrency: 'EUR',
        exchangeRate: 0.5,
      };

      expect(await service.overrideExchangeRate(dto)).toEqual({
        ...dto,
        exchangeRate: 0.94,
      });
    });

    // The database refuses a row whose original currency is its target currency.
    it.each([
      [
        'the currencies are the same',
        {
          originalCurrency: 'CHF',
          targetCurrency: 'CHF',
          exchangeRate: 99,
          originalAmount: 99,
        },
      ],
      [
        'the currencies are the same, without amount or rate',
        { originalCurrency: 'CHF', targetCurrency: 'CHF' },
      ],
      [
        'the original currency is missing',
        { targetCurrency: 'EUR', exchangeRate: 99, originalAmount: 99 },
      ],
      [
        'the original currency is null',
        { originalCurrency: null, targetCurrency: 'CHF' },
      ],
      [
        'the target currency is missing',
        { originalCurrency: 'CHF', exchangeRate: 99, originalAmount: 99 },
      ],
      ['both currencies are missing', { exchangeRate: 99, originalAmount: 99 }],
      ['only the target currency is sent', { targetCurrency: 'CHF' }],
    ] satisfies [string, FxDto][])(
      'clears the source columns when %s',
      async (_, fx) => {
        expect(
          await service.overrideExchangeRate<FxDto>({ amount: 50, ...fx }),
        ).toEqual({
          amount: 50,
          ...fx,
          originalAmount: null,
          originalCurrency: null,
          exchangeRate: null,
        });
        expect(fetchSpy).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['no FX field is sent', { amount: 100, name: 'Rent' }],
      [
        'the FX fields are undefined, as an MCP tool can send them',
        {
          name: 'Rent',
          originalAmount: undefined,
          originalCurrency: undefined,
          targetCurrency: undefined,
          exchangeRate: undefined,
        },
      ],
    ] satisfies [string, FxDto][])(
      'changes nothing when %s',
      async (_, dto) => {
        expect(await service.overrideExchangeRate<FxDto>(dto)).toEqual(dto);
        expect(fetchSpy).not.toHaveBeenCalled();
      },
    );
  });
});
