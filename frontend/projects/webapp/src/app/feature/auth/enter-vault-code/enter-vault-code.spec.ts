import { signal, type WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest';
import { NEVER, of, throwError } from 'rxjs';
import { ANALYTICS_EVENTS, API_ERROR_CODES } from 'pulpe-shared';

import {
  ClientKeyService,
  DERIVE_CLIENT_KEY,
  EncryptionApi,
} from '@core/encryption';
import { ApiError } from '@core/api/api-error';
import { PostHogService } from '@core/analytics/posthog';

import { LogoutFlow } from '@pattern/logout/logout-flow';
import { LogoutDialog } from '@ui/dialogs/logout-dialog';

import EnterVaultCode from './enter-vault-code';

describe('EnterVaultCode', () => {
  let fixture: ComponentFixture<EnterVaultCode>;
  let component: EnterVaultCode;
  let mockClientKeyService: { setDirectKey: ReturnType<typeof vi.fn> };
  let mockEncryptionApi: {
    getSalt$: ReturnType<typeof vi.fn>;
    validateKey$: ReturnType<typeof vi.fn>;
  };
  let mockPostHogService: { captureEvent: ReturnType<typeof vi.fn> };
  let logoutFlow: {
    run: ReturnType<typeof vi.fn>;
    isRunning: WritableSignal<boolean>;
  };
  let navigateSpy: ReturnType<typeof vi.fn>;
  let deriveClientKeySpy: Mock;

  beforeEach(async () => {
    deriveClientKeySpy = vi.fn().mockResolvedValue('abcd'.repeat(16));

    mockClientKeyService = {
      setDirectKey: vi.fn(),
    };

    mockEncryptionApi = {
      getSalt$: vi
        .fn()
        .mockReturnValue(of({ salt: 'salt-value', kdfIterations: 100000 })),
      validateKey$: vi.fn().mockReturnValue(of(undefined)),
    };

    mockPostHogService = {
      captureEvent: vi.fn(),
    };

    logoutFlow = { run: vi.fn(), isRunning: signal(false) };

    await TestBed.configureTestingModule({
      imports: [EnterVaultCode],
      providers: [
        provideRouter([]),
        { provide: DERIVE_CLIENT_KEY, useValue: deriveClientKeySpy },
        { provide: ClientKeyService, useValue: mockClientKeyService },
        { provide: EncryptionApi, useValue: mockEncryptionApi },
        { provide: PostHogService, useValue: mockPostHogService },
        { provide: LogoutFlow, useValue: logoutFlow },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(EnterVaultCode);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();

    const router = TestBed.inject(Router);
    navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  });

  function getVaultCodeInput(): HTMLInputElement {
    return fixture.nativeElement.querySelector(
      '[data-testid="vault-code-input"]',
    ) as HTMLInputElement;
  }

  function shownError(): string | undefined {
    fixture.detectChanges();
    return fixture.nativeElement
      .querySelector('[role="alert"] span')
      ?.textContent.trim();
  }

  describe('Component Structure', () => {
    it('should render vault code input and remember device checkbox', () => {
      const codeInput = fixture.nativeElement.querySelector(
        '[data-testid="vault-code-input"]',
      );
      const checkbox = fixture.nativeElement.querySelector(
        '[data-testid="remember-device-checkbox"]',
      );
      expect(codeInput).toBeTruthy();
      expect(checkbox).toBeTruthy();
    });

    it('should warn that remembering the device keeps the key on it', () => {
      const hint = fixture.nativeElement.querySelector(
        '[data-testid="remember-device-hint"]',
      );

      expect(hint?.textContent?.trim()).toBe(
        "Si tu coches cette case, tes montants s'ouvriront sans code sur cet appareil. À éviter sur un ordinateur partagé.",
      );
    });
  });

  describe('Dialogs left open', () => {
    it('should close them when the page takes over', async () => {
      const dialog = TestBed.inject(MatDialog);
      dialog.open(LogoutDialog);

      TestBed.createComponent(EnterVaultCode);

      await vi.waitFor(() => expect(dialog.openDialogs).toHaveLength(0));
    });
  });

  it.each([
    ['', ['required']],
    ['123', ['minLength']],
    ['abcd', ['pattern']],
    ['1234', []],
  ])('should check the PIN "%s"', (pin, errors) => {
    component['form'].vaultCode().value.set(pin);

    expect(
      component['form']
        .vaultCode()
        .errors()
        .map((error) => error.kind),
    ).toEqual(errors);
  });

  it('should wait for the fourth digit before it checks the PIN', async () => {
    component['form'].vaultCode().value.set('123');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(mockEncryptionApi.getSalt$).not.toHaveBeenCalled();
  });

  async function triggerAutoSubmit(): Promise<void> {
    component['form'].vaultCode().value.set('1234');
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('should check the PIN on its fourth digit, keep its key and open the dashboard', async () => {
    await triggerAutoSubmit();

    await vi.waitFor(() =>
      expect(navigateSpy).toHaveBeenCalledWith(['/', 'dashboard']),
    );
    expect(deriveClientKeySpy).toHaveBeenCalledWith(
      '1234',
      'salt-value',
      100000,
    );
    expect(mockEncryptionApi.validateKey$).toHaveBeenCalledWith(
      'abcd'.repeat(16),
    );
    expect(mockClientKeyService.setDirectKey).toHaveBeenCalledWith(
      'abcd'.repeat(16),
      false,
    );
    expect(mockPostHogService.captureEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.PIN_ENTERED,
    );
  });

  it('should keep the key on the device once the box is ticked', async () => {
    const checkbox = fixture.nativeElement.querySelector(
      '[data-testid="remember-device-checkbox"] input',
    ) as HTMLInputElement;
    checkbox.click();
    fixture.detectChanges();
    await fixture.whenStable();

    await triggerAutoSubmit();

    await vi.waitFor(() =>
      expect(mockClientKeyService.setDirectKey).toHaveBeenCalledWith(
        'abcd'.repeat(16),
        true,
      ),
    );
  });

  it('should lock the field while the code is checked', async () => {
    mockEncryptionApi.getSalt$.mockReturnValue(NEVER);
    await triggerAutoSubmit();
    await fixture.whenStable();

    expect(getVaultCodeInput().disabled).toBe(true);
  });

  it.each([
    [
      'a wrong PIN',
      new ApiError(
        'Client key verification failed',
        API_ERROR_CODES.ENCRYPTION_KEY_CHECK_FAILED,
        400,
        null,
      ),
      'Code PIN incorrect — réessaie',
    ],
    [
      'a refused request',
      new ApiError('Bad Request', undefined, 400, null),
      'Ce code ne semble pas correct',
    ],
    [
      'too many tries',
      new ApiError('Too Many Requests', undefined, 429, null),
      'Trop de tentatives, patiente quelques minutes',
    ],
    [
      'a server error',
      new ApiError('Server error', undefined, 500, null),
      "Quelque chose n'a pas fonctionné",
    ],
    [
      'a lost connection',
      new Error('Network error'),
      "Quelque chose n'a pas fonctionné",
    ],
  ])(
    'should explain %s, empty the field and keep the vault closed',
    async (_label, error, message) => {
      mockEncryptionApi.validateKey$.mockReturnValue(throwError(() => error));
      await triggerAutoSubmit();

      await vi.waitFor(() => expect(shownError()).toContain(message));
      expect(component['form'].vaultCode().value()).toBe('');
      expect(mockClientKeyService.setDirectKey).not.toHaveBeenCalled();
      expect(mockPostHogService.captureEvent).not.toHaveBeenCalled();
      expect(navigateSpy).not.toHaveBeenCalled();
    },
  );

  it('should accept the PIN typed again after an error', async () => {
    mockEncryptionApi.getSalt$.mockReturnValueOnce(
      throwError(() => new Error('Network error')),
    );
    await triggerAutoSubmit();
    await vi.waitFor(() => expect(shownError()).toBeTruthy());

    await triggerAutoSubmit();

    await vi.waitFor(() =>
      expect(navigateSpy).toHaveBeenCalledWith(['/', 'dashboard']),
    );
  });

  it('should sign out from the logout button, once', async () => {
    const button = fixture.nativeElement.querySelector(
      '[data-testid="vault-code-logout-button"]',
    ) as HTMLButtonElement;

    button.click();
    await fixture.whenStable();

    expect(logoutFlow.run).toHaveBeenCalledExactlyOnceWith('vault_code');

    logoutFlow.isRunning.set(true);
    await fixture.whenStable();
    expect(button.disabled).toBe(true);
  });

  describe('Navigation Links', () => {
    it('should have "Code perdu?" link with correct routerLink', () => {
      const link = fixture.nativeElement.querySelector(
        '[data-testid="lost-code-link"]',
      );
      expect(link.textContent).toContain('Code perdu');
      expect(link.getAttribute('href')).toBe('/recover-vault-code');
    });
  });

  describe('PIN Visibility Toggle', () => {
    it('should start with password type (hidden)', () => {
      const input = getVaultCodeInput();
      expect(input.type).toBe('password');
    });

    it('should toggle input type when visibility button is clicked', async () => {
      const input = getVaultCodeInput();
      expect(input.type).toBe('password');

      const toggleButton = fixture.nativeElement.querySelector(
        'mat-form-field button[type="button"]',
      ) as HTMLButtonElement;
      toggleButton.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(input.type).toBe('text');

      toggleButton.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(input.type).toBe('password');
    });
  });
});
