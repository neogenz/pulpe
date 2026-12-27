import { vi } from 'vitest';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ThemeService } from '@core/theme/theme.service';
import { DashboardHistoryChart } from './dashboard-history-chart';
import { AmountsVisibilityService } from '@core/amounts-visibility/amounts-visibility.service';
import type { HistoryDataPoint } from '../services/dashboard-state';
import { provideCharts, withDefaultRegisterables } from 'ng2-charts';
import { registerLocaleData } from '@angular/common';
import localeDE from '@angular/common/locales/de-CH';

registerLocaleData(localeDE);

describe('DashboardHistoryChart', () => {
  let component: DashboardHistoryChart;
  let fixture: ComponentFixture<DashboardHistoryChart>;

  const mockHistoryData: HistoryDataPoint[] = [
    {
      id: 'b1',
      month: 1,
      year: 2025,
      income: 5000,
      expenses: 3000,
      savings: 500,
    },
    {
      id: 'b2',
      month: 2,
      year: 2025,
      income: 5200,
      expenses: 3100,
      savings: 300,
    },
  ];

  const mockHistoryDataNoSavings: HistoryDataPoint[] = [
    {
      id: 'b1',
      month: 1,
      year: 2025,
      income: 5000,
      expenses: 3000,
      savings: 0,
    },
    {
      id: 'b2',
      month: 2,
      year: 2025,
      income: 5200,
      expenses: 3100,
      savings: 0,
    },
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DashboardHistoryChart],
      providers: [provideCharts(withDefaultRegisterables())],
    }).compileComponents();

    fixture = TestBed.createComponent(DashboardHistoryChart);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('history', []);
  });

  it('should display empty message when no data is provided', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      "Pas encore d'historique",
    );
  });

  it('should report hasData false when history is empty', () => {
    expect(component.hasData()).toBe(false);
  });

  // The Y ticks and the tooltips mask themselves when amounts are hidden; the
  // label was the third reading of the same figures and consulted nothing. It
  // is also the only one of the three that reaches a session replay: rrweb
  // does not record canvas pixels, but it serializes every attribute of an
  // element it has not been told to block.
  describe('accessible label', () => {
    it('should spell out the figures while amounts are shown', () => {
      fixture.componentRef.setInput('history', mockHistoryData);
      fixture.detectChanges();

      const canvas = fixture.nativeElement.querySelector('canvas');
      expect(canvas?.getAttribute('aria-label')).toContain('5’100');
    });

    it('should drop the figures once amounts are hidden', () => {
      // Toggled before the first render: chart.js cannot re-lay-out in jsdom,
      // and the second detectChanges would die inside its resize rather than
      // in anything this test is about.
      fixture.debugElement.injector.get(AmountsVisibilityService).toggle();
      fixture.componentRef.setInput('history', mockHistoryData);
      fixture.detectChanges();

      const label =
        fixture.nativeElement
          .querySelector('canvas')
          ?.getAttribute('aria-label') ?? '';
      expect(label).toContain('Montants masqués');
      expect(label).not.toContain('5’100');
    });

    it('should keep the chart out of session replay', () => {
      fixture.componentRef.setInput('history', mockHistoryData);
      fixture.detectChanges();

      const canvas = fixture.nativeElement.querySelector('canvas');
      expect(canvas?.classList.contains('ph-no-capture')).toBe(true);
      expect(canvas?.classList.contains('amounts-visible')).toBe(true);
    });
  });

  // A failed history fetch reaches this component as the same empty array a
  // brand-new account produces, so the card told a user with six months of
  // history that he had none — and offered nothing to retry.
  it('should offer a retry instead of the empty message when loading failed', () => {
    fixture.componentRef.setInput('hasError', true);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain(
      "Pas encore d'historique",
    );
    expect(fixture.nativeElement.textContent).toContain(
      'Historique indisponible',
    );
    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="history-chart-error"] button',
      ),
    ).toBeTruthy();
  });

  // hasData waits on the theme as well as the data, and the theme only lands in
  // afterNextRender — so before the first render a populated history looks
  // exactly like an absent one. A trailing @else turned that into "Pas encore
  // d'historique" for a frame, told to every user who has six months of it.
  it('should not call a populated history empty while the theme resolves', () => {
    fixture.componentRef.setInput('history', mockHistoryData);

    expect(component.hasData()).toBe(false);
    expect(component.isEmpty()).toBe(false);
  });

  it('should report hasData true when history has entries', () => {
    fixture.componentRef.setInput('history', mockHistoryData);
    fixture.detectChanges();
    expect(component.hasData()).toBe(true);
  });

  it('should compute chart data properly based on inputs', () => {
    fixture.componentRef.setInput('history', mockHistoryData);

    const chartData = component.chartData();
    expect(chartData.labels?.length).toBe(2);
    // 4 datasets: Revenus, Dépenses, Épargne (savings > 0), Revenu moyen
    expect(chartData.datasets.length).toBe(4);
    expect(chartData.datasets[0].label).toBe('Revenus');
    expect(chartData.datasets[0].data).toEqual([5000, 5200]);
    expect(chartData.datasets[1].label).toBe('Dépenses');

    expect(chartData.datasets[1].data).toEqual([3000, 3100]);
  });

  it('should re-resolve its colours when the theme switches', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    // jsdom cannot resolve var(), so count the reads instead of comparing colours.
    const resolve = vi.spyOn(window, 'getComputedStyle');

    TestBed.inject(ThemeService).forceTheme('dark');
    fixture.detectChanges();
    await fixture.whenStable();

    document.documentElement.classList.remove('dark-theme');
    expect(resolve).toHaveBeenCalled();
    resolve.mockRestore();
  });

  describe('savings dataset', () => {
    it('should include savings dataset when savings data exists', () => {
      fixture.componentRef.setInput('history', mockHistoryData);

      const chartData = component.chartData();
      const savingsDataset = chartData.datasets.find(
        (d) => d.label === 'Épargne',
      );
      expect(savingsDataset).toBeTruthy();
      expect(savingsDataset!.data).toEqual([500, 300]);
    });

    it('should not include savings dataset when all savings are 0', () => {
      fixture.componentRef.setInput('history', mockHistoryDataNoSavings);

      const chartData = component.chartData();
      const savingsDataset = chartData.datasets.find(
        (d) => d.label === 'Épargne',
      );
      expect(savingsDataset).toBeUndefined();
    });
  });

  describe('expense color', () => {
    it('should have an expense dataset with a background color', () => {
      fixture.componentRef.setInput('history', mockHistoryData);

      const chartData = component.chartData();
      const expenseDataset = chartData.datasets.find(
        (d) => d.label === 'Dépenses',
      );
      expect(expenseDataset).toBeTruthy();
      // Color is resolved from CSS custom properties after render;
      // in unit tests (no render cycle), it is an empty initial value.
      expect(expenseDataset!.backgroundColor).toBeDefined();
    });
  });

  describe('average income line', () => {
    it('should include average income reference line', () => {
      fixture.componentRef.setInput('history', mockHistoryData);

      const chartData = component.chartData();
      const avgDataset = chartData.datasets.find(
        (d) => d.label === 'Revenu moyen',
      );
      expect(avgDataset).toBeTruthy();
      expect(
        (avgDataset as unknown as Record<string, unknown>)['borderDash'],
      ).toEqual([6, 4]);
    });

    it('should compute correct average income', () => {
      fixture.componentRef.setInput('history', mockHistoryData);

      const chartData = component.chartData();
      const avgDataset = chartData.datasets.find(
        (d) => d.label === 'Revenu moyen',
      );
      const expectedAvg = (5000 + 5200) / 2;
      expect(avgDataset!.data).toEqual([expectedAvg, expectedAvg]);
    });
  });
});
