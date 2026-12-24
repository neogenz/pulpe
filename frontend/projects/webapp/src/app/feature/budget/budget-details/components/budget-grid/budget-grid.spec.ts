import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import type { TransactionKind } from 'pulpe-shared';
import { describe, expect, it, vi } from 'vitest';
import { TagStore } from '@core/tag';
import { UserSettingsStore } from '@core/user-settings';
import { createMockBudgetLine } from '@app/testing/mock-factories';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { BudgetDetailsStore } from '../../store/budget-details-store';
import { createBudgetLineTableItem } from '../../view-models/budget-item-data-builder';
import { BudgetGrid } from './budget-grid';
import { BudgetGridCard } from './budget-grid-card';
import { BudgetGridMobileCard } from './budget-grid-mobile-card';
import { BudgetGridSection } from './budget-grid-section';

describe('BudgetGrid', () => {
  const setup = (kinds: TransactionKind[], { isMobile = false } = {}) => {
    const openDialog = vi.fn();
    TestBed.configureTestingModule({
      imports: [BudgetGrid],
      providers: [
        provideZonelessChangeDetection(),
        provideAnimationsAsync(),
        ...provideTranslocoForTest(),
        { provide: MatDialog, useValue: { open: openDialog } },
        { provide: TagStore, useValue: { resolveNames: () => [] } },
        {
          provide: UserSettingsStore,
          useValue: { currency: signal('CHF') },
        },
        {
          provide: BudgetDetailsStore,
          useValue: {
            collapsedSections: signal(new Set()),
            setSectionExpanded: vi.fn(),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(BudgetGrid);
    fixture.componentRef.setInput(
      'budgetLineItems',
      kinds.map((kind, index) =>
        createBudgetLineTableItem({
          budgetLine: createMockBudgetLine({ id: `${kind}-${index}`, kind }),
          transactions: [],
        }),
      ),
    );
    fixture.componentRef.setInput('transactionItems', []);
    fixture.componentRef.setInput('isMobile', isMobile);
    fixture.detectChanges();
    return { fixture, openDialog };
  };

  it('puts each forecast under the title of its kind and skips an empty kind', () => {
    const { fixture } = setup(['expense', 'income', 'expense']);

    const sections = fixture.debugElement
      .queryAll(By.directive(BudgetGridSection))
      .map((section) => ({
        title: section.componentInstance.title(),
        count: section.componentInstance.itemCount(),
        lines: section
          .queryAll(By.directive(BudgetGridCard))
          .map((card) => card.componentInstance.item().data.id),
      }));

    expect(sections).toEqual([
      { title: 'Revenus', count: 1, lines: ['income-1'] },
      { title: 'Dépenses', count: 2, lines: ['expense-0', 'expense-2'] },
    ]);
  });

  it('offers the first forecast when the month holds nothing', () => {
    const { fixture } = setup([]);

    expect(fixture.nativeElement.textContent).toContain('Créer une prévision');
    expect(
      fixture.debugElement.queryAll(By.directive(BudgetGridSection)),
    ).toHaveLength(0);
  });

  it.each([
    {
      isMobile: true,
      card: BudgetGridMobileCard,
      opens: 'viewTransactions',
      layout: {
        panelClass: 'full-screen-dialog',
        height: '100dvh',
        width: '100dvw',
        minHeight: '100dvh',
        minWidth: '100dvw',
        maxHeight: '100dvh',
        maxWidth: '100dvw',
      },
    },
    {
      isMobile: false,
      card: BudgetGridCard,
      opens: 'cardClick',
      layout: {
        panelClass: 'side-sheet-panel',
        position: { right: '0', top: '0' },
        height: '100vh',
        width: '480px',
        maxWidth: '90vw',
        enterAnimationDuration: '0ms',
        exitAnimationDuration: '160ms',
      },
    },
  ])(
    'opens the details as $layout.panelClass (phone: $isMobile)',
    ({ isMobile, card, opens, layout }) => {
      const { fixture, openDialog } = setup(['expense'], { isMobile });

      const element = fixture.debugElement.query(By.directive(card));
      element.triggerEventHandler(opens, element.componentInstance.item());

      expect(openDialog).toHaveBeenCalledExactlyOnceWith(
        expect.anything(),
        expect.objectContaining(layout),
      );
    },
  );
});
