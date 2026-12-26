import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import { createMockTemplateLine } from '@app/testing/mock-factories';
import { TemplateLineCard } from './template-line-card';

describe('TemplateLineCard', () => {
  let fixture: ComponentFixture<TemplateLineCard>;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [TemplateLineCard] });
    fixture = TestBed.createComponent(TemplateLineCard);
  });

  describe('Savings goal affordance', () => {
    it('shows the current linked goal name with a savings icon', () => {
      fixture.componentRef.setInput(
        'line',
        createMockTemplateLine({ id: 'line-1', savingsGoalId: 'goal-1' }),
      );
      fixture.componentRef.setInput('linkedGoalName', 'Vacances');

      fixture.detectChanges();

      const affordance: HTMLElement | null =
        fixture.nativeElement.querySelector(
          '[data-testid="template-line-linked-goal-line-1"]',
        );
      expect(affordance?.textContent).toContain('Vacances');
      expect(affordance?.querySelector('mat-icon')?.textContent?.trim()).toBe(
        'savings',
      );
    });

    it('leaves an unlinked line unchanged', () => {
      fixture.componentRef.setInput(
        'line',
        createMockTemplateLine({ id: 'line-1' }),
      );

      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="template-line-linked-goal-line-1"]',
        ),
      ).toBeNull();
    });
  });
});
