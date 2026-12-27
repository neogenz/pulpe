import { TestBed } from '@angular/core/testing';
import { expect, it } from 'vitest';
import { TransactionLabelPipe } from './transaction-label.pipe';

it.each([
  ['income', 'Revenu'],
  ['expense', 'Dépense'],
  ['saving', 'Épargne'],
] as const)('names %s « %s »', (kind, label) => {
  TestBed.configureTestingModule({ providers: [TransactionLabelPipe] });

  expect(TestBed.inject(TransactionLabelPipe).transform(kind)).toBe(label);
});
