import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { describe, expect, it } from 'vitest';
import { createMockBudgetLine } from '@app/testing/mock-factories';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import type { BudgetLine } from 'pulpe-shared';
import { createBudgetLineTableItem } from '../view-models/budget-item-data-builder';
import { BudgetActionMenu } from './budget-action-menu';

async function openMenu(budgetLine: Partial<BudgetLine>) {
  await TestBed.configureTestingModule({
    imports: [BudgetActionMenu],
    providers: [
      provideZonelessChangeDetection(),
      provideAnimationsAsync(),
      ...provideTranslocoForTest(),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(BudgetActionMenu);
  fixture.componentRef.setInput(
    'item',
    createBudgetLineTableItem({
      budgetLine: createMockBudgetLine({ id: 'line-1', ...budgetLine }),
      transactions: [],
    }),
  );
  fixture.detectChanges();
  const loader = TestbedHarnessEnvironment.loader(fixture);
  const menu = await loader.getHarness(MatMenuHarness);
  await menu.open();
  return menu;
}

describe('BudgetActionMenu', () => {
  it('registers its actions with MatMenu keyboard navigation', async () => {
    const menu = await openMenu({ kind: 'expense', recurrence: 'one_off' });

    expect(await menu.getItems()).not.toHaveLength(0);
    expect(document.activeElement?.hasAttribute('mat-menu-item')).toBe(true);
  });
  it.each([
    { kind: 'expense', shown: true },
    { kind: 'saving', shown: true },
    { kind: 'income', shown: false },
  ] as const)(
    'greys out spread and postpone on a recurring $kind: $shown',
    async ({ kind, shown }) => {
      const menu = await openMenu({ kind, recurrence: 'fixed' });

      const greyed = [];
      for (const item of await menu.getItems()) {
        if (await item.isDisabled())
          greyed.push(await (await item.host()).getAttribute('data-testid'));
      }
      expect(greyed).toEqual(
        shown ? ['spread-disabled-line-1', 'postpone-disabled-line-1'] : [],
      );
    },
  );
});
