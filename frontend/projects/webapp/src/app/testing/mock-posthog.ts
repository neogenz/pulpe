import { computed, signal } from '@angular/core';
import { vi } from 'vitest';

/**
 * Creates a mock PostHogService for testing
 * @returns Mock PostHogService with spy functions
 */
export function createMockPostHogService() {
  const isInitialized = signal(true);
  const diagnosticSharingEnabled = signal(true);
  return {
    isInitialized,
    isEnabled: signal(true),
    diagnosticSharingEnabled,
    canCapture: computed(() => isInitialized() && diagnosticSharingEnabled()),
    flagsVersion: signal(0),
    enableTracking: vi.fn(),
    identify: vi.fn(),
    reset: vi.fn(),
    captureEvent: vi.fn(),
    captureException: vi.fn(),
    setPersonProperties: vi.fn(),
    setLocale: vi.fn(),
    capturePendingSignupCompleted: vi.fn(),
    setPendingSignupMethod: vi.fn(),
    clearPendingSignupMethod: vi.fn(),
    setDiagnosticSharingEnabled: vi.fn((enabled: boolean) =>
      diagnosticSharingEnabled.set(enabled),
    ),
    initialize: vi.fn().mockResolvedValue(undefined),
    isFeatureEnabled: vi.fn().mockReturnValue(false),
  };
}

/**
 * Creates a mock Logger for testing
 * @returns Mock Logger with spy functions
 */
export function createMockLogger() {
  return {
    info: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  };
}
