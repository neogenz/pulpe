import { expect, it } from 'vitest';
import { TransactionIconPipe } from './transaction-icon.pipe';

it.each([
  ['income', 'arrow_upward'],
  ['expense', 'arrow_downward'],
  ['saving', 'savings'],
] as const)('draws %s with %s', (kind, icon) => {
  expect(new TransactionIconPipe().transform(kind)).toBe(icon);
});
