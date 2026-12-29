import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslocoPipe } from '@jsverse/transloco';
import { ErrorAlert } from '@ui/error-alert';
import { LoadingButton } from '@ui/loading-button';
import { injectDialogSave } from './dialog-save';

export interface NameDialogData {
  titleKey: string;
  labelKey: string;
  maxLength: number;
  /** Prefix of the test ids. */
  testId: string;
  /** Absent when creating. */
  name?: string;
  /** Keeps the name readable while the amounts are hidden. */
  isAlwaysReadable?: boolean;
  /** Answers the refusal to show, `null` once accepted. */
  save: (name: string) => Promise<string | null>;
}

/** Creates or renames something that only has a name. */
@Component({
  selector: 'pulpe-name-dialog',
  imports: [
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    TranslocoPipe,
    ErrorAlert,
    LoadingButton,
  ],
  host: { '[attr.data-testid]': "data.testId + '-dialog'" },
  template: `
    <h2 mat-dialog-title class="text-headline-small">
      {{ data.titleKey | transloco }}
    </h2>
    <mat-dialog-content>
      <mat-form-field
        appearance="outline"
        subscriptSizing="dynamic"
        class="w-full pt-4"
      >
        <mat-label>{{ data.labelKey | transloco }}</mat-label>
        <input
          #nameInput
          matInput
          cdkFocusInitial
          class="ph-no-capture"
          [class.amounts-visible]="data.isAlwaysReadable"
          [attr.maxlength]="data.maxLength"
          [value]="name()"
          (input)="onNameChange(nameInput.value)"
          (keydown.enter)="submit()"
          [attr.data-testid]="data.testId + '-input'"
        />
      </mat-form-field>
      <pulpe-error-alert [message]="refusal()" />
    </mat-dialog-content>
    <mat-dialog-actions align="end" class="gap-2">
      <button
        matButton
        mat-dialog-close
        [disabled]="dialogSave.isSaving()"
        [attr.data-testid]="data.testId + '-cancel-button'"
      >
        {{ 'common.cancel' | transloco }}
      </button>
      <pulpe-loading-button
        [fullWidth]="false"
        type="button"
        [testId]="data.testId + '-submit-button'"
        [loading]="dialogSave.isSaving()"
        [disabled]="!canSubmit()"
        [loadingText]="'common.loading' | transloco"
        (click)="submit()"
      >
        {{ 'common.save' | transloco }}
      </pulpe-loading-button>
    </mat-dialog-actions>
  `,
})
export class NameDialog {
  readonly #dialogRef = inject(MatDialogRef<NameDialog>);
  protected readonly data = inject<NameDialogData>(MAT_DIALOG_DATA);
  protected readonly dialogSave = injectDialogSave();

  protected readonly name = signal(this.data.name ?? '');
  protected readonly refusal = signal<string | null>(null);
  protected readonly canSubmit = computed(() => {
    const name = this.name().trim();
    return name !== '' && name !== this.data.name;
  });

  protected onNameChange(name: string): void {
    this.name.set(name);
    this.refusal.set(null);
  }

  protected async submit(): Promise<void> {
    if (!this.canSubmit()) return;
    const isSaved = await this.dialogSave.run(async () => {
      this.refusal.set(null);
      this.refusal.set(await this.data.save(this.name().trim()));
      return this.refusal() === null;
    });
    if (isSaved) this.#dialogRef.close();
  }
}
