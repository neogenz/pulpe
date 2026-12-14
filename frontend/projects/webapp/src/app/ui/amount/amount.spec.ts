import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { Amount } from './amount';

function render(value: number) {
  TestBed.configureTestingModule({
    providers: [provideZonelessChangeDetection()],
  });
  const fixture = TestBed.createComponent(Amount);
  fixture.componentRef.setInput('value', value);
  fixture.componentRef.setInput('currency', 'CHF');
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

  it('never shows a single decimal', () => {
    expect(render(1960.5).textContent).toBe('1’960.50 CHF');
  });

  it('rounds a float residue to the cent', () => {
    expect(render(112.22999999999999).textContent).toBe('112.23 CHF');
  });
});
