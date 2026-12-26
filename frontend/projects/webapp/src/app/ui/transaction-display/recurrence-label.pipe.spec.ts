import { TestBed } from '@angular/core/testing';
import { expect, it } from 'vitest';
import { RecurrenceLabelPipe } from './recurrence-label.pipe';

it.each([
  ['fixed', 'Mensuel'],
  ['one_off', 'Ponctuel'],
] as const)('names a %s line « %s »', (recurrence, label) => {
  TestBed.configureTestingModule({ providers: [RecurrenceLabelPipe] });

  expect(TestBed.inject(RecurrenceLabelPipe).transform(recurrence)).toBe(label);
});
