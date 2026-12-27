import type { Page } from '@playwright/test';
import type { BudgetLine, Transaction, UserSettings } from 'pulpe-shared';
import { createBudgetDetailsMock, TEST_UUIDS } from '../helpers/api-mocks';
import { DEFAULT_API } from '../mocks/api-responses';

/** Answers every request to `url` with this JSON; a function is called again on each request. */
export async function mockJson(
  page: Page,
  url: string | RegExp,
  json: unknown,
): Promise<void> {
  await page.route(url, (route) =>
    route.fulfill({ json: typeof json === 'function' ? json() : json }),
  );
}

/** A server that remembers the month: change the returned object to change its next answer. */
export async function mockMonth(
  page: Page,
  budgetLines: BudgetLine[],
  transactions: Transaction[] = [],
) {
  const month = { budgetLines, transactions };
  await mockJson(page, '**/api/v1/budgets/*/details', () =>
    createBudgetDetailsMock(TEST_UUIDS.BUDGET_1, {
      budget: { rollover: 0 },
      ...month,
    }),
  );
  return month;
}

/** Supabase accepts the new password or the new metadata. */
export async function mockSupabaseUpdateUser(page: Page): Promise<void> {
  await mockJson(page, '**/auth/v1/user**', {
    user: { id: 'e2e-user-id', email: 'e2e-user@test.local' },
  });
}

/** The user's saved settings. A save still goes to the default API, which echoes it. */
export async function mockUserSettings(
  page: Page,
  settings: Partial<UserSettings>,
): Promise<void> {
  await page.route('**/api/v1/users/settings', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({
          json: { success: true, data: { payDayOfMonth: null, ...settings } },
        })
      : route.fallback(),
  );
}

/** Every page needs it, signed in or not: the app asks before it shows anything. */
export async function setupMaintenanceMock(page: Page): Promise<void> {
  await mockJson(page, '**/maintenance/status', {
    maintenanceMode: false,
    message: null,
  });
}

/** Answers the whole API from DEFAULT_API. A route registered later by a test comes first. */
export async function setupApiMocks(page: Page): Promise<void> {
  await page.route('**/api/v1/**', (route) => {
    const request = route.request();
    const row = DEFAULT_API.find(
      ([method, url]) =>
        (method === 'ANY' || method === request.method()) &&
        url.test(request.url()),
    );
    if (!row) {
      // An unknown read goes on to a route registered earlier, then to the network.
      return request.method() === 'GET'
        ? route.fallback()
        : route.fulfill({ json: { success: true, data: {} } });
    }
    const [, , answer] = row;
    if (answer === null) return route.fulfill({ status: 204, body: '' });
    return route.fulfill({
      json: typeof answer === 'function' ? answer(request) : answer,
    });
  });
}
