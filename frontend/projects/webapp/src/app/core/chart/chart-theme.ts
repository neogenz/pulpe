import { DOCUMENT } from '@angular/common';
import { afterRenderEffect, inject, signal, type Signal } from '@angular/core';
import {
  Chart,
  BarController,
  BarElement,
  LineController,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Filler,
  Legend,
  Tooltip,
  type ChartConfiguration,
  type TooltipItem,
} from 'chart.js';
import {
  CURRENCY_METADATA,
  hasCents,
  type SupportedCurrency,
} from 'pulpe-shared';

import { formatAppCurrency } from '@core/currency';
import { ThemeService } from '@core/theme';

// Register Chart.js at module load — BEFORE ng2-charts creates any Chart
// instance. Doing this lazily from a component's afterNextRender can lose the
// race (the directive builds the chart first) and leave scales unregistered
// ("category" is not a registered scale). Any chart component imports this
// module, so this side-effect runs before its chart renders.
//
// Explicit set instead of `...registerables` (which pulls every controller,
// scale and plugin — pie, radar, radial, time…) to keep the lazy chart chunk
// lean. Only what our line + bar charts actually use is registered:
//   controllers  Line / Bar  (history chart mixes a line dataset into bars)
//   elements     Line / Point / Bar
//   scales       Category (x) / Linear (y)
//   plugins      Filler (fill:'origin'/true area fills — LOAD-BEARING),
//                Legend, Tooltip
// Adding a new chart type/scale/plugin? Register it here or it silently no-ops.
Chart.register(
  BarController,
  BarElement,
  LineController,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Filler,
  Legend,
  Tooltip,
);

export const CHART_FONT_FAMILY = 'DM Sans, sans-serif';

// Chart.js runs a 1000ms draw by default, and the two dashboard charts were the
// only motion in the app that ignored the system preference — everything else
// goes through `motion-safe:` or its own reduce block. Asked per build rather
// than resolved once at module load: the charts sit behind `@defer (on
// viewport)`, so the preference can change before the first one is ever
// created. `undefined` leaves Chart.js on its own default, and the optional
// call guards jsdom, which ships no `matchMedia`.
export function resolveChartAnimation(): false | undefined {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ? false
    : undefined;
}

export function resolveColors<K extends string>(
  vars: Record<K, string>,
  doc: Document,
): Record<K, string> {
  const container = doc.createElement('div');
  container.style.display = 'none';
  doc.body.appendChild(container);
  try {
    const keys = Object.keys(vars) as K[];
    const elements = keys.map((key) => {
      const el = doc.createElement('span');
      el.style.color = vars[key];
      container.appendChild(el);
      return el;
    });
    return Object.fromEntries(
      keys.map((key, i) => [key, getComputedStyle(elements[i]).color]),
    ) as Record<K, string>;
  } finally {
    doc.body.removeChild(container);
  }
}

export function colorWithAlpha(resolvedColor: string, alpha: number): string {
  const match = resolvedColor.match(
    /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*[\d.]+)?\)$/,
  );
  if (match) {
    return `rgba(${match[1]}, ${match[2]}, ${match[3]}, ${alpha})`;
  }
  return resolvedColor;
}

export interface ChartThemeColors {
  income: string;
  expense: string;
  savings: string;
  negative: string;
  tickColor: string;
  gridColor: string;
  tooltipBg: string;
}

export function resolveChartThemeColors(doc: Document): ChartThemeColors {
  const resolved = resolveColors(
    {
      income: 'var(--pulpe-financial-income)',
      expense: 'var(--pulpe-financial-expense)',
      savings: 'var(--pulpe-financial-savings)',
      negative: 'var(--pulpe-financial-negative)',
      onSurfaceVariant: 'var(--mat-sys-on-surface-variant)',
      inverseSurface: 'var(--mat-sys-inverse-surface)',
    },
    doc,
  );
  return {
    income: resolved.income,
    expense: resolved.expense,
    savings: resolved.savings,
    negative: resolved.negative,
    tickColor: resolved.onSurfaceVariant,
    gridColor: colorWithAlpha(resolved.onSurfaceVariant, 0.08),
    tooltipBg: colorWithAlpha(resolved.inverseSurface, 0.9),
  };
}

/**
 * What `resolve` reads from the page: once it is rendered, then again when the
 * OS theme flips the class on <html>. A canvas cannot read CSS variables.
 */
export function injectThemeColors<T>(
  resolve: (doc: Document) => T,
): Signal<T | null> {
  const doc = inject(DOCUMENT);
  const themeService = inject(ThemeService);
  const colors = signal<T | null>(null);
  afterRenderEffect(() => {
    themeService.isDark();
    colors.set(resolve(doc));
  });
  return colors.asReadonly();
}

export function injectChartTheme(): Signal<ChartThemeColors | null> {
  return injectThemeColors(resolveChartThemeColors);
}

const monthFormatterCache = new Map<string, Intl.DateTimeFormat>();

export function formatShortMonth(monthNumber: number, locale: string): string {
  let formatter = monthFormatterCache.get(locale);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, { month: 'short' });
    monthFormatterCache.set(locale, formatter);
  }
  const date = new Date(2000, monthNumber - 1, 1);
  const month = formatter.format(date);
  return month.charAt(0).toUpperCase() + month.slice(1);
}

export function formatCurrency(
  value: number,
  currency: SupportedCurrency,
): string {
  return formatAppCurrency(value, currency);
}

const ariaFormatterCache = new Map<string, Intl.NumberFormat>();

// The accessibility spelling of an amount: same digits as `formatCurrency`, ISO
// code where the visible label carries the symbol. Screen readers pronounce
// "EUR" reliably while `€` is voice-dependent and sometimes skipped outright.
// CHF users hear no difference — their symbol already *is* the ISO code, which
// is why the gap only ever showed up for EUR.
export function formatCurrencyForAria(
  value: number,
  currency: SupportedCurrency,
): string {
  const locale = CURRENCY_METADATA[currency].numberLocale;
  const digits = hasCents(value) ? 2 : 0;
  const key = `${locale}_${digits}`;
  let formatter = ariaFormatterCache.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    ariaFormatterCache.set(key, formatter);
  }
  return `${formatter.format(value)} ${currency}`;
}

const AXIS_ABBREVIATION_THRESHOLD = 1000;
const axisFormatterCache = new Map<string, Intl.NumberFormat>();

// A y-axis label. The charts abbreviated on the raw value rather than its
// magnitude, so a projection dipping under zero — which the fill gradient
// splits at zero precisely to show — printed "4k, 2k, 0, -2000, -4000", half
// the axis in one unit and half in another. And both divided and concatenated,
// which is `String(2.5)`: a dot on an axis whose own tooltip, formatted through
// the same currency's locale, writes the separator the other way.
export function formatAxisTick(
  value: number,
  currency: SupportedCurrency,
): string {
  const locale = CURRENCY_METADATA[currency].numberLocale;
  let formatter = axisFormatterCache.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
    axisFormatterCache.set(locale, formatter);
  }
  return Math.abs(value) < AXIS_ABBREVIATION_THRESHOLD
    ? formatter.format(value)
    : `${formatter.format(value / AXIS_ABBREVIATION_THRESHOLD)}k`;
}

export const MASKED_VALUE = '•••••';

export interface MoneyChartStyle {
  theme: ChartThemeColors | null;
  amountsHidden: boolean;
  currency: SupportedCurrency;
}

/** What every chart of amounts by month shares. Each chart spreads it and adds what is its own. */
export function moneyChartOptions({
  theme,
  amountsHidden,
  currency,
  tickSize = 11,
  hasLargeTooltip = false,
}: MoneyChartStyle & { tickSize?: number; hasLargeTooltip?: boolean }) {
  const family = CHART_FONT_FAMILY;
  const ticks = { color: theme?.tickColor, font: { family, size: tickSize } };
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: resolveChartAnimation(),
    plugins: {
      legend: {
        position: 'top',
        align: 'end',
        labels: {
          usePointStyle: true,
          boxWidth: 8,
          boxHeight: 8,
          color: theme?.tickColor,
          font: { family },
        },
      },
      tooltip: {
        backgroundColor: theme?.tooltipBg,
        ...(hasLargeTooltip
          ? {
              padding: 12,
              titleFont: { family, size: 14 },
              bodyFont: { family, size: 14, weight: 'bold' },
            }
          : { titleFont: { family }, bodyFont: { family } }),
        callbacks: {
          label: ({ dataset, parsed }: TooltipItem<'bar' | 'line'>) => {
            const prefix = dataset.label ? `${dataset.label}: ` : '';
            if (parsed.y === null) return prefix;
            return `${prefix}${
              amountsHidden ? MASKED_VALUE : formatCurrency(parsed.y, currency)
            }`;
          },
        },
      },
    },
    scales: {
      x: { grid: { display: false }, ticks },
      y: {
        grid: { color: theme?.gridColor },
        ticks: {
          ...ticks,
          callback: (value: string | number) =>
            amountsHidden ? '•' : formatAxisTick(Number(value), currency),
        },
      },
    },
  } satisfies ChartConfiguration<'bar' | 'line'>['options'];
}
