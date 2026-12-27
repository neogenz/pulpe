import { test, expect } from '../../fixtures/test-fixtures';
import { setupAuthBypass } from '../../utils/auth-bypass';
import type { Page } from '@playwright/test';
import type { E2ETestWindow } from '../../types/e2e.types';
import { TEST_CONFIG } from '../../config/test-config';
import { mockJson } from '../../utils/api';

const MOCK_RECOVERY_KEY = 'AAAA-BBBB-CCCC-DDDD';
const MOCK_RECOVERY_KEY_LONG =
  'ABCD-EFGH-IJKL-MNOP-QRST-UVWX-YZ12-3456-7890-ABCD-1234-5678-9ABC';

async function expectDashboardLoaded(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
  await expect(page.getByTestId('dashboard-page')).toBeVisible();
}

const storedClientKeys = (page: Page) =>
  page.evaluate(() => ({
    device: localStorage.getItem('pulpe-vault-client-key-local'),
    tab: sessionStorage.getItem('pulpe-vault-client-key-session'),
  }));

test.describe('Vault Code', () => {
  test.describe.configure({ mode: 'parallel' });

  test.describe('without a PIN yet', () => {
    test.use({ auth: { vaultCodeConfigured: false, hasClientKey: false } });

    test('redirects to the PIN setup', async ({ authenticatedPage: page }) => {
      await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });

      await expect(page).toHaveURL(/\/setup-vault-code/);
      await expect(page.getByTestId('setup-vault-code-page')).toBeVisible();
    });

    test('retries metadata without rotating a confirmed recovery key', async ({
      authenticatedPage: page,
      vaultCodePage,
    }) => {
      let setupCalls = 0;
      let regenerateCalls = 0;
      let metadataCalls = 0;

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
      authenticatedPage: page,
      vaultCodePage,
    }) => {
      await page
        .context()
        .grantPermissions(['clipboard-read', 'clipboard-write']);

      await mockJson(page, '**/auth/v1/user', {
        id: '00000000-0000-4000-a000-000000000202',
        user_metadata: { vaultCodeConfigured: true },
      });

      await mockJson(page, '**/api/v1/encryption/setup-recovery', {
        recoveryKey: MOCK_RECOVERY_KEY_LONG,
      });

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

  test.describe('with a PIN and no key in this tab', () => {
    test.use({ auth: { hasClientKey: false } });

    test('redirects to the PIN entry', async ({ authenticatedPage: page }) => {
      await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });

      await expect(page).toHaveURL(/\/enter-vault-code/);
      await expect(page.getByTestId('enter-vault-code-page')).toBeVisible();
    });

    test('a remembered device keeps the key after logout', async ({
      authenticatedPage: page,
      vaultCodePage,
      mainLayoutPage,
    }) => {
      await vaultCodePage.gotoEnter();
      await vaultCodePage.toggleRememberDevice();
      await vaultCodePage.fillVaultCode('1234');
      await expectDashboardLoaded(page);

      const { device, tab } = await storedClientKeys(page);
      expect(JSON.parse(device ?? '{}').data).toMatch(/^[0-9a-f]{64}$/i);
      expect(tab).toBeNull();

      await mainLayoutPage.performLogout();

      expect((await storedClientKeys(page)).device).toBe(device);
    });

    test('without the box ticked, the key stays in its own tab', async ({
      authenticatedPage: page,
      vaultCodePage,
    }) => {
      await vaultCodePage.gotoEnter();
      await vaultCodePage.fillVaultCode('1234');
      await expectDashboardLoaded(page);

      const { device, tab } = await storedClientKeys(page);
      expect(device).toBeNull();
      expect(JSON.parse(tab ?? '{}').data).toMatch(/^[0-9a-f]{64}$/i);

      const secondPage = await page.context().newPage();
      await setupAuthBypass(secondPage, { hasClientKey: false });

      await secondPage.goto('/dashboard', { waitUntil: 'domcontentloaded' });
      await expect(secondPage).toHaveURL(/\/enter-vault-code/);
    });

    test('recovers with the recovery key and shows the new one', async ({
      authenticatedPage: page,
      vaultCodePage,
    }) => {
      await vaultCodePage.gotoRecover();

      await vaultCodePage.fillRecoveryKey('XXXX-YYYY-ZZZZ-1234');
      await vaultCodePage.fillNewVaultCode('4321');
      await vaultCodePage.fillConfirmCode('4321');
      await vaultCodePage.submitRecover();

      await vaultCodePage.expectRecoveryKeyDialogVisible();
      await vaultCodePage.expectRecoveryKeyDisplayed(MOCK_RECOVERY_KEY);
      await vaultCodePage.confirmRecoveryKey(MOCK_RECOVERY_KEY);

      await expectDashboardLoaded(page);
    });
  });

  test('lands on the PIN screen and closes the open dialog when the server refuses the stored key', async ({
    authenticatedPage: page,
  }) => {
    await page.route('**/api/v1/transactions/search*', (route) =>
      route.fulfill({
        status: 400,
        json: {
          success: false,
          statusCode: 400,
          error: 'EncryptionException',
          code: 'ERR_ENCRYPTION_KEY_CHECK_FAILED',
          message: 'Key check failed',
        },
      }),
    );
    await page.goto('/budget');
    await page.getByTestId('search-transactions-btn').click();

    await page.getByRole('dialog').getByRole('textbox').fill('Courses');

    await expect(page).toHaveURL(/\/enter-vault-code/);
    await expect(page.getByTestId('enter-vault-code-page')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});
