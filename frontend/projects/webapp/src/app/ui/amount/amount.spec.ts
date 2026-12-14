import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { Amount } from './amount';

function render(value: number, digits?: string) {
  TestBed.configureTestingModule({
    providers: [provideZonelessChangeDetection()],
  });
  const fixture = TestBed.createComponent(Amount);
  fixture.componentRef.setInput('value', value);
  fixture.componentRef.setInput('currency', 'CHF');
  if (digits) fixture.componentRef.setInput('digits', digits);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('Amount', () => {
  it('keeps the unit in its own smaller span and the text readable as one amount', () => {
    const el = render(29000);
    expect(el.textContent).toBe('29’000 CHF');
    expect(el.querySelectorAll('span')[1].textContent).toBe(' CHF');
  });

  it('shows cents only when the amount has some', () => {
    expect(render(500.5).textContent).toBe('500.50 CHF');
  });

  it('honours an explicit digits policy', () => {
    expect(render(12, '1.2-2').textContent).toBe('12.00 CHF');
  });
});
