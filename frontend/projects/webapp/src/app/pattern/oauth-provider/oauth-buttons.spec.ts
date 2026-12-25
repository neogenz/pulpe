import { TestBed } from '@angular/core/testing';
import { ANALYTICS_EVENTS } from 'pulpe-shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { PostHogService } from '@core/analytics/posthog';
import { AuthOAuthService } from '@core/auth';
import { Logger } from '@core/logging/logger';
import { OAuthButtons } from './oauth-buttons';

describe('OAuthButtons', () => {
  const authOAuth = { signInWithOAuth: vi.fn() };
  const logger = { error: vi.fn() };
  const postHog = {
    setPendingSignupMethod: vi.fn(),
    clearPendingSignupMethod: vi.fn(),
    captureEvent: vi.fn(),
  };

  async function render(inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(OAuthButtons);
    const setInputs = (values: Record<string, unknown>) =>
      Object.entries(values).forEach(([name, value]) =>
        fixture.componentRef.setInput(name, value),
      );
    setInputs({ testIdSuffix: 'oauth-button', ...inputs });
    const errors: string[] = [];
    const busy: boolean[] = [];
    fixture.componentInstance.authError.subscribe((e) => errors.push(e));
    fixture.componentInstance.busyChange.subscribe((b) => busy.push(b));
    await fixture.whenStable();
    const button = (provider: 'apple' | 'google'): HTMLButtonElement =>
      fixture.nativeElement.querySelector(
        `[data-testid="${provider}-oauth-button"]`,
      );
    const click = async (provider: 'apple' | 'google') => {
      button(provider).click();
      await fixture.whenStable();
    };
    return { fixture, button, click, errors, busy };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    authOAuth.signInWithOAuth.mockResolvedValue({ success: true });
    TestBed.configureTestingModule({
      providers: [
        ...provideTranslocoForTest(),
        { provide: AuthOAuthService, useValue: authOAuth },
        { provide: Logger, useValue: logger },
        { provide: PostHogService, useValue: postHog },
      ],
    });
  });

  it.each([
    ['google', 'Continuer avec Google'],
    ['apple', 'Continuer avec Apple'],
  ] as const)(
    'leaves for %s, back to the page asked for',
    async (id, label) => {
      const { button, click } = await render({ returnUrl: '/mcp-consent?a=1' });
      expect(button(id).textContent).toContain(label);
      expect(
        button(id)
          .querySelector('mat-icon')
          ?.getAttribute('data-mat-icon-name'),
      ).toBe(id);

      await click(id);

      expect(authOAuth.signInWithOAuth).toHaveBeenCalledExactlyOnceWith(
        id,
        '/mcp-consent?a=1',
      );
    },
  );

  it('does not leave for the provider while the parent freezes the buttons', async () => {
    const { fixture, button } = await render({ disabled: true });
    expect(button('google').disabled).toBe(true);

    await fixture.componentInstance['signIn']('google');

    expect(authOAuth.signInWithOAuth).not.toHaveBeenCalled();
  });

  it('freezes both buttons, and only the clicked one says it is leaving', async () => {
    let arrive!: (value: { success: boolean }) => void;
    authOAuth.signInWithOAuth.mockReturnValue(
      new Promise((resolve) => (arrive = resolve)),
    );
    const { fixture, button, busy } = await render();

    button('google').click();
    await vi.waitFor(() =>
      expect(button('google').querySelector('mat-progress-spinner')).not.toBe(
        null,
      ),
    );
    await fixture.componentInstance['signIn']('apple');

    expect(button('google').disabled).toBe(true);
    expect(button('apple').disabled).toBe(true);
    expect(button('apple').textContent).toContain('Continuer avec Apple');
    expect(authOAuth.signInWithOAuth).toHaveBeenCalledTimes(1);
    expect(busy).toEqual([true]);

    arrive({ success: true });
    await vi.waitFor(() => expect(button('google').disabled).toBe(false));
    expect(busy).toEqual([true, false]);
  });

  it.each([
    [{ success: false, error: 'Compte non autorisé' }, 'Compte non autorisé'],
    [{ success: false }, 'La connexion a échoué — réessaie'],
  ])('says why the provider refused: %o', async (result, message) => {
    authOAuth.signInWithOAuth.mockResolvedValue(result);
    const { click, errors, busy } = await render();

    await click('google');

    expect(errors).toEqual([message]);
    expect(busy).toEqual([true, false]);
  });

  it('logs a crash and says the connection failed', async () => {
    const crash = new Error('Network error');
    authOAuth.signInWithOAuth.mockRejectedValue(crash);
    const { click, errors, busy } = await render();

    await click('google');

    expect(logger.error).toHaveBeenCalledWith('google OAuth error', crash);
    expect(errors).toEqual(['La connexion a échoué — réessaie']);
    expect(busy).toEqual([true, false]);
  });

  describe('signup tracking', () => {
    it.each(['google', 'apple'] as const)(
      'remembers a signup started with %s, still there after the redirect',
      async (method) => {
        const { click } = await render({ tracksSignup: true });

        await click(method);

        expect(postHog.setPendingSignupMethod).toHaveBeenCalledWith(method);
        expect(postHog.captureEvent).toHaveBeenCalledExactlyOnceWith(
          ANALYTICS_EVENTS.SIGNUP_STARTED,
          { method },
        );
        expect(postHog.clearPendingSignupMethod).not.toHaveBeenCalled();
      },
    );

    it('forgets the signup when the provider refuses', async () => {
      authOAuth.signInWithOAuth.mockResolvedValue({ success: false });
      const { click } = await render({ tracksSignup: true });

      await click('apple');

      expect(postHog.clearPendingSignupMethod).toHaveBeenCalledOnce();
    });

    it('says nothing on a page that only signs in', async () => {
      authOAuth.signInWithOAuth.mockResolvedValue({ success: false });
      const { click } = await render();

      await click('apple');

      expect(postHog.setPendingSignupMethod).not.toHaveBeenCalled();
      expect(postHog.captureEvent).not.toHaveBeenCalled();
      expect(postHog.clearPendingSignupMethod).not.toHaveBeenCalled();
    });
  });
});
