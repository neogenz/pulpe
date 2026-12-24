export { type E2EWindow } from '../../projects/webapp/src/app/core/auth';

/**
 * Minimal user shape for E2E mocks
 */
export interface E2EUser {
  id: string;
  email: string;
  app_metadata?: Record<string, unknown>;
  user_metadata?: Record<string, unknown>;
}

/**
 * Minimal session shape for E2E mocks
 */
export interface E2ESession {
  access_token: string;
  user: E2EUser;
}

/**
 * E2E-specific auth state with relaxed types for mocking
 */
export interface E2EAuthState {
  user: E2EUser;
  session: E2ESession;
  isLoading: boolean;
  isAuthenticated: boolean;
}

/**
 * Extended window interface for E2E testing with relaxed mock types
 */
export interface E2ETestWindow extends Window {
  __E2E_AUTH_BYPASS__?: boolean;
  __E2E_MOCK_AUTH_STATE__?: E2EAuthState;
  __E2E_POSTHOG_FLAGS__?: Record<string, boolean>;
}
