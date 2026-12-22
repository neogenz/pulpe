import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslocoPipe } from '@jsverse/transloco';
import { type Tag } from 'pulpe-shared';
import { ErrorAlert } from '@ui/error-alert';
import { LoadingButton } from '@ui/loading-button';

const TAG_NAME_MAX_LENGTH = 30;

export interface TagNameDialogData {
  /** Absent when creating. */
  tag?: Tag;
  /** `null` once saved, otherwise the reason to show. */
  save: (name: string) => Promise<string | null>;
}

@Component({
  selector: 'pulpe-tag-name-dialog',
  imports: [
    FormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    TranslocoPipe,
    ErrorAlert,
    LoadingButton,
  ],
  host: { 'data-testid': 'tag-name-dialog' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title class="text-headline-small">
      {{
        (isRename ? 'settings.tags.rename' : 'settings.tags.create') | transloco
      }}
    </h2>
    <mat-dialog-content>
      <mat-form-field
        appearance="outline"
        subscriptSizing="dynamic"
        class="w-full pt-4"
      >
        <mat-label>{{ 'settings.tags.nameLabel' | transloco }}</mat-label>
        <input
          matInput
          cdkFocusInitial
          class="ph-no-capture amounts-visible"
          [maxlength]="maxLength"
          [ngModel]="name()"
          (ngModelChange)="onNameChange($event)"
          (keydown.enter)="submit()"
          data-testid="tag-name-input"
        />
      </mat-form-field>
      <pulpe-error-alert [message]="error()" />
    </mat-dialog-content>
    <mat-dialog-actions align="end" class="gap-2">
      <button
        matButton
        mat-dialog-close
        [disabled]="isSaving()"
        data-testid="tag-name-cancel-button"
      >
        {{ 'common.cancel' | transloco }}
      </button>
      <pulpe-loading-button
        [fullWidth]="false"
        type="button"
        testId="tag-name-submit-button"
        [loading]="isSaving()"
        [disabled]="!canSubmit()"
        [loadingText]="'common.loading' | transloco"
        (click)="submit()"
      >
        {{ 'common.save' | transloco }}
      </pulpe-loading-button>
    </mat-dialog-actions>
  `,
})
export class TagNameDialog {
  readonly #dialogRef = inject(MatDialogRef<TagNameDialog>);
  readonly #data = inject<TagNameDialogData>(MAT_DIALOG_DATA);
  readonly #original = this.#data.tag?.name ?? '';

  protected readonly isRename = !!this.#data.tag;
  protected readonly maxLength = TAG_NAME_MAX_LENGTH;
  protected readonly name = signal(this.#original);
  protected readonly error = signal<string | null>(null);
  protected readonly isSaving = signal(false);
  protected readonly canSubmit = computed(() => {
    const name = this.name().trim();
    return name !== '' && name !== this.#original;
  });

  protected onNameChange(name: string): void {
    this.name.set(name);
    this.error.set(null);
  }

  protected async submit(): Promise<void> {
    if (!this.canSubmit() || this.isSaving()) return;
    this.isSaving.set(true);
    this.#dialogRef.disableClose = true;
    this.error.set(null);
    try {
      const failure = await this.#data.save(this.name().trim());
      if (failure === null) this.#dialogRef.close();
      else this.error.set(failure);
    } finally {
      this.isSaving.set(false);
      this.#dialogRef.disableClose = false;
    }
  }
}
