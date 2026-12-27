import { test, expect } from '../../fixtures/test-fixtures';
import { mockUserSettings } from '../../utils/api';
import { seedStorage, setupAuthBypass } from '../../utils/auth-bypass';

test.describe('Authentication', () => {
  test.describe.configure({ mode: 'parallel' });

  for (const locale of ['fr', 'en', 'de', 'it'] as const) {
    test(`should use and persist the landing CTA locale (${locale})`, async ({
      page,
    }) => {
      await page.addInitScript(() => localStorage.clear());

      await page.goto(`/welcome?utm_source=landing&lang=${locale}`);

      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      const persisted = await page.evaluate(() =>
        JSON.parse(localStorage.getItem('pulpe-settings-language') ?? 'null'),
      );
      expect(persisted?.data).toBe(locale);
    });
  }

  test('should expose a single new-password field on signup', async ({
    page,
  }) => {
    await page.goto('/signup');

    const passwordInputs = page.locator('input[autocomplete="new-password"]');

    await expect(passwordInputs).toHaveCount(1);
    await expect(page.getByTestId('password-input')).toHaveAttribute(
      'autocomplete',
      'new-password',
    );
  });

  test('should keep compact password criterion icons unclipped', async ({
    page,
  }) => {
    await page.goto('/signup');

    const icons = page.getByTestId('password-criteria').locator('mat-icon');
    await expect(icons).toHaveCount(3);

    const layouts = await icons.evaluateAll((elements) =>
      elements.map((element) => {
        const style = getComputedStyle(element);
        return {
          height: style.height,
          isInline: element.classList.contains('mat-icon-inline'),
          lineHeight: style.lineHeight,
        };
      }),
    );

    for (const layout of layouts) {
      expect(layout.isInline).toBe(true);
      expect(layout.lineHeight).toBe(layout.height);
    }
  });

  test('should preserve the dashboard language after logout', async ({
    authenticatedPage: page,
    mainLayoutPage,
  }) => {
    await seedStorage(page, 'pulpe-settings-language', 'en');
    await mockUserSettings(page, { locale: 'en' });

    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await mainLayoutPage.performLogout();

    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('should clear session vault key on logout but preserve device trust key', async ({
    page,
    mainLayoutPage,
  }) => {
    await setupAuthBypass(page, { hasClientKey: false });

    await page.addInitScript(() => {
      const path = window.location.pathname;
      if (path === '/login' || path === '/welcome') {
        return;
      }

      const entry = {
        version: 1,
        data: 'aa'.repeat(32),
        updatedAt: new Date().toISOString(),
      };
      localStorage.setItem(
        'pulpe-vault-client-key-local',
        JSON.stringify(entry),
      );
      sessionStorage.setItem(
        'pulpe-vault-client-key-session',
        JSON.stringify(entry),
      );
    });

    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });

    await mainLayoutPage.performLogout();

    const storage = await page.evaluate(() => ({
      local: localStorage.getItem('pulpe-vault-client-key-local'),
      session: sessionStorage.getItem('pulpe-vault-client-key-session'),
    }));

    // Device trust key (app-scoped) is preserved across logout
    expect(storage.local).not.toBeNull();
    // Session key (user-scoped) is cleared on logout
    expect(storage.session).toBeNull();
  });
});
