import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTableModule } from '@angular/material/table';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { debounce, FormField, form } from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';
import type { TransactionSearchResult } from 'pulpe-shared';
import { TransactionApi } from '@core/transaction/transaction-api';
import { BudgetApi } from '@core/budget/budget-api';
import { TranslocoPipe } from '@jsverse/transloco';
import { UserSettingsStore } from '@core/user-settings';
import { Logger } from '@core/logging/logger';
import { TagStore } from '@core/tag';
import { StateCard } from '@ui/state-card/state-card';
import { Amount } from '@ui/amount/amount';

@Component({
  selector: 'pulpe-search-transactions-dialog',
  imports: [
    Amount,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    MatButtonModule,
    MatTableModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    FormField,
    TranslocoPipe,
    StateCard,
  ],
  template: `
    <h2 mat-dialog-title>{{ 'budget.searchTitle' | transloco }}</h2>

    <mat-dialog-content class="flex flex-col gap-4 pt-2!">
      <div class="flex flex-col gap-4">
        <mat-form-field
          appearance="outline"
          subscriptSizing="dynamic"
          class="w-full"
        >
          <mat-label>{{ 'common.search' | transloco }}</mat-label>
          @if (searchResource.isLoading()) {
            <mat-progress-spinner
              matIconPrefix
              mode="indeterminate"
              [diameter]="20"
              class="mx-4"
            />
          } @else {
            <mat-icon matIconPrefix>search</mat-icon>
          }
          <input
            matInput
            [formField]="filterForm.query"
            [placeholder]="'budget.searchInputPlaceholder' | transloco"
            autocomplete="off"
            data-testid="search-input"
          />
          @if (filterForm.query().value()) {
            <button
              matIconButton
              matIconSuffix
              (click)="clearSearch()"
              [attr.aria-label]="'common.clear' | transloco"
              type="button"
            >
              <mat-icon>close</mat-icon>
            </button>
          }
        </mat-form-field>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'budget.filterByYear' | transloco }}</mat-label>
            <mat-select
              [formField]="filterForm.years"
              multiple
              data-testid="year-filter"
            >
              @for (year of availableYears(); track year) {
                <mat-option [value]="year">{{ year }}</mat-option>
              }
            </mat-select>
            @if (availableYearsResource.error()) {
              <mat-hint class="text-error">{{
                'budget.yearLoadError' | transloco
              }}</mat-hint>
            }
          </mat-form-field>

          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'budget.filterByTags' | transloco }}</mat-label>
            <mat-select
              [formField]="filterForm.tagIds"
              multiple
              data-testid="tag-filter"
            >
              <mat-select-trigger class="ph-no-capture amounts-visible">{{
                selectedTagNames()
              }}</mat-select-trigger>
              @for (tag of availableTags(); track tag.id) {
                <mat-option [value]="tag.id">
                  <span class="ph-no-capture amounts-visible">{{
                    tag.name
                  }}</span>
                </mat-option>
              }
            </mat-select>
            @if (tagCatalogFailed()) {
              <mat-hint class="text-error">{{
                'budget.tagLoadError' | transloco
              }}</mat-hint>
            }
          </mat-form-field>
        </div>
      </div>

      @if (searchResults().length > 0) {
        <div
          class="overflow-auto transition-opacity duration-(--pulpe-motion-fast)"
          [class.opacity-60]="searchResource.isLoading()"
        >
          <table
            mat-table
            [dataSource]="searchResults()"
            class="w-full"
            data-testid="search-results-table"
          >
            <ng-container matColumnDef="period">
              <th mat-header-cell *matHeaderCellDef>
                {{ 'budget.searchColPeriod' | transloco }}
              </th>
              <td
                mat-cell
                *matCellDef="let row"
                class="text-body-small text-on-surface-variant"
              >
                {{ row.year }} / {{ row.monthLabel }}
              </td>
            </ng-container>

            <ng-container matColumnDef="name">
              <th mat-header-cell *matHeaderCellDef>
                {{ 'budget.searchColName' | transloco }}
              </th>
              <td
                mat-cell
                *matCellDef="let row"
                class="text-body-medium ph-no-capture"
                [class.text-financial-income]="row.kind === 'income'"
                [class.text-financial-expense]="row.kind === 'expense'"
                [class.text-financial-savings]="row.kind === 'saving'"
              >
                {{ row.name }}
              </td>
            </ng-container>

            <ng-container matColumnDef="amount">
              <th mat-header-cell *matHeaderCellDef class="text-right">
                {{ 'budget.searchColAmount' | transloco }}
              </th>
              <td
                mat-cell
                *matCellDef="let row"
                class="ph-no-capture text-right text-body-medium font-bold"
                [class.text-financial-income]="row.kind === 'income'"
                [class.text-financial-expense]="row.kind === 'expense'"
                [class.text-financial-savings]="row.kind === 'saving'"
              >
                <pulpe-amount [value]="row.amount" [currency]="currency()" />
              </td>
            </ng-container>

            <tr mat-header-row *matHeaderRowDef="displayedColumns"></tr>
            <tr
              mat-row
              *matRowDef="let row; columns: displayedColumns"
              (click)="selectResult(row)"
              class="cursor-pointer hover:bg-surface-container-highest"
            ></tr>
          </table>
        </div>
      } @else if (searchResource.error()) {
        <div class="text-center py-8 text-error">
          <mat-icon class="text-5xl! w-auto! h-auto! mb-2"
            >error_outline</mat-icon
          >
          <p class="text-body-medium">{{ 'budget.searchError' | transloco }}</p>
          <p class="text-body-small">
            {{ 'budget.searchErrorRetry' | transloco }}
          </p>
        </div>
      } @else if (searchResource.isLoading()) {
        <div class="flex flex-col items-center justify-center py-8 gap-2">
          <mat-progress-spinner mode="indeterminate" [diameter]="40" />
          <span class="text-body-medium text-on-surface-variant">
            {{ 'budget.searchLoading' | transloco }}
          </span>
        </div>
      } @else if (hasSearched()) {
        <pulpe-state-card
          variant="empty"
          [compact]="true"
          [title]="'budget.searchNoResult' | transloco"
          [message]="'budget.searchTryAnother' | transloco"
        />
      } @else {
        <pulpe-state-card
          variant="empty"
          [compact]="true"
          [title]="'budget.searchPrompt' | transloco"
          [message]="'budget.searchMinChars' | transloco"
        />
      }
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button matButton mat-dialog-close>
        {{ 'common.close' | transloco }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    table {
      background: transparent;
    }

    tr.mat-mdc-row {
      transition: background-color var(--pulpe-motion-fast)
        var(--pulpe-ease-standard);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SearchTransactionsDialogComponent {
  readonly #userSettings = inject(UserSettingsStore);
  protected readonly currency = this.#userSettings.currency;
  readonly #dialogRef = inject(
    MatDialogRef<
      SearchTransactionsDialogComponent,
      TransactionSearchResult | undefined
    >,
  );
  readonly #transactionApi = inject(TransactionApi);
  readonly #budgetApi = inject(BudgetApi);
  readonly #tagStore = inject(TagStore);
  readonly #logger = inject(Logger);

  readonly #filterModel = signal({
    query: '',
    years: [] as number[],
    tagIds: [] as string[],
  });
  protected readonly filterForm = form(this.#filterModel, (path) => {
    debounce(path.query, 300);
  });

  protected readonly availableYearsResource = resource({
    loader: async () => {
      try {
        const budgets = await firstValueFrom(this.#budgetApi.getAllBudgets$());
        const years = [...new Set(budgets.map((b) => b.year))];
        return [...years].sort((a, b) => b - a);
      } catch (err) {
        this.#logger.error('Failed to load years', err);
        throw err;
      }
    },
  });

  readonly #validQuery = computed(() => {
    const query = this.filterForm.query().value().trim();
    return query.length >= 2 ? query : undefined;
  });

  protected readonly selectedYears = computed(() =>
    this.filterForm.years().value(),
  );
  protected readonly selectedTagIds = computed(() =>
    this.filterForm.tagIds().value(),
  );

  protected readonly searchResource = resource({
    params: () => ({
      q: this.#validQuery(),
      years: this.selectedYears(),
      tagIds: this.selectedTagIds(),
    }),
    loader: async ({ params }) => {
      if (!params.q && params.tagIds.length === 0) {
        return { success: true as const, data: [] };
      }
      const years = params.years.length > 0 ? params.years : undefined;
      const tagIds = params.tagIds.length > 0 ? params.tagIds : undefined;
      try {
        return await firstValueFrom(
          this.#transactionApi.search$({ q: params.q, years, tagIds }),
        );
      } catch (err) {
        this.#logger.error('Search error', err);
        throw err;
      }
    },
  });

  protected readonly availableYears = computed(() =>
    this.availableYearsResource.error()
      ? []
      : (this.availableYearsResource.value() ?? []),
  );
  protected readonly tagCatalogFailed = computed(
    () => this.#tagStore.tags.status() === 'error',
  );
  protected readonly availableTags = computed(() =>
    this.tagCatalogFailed() ? [] : (this.#tagStore.tags.value() ?? []),
  );
  protected readonly selectedTagNames = computed(() =>
    this.availableTags()
      .filter((tag) => this.selectedTagIds().includes(tag.id))
      .map((tag) => tag.name)
      .join(', '),
  );

  protected readonly searchResults = computed(() =>
    this.searchResource.error()
      ? []
      : (this.searchResource.value()?.data ?? []),
  );
  protected readonly hasSearched = computed(
    () => this.#validQuery() !== undefined || this.selectedTagIds().length > 0,
  );

  protected readonly displayedColumns = ['period', 'name', 'amount'] as const;

  protected clearSearch(): void {
    this.#filterModel.update((model) => ({ ...model, query: '' }));
  }

  protected selectResult(result: TransactionSearchResult): void {
    this.#dialogRef.close(result);
  }
}
