import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Toasts } from '@core/toasts/toasts';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoService } from '@jsverse/transloco';
import { type BudgetTemplateCreate } from 'pulpe-shared';
import { BudgetTemplatesStore } from '../services/budget-templates-store';
import { CreateTemplateForm } from './components/create-template-form';
import { isApiError } from '@core/api/api-error';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import { Logger } from '@core/logging/logger';
import { ROUTES } from '@core/routing';

@Component({
  selector: 'pulpe-create-template-page',

  imports: [MatButtonModule, MatIconModule, CreateTemplateForm],
  template: `
    <div class="flex flex-col gap-4 h-full" data-testid="create-template-page">
      <header class="flex items-center gap-4" data-testid="page-header">
        <button
          matIconButton
          (click)="navigateBack()"
          [attr.aria-label]="backLabel"
          data-testid="back-button"
        >
          <mat-icon>arrow_back</mat-icon>
        </button>
        <h1 class="page-title" data-testid="page-title">
          {{ pageTitle }}
        </h1>
      </header>

      <div class="max-w-2xl">
        <pulpe-create-template-form
          [isCreating]="isCreatingTemplate()"
          [templateCount]="store.templateCount()"
          [maxTemplates]="store.MAX_TEMPLATES"
          [existingTemplateNames]="existingTemplateNames()"
          [defaultTemplateName]="store.defaultBudgetTemplate()?.name ?? null"
          (addTemplate)="onAddTemplate($event)"
          (cancelForm)="navigateBack()"
          data-testid="add-template-form"
        />
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      height: 100%;
    }
  `,
})
export default class CreateTemplatePage {
  readonly #router = inject(Router);
  protected readonly store = inject(BudgetTemplatesStore);
  readonly #toasts = inject(Toasts);
  readonly #logger = inject(Logger);
  readonly #apiErrorLocalizer = inject(ApiErrorLocalizer);
  readonly #transloco = inject(TranslocoService);

  protected readonly backLabel =
    this.#transloco.translate('template.backLabel');
  protected readonly pageTitle = this.#transloco.translate('template.newTitle');

  readonly isCreatingTemplate = signal(false);

  readonly existingTemplateNames = computed(
    () => this.store.budgetTemplates.value()?.map(({ name }) => name) ?? [],
  );

  async onAddTemplate(template: BudgetTemplateCreate) {
    this.isCreatingTemplate.set(true);

    try {
      const response = await this.store.addTemplate(template);

      // Show success message
      this.#toasts.show(this.#transloco.translate('template.createSuccess'), {
        duration: 3000,
      });

      // Navigate to the details page of the newly created template
      // Note: We keep isCreating=true during navigation to prevent UI flicker.
      // The component will be destroyed when navigation completes.
      await this.#router.navigate([
        '/',
        ROUTES.BUDGET_TEMPLATES,
        'details',
        response.template.id,
      ]);
    } catch (error) {
      // Only reset isCreating on error (user stays on page to retry)
      this.isCreatingTemplate.set(false);
      this.#handleError(error);
    }
  }

  navigateBack() {
    this.#router.navigate(['/', ROUTES.BUDGET_TEMPLATES]);
  }

  #handleError(error: unknown): void {
    this.#logger.error('Erreur lors de la création du template:', error);

    this.#toasts.error(
      isApiError(error)
        ? this.#apiErrorLocalizer.localizeApiError(error)
        : this.#transloco.translate('template.createGenericError'),
    );
  }
}
