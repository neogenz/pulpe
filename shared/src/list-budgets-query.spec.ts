import { describe, expect, it } from 'vitest';

import { listBudgetsQuerySchema } from '../schemas.js';
import { refusals } from './test-helpers.js';

describe('listBudgetsQuerySchema', () => {
  it('coerces a bounded sparse page', () => {
    expect(
      listBudgetsQuerySchema.parse({
        fields: 'month,year',
        limit: '36',
        offset: '72',
      }),
    ).toEqual({ fields: 'month,year', limit: 36, offset: 72 });
  });

  it.each([
    [{ fields: 'month,year', offset: '-1', limit: '36' }, ['offset too_small']],
    [
      { fields: 'month,year', offset: '36' },
      ['offset custom offset requires limit'],
    ],
    [{ offset: '5' }, ['offset custom offset requires limit']],
    [{ limit: '36' }, ['limit custom limit requires fields']],
    [
      { limit: '36', offset: '72' },
      [
        'limit custom limit requires fields',
        'offset custom offset requires fields',
      ],
    ],
    [{ year: '2026' }, ['year custom year requires fields']],
    [
      { fields: '', limit: '36' },
      [expect.stringContaining('fields custom Invalid fields.')],
    ],
  ])('rejects %o', (query, reasons) => {
    expect(refusals(listBudgetsQuerySchema, query)).toEqual(reasons);
  });

  it('keeps existing queries valid without pagination', () => {
    expect(listBudgetsQuerySchema.parse({})).toEqual({});
    expect(
      listBudgetsQuerySchema.parse({ fields: 'month,year', year: '2026' }),
    ).toEqual({ fields: 'month,year', year: 2026 });
  });
});
