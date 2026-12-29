import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import type { TransactionKind } from 'pulpe-shared';
import { FinancialKindIndicator } from './financial-kind-indicator';

describe('FinancialKindIndicator', () => {
  let fixture: ComponentFixture<FinancialKindIndicator>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FinancialKindIndicator],
    }).compileComponents();

    fixture = TestBed.createComponent(FinancialKindIndicator);
  });

  describe('Background color by kind', () => {
    const kindColorCases: { kind: TransactionKind; cssVar: string }[] = [
      { kind: 'income', cssVar: '--pulpe-financial-income' },
      { kind: 'expense', cssVar: '--pulpe-financial-expense' },
      { kind: 'saving', cssVar: '--pulpe-financial-savings' },
    ];

    for (const { kind, cssVar } of kindColorCases) {
      it(`should apply ${cssVar} background for kind=${kind}`, () => {
        fixture.componentRef.setInput('kind', kind);
        fixture.detectChanges();

        const indicator: HTMLElement =
          fixture.nativeElement.querySelector('div');
        expect(indicator.style.backgroundColor).toContain(`var(${cssVar})`);
      });
    }
  });

  describe('Size', () => {
    it('should render a 12px dot', () => {
      fixture.componentRef.setInput('kind', 'expense' as TransactionKind);
      fixture.detectChanges();

      const indicator: HTMLElement = fixture.nativeElement.querySelector('div');
      expect(indicator.style.width).toBe('12px');
      expect(indicator.style.height).toBe('12px');
    });
  });
});
