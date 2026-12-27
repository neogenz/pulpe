import { ANIMATION_MODULE_TYPE, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createMockBudgetLine,
  createMockTransaction,
} from '@app/testing/mock-factories';
import { TagStore } from '@core/tag';
import { UserSettingsStore } from '@core/user-settings';
import { FinancialKindDirective } from '@ui/financial-kind';
import type {
  BudgetLineTableItem,
  TransactionTableItem,
} from '../../../view-models/table-items.view-model';
import { NameCell } from './name-cell';

const linkedLine: BudgetLineTableItem = {
  data: createMockBudgetLine({
    id: 'line-1',
    name: 'Projet vacances',
    kind: 'saving',
    savingsGoalId: 'goal-1',
  }),
  metadata: {
    itemType: 'budget_line',
    cumulativeBalance: 0,
    kindIcon: 'savings',
    allocationLabel: 'Ajouter une épargne',
    displayName: 'Projet vacances',
  },
};

describe('NameCell', () => {
  let fixture: ComponentFixture<NameCell>;
  let component: NameCell;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [NameCell],
      providers: [
        { provide: ANIMATION_MODULE_TYPE, useValue: 'NoopAnimations' },
        { provide: UserSettingsStore, useValue: { currency: signal('CHF') } },
        {
          provide: TagStore,
          useValue: { resolveNames: vi.fn().mockReturnValue([]) },
        },
      ],
    }).overrideDirective(FinancialKindDirective, { set: { host: {} } });

    fixture = TestBed.createComponent(NameCell);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('line', linkedLine);
  });

  it('shows the current name and reacts to a cached rename', async () => {
    fixture.componentRef.setInput(
      'savingsGoalNameById',
      new Map([['goal-1', 'Vacances']]),
    );
    fixture.detectChanges();

    const affordance = fixture.nativeElement.querySelector(
      '[data-testid="budget-table-linked-goal-line-1"]',
    ) as HTMLElement | null;
    expect(affordance?.textContent).toContain('Vacances');
    expect(affordance?.querySelector('mat-icon')?.textContent?.trim()).toBe(
      'savings',
    );

    fixture.componentRef.setInput(
      'savingsGoalNameById',
      new Map([['goal-1', 'Voyage au Japon']]),
    );
    await fixture.whenStable();
    expect(affordance?.textContent).toContain('Voyage au Japon');
  });

  it('does not render an affordance for an unknown goal id', () => {
    fixture.componentRef.setInput('savingsGoalNameById', new Map());
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="budget-table-linked-goal-line-1"]',
      ),
    ).toBeNull();
  });

  it('shows a padlock only on a forecast that the template no longer changes', async () => {
    const icons = (): string[] =>
      Array.from<HTMLElement>(
        fixture.nativeElement.querySelectorAll('mat-icon'),
      ).map((icon) => icon.textContent!.trim());
    await fixture.whenStable();
    expect(icons()).not.toContain('lock');

    fixture.componentRef.setInput('line', {
      ...linkedLine,
      metadata: { ...linkedLine.metadata, isPropagationLocked: true },
    });
    await fixture.whenStable();
    expect(icons()).toContain('lock');
  });

  describe('savings-goal source (PUL-329)', () => {
    const LONG_NAME =
      'Objectif de rénovation complète de la cuisine et de la salle de bain';

    const sourcedIncome = (
      overrides: Partial<{
        sourceSavingsGoalId: string | null;
        sourceSavingsGoalName: string | null;
      }>,
    ): TransactionTableItem => ({
      data: createMockTransaction({
        id: 'tx-1',
        name: 'Apport cuisine',
        kind: 'income',
        ...overrides,
      }),
      metadata: {
        itemType: 'transaction',
        cumulativeBalance: 0,
        kindIcon: 'trending_up',
        allocationLabel: '',
        displayName: 'Apport cuisine',
      },
    });

    it('hands the whole active source down to the shared line', () => {
      fixture.componentRef.setInput(
        'line',
        sourcedIncome({
          sourceSavingsGoalId: 'goal-1',
          sourceSavingsGoalName: LONG_NAME,
        }),
      );
      fixture.detectChanges();

      expect(component.source()).toEqual({ id: 'goal-1', name: LONG_NAME });
      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="budget-table-source-goal-tx-1"]',
        ),
      ).not.toBeNull();
    });

    it('reports a deleted goal as broken while keeping its last known name', () => {
      fixture.componentRef.setInput(
        'line',
        sourcedIncome({
          sourceSavingsGoalId: null,
          sourceSavingsGoalName: 'Maison',
        }),
      );
      fixture.detectChanges();

      expect(component.source()).toEqual({ id: null, name: 'Maison' });
    });

    it('renders nothing for an ordinary transaction', () => {
      fixture.componentRef.setInput('line', sourcedIncome({}));
      fixture.detectChanges();

      expect(component.source()).toBeNull();
      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="budget-table-source-goal-tx-1"]',
        ),
      ).toBeNull();
    });
  });
});
