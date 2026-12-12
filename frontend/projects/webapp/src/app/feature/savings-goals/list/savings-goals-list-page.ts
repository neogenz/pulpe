import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { TitleDisplay } from '@core/routing';
import { isApiError } from '@core/api/api-error';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import { BaseLoading } from '@ui/loading';
import { StateCard } from '@ui/state-card/state-card';
import { SavingsGoalStore } from '../services/savings-goals-store';
import { SavingsGoalsDialogService } from '../services/savings-goals-dialog.service';
import { SavingsGoalCard } from '../components/savings-goal-card';
import { ListSettleDirective } from '@ui/list-settle';

@Component({
  selector: 'pulpe-savings-goals-list-page',
  imports: [
    MatButtonModule,
    MatIconModule,
    TranslocoPipe,
    BaseLoading,
    StateCard,
    SavingsGoalCard,
    ListSettleDirective,
  ],
  template: `
    <div
      class="flex flex-col gap-4 h-full min-w-0"
      data-testid="savings-goals-page"
    >
      <header class="pulpe-page-header" data-testid="page-header">
        <div class="min-w-0">
          <h1
            class="page-title truncate min-w-0 flex-shrink"
            data-testid="page-title"
          >
            {{ title.currentTitle() }}
          </h1>
        </div>
        <div class="flex gap-2 items-center shrink-0 ml-auto">
          <button
            matButton="filled"
            class="shrink-0"
            (click)="onCreate()"
            data-testid="create-savings-goal-button"
            data-tour="create-goal"
          >
            <mat-icon>add_circle</mat-icon>
            {{ 'savingsGoals.addGoal' | transloco }}
          </button>
        </div>
      </header>

      @switch (store.savingsGoals.status()) {
        @case ('loading') {
          <pulpe-base-loading
            [message]="'common.loading' | transloco"
            size="large"
            testId="savings-goals-loading"
          />
        }
        @case ('error') {
          <pulpe-state-card
            variant="error"
            [title]="'common.error' | transloco"
            [message]="'savingsGoals.loadError' | transloco"
            [actionLabel]="'common.retry' | transloco"
            (action)="store.refresh()"
            testId="savings-goals-error"
          />
        }
        @default {
          @if (store.isEmpty()) {
            <pulpe-state-card
              variant="empty"
              [title]="'savingsGoals.emptyTitle' | transloco"
              [message]="'savingsGoals.emptyMessage' | transloco"
              [actionLabel]="'savingsGoals.addGoal' | transloco"
              (action)="onCreate()"
              testId="savings-goals-empty"
              data-tour="savings-goals-list"
            />
          } @else {
            <div
              pulpeListSettle
              class="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3"
              data-testid="savings-goals-list"
              data-tour="savings-goals-list"
            >
              @for (goal of store.goals(); track goal.id) {
                <pulpe-savings-goal-card
                  [goal]="goal"
                  animate.enter="pulpe-item-enter"
                  animate.leave="pulpe-item-leave"
                />
              }
            </div>
          }
        }
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      height: 100%;
      position: relative;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SavingsGoalsListPage {
  protected readonly store = inject(SavingsGoalStore);
  protected readonly title = inject(TitleDisplay);
  readonly #dialogs = inject(SavingsGoalsDialogService);
  readonly #snackBar = inject(MatSnackBar);
  readonly #transloco = inject(TranslocoService);
  readonly #errorLocalizer = inject(ApiErrorLocalizer);

  constructor() {
    this.store.refresh();
  }

  protected async onCreate(): Promise<void> {
    const result = await this.#dialogs.openCreate();
    if (!result) return;
    try {
      await this.store.addGoal(result);
    } catch (error) {
      this.#showError(error);
    }
  }

  #showError(error: unknown): void {
    const message = isApiError(error)
      ? this.#errorLocalizer.localizeApiError(error)
      : this.#transloco.translate('common.error');
    this.#snackBar.open(message, this.#transloco.translate('common.close'), {
      panelClass: ['bg-error-container', 'text-on-error-container'],
    });
  }
}
