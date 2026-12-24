import { Component, effect, signal, inject, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  disabled,
  form,
  FormField,
  FormRoot,
  submit,
} from '@angular/forms/signals';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { Dialog } from '@angular/cdk/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { SpinnerComponent } from 'ngx-unicode-spinners';
import { firstValueFrom } from 'rxjs';
import { TranslocoPipe } from '@jsverse/transloco';
import { ANALYTICS_EVENTS, API_ERROR_CODES } from 'pulpe-shared';

import {
  ClientKeyService,
  DERIVE_CLIENT_KEY,
  EncryptionApi,
} from '@core/encryption';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import { VAULT_CODE_LENGTH, vaultCodeRules } from '@core/auth';
import { ROUTES } from '@core/routing/routes-constants';
import { Logger } from '@core/logging/logger';
import { touchedFieldErrors } from '@core/validators';
import { EntryHeader } from '@ui/entry-header';
import { ErrorAlert } from '@ui/error-alert';
import { LogoutFlow } from '@pattern/logout/logout-flow';
import { PostHogService } from '@core/analytics';

@Component({
  selector: 'pulpe-enter-vault-code',
  imports: [
    FormField,
    FormRoot,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatCheckboxModule,
    SpinnerComponent,
    RouterLink,
    EntryHeader,
    ErrorAlert,
    TranslocoPipe,
  ],
  template: `
    <div
      class="pulpe-entry-card w-full max-w-md"
      data-testid="enter-vault-code-page"
    >
      <pulpe-entry-header
        icon="lock_open"
        [title]="'auth.vaultCode.enterTitle' | transloco"
        [subtitle]="'auth.vaultCode.enterSubtitle' | transloco"
      />

      <form
        [formRoot]="form"
        class="space-y-4"
        data-testid="enter-vault-code-form"
      >
        <mat-form-field appearance="outline" class="w-full">
          <mat-label>{{ 'auth.vaultCode.pinLabel' | transloco }}</mat-label>
          <input
            matInput
            class="tabular-nums! text-title-large! tracking-[0.3em]!"
            [type]="isCodeHidden() ? 'password' : 'text'"
            inputmode="numeric"
            [formField]="form.vaultCode"
            data-testid="vault-code-input"
            (input)="clearError()"
            [placeholder]="'auth.vaultCode.pinLabel' | transloco"
          />
          <button
            type="button"
            matIconButton
            matSuffix
            (click)="isCodeHidden.set(!isCodeHidden())"
            [attr.aria-label]="'form.showPassword' | transloco"
            [attr.aria-pressed]="!isCodeHidden()"
          >
            <mat-icon>{{
              isCodeHidden() ? 'visibility_off' : 'visibility'
            }}</mat-icon>
          </button>
          @if (vaultCodeErrors().required) {
            <mat-error>{{
              'auth.vaultCode.pinRequired' | transloco
            }}</mat-error>
          } @else if (
            vaultCodeErrors().minLength || vaultCodeErrors().maxLength
          ) {
            <mat-error>{{ 'auth.vaultCode.pinLength' | transloco }}</mat-error>
          } @else if (vaultCodeErrors().pattern) {
            <mat-error>{{ 'auth.vaultCode.pinPattern' | transloco }}</mat-error>
          }
          <mat-hint>{{ 'auth.vaultCode.pinHint' | transloco }}</mat-hint>
        </mat-form-field>

        <div class="flex flex-col">
          <mat-checkbox
            [formField]="form.rememberDevice"
            data-testid="remember-device-checkbox"
          >
            <span class="text-body-medium text-on-surface">
              {{ 'auth.vaultCode.rememberDevice' | transloco }}
            </span>
          </mat-checkbox>
          <p
            class="pl-10 text-body-small text-on-surface-variant"
            data-testid="remember-device-hint"
          >
            {{ 'auth.vaultCode.rememberDeviceHint' | transloco }}
          </p>
        </div>

        <pulpe-error-alert [message]="errorMessage()" />

        @if (form().submitting()) {
          <div class="flex justify-center">
            <ngx-unicode-spinners
              name="braille"
              fontSize="1.5rem"
              color="var(--mat-sys-primary)"
              [ariaLabel]="'common.loading' | transloco"
            />
          </div>
        }

        <div class="text-center mt-2">
          <a
            [routerLink]="['/', ROUTES.RECOVER_VAULT_CODE]"
            class="pulpe-hit-area text-body-small text-primary hover:underline"
            data-testid="lost-code-link"
          >
            {{ 'auth.vaultCode.lostCode' | transloco }}
          </a>
        </div>
      </form>

      <div class="text-center mt-4 pt-4 border-t border-outline-variant">
        <button
          matButton
          type="button"
          (click)="onLogout()"
          [disabled]="isLoggingOut()"
          data-testid="vault-code-logout-button"
        >
          <mat-icon>logout</mat-icon>
          {{ 'layout.logout' | transloco }}
        </button>
      </div>
    </div>
  `,
})
export default class EnterVaultCode {
  readonly #clientKeyService = inject(ClientKeyService);
  readonly #encryptionApi = inject(EncryptionApi);
  readonly #deriveClientKey = inject(DERIVE_CLIENT_KEY);
  readonly #logoutFlow = inject(LogoutFlow);
  readonly #router = inject(Router);
  readonly #logger = inject(Logger);
  readonly #postHogService = inject(PostHogService);
  readonly #errorLocalizer = inject(ApiErrorLocalizer);

  protected readonly ROUTES = ROUTES;
  protected readonly isLoggingOut = this.#logoutFlow.isRunning;
  protected readonly errorMessage = signal('');
  protected readonly isCodeHidden = signal(true);

  protected readonly form = form(
    signal({ vaultCode: '', rememberDevice: false }),
    (path) => {
      vaultCodeRules(path.vaultCode);
      disabled(path, ({ state }) => state.submitting());
    },
    { submission: { action: () => this.#unlock() } },
  );
  protected readonly vaultCodeErrors = touchedFieldErrors(
    () => this.form.vaultCode,
    'required',
    'minLength',
    'maxLength',
    'pattern',
  );

  constructor() {
    // Navigating by code leaves open dialogs and sheets on top of this page.
    inject(Dialog).closeAll();

    // There is no submit button: the last digit sends the form.
    effect(() => {
      if (this.form.vaultCode().value().length === VAULT_CODE_LENGTH) {
        untracked(() => submit(this.form));
      }
    });
  }

  protected clearError(): void {
    this.errorMessage.set('');
  }

  async #unlock(): Promise<void> {
    this.clearError();

    const { vaultCode, rememberDevice } = this.form().value();

    try {
      const { salt, kdfIterations } = await firstValueFrom(
        this.#encryptionApi.getSalt$(),
      );
      const clientKeyHex = await this.#deriveClientKey(
        vaultCode,
        salt,
        kdfIterations,
      );

      await firstValueFrom(this.#encryptionApi.validateKey$(clientKeyHex));

      this.#clientKeyService.setDirectKey(clientKeyHex, rememberDevice);

      this.#postHogService.captureEvent(ANALYTICS_EVENTS.PIN_ENTERED);
      await this.#router.navigate(['/', ROUTES.DASHBOARD]);
    } catch (error) {
      this.#logger.error('Enter vault code failed:', error);

      this.errorMessage.set(
        this.#errorLocalizer.localizeApiError(error, {
          [API_ERROR_CODES.ENCRYPTION_KEY_CHECK_FAILED]:
            'auth.vaultCode.incorrectPin',
          429: 'auth.vaultCode.rateLimited',
          400: 'auth.vaultCode.invalidCode',
          other: 'common.somethingWentWrong',
        }),
      );
      this.form.vaultCode().reset('');
    }
  }

  protected onLogout(): Promise<void> {
    return this.#logoutFlow.run('vault_code');
  }
}
