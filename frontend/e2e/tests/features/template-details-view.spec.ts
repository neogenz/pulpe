import { test, test as base, expect } from '../../fixtures/test-fixtures';
import { setupAuthBypass } from '../../utils/auth-bypass';
import { TEST_CONFIG } from '../../config/test-config';
import { TEST_UUIDS } from '../../helpers/api-mocks';

test.describe.configure({ mode: 'parallel' });

test.describe('Template Details View', () => {
  test('should display template details with complete financial summary', async ({
    authenticatedPage,
  }) => {
    // The global mocks handle all API responses
    // Navigate to the default template from global mocks

    // Act - Navigate directly to template details page
    // Using the default template ID from global mocks
    await authenticatedPage.goto(
      `/budget-templates/details/${TEST_CONFIG.TEMPLATES.DEFAULT.id}`,
    );
    await authenticatedPage.waitForLoadState('domcontentloaded');

    // Assert - Verify page loaded correctly
    await expect(
      authenticatedPage.getByTestId('template-detail-page'),
    ).toBeVisible();

    // Verify page title shows template name
    const pageTitle = authenticatedPage.getByTestId('page-title');
    await expect(pageTitle).toBeVisible();
    await expect(pageTitle).toHaveText('E2E Test Template');

    // Verify financial overview section is displayed
    const financialSection = authenticatedPage.locator(
      '[aria-labelledby="financial-summary-heading"]',
    );
    await expect(financialSection).toBeVisible();

    // Verify the three financial pills (Revenus, Dépenses, Épargne)
    await expect(financialSection.getByText('Revenus')).toBeVisible();
    await expect(financialSection.getByText('Dépenses')).toBeVisible();
    await expect(financialSection.getByText('Épargne')).toBeVisible();

    // Verify template lines grid is displayed
    const templateLinesGrid = authenticatedPage.locator(
      'pulpe-template-lines-grid',
    );
    await expect(templateLinesGrid).toBeVisible();

    // Verify forecasts heading
    await expect(
      authenticatedPage.getByRole('heading', { name: 'Prévisions du modèle' }),
    ).toBeVisible();

    // Delete lives in the actions menu, not as a header button
    await authenticatedPage
      .getByTestId('template-detail-actions-button')
      .click();
    await expect(
      authenticatedPage.getByTestId('delete-template-detail-button'),
    ).toBeVisible();
    await authenticatedPage.keyboard.press('Escape');

    // Verify back button exists (without clicking it to avoid navigation issues)
    const backButton = authenticatedPage.getByLabel(
      'Retour à la liste des modèles',
    );
    await expect(backButton).toBeVisible();
  });

  // Use base test with full API mocks + error overrides for template endpoints
  base('should handle template loading errors gracefully', async ({ page }) => {
    // Setup auth bypass with full API mocks for bootstrap
    await setupAuthBypass(page, {
      includeApiMocks: true,
      setLocalStorage: true,
      vaultCodeConfigured: true,
    });

    // Override template endpoints with error responses (LIFO: registered last → matched first)
    await page.route('**/api/v1/budget-templates/error-template', (route) => {
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          error: 'Internal Server Error',
          message: 'Failed to load template',
        }),
      });
    });

    await page.route(
      '**/api/v1/budget-templates/error-template/lines',
      (route) => {
        return route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            error: 'Internal Server Error',
            message: 'Failed to load template lines',
          }),
        });
      },
    );

    await page.addInitScript(() => {
      const entry = {
        version: 1,
        data: 'aa'.repeat(32),
        updatedAt: new Date().toISOString(),
      };
      sessionStorage.setItem(
        'pulpe-vault-client-key-session',
        JSON.stringify(entry),
      );
    });

    // Navigate to the error template and wait for error state
    await page.goto('/budget-templates/details/error-template');

    // Wait for error alert to appear (max 5s)
    const errorContainer = page.getByRole('alert').first();
    await expect(errorContainer).toBeVisible({ timeout: 5000 });
    await expect(errorContainer).toContainText('Une erreur est survenue');

    // Verify retry button is present and clickable
    const retryButton = page.getByRole('button', {
      name: 'Réessayer le chargement',
    });
    await expect(retryButton).toBeVisible();
    await expect(retryButton).toBeEnabled();
  });

  test('should display correct amounts in financial summary', async ({
    authenticatedPage,
  }) => {
    // Navigate directly to template details page using default template
    await authenticatedPage.goto(
      `/budget-templates/details/${TEST_CONFIG.TEMPLATES.DEFAULT.id}`,
    );
    await authenticatedPage.waitForLoadState('domcontentloaded');
    await expect(
      authenticatedPage.getByTestId('template-detail-page'),
    ).toBeVisible();

    // Verify the financial section displays correct calculated values
    const financialSection = authenticatedPage.locator(
      '[aria-labelledby="financial-summary-heading"]',
    );

    // Based on global mock data: income 5000, expenses 2600, savings 500
    // Format is de-CH with no decimals (e.g., "5'000 CHF")
    const incomePill = financialSection.getByTestId('income-pill');
    await expect(incomePill).toContainText(/5.000/);

    // Total expenses: 1800 + 600 + 200 = 2600
    const expensePill = financialSection.getByTestId('expense-pill');
    await expect(expensePill).toContainText(/2.600/);

    // Total savings: 500
    const savingsPill = financialSection.getByTestId('savings-pill');
    await expect(savingsPill).toContainText(/500/);

    // Net balance hero card (5000 - 2600 - 500 = 1900)
    const heroAmount = financialSection.getByTestId('template-hero-amount');
    await expect(heroAmount).toBeVisible();
    await expect(heroAmount).toContainText(/1.900/);
  });

  test('shows the linked savings goal from a single cached list request', async ({
    authenticatedPage: page,
  }) => {
    const goalId = '00000000-0000-4000-a000-000000000601';
    let goalListRequests = 0;
    let goalByIdRequests = 0;

    await page.route('**/api/v1/savings-goals', (route) => {
      goalListRequests += 1;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: [
            {
              id: goalId,
              userId: TEST_CONFIG.USER.ID,
              name: 'Voyage au Japon',
              startDate: null,
              targetAmount: 5000,
              targetDate: null,
              status: 'ACTIVE',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
        }),
      });
    });
    await page.route('**/api/v1/savings-goals/*', (route) => {
      goalByIdRequests += 1;
      return route.abort('failed');
    });
    await page.route(
      `**/api/v1/budget-templates/${TEST_CONFIG.TEMPLATES.DEFAULT.id}/lines`,
      (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: [
              {
                id: TEST_UUIDS.LINE_5,
                templateId: TEST_CONFIG.TEMPLATES.DEFAULT.id,
                savingsGoalId: goalId,
                name: 'Épargne voyage',
                amount: 500,
                kind: 'saving',
                recurrence: 'fixed',
                description: '',
                createdAt: '2026-01-01T00:00:00.000Z',
                updatedAt: '2026-01-01T00:00:00.000Z',
              },
              {
                id: TEST_UUIDS.LINE_4,
                templateId: TEST_CONFIG.TEMPLATES.DEFAULT.id,
                savingsGoalId: null,
                name: 'Transport',
                amount: 200,
                kind: 'expense',
                recurrence: 'fixed',
                description: '',
                createdAt: '2026-01-01T00:00:00.000Z',
                updatedAt: '2026-01-01T00:00:00.000Z',
              },
            ],
          }),
        }),
    );

    await page.goto(
      `/budget-templates/details/${TEST_CONFIG.TEMPLATES.DEFAULT.id}`,
    );

    await expect(
      page.getByTestId(`template-line-linked-goal-${TEST_UUIDS.LINE_5}`),
    ).toContainText('Voyage au Japon');
    await expect(
      page.getByTestId(`template-line-linked-goal-${TEST_UUIDS.LINE_4}`),
    ).toHaveCount(0);
    expect(goalListRequests).toBe(1);
    expect(goalByIdRequests).toBe(0);
  });
});
