import { type Page, type Route } from '@playwright/test';
import { test, expect } from '../../fixtures/test-fixtures';
import {
  createBudgetDetailsMock,
  createBudgetLineMock,
  TEST_UUIDS,
} from '../../helpers/api-mocks';

const RESTOS_ID = '00000000-0000-4000-a000-000000004001';
const SANTE_ID = '00000000-0000-4000-a000-000000004002';
const LONGEST_NAME = 'Abonnementsetcotisationsannuel';
const DUPLICATE = 'Un tag porte déjà ce nom';

function tag(id: string, name: string) {
  return {
    id,
    userId: TEST_UUIDS.USER_1,
    name,
    createdAt: '2026-07-01T00:00:00.000Z',
    updatedAt: '2026-07-01T00:00:00.000Z',
  };
}

/** A tiny server: unique names ignoring case, deletion unlinks the lines. */
async function mockTagServer(page: Page) {
  let tags = [tag(RESTOS_ID, 'Restos'), tag(SANTE_ID, 'Santé')];
  let lineTagIds = [RESTOS_ID, SANTE_ID];
  let heldList: Promise<void> | undefined;

  const isTaken = (name: string, ownId?: string) =>
    tags.some(
      (other) =>
        other.id !== ownId && other.name.toLowerCase() === name.toLowerCase(),
    );
  const refuse = (route: Route) =>
    route.fulfill({
      status: 409,
      json: {
        success: false,
        error: 'BusinessException',
        code: 'ERR_TAG_ALREADY_EXISTS',
        message: 'Tag already exists',
      },
    });

  await page.route('**/api/v1/tags', async (route) => {
    if (route.request().method() === 'POST') {
      const { name } = route.request().postDataJSON();
      if (isTaken(name)) return refuse(route);
      const created = tag(
        `00000000-0000-4000-a000-00000000500${tags.length}`,
        name,
      );
      tags = [...tags, created];
      return route.fulfill({
        status: 201,
        json: { success: true, data: created },
      });
    }
    await heldList;
    const byName = tags.toSorted((a, b) => a.name.localeCompare(b.name));
    return route.fulfill({ json: { success: true, data: byName } });
  });

  await page.route('**/api/v1/tags/*', (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-1)!;
    if (route.request().method() === 'DELETE') {
      tags = tags.filter((existing) => existing.id !== id);
      lineTagIds = lineTagIds.filter((tagId) => tagId !== id);
      return route.fulfill({ json: { success: true, message: 'Deleted' } });
    }
    const { name } = route.request().postDataJSON();
    if (isTaken(name, id)) return refuse(route);
    const renamed = tag(id, name);
    tags = tags.map((existing) => (existing.id === id ? renamed : existing));
    return route.fulfill({ json: { success: true, data: renamed } });
  });

  await page.route('**/api/v1/budgets/*/details', (route) =>
    route.fulfill({
      json: createBudgetDetailsMock(TEST_UUIDS.BUDGET_1, {
        budgetLines: [
          createBudgetLineMock(TEST_UUIDS.LINE_1, TEST_UUIDS.BUDGET_1, {
            name: 'Sorties du mois',
            amount: 250,
            tagIds: lineTagIds,
          }),
        ],
      }),
    }),
  );

  return {
    /** Keeps the next list reads unanswered until the returned call. */
    holdList(): () => void {
      let release: () => void = () => undefined;
      heldList = new Promise((resolve) => (release = resolve));
      return release;
    },
  };
}

async function openTagsFromMenu(page: Page): Promise<void> {
  await page.getByTestId('user-menu-trigger').click();
  await page.getByTestId('settings-link').click();
  await page.getByTestId('tags-settings-link').click();
  await expect(page.getByTestId('tags-list')).toBeVisible();
}

/** History navigation stays inside the app: nothing is reloaded. */
async function goBackToBudget(page: Page): Promise<void> {
  await page.goBack();
  await page.goBack();
  await expect(page.getByText('Sorties du mois').first()).toBeVisible();
}

async function chooseTagAction(
  page: Page,
  name: string,
  action: 'rename' | 'delete',
): Promise<void> {
  await page
    .getByRole('button', { name: `Actions pour le tag ${name}` })
    .click();
  await page.getByTestId(`${action}-tag-action`).click();
}

for (const width of [375, 1280]) {
  test(`creates, renames and deletes tags at ${width}px`, async ({
    authenticatedPage: page,
    budgetDetailsPage,
  }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width, height: 900 });
    const server = await mockTagServer(page);
    const names = page.getByTestId('tag-name');
    const rowTags = page.getByRole('note').first();
    const nameInput = page.getByTestId('tag-name-input');
    const dialog = page.getByTestId('tag-name-dialog');

    await budgetDetailsPage.goto(TEST_UUIDS.BUDGET_1);
    await expect(rowTags).toHaveAttribute('aria-label', /Restos/);
    await page.evaluate(() => Object.assign(window, { neverReloaded: true }));
    await openTagsFromMenu(page);
    await expect(names).toHaveText(['Restos', 'Santé']);

    const releaseList = server.holdList();
    await page.getByTestId('create-tag-button').click();
    await expect(nameInput).toBeFocused();
    await nameInput.fill(LONGEST_NAME);
    await nameInput.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(names).toHaveText(['Restos', 'Santé', LONGEST_NAME]);
    await expect(page.getByTestId('tags-loading')).toBeHidden();
    releaseList();
    await expect(names).toHaveText([LONGEST_NAME, 'Restos', 'Santé']);
    await expect(page.getByTestId('tag-counter')).toHaveText(
      '3 tags personnels',
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: testInfo.outputPath(`tags-${width}.png`),
      fullPage: true,
    });

    await page.getByTestId('create-tag-button').click();
    await expect(nameInput).toBeFocused();
    await nameInput.fill('santé');
    await page.getByTestId('tag-name-submit-button').click();
    await expect(dialog.getByRole('alert')).toHaveText(new RegExp(DUPLICATE));
    await page.getByTestId('tag-name-cancel-button').click();

    await chooseTagAction(page, 'Restos', 'rename');
    await expect(nameInput).toBeFocused();
    await nameInput.fill('santé');
    await nameInput.press('Enter');
    await expect(dialog.getByRole('alert')).toHaveText(new RegExp(DUPLICATE));
    await expect(nameInput).toHaveValue('santé');
    await page.screenshot({
      path: testInfo.outputPath(`refused-${width}.png`),
    });
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(names).toHaveText([LONGEST_NAME, 'Restos', 'Santé']);

    await page
      .getByRole('button', { name: 'Actions pour le tag Restos' })
      .focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('rename-tag-action')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(nameInput).toBeFocused();
    await nameInput.fill('Sorties');
    await nameInput.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(names).toHaveText([LONGEST_NAME, 'Santé', 'Sorties']);

    await goBackToBudget(page);
    await expect(rowTags).toHaveAttribute('aria-label', /Sorties/);
    await expect(rowTags).not.toHaveAttribute('aria-label', /Restos/);
    if (width === 375) {
      await page.getByTestId('tag-filter-dialog-trigger').click();
      await page.getByTestId('tag-filter-search').fill('sante');
      await expect(page.getByRole('option')).toHaveText(['Santé']);
      await page.getByTestId('tag-filter-search').fill('');
      await expect(page.getByRole('option')).toHaveText(['Santé', 'Sorties']);
      await page.keyboard.press('Escape');
    } else {
      await expect(page.getByTestId(`tag-filter-${RESTOS_ID}`)).toHaveText(
        'Sorties',
      );
    }
    await page.getByTestId(`card-menu-${TEST_UUIDS.LINE_1}`).click();
    await page.getByTestId(`edit-${TEST_UUIDS.LINE_1}`).click();
    await expect(page.locator('mat-chip-row')).toContainText([
      'Sorties',
      'Santé',
    ]);
    await page.keyboard.press('Escape');
    await expect(page.locator('mat-chip-row')).toHaveCount(0);

    await openTagsFromMenu(page);
    await chooseTagAction(page, 'Sorties', 'delete');
    const confirmation = page.getByTestId('confirmation-dialog');
    await expect(confirmation).toContainText('« Sorties » sera retiré');
    await page.getByTestId('confirmation-confirm-button').click();
    await expect(page.getByText('Tag supprimé')).toBeVisible();
    await expect(names).toHaveText([LONGEST_NAME, 'Santé']);

    await goBackToBudget(page);
    await expect(rowTags).toHaveAttribute('aria-label', /: Santé$/);
    await expect(page.getByText(/250/).first()).toBeVisible();
    await expect(page.locator('body')).not.toContainText(RESTOS_ID);
    if (width === 1280) {
      await expect(page.getByTestId(`tag-filter-${RESTOS_ID}`)).toBeHidden();
    }
    expect(await page.evaluate(() => 'neverReloaded' in window)).toBe(true);
    expect(errors).toEqual([]);
  });
}
