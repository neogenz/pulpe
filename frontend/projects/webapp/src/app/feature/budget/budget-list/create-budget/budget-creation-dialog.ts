import { Component, computed, inject, signal } from '@angular/core';
import {
  form,
  FormField,
  FormRoot,
  maxLength,
  readonly,
  required,
  submit,
} from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import {
  MatDialog,
  MatDialogModule,
  MatDialogRef,
  MAT_DIALOG_DATA,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Toasts } from '@core/toasts/toasts';
import { MAT_DATE_FORMATS } from '@angular/material/core';
import { startOfMonth } from 'date-fns';
import { TemplatesList } from './templates-list';
import { type TemplateViewModel } from './template-view-model';
import { TemplateDetailsDialog } from './template-details-dialog';
import { TemplateStore } from './services/template-store';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  getDateDisplayFormats,
  getMonthYearDateFormats,
} from '@core/date/date-display-formats';
import { UserSettingsStore } from '@core/user-settings';

interface BudgetCreationDialogData {
  month?: number;
  year?: number;
}

const DESCRIPTION_MAX_LENGTH = 100;

@Component({
  selector: 'pulpe-create-budget-dialog',
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatDatepickerModule,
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
    <h2 mat-dialog-title>{{ 'budget.createTitle' | transloco }}</h2>

    <mat-dialog-content>
      <form [formRoot]="budgetForm" class="py-2 md:py-4 space-y-3 md:space-y-6">
        <section class="space-y-2 md:space-y-4">
          <!-- General Information Section -->
          <h3 class="text-title-medium text-primary mb-2 md:mb-4">
            {{ 'budget.generalInfo' | transloco }}
          </h3>

          <!-- Month/Year Picker -->
          <mat-form-field appearance="outline" class="w-full">
            <mat-label>{{ 'budget.monthYearLabel' | transloco }}</mat-label>
            <input
              matInput
              [matDatepicker]="monthYearPicker"
              [formField]="budgetForm.monthYear"
            />
            <mat-datepicker-toggle
              matSuffix
              [for]="monthYearPicker"
            ></mat-datepicker-toggle>
            <mat-datepicker
              #monthYearPicker
              startView="multi-year"
              (monthSelected)="onMonthSelected($event, monthYearPicker)"
            >
            </mat-datepicker>
            <mat-hint>{{
              'budget.monthYearHint'
                | transloco: { separator: monthYearHintSeparator() }
            }}</mat-hint>
          </mat-form-field>

          <!-- Description Field -->
          <mat-form-field appearance="outline" class="w-full">
            <mat-label>{{ 'budget.descriptionLabel' | transloco }}</mat-label>
            <input
              matInput
              [formField]="budgetForm.description"
              [placeholder]="'budget.descriptionPlaceholder' | transloco"
            />
            <mat-hint align="end"
              >{{ budgetForm.description().value().length }}/{{
                maxDescriptionLength
              }}</mat-hint
            >
          </mat-form-field>
        </section>
        <section>
          <!-- Model Selection Section -->
          <h3 class="text-title-medium text-primary mb-2 md:mb-4">
            {{ 'budget.modelSelection' | transloco }}
          </h3>

          <!-- Templates List Component -->
          <pulpe-templates-list
            [templates]="templateViewModels()"
            [selectedTemplateId]="templateStore.selectedTemplateId()"
            [isLoading]="templateStore.isLoading()"
            [hasError]="!!templateStore.error()"
            [currency]="currency()"
            (templateSelected)="onTemplateSelect($event)"
            (templateDetailsRequested)="showTemplateDetails($event)"
            (retryRequested)="templateStore.reloadTemplates()"
          />
        </section>
      </form>
    </mat-dialog-content>

    <mat-dialog-actions
      align="end"
      class="px-3 pb-3 md:px-6 md:pb-4 flex flex-col-reverse md:flex-row gap-2 md:gap-0"
    >
      <button
        matButton
        mat-dialog-close
        class="w-full md:w-auto md:mr-2 min-h-[44px]"
      >
        {{ 'common.cancel' | transloco }}
      </button>
      <button
        matButton="filled"
        [disabled]="
          budgetForm().invalid() ||
          !templateStore.selectedTemplate() ||
          budgetForm().submitting()
        "
        (click)="onCreateBudget()"
        class="w-full md:w-auto min-h-[44px]"
        data-testid="create-budget-button"
      >
        @if (budgetForm().submitting()) {
          <mat-progress-spinner
            mode="indeterminate"
            [diameter]="24"
            [attr.aria-label]="'budget.creationInProgress' | transloco"
            role="progressbar"
            class="pulpe-loading-indicator mr-2 shrink-0"
          ></mat-progress-spinner>
          <span aria-live="polite">{{ 'budget.creating' | transloco }}</span>
        } @else {
          {{ 'budget.createButton' | transloco }}
        }
      </button>
    </mat-dialog-actions>
  `,
})
export class CreateBudgetDialogComponent {
  readonly #dialogRef = inject(MatDialogRef<CreateBudgetDialogComponent>);
  readonly #dialog = inject(MatDialog);
  readonly #toasts = inject(Toasts);
  readonly #transloco = inject(TranslocoService);
  readonly #userSettingsStore = inject(UserSettingsStore);
  protected readonly templateStore = inject(TemplateStore);
  protected readonly currency = this.#userSettingsStore.currency;
  protected readonly monthYearHintSeparator = computed(
    () => getDateDisplayFormats(this.currency()).separator,
  );
  readonly #data = inject<BudgetCreationDialogData | null>(MAT_DIALOG_DATA, {
    optional: true,
  });

  protected readonly maxDescriptionLength = DESCRIPTION_MAX_LENGTH;

  // Computed template view models for UI
  readonly templateViewModels = computed((): TemplateViewModel[] => {
    const templates = this.templateStore.templates();
    const totalsMap = this.templateStore.templateTotalsMap();

    // Transform templates to view models
    const viewModels = templates.map((template): TemplateViewModel => {
      const totals = totalsMap[template.id];
      return {
        template,
        income: totals?.income || 0,
        expenses: (totals?.expenses || 0) + (totals?.savings || 0), // Combine for display as per SPECS
        netBalance: totals?.netBalance || 0,
        loading: !totals,
      };
    });

    // Sort to put default template first
    return viewModels.toSorted((a, b) => {
      if (a.template.isDefault && !b.template.isDefault) return -1;
      if (!a.template.isDefault && b.template.isDefault) return 1;
      return 0;
    });
  });

  readonly budgetForm = form(
    signal({ monthYear: this.#getInitialDate(), description: '' }),
    (path) => {
      required(path.monthYear);
      readonly(path.monthYear);
      maxLength(path.description, DESCRIPTION_MAX_LENGTH);
    },
  );

  #getInitialDate(): Date {
    // Si month et year sont fournis dans data, les utiliser
    if (this.#data?.month && this.#data?.year) {
      return startOfMonth(new Date(this.#data.year, this.#data.month - 1, 1));
    }

    // Sinon utilise la date actuelle
    return startOfMonth(new Date());
  }

  onMonthSelected(
    normalizedMonthAndYear: Date,
    datePicker: { close: () => void },
  ): void {
    this.budgetForm.monthYear().value.set(startOfMonth(normalizedMonthAndYear));
    datePicker.close();
  }

  onTemplateSelect(templateId: string): void {
    this.templateStore.selectTemplate(templateId);
  }

  async showTemplateDetails(
    templateViewModel: TemplateViewModel,
  ): Promise<void> {
    const template = templateViewModel.template;
    const templateLines = await this.templateStore.loadTemplateLines(
      template.id,
    );

    this.#dialog.open(TemplateDetailsDialog, {
      data: {
        template,
        templateLines,
      },
      width: '600px',
      maxWidth: '95vw',
      maxHeight: '85vh',
      autoFocus: 'first-tabbable',
    });
  }

  async onCreateBudget(): Promise<void> {
    const templateId = this.templateStore.selectedTemplateId();
    if (!templateId) return;
    await submit(this.budgetForm, () => this.#createBudget(templateId));
  }

  async #createBudget(templateId: string): Promise<void> {
    const { monthYear, description } = this.budgetForm().value();
    try {
      await this.templateStore.createBudget({
        month: monthYear.getMonth() + 1,
        year: monthYear.getFullYear(),
        description: description.trim(),
        templateId,
      });
    } catch (error) {
      this.#toasts.error(error, { duration: 8000 });
      return;
    }
    this.#dialogRef.close({ success: true, data: { monthYear } });

    this.#toasts.show(this.#transloco.translate('budget.created'), {
      panelClass: ['!bg-primary', '!text-on-primary'],
    });
  }
}
