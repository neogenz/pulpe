import { TestBed } from '@angular/core/testing';
import { MonthTile } from './month-tile';
import { type CalendarMonth, type MonthTileLabels } from './calendar-types';

const labels: MonthTileLabels = {
  current: 'Actuel',
  available: 'Disponible',
  deficit: 'Déficit',
  create: 'Créer',
  availableSuffixAriaLabel: 'disponible',
  createBudgetAriaLabel: 'créer un budget',
};

function render(month: Partial<CalendarMonth>) {
  const fixture = TestBed.createComponent(MonthTile);
  fixture.componentRef.setInput('labels', labels);
  fixture.componentRef.setInput('locale', 'en-US');
  fixture.componentRef.setInput('month', {
    id: '12-2026',
    month: 12,
    year: 2026,
    displayName: 'Décembre 2026',
    hasContent: true,
    ...month,
  });
  return fixture.whenStable().then(() => fixture.nativeElement as HTMLElement);
}

describe('MonthTile', () => {
  it('should label a deficit month with the deficit wording and the absolute amount', async () => {
    const el = await render({ value: -5824.98, status: 'negative' });

    expect(el.textContent).toContain('Déficit');
    expect(el.textContent).not.toContain('Disponible');
    expect(el.textContent).toContain('5,824.98');
    expect(el.getAttribute('aria-label')).toBe(
      'Décembre 2026, Déficit 5,824.98 CHF',
    );
  });

  it('should keep the available wording and no sign on a positive month', async () => {
    const el = await render({ value: 120, status: 'positive' });

    expect(el.textContent).toContain('Disponible');
    expect(el.textContent).not.toContain('−');
    expect(el.getAttribute('aria-label')).toBe(
      'Décembre 2026, 120 CHF disponible',
    );
  });

  it('should not round a tiny deficit down to zero', async () => {
    const el = await render({ value: -0.2, status: 'negative' });

    expect(el.textContent).toContain('0.20');
  });

  it('should keep the cents of a deficit above one unit', async () => {
    const el = await render({ value: -1.3, status: 'negative' });

    expect(el.textContent).toContain('1.30');
  });
});
