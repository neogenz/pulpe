import type { Page } from '@playwright/test';
import type { E2ETestWindow } from '../types/e2e.types';

export async function enableFeatureFlags(
  page: Page,
  flags: Record<string, boolean>,
): Promise<void> {
  await page.addInitScript((injected) => {
    (window as E2ETestWindow).__E2E_POSTHOG_FLAGS__ = injected;
  }, flags);
}
