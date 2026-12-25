import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { describe, expect, it } from 'vitest';
import { createMockTransaction } from '@app/testing/mock-factories';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { buildViewData } from '../view-models/budget-item-data-builder';
import { isDataRow } from '../view-models/table-items.view-model';
import { ActionsCell } from './budget-table/cells/actions-cell';
import { TransactionActionMenu } from './transaction-action-menu';

async function openMenu(
  place: 'card' | 'table',
  checkedAt: string | null = null,
) {
  TestBed.configureTestingModule({
    providers: [provideZonelessChangeDetection(), ...provideTranslocoForTest()],
  });
  const [item] = buildViewData({
    budgetLines: [],
    transactions: [
      createMockTransaction({ budgetLineId: null, amount: 80, checkedAt }),
    ],
    postpone: { hasNextMonthBudget: true, nextMonthLabel: 'janvier' },
  }).filter(isDataRow);
  const isTable = place === 'table';
  const fixture = TestBed.createComponent<unknown>(
    isTable ? ActionsCell : TransactionActionMenu,
  );
  fixture.componentRef.setInput(isTable ? 'line' : 'item', item);
  const menu =
    await TestbedHarnessEnvironment.loader(fixture).getHarness(MatMenuHarness);
  await menu.open();
  return Promise.all(
    (await menu.getItems()).map(async (entry) => ({
      id: await (await entry.host()).getAttribute('data-testid'),
      disabled: await entry.isDisabled(),
    })),
  );
}

describe('TransactionActionMenu', () => {
  it('offers « Modifier » on a card but not on a table row, which has no handler for it', async () => {
    const ids = (await openMenu('card')).map(({ id }) => id);
    expect(ids).toEqual([
      expect.stringMatching(/^edit-tx-/),
      expect.stringMatching(/^postpone-tx-/),
      expect.stringMatching(/^spread-tx-/),
      expect.stringMatching(/^delete-tx-/),
    ]);

    TestBed.resetTestingModule();
    const tableIds = (await openMenu('table')).map(({ id }) => id);
    expect(tableIds).toEqual([
      expect.stringMatching(/^spread-tx-/),
      expect.stringMatching(/^postpone-tx-/),
      expect.stringMatching(/^delete-tx-/),
    ]);
  });

  it('greys out « Reporter » on a checked movement instead of hiding it', async () => {
    const items = await openMenu('card', '2026-12-01T00:00:00.000Z');

    expect(items.find(({ id }) => id?.startsWith('postpone-tx-'))).toEqual(
      expect.objectContaining({ disabled: true }),
    );
  });
});
