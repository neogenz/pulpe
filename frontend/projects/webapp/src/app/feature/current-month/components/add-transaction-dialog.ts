import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import {
  MOVEMENT_EFFECT_BLOCK_ID,
  type MovementEffectMonth,
} from '@app/pattern/movement-effect/movement-effect-block';
import { BlurOnVisibilityResumeDirective } from '@ui/blur-on-visibility-resume/blur-on-visibility-resume.directive';
import { confirm } from '@ui/dialogs/confirmation-dialog';
import { DialogScrollEdges } from '@ui/dialogs/dialog-scroll-edges';
import { injectSheet } from '@ui/dialogs/responsive-sheet';
import { LoadingButton } from '@ui/loading-button/loading-button';
import {
  AddTransactionForm,
  type TransactionFormData,
} from './add-transaction-form';

export interface AddTransactionDialogData {
  /** Returns the reason of a refusal, or `null` once the write is accepted. */
  readonly persist: (
    transaction: TransactionFormData,
  ) => Promise<string | null>;
  /** The month the movement lands in, read live by the effect block. */
  readonly effectMonth: () => MovementEffectMonth | null;
}

/** Target of the `aria-labelledby` set on the bottom sheet by the constructor. */
const SHEET_TITLE_ID = 'add-transaction-sheet-title';

/** Opened by `ResponsiveSheet` with `disableClose`: every way out goes through `close()`. */
@Component({
  selector: 'pulpe-add-transaction-dialog',
  imports: [
    AddTransactionForm,
    BlurOnVisibilityResumeDirective,
    DialogScrollEdges,
    LoadingButton,
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    NgTemplateOutlet,
    TranslocoPipe,
  ],
  template: `
    @if (sheet.isBottomSheet) {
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
            <h2
              [id]="titleId"
              class="min-w-0 text-title-large text-on-surface m-0 [text-wrap:balance]"
            >
              <ng-container [ngTemplateOutlet]="title" />
            </h2>
            <ng-container [ngTemplateOutlet]="closeButton" />
          </div>
        </div>

        <ng-container [ngTemplateOutlet]="entry" />

        <!-- Pinned, because the sheet is taller than a phone and the keyboard
             opens at once: the submit button would be out of sight. -bottom-2
             cancels the container's own padding, so the form never shows under
             the buttons. -->
        <div
          class="sticky -bottom-2 flex flex-col gap-3 pt-4 pb-4 -mb-2 border-t border-outline-variant bg-surface-container-low"
        >
          <ng-container [ngTemplateOutlet]="refusalNote" />
          <div class="flex gap-3">
            <ng-container [ngTemplateOutlet]="actions" />
          </div>
        </div>
      </div>
    } @else {
      <ng-container [ngTemplateOutlet]="closeButton" />
      <h2
        mat-dialog-title
        class="text-headline-small text-on-surface pr-20! [text-wrap:balance]"
      >
        <ng-container [ngTemplateOutlet]="title" />
      </h2>
      <mat-dialog-content pulpeScrollEdges>
        <ng-container [ngTemplateOutlet]="entry" />
      </mat-dialog-content>
      <ng-container [ngTemplateOutlet]="refusalNote" />
      <mat-dialog-actions align="end">
        <ng-container [ngTemplateOutlet]="actions" />
      </mat-dialog-actions>
    }

    <ng-template #title>
      {{
        'currentMonth.addTransactionTitle'
          | transloco
            : {
                nature:
                  'transactionKindIndefinite.' + form().kind() | transloco,
              }
      }}
    </ng-template>

    <ng-template #closeButton>
      <button
        matIconButton
        [class]="sheet.isBottomSheet ? '' : 'absolute! top-3 right-3 z-10'"
        (click)="close()"
        [disabled]="isPersisting()"
        [attr.aria-label]="'currentMonth.addTransactionClose' | transloco"
      >
        <mat-icon>close</mat-icon>
      </button>
    </ng-template>

    <ng-template #entry>
      <pulpe-add-transaction-form
        [class.add-transaction-form-wide]="!sheet.isBottomSheet"
        [effectMonth]="sheet.data.effectMonth()"
        (created)="onCreated($event)"
      />
    </ng-template>

    <!-- Here and not in a toast, which would open under the sheet: the entry is
         still there, so retrying is one press away. -->
    <ng-template #refusalNote>
      @if (refusal()) {
        <p
          class="text-body-small text-error m-0 flex items-start gap-2"
          [class]="sheet.isBottomSheet ? '' : 'px-6 pb-2'"
          role="alert"
          data-testid="transaction-refusal"
        >
          <mat-icon class="mat-icon-sm shrink-0" aria-hidden="true"
            >error</mat-icon
          >
          {{ refusal() }}
        </p>
      }
    </ng-template>

    <ng-template #actions>
      <button
        matButton
        [class.flex-1]="sheet.isBottomSheet"
        (click)="close()"
        [disabled]="isPersisting()"
        data-testid="transaction-cancel-button"
      >
        {{ 'currentMonth.addTransactionCancel' | transloco }}
      </button>
      <pulpe-loading-button
        [class]="sheet.isBottomSheet ? 'flex-2' : 'min-w-40'"
        type="button"
        [fullWidth]="sheet.isBottomSheet"
        [loading]="form().isSubmitting() || isPersisting()"
        [disabled]="!form().canSubmit() || isPersisting()"
        [describedBy]="effectBlockId"
        [loadingText]="'common.loading' | transloco"
        (click)="form().submit()"
        testId="transaction-submit-button"
      >
        {{ 'currentMonth.addTransactionSubmit' | transloco }}
      </pulpe-loading-button>
    </ng-template>
  `,
  host: { class: 'block' },
})
export class AddTransactionDialog {
  protected readonly sheet = injectSheet<AddTransactionDialogData>();
  readonly #dialog = inject(MatDialog);
  readonly #transloco = inject(TranslocoService);
  protected readonly form = viewChild.required(AddTransactionForm);

  protected readonly titleId = SHEET_TITLE_ID;
  protected readonly effectBlockId = MOVEMENT_EFFECT_BLOCK_ID;
  // It holds the only copy of what was typed, so it stays open until the write
  // is accepted. The form's own `isSubmitting` ends before the request does.
  protected readonly isPersisting = signal(false);
  protected readonly refusal = signal('');

  constructor() {
    // Names the sheet after its title, which changes with the kind: Material
    // only takes a fixed `ariaLabel`. The dialog reads its own title.
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() =>
      host
        .closest('mat-bottom-sheet-container')
        ?.setAttribute('aria-labelledby', SHEET_TITLE_ID),
    );

    this.sheet
      .closeRequests()
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.close());
  }

  protected async close(): Promise<void> {
    // The write has already left: closing now would hide it, not cancel it.
    if (this.isPersisting()) return;
    if (this.form().hasInput() && !(await this.#confirmDiscard())) return;
    this.sheet.close();
  }

  protected async onCreated(tx: TransactionFormData): Promise<void> {
    this.refusal.set('');
    this.isPersisting.set(true);
    try {
      const refusal = await this.sheet.data.persist(tx);
      if (refusal) {
        this.refusal.set(refusal);
        return;
      }
      this.sheet.close();
    } finally {
      this.isPersisting.set(false);
    }
  }

  #confirmDiscard(): Promise<boolean> {
    return confirm(this.#dialog, {
      title: this.#transloco.translate(
        'currentMonth.addTransactionDiscardTitle',
      ),
      message: this.#transloco.translate(
        'currentMonth.addTransactionDiscardMessage',
      ),
      confirmText: this.#transloco.translate(
        'currentMonth.addTransactionDiscardConfirm',
      ),
      cancelText: this.#transloco.translate(
        'currentMonth.addTransactionDiscardCancel',
      ),
      confirmColor: 'warn',
    });
  }
}
