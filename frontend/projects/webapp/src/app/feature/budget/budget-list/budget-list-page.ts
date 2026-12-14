import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  signal,
  afterNextRender,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, type MatDialogConfig } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router, Scroll } from '@angular/router';
import { ExcelExportService } from '@core/budget/excel-export.service';
import { formatLocalDate } from '@core/date/format-local-date';
import { FileDownloadService } from '@core/file-download';
import { ROUTES, TitleDisplay } from '@core/routing';
import {
  type CalendarMonth,
  type MonthTileLabels,
  YearCalendar,
} from '@ui/calendar';
import { BaseLoading } from '@ui/loading';
import { filter, firstValueFrom, map, shareReplay, take } from 'rxjs';
import { MonthsError } from './ui/budget-error';
import { BudgetListStore } from './budget-list-store';
import { CreateBudgetDialogComponent } from './create-budget/budget-creation-dialog';
import {
  PlanBudgetsDialog,
  type PlanBudgetsDialogData,
} from './plan-budgets/plan-budgets-dialog';
import SearchTransactionsDialogComponent from './search-transactions-dialog/search-transactions-dialog';
import { Logger } from '@core/logging/logger';
import {
  type BudgetExportResponse,
  type BudgetGenerateResponse,
  type TransactionSearchResult,
} from 'pulpe-shared';
import { LoadingIndicator } from '@core/loading/loading-indicator';
import { TranslocoService, TranslocoPipe } from '@jsverse/transloco';
import { CURRENCY_CONFIG } from '@core/currency';
import { UserSettingsStore } from '@core/user-settings';

@Component({
  selector: 'pulpe-budget-list',
  imports: [
    MatIconModule,
    MatButtonModule,
    MatMenuModule,
    MatTooltipModule,
    BaseLoading,
    MonthsError,
    MatTabsModule,
    YearCalendar,
    TranslocoPipe,
  ],
  template: `
    <div class="flex flex-col 2xl:h-full gap-4 2xl:min-h-0 min-w-0">
      <header class="pulpe-page-header" data-testid="page-header">
        <h1 class="page-title truncate min-w-0 shrink" data-testid="page-title">
          {{ titleDisplay.currentTitle() }}
        </h1>
        <div class="flex gap-2 items-center shrink-0 ml-auto">
          <button
            matIconButton
            class="md:hidden!"
            [matMenuTriggerFor]="exportMenu"
            [attr.aria-label]="'budget.exportMenuAriaLabel' | transloco"
            data-testid="export-menu-btn"
          >
            <mat-icon>more_vert</mat-icon>
          </button>
          <mat-menu #exportMenu="matMenu">
            <button
              mat-menu-item
              (click)="onExportBudgets()"
              [disabled]="isExporting()"
            >
              <mat-icon>download</mat-icon>
              <span>{{ 'budget.exportJsonTooltip' | transloco }}</span>
            </button>
            <button
              mat-menu-item
              (click)="onExportBudgetsAsExcel()"
              [disabled]="isExportingExcel()"
            >
              <mat-icon>table_view</mat-icon>
              <span>{{ 'budget.exportExcelTooltip' | transloco }}</span>
            </button>
          </mat-menu>
          <button
            matIconButton
            class="max-md:hidden!"
            (click)="onExportBudgets()"
            [disabled]="isExporting()"
            [matTooltip]="'budget.exportJsonTooltip' | transloco"
            [attr.aria-label]="'budget.exportJsonAriaLabel' | transloco"
            data-testid="export-budgets-btn"
          >
            @if (isExporting()) {
              <mat-icon>hourglass_empty</mat-icon>
            } @else {
              <mat-icon>download</mat-icon>
            }
          </button>
          <button
            matIconButton
            class="max-md:hidden!"
            (click)="onExportBudgetsAsExcel()"
            [disabled]="isExportingExcel()"
            [matTooltip]="'budget.exportExcelTooltip' | transloco"
            [attr.aria-label]="'budget.exportExcelAriaLabel' | transloco"
            data-testid="export-budgets-excel-btn"
          >
            @if (isExportingExcel()) {
              <mat-icon>hourglass_empty</mat-icon>
            } @else {
              <mat-icon>table_view</mat-icon>
            }
          </button>
          <button
            matIconButton
            (click)="openSearchDialog()"
            [matTooltip]="'budget.searchTooltip' | transloco"
            [attr.aria-label]="'budget.searchAriaLabel' | transloco"
            data-testid="search-transactions-btn"
          >
            <mat-icon>search</mat-icon>
          </button>
          <button
            matButton="tonal"
            (click)="openPlanBudgetsDialog()"
            [disabled]="state.budgets.isInitialLoading()"
            [matTooltip]="'budget.planAction' | transloco"
            [attr.aria-label]="'budget.planAction' | transloco"
            class="min-h-[44px]"
            data-testid="plan-budgets-btn"
          >
            <mat-icon>calendar_month</mat-icon>
            <span class="hidden xl:inline">{{
              'budget.planAction' | transloco
            }}</span>
          </button>
          <button
            matButton="filled"
            (click)="openCreateBudgetDialog()"
            [disabled]="state.budgets.isInitialLoading()"
            data-testid="create-budget-btn"
            data-tour="create-budget"
          >
            <mat-icon class="md:inline hidden">add_circle</mat-icon>
            <span class="md:hidden">{{ 'budget.addShort' | transloco }}</span>
            <span class="hidden md:inline">{{
              'budget.addBudget' | transloco
            }}</span>
          </button>
        </div>
      </header>

      @if (state.budgets.isInitialLoading()) {
        <pulpe-base-loading
          [message]="'budget.loadingBudgets' | transloco"
          size="large"
          testId="months-loading"
        />
      } @else if (state.budgets.error()) {
        <pulpe-months-error (reload)="state.refreshData()" />
      } @else {
        <mat-tab-group
          mat-stretch-tabs="false"
          mat-align-tabs="start"
          fitInkBarToContent
          [selectedIndex]="state.selectedYearIndex()"
          (selectedIndexChange)="onTabChange($event)"
          data-tour="year-tabs"
        >
          @for (
            budgetsOfYear of state.calendarYears();
            track budgetsOfYear.year
          ) {
            <mat-tab [label]="budgetsOfYear.year.toString()">
              <pulpe-year-calendar
                [calendarYear]="budgetsOfYear"
                [labels]="monthTileLabels"
                [currency]="currency()"
                [locale]="currencyLocale()"
                [currentDate]="state.currentDate()"
                (monthClick)="navigateToDetails($event)"
                (createMonth)="onCreateMonth($event)"
              />
            </mat-tab>
          }
        </mat-tab-group>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class BudgetListPage {
  protected readonly state = inject(BudgetListStore);
  protected readonly titleDisplay = inject(TitleDisplay);
  readonly #dialog = inject(MatDialog);
  readonly #router = inject(Router);
  readonly #breakpointObserver = inject(BreakpointObserver);
  readonly #snackBar = inject(MatSnackBar);
  readonly #logger = inject(Logger);
  readonly #loadingIndicator = inject(LoadingIndicator);
  readonly #destroyRef = inject(DestroyRef);
  readonly #excelExportService = inject(ExcelExportService);
  readonly #fileDownload = inject(FileDownloadService);
  readonly #transloco = inject(TranslocoService);
  readonly #userSettingsStore = inject(UserSettingsStore);
  readonly #injector = inject(Injector);

  protected readonly currency = this.#userSettingsStore.currency;
  protected readonly currencyLocale = computed(
    () => CURRENCY_CONFIG[this.currency()].numberLocale,
  );

  // FR-only app. Translated once at component init; rebuild this if/when a
  // language switcher lands (use `transloco.langChanges$ \| toSignal()`).
  protected readonly monthTileLabels: MonthTileLabels = {
    current: this.#transloco.translate('monthTile.current'),
    available: this.#transloco.translate('monthTile.available'),
    deficit: this.#transloco.translate('monthTile.deficit'),
    create: this.#transloco.translate('monthTile.create'),
    availableSuffixAriaLabel: this.#transloco.translate(
      'monthTile.availableSuffixAriaLabel',
    ),
    createBudgetAriaLabel: this.#transloco.translate(
      'monthTile.createBudgetAriaLabel',
    ),
  };
  protected readonly isExporting = signal(false);
  protected readonly isExportingExcel = signal(false);

  constructor() {
    this.state.refreshData();

    effect(() => {
      const status = this.state.budgets.status();
      this.#loadingIndicator.setLoading(status === 'reloading');
    });

    this.#destroyRef.onDestroy(() => {
      this.#loadingIndicator.setLoading(false);
    });

    // On a phone December sits far down the column. The router resets the scroll
    // after navigation, so we only scroll once it has, and not when it restores a position.
    let hasScrolledToCurrentMonth = false;
    effect(() => {
      if (
        hasScrolledToCurrentMonth ||
        !this.#isHandset() ||
        !this.#routerResetScroll() ||
        this.state.budgets.status() !== 'resolved'
      ) {
        return;
      }
      hasScrolledToCurrentMonth = true;
      afterNextRender(
        () =>
          document
            .querySelector('[data-current-month]')
            ?.scrollIntoView({ block: 'center' }),
        { injector: this.#injector },
      );
    });
  }

  readonly #routerResetScroll = toSignal(
    this.#router.events.pipe(
      filter((event): event is Scroll => event instanceof Scroll),
      take(1),
      map((event) => !event.position),
    ),
    { initialValue: false },
  );

  readonly #isHandset = toSignal(
    this.#breakpointObserver.observe(Breakpoints.Handset).pipe(
      map((result) => result.matches),
      shareReplay({ bufferSize: 1, refCount: true }),
    ),
    { initialValue: false },
  );

  readonly #dialogConfig = computed<MatDialogConfig>(() => {
    const isHandset = this.#isHandset();
    return {
      width: '600px',
      maxWidth: isHandset ? '100dvw' : '90vw',
      minWidth: isHandset ? '100dvw' : undefined,
      height: isHandset ? '100dvh' : undefined,
      maxHeight: isHandset ? '100dvh' : undefined,
      panelClass: isHandset ? 'full-screen-dialog' : undefined,
      disableClose: false,
    };
  });

  navigateToDetails(month: CalendarMonth): void {
    if (month.hasContent && month.id) {
      this.#router.navigate(['/', ROUTES.BUDGET, month.id]);
    }
  }

  onCreateMonth(event: { month: number; year: number }): void {
    this.openCreateBudgetDialogForMonth(event.month, event.year);
  }

  // The new tile can sit in another year tab or far down a phone screen.
  // A tab's content is attached a few frames after the selection, so wait for the tile.
  #showCreatedMonth(monthYear: Date): void {
    this.state.setSelectedYear(monthYear.getFullYear());
    const selector = `[data-year="${monthYear.getFullYear()}"] [data-testid="month-tile-${monthYear.getMonth() + 1}"]`;
    let framesLeft = 60;
    const reveal = (): void => {
      const tile = document.querySelector<HTMLElement>(selector);
      if (!tile) {
        if (--framesLeft > 0) requestAnimationFrame(reveal);
        return;
      }
      tile.scrollIntoView({ block: 'center' });
      tile.classList.add('pulpe-item-enter');
    };
    requestAnimationFrame(reveal);
  }

  async openCreateBudgetDialog(): Promise<void> {
    const { month, year } = this.state.nextAvailableMonth();
    return this.openCreateBudgetDialogForMonth(month, year);
  }

  async openPlanBudgetsDialog(): Promise<void> {
    try {
      const dialogRef = this.#dialog.open<
        PlanBudgetsDialog,
        PlanBudgetsDialogData,
        BudgetGenerateResponse
      >(PlanBudgetsDialog, {
        ...this.#dialogConfig(),
        data: { currentPeriod: this.state.currentDate() },
        autoFocus: 'first-header',
      });
      const result = await firstValueFrom(dialogRef.afterClosed());
      if (!result) return;

      const created = result.data.budgets.length;
      const skipped = result.data.skippedMonths.length;
      const messages = [
        ...(created > 0
          ? [
              this.#transloco.translate(
                created === 1
                  ? 'budget.planSuccessCreatedOne'
                  : 'budget.planSuccessCreated',
                { count: created },
              ),
            ]
          : []),
        ...(skipped > 0
          ? [
              this.#transloco.translate(
                skipped === 1
                  ? 'budget.planSuccessSkippedOne'
                  : 'budget.planSuccessSkipped',
                { count: skipped },
              ),
            ]
          : []),
      ];

      this.#snackBar.open(
        messages.join(' · '),
        this.#transloco.translate('common.close'),
        {
          panelClass: ['!bg-primary', '!text-on-primary'],
        },
      );
    } catch (error) {
      this.#logger.error('Error opening plan budgets dialog', error);
      this.#snackBar.open(
        this.#transloco.translate('budget.openDialogError'),
        this.#transloco.translate('common.close'),
      );
    }
  }

  onTabChange(selectedIndex: number): void {
    const years = this.state.calendarYears();
    if (selectedIndex >= 0 && selectedIndex < years.length) {
      this.state.setSelectedYear(years[selectedIndex].year);
    }
  }

  async openCreateBudgetDialogForMonth(
    month: number,
    year: number,
  ): Promise<void> {
    try {
      const dialogConfig = this.#dialogConfig();
      const dialogRef = this.#dialog.open(CreateBudgetDialogComponent, {
        ...dialogConfig,
        data: { month, year },
      });

      // Store auto-refreshes via cache invalidation when budget is created
      const result = await firstValueFrom(dialogRef.afterClosed());
      if (result?.success) this.#showCreatedMonth(result.data.monthYear);
    } catch (error) {
      this.#logger.error('Error opening create budget dialog', error);
      this.#snackBar.open(
        this.#transloco.translate('budget.openDialogError'),
        this.#transloco.translate('common.close'),
      );
    }
  }

  async onExportBudgets(): Promise<void> {
    const today = formatLocalDate(new Date()).split('T')[0];
    return this.#executeExport({
      isLoadingSignal: this.isExporting,
      download: (data) =>
        this.#fileDownload.asJson(data, `pulpe-export-${today}`),
      successKey: 'budget.exportDone',
      errorKey: 'budget.exportError',
    });
  }

  async onExportBudgetsAsExcel(): Promise<void> {
    const today = formatLocalDate(new Date()).split('T')[0];
    return this.#executeExport({
      isLoadingSignal: this.isExportingExcel,
      download: async (data) => {
        const sheets = await this.#excelExportService.buildSheets(data);
        await this.#fileDownload.asExcel(sheets, `pulpe-export-${today}`);
      },
      successKey: 'budget.exportExcelDone',
      errorKey: 'budget.exportExcelError',
    });
  }

  async #executeExport(options: {
    isLoadingSignal: ReturnType<typeof signal<boolean>>;
    download: (data: BudgetExportResponse) => void | Promise<void>;
    successKey: string;
    errorKey: string;
  }): Promise<void> {
    options.isLoadingSignal.set(true);
    this.#loadingIndicator.setLoading(true);

    try {
      const data = await this.state.exportAllBudgets();
      await options.download(data);
      this.#snackBar.open(
        this.#transloco.translate(options.successKey),
        this.#transloco.translate('common.close'),
        { duration: 3000 },
      );
    } catch (error) {
      this.#logger.error('Export failed', error);
      this.#snackBar.open(
        this.#transloco.translate(options.errorKey),
        this.#transloco.translate('common.close'),
      );
    } finally {
      options.isLoadingSignal.set(false);
      this.#loadingIndicator.setLoading(false);
    }
  }

  async openSearchDialog(): Promise<void> {
    try {
      const dialogRef = this.#dialog.open(SearchTransactionsDialogComponent, {
        ...this.#dialogConfig(),
      });

      const result = await firstValueFrom<TransactionSearchResult | undefined>(
        dialogRef.afterClosed(),
      );

      if (result) {
        this.#router.navigate(['/', ROUTES.BUDGET, result.budgetId]);
      }
    } catch (error) {
      this.#logger.error('Error opening search dialog', error);
      this.#snackBar.open(
        this.#transloco.translate('budget.openDialogError'),
        this.#transloco.translate('common.close'),
      );
    }
  }
}
