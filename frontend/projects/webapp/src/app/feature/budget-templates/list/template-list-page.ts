import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslocoPipe } from '@jsverse/transloco';
import { BudgetTemplatesStore } from '../services/budget-templates-store';
import { TemplateCard } from '../components/template-card';
import { ListSettleDirective } from '@ui/list-settle';
import { BaseLoading } from '@ui/loading';
import { StateCard } from '@ui/state-card/state-card';
import { TemplatesError } from '../components/templates-error';
import { TEMPLATE_LIST_KEY } from '@core/budget-template/template-list-resource';
import { MoneyCache } from '@core/cache/money-cache';
import { trackLoading } from '@core/loading/loading-indicator';

@Component({
  selector: 'pulpe-template-list-page',

  imports: [
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    TranslocoPipe,
    TemplateCard,
    ListSettleDirective,
    StateCard,
    BaseLoading,
    TemplatesError,
  ],
  template: `
    <div
      class="flex flex-col gap-4 h-full min-w-0"
      data-testid="budget-templates-page"
    >
      <header class="pulpe-page-header" data-testid="page-header">
        <div class="min-w-0">
          <h1
            class="page-title truncate min-w-0 flex-shrink"
            data-testid="page-title"
          >
            {{ 'pageTitle.budgetTemplatesList' | transloco }}
          </h1>
          @if (store.templateCount() > 0) {
            <p
              class="text-body-medium text-on-surface-variant mt-1"
              data-testid="template-counter"
            >
              {{
                'template.counter'
                  | transloco
                    : { count: store.templateCount(), max: store.MAX_TEMPLATES }
              }}
            </p>
          }
        </div>
        <div class="flex gap-2 items-center shrink-0 ml-auto">
          <button
            matIconButton
            (click)="store.refreshData()"
            [disabled]="store.budgetTemplates.isLoading()"
            [matTooltip]="'template.refresh' | transloco"
            [attr.aria-label]="'template.refresh' | transloco"
            data-testid="refresh-button"
          >
            <mat-icon>refresh</mat-icon>
          </button>
          <button
            matButton="filled"
            class="shrink-0"
            routerLink="create"
            [disabled]="store.isTemplateLimitReached()"
            [matTooltip]="
              store.isTemplateLimitReached()
                ? ('template.limitReached'
                  | transloco: { max: store.MAX_TEMPLATES })
                : ('template.createTitle' | transloco)
            "
            data-testid="create-template-button"
            data-tour="create-template"
          >
            <mat-icon class="md:inline hidden">add_circle</mat-icon>
            <span class="md:hidden">{{ 'common.add' | transloco }}</span>
            <span class="hidden md:inline">{{
              'template.addTemplate' | transloco
            }}</span>
          </button>
        </div>
      </header>

      @if (store.budgetTemplates.isInitialLoading()) {
        <pulpe-base-loading
          [message]="'template.loadingList' | transloco"
          size="large"
          testId="templates-loading"
        />
      } @else if (store.budgetTemplates.error()) {
        <pulpe-templates-error
          [error]="store.budgetTemplates.error()"
          (reload)="store.refreshData()"
          data-testid="templates-error"
        />
      } @else {
        <div
          pulpeListSettle
          data-testid="templates-list"
          data-tour="templates-list"
        >
          @if (store.templateCount() === 0) {
            <pulpe-state-card
              testId="empty-state"
              variant="empty"
              [title]="'template.emptyTitle' | transloco"
              [message]="'template.emptyMessage' | transloco"
            />
          } @else {
            <div
              class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
              data-testid="templates-grid"
            >
              @for (
                template of store.budgetTemplates.value();
                track template.id
              ) {
                <pulpe-template-card
                  [template]="template"
                  animate.enter="pulpe-item-enter"
                  animate.leave="pulpe-item-leave"
                  data-testid="template-card"
                />
              }
            </div>
          }
        </div>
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
})
export default class TemplateListPage {
  protected readonly store = inject(BudgetTemplatesStore);

  constructor() {
    inject(MoneyCache).opened(TEMPLATE_LIST_KEY);
    const { isLoading, isInitialLoading } = this.store.budgetTemplates;
    trackLoading(() => isLoading() && !isInitialLoading());
  }
}
