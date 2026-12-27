import { TestBed } from '@angular/core/testing';
import { MonthTile } from './month-tile';
import { type CalendarMonth } from './calendar-types';

function render(month: Partial<CalendarMonth>) {
  const fixture = TestBed.createComponent(MonthTile);
  fixture.componentRef.setInput('month', {
    id: '12-2026',
    month: 12,
    year: 2026,
    displayName: 'Décembre 2026',
    hasContent: true,
    status: 'neutral',
    ...month,
  } satisfies CalendarMonth);
  fixture.componentRef.setInput('currency', 'CHF');
  fixture.componentRef.setInput('currentDate', { month: 12, year: 2026 });
  return fixture.whenStable().then(() => fixture.nativeElement as HTMLElement);
}

describe('MonthTile', () => {
  it('invites to create the budget of an empty month', async () => {
    const el = await render({ hasContent: false });

    expect(el.textContent).toContain('Créer');
    expect(el.getAttribute('aria-label')).toBe(
      'Décembre 2026, créer un budget',
    );
  });

  it('opens on Space without scrolling the page', async () => {
    const el = await render({});
    const space = new KeyboardEvent('keydown', { key: ' ', cancelable: true });

    el.dispatchEvent(space);

    expect(space.defaultPrevented).toBe(true);
  });

  it('should label a deficit month with the deficit wording and the absolute amount', async () => {
    const el = await render({ value: -5824.98, status: 'negative' });

    expect(el.textContent).toContain('Déficit');
    expect(el.textContent).not.toContain('Disponible');
    expect(el.textContent).toContain('5’824.98');
    expect(el.classList).toContain('ring-error');
    expect(el.getAttribute('aria-label')).toBe(
      'Décembre 2026, Déficit 5’824.98 CHF',
    );
  });

  it('should keep the available wording and no sign on a positive month', async () => {
    const el = await render({ value: 120, status: 'positive' });

    expect(el.textContent).toContain('Disponible');
    expect(el.textContent).not.toContain('−');
    expect(el.classList).toContain('ring-primary');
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
