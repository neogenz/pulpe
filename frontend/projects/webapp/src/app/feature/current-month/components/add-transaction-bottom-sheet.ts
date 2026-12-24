import {
  afterNextRender,
  Component,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  MAT_BOTTOM_SHEET_DATA,
  MatBottomSheetRef,
} from '@angular/material/bottom-sheet';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import { filter, merge } from 'rxjs';

import { BlurOnVisibilityResumeDirective } from '@ui/blur-on-visibility-resume/blur-on-visibility-resume.directive';
import { MOVEMENT_EFFECT_BLOCK_ID } from '@app/pattern/movement-effect/movement-effect-block';
import { LoadingButton } from '@ui/loading-button/loading-button';
import {
  AddTransactionForm,
  type TransactionFormData,
} from './add-transaction-form';
import type { AddTransactionShellData } from './add-transaction-shell-data';

/** Target of the `aria-labelledby` set on the container by the constructor. */
const SHEET_TITLE_ID = 'add-transaction-sheet-title';

@Component({
  selector: 'pulpe-add-transaction-bottom-sheet',
  imports: [
    MatButtonModule,
    MatIconModule,
    TranslocoPipe,
    AddTransactionForm,
    BlurOnVisibilityResumeDirective,
    LoadingButton,
  ],
  template: `
    <div class="flex flex-col gap-4 pb-6" pulpeBlurOnVisibilityResume>
      <!-- Stays in reach while the form scrolls. -2 and pt-2 cancel the
           container's own padding, so nothing shows above it. -->
      <div
        class="sticky -top-2 z-10 -mt-2 flex flex-col gap-4 bg-surface-container-low pt-2"
      >
        <div
          class="w-9 h-1 bg-outline-variant rounded-sm mx-auto mt-3 mb-2"
        ></div>

        <div class="flex justify-between items-center gap-4">
          <div class="min-w-0">
            <h2
              [id]="titleId"
              class="text-title-large text-on-surface m-0 [text-wrap:balance]"
            >
              {{
                'currentMonth.addTransactionTitle'
                  | transloco
                    : {
                        nature:
                          'transactionKindIndefinite.' + form.kind()
                          | transloco,
                      }
              }}
            </h2>
          </div>
          <button
            matIconButton
            (click)="close()"
            [disabled]="isPersisting()"
            [attr.aria-label]="'currentMonth.addTransactionClose' | transloco"
          >
            <mat-icon>close</mat-icon>
          </button>
        </div>
      </div>

      <pulpe-add-transaction-form
        #form
        [effectMonth]="effectMonth()"
        (created)="onCreated($event)"
      />

      <!-- Pinned, because the sheet is taller than a phone and the keyboard
           opens at once: the submit button would be out of sight. -bottom-2
           cancels the container's own padding, so the form never shows under
           the buttons. -->
      <div
        class="sticky -bottom-2 flex flex-col gap-3 pt-4 pb-4 -mb-2 border-t border-outline-variant bg-surface-container-low"
      >
        <!-- Here and not in a toast, which would open under the sheet. -->
        @if (refusal()) {
          <p
            class="text-body-small text-error m-0 flex items-start gap-2"
            role="alert"
            data-testid="transaction-refusal"
          >
            <mat-icon class="mat-icon-sm shrink-0" aria-hidden="true"
              >error</mat-icon
            >
            {{ refusal() }}
          </p>
        }
        <div class="flex gap-3">
          <button
            matButton
            (click)="close()"
            [disabled]="isPersisting()"
            class="flex-1"
            data-testid="transaction-cancel-button"
          >
            {{ 'currentMonth.addTransactionCancel' | transloco }}
          </button>
          <pulpe-loading-button
            class="flex-2"
            type="button"
            [loading]="form.isSubmitting() || isPersisting()"
            [disabled]="!form.canSubmit() || isPersisting()"
            [describedBy]="effectBlockId"
            [loadingText]="'common.loading' | transloco"
            (click)="form.submit()"
            testId="transaction-submit-button"
          >
            {{ 'currentMonth.addTransactionSubmit' | transloco }}
          </pulpe-loading-button>
        </div>
      </div>
    </div>
  `,
  host: { class: 'block' },
})
export class AddTransactionBottomSheet {
  readonly #bottomSheetRef = inject(
    MatBottomSheetRef<AddTransactionBottomSheet, TransactionFormData>,
  );
  readonly #data = inject<AddTransactionShellData>(MAT_BOTTOM_SHEET_DATA);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly formRef = viewChild.required(AddTransactionForm);

  protected readonly titleId = SHEET_TITLE_ID;

  protected readonly effectBlockId = MOVEMENT_EFFECT_BLOCK_ID;
  protected readonly effectMonth = () => this.#data.effectMonth();
  // It holds the only copy of what was typed, so it stays open until the write
  // is accepted. The form's own `isSubmitting` ends before the request does.
  protected readonly isPersisting = signal(false);
  protected readonly refusal = signal('');

  constructor() {
    // Names the sheet after its title, which changes with the kind: Material
    // only takes a fixed `ariaLabel`.
    afterNextRender(() => {
      this.#host.nativeElement
        .closest('mat-bottom-sheet-container')
        ?.setAttribute('aria-labelledby', SHEET_TITLE_ID);
    });

    // On a phone, tapping the background is the reflex to go back to the page,
    // so it must not drop what was typed without asking.
    merge(
      this.#bottomSheetRef.backdropClick(),
      this.#bottomSheetRef
        .keydownEvents()
        .pipe(filter((event) => event.key === 'Escape')),
    )
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.close());
  }

  protected async close(): Promise<void> {
    // The write has already left: closing now would hide it, not cancel it.
    // Every way out passes here.
    if (this.isPersisting()) return;
    if (this.formRef().hasInput() && !(await this.#data.confirmDiscard()))
      return;
    this.#bottomSheetRef.dismiss();
  }

  protected async onCreated(tx: TransactionFormData): Promise<void> {
    this.refusal.set('');
    this.isPersisting.set(true);
    try {
      const refusal = await this.#data.persist(tx);
      if (refusal) {
        this.refusal.set(refusal);
        return;
      }
      this.#bottomSheetRef.dismiss(tx);
    } finally {
      this.isPersisting.set(false);
    }
  }
}
