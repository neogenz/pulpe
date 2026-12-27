import { isDevMode } from '@angular/core';
import type { Session, User } from '@supabase/supabase-js';

export interface E2EAuthState {
  user: User | null;
  session: Session | null;
  isLoading: boolean;
  isAuthenticated: boolean;
}

export interface E2EWindow extends Window {
  __E2E_AUTH_BYPASS__?: boolean;
  __E2E_MOCK_AUTH_STATE__?: E2EAuthState;
}

/**
 * Checks if the application is running in E2E test mode.
 *
 * SECURITY: E2E bypass is ONLY allowed in development mode.
 * In production builds, this always returns false regardless of window properties,
 * preventing XSS attacks from enabling auth bypass.
 */
export function isE2EMode(): boolean {
  // SECURITY: E2E bypass only works in development mode
  // This prevents XSS attacks from setting window.__E2E_AUTH_BYPASS__ in production
  if (!isDevMode()) {
    return false;
  }

  return (window as E2EWindow).__E2E_AUTH_BYPASS__ === true;
}
