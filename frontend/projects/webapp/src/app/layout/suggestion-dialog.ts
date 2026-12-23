import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  ANALYTICS_EVENTS,
  API_ERROR_CODES,
  type SuggestionCategory,
} from 'pulpe-shared';

import { AnalyticsService } from '@core/analytics';
import { ApiError } from '@core/api/api-error';
import { SuggestionApi } from '@core/suggestion/suggestion-api';
import { ErrorAlert } from '@ui/error-alert';
import { LoadingButton } from '@ui/loading-button';

export interface SuggestionDialogData {
  screen: string;
}

const MAX_MESSAGE_CODE_POINTS = 2000;

@Component({
  selector: 'pulpe-suggestion-dialog',
  host: {
    'data-testid': 'suggestion-dialog',
    class: 'flex h-full min-h-0 flex-col',
  },
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    TranslocoPipe,
    ErrorAlert,
    LoadingButton,
  ],
  template: `
    <form
      (submit)="submit($event)"
      class="flex min-h-0 flex-1 flex-col"
      style="padding-top: env(safe-area-inset-top)"
    >
      <h2 mat-dialog-title>{{ 'suggestion.title' | transloco }}</h2>

      <mat-dialog-content class="min-h-0 flex-1 pt-4" style="max-height: none">
        <p class="text-body-medium text-on-surface-variant">
          {{ 'suggestion.intro' | transloco }}
        </p>

        <div class="mt-4 mb-4 flex flex-wrap gap-2">
          @for (option of categoryOptions; track option.value) {
            <button
              type="button"
              class="rounded-full border px-4 py-1.5 text-label-large disabled:opacity-60"
              [class.border-outline]="category() !== option.value"
              [class.bg-secondary-container]="category() === option.value"
              [class.text-on-secondary-container]="category() === option.value"
              [class.border-transparent]="category() === option.value"
              [attr.aria-pressed]="category() === option.value"
              [disabled]="isSubmitting()"
              [attr.data-testid]="'category-' + option.value"
              (click)="toggleCategory(option.value)"
            >
              {{ option.labelKey | transloco }}
            </button>
          }
        </div>

        <mat-form-field
          appearance="outline"
          subscriptSizing="dynamic"
          class="w-full"
        >
          <mat-label>{{ 'suggestion.messageLabel' | transloco }}</mat-label>
          <textarea
            matInput
            [disabled]="isSubmitting()"
            rows="6"
            [placeholder]="'suggestion.messagePlaceholder' | transloco"
            [value]="message()"
            (input)="onMessageInput($event)"
            data-testid="message-input"
          ></textarea>
        </mat-form-field>

        <pulpe-error-alert [message]="errorMessage()" />
      </mat-dialog-content>

      <mat-dialog-actions
        align="end"
        class="shrink-0 gap-2 border-t border-outline-variant"
        style="padding-bottom: max(1rem, env(safe-area-inset-bottom))"
      >
        <button
          matButton
          type="button"
          [disabled]="isSubmitting()"
          (click)="close()"
          data-testid="cancel-button"
        >
          {{ 'suggestion.cancel' | transloco }}
        </button>
        <pulpe-loading-button
          [loading]="isSubmitting()"
          [disabled]="!canSend()"
          class="flex-1 sm:flex-none"
          [fullWidth]="true"
          [loadingText]="'suggestion.sending' | transloco"
          testId="send-button"
        >
          {{ 'suggestion.send' | transloco }}
        </pulpe-loading-button>
      </mat-dialog-actions>
    </form>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SuggestionDialog {
  readonly #dialogRef = inject(MatDialogRef<SuggestionDialog>);
  readonly #api = inject(SuggestionApi);
  readonly #analytics = inject(AnalyticsService);
  readonly #snackBar = inject(MatSnackBar);
  readonly #transloco = inject(TranslocoService);
  readonly #screen = inject<SuggestionDialogData>(MAT_DIALOG_DATA).screen;

  // Literal keys: the catalog parity check only sees keys written in full.
  protected readonly categoryOptions = [
    { value: 'idea', labelKey: 'suggestion.categoryIdea' },
    { value: 'problem', labelKey: 'suggestion.categoryProblem' },
    { value: 'question', labelKey: 'suggestion.categoryQuestion' },
  ] as const satisfies readonly {
    value: SuggestionCategory;
    labelKey: string;
  }[];
  protected readonly category = signal<SuggestionCategory | null>(null);
  protected readonly message = signal('');
  protected readonly isSubmitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly canSend = computed(() => this.message().trim() !== '');

  protected toggleCategory(value: SuggestionCategory): void {
    this.category.update((current) => (current === value ? null : value));
  }

  // `maxlength` counts UTF-16 units, so an emoji would use two of the 2000.
  protected onMessageInput(event: Event): void {
    const textarea = event.target as HTMLTextAreaElement;
    const overflow =
      Array.from(textarea.value).length - MAX_MESSAGE_CODE_POINTS;
    if (overflow > 0) {
      // The inserted text ends at the caret: trim it there, so the rest of the
      // message stays whole. Setting `value` sends the caret to the end.
      const caret = textarea.selectionEnd;
      const beforeCaret = Array.from(textarea.value.slice(0, caret))
        .slice(0, -overflow)
        .join('');
      textarea.value = beforeCaret + textarea.value.slice(caret);
      textarea.setSelectionRange(beforeCaret.length, beforeCaret.length);
    }
    this.message.set(textarea.value);
  }

  protected close(): void {
    this.#dialogRef.close();
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.canSend() || this.isSubmitting()) return;

    const category = this.category() ?? undefined;
    this.#dialogRef.disableClose = true;
    this.isSubmitting.set(true);
    this.errorMessage.set(null);
    try {
      await this.#api.send({
        category,
        message: this.message(),
        screen: this.#screen,
      });
    } catch (error) {
      this.errorMessage.set(this.#transloco.translate(this.#errorKey(error)));
      this.isSubmitting.set(false);
      this.#dialogRef.disableClose = false;
      return;
    }

    this.#analytics.captureEvent(
      ANALYTICS_EVENTS.SUGGESTION_SENT,
      category ? { category } : {},
    );
    this.#dialogRef.close();
    this.#snackBar.open(
      this.#transloco.translate('suggestion.sent'),
      this.#transloco.translate('common.close'),
      { duration: 6000 },
    );
  }

  #errorKey(error: unknown): string {
    if (!(error instanceof ApiError)) return 'suggestion.error';
    if (error.code === API_ERROR_CODES.SUGGESTION_DAILY_LIMIT) {
      return 'suggestion.limit';
    }
    return error.status === 429 ? 'suggestion.rateLimited' : 'suggestion.error';
  }
}
