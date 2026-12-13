import type { Page } from '@playwright/test';
import { test, expect } from '../../fixtures/test-fixtures';
import { enableFeatureFlags } from '../../utils/feature-flags';
import { themeColor } from '../../utils/theme-color';

const CHECKING_ID = '11111111-1111-4111-8111-111111111111';
const LOANS_ID = '22222222-2222-4222-8222-222222222222';
const SAVINGS_ID = '77777777-7777-4777-8777-777777777777';

const emptyNetWorth = {
  totals: {
    baseCurrency: 'CHF',
    gross: 0,
    debts: 0,
    net: 0,
    incomplete: false,
  },
  categories: [],
  assets: [],
};

const asset = (
  id: string,
  name: string,
  categoryId: string,
  direction: 'own' | 'owe',
  value: number,
) => ({
  id,
  categoryId,
  name,
  currency: 'CHF',
  direction,
  inPulpe: false,
  archivedAt: null,
  recordedValue: value,
  latestValue: value,
  latestRecordedAt: new Date().toISOString(),
  convertedValue: value,
  suggestion: null,
});

const populatedNetWorth = {
  totals: {
    baseCurrency: 'CHF',
    gross: 10_000,
    debts: 3300,
    net: 6700,
    incomplete: false,
  },
  categories: [
    { id: CHECKING_ID, name: 'Comptes', total: 8000 },
    { id: SAVINGS_ID, name: 'Épargne', total: 2000 },
    { id: LOANS_ID, name: 'Prêts', total: 0 },
  ],
  assets: [
    asset(
      '33333333-3333-4333-8333-333333333333',
      'UBS',
      CHECKING_ID,
      'own',
      8000,
    ),
    asset(
      '66666666-6666-4666-8666-666666666666',
      'Livret',
      SAVINGS_ID,
      'own',
      2000,
    ),
    asset(
      '44444444-4444-4444-8444-444444444444',
      'Compte à découvert',
      CHECKING_ID,
      'own',
      -300,
    ),
    asset(
      '55555555-5555-4555-8555-555555555555',
      'Leasing',
      LOANS_ID,
      'owe',
      3000,
    ),
  ],
};

const UBS_ID = '33333333-3333-4333-8333-333333333333';

/** A server that remembers: the default account, and the archived accounts (archiving drops the default role). */
async function mockAccountState(page: Page, initialDefault: string | null) {
  const state = { defaultId: initialDefault, archived: new Set<string>() };
  await page.route('**/api/v1/assets', (route) =>
    route.fulfill({
      json: {
        success: true,
        data: {
          ...populatedNetWorth,
          assets: populatedNetWorth.assets.map((a) => ({
            ...a,
            archivedAt: state.archived.has(a.id)
              ? '2026-12-01T00:00:00Z'
              : null,
          })),
        },
      },
    }),
  );
  await page.route(/\/api\/v1\/assets\/[0-9a-f-]{36}$/, (route) => {
    const id = route.request().url().split('/').pop()!;
    const { archived } = route.request().postDataJSON() as {
      archived: boolean;
    };
    if (archived) {
      state.archived.add(id);
      if (state.defaultId === id) state.defaultId = null;
    } else state.archived.delete(id);
    const found = populatedNetWorth.assets.find((a) => a.id === id)!;
    return route.fulfill({
      json: {
        success: true,
        data: {
          ...found,
          archivedAt: archived ? '2026-12-01T00:00:00Z' : null,
        },
      },
    });
  });
  await page.route('**/api/v1/users/settings', (route) => {
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON() as {
        defaultAccountId?: string | null;
      };
      if (body.defaultAccountId !== undefined)
        state.defaultId = body.defaultAccountId;
    }
    return route.fulfill({
      json: {
        success: true,
        data: {
          payDayOfMonth: null,
          currency: 'CHF',
          defaultAccountId: state.defaultId,
        },
      },
    });
  });
  return state;
}

test.describe('Mon patrimoine', () => {
  test.beforeEach(async ({ authenticatedPage: page }) => {
    await enableFeatureFlags(page, { net_worth: true });
  });

  test('invites to add a first asset when the net worth is empty', async ({
    authenticatedPage: page,
  }) => {
    await page.route('**/api/v1/assets', (route) =>
      route.fulfill({ json: { success: true, data: emptyNetWorth } }),
    );

    await page.goto('/net-worth');

    await expect(page.getByTestId('net-worth-empty')).toBeVisible();
    await expect(page.getByTestId('net-worth-hero')).toBeHidden();
    await expect(page.getByTestId('net-worth-add-button')).toBeHidden();
    await page.getByTestId('net-worth-empty').getByRole('button').click();
    await expect(page.getByTestId('asset-form-dialog')).toBeVisible();
  });

  test('shows the totals from the API and draws the Sankey', async ({
    authenticatedPage: page,
  }) => {
    await page.route('**/api/v1/assets', (route) =>
      route.fulfill({ json: { success: true, data: populatedNetWorth } }),
    );

    await page.goto('/net-worth');

    await expect(page.getByTestId('net-worth-net')).toContainText('6’700');
    await expect(page.getByTestId('net-worth-gross')).toContainText('10’000');
    await expect(page.getByTestId('net-worth-debts')).toContainText('3’300');
    await expect(
      page.getByTestId('net-worth-sankey').locator('canvas'),
    ).toBeVisible();

    const rows = page.getByTestId('asset-row-name');
    await expect(rows).toHaveText([
      'UBS',
      'Livret',
      'Leasing',
      'Compte à découvert',
    ]);
    await expect(page.getByTestId('asset-overdraft-chip')).toBeVisible();
  });

  test('paints only the delete action of a row menu in the error color', async ({
    authenticatedPage: page,
  }) => {
    await page.route('**/api/v1/assets', (route) =>
      route.fulfill({ json: { success: true, data: populatedNetWorth } }),
    );

    await page.goto('/net-worth');
    await page.getByTestId('asset-row-menu-button').first().click();

    const error = await themeColor(page, '--mat-sys-error');
    const deleteAction = page.getByTestId('asset-delete-action');
    await expect(deleteAction).toHaveCSS('color', error);
    await expect(deleteAction.locator('mat-icon')).toHaveCSS('color', error);
    const archiveAction = page.getByTestId('asset-archive-action');
    await expect(archiveAction).not.toHaveCSS('color', error);
    await expect(archiveAction.locator('mat-icon')).not.toHaveCSS(
      'color',
      error,
    );
  });

  test('opens the detail of a row at its own address, then edits from there', async ({
    authenticatedPage: page,
  }) => {
    const [ubs] = populatedNetWorth.assets;
    await page.route('**/api/v1/assets', (route) =>
      route.fulfill({ json: { success: true, data: populatedNetWorth } }),
    );
    await page.route(`**/api/v1/assets/${ubs.id}/history*`, (route) =>
      route.fulfill({
        json: {
          success: true,
          data: {
            asset: ubs,
            monthEndProjection: { month: 11, year: 2026, value: 8000 },
            entries: [
              {
                type: 'movement',
                id: '88888888-8888-4888-8888-888888888888',
                at: '2026-11-03T09:00:00.000Z',
                name: 'Loyer',
                effect: -1500,
                supersededAt: null,
              },
              {
                type: 'snapshot',
                id: '99999999-9999-4999-8999-999999999999',
                at: '2026-11-01T09:00:00.000Z',
                value: 9500,
              },
            ],
            nextCursor: null,
          },
        },
      }),
    );

    await page.goto('/net-worth');
    await page.getByTestId('asset-row-open-button').first().click();

    await expect(page).toHaveURL(new RegExp(`/net-worth/${ubs.id}$`));
    await expect(page.getByTestId('asset-history-label')).toHaveText([
      'Loyer',
      'Valeur enregistrée',
    ]);
    await expect(page.getByTestId('asset-detail-month-end')).toContainText(
      'Fin novembre : 8’000.00 CHF',
    );

    await page.goBack();
    await expect(page).toHaveURL(/\/net-worth$/);
    await expect(page.getByTestId('net-worth-hero')).toBeVisible();

    await page.goForward();
    await expect(page).toHaveURL(new RegExp(`/net-worth/${ubs.id}$`));
    await expect(page.getByTestId('page-title')).toHaveText('UBS');

    await page.reload();
    await expect(page.getByTestId('page-title')).toHaveText('UBS');

    await page.getByTestId('asset-detail-edit-button').click();
    await expect(page.getByTestId('asset-form-dialog')).toBeVisible();
  });

  test('PUL-398: the default account is explained, set, removed and survives an archiving undone', async ({
    authenticatedPage: page,
  }) => {
    const state = await mockAccountState(page, null);
    await page.goto('/net-worth');
    const row = (name: string) =>
      page.getByTestId('asset-row').filter({ hasText: name });

    // CA28, CA29: menu entry, then the dialog, then the badge.
    await row('UBS').getByTestId('asset-row-menu-button').click();
    await expect(page.getByTestId('asset-archive-hint')).toHaveText(
      'Ne compte plus dans ta fortune. Tu le retrouves dans Archives.',
    );
    await expect(page.getByTestId('asset-delete-hint')).toHaveText(
      'Disparaît avec tout son historique.',
    );
    await page.getByTestId('asset-default-action').click();
    await expect(page.getByTestId('default-account-explanation')).toHaveText(
      'Pulpe choisira toujours ce compte par défaut quand tu ajoutes une dépense ou une épargne. Tu peux le changer à chaque fois.',
    );
    await expect(page.getByTestId('default-account-field')).toHaveText('UBS');
    await page.getByTestId('default-account-confirm-button').click();
    await expect(row('UBS').getByTestId('asset-default-chip')).toBeVisible();
    expect(state.defaultId).toBe(UBS_ID);

    // CA30: the badge reopens the dialog; the menu no longer offers the removal.
    await row('UBS').getByTestId('asset-row-menu-button').click();
    await expect(page.getByTestId('asset-default-action')).toBeHidden();
    await page.keyboard.press('Escape');
    await page
      .getByRole('button', { name: 'Compte par défaut, changer' })
      .click();
    await expect(page.getByTestId('default-account-confirm-button')).toHaveText(
      'Ne plus utiliser par défaut',
    );
    await page.getByTestId('default-account-cancel-button').click();
    await expect(row('UBS').getByTestId('asset-default-chip')).toBeVisible();

    // CA32: archive the default account, then undo: the role comes back.
    await row('UBS').getByTestId('asset-row-menu-button').click();
    await page.getByTestId('asset-archive-action').click();
    await expect(page.getByText('UBS est dans les archives.')).toBeVisible();
    await expect(page.getByTestId('asset-default-chip')).toBeHidden();
    await page.getByRole('button', { name: 'Annuler' }).click();
    await expect(row('UBS').getByTestId('asset-default-chip')).toBeVisible();
    expect(state.defaultId).toBe(UBS_ID);
    expect(state.archived.size).toBe(0);

    // CA30: removing keeps the account, loses the badge.
    await row('UBS').getByTestId('asset-default-chip').click();
    await page.getByTestId('default-account-confirm-button').click();
    await expect(page.getByTestId('asset-default-chip')).toBeHidden();
    expect(state.defaultId).toBeNull();
  });
});
