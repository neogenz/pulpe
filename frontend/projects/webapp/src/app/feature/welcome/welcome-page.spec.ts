import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { RouterModule } from '@angular/router';
import { ANIMATION_MODULE_TYPE, NO_ERRORS_SCHEMA, signal } from '@angular/core';
import WelcomePage from './welcome-page';
import { AuthOAuthService } from '@core/auth';
import { DemoInitializerService } from '@core/demo/demo-initializer.service';
import { TurnstileService } from '@core/turnstile';
import { PostHogService } from '@core/analytics/posthog';
import { ANALYTICS_EVENTS } from 'pulpe-shared';

describe('WelcomePage', () => {
  let fixture: ComponentFixture<WelcomePage>;
  let component: WelcomePage;
  let mockDemoInitializer: {
    startDemoSession: Mock;
    isInitializing: ReturnType<typeof signal<boolean>>;
  };
  let mockTurnstileService: {
    isProcessing: ReturnType<typeof signal<boolean>>;
    shouldRender: ReturnType<typeof signal<boolean>>;
    siteKey: Mock;
    shouldUseTurnstile: Mock;
    startVerification: Mock;
    handleResolved: Mock;
    handleError: Mock;
    reset: Mock;
  };
  const authOAuth = { signInWithOAuth: vi.fn() };
  let mockPostHogService: {
    captureEvent: Mock;
    setPendingSignupMethod: Mock;
    clearPendingSignupMethod: Mock;
  };

  beforeEach(async () => {
    mockDemoInitializer = {
      startDemoSession: vi.fn(),
      isInitializing: signal(false),
    };

    mockTurnstileService = {
      isProcessing: signal(false),
      shouldRender: signal(false),
      siteKey: vi.fn().mockReturnValue('test-site-key'),
      shouldUseTurnstile: vi.fn().mockReturnValue(true),
      startVerification: vi.fn(),
      handleResolved: vi.fn(),
      handleError: vi.fn(),
      reset: vi.fn(),
    };

    mockPostHogService = {
      captureEvent: vi.fn(),
      setPendingSignupMethod: vi.fn(),
      clearPendingSignupMethod: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [WelcomePage, RouterModule.forRoot([])],
      providers: [
        { provide: ANIMATION_MODULE_TYPE, useValue: 'NoopAnimations' },
        { provide: DemoInitializerService, useValue: mockDemoInitializer },
        { provide: AuthOAuthService, useValue: authOAuth },
        { provide: TurnstileService, useValue: mockTurnstileService },
        { provide: PostHogService, useValue: mockPostHogService },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(WelcomePage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('template', () => {
    it('should display welcome title', () => {
      const title = fixture.nativeElement.querySelector(
        '[data-testid="welcome-title"]',
      );

      expect(title.textContent).toContain('Vois clair dans tes finances');
    });

    it('should display value proposition', () => {
      const subtitle = fixture.nativeElement.querySelector(
        '[data-testid="welcome-subtitle"]',
      ) as HTMLElement;

      expect(subtitle).toBeTruthy();
      expect(subtitle?.textContent).toContain(
        'Enfin un budget qui te laisse respirer',
      );
    });

    it('should have Google OAuth button', () => {
      const button = fixture.nativeElement.querySelector(
        '[data-testid="google-oauth-button"]',
      );

      expect(button).toBeTruthy();
      expect(button.textContent).toContain('Continuer avec Google');
    });

    it('should have email signup button', () => {
      const button = fixture.nativeElement.querySelector(
        '[data-testid="email-signup-button"]',
      );

      expect(button).toBeTruthy();
      expect(button.textContent).toContain("S'inscrire avec email");
    });

    it('should have demo mode button', () => {
      const loadingButton = fixture.nativeElement.querySelector(
        'pulpe-loading-button[testId="demo-mode-button"]',
      );

      expect(loadingButton).toBeTruthy();
      expect(loadingButton.textContent).toContain('Essayer sans compte');
    });
  });

  describe('startDemoMode', () => {
    function shownError(): string {
      fixture.detectChanges();
      return (
        fixture.nativeElement.querySelector('pulpe-error-alert span')
          ?.textContent ?? ''
      );
    }

    it('should call turnstile service startVerification', () => {
      component.startDemoMode();

      expect(mockTurnstileService.startVerification).toHaveBeenCalled();
    });

    it('should clear error message when starting demo', () => {
      mockTurnstileService.startVerification.mockImplementationOnce(
        (
          _widget: unknown,
          _onToken: unknown,
          onError: (message: string) => void,
        ) => onError('La vérification de sécurité a échoué — réessaie'),
      );
      component.startDemoMode();
      expect(shownError()).toContain('La vérification de sécurité a échoué');

      component.startDemoMode();
      expect(shownError()).toBe('');
    });

    it('should handle demo initialization error', async () => {
      mockDemoInitializer.startDemoSession.mockRejectedValue(
        new Error('Demo failed'),
      );

      mockTurnstileService.startVerification.mockImplementation(
        (_widget: unknown, onToken: (token: string) => void) => {
          onToken('test-token');
        },
      );

      component.startDemoMode();
      await fixture.whenStable();

      expect(shownError()).toBe('Le mode démo ne démarre pas — réessaie');
    });

    it('should call demoInitializer when token is received', async () => {
      mockDemoInitializer.startDemoSession.mockResolvedValue(undefined);

      mockTurnstileService.startVerification.mockImplementation(
        (_widget: unknown, onToken: (token: string) => void) => {
          onToken('valid-token');
        },
      );

      component.startDemoMode();
      await fixture.whenStable();

      expect(mockDemoInitializer.startDemoSession).toHaveBeenCalledWith(
        'valid-token',
      );
    });

    it('should set error message when turnstile reports error', () => {
      mockTurnstileService.startVerification.mockImplementation(
        (
          _widget: unknown,
          _onToken: unknown,
          onError: (message: string) => void,
        ) => {
          onError('La vérification de sécurité a échoué — réessaie');
        },
      );

      component.startDemoMode();

      expect(shownError()).toBe(
        'La vérification de sécurité a échoué — réessaie',
      );
    });
  });

  describe('legal text', () => {
    it('should display CGU and privacy policy under the CTAs', () => {
      const legalText = fixture.nativeElement.querySelector(
        '[data-testid="welcome-legal"]',
      );

      expect(legalText).toBeTruthy();
      expect(legalText.textContent).toContain('CGU');
      expect(legalText.textContent).toContain('Politique de Confidentialité');
    });
  });

  describe('analytics', () => {
    it('should track welcome_viewed on render', () => {
      expect(mockPostHogService.captureEvent).toHaveBeenCalledWith(
        ANALYTICS_EVENTS.WELCOME_VIEWED,
      );
    });

    it('counts a signup started with a provider, and shows its refusal', async () => {
      authOAuth.signInWithOAuth.mockResolvedValue({
        success: false,
        error: 'provider indisponible',
      });

      fixture.nativeElement
        .querySelector('[data-testid="apple-oauth-button"]')
        .click();
      await fixture.whenStable();

      expect(mockPostHogService.captureEvent).toHaveBeenCalledWith(
        ANALYTICS_EVENTS.SIGNUP_STARTED,
        { method: 'apple' },
      );
      expect(component['errorMessage']()).toBe('provider indisponible');
    });

    it('should track signup_started with email method on email click', () => {
      component.onEmailSignupClick();

      expect(mockPostHogService.captureEvent).toHaveBeenCalledWith(
        'signup_started',
        { method: 'email' },
      );
    });
  });
});
