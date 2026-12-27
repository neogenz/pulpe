import type { Page } from '@playwright/test';
import type { E2ETestWindow } from '../types/e2e.types';
import { TEST_CONFIG } from '../config/test-config';
import { LATEST_RELEASE } from '../../projects/webapp/src/app/layout/whats-new/whats-new-releases';
import { setupApiMocks } from './api';

export const CLIENT_KEY = 'aa'.repeat(32);
// DEMO_CLIENT_KEY, which the app sets when a demo starts
const DEMO_CLIENT_KEY = '0123456789abcdef'.repeat(4);

export interface AuthOptions {
  provider?: 'email' | 'google' | 'apple';
  vaultCodeConfigured?: boolean;
  /** Whether this tab already holds the key that the PIN opens. */
  hasClientKey?: boolean;
  isDemo?: boolean;
}

/** Writes an entry the way the app's StorageService does, on every load of the page, before its scripts run. */
export async function seedStorage(
  page: Page,
  key: string,
  data: unknown,
  store: 'localStorage' | 'sessionStorage' = 'localStorage',
): Promise<void> {
  await page.addInitScript(
    ([key, data, store]) => {
      const entry = { version: 1, data, updatedAt: new Date().toISOString() };
      window[store].setItem(key, JSON.stringify(entry));
    },
    [key, data, store] as const,
  );
}

/**
 * Signs a user in without Supabase and mocks the API. `authenticatedPage` calls it;
 * call it by hand for a second tab, or before a navigation that changes the session.
 */
export async function setupAuthBypass(
  page: Page,
  {
    provider,
    isDemo = false,
    vaultCodeConfigured = !isDemo,
    hasClientKey = true,
  }: AuthOptions = {},
): Promise<void> {
  await page.addInitScript(
    (config) => {
      const e2eWindow = window as unknown as E2ETestWindow;
      e2eWindow.__E2E_AUTH_BYPASS__ = true;

      const mockUser = {
        id: config.USER.ID,
        email: config.USER.EMAIL,
        ...(config.provider && {
          app_metadata: {
            provider: config.provider,
            providers: [config.provider],
          },
        }),
        user_metadata: {
          vaultCodeConfigured: config.vaultCodeConfigured,
          ...(config.isDemo && { is_demo: true }),
        },
        identities: [
          {
            id: 'e2e-identity',
            user_id: config.USER.ID,
            identity_id: 'e2e-identity',
            provider: config.provider ?? 'email',
            identity_data: {},
            last_sign_in_at: new Date().toISOString(),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ],
      };

      e2eWindow.__E2E_MOCK_AUTH_STATE__ = {
        user: mockUser,
        session: {
          access_token: config.TOKENS.ACCESS,
          user: mockUser,
        },
        isLoading: false,
        isAuthenticated: true,
      };
    },
    { ...TEST_CONFIG, provider, vaultCodeConfigured, isDemo },
  );
  if (hasClientKey) {
    await seedStorage(
      page,
      'pulpe-vault-client-key-session',
      isDemo ? DEMO_CLIENT_KEY : CLIENT_KEY,
      'sessionStorage',
    );
  }

  // These three open by themselves and would cover the page.
  await seedStorage(page, 'pulpe-tour-intro', 'true');
  await seedStorage(page, 'pulpe-net-worth-intro-seen', true);
  await seedStorage(page, 'pulpe-whats-new-dismissed', LATEST_RELEASE.version);

  await setupApiMocks(page);
}
