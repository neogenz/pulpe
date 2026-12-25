import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';

import { Router } from '@angular/router';
import { A11yModule } from '@angular/cdk/a11y';
import { TranslocoService, TranslocoPipe } from '@jsverse/transloco';
import type { TemplateUsageResponse } from 'pulpe-shared';

type BudgetUsage = TemplateUsageResponse['data']['budgets'][number];

export interface TemplateUsageDialogData {
  templateName: string;
  budgets: readonly BudgetUsage[];
}

@Component({
  selector: 'pulpe-template-usage-dialog',

  imports: [
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatCardModule,
    A11yModule,
    TranslocoPipe,
  ],
  template: `
    <h2 mat-dialog-title class="text-headline-small">
      {{ 'template.cannotDelete' | transloco }}
    </h2>

    <mat-dialog-content>
      <div class="flex flex-col gap-4">
        <p
          class="ph-no-capture amounts-visible text-body-large text-on-surface"
        >
          {{
            'template.usedInBudgets'
              | transloco
                : { name: data.templateName, count: data.budgets.length }
          }}
        </p>

        @if (data.budgets.length > 0) {
          <div class="mt-4 space-y-3">
            <p class="text-label-large text-on-surface-variant">
              {{ 'template.affectedBudgets' | transloco }}
            </p>
            <div class="grid gap-3">
              @for (budget of data.budgets; track budget.id) {
                <mat-card
                  appearance="outlined"
                  class="cursor-pointer transition-colors hover:bg-surface-container-highest focus-visible:outline-primary"
                  (click)="navigateToBudget(budget)"
                  role="button"
                  tabindex="0"
                  (keydown.enter)="navigateToBudget(budget)"
                  (keydown.space)="navigateToBudget(budget)"
                >
                  <mat-card-content class="!p-4">
                    <div class="flex items-center gap-3">
                      <div
                        class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--mat-sys-corner-full)] bg-primary-container"
                      >
                        <mat-icon class="text-on-primary-container">
                          calendar_today
                        </mat-icon>
                      </div>
                      <div class="flex-1">
                        <div class="text-title-medium text-on-surface">
                          {{ getMonthName(budget.month) }} {{ budget.year }}
                        </div>
                        @if (budget.description) {
                          <div
                            class="ph-no-capture amounts-visible text-body-small text-on-surface-variant"
                          >
                            {{ budget.description }}
                          </div>
                        }
                      </div>
                      <mat-icon class="shrink-0 text-on-surface-variant">
                        chevron_right
                      </mat-icon>
                    </div>
                  </mat-card-content>
                </mat-card>
              }
            </div>
          </div>
        }

        <div
          class="mt-4 rounded-[var(--mat-sys-corner-medium)] bg-tertiary-container p-4 text-on-tertiary-container"
        >
          <div class="flex gap-2">
            <mat-icon class="shrink-0 text-xl" aria-hidden="true"
              >info</mat-icon
            >
            <p class="text-body-medium">
              {{ 'template.deleteHint' | transloco }}
            </p>
          </div>
        </div>
      </div>
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button matButton="filled" (click)="close()" cdkFocusInitial>
        {{ 'template.understood' | transloco }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      mat-dialog-content {
        max-width: 600px;
        width: 100%;
        @media (max-width: 640px) {
          min-width: unset;
        }
        @media (min-width: 641px) {
          min-width: 400px;
        }
      }
    `,
  ],
})
export class TemplateUsageDialog {
  readonly #dialogRef = inject(MatDialogRef<TemplateUsageDialog>);
  readonly #router = inject(Router);
  readonly #transloco = inject(TranslocoService);
  readonly data = inject<TemplateUsageDialogData>(MAT_DIALOG_DATA);

  close(): void {
    this.#dialogRef.close();
  }

  navigateToBudget(budget: BudgetUsage): void {
    this.close();
    this.#router.navigate(['/budgets', budget.id]);
  }

  getMonthName(month: number): string {
    const date = new Date(2000, month - 1, 1);
    return new Intl.DateTimeFormat(this.#transloco.getActiveLang(), {
      month: 'long',
    }).format(date);
  }
}
