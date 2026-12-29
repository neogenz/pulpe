import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter, Router, Scroll } from '@angular/router';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NEVER, of, throwError, type Subject } from 'rxjs';
import {
  type BudgetExportResponse,
  type BudgetGenerateResponse,
} from 'pulpe-shared';

import { BudgetApi } from '@core/budget/budget-api';
import { ExcelExportService } from '@core/budget/excel-export.service';
import { FileDownloadService } from '@core/file-download';
import { LoadingIndicator } from '@core/loading/loading-indicator';
import { UserSettingsStore } from '@core/user-settings';

import BudgetListPage from './budget-list-page';
import { BudgetListStore } from './budget-list-store';
import { PlanBudgetsDialog } from './plan-budgets/plan-budgets-dialog';

describe('BudgetListPage', () => {
  const fileDownload = { asJson: vi.fn(), asExcel: vi.fn() };
  let fixture: ComponentFixture<BudgetListPage>;
  let component: BudgetListPage;
  const dialogOpen = vi.fn();
  const snackBarOpen = vi.fn();
  let isHandset = false;
  let mockStore: {
    budgets: {
      status: ReturnType<typeof signal<string>>;
      isLoading: ReturnType<typeof signal<boolean>>;
      isInitialLoading: ReturnType<typeof signal<boolean>>;
    };
    currentDate: ReturnType<typeof signal<{ month: number; year: number }>>;
    refreshData: ReturnType<typeof vi.fn>;
    exportAllBudgets: ReturnType<typeof vi.fn>;
    setSelectedYear: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    vi.stubEnv('TZ', 'Europe/Zurich');

    mockStore = {
      budgets: {
        status: signal('resolved'),
        isLoading: signal(false),
        isInitialLoading: signal(false),
      },
      currentDate: signal({ month: 9, year: 2026 }),
      refreshData: vi.fn(),
      setSelectedYear: vi.fn(),
      exportAllBudgets: vi.fn().mockResolvedValue({
        success: true,
        data: { exportDate: '2026-01-01', totalBudgets: 0, budgets: [] },
      } satisfies BudgetExportResponse),
    };
    isHandset = false;
    dialogOpen.mockReset();
    snackBarOpen.mockReset();

    await TestBed.configureTestingModule({
      imports: [BudgetListPage],
      providers: [
        { provide: FileDownloadService, useValue: fileDownload },
        provideRouter([]),
        { provide: BudgetListStore, useValue: mockStore },
        { provide: MatDialog, useValue: { open: dialogOpen } },
        {
          provide: BreakpointObserver,
          useValue: { observe: () => of({ matches: isHandset }) },
        },
        { provide: MatSnackBar, useValue: { open: snackBarOpen } },
        { provide: LoadingIndicator, useValue: { setLoading: vi.fn() } },
        {
          provide: ExcelExportService,
          useValue: { buildSheets: vi.fn().mockResolvedValue([]) },
        },
        { provide: UserSettingsStore, useValue: { currency: signal('CHF') } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BudgetListPage);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
    fileDownload.asJson.mockClear();
    fileDownload.asExcel.mockClear();
  });

  describe('onExportBudgetsAsExcel', () => {
    it('should name the file with the local date, not the UTC date', async () => {
      // Arrange: Zurich local 00:30 on Jan 1st is still Dec 31st in UTC
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 0, 1, 0, 30));

      // Canary: fail loudly if the TZ override above didn't take effect,
      // instead of silently passing against a UTC-equivalent worker.
      expect(new Date().getTimezoneOffset()).toBe(-60);

      // Act
      await component.onExportBudgetsAsExcel();

      // Assert
      expect(fileDownload.asExcel).toHaveBeenCalledWith(
        expect.anything(),
        'pulpe-export-2026-01-01',
      );
    });
  });

  describe('onExportBudgets', () => {
    it('should name the file with the local date, not the UTC date', async () => {
      // Arrange: Zurich local 00:30 on Jan 1st is still Dec 31st in UTC
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 0, 1, 0, 30));

      // Canary: fail loudly if the TZ override above didn't take effect,
      // instead of silently passing against a UTC-equivalent worker.
      expect(new Date().getTimezoneOffset()).toBe(-60);

      // Act
      await component.onExportBudgets();

      // Assert
      expect(fileDownload.asJson).toHaveBeenCalledWith(
        expect.anything(),
        'pulpe-export-2026-01-01',
      );
    });
  });

  describe('current month scroll on a phone', () => {
    const scrollIntoView = vi.fn();

    function emitRouterScroll(position: [number, number] | null): void {
      const events = TestBed.inject(Router).events as Subject<unknown>;
      events.next(new Scroll({} as never, position, null));
    }

    beforeEach(() => {
      scrollIntoView.mockReset();
      HTMLElement.prototype.scrollIntoView = scrollIntoView;
      document.body.innerHTML = '<div data-current-month></div>';
      isHandset = true;
      Object.assign(mockStore, {
        calendarYears: signal([]),
        selectedYearIndex: signal(0),
      });
      Object.assign(mockStore.budgets, { error: () => undefined });
      fixture = TestBed.createComponent(BudgetListPage);
    });

    it('scrolls once the router has reset the scroll', async () => {
      fixture.detectChanges();
      emitRouterScroll(null);
      fixture.detectChanges();
      TestBed.tick();
      TestBed.tick();
      await fixture.whenStable();

      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
    });

    it('leaves a restored scroll position alone', async () => {
      fixture.detectChanges();
      emitRouterScroll([0, 480]);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(scrollIntoView).not.toHaveBeenCalled();
    });
  });

  describe('openCreateBudgetDialogForMonth', () => {
    it('opens the year tab of the budget that was just created', async () => {
      dialogOpen.mockReturnValue({
        afterClosed: () =>
          of({ success: true, data: { monthYear: new Date(2027, 5, 1) } }),
      });

      await component.openCreateBudgetDialogForMonth(6, 2026);

      expect(mockStore.setSelectedYear).toHaveBeenCalledWith(2027);
    });

    it('scrolls to the new tile once its year tab has rendered', async () => {
      vi.useFakeTimers({ toFake: ['requestAnimationFrame'] });
      const scrollIntoView = vi.fn();
      HTMLElement.prototype.scrollIntoView = scrollIntoView;
      dialogOpen.mockReturnValue({
        afterClosed: () =>
          of({ success: true, data: { monthYear: new Date(2027, 5, 1) } }),
      });

      await component.openCreateBudgetDialogForMonth(6, 2026);
      vi.advanceTimersByTime(50);
      expect(scrollIntoView).not.toHaveBeenCalled();

      document.body.innerHTML =
        '<div data-year="2027"><div data-testid="month-tile-6"></div></div>';
      vi.advanceTimersByTime(50);
      vi.useRealTimers();

      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
      expect(
        document.querySelector('[data-testid="month-tile-6"]')?.className,
      ).toContain('pulpe-item-enter');
    });

    it('keeps the current tab when the dialog is dismissed', async () => {
      dialogOpen.mockReturnValue({ afterClosed: () => of(undefined) });

      await component.openCreateBudgetDialogForMonth(6, 2026);

      expect(mockStore.setSelectedYear).not.toHaveBeenCalled();
    });
  });

  describe('openPlanBudgetsDialog', () => {
    it.each([
      [2, 1, '2 budgets créés · 1 déjà existant ignoré'],
      [1, 2, '1 budget créé · 2 déjà existants ignorés'],
      [12, 0, '12 budgets créés'],
      [0, 12, '12 déjà existants ignorés'],
    ])(
      'passes the current cycle and announces %i created and %i skipped',
      async (created, skipped, message) => {
        const result = {
          success: true,
          data: {
            budgets: Array.from({ length: created }, () => ({})),
            skippedMonths: Array.from({ length: skipped }, (_, index) => ({
              month: 10 + index,
              year: 2026,
            })),
          },
        } as BudgetGenerateResponse;
        dialogOpen.mockReturnValue({ afterClosed: () => of(result) });

        await component.openPlanBudgetsDialog();

        expect(dialogOpen).toHaveBeenCalledWith(
          PlanBudgetsDialog,
          expect.objectContaining({
            data: { currentPeriod: { month: 9, year: 2026 } },
          }),
        );
        expect(snackBarOpen).toHaveBeenCalledWith(
          message,
          expect.any(String),
          expect.any(Object),
        );
      },
    );
  });
});

describe('BudgetListPage over its real store', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  async function render(getAllBudgets$: () => unknown) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        BudgetListStore,
        { provide: BudgetApi, useValue: { getAllBudgets$ } },
        { provide: ExcelExportService, useValue: {} },
        {
          provide: UserSettingsStore,
          useValue: { currency: signal('CHF'), payDayOfMonth: signal(null) },
        },
      ],
    });
    const fixture = TestBed.createComponent(BudgetListPage);
    await fixture.whenStable();
    return fixture;
  }

  it('should ask for the months once on the first visit, and again on the next', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 0 });
    const getAllBudgets$ = vi.fn(() => of([]));
    const fixture = await render(getAllBudgets$);
    expect(getAllBudgets$).toHaveBeenCalledTimes(1);

    fixture.destroy();
    vi.setSystemTime(5_000);
    await TestBed.createComponent(BudgetListPage).whenStable();

    expect(getAllBudgets$).toHaveBeenCalledTimes(2);
  });

  it('should light the top bar while months that never loaded are asked for again', async () => {
    const getAllBudgets$ = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('down')))
      .mockReturnValue(NEVER);
    const fixture = await render(getAllBudgets$);
    const { isLoading } = TestBed.inject(LoadingIndicator);
    expect(isLoading()).toBe(false);

    fixture.nativeElement
      .querySelector('[data-testid="months-error-card"] button')
      .click();
    TestBed.tick();

    expect(getAllBudgets$).toHaveBeenCalledTimes(2);
    expect(isLoading()).toBe(true);
  });
});
