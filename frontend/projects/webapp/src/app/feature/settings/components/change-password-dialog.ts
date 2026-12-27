import { Component, inject, signal } from '@angular/core';
import { form, FormRoot, minLength, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { LoadingButton } from '@ui/loading-button/loading-button';

import { TranslocoService, TranslocoPipe } from '@jsverse/transloco';
import { AuthSessionService } from '@core/auth';
import { Logger } from '@core/logging/logger';
import { MatDivider } from '@angular/material/divider';
import { ErrorAlert } from '@ui/error-alert';
import { SecretField } from '@ui/secret-field';
import { PASSWORD_MIN_LENGTH } from 'pulpe-shared';

@Component({
  selector: 'pulpe-change-password-dialog',
  imports: [
    FormRoot,
    MatButtonModule,
    MatDialogModule,
    LoadingButton,
    MatDivider,
    ErrorAlert,
    SecretField,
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
        <pulpe-secret-field
          class="mb-4"
          [field]="passwordForm.currentPassword"
          [label]="'settings.currentPassword' | transloco"
          [toggleLabel]="'settings.showPassword' | transloco"
          [errors]="{
            required: 'settings.currentPasswordRequired' | transloco,
          }"
          (input)="clearError()"
          autocomplete="current-password"
          subscriptSizing="dynamic"
          testId="current-password-input"
        />

        <h3 class="text-title-medium pt-2!">
          {{ 'settings.newPasswordSection' | transloco }}
        </h3>
        <mat-divider class="mb-4! mt-2!"></mat-divider>

        <!-- Section: Nouveau mot de passe -->
        <div class="space-y-4">
          <pulpe-secret-field
            [field]="passwordForm.newPassword"
            [label]="'settings.newPassword' | transloco"
            [hint]="
              'settings.passwordMinHint'
                | transloco: { min: PASSWORD_MIN_LENGTH }
            "
            [toggleLabel]="'settings.showPassword' | transloco"
            [errors]="{
              required: 'settings.newPasswordRequired' | transloco,
              minLength:
                'settings.passwordMinLengthError'
                | transloco: { min: PASSWORD_MIN_LENGTH },
            }"
            (input)="clearError()"
            autocomplete="new-password"
            subscriptSizing="dynamic"
            testId="new-password-input"
          />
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

  protected readonly errorMessage = signal('');

  protected readonly passwordForm = form(
    signal({ currentPassword: '', newPassword: '' }),
    (path) => {
      required(path.currentPassword);
      required(path.newPassword);
      minLength(path.newPassword, PASSWORD_MIN_LENGTH);
    },
    { submission: { action: () => this.#changePassword() } },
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
