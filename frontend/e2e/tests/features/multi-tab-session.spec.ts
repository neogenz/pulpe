import { test, expect } from '../../fixtures/test-fixtures';
import {
  CLIENT_KEY,
  seedStorage,
  setupAuthBypass,
} from '../../utils/auth-bypass';
import type { E2ETestWindow } from '../../types/e2e.types';
import type { Page } from '@playwright/test';

const setLoggedOutState = async (page: Page) => {
  await page.addInitScript(() => {
    const e2eWindow = window as E2ETestWindow;
    e2eWindow.__E2E_AUTH_BYPASS__ = true;
    e2eWindow.__E2E_MOCK_AUTH_STATE__ = {
      user: null,
      session: null,
      isLoading: false,
      isAuthenticated: false,
    };
  });
};

test.describe('Multi-tab session', () => {
  test.use({ auth: { hasClientKey: false } });

  test('logout in one tab signs out the other after refresh', async ({
    authenticatedPage: page,
  }) => {
    await seedStorage(page, 'pulpe-vault-client-key-local', CLIENT_KEY);

    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/(dashboard|budget)/);

    const page2 = await page.context().newPage();
    await setupAuthBypass(page2, { hasClientKey: false });

    await page2.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    await expect(page2).toHaveURL(/\/(dashboard|budget)/);

    await expect(page.getByTestId('user-menu-trigger')).toBeVisible();
    await page.getByTestId('user-menu-trigger').click();
    await expect(page.getByTestId('logout-button')).toBeVisible();
    await page.getByTestId('logout-button').click();
    await expect(page).toHaveURL(/\/(login|welcome)/);

    await setLoggedOutState(page2);
    await page2.reload({ waitUntil: 'domcontentloaded' });
    await expect(page2).toHaveURL(/\/(login|welcome)/);

    const storage = await page2.evaluate(() => ({
      local: localStorage.getItem('pulpe-vault-client-key-local'),
      session: sessionStorage.getItem('pulpe-vault-client-key-session'),
    }));

    expect(storage.local).toBeNull();
    expect(storage.session).toBeNull();
  });
});
