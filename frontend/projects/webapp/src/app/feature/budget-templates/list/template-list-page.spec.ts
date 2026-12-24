import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DataCache } from 'ngx-ziflux';
import { NEVER, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { BudgetTemplatesApi } from '@core/budget-template/budget-templates-api';
import { createMockBudgetTemplate } from '@app/testing/mock-factories';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { BudgetTemplatesStore } from '../services/budget-templates-store';
import TemplateListPage from './template-list-page';

describe('TemplateListPage', () => {
  async function render(getAll$: () => unknown) {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        ...provideTranslocoForTest(),
        BudgetTemplatesStore,
        {
          provide: BudgetTemplatesApi,
          useFactory: () => ({ cache: new DataCache(), getAll$ }),
        },
      ],
    });
    const fixture = TestBed.createComponent(TemplateListPage);
    await fixture.whenStable();
    return {
      fixture,
      cache: TestBed.inject(BudgetTemplatesApi).cache,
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

    cache.invalidate(['templates']);
    TestBed.tick();
    await vi.waitFor(() => expect(getAll$).toHaveBeenCalledTimes(2));
    fixture.detectChanges();

    expect(isShown('templates-list')).toBe(true);
    expect(isShown('templates-loading')).toBe(false);
  });

  it('should offer a retry when the list cannot be loaded', async () => {
    const { isShown } = await render(() => throwError(() => new Error('down')));

    expect(isShown('templates-error')).toBe(true);
    expect(isShown('templates-list')).toBe(false);
  });
});
