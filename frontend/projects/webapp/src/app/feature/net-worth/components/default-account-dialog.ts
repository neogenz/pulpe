import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { TranslocoPipe } from '@jsverse/transloco';

export interface DefaultAccountDialogData {
  accountName: string;
  /** `'set'`: making the account the default; `'unset'`: opened from its « Par défaut » badge. */
  mode: 'set' | 'unset';
}

/** `true` once the user confirms; anything else (Annuler, Escape, backdrop): `undefined`. */
export type DefaultAccountDialogResult = true | undefined;

/** Shows what the default account does to « Ajouter une dépense » before it is chosen or removed. */
@Component({
  selector: 'pulpe-default-account-dialog',
  host: { 'data-testid': 'default-account-dialog' },
  imports: [MatDialogModule, MatButtonModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ 'netWorth.account.defaultLabel' | transloco }}</h2>

    <mat-dialog-content>
      <div
        class="window"
        aria-hidden="true"
        data-testid="default-account-illustration"
      >
        <span class="window-title">{{
          'netWorth.defaultDialog.sampleTitle' | transloco
        }}</span>
        <span class="field-label">{{
          'currentMonth.addTransactionDescription' | transloco
        }}</span>
        <span class="input">{{
          'netWorth.defaultDialog.sampleDescription' | transloco
        }}</span>
        <span class="field-label">{{
          'netWorth.account.labelExpense' | transloco
        }}</span>
        <span class="field" data-testid="default-account-field">
          <span class="ph-no-capture value">{{ data.accountName }}</span>
        </span>
      </div>
      <p
        class="mt-4 text-body-large text-on-surface"
        data-testid="default-account-explanation"
      >
        {{ 'netWorth.defaultDialog.explanation' | transloco }}
      </p>
    </mat-dialog-content>

    <mat-dialog-actions align="end" class="gap-2">
      <button
        matButton
        (click)="close(undefined)"
        data-testid="default-account-cancel-button"
      >
        {{ 'common.cancel' | transloco }}
      </button>
      <button
        matButton="filled"
        (click)="close(true)"
        data-testid="default-account-confirm-button"
      >
        {{
          (data.mode === 'set'
            ? 'netWorth.defaultDialog.confirm'
            : 'netWorth.menu.unsetDefault'
          ) | transloco
        }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    :host {
      display: block;
      --beat: var(--pulpe-motion-slow);
    }
    :host-context(.full-screen-dialog) {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    :host-context(.full-screen-dialog) mat-dialog-content {
      flex: 1;
      max-height: none;
    }
    .window {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: var(--mat-sys-corner-large);
      background: var(--mat-sys-surface-container-lowest);
      padding: 1rem;
    }
    .window-title {
      font: var(--mat-sys-title-medium);
      font-weight: 700;
    }
    .input,
    .field {
      display: flex;
      align-items: center;
      min-height: 2.5rem;
      min-width: 0;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: var(--mat-sys-corner-small);
      padding: 0 0.75rem;
      font: var(--mat-sys-body-large);
    }
    .field-label {
      font: var(--mat-sys-label-large);
      color: var(--mat-sys-on-surface-variant);
    }
    /* The element's own style is the final frame: reduced motion just drops the animations. */
    .field {
      border: 2px solid var(--mat-sys-primary);
      animation: outline var(--pulpe-motion-slow) var(--pulpe-ease-emphasized)
        calc(2 * var(--beat)) both;
    }
    .value {
      min-width: 0;
      overflow-wrap: anywhere;
      font: var(--mat-sys-body-large);
      animation: fill var(--pulpe-motion-slow) var(--pulpe-ease-emphasized)
        var(--beat) both;
    }
    @keyframes fill {
      from {
        opacity: 0;
        transform: translateY(0.25rem);
      }
    }
    @keyframes outline {
      from {
        border-color: var(--mat-sys-outline-variant);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .field,
      .value {
        animation: none;
      }
    }
  `,
})
export class DefaultAccountDialog {
  readonly #dialogRef =
    inject<MatDialogRef<DefaultAccountDialog, DefaultAccountDialogResult>>(
      MatDialogRef,
    );
  protected readonly data = inject<DefaultAccountDialogData>(MAT_DIALOG_DATA);

  protected close(result: DefaultAccountDialogResult): void {
    this.#dialogRef.close(result);
  }
}
