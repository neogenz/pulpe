import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { LOCALE_ID } from '@angular/core';
import { describe, it, expect, beforeEach } from 'vitest';

import { CurrencyConversionBadge } from './currency-conversion-badge';

describe('CurrencyConversionBadge', () => {
  let fixture: ComponentFixture<CurrencyConversionBadge>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CurrencyConversionBadge],
    }).compileComponents();

    fixture = TestBed.createComponent(CurrencyConversionBadge);
  });

  it('should not render when originalAmount is null', () => {
    fixture.detectChanges();
    const icon = fixture.nativeElement.querySelector('mat-icon');
    expect(icon).toBeNull();
  });

  it('should not render when originalCurrency is null', () => {
    fixture.componentRef.setInput('originalAmount', 100);
    TestBed.flushEffects();
    fixture.detectChanges();
    const icon = fixture.nativeElement.querySelector('mat-icon');
    expect(icon).toBeNull();
  });

  it('should render icon when conversion metadata is present', () => {
    fixture.componentRef.setInput('originalAmount', 100);
    fixture.componentRef.setInput('originalCurrency', 'EUR');
    TestBed.flushEffects();
    fixture.detectChanges();
    const icon = fixture.nativeElement.querySelector('mat-icon');
    expect(icon).not.toBeNull();
    expect(icon.textContent?.trim()).toBe('currency_exchange');
  });

  it('should expose an aria-label on the pill derived from the formatted original amount', () => {
    fixture.componentRef.setInput('originalAmount', 100);
    fixture.componentRef.setInput('originalCurrency', 'EUR');
    fixture.componentRef.setInput('tooltipText', 'Converti depuis 100 EUR');
    TestBed.flushEffects();
    fixture.detectChanges();
    const pill = fixture.nativeElement.querySelector('span[role="note"]');
    expect(pill).not.toBeNull();
    expect(pill.getAttribute('aria-label')).toContain('Converti depuis');
    expect(pill.getAttribute('aria-label')).toContain('100');
  });

  it('displays inline pill text containing the formatted original amount when conversion is present', async () => {
    fixture.componentRef.setInput('originalAmount', 42.5);
    fixture.componentRef.setInput('originalCurrency', 'EUR');
    TestBed.flushEffects();
    fixture.detectChanges();
    await fixture.whenStable();

    const pill = fixture.nativeElement.querySelector('.ph-no-capture');
    expect(pill).not.toBeNull();
    expect(pill.textContent).toContain('42,50');
  });

  it('pill is hidden when originalAmount is null', () => {
    fixture.componentRef.setInput('originalCurrency', 'EUR');
    TestBed.flushEffects();
    fixture.detectChanges();

    const pill = fixture.nativeElement.querySelector('.ph-no-capture');
    expect(pill).toBeNull();
  });

  it('formattedOriginalAmount uses CHF locale fr-CH for CHF currency', async () => {
    fixture.componentRef.setInput('originalAmount', 100);
    fixture.componentRef.setInput('originalCurrency', 'CHF');
    TestBed.flushEffects();
    fixture.detectChanges();
    await fixture.whenStable();

    const pill = fixture.nativeElement.querySelector('.ph-no-capture');
    expect(pill).not.toBeNull();
    expect(pill.textContent).toContain('CHF');
    expect(pill.textContent).toContain('100');
  });
});

describe('CurrencyConversionBadge fallback date', () => {
  async function renderFallbackBadge(
    locale: string,
    isoDate: string,
  ): Promise<HTMLElement | null> {
    await TestBed.configureTestingModule({
      imports: [CurrencyConversionBadge],
      providers: [{ provide: LOCALE_ID, useValue: locale }],
    }).compileComponents();

    const fixture = TestBed.createComponent(CurrencyConversionBadge);
    fixture.componentRef.setInput('fallbackDate', isoDate);
    TestBed.flushEffects();
    fixture.detectChanges();
    await fixture.whenStable();

    return fixture.nativeElement.querySelector(
      '[data-testid="currency-conversion-badge-fallback"]',
    );
  }

  // The sentence around the date comes from the catalog, the date itself from
  // LOCALE_ID. Keeping the catalog French here is what isolates the second:
  // a frozen locale renders a French date inside a German sentence.
  it('should format the cached rate date in German for a German interface', async () => {
    const badge = await renderFallbackBadge('de-CH', '2025-01-12');

    expect(badge).not.toBeNull();
    expect(badge?.textContent).toContain('12. Jan.');
  });

  it('should format the cached rate date in French for a French interface', async () => {
    const badge = await renderFallbackBadge('fr-CH', '2025-01-12');

    expect(badge).not.toBeNull();
    expect(badge?.textContent).toContain('12 janv.');
  });
});
