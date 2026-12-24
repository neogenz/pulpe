import { Component, inject, signal } from '@angular/core';
import {
  form,
  FormField,
  FormRoot,
  minLength,
  required,
} from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { LoadingButton } from '@ui/loading-button/loading-button';

import { TranslocoService, TranslocoPipe } from '@jsverse/transloco';
import { AuthSessionService, PASSWORD_MIN_LENGTH } from '@core/auth';
import { Logger } from '@core/logging/logger';
import { touchedFieldErrors } from '@core/validators';
import { MatDivider } from '@angular/material/divider';
import { ErrorAlert } from '@ui/error-alert';

@Component({
  selector: 'pulpe-change-password-dialog',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    LoadingButton,
    MatDivider,
    ErrorAlert,
    TranslocoPipe,
  ],
  template: `
    <h2 mat-dialog-title class="pb-2!">
      {{ 'settings.changePasswordTitle' | transloco }}
    </h2>

    <mat-dialog-content>
      <p class="text-body-medium text-on-surface-variant mb-4">
        {{ 'settings.confirmIdentity' | transloco }}
      </p>

      <pulpe-error-alert
        [message]="errorMessage()"
        data-testid="change-password-error"
      />

      <form id="change-password-form" [formRoot]="passwordForm">
        <!-- Section: Ancien mot de passe -->
        <mat-form-field
          appearance="outline"
          class="w-full mb-4"
          subscriptSizing="dynamic"
        >
          <mat-label>{{ 'settings.currentPassword' | transloco }}</mat-label>
          <input
            matInput
            [type]="isCurrentPasswordHidden() ? 'password' : 'text'"
            [formField]="passwordForm.currentPassword"
            autocomplete="current-password"
            data-testid="current-password-input"
            (input)="clearError()"
          />
          <mat-icon matPrefix>lock</mat-icon>
          <button
            type="button"
            matIconButton
            matSuffix
            (click)="isCurrentPasswordHidden.set(!isCurrentPasswordHidden())"
            [attr.aria-label]="showPasswordLabel"
            [attr.aria-pressed]="!isCurrentPasswordHidden()"
          >
            <mat-icon>{{
              isCurrentPasswordHidden() ? 'visibility_off' : 'visibility'
            }}</mat-icon>
          </button>
          @if (currentPasswordErrors().required) {
            <mat-error>{{
              'settings.currentPasswordRequired' | transloco
            }}</mat-error>
          }
        </mat-form-field>

        <h3 class="text-title-medium pt-2!">
          {{ 'settings.newPasswordSection' | transloco }}
        </h3>
        <mat-divider class="mb-4! mt-2!"></mat-divider>

        <!-- Section: Nouveau mot de passe -->
        <div class="space-y-4">
          <mat-form-field
            appearance="outline"
            class="w-full"
            subscriptSizing="dynamic"
          >
            <mat-label>{{ 'settings.newPassword' | transloco }}</mat-label>
            <input
              matInput
              [type]="isNewPasswordHidden() ? 'password' : 'text'"
              [formField]="passwordForm.newPassword"
              autocomplete="new-password"
              data-testid="new-password-input"
              (input)="clearError()"
            />
            <mat-icon matPrefix>lock</mat-icon>
            <button
              type="button"
              matIconButton
              matSuffix
              (click)="isNewPasswordHidden.set(!isNewPasswordHidden())"
              [attr.aria-label]="showPasswordLabel"
              [attr.aria-pressed]="!isNewPasswordHidden()"
            >
              <mat-icon>{{
                isNewPasswordHidden() ? 'visibility_off' : 'visibility'
              }}</mat-icon>
            </button>
            <mat-hint>{{
              'settings.passwordMinHint'
                | transloco: { min: PASSWORD_MIN_LENGTH }
            }}</mat-hint>
            @if (newPasswordErrors().required) {
              <mat-error>{{
                'settings.newPasswordRequired' | transloco
              }}</mat-error>
            } @else if (newPasswordErrors().minLength) {
              <mat-error>
                {{
                  'settings.passwordMinLengthError'
                    | transloco: { min: PASSWORD_MIN_LENGTH }
                }}
              </mat-error>
            }
          </mat-form-field>
        </div>
      </form>
    </mat-dialog-content>

    <mat-dialog-actions align="end" class="pulpe-button-48">
      <button matButton mat-dialog-close data-testid="cancel-button">
        {{ 'common.cancel' | transloco }}
      </button>
      <pulpe-loading-button
        [fullWidth]="false"
        testId="submit-password-button"
        form="change-password-form"
        [loading]="passwordForm().submitting()"
        [disabled]="!passwordForm().valid()"
        [loadingText]="'common.loading' | transloco"
      >
        {{ 'common.confirm' | transloco }}
      </pulpe-loading-button>
    </mat-dialog-actions>
  `,
})
export class ChangePasswordDialog {
  protected readonly PASSWORD_MIN_LENGTH = PASSWORD_MIN_LENGTH;

  readonly #logger = inject(Logger);
  readonly #dialogRef = inject(MatDialogRef<ChangePasswordDialog>);
  readonly #authSession = inject(AuthSessionService);
  readonly #transloco = inject(TranslocoService);

  protected readonly showPasswordLabel = this.#transloco.translate(
    'settings.showPassword',
  );

  protected readonly errorMessage = signal('');
  protected readonly isCurrentPasswordHidden = signal(true);
  protected readonly isNewPasswordHidden = signal(true);

  protected readonly passwordForm = form(
    signal({ currentPassword: '', newPassword: '' }),
    (path) => {
      required(path.currentPassword);
      required(path.newPassword);
      minLength(path.newPassword, PASSWORD_MIN_LENGTH);
    },
    { submission: { action: () => this.#changePassword() } },
  );
  protected readonly currentPasswordErrors = touchedFieldErrors(
    () => this.passwordForm.currentPassword,
    'required',
  );
  protected readonly newPasswordErrors = touchedFieldErrors(
    () => this.passwordForm.newPassword,
    'required',
    'minLength',
  );

  protected clearError(): void {
    this.errorMessage.set('');
  }

  async #changePassword(): Promise<void> {
    const { currentPassword, newPassword } = this.passwordForm().value();
    this.clearError();

    try {
      const verifyResult =
        await this.#authSession.verifyPassword(currentPassword);
      if (!verifyResult.success) {
        this.errorMessage.set(
          verifyResult.error ??
            this.#transloco.translate('settings.currentPasswordIncorrect'),
        );
        return;
      }

      const updateResult = await this.#authSession.updatePassword(newPassword);
      if (!updateResult.success) {
        this.errorMessage.set(
          updateResult.error ??
            this.#transloco.translate('settings.changePasswordFailed'),
        );
        return;
      }

      // Password change is purely Supabase auth - no encryption impact.
      // The vault code (and thus client key) remains unchanged.
      this.#dialogRef.close(true);
    } catch (error) {
      this.#logger.error('Password change failed', error);
      this.errorMessage.set(
        this.#transloco.translate('settings.changePasswordError'),
      );
    }
  }
}
