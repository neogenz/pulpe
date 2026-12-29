import { TestBed } from '@angular/core/testing';
import { expect, it } from 'vitest';
import { FinancialLineCard } from './financial-line-card';

it('shows the name struck once the line is pointed, its amount and its frequency', async () => {
  const fixture = TestBed.createComponent(FinancialLineCard);
  fixture.componentRef.setInput('kind', 'expense');
  fixture.componentRef.setInput('name', 'Loyer');
  fixture.componentRef.setInput('amount', 1500);
  fixture.componentRef.setInput('recurrence', 'fixed');
  fixture.componentRef.setInput('dataTestId', 'line-card');
  fixture.componentRef.setInput('isStriked', true);
  await fixture.whenStable();

  const card: HTMLElement = fixture.nativeElement;
  expect(card.querySelector('.line-through')?.textContent?.trim()).toBe(
    'Loyer',
  );
  expect(card.querySelector('pulpe-amount')?.textContent).toMatch(/1.500/);
  expect(card.querySelector('mat-chip')?.textContent?.trim()).toBe('Mensuel');

  fixture.componentRef.setInput('isStriked', false);
  await fixture.whenStable();
  expect(card.querySelector('.line-through')).toBeNull();
});
