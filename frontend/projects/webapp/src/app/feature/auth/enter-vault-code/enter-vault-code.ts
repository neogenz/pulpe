import {
  Component,
  ChangeDetectionStrategy,
  signal,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { SpinnerComponent } from 'ngx-unicode-spinners';
import { filter, firstValueFrom } from 'rxjs';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ANALYTICS_EVENTS, API_ERROR_CODES } from 'pulpe-shared';

import {
  ClientKeyService,
  DERIVE_CLIENT_KEY,
  EncryptionApi,
} from '@core/encryption';
import { isApiError } from '@core/api/api-error';
import { AuthSessionService } from '@core/auth/auth-session.service';
import { VAULT_CODE_LENGTH, VAULT_CODE_VALIDATORS } from '@core/auth';
import { ROUTES } from '@core/routing/routes-constants';
import { Logger } from '@core/logging/logger';
import { ErrorAlert } from '@ui/error-alert';
import { LogoutDialog } from '@ui/dialogs/logout-dialog';
import { PostHogService } from '@core/analytics';

@Component({
  selector: 'pulpe-enter-vault-code',
  imports: [
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatCheckboxModule,
    SpinnerComponent,
    RouterLink,
    ErrorAlert,
    TranslocoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="pulpe-entry-card w-full max-w-md"
      data-testid="enter-vault-code-page"
    >
      <div
        class="flex items-center gap-4 mb-7 pb-5 border-b border-outline-variant"
      >
        <mat-icon class="text-[40px]! w-10! h-10! leading-none! text-primary!"
          >lock_open</mat-icon
        >
        <div class="min-w-0 flex-1">
          <h1
            class="text-headline-medium font-bold text-on-surface leading-tight mb-0.5"
          >
            {{ 'auth.vaultCode.enterTitle' | transloco }}
          </h1>
          <p class="text-body-medium text-on-surface-variant">
            {{ 'auth.vaultCode.enterSubtitle' | transloco }}
          </p>
        </div>
      </div>

      <!-- ngSubmit kept as keyboard a11y fallback (Enter key); auto-submit fires via valueChanges -->
      <form
        [formGroup]="form"
        (ngSubmit)="onSubmit()"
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
            [attr.maxlength]="VAULT_CODE_LENGTH"
            formControlName="vaultCode"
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
          @if (
            form.get('vaultCode')?.invalid && form.get('vaultCode')?.touched
          ) {
            <mat-error>
              @if (form.get('vaultCode')?.hasError('required')) {
                {{ 'auth.vaultCode.pinRequired' | transloco }}
              } @else if (
                form.get('vaultCode')?.hasError('minlength') ||
                form.get('vaultCode')?.hasError('maxlength')
              ) {
                {{ 'auth.vaultCode.pinLength' | transloco }}
              } @else if (form.get('vaultCode')?.hasError('pattern')) {
                {{ 'auth.vaultCode.pinPattern' | transloco }}
              }
            </mat-error>
          }
          <mat-hint>{{ 'auth.vaultCode.pinHint' | transloco }}</mat-hint>
        </mat-form-field>

        <div class="flex flex-col">
          <mat-checkbox
            formControlName="rememberDevice"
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

        @if (isSubmitting()) {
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
            class="text-body-small text-primary hover:underline"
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
  readonly #authSession = inject(AuthSessionService);
  readonly #dialog = inject(MatDialog);
  readonly #formBuilder = inject(FormBuilder);
  readonly #router = inject(Router);
  readonly #logger = inject(Logger);
  readonly #postHogService = inject(PostHogService);
  readonly #transloco = inject(TranslocoService);

  protected readonly ROUTES = ROUTES;
  protected readonly VAULT_CODE_LENGTH = VAULT_CODE_LENGTH;
  protected readonly isSubmitting = signal(false);
  protected readonly isLoggingOut = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly isCodeHidden = signal(true);

  protected readonly form = this.#formBuilder.nonNullable.group({
    vaultCode: ['', VAULT_CODE_VALIDATORS],
    rememberDevice: [false],
  });

  constructor() {
    this.form.controls.vaultCode.valueChanges
      .pipe(
        filter((value) => value.length === VAULT_CODE_LENGTH),
        filter(() => !this.isSubmitting()),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        // valueChanges fires before FormGroup recalculates validity — force sync
        this.form.updateValueAndValidity({ emitEvent: false });
        this.onSubmit();
      });
  }

  protected clearError(): void {
    this.errorMessage.set('');
  }

  protected async onSubmit(): Promise<void> {
    if (this.isSubmitting()) return;

    if (!this.form.valid) {
      this.form.markAllAsTouched();
      return;
    }

    this.isSubmitting.set(true);
    this.form.disable();
    this.clearError();

    const { vaultCode } = this.form.getRawValue();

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

      const rememberDevice = this.form.getRawValue().rememberDevice;
      this.#clientKeyService.setDirectKey(clientKeyHex, rememberDevice);

      this.#postHogService.captureEvent(ANALYTICS_EVENTS.PIN_ENTERED);
      await this.#router.navigate(['/', ROUTES.DASHBOARD]);
    } catch (error) {
      this.#logger.error('Enter vault code failed:', error);

      if (
        (error instanceof HttpErrorResponse && error.status === 429) ||
        (isApiError(error) && error.status === 429)
      ) {
        this.errorMessage.set(
          this.#transloco.translate('auth.vaultCode.rateLimited'),
        );
      } else if (
        isApiError(error) &&
        error.code === API_ERROR_CODES.ENCRYPTION_KEY_CHECK_FAILED
      ) {
        this.errorMessage.set(
          this.#transloco.translate('auth.vaultCode.incorrectPin'),
        );
      } else if (
        (error instanceof HttpErrorResponse && error.status === 400) ||
        (isApiError(error) && error.status === 400)
      ) {
        this.errorMessage.set(
          this.#transloco.translate('auth.vaultCode.invalidCode'),
        );
      } else {
        this.errorMessage.set(
          this.#transloco.translate('common.somethingWentWrong'),
        );
      }
      this.form.controls.vaultCode.setValue('', { emitEvent: false });
    } finally {
      this.form.enable();
      this.isSubmitting.set(false);
    }
  }

  protected async onLogout(): Promise<void> {
    if (this.isLoggingOut()) return;

    this.isLoggingOut.set(true);
    this.#dialog.open(LogoutDialog, { disableClose: true });

    try {
      await this.#authSession.signOut('vault_code');
    } catch (error) {
      this.#logger.error('Erreur lors de la déconnexion:', error);
    } finally {
      this.isLoggingOut.set(false);
    }

    window.location.href = '/' + ROUTES.LOGIN;
  }
}
