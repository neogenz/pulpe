import { test, expect } from '../../fixtures/test-fixtures';
import { setupAuthBypass, setupMaintenanceMock } from '../../utils/auth-bypass';
import type { Page, Route } from '@playwright/test';
import type { E2ETestWindow } from '../../types/e2e.types';
import { TEST_CONFIG } from '../../config/test-config';

const MOCK_RECOVERY_KEY = 'AAAA-BBBB-CCCC-DDDD';
const MOCK_RECOVERY_KEY_LONG =
  'ABCD-EFGH-IJKL-MNOP-QRST-UVWX-YZ12-3456-7890-ABCD-1234-5678-9ABC';

const NAVIGATION_TIMEOUT = 15_000;
const VISIBILITY_TIMEOUT = 10_000;

async function expectDashboardLoaded(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/dashboard/, { timeout: NAVIGATION_TIMEOUT });
  await expect(page.getByTestId('dashboard-page')).toBeVisible({
    timeout: VISIBILITY_TIMEOUT,
  });
}

test.describe('Vault Code', () => {
  test.describe.configure({ mode: 'parallel' });

  // --- Scenario A: Setup vault code (first-time user) ---

  test.describe('Setup vault code', () => {
    test('redirects to setup-vault-code when vaultCodeConfigured is false', async ({
      page,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        provider: 'google',
        vaultCodeConfigured: false,
      });

      await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });

      await expect(page).toHaveURL(/\/setup-vault-code/);
      await expect(page.getByTestId('setup-vault-code-page')).toBeVisible();
    });

    test('shows required error when vault code field is touched empty', async ({
      page,
      vaultCodePage,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: false,
      });

      await vaultCodePage.gotoSetup();

      // Touch the vault code field then blur to trigger validation
      await page.getByTestId('vault-code-input').focus();
      await page.getByTestId('vault-code-input').blur();

      await expect(page.locator('mat-error')).toContainText(
        'Ton code PIN est nécessaire',
      );
    });

    test('shows error when codes do not match', async ({
      page,
      vaultCodePage,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: false,
      });

      await vaultCodePage.gotoSetup();

      await vaultCodePage.fillVaultCode('1234');
      await vaultCodePage.fillConfirmCode('4321');
      // Blur to trigger cross-field validation
      await page.getByTestId('confirm-vault-code-input').blur();

      await expect(page.locator('mat-error')).toContainText(
        'Les deux codes ne sont pas identiques — réessaie',
      );
    });

    test('shows minlength error for short code', async ({
      page,
      vaultCodePage,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: false,
      });

      await vaultCodePage.gotoSetup();

      await vaultCodePage.fillVaultCode('12');
      // Blur to trigger validation
      await page.getByTestId('vault-code-input').blur();

      await expect(page.locator('mat-error')).toContainText(
        'Le code PIN doit faire 4 chiffres',
      );
    });

    test('happy path: setup completes with recovery key dialog', async ({
      page,
      vaultCodePage,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: false,
      });

      // Mock Supabase auth updateUser endpoint (called after setup to mark vaultCodeConfigured)
      await page.route('**/auth/v1/user', (route: Route) => {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: '00000000-0000-4000-a000-000000000201',
            user_metadata: { vaultCodeConfigured: true },
          }),
        });
      });

      await vaultCodePage.gotoSetup();

      await vaultCodePage.fillVaultCode('1234');
      await vaultCodePage.fillConfirmCode('1234');

      await vaultCodePage.submitSetup();

      // Recovery key dialog should appear
      await vaultCodePage.expectRecoveryKeyDialogVisible();
      await vaultCodePage.expectRecoveryKeyDisplayed(MOCK_RECOVERY_KEY);

      // Confirm recovery key by pasting it
      await vaultCodePage.confirmRecoveryKey(MOCK_RECOVERY_KEY);

      // Dialog should close after confirmation (no error visible)
      await expect(page.getByTestId('recovery-key-dialog')).not.toBeVisible();
    });

    test('retries metadata without rotating a confirmed recovery key', async ({
      page,
      vaultCodePage,
    }) => {
      let setupCalls = 0;
      let regenerateCalls = 0;
      let metadataCalls = 0;

      await setupAuthBypass(page, { vaultCodeConfigured: false });
      await page.addInitScript(
        ({ user, tokens }) => {
          localStorage.setItem(
            'sb-localhost-auth-token',
            JSON.stringify({
              access_token: tokens.ACCESS,
              refresh_token: tokens.REFRESH,
              expires_at: Math.floor(Date.now() / 1000) + 3600,
              user: { id: user.ID, email: user.EMAIL },
            }),
          );
        },
        { user: TEST_CONFIG.USER, tokens: TEST_CONFIG.TOKENS },
      );
      await page.route('**/api/v1/encryption/setup-recovery', (route) => {
        setupCalls++;
        return route.fulfill({ json: { recoveryKey: MOCK_RECOVERY_KEY } });
      });
      await page.route('**/api/v1/encryption/regenerate-recovery', (route) => {
        regenerateCalls++;
        return route.fulfill({
          json: { recoveryKey: 'EEEE-FFFF-GGGG-HHHH' },
        });
      });
      await page.route('**/auth/v1/user**', async (route) => {
        metadataCalls++;
        if (metadataCalls === 2) {
          await page.evaluate(() => {
            const state = (window as E2ETestWindow).__E2E_MOCK_AUTH_STATE__;
            if (state) {
              state.user.user_metadata = { vaultCodeConfigured: true };
            }
          });
        }
        return route.fulfill({
          status: metadataCalls === 1 ? 500 : 200,
          json:
            metadataCalls === 1
              ? { message: 'Temporary metadata failure' }
              : {
                  id: TEST_CONFIG.USER.ID,
                  user_metadata: { vaultCodeConfigured: true },
                },
        });
      });

      await vaultCodePage.gotoSetup();
      await vaultCodePage.fillVaultCode('1234');
      await vaultCodePage.fillConfirmCode('1234');
      await vaultCodePage.submitSetup();
      await vaultCodePage.expectRecoveryKeyDialogVisible();
      await vaultCodePage.confirmRecoveryKey(MOCK_RECOVERY_KEY);
      await expect(page.locator('[role="alert"]')).toBeVisible();
      await expect(
        page.getByTestId('setup-vault-code-submit-button'),
      ).toBeEnabled();

      await vaultCodePage.submitSetup();
      await expect.poll(() => metadataCalls).toBe(2);
      await expectDashboardLoaded(page);

      expect(setupCalls).toBe(1);
      expect(regenerateCalls).toBe(0);
      expect(metadataCalls).toBe(2);
      await expect(page.getByTestId('recovery-key-dialog')).toHaveCount(0);
    });

    test('recovery key dialog supports copy and confirmation (case-insensitive)', async ({
      page,
      vaultCodePage,
    }) => {
      await page
        .context()
        .grantPermissions(['clipboard-read', 'clipboard-write']);

      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: false,
      });

      await page.route('**/auth/v1/user', (route: Route) => {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: '00000000-0000-4000-a000-000000000202',
            user_metadata: { vaultCodeConfigured: true },
          }),
        });
      });

      await page.route(
        '**/api/v1/encryption/setup-recovery',
        (route: Route) => {
          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ recoveryKey: MOCK_RECOVERY_KEY_LONG }),
          });
        },
      );

      await vaultCodePage.gotoSetup();
      await vaultCodePage.fillVaultCode('1234');
      await vaultCodePage.fillConfirmCode('1234');
      await vaultCodePage.submitSetup();

      await vaultCodePage.expectRecoveryKeyDialogVisible();
      await vaultCodePage.expectRecoveryKeyDisplayed(MOCK_RECOVERY_KEY_LONG);

      await page.keyboard.press('Escape');
      await vaultCodePage.expectRecoveryKeyDialogVisible();

      await page.getByTestId('copy-recovery-key-button').click();
      await expect(page.getByTestId('copy-recovery-key-button')).toContainText(
        'Copié !',
      );

      const clipboardText = await page.evaluate(() =>
        navigator.clipboard.readText(),
      );
      expect(clipboardText).toBe(MOCK_RECOVERY_KEY_LONG);

      const normalized = MOCK_RECOVERY_KEY_LONG.replace(/-/g, '').toLowerCase();
      await page.getByTestId('recovery-key-confirm-input').fill(normalized);
      await expect(
        page.getByTestId('recovery-key-confirm-button'),
      ).toBeEnabled();
      await page.getByTestId('recovery-key-confirm-button').click();

      await expect(page.getByTestId('recovery-key-dialog')).not.toBeVisible();
    });
  });

  // --- Scenario B: Enter vault code (returning user) ---

  test.describe('Enter vault code', () => {
    test('redirects to enter-vault-code when vaultCodeConfigured but no client key', async ({
      page,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        provider: 'google',
        vaultCodeConfigured: true,
      });

      await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });

      await expect(page).toHaveURL(/\/enter-vault-code/);
      await expect(page.getByTestId('enter-vault-code-page')).toBeVisible();
    });

    test('happy path: enter code redirects to dashboard', async ({
      page,
      vaultCodePage,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: true,
      });

      await vaultCodePage.gotoEnter();

      await vaultCodePage.fillVaultCode('1234');
      await vaultCodePage.submitEnter();

      await expect(page).toHaveURL(/\/dashboard/, {
        timeout: NAVIGATION_TIMEOUT,
      });
    });

    test('shows error on 400 response (incorrect code)', async ({
      page,
      vaultCodePage,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: true,
      });

      // Override validate-key endpoint to return 400 (simulates wrong vault code)
      await page.route('**/api/v1/encryption/validate-key', (route: Route) => {
        return route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Key check failed' }),
        });
      });

      await vaultCodePage.gotoEnter();

      await vaultCodePage.fillVaultCode('9999');
      await vaultCodePage.submitEnter();

      // Error alert should show
      await expect(page.locator('[role="alert"]')).toContainText(
        'Ce code ne semble pas correct',
      );
    });

    test('lost code link navigates to recover page', async ({
      page,
      vaultCodePage,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: true,
      });

      await vaultCodePage.gotoEnter();

      await vaultCodePage.clickLostCodeLink();

      await expect(page).toHaveURL(/\/recover-vault-code/);
    });

    test('logout from vault code screen redirects to login', async ({
      page,
      vaultCodePage,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: true,
      });

      await vaultCodePage.gotoEnter();
      await page.getByTestId('vault-code-logout-button').click();

      await expect(page).toHaveURL(/\/(login|welcome)/);
    });

    test('rate limiting (429) shows error after multiple failed attempts', async ({
      page,
      vaultCodePage,
    }) => {
      let attemptCount = 0;

      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: true,
      });

      await page.route('**/api/v1/encryption/validate-key', (route: Route) => {
        attemptCount++;
        if (attemptCount >= 6) {
          return route.fulfill({
            status: 429,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Too many requests' }),
          });
        }
        return route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Key check failed' }),
        });
      });

      await vaultCodePage.gotoEnter();

      for (let i = 0; i < 6; i++) {
        await vaultCodePage.fillVaultCode('9999');
        await vaultCodePage.submitEnter();

        if (i < 5) {
          await expect(page.locator('[role="alert"]')).toContainText(
            'Ce code ne semble pas correct',
          );
          await page.getByTestId('vault-code-input').clear();
        }
      }

      await expect(page.locator('[role="alert"]')).toContainText(
        'Trop de tentatives, patiente quelques minutes',
      );
    });

    test('remember device checkbox stores key in localStorage and persists after logout', async ({
      page,
      vaultCodePage,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: true,
      });

      await vaultCodePage.gotoEnter();
      await vaultCodePage.toggleRememberDevice();
      await vaultCodePage.fillVaultCode('1234');
      await vaultCodePage.submitEnter();

      await expect(page).toHaveURL(/\/dashboard/, {
        timeout: NAVIGATION_TIMEOUT,
      });

      const storageBeforeLogout = await page.evaluate(() =>
        localStorage.getItem('pulpe-vault-client-key-local'),
      );
      expect(storageBeforeLogout).not.toBeNull();

      await page.getByTestId('user-menu-trigger').click();
      await page.getByTestId('logout-button').click();

      await expect(page).toHaveURL(/\/(login|welcome)/);

      const storageAfterLogout = await page.evaluate(() =>
        localStorage.getItem('pulpe-vault-client-key-local'),
      );
      expect(storageAfterLogout).not.toBeNull();
    });
  });

  // --- Scenario C: Recover vault code ---

  test.describe('Recover vault code', () => {
    test('happy path: recover and show new recovery key', async ({
      page,
      vaultCodePage,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: true,
      });

      await vaultCodePage.gotoRecover();

      await vaultCodePage.fillRecoveryKey('XXXX-YYYY-ZZZZ-1234');
      await vaultCodePage.fillNewVaultCode('4321');
      await vaultCodePage.fillConfirmCode('4321');

      await vaultCodePage.submitRecover();

      // New recovery key dialog should appear
      await vaultCodePage.expectRecoveryKeyDialogVisible();
      await vaultCodePage.expectRecoveryKeyDisplayed(MOCK_RECOVERY_KEY);

      await vaultCodePage.confirmRecoveryKey(MOCK_RECOVERY_KEY);

      await expect(page).toHaveURL(/\/dashboard/, {
        timeout: NAVIGATION_TIMEOUT,
      });
    });

    test('formats recovery key input to uppercase grouped format', async ({
      page,
      vaultCodePage,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: true,
      });

      await vaultCodePage.gotoRecover();

      const recoveryInput = page.getByTestId('recovery-key-input');
      await recoveryInput.fill('abcd2345efgh');

      await expect(recoveryInput).toHaveValue('ABCD-2345-EFGH');
    });

    test('shows error on invalid recovery key (400)', async ({
      page,
      vaultCodePage,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: true,
      });

      // Override recover endpoint to return 400
      await page.route('**/api/v1/encryption/recover', (route: Route) => {
        return route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Invalid recovery key' }),
        });
      });

      await vaultCodePage.gotoRecover();

      await vaultCodePage.fillRecoveryKey('INVALID-KEY-HERE');
      await vaultCodePage.fillNewVaultCode('4321');
      await vaultCodePage.fillConfirmCode('4321');

      await vaultCodePage.submitRecover();

      await expect(page.locator('[role="alert"]')).toContainText(
        'Clé de récupération invalide',
      );
    });

    test('back link navigates to enter vault code', async ({
      page,
      vaultCodePage,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: true,
      });

      await vaultCodePage.gotoRecover();

      // Click the "Retour" back link
      await page.getByRole('button', { name: 'Retour' }).click();

      await expect(page).toHaveURL(/\/enter-vault-code/);
    });
  });

  // --- Scenario D: Remember device storage behavior ---

  test.describe('Remember device storage', () => {
    test('stores client key in localStorage when remember device is checked', async ({
      page,
      vaultCodePage,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: true,
      });

      await vaultCodePage.gotoEnter();
      await vaultCodePage.toggleRememberDevice();
      await vaultCodePage.fillVaultCode('1234');
      await vaultCodePage.submitEnter();

      await expectDashboardLoaded(page);

      const storage = await page.evaluate(() => ({
        local: localStorage.getItem('pulpe-vault-client-key-local'),
        session: sessionStorage.getItem('pulpe-vault-client-key-session'),
      }));

      expect(storage.local).not.toBeNull();
      expect(storage.session).toBeNull();

      const parsed: { data?: string } = JSON.parse(storage.local!);
      expect(parsed.data).toMatch(/^[0-9a-f]{64}$/i);
    });

    test('stores client key in sessionStorage when remember device is unchecked', async ({
      page,
      vaultCodePage,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: true,
      });

      await vaultCodePage.gotoEnter();
      await vaultCodePage.fillVaultCode('1234');
      await vaultCodePage.submitEnter();

      await expectDashboardLoaded(page);

      const storage = await page.evaluate(() => ({
        local: localStorage.getItem('pulpe-vault-client-key-local'),
        session: sessionStorage.getItem('pulpe-vault-client-key-session'),
      }));

      expect(storage.local).toBeNull();
      expect(storage.session).not.toBeNull();

      const parsed: { data?: string } = JSON.parse(storage.session!);
      expect(parsed.data).toMatch(/^[0-9a-f]{64}$/i);
    });

    test('localStorage client key persists across new context', async ({
      page,
      browser,
      vaultCodePage,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: true,
      });

      await vaultCodePage.gotoEnter();
      await vaultCodePage.toggleRememberDevice();
      await vaultCodePage.fillVaultCode('1234');
      await vaultCodePage.submitEnter();

      await expectDashboardLoaded(page);

      const storageState = await page.context().storageState();
      const newContext = await browser.newContext({ storageState });
      const newPage = await newContext.newPage();

      await setupAuthBypass(newPage, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: true,
      });
      await setupMaintenanceMock(newPage);

      await newPage.goto('/dashboard', { waitUntil: 'domcontentloaded' });
      await expect(newPage).toHaveURL(/\/dashboard/);

      await newContext.close();
    });

    test('sessionStorage client key does not persist across new tab', async ({
      page,
      vaultCodePage,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: true,
      });

      await vaultCodePage.gotoEnter();
      await vaultCodePage.fillVaultCode('1234');
      await vaultCodePage.submitEnter();

      await expectDashboardLoaded(page);

      const secondPage = await page.context().newPage();
      await setupAuthBypass(secondPage, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: true,
      });
      await setupMaintenanceMock(secondPage);

      await secondPage.goto('/dashboard', { waitUntil: 'domcontentloaded' });
      await expect(secondPage).toHaveURL(/\/enter-vault-code/);
    });
  });

  // --- Vault code changed on another device ---

  test.describe('Stale key', () => {
    test('lands on the PIN screen and closes the open dialog when the server refuses the stored key', async ({
      authenticatedPage,
    }) => {
      await authenticatedPage.route(
        '**/api/v1/transactions/search*',
        (route: Route) =>
          route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({
              success: false,
              statusCode: 400,
              error: 'EncryptionException',
              code: 'ERR_ENCRYPTION_KEY_CHECK_FAILED',
              message: 'Key check failed',
            }),
          }),
      );
      await authenticatedPage.goto('/budget');
      await authenticatedPage.getByTestId('search-transactions-btn').click();

      await authenticatedPage
        .getByRole('dialog')
        .getByRole('textbox')
        .fill('Courses');

      await expect(authenticatedPage).toHaveURL(/\/enter-vault-code/);
      await expect(
        authenticatedPage.getByTestId('enter-vault-code-page'),
      ).toBeVisible();
      await expect(authenticatedPage.getByRole('dialog')).toHaveCount(0);
    });
  });

  // --- Scenario E: Non-regression email/password ---

  test.describe('Non-regression', () => {
    test('email user with vault code configured and client key accesses dashboard directly', async ({
      page,
    }) => {
      await setupAuthBypass(page, {
        includeApiMocks: true,
        setLocalStorage: true,
        vaultCodeConfigured: true,
      });

      // Inject a valid client key into session storage to bypass encryption guard
      await page.addInitScript(() => {
        const validKeyHex = 'aa'.repeat(32); // 64 hex chars, valid key
        const entry = {
          version: 1,
          data: validKeyHex,
          updatedAt: new Date().toISOString(),
        };
        sessionStorage.setItem(
          'pulpe-vault-client-key-session',
          JSON.stringify(entry),
        );
      });

      await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });

      // Should NOT redirect to vault code pages
      await expect(page).toHaveURL(/\/dashboard/);
    });
  });
});
