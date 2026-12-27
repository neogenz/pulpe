import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BudgetTemplatesApi } from '@core/budget-template/budget-templates-api';
import { MoneyCache } from '@core/cache/money-cache';
import { LoadingIndicator } from '@core/loading/loading-indicator';
import { createMockBudgetTemplate } from '@app/testing/mock-factories';
import { BudgetTemplatesStore } from '../services/budget-templates-store';
import TemplateListPage from './template-list-page';

describe('TemplateListPage', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  async function render(getAll$: () => unknown) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        BudgetTemplatesStore,
        {
          provide: BudgetTemplatesApi,
          useValue: { getAll$ },
        },
      ],
    });
    const fixture = TestBed.createComponent(TemplateListPage);
    await fixture.whenStable();
    return {
      fixture,
      cache: TestBed.inject(MoneyCache),
      isShown: (testId: string) =>
        !!fixture.nativeElement.querySelector(`[data-testid="${testId}"]`),
    };
  }

  it('should keep the cached list on screen while it refreshes', async () => {
    const getAll$ = vi
      .fn()
      .mockReturnValueOnce(of({ data: [createMockBudgetTemplate()] }))
      .mockReturnValue(NEVER);
    const { fixture, cache, isShown } = await render(getAll$);
    expect(isShown('templates-list')).toBe(true);

    cache.written();
    TestBed.tick();
    await vi.waitFor(() => expect(getAll$).toHaveBeenCalledTimes(2));
    fixture.detectChanges();

    expect(isShown('templates-list')).toBe(true);
    expect(isShown('templates-loading')).toBe(false);
    expect(TestBed.inject(LoadingIndicator).isLoading()).toBe(true);
  });

  it('should ask for the list once on the first visit, and again on the next', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 0 });
    const getAll$ = vi.fn(() => of({ data: [createMockBudgetTemplate()] }));
    const { fixture } = await render(getAll$);
    expect(getAll$).toHaveBeenCalledTimes(1);

    fixture.destroy();
    vi.setSystemTime(5_000);
    await TestBed.createComponent(TemplateListPage).whenStable();

    expect(getAll$).toHaveBeenCalledTimes(2);
  });

  it('should offer a retry when the list cannot be loaded', async () => {
    const { isShown } = await render(() => throwError(() => new Error('down')));

    expect(isShown('templates-error')).toBe(true);
    expect(isShown('templates-list')).toBe(false);
  });

  it('should light the top bar while a list that never loaded is asked for again', async () => {
    const getAll$ = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('down')))
      .mockReturnValue(NEVER);
    const { fixture } = await render(getAll$);
    const { isLoading } = TestBed.inject(LoadingIndicator);
    expect(isLoading()).toBe(false);

    fixture.nativeElement
      .querySelector('[data-testid="templates-error"] button')
      .click();
    TestBed.tick();

    expect(getAll$).toHaveBeenCalledTimes(2);
    expect(isLoading()).toBe(true);
  });
});
