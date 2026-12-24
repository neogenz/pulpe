import {
  Component,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import {
  provideRouter,
  Router,
  withAutoCleanupInjectors,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { type Observable, of } from 'rxjs';
import { type SupportedLocale } from 'pulpe-shared';
import { By } from '@angular/platform-browser';

import { ApiError } from '@core/api/api-error';
import { Logger } from '@core/logging/logger';
import { UserSettingsStore } from '@core/user-settings';
import { PostHogService } from '@core/analytics/posthog';
import { AssetApi } from '@core/asset/asset-api';
import { MoneyCache } from '@core/cache/money-cache';
import { AccountPickerField } from '@app/pattern/account-picker/account-picker-field';
import { createMockPostHogService } from '@app/testing/mock-posthog';
import {
  LIVRET,
  TICKET_ASSETS,
  netWorthResponse,
} from '@app/testing/net-worth-fixtures';
import { AuthSessionService } from '@core/auth/auth-session.service';
import { AuthStore, OPEN_LOGIN_PAGE } from '@core/auth';
import { ClientKeyService, EncryptionApi } from '@core/encryption';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { CurrencyConverterService } from '@core/currency';
import { ROUTES } from '@core/routing';

import { ConfirmationDialog } from '@ui/dialogs/confirmation-dialog';
import SettingsPage from './settings-page';
import { SettingsDialogService } from './settings-dialog.service';

describe('SettingsPage', () => {
  let fixture: ComponentFixture<SettingsPage>;
  let mockUserSettingsStore: {
    payDayOfMonth: ReturnType<typeof signal<number | null>>;
    currency: ReturnType<typeof signal<string>>;
    showCurrencySelector: ReturnType<typeof signal<boolean>>;
    locale: ReturnType<typeof signal<SupportedLocale>>;
    defaultAccountId: ReturnType<typeof signal<string | null>>;
    setDefaultAccount: ReturnType<typeof vi.fn>;
    updateSettings: ReturnType<typeof vi.fn>;
    deleteAccount: ReturnType<typeof vi.fn>;
  };
  let mockPostHog: ReturnType<typeof createMockPostHogService>;
  let netWorthAssets: typeof TICKET_ASSETS;
  let mockSnackBar: { open: ReturnType<typeof vi.fn> };
  let mockLogger: {
    error: ReturnType<typeof vi.fn>;
    warn: ReturnType<typeof vi.fn>;
  };
  let mockAuthSession: { signOut: ReturnType<typeof vi.fn> };
  let clientKey: { clear: ReturnType<typeof vi.fn> };
  let openLoginPage: ReturnType<typeof vi.fn>;
  let mockAuthStore: {
    isOAuthOnly: ReturnType<typeof signal<boolean>>;
    isDemo: ReturnType<typeof signal<boolean>>;
  };
  let mockDialog: { open: ReturnType<typeof vi.fn> };
  let mockDialogRef: { afterClosed: () => Observable<boolean> };
  let mockRouter: { navigate: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    mockDialogRef = {
      afterClosed: () => of(true),
    };

    mockDialog = {
      open: vi.fn().mockReturnValue(mockDialogRef),
    };

    mockPostHog = createMockPostHogService();
    mockPostHog.isFeatureEnabled.mockReturnValue(true);
    netWorthAssets = TICKET_ASSETS;

    mockUserSettingsStore = {
      payDayOfMonth: signal<number | null>(null),
      currency: signal('CHF'),
      showCurrencySelector: signal(false),
      locale: signal<SupportedLocale>('fr'),
      defaultAccountId: signal<string | null>(null),
      setDefaultAccount: vi.fn().mockResolvedValue({}),
      updateSettings: vi.fn().mockResolvedValue({}),
      deleteAccount: vi.fn().mockResolvedValue(undefined),
    };

    mockSnackBar = {
      open: vi.fn(),
    };

    mockLogger = {
      error: vi.fn(),
      warn: vi.fn(),
    };

    mockAuthSession = {
      signOut: vi.fn().mockResolvedValue(undefined),
    };

    clientKey = { clear: vi.fn() };
    openLoginPage = vi.fn();

    mockAuthStore = {
      isOAuthOnly: signal(false),
      isDemo: signal(false),
    };

    mockRouter = {
      navigate: vi.fn().mockResolvedValue(true),
    };

    await TestBed.configureTestingModule({
      imports: [SettingsPage],
      providers: [
        provideZonelessChangeDetection(),
        provideAnimationsAsync(),
        provideRouter([]),
        ...provideTranslocoForTest(),
        SettingsDialogService,
        { provide: UserSettingsStore, useValue: mockUserSettingsStore },
        { provide: PostHogService, useValue: mockPostHog },
        {
          provide: AssetApi,
          useValue: {
            getNetWorth$: () => of(netWorthResponse(netWorthAssets)),
          },
        },
        { provide: MatDialog, useValue: mockDialog },
        { provide: MatSnackBar, useValue: mockSnackBar },
        { provide: Logger, useValue: mockLogger },
        {
          provide: Router,
          useValue: mockRouter,
        },
        { provide: AuthSessionService, useValue: mockAuthSession },
        { provide: AuthStore, useValue: mockAuthStore },
        {
          provide: EncryptionApi,
          useValue: {
            regenerateRecoveryKey$: vi.fn(),
            verifyRecoveryKey$: vi.fn().mockReturnValue(of(undefined)),
          },
        },
        { provide: ClientKeyService, useValue: clientKey },
        { provide: OPEN_LOGIN_PAGE, useValue: openLoginPage },
        {
          provide: CurrencyConverterService,
          useValue: { fetchRate: vi.fn(), convert: vi.fn() },
        },
      ],
    })
      .overrideComponent(SettingsPage, {
        set: {
          providers: [
            { provide: MatDialog, useValue: mockDialog },
            { provide: MatSnackBar, useValue: mockSnackBar },
          ],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(SettingsPage);
    fixture.detectChanges();
  });

  async function clickDeleteAccount(): Promise<void> {
    const btn = fixture.nativeElement.querySelector(
      '[data-testid="delete-account-button"]',
    ) as HTMLButtonElement;
    btn.click();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('should expose an accessible entry to the tag catalog', async () => {
    const entry = fixture.nativeElement.querySelector(
      '[data-testid="tags-settings-link"]',
    ) as HTMLButtonElement;

    expect(entry).not.toBeNull();
    expect(entry.hasAttribute('aria-label')).toBe(false);
    expect(entry.textContent).toContain('Mes tags');

    entry.click();
    await fixture.whenStable();

    expect(mockRouter.navigate).toHaveBeenCalledWith([
      '/',
      ROUTES.SETTINGS,
      ROUTES.SETTINGS_TAGS,
    ]);
  });

  it('keeps draft preferences when the language selector would reload the page', async () => {
    fixture.componentInstance.selectedPayDay.set(15);
    await fixture.whenStable();
    const language = () =>
      fixture.nativeElement.querySelector('[data-testid="language-select"]');
    expect(language().getAttribute('aria-disabled')).toBe('true');
    expect(fixture.nativeElement.textContent).toContain('Enregistre ou annule');
    fixture.componentInstance.resetChanges();
    await fixture.whenStable();
    expect(language().getAttribute('aria-disabled')).toBe('false');
  });

  it('names the actual currency and diagnostic switch controls', () => {
    const names = Array.from(
      fixture.nativeElement.querySelectorAll(
        '[role="switch"]',
      ) as NodeListOf<HTMLElement>,
      (element) => element.getAttribute('aria-label'),
    );
    expect(names).toEqual(['Sélecteur de devise', 'Partager les diagnostics']);
  });

  it('should name the PIN action with a label containing its visible text', () => {
    const button = fixture.nativeElement.querySelector(
      '[data-testid="change-pin-button"]',
    ) as HTMLButtonElement;

    expect(button.textContent?.trim()).toBe('Modifier');
    expect(button.getAttribute('aria-label')).toBe('Modifier le code PIN');
  });

  it('shows the default budget cycle instead of an empty payday field', async () => {
    await fixture.whenStable();
    expect(
      fixture.nativeElement.querySelector('[data-testid="pay-day-select"]')
        .textContent,
    ).toContain('1er du mois');
  });

  it('should forget the PIN key, sign out, then open the login page once the account is deleted', async () => {
    await clickDeleteAccount();

    await vi.waitFor(() => expect(openLoginPage).toHaveBeenCalledOnce());
    expect(clientKey.clear).toHaveBeenCalledOnce();
    expect(mockAuthSession.signOut).toHaveBeenCalledExactlyOnceWith(
      'scheduled_deletion',
    );
  });

  describe('onDeleteAccount - ApiError handling', () => {
    it('should show network error message when ApiError has status 0', async () => {
      mockUserSettingsStore.deleteAccount.mockRejectedValue(
        new ApiError('Network error', undefined, 0, null),
      );
      await clickDeleteAccount();
      expect(mockSnackBar.open).toHaveBeenCalledWith(
        'Erreur réseau — vérifie ta connexion',
        'OK',
        {},
      );
    });

    it('should show blocked message when ApiError has ERR_USER_ACCOUNT_BLOCKED code', async () => {
      mockUserSettingsStore.deleteAccount.mockRejectedValue(
        new ApiError('Blocked', 'ERR_USER_ACCOUNT_BLOCKED', 403, null),
      );
      await clickDeleteAccount();
      expect(mockSnackBar.open).toHaveBeenCalledWith(
        'Ton compte est déjà programmé pour suppression',
        'OK',
        {},
      );
    });

    it('should show generic error message for other ApiError instances', async () => {
      mockUserSettingsStore.deleteAccount.mockRejectedValue(
        new ApiError('Server error', undefined, 500, null),
      );
      await clickDeleteAccount();
      expect(mockSnackBar.open).toHaveBeenCalledWith(
        'La suppression a échoué — réessaie plus tard',
        'OK',
        {},
      );
    });
  });

  describe('change-password-button visibility', () => {
    it('should hide change-password-button when user is OAuth', async () => {
      mockAuthStore.isOAuthOnly.set(true);
      fixture.detectChanges();
      await fixture.whenStable();
      const btn = fixture.nativeElement.querySelector(
        '[data-testid="change-password-button"]',
      );
      expect(btn).toBeNull();
    });

    it('should show change-password-button when user is not OAuth', async () => {
      mockAuthStore.isOAuthOnly.set(false);
      fixture.detectChanges();
      await fixture.whenStable();
      const btn = fixture.nativeElement.querySelector(
        '[data-testid="change-password-button"]',
      );
      expect(btn).not.toBeNull();
    });
  });

  describe('currency section visibility', () => {
    it('should always show currency-toggle', () => {
      const toggle = fixture.nativeElement.querySelector(
        '[data-testid="currency-toggle"]',
      );

      expect(toggle).not.toBeNull();
    });
  });

  describe('default account (PUL-378)', () => {
    const accountSelect = () =>
      fixture.nativeElement.querySelector(
        'pulpe-account-picker-field mat-select',
      );
    const render = async () => {
      fixture = TestBed.createComponent(SettingsPage);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const pick = (accountId: string | null) =>
      fixture.debugElement
        .query(By.directive(AccountPickerField))
        .componentInstance.valueChanged.emit(accountId);

    it('CA28: shows « Compte par défaut » with the flag on and an active item', async () => {
      await render();

      expect(accountSelect()).not.toBeNull();
      expect(
        fixture.nativeElement
          .querySelector('pulpe-account-picker-field mat-label')
          .textContent.trim(),
      ).toBe('Compte par défaut');
    });

    it('sits after « Annuler / Enregistrer », which do not undo it', async () => {
      await render();
      fixture.componentInstance.selectedPayDay.set(15);
      fixture.detectChanges();
      await fixture.whenStable();

      const cancel = fixture.nativeElement.querySelector(
        '[data-testid="cancel-settings-button"]',
      );
      const picker = fixture.nativeElement.querySelector(
        'pulpe-account-picker-field',
      );
      expect(
        cancel.compareDocumentPosition(picker) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('CA28: is absent with the flag off', async () => {
      mockPostHog.isFeatureEnabled.mockReturnValue(false);
      await render();

      expect(accountSelect()).toBeNull();
    });

    it('CA28: is absent without an active item', async () => {
      netWorthAssets = [];
      TestBed.inject(MoneyCache).written();
      await render();

      expect(accountSelect()).toBeNull();
    });

    it('writes the picked account, then « Aucun » as a null (CA34)', async () => {
      await render();

      pick(LIVRET.id);
      await fixture.whenStable();
      pick(null);
      await fixture.whenStable();

      expect(mockUserSettingsStore.setDefaultAccount).toHaveBeenNthCalledWith(
        1,
        LIVRET.id,
      );
      expect(mockUserSettingsStore.setDefaultAccount).toHaveBeenNthCalledWith(
        2,
        null,
      );
      expect(mockSnackBar.open).toHaveBeenCalledWith(
        "C'est enregistré",
        'OK',
        expect.any(Object),
      );
    });

    it('says so when the write fails', async () => {
      mockUserSettingsStore.setDefaultAccount.mockRejectedValue(
        new Error('boom'),
      );
      await render();

      pick(LIVRET.id);
      await fixture.whenStable();

      expect(mockSnackBar.open).toHaveBeenCalledWith(
        expect.stringContaining("L'enregistrement a échoué"),
        'OK',
        expect.any(Object),
      );
    });

    it('shows the account the store holds, so both screens agree (CA28)', async () => {
      mockUserSettingsStore.defaultAccountId.set(LIVRET.id);
      await render();

      expect(
        fixture.nativeElement
          .querySelector('pulpe-account-picker-field .mat-mdc-select-value')
          .textContent.trim(),
      ).toBe('Livret');
    });
  });

  describe('diagnostic sharing', () => {
    it('shows the local opt-out toggle enabled by default', () => {
      const toggle = fixture.nativeElement.querySelector(
        '[data-testid="diagnostic-sharing-toggle"]',
      ) as HTMLElement | null;

      expect(toggle).not.toBeNull();
      expect(fixture.componentInstance.diagnosticSharingEnabled()).toBe(true);
    });

    it('hands the choice to PostHog', () => {
      fixture.componentInstance.onDiagnosticSharingChange(false);

      expect(mockPostHog.setDiagnosticSharingEnabled).toHaveBeenCalledWith(
        false,
      );
    });
  });

  describe('saveSettings currency change confirmation (PUL-205)', () => {
    async function saveSettings(): Promise<void> {
      await fixture.componentInstance.saveSettings();
      await fixture.whenStable();
    }

    it('should ask for confirmation with no-conversion copy before persisting a currency change', async () => {
      fixture.componentInstance.onCurrencyChange('EUR');

      await saveSettings();

      expect(mockDialog.open).toHaveBeenCalledWith(
        ConfirmationDialog,
        expect.objectContaining({
          autoFocus: '[data-testid="confirmation-confirm-button"]',
          data: expect.objectContaining({
            title: "Changer la devise d'affichage ?",
            message:
              "Tes montants existants ne sont pas convertis — 100 restera 100, affiché en €. Seule la devise d'affichage change.",
          }),
        }),
      );
      expect(mockUserSettingsStore.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ currency: 'EUR' }),
      );
    });

    it('should show the no-conversion snackbar after a confirmed currency change', async () => {
      fixture.componentInstance.onCurrencyChange('EUR');

      await saveSettings();

      expect(mockSnackBar.open).toHaveBeenCalledWith(
        'Affichage en €. Tes montants gardent leur valeur, sous le nouveau symbole.',
        'OK',
        expect.any(Object),
      );
    });

    it('should keep the generic snackbar when currency is unchanged', async () => {
      fixture.componentInstance.selectedPayDay.set(15);

      await saveSettings();

      expect(mockSnackBar.open).toHaveBeenCalledWith(
        "C'est enregistré",
        'OK',
        expect.any(Object),
      );
    });

    it('should not persist and revert the selector when confirmation is cancelled', async () => {
      mockDialogRef.afterClosed = () => of(false);
      fixture.componentInstance.onCurrencyChange('EUR');

      await saveSettings();

      expect(mockUserSettingsStore.updateSettings).not.toHaveBeenCalled();
      expect(mockPostHog.captureEvent).not.toHaveBeenCalled();
      expect(fixture.componentInstance.selectedCurrency()).toBe('CHF');
    });

    it('should persist unrelated changes with the previous currency when confirmation is cancelled', async () => {
      mockDialogRef.afterClosed = () => of(false);
      fixture.componentInstance.selectedPayDay.set(28);
      fixture.componentInstance.onShowCurrencySelectorChange(true);
      fixture.componentInstance.onCurrencyChange('EUR');

      await saveSettings();

      expect(mockUserSettingsStore.updateSettings).toHaveBeenCalledWith({
        payDayOfMonth: 28,
        currency: 'CHF',
        showCurrencySelector: true,
      });
      expect(mockPostHog.captureEvent).toHaveBeenCalledWith(
        'currency_selector_toggled',
        { enabled: true },
      );
      expect(mockPostHog.captureEvent).toHaveBeenCalledTimes(1);
      expect(fixture.componentInstance.selectedCurrency()).toBe('CHF');
    });

    it('should not ask for confirmation when currency is unchanged', async () => {
      fixture.componentInstance.selectedPayDay.set(15);

      await saveSettings();

      expect(mockDialog.open).not.toHaveBeenCalled();
      expect(mockUserSettingsStore.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ payDayOfMonth: 15, currency: 'CHF' }),
      );
    });
  });

  describe('saveSettings currency analytics', () => {
    async function saveSettings(): Promise<void> {
      await fixture.componentInstance.saveSettings();
      await fixture.whenStable();
    }

    it('should not capture any event when neither currency nor selector change', async () => {
      await saveSettings();

      expect(mockPostHog.captureEvent).not.toHaveBeenCalled();
    });

    it('should capture currency_changed when currency changes', async () => {
      fixture.componentInstance.onCurrencyChange('EUR');

      await saveSettings();

      expect(mockPostHog.captureEvent).toHaveBeenCalledWith(
        'currency_changed',
        { from: 'CHF', to: 'EUR' },
      );
    });

    it('should capture currency_selector_toggled when toggle changes', async () => {
      fixture.componentInstance.onShowCurrencySelectorChange(true);

      await saveSettings();

      expect(mockPostHog.captureEvent).toHaveBeenCalledWith(
        'currency_selector_toggled',
        { enabled: true },
      );
    });

    it('should capture both events when both currency and selector change', async () => {
      fixture.componentInstance.onCurrencyChange('EUR');
      fixture.componentInstance.onShowCurrencySelectorChange(true);

      await saveSettings();

      expect(mockPostHog.captureEvent).toHaveBeenCalledWith(
        'currency_changed',
        { from: 'CHF', to: 'EUR' },
      );
      expect(mockPostHog.captureEvent).toHaveBeenCalledWith(
        'currency_selector_toggled',
        { enabled: true },
      );
      expect(mockPostHog.captureEvent).toHaveBeenCalledTimes(2);
    });

    it('should not capture analytics when updateSettings rejects', async () => {
      mockUserSettingsStore.updateSettings.mockRejectedValueOnce(
        new Error('boom'),
      );
      fixture.componentInstance.onCurrencyChange('EUR');

      await saveSettings();

      expect(mockPostHog.captureEvent).not.toHaveBeenCalled();
    });
  });
});

@Component({ template: '' })
class DashboardStub {}

describe('SettingsPage left with the browser Back button', () => {
  // The server has already rotated the key: losing this dialog loses the only copy.
  it('should keep the PIN change open, then show its new recovery key', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideAnimationsAsync('noop'),
        ...provideTranslocoForTest(),
        provideRouter(
          [
            { path: ROUTES.DASHBOARD, component: DashboardStub },
            {
              path: ROUTES.SETTINGS,
              providers: [SettingsDialogService],
              component: SettingsPage,
            },
          ],
          withAutoCleanupInjectors(),
        ),
        {
          provide: UserSettingsStore,
          useValue: {
            payDayOfMonth: signal(null),
            currency: signal('CHF'),
            showCurrencySelector: signal(false),
            locale: signal('fr'),
            defaultAccountId: signal(null),
          },
        },
        { provide: PostHogService, useValue: createMockPostHogService() },
        { provide: AssetApi, useValue: {} },
        { provide: Logger, useValue: { error: vi.fn(), warn: vi.fn() } },
        { provide: AuthSessionService, useValue: {} },
        {
          provide: AuthStore,
          useValue: { isOAuthOnly: signal(false), isDemo: signal(false) },
        },
        { provide: EncryptionApi, useValue: {} },
        { provide: ClientKeyService, useValue: {} },
        { provide: OPEN_LOGIN_PAGE, useValue: vi.fn() },
        { provide: CurrencyConverterService, useValue: {} },
      ],
    });
    const harness = await RouterTestingHarness.create(`/${ROUTES.DASHBOARD}`);
    const page = await harness.navigateByUrl(
      `/${ROUTES.SETTINGS}`,
      SettingsPage,
    );
    const dialog = TestBed.inject(MatDialog);
    TestBed.inject(Router).setUpLocationChangeListener();

    const pinChange = page.onChangePin();
    TestBed.inject(Location).back();
    await vi.waitFor(() =>
      expect(TestBed.inject(Router).url).toBe(`/${ROUTES.DASHBOARD}`),
    );
    expect(dialog.openDialogs).toHaveLength(1);

    dialog.openDialogs[0].close({ recoveryKey: 'NEW-KEY' });
    await vi.waitFor(() =>
      expect(
        document.querySelector('[data-testid="recovery-key-display"]')
          ?.textContent,
      ).toContain('NEW-KEY'),
    );
    expect(dialog.openDialogs[0].disableClose).toBe(true);

    TestBed.inject(Location).forward();
    TestBed.inject(Location).back();
    await harness.fixture.whenStable();
    expect(dialog.openDialogs).toHaveLength(1);

    dialog.closeAll();
    await pinChange;
  });
});
