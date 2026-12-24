import { Component, computed, inject, signal } from '@angular/core';
import {
  type FieldTree,
  form,
  FormField,
  FormRoot,
  readonly,
  submit,
  validate,
} from '@angular/forms/signals';
import { MAT_DATE_FORMATS } from '@angular/material/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Toasts } from '@core/toasts/toasts';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import { getMonthYearDateFormats } from '@core/date/date-display-formats';
import { UserSettingsStore } from '@core/user-settings';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  BUDGET_MAX_YEAR,
  BUDGET_MIN_YEAR,
  type BudgetGenerateResponse,
  type BudgetPeriod,
} from 'pulpe-shared';
import { TemplateDetailsDialog } from '../create-budget/template-details-dialog';
import { type TemplateViewModel } from '../create-budget/template-view-model';
import { TemplatesList } from '../create-budget/templates-list';
import { TemplateStore } from '../create-budget/services/template-store';
import {
  defaultPlanRange,
  planBudgetCount,
  planRangeErrorKey,
} from './plan-range';

export interface PlanBudgetsDialogData {
  currentPeriod: BudgetPeriod;
}

@Component({
  selector: 'pulpe-plan-budgets-dialog',
  imports: [
    MatButtonModule,
    MatDatepickerModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
    FormField,
    FormRoot,
    TemplatesList,
    TranslocoPipe,
  ],
  providers: [
    TemplateStore,
    {
      provide: MAT_DATE_FORMATS,
      useFactory: () =>
        getMonthYearDateFormats(inject(UserSettingsStore).currency()),
    },
  ],
  template: `
    <h2 mat-dialog-title>{{ 'budget.planTitle' | transloco }}</h2>

    <mat-dialog-content>
      <form [formRoot]="planForm" class="py-4 space-y-4">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <mat-form-field appearance="outline">
            <mat-label>{{ 'budget.planFrom' | transloco }}</mat-label>
            <input
              matInput
              [formField]="planForm.startPeriod"
              [matDatepicker]="startPicker"
              [min]="minDate"
              [max]="maxDate"
            />
            <mat-datepicker-toggle matSuffix [for]="startPicker" />
            <mat-datepicker
              #startPicker
              startView="multi-year"
              (monthSelected)="
                onMonthSelected(planForm.startPeriod, $event, startPicker)
              "
            />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>{{ 'budget.planTo' | transloco }}</mat-label>
            <input
              matInput
              [formField]="planForm.endPeriod"
              [matDatepicker]="endPicker"
              [min]="minDate"
              [max]="maxDate"
              [attr.aria-describedby]="rangeErrorKey() ? 'range-error' : null"
            />
            <mat-datepicker-toggle matSuffix [for]="endPicker" />
            <mat-datepicker
              #endPicker
              startView="multi-year"
              (monthSelected)="
                onMonthSelected(planForm.endPeriod, $event, endPicker)
              "
            />
          </mat-form-field>
        </div>

        @if (rangeErrorKey(); as errorKey) {
          <p id="range-error" class="text-body-medium text-error" role="alert">
            {{ errorKey | transloco }}
          </p>
        } @else {
          <p
            class="text-body-medium text-on-surface-variant"
            aria-live="polite"
          >
            {{
              (inclusivePeriodCount() === 1
                ? 'budget.planPeriodCountOne'
                : 'budget.planPeriodCount'
              ) | transloco: { count: inclusivePeriodCount() }
            }}
          </p>
        }

        <section>
          <h3 class="text-title-medium text-primary mb-2">
            {{ 'budget.modelSelection' | transloco }}
          </h3>
          <pulpe-templates-list
            [templates]="templateViewModels()"
            [selectedTemplateId]="templateStore.selectedTemplateId()"
            [isLoading]="templateStore.isLoading()"
            [hasError]="!!templateStore.error()"
            [currency]="currency()"
            (templateSelected)="templateStore.selectTemplate($event)"
            (templateDetailsRequested)="showTemplateDetails($event)"
            (retryRequested)="templateStore.reloadTemplates()"
          />
        </section>

        <p class="text-body-medium text-on-surface-variant">
          {{ 'budget.planExistingHint' | transloco }}
        </p>

        @if (submissionError(); as message) {
          <p class="text-body-medium text-error" role="alert">{{ message }}</p>
        }
      </form>
    </mat-dialog-content>

    <mat-dialog-actions
      align="end"
      class="px-3 pb-3 md:px-6 md:pb-4 flex flex-col-reverse md:flex-row gap-2"
    >
      <button
        matButton
        mat-dialog-close
        type="button"
        [disabled]="planForm().submitting()"
        class="w-full md:w-auto min-h-[44px]"
      >
        {{ 'common.cancel' | transloco }}
      </button>
      <button
        matButton="filled"
        type="button"
        class="w-full md:w-auto min-h-[44px]"
        data-testid="plan-budgets-submit"
        [disabled]="!canSubmit()"
        (click)="submit()"
      >
        <span class="flex items-center justify-center gap-2">
          @if (planForm().submitting()) {
            <mat-progress-spinner
              mode="indeterminate"
              [diameter]="24"
              role="progressbar"
              [attr.aria-label]="'budget.planInProgress' | transloco"
              class="pulpe-loading-indicator shrink-0"
            />
          }
          {{ 'budget.planAction' | transloco }}
        </span>
      </button>
    </mat-dialog-actions>
  `,
})
export class PlanBudgetsDialog {
  readonly #data = inject<PlanBudgetsDialogData>(MAT_DIALOG_DATA);
  readonly #dialogRef =
    inject<MatDialogRef<PlanBudgetsDialog, BudgetGenerateResponse>>(
      MatDialogRef,
    );
  readonly #dialog = inject(MatDialog);
  readonly #toasts = inject(Toasts);
  readonly #apiErrorLocalizer = inject(ApiErrorLocalizer);
  readonly #userSettings = inject(UserSettingsStore);
  protected readonly templateStore = inject(TemplateStore);
  protected readonly currency = this.#userSettings.currency;
  protected readonly minDate = new Date(BUDGET_MIN_YEAR, 0, 1);
  protected readonly maxDate = new Date(BUDGET_MAX_YEAR, 11, 1);
  protected readonly submissionError = signal<string | null>(null);

  protected readonly planForm = form(
    signal(defaultPlanRange(this.#data.currentPeriod)),
    (path) => {
      readonly(path.startPeriod);
      readonly(path.endPeriod);
      // On the form, not on a date: neither of the two is the wrong one.
      validate(path, ({ value }) => {
        const message = planRangeErrorKey(value());
        return message ? { kind: 'range', message } : null;
      });
    },
  );
  protected readonly rangeErrorKey = computed(
    () => this.planForm().getError('range')?.message,
  );
  protected readonly inclusivePeriodCount = computed(() =>
    planBudgetCount(this.planForm().value()),
  );
  protected readonly canSubmit = computed(
    () =>
      this.templateStore.selectedTemplateId() !== null &&
      this.planForm().valid() &&
      !this.planForm().submitting(),
  );

  protected readonly templateViewModels = computed((): TemplateViewModel[] => {
    const totals = this.templateStore.templateTotalsMap();
    return this.templateStore.sortedTemplates().map((template) => ({
      template,
      income: totals[template.id]?.income ?? 0,
      expenses:
        (totals[template.id]?.expenses ?? 0) +
        (totals[template.id]?.savings ?? 0),
      netBalance: totals[template.id]?.netBalance ?? 0,
      loading: !totals[template.id],
    }));
  });

  protected onMonthSelected(
    period: FieldTree<Date>,
    date: Date,
    picker: { close: () => void },
  ): void {
    period().value.set(new Date(date.getFullYear(), date.getMonth(), 1));
    picker.close();
  }

  protected async showTemplateDetails(
    viewModel: TemplateViewModel,
  ): Promise<void> {
    try {
      this.#dialog.open(TemplateDetailsDialog, {
        data: {
          template: viewModel.template,
          templateLines: await this.templateStore.loadTemplateLines(
            viewModel.template.id,
          ),
        },
        width: '600px',
        maxWidth: '95vw',
        maxHeight: '85vh',
        autoFocus: 'first-tabbable',
      });
    } catch (error) {
      this.#toasts.error(error, { duration: 8000 });
    }
  }

  protected async submit(): Promise<void> {
    const templateId = this.templateStore.selectedTemplateId();
    if (!templateId) return;
    await submit(this.planForm, () => this.#generate(templateId));
  }

  async #generate(templateId: string): Promise<void> {
    const range = this.planForm().value();
    this.submissionError.set(null);
    this.#dialogRef.disableClose = true;
    try {
      const result = await this.templateStore.generateBudgets({
        templateId,
        startMonth: range.startPeriod.getMonth() + 1,
        startYear: range.startPeriod.getFullYear(),
        count: planBudgetCount(range),
      });
      this.#dialogRef.close(result);
    } catch (error) {
      this.#dialogRef.disableClose = false;
      this.submissionError.set(this.#apiErrorLocalizer.localizeApiError(error));
    }
  }
}
