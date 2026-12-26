import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { describe, it, expect, beforeEach } from 'vitest';

import { CurrencyInput } from './currency-input';

describe('CurrencyInput', () => {
  let fixture: ComponentFixture<CurrencyInput>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CurrencyInput, FormsModule],
    }).compileComponents();

    fixture = TestBed.createComponent(CurrencyInput);
  });

  describe('Dynamic Currency', () => {
    beforeEach(() => {
      fixture.componentRef.setInput('label', 'Montant');
    });

    it('should render the currency suffix in the template', async () => {
      fixture.componentRef.setInput('currency', 'EUR');
      TestBed.flushEffects();
      fixture.detectChanges();
      await fixture.whenStable();

      const suffix = fixture.nativeElement.querySelector('[matTextSuffix]');
      expect(suffix?.textContent?.trim()).toBe('EUR');
    });

    it('should use the localized Material label as its accessible name', async () => {
      fixture.componentRef.setInput('label', 'Revenu');
      fixture.componentRef.setInput('currency', 'EUR');
      TestBed.flushEffects();
      fixture.detectChanges();
      await fixture.whenStable();

      const input = fixture.nativeElement.querySelector('input');
      const floatingLabel = fixture.nativeElement.querySelector(
        '.mat-mdc-floating-label',
      );
      expect(input?.hasAttribute('aria-label')).toBe(false);
      expect(floatingLabel?.textContent).toContain('Revenu');
    });
  });

  describe('Required amount', () => {
    beforeEach(() => {
      fixture.componentRef.setInput('label', 'Revenu mensuel');
      fixture.componentRef.setInput('required', true);
      fixture.componentRef.setInput(
        'requiredError',
        'Indique un revenu supérieur à 0',
      );
      fixture.detectChanges();
    });

    it('announces a localized error after an empty field is visited', async () => {
      const input: HTMLInputElement =
        fixture.nativeElement.querySelector('input');
      input.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      await fixture.whenStable();

      const error = fixture.nativeElement.querySelector('mat-error');
      expect(error?.textContent?.trim()).toBe(
        'Indique un revenu supérieur à 0',
      );
      expect(input.getAttribute('aria-invalid')).toBe('true');
    });

    it('rejects zero for a required financial amount', async () => {
      const input: HTMLInputElement =
        fixture.nativeElement.querySelector('input');
      input.value = '0';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('blur', { bubbles: true }));
      fixture.detectChanges();
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelector('mat-error')).not.toBeNull();
      expect(input.getAttribute('min')).toBe('0.01');
    });
  });

  it('shows a free hint under the field', async () => {
    fixture.componentRef.setInput('label', 'Valeur actuelle');
    fixture.componentRef.setInput('hint', 'Dernière valeur : 1 000 CHF');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(
      fixture.nativeElement.querySelector('mat-hint').textContent.trim(),
    ).toBe('Dernière valeur : 1 000 CHF');
  });

  it('rejects negative optional amounts', async () => {
    fixture.componentRef.setInput('label', 'Loyer');
    fixture.detectChanges();
    await fixture.whenStable();

    const input: HTMLInputElement =
      fixture.nativeElement.querySelector('input');
    expect(input.getAttribute('min')).toBe('0');
  });
});
