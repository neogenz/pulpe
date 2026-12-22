import { test, expect } from '../../fixtures/test-fixtures';
import { setupAuthBypass } from '../../utils/auth-bypass';
import { setupDemoBypass } from '../../utils/demo-bypass';

test.describe('Suggestion entry', () => {
  test('sits between settings and about in the user menu', async ({
    authenticatedPage: page,
    mainLayoutPage,
  }) => {
    await page.goto('/dashboard');
    await mainLayoutPage.openUserMenu();
    await expect(page.getByTestId('page-tour-button')).toBeVisible();

    const order = await page
      .locator('.mat-mdc-menu-panel [data-testid]')
      .evaluateAll((items) =>
        items.map((item) => item.getAttribute('data-testid')),
      );

    expect(order).toEqual([
      'toggle-amounts-button',
      'page-tour-button',
      'settings-link',
      'suggestion-button',
      'about-button',
      'logout-button',
    ]);
  });

  test('is absent in demo mode', async ({ page, mainLayoutPage }) => {
    await setupAuthBypass(page, {
      includeApiMocks: true,
      setLocalStorage: true,
      vaultCodeConfigured: false,
    });
    await setupDemoBypass(page, {
      userId: 'demo-suggestion-test',
      userEmail: 'demo-suggestion@test.local',
    });
    await page.addInitScript(() => {
      localStorage.setItem(
        'pulpe-demo-mode',
        JSON.stringify({
          version: 2,
          data: true,
          updatedAt: new Date().toISOString(),
        }),
      );
      localStorage.setItem(
        'pulpe-demo-user-email',
        JSON.stringify({
          version: 1,
          data: 'demo-suggestion@test.local',
          updatedAt: new Date().toISOString(),
        }),
      );
    });

    await page.goto('/settings');
    await mainLayoutPage.openUserMenu();

    await expect(page.getByTestId('about-button')).toBeVisible();
    await expect(page.getByTestId('suggestion-button')).toHaveCount(0);
  });

  test('sends a message and thanks the user', async ({
    authenticatedPage: page,
    mainLayoutPage,
  }) => {
    let payload: Record<string, unknown> | undefined;
    await page.route('**/suggestions', (route) => {
      payload = route.request().postDataJSON();
      return route.fulfill({ status: 201 });
    });

    await page.goto('/settings');
    await mainLayoutPage.openUserMenu();
    await page.getByTestId('suggestion-button').click();

    const dialog = page.getByTestId('suggestion-dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByTestId('category-idea').click();
    await dialog.getByTestId('message-input').fill('Une super idée');
    await dialog.getByTestId('send-button').click();

    await expect(dialog).toBeHidden();
    await expect(
      page.getByText(
        'Merci ! Ton message est bien arrivé. Je te réponds par e-mail.',
      ),
    ).toBeVisible();
    expect(payload).toMatchObject({
      category: 'idea',
      message: 'Une super idée',
      platform: 'web',
      screen: '/settings',
    });
  });
});
