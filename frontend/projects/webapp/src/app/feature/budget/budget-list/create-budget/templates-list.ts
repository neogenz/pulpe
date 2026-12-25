import { Component, computed, inject, signal } from '@angular/core';
import { debounce, form, FormField } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatRadioModule } from '@angular/material/radio';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslocoPipe } from '@jsverse/transloco';
import { Toasts } from '@core/toasts/toasts';
import { UserSettingsStore } from '@core/user-settings';
import { SearchBar } from '@ui/search-bar';
import type { BudgetTemplate } from 'pulpe-shared';
import { TemplateStore } from './services/template-store';
import {
  TemplateDetailsDialog,
  type TemplateDetailsDialogData,
} from './template-details-dialog';
import { TemplateListItem } from './template-list-item';

@Component({
  selector: 'pulpe-templates-list',
  imports: [
    FormField,
    MatIconModule,
    MatButtonModule,
    MatRadioModule,
    MatProgressSpinnerModule,
    TemplateListItem,
    SearchBar,
    TranslocoPipe,
  ],
  template: `
    <!-- One tone above the dialog surface, which is container-high itself. -->
    <pulpe-search-bar
      class="mb-2 md:mb-4 [&>div]:bg-surface-container-highest"
      [placeholder]="'template.searchLabel' | transloco"
      [formField]="searchForm.query"
    />

    <!-- Templates List -->
    <div class="template-list">
      @if (store.isLoading()) {
        <div class="flex justify-center items-center h-[200px]">
          <mat-progress-spinner
            mode="indeterminate"
            [diameter]="24"
            [attr.aria-label]="'template.loadingAriaLabel' | transloco"
            role="progressbar"
            class="pulpe-loading-indicator"
          ></mat-progress-spinner>
        </div>
      } @else if (store.error()) {
        <div
          class="flex flex-col items-center justify-center h-[200px] text-error"
        >
          <mat-icon class="text-display-small mb-2">error_outline</mat-icon>
          <p class="text-label-large">
            {{ 'template.loadErrorShort' | transloco }}
          </p>
          <button matButton (click)="store.reloadTemplates()">
            {{ 'common.retry' | transloco }}
          </button>
        </div>
      } @else if (filteredTemplates().length === 0) {
        <div class="py-12 px-4 text-center text-on-surface-variant">
          <p class="text-body-medium">
            @if (searchTerm()) {
              <span class="ph-no-capture amounts-visible">{{
                'template.noResultsFor' | transloco: { term: searchTerm() }
              }}</span>
            } @else {
              {{ 'template.emptyTitle' | transloco }}
            }
          </p>
        </div>
      } @else {
        <mat-radio-group
          [value]="store.selectedTemplateId()"
          (change)="store.selectTemplate($event.value)"
          class="flex flex-col gap-2 md:gap-3"
          data-testid="template-selection-radio-group"
        >
          @for (
            templateViewModel of filteredTemplates();
            track templateViewModel.template.id
          ) {
            <pulpe-template-list-item
              [templateViewModel]="templateViewModel"
              [isSelected]="
                store.selectedTemplateId() === templateViewModel.template.id
              "
              [currency]="currency()"
              (selectTemplate)="store.selectTemplate($event)"
              (showDetails)="openDetails(templateViewModel.template)"
              [attr.data-testid]="
                'template-card-' + templateViewModel.template.id
              "
            />
          }
        </mat-radio-group>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .template-list {
      min-height: 250px;
      max-height: 350px;
      overflow-y: auto;
    }
  `,
})
export class TemplatesList {
  protected readonly store = inject(TemplateStore);
  protected readonly currency = inject(UserSettingsStore).currency;
  readonly #dialog = inject(MatDialog);
  readonly #toasts = inject(Toasts);

  protected readonly searchForm = form(signal({ query: '' }), (path) =>
    debounce(path.query, 300),
  );
  protected readonly searchTerm = computed(() =>
    this.searchForm.query().value().toLowerCase().trim(),
  );

  protected readonly filteredTemplates = computed(() => {
    const search = this.searchTerm();
    const templates = this.store.templates();
    if (!search) return templates;

    return templates.filter(
      ({ template }) =>
        template.name.toLowerCase().includes(search) ||
        template.description?.toLowerCase().includes(search),
    );
  });

  protected async openDetails(template: BudgetTemplate): Promise<void> {
    try {
      const data: TemplateDetailsDialogData = {
        template,
        templateLines: await this.store.loadTemplateLines(template.id),
      };
      this.#dialog.open(TemplateDetailsDialog, {
        data,
        width: '600px',
        maxWidth: '95vw',
        maxHeight: '85vh',
        autoFocus: 'first-tabbable',
      });
    } catch (error) {
      this.#toasts.error(error, { duration: 8000 });
    }
  }
}
