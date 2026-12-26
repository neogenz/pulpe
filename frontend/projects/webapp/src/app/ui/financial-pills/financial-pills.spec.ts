import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import { FinancialPills, type FinancialPillsTotals } from './financial-pills';

describe('FinancialPills', () => {
  let fixture: ComponentFixture<FinancialPills>;

  const totals: FinancialPillsTotals = {
    income: 5000,
    expenses: 1500,
    savings: 300,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FinancialPills],
    }).compileComponents();

    fixture = TestBed.createComponent(FinancialPills);
  });

  describe('Rendering', () => {
    it('should expose the localized aria-label on the list', () => {
      fixture.componentRef.setInput('totals', totals);
      fixture.detectChanges();

      const list: HTMLElement =
        fixture.nativeElement.querySelector('[role="list"]');
      expect(list).toBeTruthy();
      expect(list.getAttribute('aria-label')).toBe('Résumé financier');
    });

    it('should display each amount followed by the currency', () => {
      fixture.componentRef.setInput('totals', totals);
      fixture.detectChanges();

      const incomePill: HTMLElement = fixture.nativeElement.querySelector(
        '[data-testid="income-pill"]',
      );
      const expensePill: HTMLElement = fixture.nativeElement.querySelector(
        '[data-testid="expense-pill"]',
      );
      const savingsPill: HTMLElement = fixture.nativeElement.querySelector(
        '[data-testid="savings-pill"]',
      );

      expect(incomePill.textContent).toContain('CHF');
      expect(expensePill.textContent).toContain('CHF');
      expect(savingsPill.textContent).toContain('CHF');
      expect(incomePill.textContent).not.toContain('EUR');
      expect(incomePill.textContent).toMatch(/5[’'\s]?000/);
      expect(expensePill.textContent).toMatch(/1[’'\s]?500/);
      expect(savingsPill.textContent).toContain('300');
    });

    it('should show cents in full or not at all', () => {
      fixture.componentRef.setInput('totals', {
        ...totals,
        expenses: 6281.5,
      } satisfies FinancialPillsTotals);
      fixture.detectChanges();

      const pills: HTMLElement = fixture.nativeElement;
      const expensePill = pills.querySelector('[data-testid="expense-pill"]');
      const incomePill = pills.querySelector('[data-testid="income-pill"]');
      expect(expensePill?.textContent).toMatch(/6[’'\s]?281\.50/);
      expect(incomePill?.textContent).not.toContain('.');
    });

    it('should render the custom currency symbol when provided', () => {
      fixture.componentRef.setInput('totals', totals);
      fixture.componentRef.setInput('currency', 'EUR');
      fixture.detectChanges();

      const incomePill: HTMLElement = fixture.nativeElement.querySelector(
        '[data-testid="income-pill"]',
      );
      expect(incomePill.textContent).toContain('€');
      expect(incomePill.textContent).not.toContain('CHF');
    });

    it('should apply the ph-no-capture class on amount values for privacy', () => {
      fixture.componentRef.setInput('totals', totals);
      fixture.detectChanges();

      const phNodes = fixture.nativeElement.querySelectorAll('.ph-no-capture');
      expect(phNodes.length).toBeGreaterThanOrEqual(3);
    });
  });
});
