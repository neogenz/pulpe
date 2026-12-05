import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatDividerModule } from '@angular/material/divider';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import {
  type MatSelectChange,
  MatSelectModule,
} from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslocoService, TranslocoPipe } from '@jsverse/transloco';
import { isApiError } from '@core/api/api-error';
import { Logger } from '@core/logging/logger';
import { UserSettingsStore } from '@core/user-settings';
import { AuthSessionService } from '@core/auth/auth-session.service';
import { AuthStore } from '@core/auth';
import { ClientKeyService, EncryptionApi } from '@core/encryption';
import { DemoModeService } from '@core/demo/demo-mode.service';
import { ROUTES } from '@core/routing/routes-constants';
import {
  RecoveryKeyDialog,
  type RecoveryKeyDialogData,
} from '@ui/dialogs/recovery-key-dialog';
import { LanguageSelector } from '@ui/language-selector';
import { LanguageService } from '@core/i18n/language.service';
import { AccountPickerField } from '@pattern/account-picker/account-picker-field';
import { CurrencyConverterWidget } from '@pattern/currency-converter-widget';
import {
  ANALYTICS_EVENTS,
  ANALYTICS_PROPERTIES,
  CURRENCY_METADATA,
  PAY_DAY_MAX,
  type SupportedCurrency,
  type SupportedLocale,
} from 'pulpe-shared';
import { AnalyticsService } from '@core/analytics';
import { ChangePasswordDialog } from './components/change-password-dialog';
import { ChangePinDialog } from './components/change-pin-dialog';
import { DeleteAccountDialog } from './components/delete-account-dialog';
import { RegenerateRecoveryKeyDialog } from './components/regenerate-recovery-key-dialog';
import { VerifyRecoveryKeyDialog } from './components/verify-recovery-key-dialog';
import { SettingsDialogService } from './settings-dialog.service';

@Component({
  selector: 'pulpe-settings-page',
  imports: [
    CurrencyConverterWidget,
    AccountPickerField,
    MatButtonModule,
    MatButtonToggleModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatDividerModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatSnackBarModule,
    LanguageSelector,
    TranslocoPipe,
  ],
  template: `
    <div class="w-full max-w-5xl min-w-0 pb-8" data-testid="settings-page">
      <header class="pulpe-page-header mb-8" data-testid="page-header">
        <div>
          <h1
            class="text-headline-medium md:text-display-small font-bold"
            data-testid="page-title"
          >
            {{ 'settings.title' | transloco }}
          </h1>
          <p class="text-body-medium text-on-surface-variant mt-1">
            {{ 'settings.subtitle' | transloco }}
          </p>
        </div>
      </header>

      <!-- ═══ Section: Préférences ═══ -->
      <section class="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
        <div>
          <h2 class="text-title-large mb-2">
            {{ 'settings.preferencesSection' | transloco }}
          </h2>
          <p class="text-body-small text-on-surface-variant leading-relaxed">
            {{ 'settings.preferencesDescription' | transloco }}
          </p>
        </div>

        <div
          class="min-w-0 rounded-2xl border border-outline-variant bg-surface-container-low p-5 sm:p-6 space-y-6"
        >
          <div class="space-y-4">
            <!-- Currency Selector -->
            <div class="flex flex-col gap-2">
              <p class="text-label-medium text-on-surface-variant">
                {{ 'settings.currencyLabel' | transloco }}
              </p>
              <mat-button-toggle-group
                [attr.aria-label]="'settings.currencyLabel' | transloco"
                [value]="selectedCurrency()"
                (change)="onCurrencyChange($event.value)"
                data-testid="currency-toggle"
                class="w-full"
                hideSingleSelectionIndicator
              >
                <mat-button-toggle value="CHF" class="flex-1">
                  <span class="flex flex-col items-center leading-tight py-1">
                    <span class="text-base"
                      ><span class="text-lg mr-1">🇨🇭</span>CHF</span
                    >
                    <span class="text-xs text-on-surface-variant">{{
                      'currency.swissFranc' | transloco
                    }}</span>
                  </span>
                </mat-button-toggle>
                <mat-button-toggle value="EUR" class="flex-1">
                  <span class="flex flex-col items-center leading-tight py-1">
                    <span class="text-base"
                      ><span class="text-lg mr-1">🇪🇺</span>EUR</span
                    >
                    <span class="text-xs text-on-surface-variant">{{
                      'currency.euro' | transloco
                    }}</span>
                  </span>
                </mat-button-toggle>
              </mat-button-toggle-group>
            </div>

            <!-- Currency Selector Toggle -->
            <div class="flex items-center justify-between gap-4 py-2">
              <div class="space-y-0.5">
                <p class="text-body-medium">
                  {{ 'settings.currencySelectorLabel' | transloco }}
                </p>
                <p class="text-body-small text-on-surface-variant">
                  {{ 'settings.currencySelectorDescription' | transloco }}
                </p>
              </div>
              <mat-slide-toggle
                [checked]="selectedShowCurrencySelector()"
                (change)="onShowCurrencySelectorChange($event.checked)"
                [aria-label]="'settings.currencySelectorLabel' | transloco"
                data-testid="show-currency-selector-toggle"
              />
            </div>

            @if (isConverterVisible()) {
              <pulpe-currency-converter-widget
                [savedCurrency]="initialCurrency()"
                [draftCurrency]="selectedCurrency()"
              />
            }
            <mat-form-field
              appearance="outline"
              subscriptSizing="dynamic"
              class="w-full"
            >
              <mat-label>{{ 'settings.payDay' | transloco }}</mat-label>
              <mat-select
                data-testid="pay-day-select"
                [canSelectNullableOptions]="true"
                [value]="selectedPayDay()"
                (selectionChange)="onPayDayChange($event)"
              >
                <mat-option [value]="null">
                  {{ 'settings.firstOfMonth' | transloco }}
                </mat-option>
                @for (day of availableDays; track day) {
                  <mat-option [value]="day">
                    {{ 'settings.the' | transloco }} {{ day }}
                  </mat-option>
                }
              </mat-select>
              <mat-hint data-testid="pay-day-hint">
                @if (selectedPayDay(); as day) {
                  @if (day > 28) {
                    {{ 'settings.payDayHintCustom' | transloco: { day: day } }}
                  } @else {
                    {{
                      'settings.payDayHintStandard' | transloco: { day: day }
                    }}
                  }
                } @else {
                  {{ 'settings.payDayHintDefault' | transloco }}
                }
              </mat-hint>
            </mat-form-field>

            <details
              class="group rounded-xl bg-surface-container px-4 open:pb-4"
            >
              <summary
                class="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg text-label-large text-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {{ 'settings.howItWorks' | transloco }}
                <mat-icon class="group-open:rotate-180" aria-hidden="true"
                  >expand_more</mat-icon
                >
              </summary>
              <p
                class="text-body-small text-on-surface-variant leading-relaxed"
              >
                {{ 'settings.howItWorksDetail' | transloco }}
              </p>
            </details>

            @if (hasChanges()) {
              <div class="flex justify-end gap-3 pt-2">
                <button
                  matButton
                  data-testid="cancel-settings-button"
                  [disabled]="isSaving()"
                  (click)="resetChanges()"
                >
                  {{ 'common.cancel' | transloco }}
                </button>
                <button
                  matButton="filled"
                  color="primary"
                  data-testid="save-settings-button"
                  [disabled]="isSaving()"
                  (click)="saveSettings()"
                >
                  <span class="flex items-center justify-center">
                    @if (isSaving()) {
                      <mat-spinner diameter="20" class="mr-2" />
                    }
                    {{ 'common.save' | transloco }}
                  </span>
                </button>
              </div>
            }
          </div>
          <!-- Saved on pick, like the language: kept out of the draft that « Annuler » resets. -->
          <pulpe-account-picker-field
            class="border-t border-outline-variant pt-6"
            list="defaultAccount"
            labelKey="netWorth.account.defaultLabel"
            hintKey="netWorth.account.defaultHint"
            [value]="defaultAccountId()"
            (valueChanged)="onDefaultAccountChange($event)"
          />
          <!-- Language -->
          <div class="flex flex-col gap-2 border-t border-outline-variant pt-6">
            <pulpe-language-selector
              [locale]="currentLocale()"
              [disabled]="isChangingLanguage() || hasChanges()"
              (localeChange)="onLanguageChange($event)"
            />
            <p class="text-body-small text-on-surface-variant">
              {{
                (hasChanges()
                  ? 'settings.languagePendingHint'
                  : 'settings.languageReloadHint'
                ) | transloco
              }}
            </p>
          </div>
        </div>
      </section>

      <mat-divider class="my-8!"></mat-divider>

      <!-- ═══ Section: Organisation ═══ -->
      <section class="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
        <div>
          <h2 class="text-title-large mb-2">
            {{ 'settings.organizationSection' | transloco }}
          </h2>
          <p class="text-body-small text-on-surface-variant leading-relaxed">
            {{ 'settings.organizationDescription' | transloco }}
          </p>
        </div>

        <div class="space-y-3">
          <button
            type="button"
            class="flex w-full items-center gap-4 rounded-2xl border border-outline-variant bg-surface-container-low p-5 text-left hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            data-testid="tags-settings-link"
            (click)="openTagCatalog()"
          >
            <mat-icon class="text-primary shrink-0" aria-hidden="true"
              >sell</mat-icon
            >
            <span class="min-w-0 flex-1">
              <span class="block text-title-medium">{{
                'settings.tags.title' | transloco
              }}</span>
              <span
                class="block text-body-small text-on-surface-variant mt-1"
                >{{ 'settings.tags.description' | transloco }}</span
              >
            </span>
            <mat-icon
              class="text-on-surface-variant shrink-0"
              aria-hidden="true"
              >chevron_right</mat-icon
            >
          </button>
          <button
            type="button"
            class="flex w-full items-center gap-4 rounded-2xl border border-outline-variant bg-surface-container-low p-5 text-left hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            data-testid="connections-settings-link"
            (click)="openConnections()"
          >
            <mat-icon class="text-primary shrink-0" aria-hidden="true"
              >smart_toy</mat-icon
            >
            <span class="min-w-0 flex-1">
              <span class="block text-title-medium">{{
                'settings.connections.title' | transloco
              }}</span>
              <span
                class="block text-body-small text-on-surface-variant mt-1"
                >{{ 'settings.connections.description' | transloco }}</span
              >
            </span>
            <mat-icon
              class="text-on-surface-variant shrink-0"
              aria-hidden="true"
              >chevron_right</mat-icon
            >
          </button>
        </div>
      </section>

      <mat-divider class="my-8!"></mat-divider>

      <!-- ═══ Section: Sécurité ═══ -->
      @if (!isDemoMode()) {
        <section class="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
          <div>
            <h2 class="text-title-large mb-2">
              {{ 'settings.securitySection' | transloco }}
            </h2>
            <p class="text-body-small text-on-surface-variant leading-relaxed">
              {{ 'settings.securityDescription' | transloco }}
            </p>
          </div>

          <div
            class="min-w-0 rounded-2xl border border-outline-variant bg-surface-container-low px-5 sm:px-6 divide-y divide-outline-variant"
          >
            @if (!isOAuthOnly()) {
              <!-- Mot de passe -->
              <div
                class="flex flex-col items-start gap-3 py-5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div class="space-y-1">
                  <h3 class="text-title-small">
                    {{ 'settings.password' | transloco }}
                  </h3>
                  <p class="text-body-medium text-on-surface-variant">
                    {{ 'settings.passwordDescription' | transloco }}
                  </p>
                </div>
                <button
                  matButton="outlined"
                  class="shrink-0"
                  [attr.aria-label]="'settings.changePasswordTitle' | transloco"
                  data-testid="change-password-button"
                  (click)="onChangePassword()"
                >
                  {{ 'settings.changePassword' | transloco }}
                </button>
              </div>
            }

            <!-- Code PIN -->
            <div
              class="flex flex-col items-start gap-3 py-5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div class="space-y-1">
                <h3 class="text-title-small">
                  {{ 'settings.pinCode' | transloco }}
                </h3>
                <p class="text-body-medium text-on-surface-variant">
                  {{ 'settings.pinCodeDescription' | transloco }}
                </p>
              </div>
              <button
                matButton="outlined"
                class="shrink-0"
                [attr.aria-label]="'settings.changePin.title' | transloco"
                data-testid="change-pin-button"
                (click)="onChangePin()"
              >
                {{ 'settings.changePassword' | transloco }}
              </button>
            </div>

            <!-- Clé de récupération -->
            <div class="flex flex-col items-start gap-3 py-5">
              <div class="space-y-1 min-w-0">
                <h3 class="text-title-small">
                  {{ 'settings.recoveryKey' | transloco }}
                </h3>
                <p class="text-body-medium text-on-surface-variant">
                  {{ 'settings.recoveryKeyDescription' | transloco }}
                </p>
              </div>
              <div class="flex flex-wrap gap-3 items-center shrink-0">
                <button
                  matButton="outlined"
                  data-testid="generate-recovery-key-button"
                  [disabled]="isGeneratingRecoveryKey()"
                  (click)="onRegenerateRecoveryKey()"
                >
                  <span class="flex items-center justify-center">
                    @if (isGeneratingRecoveryKey()) {
                      <mat-spinner diameter="20" class="mr-2" />
                    }
                    {{ 'settings.regenerateKey' | transloco }}
                  </span>
                </button>
                <button
                  matButton="outlined"
                  data-testid="verify-recovery-key-button"
                  (click)="onVerifyRecoveryKey()"
                >
                  {{ 'settings.verifyRecoveryKeyAction' | transloco }}
                </button>
              </div>
            </div>
          </div>
        </section>

        <mat-divider class="my-8!"></mat-divider>
      }

      <!-- ═══ Section: Données de diagnostic ═══ -->
      <section class="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
        <div>
          <h2 class="text-title-large mb-2">
            {{ 'settings.diagnosticDataSection' | transloco }}
          </h2>
          <p class="text-body-small text-on-surface-variant leading-relaxed">
            {{ 'settings.diagnosticSharingDescription' | transloco }}
          </p>
        </div>

        <div
          class="flex items-center justify-between gap-4 rounded-2xl border border-outline-variant bg-surface-container-low p-5"
        >
          <span class="text-body-medium">
            {{ 'settings.diagnosticSharingLabel' | transloco }}
          </span>
          <mat-slide-toggle
            [checked]="diagnosticSharingEnabled()"
            (change)="onDiagnosticSharingChange($event.checked)"
            [aria-label]="'settings.diagnosticSharingLabel' | transloco"
            data-testid="diagnostic-sharing-toggle"
          />
        </div>
      </section>

      <mat-divider class="my-8!"></mat-divider>

      <!-- ═══ Section: Compte ═══ -->
      @if (!isDemoMode()) {
        <section
          class="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8 pb-12"
        >
          <div>
            <h2 class="text-title-large mb-2">
              {{ 'settings.accountSection' | transloco }}
            </h2>
            <p class="text-body-small text-on-surface-variant leading-relaxed">
              {{ 'settings.accountDescription' | transloco }}
            </p>
          </div>

          <div class="min-w-0">
            <div
              class="rounded-2xl border border-outline-variant bg-surface-container-low p-5 flex flex-col items-start gap-4"
            >
              <div class="space-y-1">
                <h3 class="text-title-medium">
                  {{ 'settings.deleteAccount' | transloco }}
                </h3>
                <p class="text-body-small text-on-surface-variant">
                  {{ 'settings.deleteAccountDescription' | transloco }}
                </p>
              </div>
              <button
                matButton="outlined"
                data-testid="delete-account-button"
                [disabled]="isDeleting()"
                (click)="onDeleteAccount()"
                class="warn-theme shrink-0"
              >
                <span class="flex items-center justify-center">
                  @if (isDeleting()) {
                    <mat-spinner diameter="20" class="mr-2" />
                  }
                  {{ 'settings.deleteAccountButton' | transloco }}
                </span>
              </button>
            </div>
          </div>
        </section>
      }
    </div>
  `,
  styles: `
    summary {
      list-style: none;
    }
    summary::-webkit-details-marker {
      display: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SettingsPage {
  readonly #logger = inject(Logger);
  readonly #userSettingsStore = inject(UserSettingsStore);
  readonly #snackBar = inject(MatSnackBar);
  readonly #dialog = inject(MatDialog);
  readonly #router = inject(Router);
  readonly #authSession = inject(AuthSessionService);
  readonly #clientKeyService = inject(ClientKeyService);
  readonly #demoMode = inject(DemoModeService);
  readonly #encryptionApi = inject(EncryptionApi);
  readonly #authStore = inject(AuthStore);
  readonly #transloco = inject(TranslocoService);
  readonly #analytics = inject(AnalyticsService);
  readonly #settingsDialog = inject(SettingsDialogService);
  readonly #language = inject(LanguageService);

  readonly isDemoMode = this.#demoMode.isDemoMode;
  readonly diagnosticSharingEnabled = this.#analytics.diagnosticSharingEnabled;
  protected readonly isOAuthOnly = this.#authStore.isOAuthOnly;
  protected readonly isSaving = signal(false);
  protected readonly isDeleting = signal(false);
  protected readonly isGeneratingRecoveryKey = signal(false);
  readonly availableDays = Array.from({ length: PAY_DAY_MAX }, (_, i) => i + 1);

  // Pay day settings
  readonly selectedPayDay = linkedSignal(
    () => this.#userSettingsStore.payDayOfMonth() ?? null,
  );

  // Currency settings
  readonly selectedCurrency = linkedSignal(() =>
    this.#userSettingsStore.currency(),
  );

  // Show currency selector toggle
  readonly selectedShowCurrencySelector = linkedSignal(() =>
    this.#userSettingsStore.showCurrencySelector(),
  );

  // Language is written straight away rather than joining the draft the save
  // button commits: the change ends in a page reload, so there is nothing left
  // to save alongside it.
  protected readonly currentLocale = computed(() =>
    this.#userSettingsStore.locale(),
  );
  protected readonly isChangingLanguage = signal(false);

  readonly initialPayDay = computed(() =>
    this.#userSettingsStore.payDayOfMonth(),
  );
  readonly initialCurrency = computed(() => this.#userSettingsStore.currency());
  readonly initialShowCurrencySelector = computed(() =>
    this.#userSettingsStore.showCurrencySelector(),
  );

  readonly hasChanges = computed(() => {
    return (
      this.initialPayDay() !== this.selectedPayDay() ||
      this.initialCurrency() !== this.selectedCurrency() ||
      this.initialShowCurrencySelector() !== this.selectedShowCurrencySelector()
    );
  });

  protected readonly isConverterVisible = computed(
    () => this.selectedCurrency() !== this.initialCurrency(),
  );

  onPayDayChange(event: MatSelectChange): void {
    this.selectedPayDay.set(event.value);
  }

  onShowCurrencySelectorChange(value: boolean): void {
    this.selectedShowCurrencySelector.set(value);
  }

  onDiagnosticSharingChange(enabled: boolean): void {
    this.#analytics.setDiagnosticSharingEnabled(enabled);
  }

  onCurrencyChange(value: SupportedCurrency): void {
    this.selectedCurrency.set(value);
  }

  async onLanguageChange(value: SupportedLocale): Promise<void> {
    if (this.isChangingLanguage()) return;
    this.isChangingLanguage.set(true);
    await this.#language.change(value, 'settings');
  }

  readonly defaultAccountId = this.#userSettingsStore.defaultAccountId;

  async onDefaultAccountChange(accountId: string | null): Promise<void> {
    try {
      await this.#userSettingsStore.setDefaultAccount(accountId);
      this.#notifySaved('settings.saveSuccess', 3000);
    } catch (error) {
      this.#logger.error('Failed to save default account', error);
      this.#notifySaved('settings.saveError', 5000);
    }
  }

  #notifySaved(messageKey: string, duration: number): void {
    this.#snackBar.open(this.#transloco.translate(messageKey), 'OK', {
      duration,
      horizontalPosition: 'center',
      verticalPosition: 'bottom',
    });
  }

  openTagCatalog(): void {
    void this.#router.navigate(['/', ROUTES.SETTINGS, ROUTES.SETTINGS_TAGS]);
  }

  openConnections(): void {
    void this.#router.navigate([
      '/',
      ROUTES.SETTINGS,
      ROUTES.SETTINGS_CONNECTIONS,
    ]);
  }

  async saveSettings(): Promise<void> {
    if (this.isSaving()) return;

    const previousCurrency = this.initialCurrency();
    let newCurrency = this.selectedCurrency();
    const previousSelector = this.initialShowCurrencySelector();
    const newSelector = this.selectedShowCurrencySelector();

    if (previousCurrency !== newCurrency) {
      const confirmed =
        await this.#settingsDialog.confirmCurrencyChange(newCurrency);
      if (!confirmed) {
        this.selectedCurrency.set(previousCurrency);
        newCurrency = previousCurrency;
        if (!this.hasChanges()) return;
      }
    }

    try {
      this.isSaving.set(true);

      await this.#userSettingsStore.updateSettings({
        payDayOfMonth: this.selectedPayDay(),
        currency: newCurrency,
        showCurrencySelector: newSelector,
      });

      this.#trackCurrencyAnalytics({
        previousCurrency,
        newCurrency,
        previousSelector,
        newSelector,
      });

      const saveMessage =
        previousCurrency !== newCurrency
          ? this.#transloco.translate('settings.currencyChangeSuccess', {
              symbol: CURRENCY_METADATA[newCurrency].symbol,
            })
          : this.#transloco.translate('settings.saveSuccess');
      this.#snackBar.open(saveMessage, 'OK', {
        duration: 3000,
        horizontalPosition: 'center',
        verticalPosition: 'bottom',
      });
    } catch (error) {
      this.#logger.error('Failed to save settings', error);
      this.#snackBar.open(
        this.#transloco.translate('settings.saveError'),
        'OK',
        {
          duration: 5000,
          horizontalPosition: 'center',
          verticalPosition: 'bottom',
        },
      );
    } finally {
      this.isSaving.set(false);
    }
  }

  resetChanges(): void {
    this.selectedPayDay.set(this.initialPayDay());
    this.selectedCurrency.set(this.initialCurrency());
    this.selectedShowCurrencySelector.set(this.initialShowCurrencySelector());
  }

  #trackCurrencyAnalytics(args: {
    previousCurrency: SupportedCurrency;
    newCurrency: SupportedCurrency;
    previousSelector: boolean;
    newSelector: boolean;
  }): void {
    const { previousCurrency, newCurrency, previousSelector, newSelector } =
      args;
    const currencyChanged = previousCurrency !== newCurrency;
    const selectorChanged = previousSelector !== newSelector;

    if (currencyChanged) {
      this.#analytics.captureEvent(ANALYTICS_EVENTS.CURRENCY_CHANGED, {
        from: previousCurrency,
        to: newCurrency,
      });
    }

    if (selectorChanged) {
      this.#analytics.captureEvent(ANALYTICS_EVENTS.CURRENCY_SELECTOR_TOGGLED, {
        enabled: newSelector,
      });
    }

    // The auth-store-driven `personPropertiesEffect` already mirrors store
    // state to PostHog reactively. Only fire an explicit `$set` when a tracked
    // value actually changed in this save — avoids redundant network calls
    // when only `payDayOfMonth` was edited.
    if (currencyChanged || selectorChanged) {
      this.#analytics.setPersonProperties({
        [ANALYTICS_PROPERTIES.CURRENCY]: newCurrency,
        [ANALYTICS_PROPERTIES.SHOW_CURRENCY_SELECTOR]: newSelector,
      });
    }
  }

  async onChangePassword(): Promise<void> {
    const dialogRef = this.#dialog.open(ChangePasswordDialog, {
      width: '480px',
    });

    const changed = await firstValueFrom(dialogRef.afterClosed());
    if (!changed) return;

    this.#snackBar.open(
      this.#transloco.translate('settings.passwordChanged'),
      'OK',
      {
        duration: 3000,
        horizontalPosition: 'center',
        verticalPosition: 'bottom',
      },
    );
  }

  async onChangePin(): Promise<void> {
    // Back during the rekey would dispose the dialog despite `disableClose`:
    // `afterClosed` would emit nothing and the recovery key the server just
    // rotated would never be shown.
    const dialogRef = this.#dialog.open(ChangePinDialog, {
      width: '480px',
      closeOnNavigation: false,
    });
    const result = await firstValueFrom(dialogRef.afterClosed());
    if (!result) return;

    if (result.recoveryKey) {
      const dialogData: RecoveryKeyDialogData = {
        recoveryKey: result.recoveryKey,
      };
      const recoveryRef = this.#dialog.open(RecoveryKeyDialog, {
        data: dialogData,
        width: '480px',
        disableClose: true,
        closeOnNavigation: false,
      });
      await firstValueFrom(recoveryRef.afterClosed());
    }

    this.#snackBar.open(
      this.#transloco.translate(
        result.recoveryKey
          ? 'settings.pinChanged'
          : 'settings.pinChangedNoRecovery',
      ),
      'OK',
      {
        duration: result.recoveryKey ? 3000 : 6000,
        horizontalPosition: 'center',
        verticalPosition: 'bottom',
      },
    );
  }

  onVerifyRecoveryKey(): void {
    this.#dialog.open(VerifyRecoveryKeyDialog, { width: '480px' });
  }

  async onRegenerateRecoveryKey(): Promise<void> {
    if (this.isGeneratingRecoveryKey()) return;

    const verifyRef = this.#dialog.open(RegenerateRecoveryKeyDialog, {
      width: '480px',
    });

    const verified = await firstValueFrom(verifyRef.afterClosed());
    if (!verified) return;

    await this.#generateAndShowRecoveryKey();
  }

  async onDeleteAccount(): Promise<void> {
    const dialogRef = this.#dialog.open(DeleteAccountDialog, {
      width: '440px',
    });

    const confirmed = await firstValueFrom(dialogRef.afterClosed());
    if (!confirmed) return;

    try {
      this.isDeleting.set(true);
      await this.#userSettingsStore.deleteAccount();
    } catch (error) {
      this.isDeleting.set(false);
      this.#logger.error('Failed to delete account', error);
      const message = this.#getDeleteAccountErrorMessage(error);
      this.#snackBar.open(message, 'OK', {
        duration: 5000,
        horizontalPosition: 'center',
        verticalPosition: 'bottom',
      });
      return;
    }

    this.#clientKeyService.clear();

    try {
      await this.#authSession.signOut('scheduled_deletion');
    } catch (error) {
      this.#logger.warn(
        'Sign out failed after account deletion scheduling',
        error,
      );
    }
    await this.#router.navigate(['/', ROUTES.LOGIN]);
  }

  async #generateAndShowRecoveryKey(): Promise<void> {
    if (this.isGeneratingRecoveryKey()) return;

    try {
      this.isGeneratingRecoveryKey.set(true);

      const { recoveryKey } = await firstValueFrom(
        this.#encryptionApi.regenerateRecoveryKey$(),
      );

      const dialogData: RecoveryKeyDialogData = { recoveryKey };
      const dialogRef = this.#dialog.open(RecoveryKeyDialog, {
        data: dialogData,
        width: '480px',
        disableClose: true,
        closeOnNavigation: false,
      });

      const confirmed = await firstValueFrom(dialogRef.afterClosed());
      if (confirmed) {
        this.#snackBar.open(
          this.#transloco.translate('settings.newRecoveryKeySaved'),
          'OK',
          {
            duration: 3000,
            horizontalPosition: 'center',
            verticalPosition: 'bottom',
          },
        );
      }
    } catch (error) {
      this.#logger.error('Failed to generate recovery key', error);
      this.#snackBar.open(
        this.#transloco.translate('settings.generateKeyError'),
        'OK',
        {
          duration: 5000,
          horizontalPosition: 'center',
          verticalPosition: 'bottom',
        },
      );
    } finally {
      this.isGeneratingRecoveryKey.set(false);
    }
  }

  #getDeleteAccountErrorMessage(error: unknown): string {
    if (isApiError(error)) {
      if (error.status === 0) {
        return this.#transloco.translate('common.networkError');
      }

      if (error.code === 'ERR_USER_ACCOUNT_BLOCKED') {
        return this.#transloco.translate(
          'settings.alreadyScheduledForDeletion',
        );
      }
    }

    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return this.#transloco.translate('common.networkError');
      }

      const errorCode = error.error?.code;
      if (errorCode === 'ERR_USER_ACCOUNT_BLOCKED') {
        return this.#transloco.translate(
          'settings.alreadyScheduledForDeletion',
        );
      }
    }

    return this.#transloco.translate('settings.deleteError');
  }
}
