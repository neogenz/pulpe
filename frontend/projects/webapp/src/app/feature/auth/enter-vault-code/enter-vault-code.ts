import { Component, effect, signal, inject, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { disabled, form, FormRoot, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { Dialog } from '@angular/cdk/dialog';
import { MatIconModule } from '@angular/material/icon';
import { SpinnerComponent } from 'ngx-unicode-spinners';
import { TranslocoPipe } from '@jsverse/transloco';
import { ANALYTICS_EVENTS, API_ERROR_CODES } from 'pulpe-shared';

import { ClientKeyService, VaultCodeService } from '@core/encryption';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import { VAULT_CODE_LENGTH, vaultCodeRules } from '@core/auth';
import { ROUTES } from '@core/routing/routes-constants';
import { Logger } from '@core/logging/logger';
import { EntryHeader } from '@ui/entry-header';
import { ErrorAlert } from '@ui/error-alert';
import { SecretField } from '@ui/secret-field';
import { LogoutFlow } from '@pattern/logout/logout-flow';
import { PostHogService } from '@core/analytics';
import { RememberDeviceField } from '../components/remember-device-field';

@Component({
  selector: 'pulpe-enter-vault-code',
  imports: [
    FormRoot,
    MatButtonModule,
    MatIconModule,
    SpinnerComponent,
    RouterLink,
    EntryHeader,
    ErrorAlert,
    RememberDeviceField,
    SecretField,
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
        <pulpe-secret-field
          [field]="form.vaultCode"
          [label]="'auth.vaultCode.pinLabel' | transloco"
          [placeholder]="'auth.vaultCode.pinLabel' | transloco"
          [hint]="'auth.vaultCode.pinHint' | transloco"
          [toggleLabel]="'form.showPassword' | transloco"
          [errors]="{
            required: 'auth.vaultCode.pinRequired' | transloco,
            minLength: 'auth.vaultCode.pinLength' | transloco,
            maxLength: 'auth.vaultCode.pinLength' | transloco,
            pattern: 'auth.vaultCode.pinPattern' | transloco,
          }"
          [lockIcon]="false"
          (input)="clearError()"
          testId="vault-code-input"
          numeric
          wideDigits
        />

        <pulpe-remember-device-field [field]="form.rememberDevice" />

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
  readonly #vaultCode = inject(VaultCodeService);
  readonly #logoutFlow = inject(LogoutFlow);
  readonly #router = inject(Router);
  readonly #logger = inject(Logger);
  readonly #postHogService = inject(PostHogService);
  readonly #errorLocalizer = inject(ApiErrorLocalizer);

  protected readonly ROUTES = ROUTES;
  protected readonly isLoggingOut = this.#logoutFlow.isRunning;
  protected readonly errorMessage = signal('');

  protected readonly form = form(
    signal({ vaultCode: '', rememberDevice: false }),
    (path) => {
      vaultCodeRules(path.vaultCode);
      disabled(path, ({ state }) => state.submitting());
    },
    { submission: { action: () => this.#unlock() } },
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
      const clientKeyHex = await this.#vaultCode.verify(vaultCode);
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
