import type { Page } from '@playwright/test';

// Resolves a Material system color (e.g. --mat-sys-error) to the rgb() string
// getComputedStyle reports, so a test follows the theme instead of a hex copy.
export async function themeColor(page: Page, token: string): Promise<string> {
  return page.evaluate((name) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${name})`;
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, token);
}
